//! Headless Gleedwave Audio DSP & Mix WASM engine.
//!
//! Wraps `soundcraft-dsp` (EQ7, Compressor, Saturator, Chorus, ModDelay, Plate Reverb,
//! Maximizer, PeakMeter, LoudnessMeter, PanLaw) and `soundcraft-mix` into a compact,
//! zero-allocation-per-block C-ABI WASM module designed to run inside Web Audio
//! `AudioWorkletProcessor` and `OfflineAudioContext` with zero DOM or wasm-bindgen glue.
//!
//! Upstream attribution:
//!   Derived from SoundCraft (`storytold/soundcraft`), MIT OR Apache-2.0,
//!   Copyright (c) 2026 ArtCraft Team and the SoundCraft contributors.

use soundcraft_dsp::meter::{LoudnessMeter, PeakMeter};
use soundcraft_dsp::pan::{PanLaw, gains as pan_gains};
use soundcraft_dsp::plugins::{
    dynamics::{Compressor, Maximizer},
    eq::Eq7,
    harmonic::Saturator,
    modulation::{ModDelay, ModFx},
    reverb::Reverb,
};
use soundcraft_dsp::{Plugin, db_to_gain};

const MAX_SUPPORTED_BLOCK: usize = 4096;

/// Per-track realtime DSP chain matching Gleedwave Studio's `TrackFxConfig`:
/// 3-Band EQ (Eq7) -> Compressor -> Saturator -> Chorus -> Delay -> Plate Reverb -> Pan + Gain.
pub struct TrackChain {
    max_block: usize,
    buffers: [Vec<f32>; 2],
    eq: Eq7,
    comp: Compressor,
    sat: Saturator,
    chorus: ModFx,
    delay: ModDelay,
    reverb: Reverb,
    comp_enabled: bool,
    sat_active: bool,
    chorus_active: bool,
    delay_active: bool,
    reverb_active: bool,
    gain_l: f32,
    gain_r: f32,
    peak_l: PeakMeter,
    peak_r: PeakMeter,
}

impl TrackChain {
    fn new(sample_rate: f32, max_block: usize) -> Self {
        let sr = if sample_rate.is_finite() && sample_rate >= 8000.0 {
            sample_rate
        } else {
            48000.0
        };
        let block = max_block.clamp(128, MAX_SUPPORTED_BLOCK);

        let mut eq = Eq7::new();
        eq.prepare(sr, block, 2);
        eq.set_param("low_shelf_freq", 120.0);
        eq.set_param("mid_freq", 1200.0);
        eq.set_param("mid_q", 1.1);
        eq.set_param("high_shelf_freq", 6500.0);

        let mut comp = Compressor::new();
        comp.prepare(sr, block, 2);
        comp.set_param("attack", 8.0);
        comp.set_param("release", 160.0);
        comp.set_param("knee", 6.0);
        comp.set_param("mix", 100.0);

        let mut sat = Saturator::new();
        sat.prepare(sr, block, 2);
        sat.set_param("tone", 16000.0);
        sat.set_param("mix", 100.0);

        let mut chorus = ModFx::chorus();
        chorus.prepare(sr, block, 2);
        chorus.set_param("rate", 1.4);
        chorus.set_param("depth", 55.0);
        chorus.set_param("delay", 14.0);
        chorus.set_param("spread", 100.0);

        let mut delay = ModDelay::new();
        delay.prepare(sr, block, 2);
        delay.set_param("feedback", 34.0);
        delay.set_param("mod_depth", 8.0);
        delay.set_param("lpf", 11000.0);

        let mut reverb = Reverb::plate();
        reverb.prepare(sr, block, 2);
        reverb.set_param("pre_delay", 14.0);
        reverb.set_param("decay", 1.65);
        reverb.set_param("size", 55.0);
        reverb.set_param("damping", 9000.0);
        reverb.set_param("diffusion", 82.0);
        reverb.set_param("width", 100.0);

        Self {
            max_block: block,
            buffers: [vec![0.0; block], vec![0.0; block]],
            eq,
            comp,
            sat,
            chorus,
            delay,
            reverb,
            comp_enabled: false,
            sat_active: false,
            chorus_active: false,
            delay_active: false,
            reverb_active: false,
            gain_l: 1.0,
            gain_r: 1.0,
            peak_l: PeakMeter::new(sr),
            peak_r: PeakMeter::new(sr),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn set_params(
        &mut self,
        eq_low_db: f32,
        eq_mid_db: f32,
        eq_high_db: f32,
        comp_enabled: bool,
        comp_threshold: f32,
        comp_ratio: f32,
        saturation: f32,
        chorus_mix: f32,
        delay_mix: f32,
        delay_time_sec: f32,
        reverb_mix: f32,
        pan: f32,
        volume_db: f32,
    ) {
        self.eq.set_param("low_shelf_gain", eq_low_db.clamp(-24.0, 24.0));
        self.eq.set_param("mid_gain", eq_mid_db.clamp(-24.0, 24.0));
        self.eq.set_param("high_shelf_gain", eq_high_db.clamp(-24.0, 24.0));

        self.comp_enabled = comp_enabled;
        if comp_enabled {
            self.comp.set_param("threshold", comp_threshold.clamp(-60.0, 0.0));
            self.comp.set_param("ratio", comp_ratio.clamp(1.0, 20.0));
        }

        let sat_norm = saturation.clamp(0.0, 1.0);
        self.sat_active = sat_norm > 0.01;
        if self.sat_active {
            self.sat.set_param("drive", sat_norm * 24.0);
            self.sat.set_param("bias", sat_norm * 18.0);
            self.sat.set_param("mix", (35.0 + sat_norm * 65.0).min(100.0));
        }

        let chorus_norm = chorus_mix.clamp(0.0, 1.0);
        self.chorus_active = chorus_norm > 0.01;
        if self.chorus_active {
            self.chorus.set_param("mix", chorus_norm * 65.0);
        }

        let delay_norm = delay_mix.clamp(0.0, 1.0);
        self.delay_active = delay_norm > 0.01;
        if self.delay_active {
            let ms = (delay_time_sec.clamp(0.05, 0.85)) * 1000.0;
            self.delay.set_param("time", ms);
            self.delay.set_param("mix", delay_norm * 68.0);
        }

        let reverb_norm = reverb_mix.clamp(0.0, 1.0);
        self.reverb_active = reverb_norm > 0.01;
        if self.reverb_active {
            self.reverb.set_param("mix", reverb_norm * 72.0);
        }

        let (pl, pr) = pan_gains(pan.clamp(-1.0, 1.0), PanLaw::Zero);
        let vol = if volume_db <= -95.0 { 0.0 } else { db_to_gain(volume_db.clamp(-96.0, 12.0)) };
        self.gain_l = pl * vol;
        self.gain_r = pr * vol;
    }

    fn process(&mut self, frames: usize) {
        let n = frames.min(self.max_block);
        if n == 0 {
            return;
        }
        self.eq.process(&mut self.buffers, n);
        if self.comp_enabled {
            self.comp.process(&mut self.buffers, n);
        }
        if self.sat_active {
            self.sat.process(&mut self.buffers, n);
        }
        if self.chorus_active {
            self.chorus.process(&mut self.buffers, n);
        }
        if self.delay_active {
            self.delay.process(&mut self.buffers, n);
        }
        if self.reverb_active {
            self.reverb.process(&mut self.buffers, n);
        }
        let gl = self.gain_l;
        let gr = self.gain_r;
        for s in &mut self.buffers[0][..n] {
            *s *= gl;
        }
        for s in &mut self.buffers[1][..n] {
            *s *= gr;
        }
        self.peak_l.process(&self.buffers[0][..n]);
        self.peak_r.process(&self.buffers[1][..n]);
    }

    fn reset(&mut self) {
        self.eq.reset();
        self.comp.reset();
        self.sat.reset();
        self.chorus.reset();
        self.delay.reset();
        self.reverb.reset();
        self.peak_l.reset();
        self.peak_r.reset();
    }
}

/// Master bus processor combining `soundcraft-dsp` Maximizer brickwall limiter,
/// ITU-R BS.1770 LoudnessMeter (LUFS + True Peak), PeakMeter, and `soundcraft-mix`
/// ITU stereo fold-down helpers.
pub struct MasterBus {
    max_block: usize,
    buffers: [Vec<f32>; 2],
    maximizer: Maximizer,
    loudness: LoudnessMeter,
    peak_l: PeakMeter,
    peak_r: PeakMeter,
    volume_gain: f32,
}

impl MasterBus {
    fn new(sample_rate: f32, max_block: usize) -> Self {
        let sr = if sample_rate.is_finite() && sample_rate >= 8000.0 {
            sample_rate
        } else {
            48000.0
        };
        let block = max_block.clamp(128, MAX_SUPPORTED_BLOCK);

        let mut maximizer = Maximizer::new();
        maximizer.prepare(sr, block, 2);
        maximizer.set_param("threshold", -1.5);
        maximizer.set_param("ceiling", -0.3);
        maximizer.set_param("release", 60.0);

        Self {
            max_block: block,
            buffers: [vec![0.0; block], vec![0.0; block]],
            maximizer,
            loudness: LoudnessMeter::new(sr, 2),
            peak_l: PeakMeter::new(sr),
            peak_r: PeakMeter::new(sr),
            volume_gain: 1.0,
        }
    }

    fn set_params(&mut self, volume_db: f32, threshold_db: f32, ceiling_db: f32) {
        self.volume_gain = if volume_db <= -95.0 {
            0.0
        } else {
            db_to_gain(volume_db.clamp(-96.0, 12.0))
        };
        self.maximizer.set_param("threshold", threshold_db.clamp(-30.0, 0.0));
        self.maximizer.set_param("ceiling", ceiling_db.clamp(-30.0, 0.0));
    }

    fn process(&mut self, frames: usize) {
        let n = frames.min(self.max_block);
        if n == 0 {
            return;
        }
        let g = self.volume_gain;
        if (g - 1.0).abs() > 1e-6 {
            for s in &mut self.buffers[0][..n] {
                *s *= g;
            }
            for s in &mut self.buffers[1][..n] {
                *s *= g;
            }
        }
        self.maximizer.process(&mut self.buffers, n);
        self.loudness.process(&self.buffers, n);
        self.peak_l.process(&self.buffers[0][..n]);
        self.peak_r.process(&self.buffers[1][..n]);
    }

    fn reset(&mut self) {
        self.maximizer.reset();
        self.loudness.reset();
        self.peak_l.reset();
        self.peak_r.reset();
    }

    fn peak_linear(&self) -> f32 {
        let db = self.peak_l.level_db().max(self.peak_r.level_db());
        if !db.is_finite() || db <= -72.0 {
            0.0
        } else {
            db_to_gain(db).clamp(0.0, 1.0)
        }
    }
}

// ─────────────────────────── C-ABI WASM Exports ───────────────────────────

#[unsafe(no_mangle)]
pub extern "C" fn gw_dsp_abi_version() -> u32 {
    1
}

#[unsafe(no_mangle)]
pub extern "C" fn gw_dsp_plugin_count() -> u32 {
    soundcraft_dsp::plugins().len() as u32
}

/// Exposes `soundcraft-dsp`'s constant-power stereo pan gain for the left channel (-1..1).
#[unsafe(no_mangle)]
pub extern "C" fn gw_mix_pan_left_gain(pan: f32) -> f32 {
    pan_gains(pan.clamp(-1.0, 1.0), PanLaw::Minus3).0
}

#[unsafe(no_mangle)]
pub extern "C" fn gw_track_create(sample_rate: f32, max_block: usize) -> *mut TrackChain {
    Box::into_raw(Box::new(TrackChain::new(sample_rate, max_block)))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_destroy(ptr: *mut TrackChain) {
    if !ptr.is_null() {
        unsafe {
            drop(Box::from_raw(ptr));
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_left_ptr(ptr: *mut TrackChain) -> *mut f32 {
    if ptr.is_null() {
        return core::ptr::null_mut();
    }
    unsafe { (*ptr).buffers[0].as_mut_ptr() }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_right_ptr(ptr: *mut TrackChain) -> *mut f32 {
    if ptr.is_null() {
        return core::ptr::null_mut();
    }
    unsafe { (*ptr).buffers[1].as_mut_ptr() }
}

#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn gw_track_set_params(
    ptr: *mut TrackChain,
    eq_low_db: f32,
    eq_mid_db: f32,
    eq_high_db: f32,
    comp_enabled: u32,
    comp_threshold: f32,
    comp_ratio: f32,
    saturation: f32,
    chorus_mix: f32,
    delay_mix: f32,
    delay_time_sec: f32,
    reverb_mix: f32,
    pan: f32,
    volume_db: f32,
) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).set_params(
            eq_low_db,
            eq_mid_db,
            eq_high_db,
            comp_enabled != 0,
            comp_threshold,
            comp_ratio,
            saturation,
            chorus_mix,
            delay_mix,
            delay_time_sec,
            reverb_mix,
            pan,
            volume_db,
        );
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_process(ptr: *mut TrackChain, frames: usize) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).process(frames);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_reset(ptr: *mut TrackChain) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).reset();
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_track_gain_reduction_db(ptr: *mut TrackChain) -> f32 {
    if ptr.is_null() {
        return 0.0;
    }
    unsafe { (*ptr).comp.gain_reduction_db() }
}

#[unsafe(no_mangle)]
pub extern "C" fn gw_master_create(sample_rate: f32, max_block: usize) -> *mut MasterBus {
    Box::into_raw(Box::new(MasterBus::new(sample_rate, max_block)))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_destroy(ptr: *mut MasterBus) {
    if !ptr.is_null() {
        unsafe {
            drop(Box::from_raw(ptr));
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_left_ptr(ptr: *mut MasterBus) -> *mut f32 {
    if ptr.is_null() {
        return core::ptr::null_mut();
    }
    unsafe { (*ptr).buffers[0].as_mut_ptr() }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_right_ptr(ptr: *mut MasterBus) -> *mut f32 {
    if ptr.is_null() {
        return core::ptr::null_mut();
    }
    unsafe { (*ptr).buffers[1].as_mut_ptr() }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_set_params(
    ptr: *mut MasterBus,
    volume_db: f32,
    threshold_db: f32,
    ceiling_db: f32,
) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).set_params(volume_db, threshold_db, ceiling_db);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_process(ptr: *mut MasterBus, frames: usize) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).process(frames);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_reset(ptr: *mut MasterBus) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        (*ptr).reset();
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_peak_linear(ptr: *mut MasterBus) -> f32 {
    if ptr.is_null() {
        return 0.0;
    }
    unsafe { (*ptr).peak_linear() }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_momentary_lufs(ptr: *mut MasterBus) -> f32 {
    if ptr.is_null() {
        return -70.0;
    }
    let v = unsafe { (*ptr).loudness.momentary_lufs() };
    if v.is_finite() { v } else { -70.0 }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_short_term_lufs(ptr: *mut MasterBus) -> f32 {
    if ptr.is_null() {
        return -70.0;
    }
    let v = unsafe { (*ptr).loudness.short_term_lufs() };
    if v.is_finite() { v } else { -70.0 }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_true_peak_db(ptr: *mut MasterBus) -> f32 {
    if ptr.is_null() {
        return -96.0;
    }
    let v = unsafe { (*ptr).loudness.true_peak_db() };
    if v.is_finite() { v } else { -96.0 }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn gw_master_gain_reduction_db(ptr: *mut MasterBus) -> f32 {
    if ptr.is_null() {
        return 0.0;
    }
    unsafe { (*ptr).maximizer.gain_reduction_db() }
}
