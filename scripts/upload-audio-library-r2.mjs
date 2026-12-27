#!/usr/bin/env node
/**
 * Generates 36 curated CC0 1.0 Public Domain audio clips across 6 categories,
 * encodes them to compact stereo MP3 (44.1 kHz, 128 kbps) via ffmpeg,
 * uploads them to `r2://gleedwave-studio/audio/starter-library/` (served via
 * `https://templates.gleedwave.ai/audio/starter-library/`), and writes
 * `src/audio/soundLibrary.json`.
 *
 * Zero audio files are bundled in `dist/`.
 *
 * Usage:
 *   node scripts/upload-audio-library-r2.mjs --upload
 *   node scripts/upload-audio-library-r2.mjs --dry-run
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const UPLOAD = args.includes('--upload') && !DRY_RUN;
const BUCKET = process.env.R2_BUCKET || 'gleedwave-studio';
const R2_PREFIX = 'audio/starter-library';
const PUBLIC_BASE = 'https://templates.gleedwave.ai/audio/starter-library';
const SR = 44100;

const CATEGORY_COLORS = {
  'Drums & Beats': '#a855f7',
  'Bass & Synths': '#3b82f6',
  'Guitar & Keys': '#10b981',
  'Vocals & Spoken': '#7c6ff7',
  'Ambient & Nature': '#06b6d4',
  'Podcast & SFX': '#f59e0b',
};

const CLIPS = [
  // Drums & Beats (6)
  { id: 'boom-bap-120', title: 'Boom Bap Dusty Groove', category: 'Drums & Beats', bpm: 120, key: '-', durationSec: 4.0, kind: 'drum-boombap' },
  { id: 'deep-house-124', title: 'Deep House 4-on-Floor', category: 'Drums & Beats', bpm: 124, key: '-', durationSec: 3.87, kind: 'drum-house' },
  { id: 'trap-808-hat-roll', title: 'Modern Trap 808 Beat', category: 'Drums & Beats', bpm: 140, key: '-', durationSec: 3.43, kind: 'drum-trap' },
  { id: 'lofi-brush-kit', title: 'Lo-Fi Swung Brush Kit', category: 'Drums & Beats', bpm: 90, key: '-', durationSec: 5.33, kind: 'drum-lofi' },
  { id: 'afrobeat-perc-loop', title: 'Syncopated Shaker & Rim', category: 'Drums & Beats', bpm: 112, key: '-', durationSec: 4.29, kind: 'drum-perc' },
  { id: 'punchy-drum-fill', title: 'Studio Tom & Snare Fill', category: 'Drums & Beats', bpm: 120, key: '-', durationSec: 2.0, kind: 'drum-fill' },

  // Bass & Synths (6)
  { id: 'warm-sub-bass-bm', title: 'Warm Analog Sub Bass', category: 'Bass & Synths', bpm: 120, key: 'B Minor', durationSec: 4.0, kind: 'bass-sub' },
  { id: 'acid-303-line-am', title: 'Acid 303 Resonant Bass', category: 'Bass & Synths', bpm: 124, key: 'A Minor', durationSec: 3.87, kind: 'bass-acid' },
  { id: 'synthwave-pad-cm', title: 'Analog Synthwave Pad', category: 'Bass & Synths', bpm: 120, key: 'C Major', durationSec: 6.0, kind: 'synth-pad' },
  { id: 'shimmer-arp-em', title: 'Shimmer Pluck Arp', category: 'Bass & Synths', bpm: 120, key: 'E Minor', durationSec: 4.0, kind: 'synth-arp' },
  { id: 'deep-reese-bass-dm', title: 'Deep Reese Bass Drone', category: 'Bass & Synths', bpm: 128, key: 'D Minor', durationSec: 4.0, kind: 'bass-reese' },
  { id: 'future-supersaw-fm', title: 'Lush Supersaw Chords', category: 'Bass & Synths', bpm: 110, key: 'F Major', durationSec: 4.36, kind: 'synth-saw' },

  // Guitar & Keys (6)
  { id: 'rhodes-neo-soul-cm', title: 'Neo-Soul Electric Piano', category: 'Guitar & Keys', bpm: 95, key: 'C Major', durationSec: 5.05, kind: 'keys-rhodes' },
  { id: 'acoustic-strum-gm', title: 'Acoustic Guitar Arpeggio', category: 'Guitar & Keys', bpm: 108, key: 'G Major', durationSec: 4.44, kind: 'guitar-arp' },
  { id: 'funk-muted-guitar-am', title: 'Funk Muted Guitar Riff', category: 'Guitar & Keys', bpm: 116, key: 'A Minor', durationSec: 4.14, kind: 'guitar-funk' },
  { id: 'felt-piano-ballad-dm', title: 'Intimate Felt Piano', category: 'Guitar & Keys', bpm: 84, key: 'D Minor', durationSec: 5.71, kind: 'keys-felt' },
  { id: 'wurlitzer-groove-bm', title: 'Vintage Wurlitzer Riff', category: 'Guitar & Keys', bpm: 120, key: 'B Minor', durationSec: 4.0, kind: 'keys-wurli' },
  { id: 'harp-glissando-cm', title: 'Dreamy Harp Progression', category: 'Guitar & Keys', bpm: 100, key: 'C Major', durationSec: 4.8, kind: 'guitar-harp' },

  // Vocals & Spoken (6)
  { id: 'vocal-chop-hook-bm', title: 'Melodic Vocal Chop Hook', category: 'Vocals & Spoken', bpm: 120, key: 'B Minor', durationSec: 4.0, kind: 'vocal-chop' },
  { id: 'choir-aah-pad-cm', title: 'Ethereal Choir Aah Pad', category: 'Vocals & Spoken', bpm: 100, key: 'C Major', durationSec: 5.0, kind: 'vocal-choir' },
  { id: 'vocal-ooh-harmony-am', title: 'Warm Vocal Ooh Harmony', category: 'Vocals & Spoken', bpm: 110, key: 'A Minor', durationSec: 4.36, kind: 'vocal-ooh' },
  { id: 'podcast-intro-bed-gm', title: 'Podcast Intro Music Bed', category: 'Vocals & Spoken', bpm: 112, key: 'G Major', durationSec: 6.0, kind: 'pod-intro' },
  { id: 'podcast-outro-sting-dm', title: 'Podcast Outro Sting', category: 'Vocals & Spoken', bpm: 112, key: 'D Major', durationSec: 4.5, kind: 'pod-outro' },
  { id: 'vocal-breath-riser', title: 'Airy Vocal Breath Swell', category: 'Vocals & Spoken', bpm: 120, key: '-', durationSec: 3.0, kind: 'vocal-breath' },

  // Ambient & Nature (6)
  { id: 'rain-on-window', title: 'Gentle Rain on Window', category: 'Ambient & Nature', bpm: 0, key: '-', durationSec: 6.0, kind: 'amb-rain' },
  { id: 'ocean-surf-waves', title: 'Soft Ocean Surf Waves', category: 'Ambient & Nature', bpm: 0, key: '-', durationSec: 6.0, kind: 'amb-ocean' },
  { id: 'vinyl-crackle-bed', title: 'Warm Vinyl Crackle Bed', category: 'Ambient & Nature', bpm: 0, key: '-', durationSec: 6.0, kind: 'amb-vinyl' },
  { id: 'forest-wind-breeze', title: 'Evening Forest Wind', category: 'Ambient & Nature', bpm: 0, key: '-', durationSec: 6.0, kind: 'amb-wind' },
  { id: 'city-night-ambience', title: 'Distant City Night Hum', category: 'Ambient & Nature', bpm: 0, key: '-', durationSec: 6.0, kind: 'amb-city' },
  { id: 'cosmic-drone-pad-bm', title: 'Deep Cosmic Drone', category: 'Ambient & Nature', bpm: 0, key: 'B Minor', durationSec: 6.0, kind: 'amb-drone' },

  // Podcast & SFX (6)
  { id: 'sfx-cinematic-whoosh', title: 'Cinematic Whoosh', category: 'Podcast & SFX', bpm: 0, key: '-', durationSec: 2.2, kind: 'sfx-whoosh' },
  { id: 'sfx-bright-chime', title: 'Bright Studio Chime', category: 'Podcast & SFX', bpm: 0, key: 'C Major', durationSec: 2.0, kind: 'sfx-chime' },
  { id: 'sfx-ui-click-pop', title: 'Crisp UI Click & Pop', category: 'Podcast & SFX', bpm: 0, key: '-', durationSec: 0.8, kind: 'sfx-click' },
  { id: 'sfx-tension-riser', title: 'Filtered Tension Riser', category: 'Podcast & SFX', bpm: 120, key: '-', durationSec: 4.0, kind: 'sfx-riser' },
  { id: 'sfx-studio-applause', title: 'Studio Audience Applause', category: 'Podcast & SFX', bpm: 0, key: '-', durationSec: 4.0, kind: 'sfx-applause' },
  { id: 'sfx-room-tone-clean', title: 'Clean Broadcast Room Tone', category: 'Podcast & SFX', bpm: 0, key: '-', durationSec: 5.0, kind: 'sfx-roomtone' },
];

function createRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function addKick(L, R, startSec, amp = 0.85, fStart = 145, fEnd = 42, dur = 0.32) {
  const s0 = Math.floor(startSec * SR);
  const len = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < len && s0 + i < L.length; i += 1) {
    const t = i / SR;
    const freq = fEnd + (fStart - fEnd) * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 9.5) * (1 - Math.exp(-t * 450));
    const click = Math.exp(-t * 140) * Math.sin(2 * Math.PI * 1200 * t) * 0.25;
    const val = Math.tanh((Math.sin(phase) + click) * 1.45) * env * amp;
    L[s0 + i] += val;
    R[s0 + i] += val;
  }
}

function addSnare(L, R, startSec, amp = 0.65, rand) {
  const s0 = Math.floor(startSec * SR);
  const len = Math.floor(0.24 * SR);
  let lp = 0;
  for (let i = 0; i < len && s0 + i < L.length; i += 1) {
    const t = i / SR;
    const tone = Math.sin(2 * Math.PI * (185 - 40 * t) * t) * Math.exp(-t * 24) * 0.55;
    const rawNoise = rand() * 2 - 1;
    lp = lp * 0.45 + rawNoise * 0.55;
    const snap = (rawNoise - lp * 0.5) * Math.exp(-t * 16) * 0.75;
    const val = (tone + snap) * amp;
    L[s0 + i] += val * 0.98;
    R[s0 + i] += val * 1.02;
  }
}

function addHat(L, R, startSec, amp = 0.26, open = false, pan = 0, rand) {
  const s0 = Math.floor(startSec * SR);
  const dur = open ? 0.28 : 0.065;
  const len = Math.floor(dur * SR);
  let prev = 0;
  const gainL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len && s0 + i < L.length; i += 1) {
    const t = i / SR;
    const n = rand() * 2 - 1;
    const hp = n - prev * 0.88;
    prev = n;
    const env = Math.exp(-t * (open ? 11 : 48));
    const val = hp * env * amp;
    L[s0 + i] += val * gainL;
    R[s0 + i] += val * gainR;
  }
}

function addTone(L, R, startSec, dur, freq, amp, pan = 0, wave = 'sine', attack = 0.012, decay = 3.5) {
  const s0 = Math.floor(startSec * SR);
  const len = Math.floor(dur * SR);
  const gainL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len && s0 + i < L.length; i += 1) {
    const t = i / SR;
    const env = Math.min(1, t / Math.max(0.002, attack)) * Math.exp(-t * decay) * Math.min(1, (dur - t) / 0.015);
    const p = 2 * Math.PI * freq * t;
    let s = Math.sin(p);
    if (wave === 'rhodes') {
      s = Math.sin(p) + 0.35 * Math.sin(p * 2) * Math.exp(-t * 5) + 0.18 * Math.sin(p * 3) * Math.exp(-t * 10);
    } else if (wave === 'saw') {
      s = (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.33 * Math.sin(3 * p) + 0.25 * Math.sin(4 * p) + 0.16 * Math.sin(5 * p)) * 0.62;
    } else if (wave === 'pluck') {
      const k = Math.exp(-t * 9);
      s = Math.sin(p) + 0.55 * k * Math.sin(2 * p) + 0.3 * k * k * Math.sin(3 * p);
    } else if (wave === 'vocal') {
      // Simple formant approximation (F1 ~ 650Hz, F2 ~ 1150Hz)
      const vib = Math.sin(2 * Math.PI * 5.2 * t) * 0.006;
      const f = freq * (1 + vib);
      s =
        0.65 * Math.sin(2 * Math.PI * f * t) +
        0.42 * Math.sin(2 * Math.PI * f * 2 * t) +
        0.25 * Math.sin(2 * Math.PI * f * 3 * t) * 0.8 +
        0.14 * Math.sin(2 * Math.PI * f * 4 * t);
    }
    const v = s * env * amp;
    L[s0 + i] += v * gainL;
    R[s0 + i] += v * gainR;
  }
}

function synthesizeClip(clip, idx) {
  const numFrames = Math.floor(clip.durationSec * SR);
  const L = new Float32Array(numFrames);
  const R = new Float32Array(numFrames);
  const rand = createRng(10007 + idx * 997);
  const bpm = clip.bpm > 0 ? clip.bpm : 120;
  const beat = 60 / bpm;
  const step = beat / 4;

  switch (clip.kind) {
    case 'drum-boombap': {
      for (let s = 0; s < 32; s += 1) {
        const swing = s % 2 === 1 ? step * 0.14 : 0;
        const t = s * step + swing;
        if (t >= clip.durationSec) break;
        if (s % 16 === 0 || s % 16 === 7 || s % 16 === 10) addKick(L, R, t, 0.85, 140, 44, 0.3);
        if (s % 16 === 4 || s % 16 === 12) addSnare(L, R, t, 0.65, rand);
        if (s % 2 === 0) addHat(L, R, t, s % 4 === 0 ? 0.22 : 0.15, false, -0.2, rand);
      }
      break;
    }
    case 'drum-house': {
      for (let s = 0; s < 32; s += 1) {
        const t = s * step;
        if (t >= clip.durationSec) break;
        if (s % 4 === 0) addKick(L, R, t, 0.88, 155, 46, 0.28);
        if (s % 8 === 4) addSnare(L, R, t, 0.55, rand);
        if (s % 4 === 2) addHat(L, R, t, 0.28, true, 0.25, rand);
        else if (s % 2 === 1) addHat(L, R, t, 0.14, false, -0.15, rand);
      }
      break;
    }
    case 'drum-trap': {
      for (let s = 0; s < 32; s += 1) {
        const t = s * step;
        if (t >= clip.durationSec) break;
        if (s % 16 === 0 || s % 16 === 10 || s % 16 === 14) addKick(L, R, t, 0.9, 130, 36, 0.45);
        if (s % 16 === 8) addSnare(L, R, t, 0.65, rand);
        addHat(L, R, t, s % 4 === 0 ? 0.2 : 0.12, false, (s % 3 - 1) * 0.25, rand);
        if (s % 16 === 11 || s % 16 === 15) {
          addHat(L, R, t + step * 0.33, 0.16, false, 0.3, rand);
          addHat(L, R, t + step * 0.66, 0.18, false, -0.3, rand);
        }
      }
      break;
    }
    case 'drum-lofi': {
      for (let s = 0; s < 32; s += 1) {
        const swing = s % 2 === 1 ? step * 0.18 : 0;
        const t = s * step + swing;
        if (t >= clip.durationSec) break;
        if (s % 16 === 0 || s % 16 === 9) addKick(L, R, t, 0.72, 115, 48, 0.32);
        if (s % 16 === 4 || s % 16 === 12) addSnare(L, R, t, 0.48, rand);
        addHat(L, R, t, 0.11, s % 8 === 6, 0.1, rand);
      }
      break;
    }
    case 'drum-perc': {
      for (let s = 0; s < 32; s += 1) {
        const t = s * step;
        if (t >= clip.durationSec) break;
        addHat(L, R, t, s % 4 === 0 ? 0.22 : 0.12, false, (s % 2 === 0 ? -0.3 : 0.3), rand);
        if (s % 8 === 3 || s % 8 === 6) addTone(L, R, t, 0.09, 780, 0.35, 0.2, 'pluck', 0.002, 28);
        if (s % 16 === 0 || s % 16 === 10) addKick(L, R, t, 0.6, 130, 55, 0.2);
      }
      break;
    }
    case 'drum-fill': {
      const hits = [0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75];
      const pitches = [210, 185, 160, 140, 125, 110, 95, 85];
      hits.forEach((h, i) => {
        if (i % 2 === 0) addSnare(L, R, h, 0.55 + i * 0.03, rand);
        addTone(L, R, h, 0.22, pitches[i], 0.5, (i - 3.5) / 5, 'sine', 0.003, 12);
      });
      break;
    }
    case 'bass-sub': {
      const notes = [35, 35, 38, 42, 40, 38, 35, 33];
      notes.forEach((m, i) => {
        addTone(L, R, i * beat, beat * 0.92, midiToHz(m), 0.72, 0, 'sine', 0.015, 2.2);
        addTone(L, R, i * beat, beat * 0.85, midiToHz(m + 12), 0.22, 0, 'saw', 0.015, 4.5);
      });
      break;
    }
    case 'bass-acid': {
      const notes = [33, 33, 45, 33, 36, 38, 40, 33, 33, 45, 40, 38, 36, 33, 43, 40];
      notes.forEach((m, i) => {
        addTone(L, R, i * step * 2, step * 1.85, midiToHz(m), 0.58, (i % 2 === 0 ? -0.1 : 0.1), 'saw', 0.005, 5.5);
      });
      break;
    }
    case 'synth-pad': {
      const chords = [[48, 55, 60, 64, 67], [45, 52, 57, 60, 64], [41, 48, 53, 57, 60]];
      chords.forEach((ch, ci) => {
        ch.forEach((m, ni) => {
          addTone(L, R, ci * 2.0, 2.1, midiToHz(m), 0.22, (ni - 2) * 0.28, 'saw', 0.35, 0.6);
          addTone(L, R, ci * 2.0, 2.1, midiToHz(m) * 1.004, 0.16, -(ni - 2) * 0.25, 'sine', 0.4, 0.5);
        });
      });
      break;
    }
    case 'synth-arp': {
      const seq = [64, 67, 71, 76, 71, 67, 64, 67, 62, 66, 69, 74, 69, 66, 62, 66];
      seq.forEach((m, i) => {
        addTone(L, R, i * step * 2, step * 1.9, midiToHz(m), 0.42, Math.sin(i * 0.7) * 0.55, 'pluck', 0.004, 5.2);
      });
      break;
    }
    case 'bass-reese': {
      const notes = [38, 38, 41, 36];
      notes.forEach((m, i) => {
        const f = midiToHz(m);
        addTone(L, R, i * 1.0, 1.05, f * 0.996, 0.42, -0.3, 'saw', 0.05, 0.8);
        addTone(L, R, i * 1.0, 1.05, f * 1.004, 0.42, 0.3, 'saw', 0.05, 0.8);
      });
      break;
    }
    case 'synth-saw': {
      const chords = [[53, 57, 60, 65], [55, 59, 62, 67], [57, 60, 64, 69], [52, 55, 60, 64]];
      chords.forEach((ch, ci) => {
        const dur = clip.durationSec / 4;
        ch.forEach((m, ni) => {
          addTone(L, R, ci * dur, dur * 0.95, midiToHz(m), 0.24, (ni - 1.5) * 0.3, 'saw', 0.04, 1.4);
        });
      });
      break;
    }
    case 'keys-rhodes': {
      const chords = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [43, 50, 53, 57, 62]];
      const dur = clip.durationSec / 4;
      chords.forEach((ch, ci) => {
        ch.forEach((m, ni) => {
          addTone(L, R, ci * dur + ni * 0.02, dur * 0.95, midiToHz(m), 0.26, (ni - 2) * 0.2, 'rhodes', 0.008, 1.6);
        });
      });
      break;
    }
    case 'guitar-arp': {
      const notes = [55, 59, 62, 67, 62, 59, 52, 55, 59, 64, 59, 55, 48, 52, 55, 60];
      const dur = clip.durationSec / notes.length;
      notes.forEach((m, i) => {
        addTone(L, R, i * dur, dur * 2.4, midiToHz(m), 0.42, (i % 2 === 0 ? -0.25 : 0.25), 'pluck', 0.003, 3.6);
      });
      break;
    }
    case 'guitar-funk': {
      const chord = [57, 60, 64, 67];
      for (let s = 0; s < 16; s += 1) {
        if (s % 4 === 0 || s % 4 === 3 || s === 6 || s === 14) {
          const t = s * (clip.durationSec / 16);
          chord.forEach((m, ni) => {
            addTone(L, R, t + ni * 0.006, 0.14, midiToHz(m), 0.22, 0.2, 'pluck', 0.002, 16);
          });
        }
      }
      break;
    }
    case 'keys-felt': {
      const chords = [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 60]];
      const dur = clip.durationSec / 4;
      chords.forEach((ch, ci) => {
        ch.forEach((m, ni) => {
          addTone(L, R, ci * dur + ni * 0.03, dur * 0.98, midiToHz(m), 0.26, (ni - 1.5) * 0.18, 'sine', 0.025, 1.1);
        });
      });
      break;
    }
    case 'keys-wurli': {
      const riff = [59, 62, 66, 64, 62, 59, 57, 59];
      riff.forEach((m, i) => {
        addTone(L, R, i * beat, beat * 0.85, midiToHz(m), 0.46, -0.15, 'rhodes', 0.005, 3.2);
      });
      break;
    }
    case 'guitar-harp': {
      const scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 79, 76, 72, 67, 64];
      const dur = clip.durationSec / scale.length;
      scale.forEach((m, i) => {
        addTone(L, R, i * dur, dur * 3.0, midiToHz(m), 0.34, ((i / scale.length) - 0.5) * 1.1, 'pluck', 0.004, 2.6);
      });
      break;
    }
    case 'vocal-chop': {
      const notes = [71, 74, 78, 74, 71, 69, 71, 76];
      notes.forEach((m, i) => {
        addTone(L, R, i * beat, beat * 0.72, midiToHz(m), 0.48, (i % 2 === 0 ? -0.2 : 0.2), 'vocal', 0.02, 2.8);
      });
      break;
    }
    case 'vocal-choir': {
      [60, 64, 67, 72].forEach((m, ni) => {
        addTone(L, R, 0, clip.durationSec, midiToHz(m), 0.24, (ni - 1.5) * 0.38, 'vocal', 0.6, 0.22);
      });
      break;
    }
    case 'vocal-ooh': {
      const chords = [[57, 60, 64], [53, 57, 60]];
      chords.forEach((ch, ci) => {
        const dur = clip.durationSec / 2;
        ch.forEach((m, ni) => {
          addTone(L, R, ci * dur, dur, midiToHz(m), 0.28, (ni - 1) * 0.35, 'vocal', 0.25, 0.45);
        });
      });
      break;
    }
    case 'pod-intro': {
      const chords = [[55, 59, 62, 67], [52, 55, 59, 64], [48, 52, 55, 60], [50, 54, 57, 62]];
      chords.forEach((ch, ci) => {
        const t0 = ci * 1.5;
        addKick(L, R, t0, 0.55, 130, 48, 0.25);
        addKick(L, R, t0 + 0.75, 0.45, 125, 48, 0.22);
        ch.forEach((m, ni) => {
          addTone(L, R, t0 + ni * 0.03, 1.4, midiToHz(m), 0.2, (ni - 1.5) * 0.25, 'rhodes', 0.015, 1.5);
        });
      });
      break;
    }
    case 'pod-outro': {
      const arp = [62, 66, 69, 74, 78, 81];
      arp.forEach((m, i) => {
        addTone(L, R, i * 0.32, 2.5, midiToHz(m), 0.3, (i - 2.5) * 0.22, 'rhodes', 0.01, 1.1);
      });
      break;
    }
    case 'vocal-breath': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const t = i / SR;
        const n = rand() * 2 - 1;
        lp = lp * 0.85 + n * 0.15;
        const env = Math.sin((t / clip.durationSec) * Math.PI);
        const airy = (n - lp) * 0.22 + Math.sin(2 * Math.PI * 520 * t) * 0.08;
        L[i] = airy * env;
        R[i] = airy * env * 0.95;
      }
      break;
    }
    case 'amb-rain': {
      let lpL = 0;
      let lpR = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const n1 = rand() * 2 - 1;
        const n2 = rand() * 2 - 1;
        lpL = lpL * 0.78 + n1 * 0.22;
        lpR = lpR * 0.78 + n2 * 0.22;
        const drop = rand() > 0.9985 ? (rand() * 0.4) : 0;
        L[i] = (lpL * 0.35 + drop) * 0.7;
        R[i] = (lpR * 0.35 + drop * 0.7) * 0.7;
      }
      break;
    }
    case 'amb-ocean': {
      let bL = 0;
      let bR = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const t = i / SR;
        const swell = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 0.22 * t - 0.8), 1.6);
        bL = bL * 0.94 + (rand() * 2 - 1) * 0.06;
        bR = bR * 0.94 + (rand() * 2 - 1) * 0.06;
        L[i] = bL * swell * 1.4;
        R[i] = bR * swell * 1.4;
      }
      break;
    }
    case 'amb-vinyl': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const n = rand() * 2 - 1;
        lp = lp * 0.92 + n * 0.08;
        const pop = rand() > 0.9992 ? (rand() * 2 - 1) * 0.55 : 0;
        L[i] = lp * 0.14 + pop;
        R[i] = lp * 0.14 + pop * 0.8;
      }
      break;
    }
    case 'amb-wind': {
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const t = i / SR;
        const gust = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.18 * t));
        b1 = b1 * 0.96 + (rand() * 2 - 1) * 0.04;
        b2 = b2 * 0.96 + (rand() * 2 - 1) * 0.04;
        const whistle = Math.sin(2 * Math.PI * (340 + 45 * Math.sin(t * 0.7)) * t) * 0.03 * gust;
        L[i] = b1 * 1.2 * gust + whistle;
        R[i] = b2 * 1.2 * gust - whistle * 0.5;
      }
      break;
    }
    case 'amb-city': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const t = i / SR;
        lp = lp * 0.97 + (rand() * 2 - 1) * 0.03;
        const hum = Math.sin(2 * Math.PI * 60 * t) * 0.04 + Math.sin(2 * Math.PI * 120 * t) * 0.025;
        L[i] = lp * 0.9 + hum;
        R[i] = lp * 0.85 + hum;
      }
      break;
    }
    case 'amb-drone': {
      [47, 54, 59, 62].forEach((m, ni) => {
        addTone(L, R, 0, clip.durationSec, midiToHz(m), 0.22, (ni - 1.5) * 0.35, 'sine', 1.0, 0.12);
      });
      break;
    }
    case 'sfx-whoosh': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const t = i / SR;
        const u = t / clip.durationSec;
        const env = Math.sin(u * Math.PI);
        const alpha = 0.06 + 0.55 * env;
        const n = rand() * 2 - 1;
        lp = lp * (1 - alpha) + n * alpha;
        const pan = u * 2 - 1;
        const gL = Math.cos(((pan + 1) * Math.PI) / 4);
        const gR = Math.sin(((pan + 1) * Math.PI) / 4);
        L[i] = lp * env * 0.9 * gL;
        R[i] = lp * env * 0.9 * gR;
      }
      break;
    }
    case 'sfx-chime': {
      [72, 76, 79, 84].forEach((m, i) => {
        addTone(L, R, i * 0.07, 1.7, midiToHz(m), 0.32, (i - 1.5) * 0.25, 'sine', 0.004, 2.4);
      });
      break;
    }
    case 'sfx-click': {
      addTone(L, R, 0.05, 0.1, 1480, 0.55, 0, 'sine', 0.001, 45);
      addTone(L, R, 0.22, 0.14, 920, 0.45, 0.1, 'sine', 0.002, 32);
      break;
    }
    case 'sfx-riser': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        const u = i / numFrames;
        const n = rand() * 2 - 1;
        const alpha = 0.04 + 0.72 * u * u;
        lp = lp * (1 - alpha) + n * alpha;
        const env = Math.pow(u, 1.8) * (u > 0.96 ? (1 - u) / 0.04 : 1);
        const sweep = Math.sin(2 * Math.PI * (180 + 1600 * u * u) * (i / SR)) * 0.12;
        L[i] = (lp * 0.65 + sweep) * env;
        R[i] = (lp * 0.65 - sweep * 0.7) * env;
      }
      break;
    }
    case 'sfx-applause': {
      for (let c = 0; c < 180; c += 1) {
        const t = rand() * (clip.durationSec - 0.15);
        const pan = rand() * 1.6 - 0.8;
        addHat(L, R, t, 0.07 + rand() * 0.08, false, pan, rand);
      }
      break;
    }
    case 'sfx-roomtone': {
      let lp = 0;
      for (let i = 0; i < numFrames; i += 1) {
        lp = lp * 0.95 + (rand() * 2 - 1) * 0.05;
        L[i] = lp * 0.12;
        R[i] = lp * 0.11;
      }
      break;
    }
    default:
      break;
  }

  // Smooth fade edges + peak normalize to -1.5 dBFS
  const fadeSamples = Math.min(Math.floor(0.012 * SR), Math.floor(numFrames / 8));
  for (let i = 0; i < fadeSamples; i += 1) {
    const f = i / fadeSamples;
    L[i] *= f;
    R[i] *= f;
    L[numFrames - 1 - i] *= f;
    R[numFrames - 1 - i] *= f;
  }

  let peak = 0.001;
  for (let i = 0; i < numFrames; i += 1) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > peak) peak = a;
  }
  const target = clip.kind === 'sfx-roomtone' ? 0.12 : 0.84;
  const scale = target / peak;
  for (let i = 0; i < numFrames; i += 1) {
    L[i] *= scale;
    R[i] *= scale;
  }

  // Extract 64 waveform peaks
  const bars = 64;
  const blockSize = Math.max(1, Math.floor(numFrames / bars));
  const rawPeaks = [];
  let maxBar = 0.001;
  for (let b = 0; b < bars; b += 1) {
    const start = b * blockSize;
    const end = Math.min(numFrames, start + blockSize);
    let p = 0;
    const stride = Math.max(1, Math.floor((end - start) / 48));
    for (let j = start; j < end; j += stride) {
      const a = Math.max(Math.abs(L[j]), Math.abs(R[j]));
      if (a > p) p = a;
    }
    rawPeaks.push(p);
    if (p > maxBar) maxBar = p;
  }
  const peaks = rawPeaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxBar)).toFixed(3)));

  return { L, R, peaks };
}

function writeWav16(filePath, L, R) {
  const numFrames = L.length;
  const dataSize = numFrames * 4;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = Math.max(-1, Math.min(1, L[i]));
    const r = Math.max(-1, Math.min(1, R[i]));
    buf.writeInt16LE(l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff), off);
    buf.writeInt16LE(r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff), off + 2);
    off += 4;
  }
  fs.writeFileSync(filePath, buf);
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gleedwave-audio-lib-'));
  console.log(`Staging ${CLIPS.length} CC0 audio clips in ${tmpDir}…`);

  const manifest = [];
  let totalBytes = 0;

  for (let i = 0; i < CLIPS.length; i += 1) {
    const clip = CLIPS[i];
    const { L, R, peaks } = synthesizeClip(clip, i);
    const wavPath = path.join(tmpDir, `${clip.id}.wav`);
    const mp3Path = path.join(tmpDir, `${clip.id}.mp3`);
    writeWav16(wavPath, L, R);

    execFileSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', wavPath, '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', mp3Path],
      { stdio: 'inherit' },
    );
    fs.unlinkSync(wavPath);

    const stat = fs.statSync(mp3Path);
    totalBytes += stat.size;

    const r2Key = `${R2_PREFIX}/${clip.id}.mp3`;
    if (UPLOAD) {
      execFileSync(
        'npx',
        [
          '--yes',
          'wrangler',
          'r2',
          'object',
          'put',
          `${BUCKET}/${r2Key}`,
          '--file',
          mp3Path,
          '--content-type',
          'audio/mpeg',
          '--cache-control',
          'public, max-age=31536000, immutable',
          '--remote',
        ],
        { stdio: 'pipe' },
      );
      process.stdout.write(`  [${i + 1}/${CLIPS.length}] Uploaded ${r2Key} (${(stat.size / 1024).toFixed(1)} KB)\n`);
    }

    manifest.push({
      id: `r2-${clip.id}`,
      slug: clip.id,
      title: clip.title,
      category: clip.category,
      bpm: clip.bpm,
      key: clip.key,
      durationSec: clip.durationSec,
      license: 'CC0 1.0 Public Domain',
      attribution: 'Gleedwave Open Sound Pack (CC0)',
      url: `${PUBLIC_BASE}/${clip.id}.mp3`,
      color: CATEGORY_COLORS[clip.category] || '#22d3ee',
      peaks,
    });
  }

  const outJsonPath = path.join(ROOT, 'src/audio/soundLibrary.json');
  fs.writeFileSync(outJsonPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  if (UPLOAD) {
    const manifestTmp = path.join(tmpDir, 'manifest.json');
    fs.writeFileSync(manifestTmp, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    execFileSync(
      'npx',
      [
        '--yes',
        'wrangler',
        'r2',
        'object',
        'put',
        `${BUCKET}/${R2_PREFIX}/manifest.json`,
        '--file',
        manifestTmp,
        '--content-type',
        'application/json; charset=utf-8',
        '--cache-control',
        'public, max-age=300',
        '--remote',
      ],
      { stdio: 'pipe' },
    );
    console.log(`Uploaded ${R2_PREFIX}/manifest.json`);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(
    `Done: ${manifest.length} clips (${(totalBytes / 1024).toFixed(1)} KB total) -> ${outJsonPath}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
