//! Headless Gleedwave Cut WASM color grading, broadcast video scopes, LUT parser,
//! and MP4/MOV/MKV/WebM container probing engine built on `filmcraft-color`,
//! `filmcraft-scopes`, `filmcraft-isobmff`, and `filmcraft-matroska` (MIT OR Apache-2.0).

use filmcraft_color::{Lut, Matrix};
use filmcraft_scopes::{
    ParadeType, Params, Signal, WaveformType, histogram, paint, parade, vectorscope_yuv, waveform,
};
use serde::Serialize;
use std::alloc::{Layout, alloc as rust_alloc, dealloc as rust_dealloc};
use std::cell::RefCell;

thread_local! {
    static OUT_BUF: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn engine_version() -> u32 {
    1
}

#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let size = len.max(1);
    match Layout::from_size_align(size, 1) {
        Ok(layout) => unsafe { rust_alloc(layout) },
        Err(_) => core::ptr::null_mut(),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() {
        return;
    }
    let size = len.max(1);
    if let Ok(layout) = Layout::from_size_align(size, 1) {
        unsafe { rust_dealloc(ptr, layout) };
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn last_buf_len() -> usize {
    OUT_BUF.with(|b| b.borrow().len())
}

/// Packed grade parameters (27 f32s):
/// 0: exposure, 1: contrast, 2: pivot, 3: saturation, 4: vibrance,
/// 5: temperature, 6: tint, 7: whites, 8: blacks, 9: shadows, 10: highlights,
/// 11..14: lift (r,g,b,y), 15..18: gamma (r,g,b,y),
/// 19..22: gain (r,g,b,y), 23..26: offset (r,g,b,y)
fn grade_rgb(r_in: f32, g_in: f32, b_in: f32, g: &[f32; 27]) -> [f32; 3] {
    let exp = 2.0_f32.powf(g[0] * 0.55);
    let contrast = g[1] / 100.0;
    let pivot = (g[2] / 100.0).clamp(0.15, 0.85);
    let sat = (g[3] + g[4] * 0.55) / 100.0;
    let temp = g[5] / 250.0;
    let tint = g[6] / 280.0;
    let whites = g[7] * 0.0018;
    let blacks = g[8] * 0.0018;
    let shadows = g[9] * 0.0012;
    let highlights = g[10] * 0.0018;

    let apply = |val: f32, lift_c: f32, gamma_c: f32, gain_c: f32, off_c: f32, shift: f32| -> f32 {
        let mut v = val * exp;
        let lift_amt = (lift_c + g[14]) * 0.22 + shadows + blacks;
        let gain_amt = 1.0 + (gain_c + g[22]) * 0.45 + highlights + whites;
        let gamma_exp = (1.0 / (1.0 + (gamma_c + g[18]) * 0.55)).max(0.35);
        v = v * gain_amt + lift_amt * (1.0 - v) + (off_c + g[26]) * 0.22 + shift;
        v = v.clamp(0.0, 1.0).powf(gamma_exp);
        ((v - pivot) * contrast + pivot).clamp(0.0, 1.0)
    };

    let mut r = apply(r_in, g[11], g[15], g[19], g[23], temp + tint * 0.4);
    let mut gr = apply(g_in, g[12], g[16], g[20], g[24], -tint);
    let mut b = apply(b_in, g[13], g[17], g[21], g[25], -temp + tint * 0.4);

    let luma = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    r = (luma + (r - luma) * sat).clamp(0.0, 1.0);
    gr = (luma + (gr - luma) * sat).clamp(0.0, 1.0);
    b = (luma + (b - luma) * sat).clamp(0.0, 1.0);
    [r, gr, b]
}

/// Renders a real broadcast video scope via `filmcraft-scopes` directly into an RGBA8 buffer.
/// `mode`: 0 = Waveform (RGB), 1 = RGB Parade, 2 = Vectorscope (YUV), 3 = Histogram.
/// Writes `(width, height)` into `out_dims_ptr[0..2]` and returns the RGBA8 pointer.
#[unsafe(no_mangle)]
pub extern "C" fn render_scope_rgba(
    rgba_ptr: *const u8,
    src_w: u32,
    src_h: u32,
    mode: u32,
    grade_ptr: *const f32,
    out_dims_ptr: *mut u32,
) -> *const u8 {
    let w = src_w as usize;
    let h = src_h as usize;
    if rgba_ptr.is_null() || w == 0 || h == 0 || out_dims_ptr.is_null() {
        return core::ptr::null();
    }

    let px = unsafe { core::slice::from_raw_parts(rgba_ptr, w * h * 4) };
    let mut grade = [0.0f32; 27];
    grade[1] = 100.0; // contrast
    grade[2] = 50.0; // pivot
    grade[3] = 100.0; // saturation
    if !grade_ptr.is_null() {
        let src_g = unsafe { core::slice::from_raw_parts(grade_ptr, 27) };
        grade.copy_from_slice(src_g);
    }

    let mut rgb = Vec::with_capacity(w * h);
    for chunk in px.chunks_exact(4) {
        let r = chunk[0] as f32 / 255.0;
        let g = chunk[1] as f32 / 255.0;
        let b = chunk[2] as f32 / 255.0;
        rgb.push(grade_rgb(r, g, b, &grade));
    }

    let signal = Signal { w, h, rgb };
    let params = Params {
        matrix: Matrix::Bt709,
        clamp: true,
        rows: 160,
        vector_size: 161,
    };

    let (out_w, out_h, rgba) = match mode {
        0 => {
            let wf = waveform(&signal, WaveformType::Rgb, &params);
            let reference = paint::waveform_reference(wf.per_column);
            let layers: Vec<(&filmcraft_scopes::Grid, [f32; 3])> = wf
                .traces
                .iter()
                .zip([[0.96, 0.34, 0.38], [0.28, 0.88, 0.52], [0.28, 0.64, 0.99]])
                .collect();
            paint::grids(&layers, reference, 1.35)
        }
        1 => {
            let pd = parade(&signal, ParadeType::Rgb, &params);
            let reference = paint::waveform_reference(pd.per_column);
            let cols = [
                [0.97, 0.36, 0.38],
                [0.26, 0.88, 0.52],
                [0.32, 0.66, 0.99],
            ];
            let mut panels = Vec::with_capacity(3);
            for (trace, col) in pd.traces.iter().zip(cols) {
                panels.push(paint::grids(&[(trace, col)], reference, 1.35));
            }
            if panels.len() == 3 {
                let pw = panels[0].0;
                let ph = panels[0].1;
                let total_w = pw * 3;
                let mut combined = vec![0u8; total_w * ph * 4];
                for y in 0..ph {
                    for (p_idx, (_, _, buf)) in panels.iter().enumerate() {
                        let src_row = &buf[y * pw * 4..(y + 1) * pw * 4];
                        let dst_start = (y * total_w + p_idx * pw) * 4;
                        combined[dst_start..dst_start + pw * 4].copy_from_slice(src_row);
                    }
                }
                (total_w, ph, combined)
            } else {
                (1, 1, vec![0, 0, 0, 0])
            }
        }
        2 => {
            let vs = vectorscope_yuv(&signal, &params);
            paint::vectorscope(&vs, [0.22, 0.74, 0.97], 1.45, true)
        }
        _ => {
            let hist = histogram(&signal, &params);
            let hw = 256usize;
            let hh = 140usize;
            let mut out = vec![0u8; hw * hh * 4];
            let max_bin = hist
                .r
                .iter()
                .chain(hist.g.iter())
                .chain(hist.b.iter())
                .copied()
                .max()
                .unwrap_or(1)
                .max(1) as f32;
            for x in 0..hw {
                let hr = ((hist.r[x] as f32 / max_bin).sqrt() * (hh - 4) as f32) as usize;
                let hg = ((hist.g[x] as f32 / max_bin).sqrt() * (hh - 4) as f32) as usize;
                let hb = ((hist.b[x] as f32 / max_bin).sqrt() * (hh - 4) as f32) as usize;
                let hy = ((hist.y[x] as f32 / max_bin).sqrt() * (hh - 4) as f32) as usize;
                for y in 0..hh {
                    let from_bottom = hh - 1 - y;
                    let mut r = 0u16;
                    let mut g = 0u16;
                    let mut b = 0u16;
                    if from_bottom < hr {
                        r += 185;
                    }
                    if from_bottom < hg {
                        g += 185;
                    }
                    if from_bottom < hb {
                        b += 210;
                    }
                    if from_bottom == hy {
                        r += 95;
                        g += 95;
                        b += 95;
                    }
                    let a = r.max(g).max(b).min(255) as u8;
                    let idx = (y * hw + x) * 4;
                    out[idx] = r.min(255) as u8;
                    out[idx + 1] = g.min(255) as u8;
                    out[idx + 2] = b.min(255) as u8;
                    out[idx + 3] = a;
                }
            }
            (hw, hh, out)
        }
    };

    unsafe {
        *out_dims_ptr = out_w as u32;
        *out_dims_ptr.add(1) = out_h as u32;
    }

    OUT_BUF.with(|cell| {
        let mut guard = cell.borrow_mut();
        *guard = rgba;
        guard.as_ptr()
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MediaProbeReport {
    ok: bool,
    engine: &'static str,
    container: String,
    codec_label: String,
    video_codec: Option<String>,
    audio_codec: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    track_count: usize,
}

/// Probes MP4/MOV (`filmcraft-isobmff`) and WebM/MKV (`filmcraft-matroska`) headers.
#[unsafe(no_mangle)]
pub extern "C" fn probe_media_container(bytes_ptr: *const u8, bytes_len: usize) -> *const u8 {
    let bytes = if bytes_ptr.is_null() || bytes_len == 0 {
        &[][..]
    } else {
        unsafe { core::slice::from_raw_parts(bytes_ptr, bytes_len) }
    };

    let report = probe_bytes(bytes);
    let json = serde_json::to_vec(&report).unwrap_or_else(|_| b"{\"ok\":false}".to_vec());

    OUT_BUF.with(|cell| {
        let mut guard = cell.borrow_mut();
        *guard = json;
        guard.as_ptr()
    })
}

fn probe_bytes(bytes: &[u8]) -> MediaProbeReport {
    // 1. Try ISO BMFF (MP4 / MOV)
    if let Ok(mp4) = filmcraft_isobmff::open(bytes) {
        let mut v_codec = None;
        let mut a_codec = None;
        let mut width = None;
        let mut height = None;
        for track in &mp4.tracks {
            if let Some(entry) = track.entries.first() {
                let code = String::from_utf8_lossy(&entry.format.0).trim().to_string();
                match track.kind {
                    filmcraft_isobmff::TrackKind::Video => {
                        if v_codec.is_none() {
                            v_codec = Some(pretty_fourcc(&code));
                            let (w, h) = entry
                                .video
                                .as_ref()
                                .map(|v| (u32::from(v.width), u32::from(v.height)))
                                .unwrap_or((track.width, track.height));
                            if w > 0 && h > 0 {
                                width = Some(w);
                                height = Some(h);
                            }
                        }
                    }
                    filmcraft_isobmff::TrackKind::Audio => {
                        if a_codec.is_none() {
                            a_codec = Some(pretty_fourcc(&code));
                        }
                    }
                    _ => {}
                }
            }
        }
        let codec_label = match (&v_codec, &a_codec) {
            (Some(v), Some(a)) => format!("MP4 · {v} / {a}"),
            (Some(v), None) => format!("MP4 · {v}"),
            (None, Some(a)) => format!("MP4 · {a}"),
            (None, None) => "MP4 / MOV".to_string(),
        };
        return MediaProbeReport {
            ok: true,
            engine: "gleedwave-cut-filmcraft-wasm",
            container: "isobmff".into(),
            codec_label,
            video_codec: v_codec,
            audio_codec: a_codec,
            width,
            height,
            track_count: mp4.tracks.len(),
        };
    }

    // 2. Try Matroska / WebM
    if let Ok(mkv) = filmcraft_matroska::open(bytes) {
        let mut v_codec = None;
        let mut a_codec = None;
        let mut width = None;
        let mut height = None;
        for track in &mkv.tracks {
            let name = format!("{:?}", track.codec);
            match track.kind {
                filmcraft_matroska::TrackKind::Video => {
                    if v_codec.is_none() {
                        v_codec = Some(name);
                        if let Some(v) = track.video.as_ref() {
                            if v.pixel_width > 0 && v.pixel_height > 0 {
                                width = Some(v.pixel_width);
                                height = Some(v.pixel_height);
                            }
                        }
                    }
                }
                filmcraft_matroska::TrackKind::Audio => {
                    if a_codec.is_none() {
                        a_codec = Some(name);
                    }
                }
                _ => {}
            }
        }
        let codec_label = match (&v_codec, &a_codec) {
            (Some(v), Some(a)) => format!("WebM/MKV · {v} / {a}"),
            (Some(v), None) => format!("WebM/MKV · {v}"),
            (None, Some(a)) => format!("WebM/MKV · {a}"),
            (None, None) => "WebM / MKV".to_string(),
        };
        return MediaProbeReport {
            ok: true,
            engine: "gleedwave-cut-filmcraft-wasm",
            container: "matroska".into(),
            codec_label,
            video_codec: v_codec,
            audio_codec: a_codec,
            width,
            height,
            track_count: mkv.tracks.len(),
        };
    }

    MediaProbeReport {
        ok: false,
        engine: "gleedwave-cut-filmcraft-wasm",
        container: "unknown".into(),
        codec_label: String::new(),
        video_codec: None,
        audio_codec: None,
        width: None,
        height: None,
        track_count: 0,
    }
}

fn pretty_fourcc(code: &str) -> String {
    match code {
        "avc1" | "avc3" => "H.264/AVC".into(),
        "hvc1" | "hev1" => "H.265/HEVC".into(),
        "av01" => "AV1".into(),
        "vp09" => "VP9".into(),
        "mp4a" => "AAC".into(),
        "Opus" => "Opus".into(),
        "apch" | "apcn" | "apcs" | "apco" | "ap4h" => "ProRes".into(),
        other => other.to_uppercase(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LutParseReport {
    ok: bool,
    title: String,
    has1d: bool,
    has3d: bool,
    size3d: usize,
    error: Option<String>,
}

/// Validates and parses `.cube` or `.3dl` LUT files via `filmcraft-color`.
#[unsafe(no_mangle)]
pub extern "C" fn parse_cube_lut_info(text_ptr: *const u8, text_len: usize) -> *const u8 {
    let text = if text_ptr.is_null() || text_len == 0 {
        ""
    } else {
        let slice = unsafe { core::slice::from_raw_parts(text_ptr, text_len) };
        core::str::from_utf8(slice).unwrap_or("")
    };

    let report = match Lut::parse(text, None) {
        Ok(lut) => LutParseReport {
            ok: true,
            title: lut.title,
            has1d: lut.shaper.is_some(),
            has3d: lut.cube.is_some(),
            size3d: lut.cube.as_ref().map_or(0, |c| c.size),
            error: None,
        },
        Err(err) => LutParseReport {
            ok: false,
            title: String::new(),
            has1d: false,
            has3d: false,
            size3d: 0,
            error: Some(err),
        },
    };

    let json = serde_json::to_vec(&report).unwrap_or_else(|_| b"{\"ok\":false}".to_vec());
    OUT_BUF.with(|cell| {
        let mut guard = cell.borrow_mut();
        *guard = json;
        guard.as_ptr()
    })
}
