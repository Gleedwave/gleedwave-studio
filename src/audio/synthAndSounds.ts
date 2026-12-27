import { encodeAudioBufferToWav } from '../lib/audioCleanup';
import {
  extractWaveformPeaks,
  getCachedAudioBuffer,
  saveAudioAsset,
  setCachedAudioBuffer,
} from './audioAssetStore';
export type DrumLaneId = 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'perc';
export type SynthPresetId = 'electric-piano' | 'warm-pad' | 'pluck' | 'bass' | 'saw-lead';
export interface DrumPattern {
  enabled: boolean;
  swing: number;
  steps: Record<DrumLaneId, number[]>;
}

export interface ProceduralSoundMeta {
  id: string;
  name: string;
  category: 'Drums' | 'Chords' | 'Melody' | 'Risers' | 'SFX';
  durationSec: number;
  bpm: number;
  color: string;
  description: string;
}

export const FREE_SOUND_CATALOG: ProceduralSoundMeta[] = [
  {
    id: 'proc-drum-boombap',
    name: 'Boom Bap Groove 120',
    category: 'Drums',
    durationSec: 8,
    bpm: 120,
    color: '#ef4444',
    description: 'Punchy dusty kick, crisp snare & swung 16th hats',
  },
  {
    id: 'proc-drum-house',
    name: 'Deep House 4-on-Floor',
    category: 'Drums',
    durationSec: 8,
    bpm: 120,
    color: '#f97316',
    description: 'Driving four-on-the-floor club beat with open hats',
  },
  {
    id: 'proc-drum-trap',
    name: 'Modern 808 Hat Roll',
    category: 'Drums',
    durationSec: 8,
    bpm: 120,
    color: '#ec4899',
    description: 'Subby 808 kick, tight clap & triplet hi-hat rolls',
  },
  {
    id: 'proc-chord-rhodes',
    name: 'Neo-Soul Rhodes Cmaj9',
    category: 'Chords',
    durationSec: 16,
    bpm: 120,
    color: '#3b82f6',
    description: 'Warm electric piano progression (Cmaj9 – Am9 – Fmaj7 – G13)',
  },
  {
    id: 'proc-chord-pad',
    name: 'Analog Synthwave Pad',
    category: 'Chords',
    durationSec: 16,
    bpm: 120,
    color: '#6366f1',
    description: 'Lush stereo detuned pad swell in C Major / A Minor',
  },
  {
    id: 'proc-melody-pluck',
    name: 'Shimmer Pluck Hook',
    category: 'Melody',
    durationSec: 12,
    bpm: 120,
    color: '#14b8a6',
    description: 'Catchy syncopated pentatonic synth pluck topline',
  },
  {
    id: 'proc-bass-sub',
    name: 'Warm Moog Bassline',
    category: 'Melody',
    durationSec: 8,
    bpm: 120,
    color: '#8b5cf6',
    description: 'Rolling octave sub-bass groove locked to 120 BPM',
  },
  {
    id: 'proc-riser-sweep',
    name: 'Air Sweep Riser 4s',
    category: 'Risers',
    durationSec: 4,
    bpm: 120,
    color: '#06b6d4',
    description: 'Filtered white-noise tension build for chorus drops',
  },
  {
    id: 'proc-riser-subdrop',
    name: 'Cinematic Sub Drop',
    category: 'Risers',
    durationSec: 3,
    bpm: 120,
    color: '#0284c7',
    description: 'Pitch-diving 90Hz to 32Hz sub impact transition',
  },
  {
    id: 'proc-sfx-shimmer',
    name: 'Glass Bell Hit',
    category: 'SFX',
    durationSec: 2.5,
    bpm: 120,
    color: '#10b981',
    description: 'Crystalline harmonic chord accent for section starts',
  },
  {
    id: 'proc-sfx-vinyl',
    name: 'Lo-Fi Tape Texture',
    category: 'SFX',
    durationSec: 8,
    bpm: 120,
    color: '#a855f7',
    description: 'Subtle analog warmth & soft vinyl crackle bed',
  },
];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

let sharedNoiseBufferCache: WeakMap<BaseAudioContext, AudioBuffer> = new WeakMap();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = sharedNoiseBufferCache.get(ctx);
  if (existing) return existing;
  const len = Math.floor(ctx.sampleRate * 1.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic PRNG so offline renders are reproducible
  let seed = 1337;
  for (let i = 0; i < len; i += 1) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 1073741823.5) - 1;
  }
  sharedNoiseBufferCache.set(ctx, buf);
  return buf;
}

/**
 * Triggers a single drum hit into any BaseAudioContext (live AudioContext or OfflineAudioContext).
 */
export function triggerDrumVoice(
  ctx: BaseAudioContext,
  destination: AudioNode,
  lane: DrumLaneId,
  time: number,
  velocity = 0.9,
): void {
  const vel = Math.max(0.05, Math.min(1, velocity));

  if (lane === 'kick') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.34);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.95 * vel, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.38);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(time);
    osc.stop(time + 0.4);
    return;
  }

  if (lane === 'snare') {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(950, time);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55 * vel, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(destination);
    noise.start(time);
    noise.stop(time + 0.21);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(115, time + 0.08);
    oGain.gain.setValueAtTime(0.55 * vel, time);
    oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(oGain);
    oGain.connect(destination);
    osc.start(time);
    osc.stop(time + 0.14);
    return;
  }

  if (lane === 'clap') {
    const delays = [0, 0.011, 0.022, 0.036];
    delays.forEach((d, idx) => {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, time + d);
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      const tail = idx === delays.length - 1 ? 0.18 : 0.028;
      g.gain.setValueAtTime(0.45 * vel, time + d);
      g.gain.exponentialRampToValueAtTime(0.001, time + d + tail);
      noise.connect(bp);
      bp.connect(g);
      g.connect(destination);
      noise.start(time + d);
      noise.stop(time + d + tail + 0.02);
    });
    return;
  }

  if (lane === 'hihat' || lane === 'openhat') {
    const decay = lane === 'openhat' ? 0.26 : 0.055;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(lane === 'openhat' ? 6200 : 7600, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32 * vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + decay);
    noise.connect(hp);
    hp.connect(g);
    g.connect(destination);
    noise.start(time);
    noise.stop(time + decay + 0.02);
    return;
  }

  // perc: woodblock / rim percussion
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(640, time);
  osc.frequency.exponentialRampToValueAtTime(340, time + 0.045);
  gain.gain.setValueAtTime(0.42 * vel, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(time);
  osc.stop(time + 0.1);
}

/**
 * Plays a single synth note with preset voice design into any BaseAudioContext.
 */
export function triggerSynthNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  preset: SynthPresetId,
  midiNote: number,
  startTime: number,
  durationSec = 0.55,
  velocity = 0.78,
): void {
  const freq = midiToFreq(midiNote);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const dur = Math.max(0.08, durationSec);

  const master = ctx.createGain();
  master.connect(destination);

  if (preset === 'electric-piano') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.26 * vel, startTime);
    tineGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(0.24, dur));

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, startTime);
    bodyGain.gain.linearRampToValueAtTime(0.48 * vel, startTime + 0.01);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.35);

    osc1.connect(bodyGain);
    osc2.connect(tineGain);
    bodyGain.connect(master);
    tineGain.connect(master);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.38);
    osc2.stop(startTime + dur + 0.38);
    return;
  }

  if (preset === 'warm-pad') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, startTime);
    filter.frequency.linearRampToValueAtTime(2200, startTime + Math.min(0.4, dur * 0.6));
    filter.frequency.exponentialRampToValueAtTime(750, startTime + dur + 0.6);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(freq * 0.997, startTime);
    oscB.frequency.setValueAtTime(freq * 1.004, startTime);

    master.gain.setValueAtTime(0.001, startTime);
    master.gain.linearRampToValueAtTime(0.26 * vel, startTime + 0.18);
    master.gain.setValueAtTime(0.22 * vel, startTime + dur);
    master.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.65);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(master);
    oscA.start(startTime);
    oscB.start(startTime);
    oscA.stop(startTime + dur + 0.7);
    oscB.stop(startTime + dur + 0.7);
    return;
  }

  if (preset === 'pluck') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(Math.min(7200, freq * 8), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), startTime + 0.16);

    master.gain.setValueAtTime(0.001, startTime);
    master.gain.linearRampToValueAtTime(0.42 * vel, startTime + 0.005);
    master.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(dur, 0.36) + 0.1);

    osc.connect(filter);
    filter.connect(master);
    osc.start(startTime);
    osc.stop(startTime + Math.min(dur, 0.36) + 0.14);
    return;
  }

  if (preset === 'bass') {
    const subFreq = freq > 220 ? freq / 2 : freq;
    const oscSub = ctx.createOscillator();
    const oscSaw = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSaw.type = 'sawtooth';
    oscSub.frequency.setValueAtTime(subFreq, startTime);
    oscSaw.frequency.setValueAtTime(subFreq, startTime);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, startTime);
    lp.frequency.exponentialRampToValueAtTime(240, startTime + 0.22);

    const sawGain = ctx.createGain();
    sawGain.gain.value = 0.35;

    master.gain.setValueAtTime(0.001, startTime);
    master.gain.linearRampToValueAtTime(0.55 * vel, startTime + 0.008);
    master.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.12);

    oscSub.connect(master);
    oscSaw.connect(lp);
    lp.connect(sawGain);
    sawGain.connect(master);

    oscSub.start(startTime);
    oscSaw.start(startTime);
    oscSub.stop(startTime + dur + 0.16);
    oscSaw.stop(startTime + dur + 0.16);
    return;
  }

  // saw-lead
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'sawtooth';
  osc1.frequency.setValueAtTime(freq * 0.996, startTime);
  osc2.frequency.setValueAtTime(freq * 1.005, startTime);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4200, startTime);
  lp.Q.value = 1.4;

  master.gain.setValueAtTime(0.001, startTime);
  master.gain.linearRampToValueAtTime(0.32 * vel, startTime + 0.015);
  master.gain.setValueAtTime(0.28 * vel, startTime + dur);
  master.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.18);

  osc1.connect(lp);
  osc2.connect(lp);
  lp.connect(master);
  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + dur + 0.22);
  osc2.stop(startTime + dur + 0.22);
}

/**
 * Renders a 16-step DrumPattern offline into an AudioBuffer (default 2 bars = 32 steps).
 */
export async function renderDrumPatternToBuffer(
  pattern: DrumPattern,
  bpm: number,
  bars = 2,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const stepSec = 60 / Math.max(40, bpm) / 4;
  const totalSteps = bars * 16;
  const durationSec = totalSteps * stepSec;
  const offline = new OfflineAudioContext(
    2,
    Math.max(1, Math.ceil((durationSec + 0.4) * sampleRate)),
    sampleRate,
  );
  const lanes: DrumLaneId[] = ['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc'];

  for (let s = 0; s < totalSteps; s += 1) {
    const idx = s % 16;
    const swingOffset = idx % 2 === 1 ? pattern.swing * stepSec : 0;
    const time = s * stepSec + swingOffset;
    for (const lane of lanes) {
      const vel = pattern.steps[lane]?.[idx] ?? 0;
      if (vel > 0.05) {
        triggerDrumVoice(offline, offline.destination, lane, time, vel);
      }
    }
  }

  return offline.startRendering();
}

/**
 * Generates any built-in procedural Free Sound Library asset into a cached AudioBuffer & WAV Blob.
 */
export async function ensureProceduralSoundAsset(
  soundId: string,
  bpm = 120,
): Promise<{ buffer: AudioBuffer; peaks: number[]; durationSec: number; blob: Blob }> {
  const existing = getCachedAudioBuffer(soundId);
  if (existing) {
    const blob = encodeAudioBufferToWav(existing);
    return {
      buffer: existing,
      peaks: extractWaveformPeaks(existing, 64),
      durationSec: Number(existing.duration.toFixed(2)),
      blob,
    };
  }

  const meta =
    FREE_SOUND_CATALOG.find((s) => s.id === soundId) ?? FREE_SOUND_CATALOG[0];
  const sampleRate = 44100;
  const durationSec = meta.durationSec;
  const length = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const beatSec = 60 / Math.max(60, bpm);
  const stepSec = beatSec / 4;

  if (soundId === 'proc-drum-boombap' || soundId === 'proc-drum-house' || soundId === 'proc-drum-trap') {
    const totalSteps = Math.floor(durationSec / stepSec);
    for (let s = 0; s < totalSteps; s += 1) {
      const i = s % 16;
      const t = s * stepSec + (soundId === 'proc-drum-boombap' && i % 2 === 1 ? stepSec * 0.1 : 0);
      if (t >= durationSec - 0.05) break;

      if (soundId === 'proc-drum-boombap') {
        if (i === 0 || i === 7 || i === 10) triggerDrumVoice(offline, offline.destination, 'kick', t, 0.95);
        if (i === 4 || i === 12) triggerDrumVoice(offline, offline.destination, 'snare', t, 0.88);
        if (i % 2 === 0) triggerDrumVoice(offline, offline.destination, 'hihat', t, i % 4 === 0 ? 0.72 : 0.48);
        if (i === 14) triggerDrumVoice(offline, offline.destination, 'openhat', t, 0.52);
      } else if (soundId === 'proc-drum-house') {
        if (i % 4 === 0) triggerDrumVoice(offline, offline.destination, 'kick', t, 0.96);
        if (i === 4 || i === 12) triggerDrumVoice(offline, offline.destination, 'clap', t, 0.85);
        if (i % 4 === 2) triggerDrumVoice(offline, offline.destination, 'openhat', t, 0.66);
        if (i % 2 === 1) triggerDrumVoice(offline, offline.destination, 'hihat', t, 0.35);
      } else {
        if (i === 0 || i === 6 || i === 10) triggerDrumVoice(offline, offline.destination, 'kick', t, 0.98);
        if (i === 8) triggerDrumVoice(offline, offline.destination, 'clap', t, 0.9);
        triggerDrumVoice(offline, offline.destination, 'hihat', t, i % 2 === 0 ? 0.65 : 0.38);
        if (i === 13 || i === 14) {
          triggerDrumVoice(offline, offline.destination, 'hihat', t + stepSec * 0.5, 0.45);
        }
      }
    }
  } else if (soundId === 'proc-chord-rhodes' || soundId === 'proc-chord-pad') {
    const chords = [
      [60, 64, 67, 71, 74], // Cmaj9
      [57, 60, 64, 67, 71], // Am9
      [53, 57, 60, 64, 67], // Fmaj9
      [55, 59, 62, 65, 69], // G13
    ];
    const preset: SynthPresetId = soundId === 'proc-chord-rhodes' ? 'electric-piano' : 'warm-pad';
    const chordDur = durationSec / chords.length;
    chords.forEach((notes, idx) => {
      const start = idx * chordDur;
      notes.forEach((n, ni) => {
        triggerSynthNote(
          offline,
          offline.destination,
          preset,
          n,
          start + ni * 0.018,
          chordDur - 0.15,
          0.42,
        );
      });
    });
  } else if (soundId === 'proc-melody-pluck') {
    const scale = [72, 74, 76, 79, 81, 84, 79, 76, 74, 72, 76, 79];
    const noteStep = beatSec * 0.75;
    let t = 0;
    let idx = 0;
    while (t < durationSec - 0.25) {
      const note = scale[idx % scale.length];
      triggerSynthNote(offline, offline.destination, 'pluck', note, t, noteStep * 0.8, 0.62);
      t += noteStep;
      idx += 1;
    }
  } else if (soundId === 'proc-bass-sub') {
    const bassNotes = [36, 36, 48, 36, 45, 45, 43, 41];
    const noteStep = durationSec / bassNotes.length;
    bassNotes.forEach((n, i) => {
      triggerSynthNote(offline, offline.destination, 'bass', n, i * noteStep, noteStep * 0.85, 0.72);
    });
  } else if (soundId === 'proc-riser-sweep') {
    const noise = offline.createBufferSource();
    noise.buffer = getNoiseBuffer(offline);
    noise.loop = true;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.5;
    bp.frequency.setValueAtTime(220, 0);
    bp.frequency.exponentialRampToValueAtTime(5200, durationSec - 0.1);
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.01, 0);
    gain.gain.exponentialRampToValueAtTime(0.65, durationSec - 0.08);
    gain.gain.linearRampToValueAtTime(0.001, durationSec);
    noise.connect(bp);
    bp.connect(gain);
    gain.connect(offline.destination);
    noise.start(0);
    noise.stop(durationSec);
  } else if (soundId === 'proc-riser-subdrop') {
    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, 0);
    osc.frequency.exponentialRampToValueAtTime(30, durationSec - 0.1);
    gain.gain.setValueAtTime(0.85, 0);
    gain.gain.exponentialRampToValueAtTime(0.001, durationSec);
    osc.connect(gain);
    gain.connect(offline.destination);
    osc.start(0);
    osc.stop(durationSec);
  } else if (soundId === 'proc-sfx-shimmer') {
    [72, 79, 83, 86, 91].forEach((n, i) => {
      triggerSynthNote(offline, offline.destination, 'electric-piano', n, i * 0.055, 1.8, 0.45);
    });
  } else {
    // Lo-Fi vinyl texture
    const noise = offline.createBufferSource();
    noise.buffer = getNoiseBuffer(offline);
    noise.loop = true;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;
    const g = offline.createGain();
    g.gain.value = 0.07;
    noise.connect(bp);
    bp.connect(g);
    g.connect(offline.destination);
    noise.start(0);
    noise.stop(durationSec);
  }

  const buffer = await offline.startRendering();
  setCachedAudioBuffer(soundId, buffer);
  const peaks = extractWaveformPeaks(buffer, 64);
  const blob = encodeAudioBufferToWav(buffer);

  await saveAudioAsset(
    {
      id: soundId,
      name: meta.name,
      mime: 'audio/wav',
      blob,
      durationSec: Number(buffer.duration.toFixed(2)),
      peaks,
      updatedAt: Date.now(),
    },
    buffer,
  );

  return {
    buffer,
    peaks,
    durationSec: Number(buffer.duration.toFixed(2)),
    blob,
  };
}
