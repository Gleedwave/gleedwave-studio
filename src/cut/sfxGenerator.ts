/**
 * 100% client-side royalty-free SFX synthesizer & waveform beat detector
 * for Gleedwave Cut (zero external audio files, COOP/COEP safe).
 */

export type BuiltinSfxId =
  | 'whoosh-sweep'
  | 'bass-impact'
  | 'ui-click'
  | 'camera-shutter'
  | 'ambient-pad'
  | 'vinyl-crackle'
  | 'cinematic-riser'
  | 'beep-pop';

export interface BuiltinSfxPreset {
  id: BuiltinSfxId;
  name: string;
  category: 'UI' | 'Transition' | 'Impact' | 'Ambience';
  duration: number;
  desc: string;
}

export const BUILTIN_SFX_PRESETS: BuiltinSfxPreset[] = [
  {
    id: 'whoosh-sweep',
    name: 'Soft Whoosh',
    category: 'Transition',
    duration: 1.1,
    desc: 'Filtered air sweep for whip pans & cuts',
  },
  {
    id: 'bass-impact',
    name: 'Cinematic Boom',
    category: 'Impact',
    duration: 1.5,
    desc: 'Deep sub-bass hit for title reveals',
  },
  {
    id: 'ui-click',
    name: 'UI Click',
    category: 'UI',
    duration: 0.3,
    desc: 'Crisp tactile pop for callouts & captions',
  },
  {
    id: 'camera-shutter',
    name: 'Camera Shutter',
    category: 'UI',
    duration: 0.45,
    desc: 'Mechanical DSLR shutter snap + mirror slap',
  },
  {
    id: 'ambient-pad',
    name: 'Lo-Fi Ambient Pad',
    category: 'Ambience',
    duration: 4.5,
    desc: 'Warm stereo Cmaj9 chord bed for voiceovers',
  },
  {
    id: 'vinyl-crackle',
    name: 'Vinyl Crackle',
    category: 'Ambience',
    duration: 4.0,
    desc: 'Analog dust pops & warm tape floor',
  },
  {
    id: 'cinematic-riser',
    name: 'Riser Swell',
    category: 'Transition',
    duration: 2.2,
    desc: 'Upward harmonic swell leading into a cut',
  },
  {
    id: 'beep-pop',
    name: 'Beep / Pop',
    category: 'UI',
    duration: 0.35,
    desc: 'Bright notification pop for badges & timers',
  },
];

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numFrames = left.length;
  const byteLength = 44 + numFrames * 4;
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(off + i, s.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, byteLength - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numFrames * 4, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export function synthesizeBuiltinSfxFile(sfxId: BuiltinSfxId): File {
  const preset =
    BUILTIN_SFX_PRESETS.find((p) => p.id === sfxId) ?? BUILTIN_SFX_PRESETS[0];
  const sampleRate = 44100;
  const totalSamples = Math.floor(preset.duration * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  let noiseState = 0x12345678;
  const nextNoise = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const norm = t / preset.duration;

    if (sfxId === 'ui-click') {
      const env = Math.exp(-t * 42);
      const freq = 1400 * Math.exp(-t * 28) + 220;
      const sample = Math.sin(2 * Math.PI * freq * t) * env * 0.72;
      left[i] = sample;
      right[i] = sample * 0.96;
    } else if (sfxId === 'camera-shutter') {
      // Two crisp mechanical transients ~65ms apart
      const click1 = Math.exp(-t * 85) * (nextNoise() * 0.65 + Math.sin(2 * Math.PI * 1900 * t) * 0.35);
      const t2 = Math.max(0, t - 0.065);
      const click2 =
        t >= 0.065
          ? Math.exp(-t2 * 70) * (nextNoise() * 0.55 + Math.sin(2 * Math.PI * 1350 * t2) * 0.3)
          : 0;
      left[i] = (click1 + click2) * 0.88;
      right[i] = (click1 * 0.92 + click2 * 1.0) * 0.88;
    } else if (sfxId === 'beep-pop') {
      const env = Math.sin(Math.min(1, t / 0.012) * (Math.PI / 2)) * Math.exp(-t * 14);
      const freq = 520 + 480 * Math.exp(-t * 22);
      const s = (Math.sin(2 * Math.PI * freq * t) * 0.75 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.2) * env;
      left[i] = s * 0.8;
      right[i] = s * 0.8;
    } else if (sfxId === 'vinyl-crackle') {
      const fadeIn = Math.min(1, t / 0.2);
      const fadeOut = Math.min(1, (preset.duration - t) / 0.25);
      const n = nextNoise();
      lpL += 0.06 * (n - lpL);
      const pop = Math.abs(n) > 0.985 ? n * 0.65 : 0;
      const hum = Math.sin(2 * Math.PI * 60 * t) * 0.015;
      const env = fadeIn * fadeOut;
      left[i] = (lpL * 0.14 + pop + hum) * env;
      right[i] = (lpL * 0.12 + (Math.abs(nextNoise()) > 0.988 ? n * 0.55 : 0) + hum) * env;
    } else if (sfxId === 'whoosh-sweep') {
      const env = Math.sin(Math.PI * norm) ** 1.6;
      const cutoff = 0.03 + 0.34 * Math.sin(Math.PI * norm);
      const nL = nextNoise();
      const nR = nextNoise();
      lpL += cutoff * (nL - lpL);
      lpR += cutoff * (nR - lpR);
      const pan = norm;
      left[i] = lpL * env * (1 - pan * 0.45) * 0.9;
      right[i] = lpR * env * (0.55 + pan * 0.45) * 0.9;
    } else if (sfxId === 'cinematic-riser') {
      const env = Math.pow(norm, 1.8) * (norm > 0.94 ? (1 - norm) / 0.06 : 1);
      const freq = 95 + Math.pow(norm, 2.2) * 760;
      const tone =
        Math.sin(2 * Math.PI * freq * t) * 0.45 +
        Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.25;
      const n = nextNoise();
      lpL += (0.04 + norm * 0.25) * (n - lpL);
      left[i] = (tone + lpL * 0.35) * env * 0.72;
      right[i] = (tone * 0.95 + lpL * 0.42) * env * 0.72;
    } else if (sfxId === 'bass-impact') {
      const env = Math.exp(-t * 2.9);
      const pitch = 135 * Math.exp(-t * 9.5) + 42;
      const sub = Math.sin(2 * Math.PI * pitch * t) * env;
      const punch = nextNoise() * Math.exp(-t * 36) * 0.4;
      left[i] = (sub * 0.85 + punch) * 0.9;
      right[i] = (sub * 0.85 + punch * 0.9) * 0.9;
    } else {
      // ambient-pad (Lo-Fi C major 9 shimmer)
      const fadeIn = Math.min(1, t / 0.8);
      const fadeOut = Math.min(1, (preset.duration - t) / 0.9);
      const env = fadeIn * fadeOut * 0.42;
      const chord = [130.81, 196.0, 246.94, 293.66, 329.63];
      let sL = 0;
      let sR = 0;
      for (let c = 0; c < chord.length; c += 1) {
        const detune = 1 + (c % 2 === 0 ? 0.0025 : -0.0025);
        sL += Math.sin(2 * Math.PI * chord[c] * t) * 0.2;
        sR += Math.sin(2 * Math.PI * chord[c] * detune * t + c * 0.4) * 0.2;
      }
      left[i] = sL * env;
      right[i] = sR * env;
    }
  }

  const blob = encodeStereoWav(left, right, sampleRate);
  return new File([blob], `${preset.id}.wav`, { type: 'audio/wav' });
}

/**
 * Analyzes an audio clip's peak waveform array to detect rhythmic transients/beats
 * and returns timeline timestamps (in seconds) for automatic beat marker snapping.
 */
export function detectBeatTimesFromWaveform(
  waveform: number[],
  clipStart: number,
  clipDuration: number,
  minSpacingSec = 0.42,
): number[] {
  if (!waveform || waveform.length < 8 || clipDuration <= 0.3) return [];
  const avg =
    waveform.reduce((acc, v) => acc + v, 0) / Math.max(1, waveform.length);
  const threshold = Math.max(0.22, avg * 1.28);
  const beats: number[] = [];
  let lastBeat = -999;

  for (let i = 1; i < waveform.length - 1; i += 1) {
    const val = waveform[i];
    if (
      val >= threshold &&
      val >= waveform[i - 1] &&
      val >= waveform[i + 1]
    ) {
      const t = clipStart + (i / waveform.length) * clipDuration;
      if (t - lastBeat >= minSpacingSec) {
        beats.push(Number(t.toFixed(2)));
        lastBeat = t;
      }
    }
  }
  return beats.slice(0, 32);
}
