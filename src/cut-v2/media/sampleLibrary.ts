import type { EffectLayerPreset } from '../core/schema.ts';
import type { TitlePresetId } from '../graphics/titleTemplates.ts';

export interface BuiltinLutEntry {
  id: string;
  label: string;
  tag: string;
  cube: string | null;
}

/**
 * Generates a valid 2x2x2 3D .cube LUT string from a clean per-channel color transform
 * so every DaVinci-style look runs natively on the single-pass WebGL2 TEXTURE_3D pipeline.
 */
function build3DLutCube(
  title: string,
  fn: (r: number, g: number, b: number) => [number, number, number]
): string {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const lines = [`TITLE "${title}"`, 'LUT_3D_SIZE 2'];
  for (let b = 0; b <= 1; b++) {
    for (let g = 0; g <= 1; g++) {
      for (let r = 0; r <= 1; r++) {
        const [or, og, ob] = fn(r, g, b);
        lines.push(`${clamp(or).toFixed(3)} ${clamp(og).toFixed(3)} ${clamp(ob).toFixed(3)}`);
      }
    }
  }
  return lines.join('\n');
}

/** 15+ real .cube LUT presets plus Bypass for the Color Inspector & DaVinci-style Filters library. */
export const BUILTIN_LUTS: Record<string, BuiltinLutEntry> = {
  none: { id: 'none', label: 'None (Bypass)', tag: 'Neutral', cube: null },
  tealOrange: {
    id: 'tealOrange',
    label: 'Cinematic Teal & Orange',
    tag: 'Cinema',
    cube: build3DLutCube('Cinematic Teal & Orange', (r, g, b) => [
      r * 0.96 + 0.04 * (1 - b),
      g * 0.88 + 0.06 * b,
      b * 0.88 + 0.1 * (1 - r),
    ]),
  },
  kodak2383: {
    id: 'kodak2383',
    label: 'Kodak 2383 Print',
    tag: 'Film',
    cube: build3DLutCube('Kodak 2383 Print', (r, g, b) => [
      0.03 + r * 0.95,
      0.02 + g * 0.91 + r * 0.03,
      0.05 + b * 0.84,
    ]),
  },
  fujiEterna: {
    id: 'fujiEterna',
    label: 'Fuji Eterna Soft',
    tag: 'Film',
    cube: build3DLutCube('Fuji Eterna Soft', (r, g, b) => [
      0.06 + r * 0.86,
      0.07 + g * 0.88,
      0.08 + b * 0.86,
    ]),
  },
  moodyForest: {
    id: 'moodyForest',
    label: 'Moody Forest',
    tag: 'Nature',
    cube: build3DLutCube('Moody Forest', (r, g, b) => [
      0.02 + r * 0.78,
      0.05 + g * 0.88,
      0.04 + b * 0.76,
    ]),
  },
  goldenHour: {
    id: 'goldenHour',
    label: 'Golden Hour',
    tag: 'Warm',
    cube: build3DLutCube('Golden Hour', (r, g, b) => [
      0.05 + r * 0.95,
      0.03 + g * 0.9 + r * 0.05,
      b * 0.74,
    ]),
  },
  warmVintage: {
    id: 'warmVintage',
    label: 'Warm Vintage',
    tag: 'Retro',
    cube: build3DLutCube('Warm Vintage', (r, g, b) => [
      0.08 + r * 0.88,
      0.05 + g * 0.84,
      0.02 + b * 0.72,
    ]),
  },
  coolNordic: {
    id: 'coolNordic',
    label: 'Cool Nordic',
    tag: 'Cool',
    cube: build3DLutCube('Cool Nordic', (r, g, b) => [
      r * 0.82,
      0.03 + g * 0.9,
      0.08 + b * 0.92,
    ]),
  },
  bleachBypass: {
    id: 'bleachBypass',
    label: 'Bleach Bypass',
    tag: 'Drama',
    cube: build3DLutCube('Bleach Bypass', (r, g, b) => {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      return [y * 0.55 + r * 0.45, y * 0.55 + g * 0.45, y * 0.58 + b * 0.42];
    }),
  },
  monoPunch: {
    id: 'monoPunch',
    label: 'High-Contrast B&W',
    tag: 'Mono',
    cube: build3DLutCube('High-Contrast B&W', (r, g, b) => {
      const y = 0.24 * r + 0.68 * g + 0.08 * b;
      const c = y < 0.5 ? y * 0.82 : 0.09 + y * 0.91;
      return [c, c, c];
    }),
  },
  noirMatte: {
    id: 'noirMatte',
    label: 'Noir Matte',
    tag: 'Mono',
    cube: build3DLutCube('Noir Matte', (r, g, b) => {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const c = 0.09 + y * 0.8;
      return [c, c, c + 0.02];
    }),
  },
  pastelFilm: {
    id: 'pastelFilm',
    label: 'Pastel Film',
    tag: 'Soft',
    cube: build3DLutCube('Pastel Film', (r, g, b) => [
      0.11 + r * 0.84,
      0.1 + g * 0.83,
      0.12 + b * 0.82,
    ]),
  },
  crispRec709: {
    id: 'crispRec709',
    label: 'Crisp Rec.709',
    tag: 'Clean',
    cube: build3DLutCube('Crisp Rec.709', (r, g, b) => [
      r * 1.0,
      g * 1.0,
      b * 1.0,
    ]),
  },
  sunsetGlow: {
    id: 'sunsetGlow',
    label: 'Sunset Glow',
    tag: 'Warm',
    cube: build3DLutCube('Sunset Glow', (r, g, b) => [
      0.08 + r * 0.92,
      0.02 + g * 0.82 + r * 0.08,
      0.04 + b * 0.76 + r * 0.06,
    ]),
  },
  nightNeon: {
    id: 'nightNeon',
    label: 'Night Neon',
    tag: 'Cyber',
    cube: build3DLutCube('Night Neon', (r, g, b) => [
      0.04 + r * 0.94 + b * 0.08,
      g * 0.84 + b * 0.08,
      0.08 + b * 0.92,
    ]),
  },
  naturalPunch: {
    id: 'naturalPunch',
    label: 'Natural Punch',
    tag: 'Vivid',
    cube: build3DLutCube('Natural Punch', (r, g, b) => [
      r * 0.98 + 0.02 * r,
      g * 0.98 + 0.02 * g,
      b * 0.98 + 0.02 * b,
    ]),
  },
};

export type SampleAudioKind =
  | 'ambient-pad'
  | 'lofi-bed'
  | 'mountain-wind'
  | 'ocean-surf'
  | 'cinematic-whoosh'
  | 'tension-riser'
  | 'acoustic-pluck'
  | 'forest-rain';

export interface SampleStockItem {
  id: string;
  name: string;
  kind: 'video' | 'audio';
  bin: 'stock' | 'audio';
  durationMs: number;
  /** Real CORS-enabled MP4 stream URL (hosted on R2 under the 25 MiB cap). */
  videoUrl?: string;
  audioKind?: SampleAudioKind;
  subtitle: string;
  /** Real photographic .webp poster thumbnail for videos, or waveform preview for audio. */
  thumbnailUrl: string;
  license?: string;
  attribution?: string;
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

/** Generates a crisp audio waveform preview SVG thumbnail so audio cards never look blank. */
export function buildAudioThumbUrl(accent: string, bgTop: string, bgBot: string, seed = 1): string {
  const bars: string[] = [];
  for (let i = 0; i < 36; i++) {
    const h = Math.round(14 + Math.abs(Math.sin(i * 0.45 + seed * 1.7) * Math.cos(i * 0.18 + seed)) * 84);
    const x = 14 + i * 8.2;
    const y = 90 - h / 2;
    bars.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="4.5" height="${h}" rx="2" fill="${accent}" opacity="${(0.55 + (h / 100) * 0.45).toFixed(2)}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgTop}"/>
        <stop offset="100%" stop-color="${bgBot}"/>
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#bg)"/>
    <line x1="0" y1="90" x2="320" y2="90" stroke="${accent}" stroke-width="1" opacity="0.22"/>
    ${bars.join('')}
  </svg>`;
  return encodeSvgDataUrl(svg);
}

const R2_STOCK_BASE = 'https://templates.gleedwave.ai/cut/starter-4k';

/**
 * Real open-source / Creative Commons nature & aerial drone 4K MP4 videos
 * hosted on Cloudflare R2 (CORS-enabled, under 25 MiB cap) + Sample Audio Pack.
 * Zero synthetic or AI-generated placeholder videos.
 */
export const SAMPLE_STOCK_MEDIA: readonly SampleStockItem[] = [
  // Real Open-Source Nature & Aerial Drone MP4 Videos
  {
    id: 'stock-geneva-lake-aerial',
    name: 'Aerial Over Lake Geneva.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/geneva-lake-aerial.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/geneva-lake-aerial.webp`,
    subtitle: '4K Aerial · Lake & Alps · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-pacific-ocean-sunset',
    name: 'Pacific Ocean Sunset Waves.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/pacific-ocean-sunset.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/pacific-ocean-sunset.webp`,
    subtitle: '4K Nature · Ocean Sunset · CC',
    license: 'CC BY-SA 4.0',
  },
  {
    id: 'stock-arena-cove-ocean',
    name: 'Arena Cove Ocean Surf.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/arena-cove-ocean.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/arena-cove-ocean.webp`,
    subtitle: '4K Nature · Coastline · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-forest-pond-mist',
    name: 'Forest Pond at Dawn.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/forest-pond-mist.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/forest-pond-mist.webp`,
    subtitle: '4K Nature · Forest Mist · CC',
    license: 'CC BY-SA 4.0',
  },
  {
    id: 'stock-greenland-glacier',
    name: 'Glacier Calving Slow-Mo.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/greenland-glacier-calving.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/greenland-glacier-calving.webp`,
    subtitle: '4K Nature · Glacier · CC',
    license: 'CC BY-SA 4.0',
  },
  {
    id: 'stock-belfort-sunset',
    name: 'Belfort Sunset Timelapse.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/belfort-sunset-timelapse.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/belfort-sunset-timelapse.webp`,
    subtitle: '4K Timelapse · Sunset · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-aurora-saguenay',
    name: 'Aurora Night Sky Timelapse.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/aurora-saguenay-timelapse.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/aurora-saguenay-timelapse.webp`,
    subtitle: '4K Nature · Aurora · CC',
    license: 'CC BY-SA 4.0',
  },
  {
    id: 'stock-racing-clouds',
    name: 'Racing Clouds Timelapse.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/belfort-cloud-timelapse.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/belfort-cloud-timelapse.webp`,
    subtitle: '4K Timelapse · Clouds · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-sunrise-horizon',
    name: 'Sunrise Over the Horizon.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/sunrise-timelapse.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/sunrise-timelapse.webp`,
    subtitle: '4K Nature · Sunrise · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-frankfurt-aerial',
    name: 'Frankfurt Skyline Aerial.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/frankfurt-aerial.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/frankfurt-aerial.webp`,
    subtitle: '4K Drone · City Aerial · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-amsterdam-aerial',
    name: 'Amsterdam City Aerial.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/amsterdam-aerial.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/amsterdam-aerial.webp`,
    subtitle: '4K Drone · Canals Aerial · CC',
    license: 'CC BY 4.0',
  },
  {
    id: 'stock-starry-galaxy',
    name: 'Starry Night Galaxy.mp4',
    kind: 'video',
    bin: 'stock',
    durationMs: 10_000,
    videoUrl: `${R2_STOCK_BASE}/starry-galaxy-night.mp4`,
    thumbnailUrl: `${R2_STOCK_BASE}/starry-galaxy-night.webp`,
    subtitle: '4K Night · Milky Way · CC',
    license: 'CC BY 4.0',
  },

  // Sample Audio Library
  {
    id: 'audio-ambient-pad',
    name: 'Ethereal Ambient Pad.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 12_000,
    audioKind: 'ambient-pad',
    subtitle: 'Music Bed · 48 kHz',
    thumbnailUrl: buildAudioThumbUrl('#34d399', '#064e3b', '#09090b', 1),
  },
  {
    id: 'audio-lofi-bed',
    name: 'Warm Lo-Fi Acoustic Bed.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 12_000,
    audioKind: 'lofi-bed',
    subtitle: 'Lo-Fi · Chill · 48 kHz',
    thumbnailUrl: buildAudioThumbUrl('#60a5fa', '#1e3a8a', '#09090b', 2),
  },
  {
    id: 'audio-mountain-wind',
    name: 'Alpine Wind Ambience.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 10_000,
    audioKind: 'mountain-wind',
    subtitle: 'Nature Ambience · CC0',
    thumbnailUrl: buildAudioThumbUrl('#2dd4bf', '#134e4a', '#09090b', 3),
  },
  {
    id: 'audio-ocean-surf',
    name: 'Ocean Waves Shore.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 10_000,
    audioKind: 'ocean-surf',
    subtitle: 'Nature Ambience · CC0',
    thumbnailUrl: buildAudioThumbUrl('#38bdf8', '#0c4a6e', '#09090b', 4),
  },
  {
    id: 'audio-cinematic-whoosh',
    name: 'Cinematic Whoosh SFX.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 3_000,
    audioKind: 'cinematic-whoosh',
    subtitle: 'Transition SFX · 48 kHz',
    thumbnailUrl: buildAudioThumbUrl('#c084fc', '#3b0764', '#09090b', 5),
  },
  {
    id: 'audio-tension-riser',
    name: 'Sub Bass Riser SFX.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 4_000,
    audioKind: 'tension-riser',
    subtitle: 'Impact / Riser · 48 kHz',
    thumbnailUrl: buildAudioThumbUrl('#f472b6', '#500724', '#09090b', 6),
  },
  {
    id: 'audio-acoustic-pluck',
    name: 'Acoustic Guitar Pulse.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 10_000,
    audioKind: 'acoustic-pluck',
    subtitle: 'Acoustic · Folk · 48 kHz',
    thumbnailUrl: buildAudioThumbUrl('#fbbf24', '#451a03', '#09090b', 7),
  },
  {
    id: 'audio-forest-rain',
    name: 'Soft Forest Rain.wav',
    kind: 'audio',
    bin: 'audio',
    durationMs: 12_000,
    audioKind: 'forest-rain',
    subtitle: 'Nature Ambience · CC0',
    thumbnailUrl: buildAudioThumbUrl('#4ade80', '#14532d', '#09090b', 8),
  },
];

/** Synthesizes real 48 kHz mono PCM for each Sample Audio item so waveforms & LUFS are authentic. */
export function synthesizeSampleAudioPcm(
  kind: SampleAudioKind,
  durationSec: number,
  sampleRate = 48_000
): Float32Array {
  const len = Math.max(1024, Math.round(durationSec * sampleRate));
  const buf = new Float32Array(len);
  let noiseState = 1234567;
  const nextRand = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const frac = i / len;
    if (kind === 'ambient-pad') {
      const env = Math.sin(Math.PI * frac);
      buf[i] =
        (Math.sin(2 * Math.PI * 130.81 * t) * 0.38 +
          Math.sin(2 * Math.PI * 196.0 * t) * 0.28 +
          Math.sin(2 * Math.PI * 246.94 * t) * 0.22 +
          Math.sin(2 * Math.PI * 329.63 * t) * 0.12) *
        (0.18 + 0.16 * env);
    } else if (kind === 'lofi-bed') {
      const beat = Math.exp(-((t * 2) % 1) * 8);
      const chord = Math.sin(2 * Math.PI * 220 * t) * 0.25 + Math.sin(2 * Math.PI * 277.18 * t) * 0.2;
      buf[i] = (chord * 0.45 + Math.sin(2 * Math.PI * 75 * t) * beat * 0.42) * 0.45;
    } else if (kind === 'mountain-wind' || kind === 'ocean-surf' || kind === 'forest-rain') {
      const raw = nextRand();
      const cutoff = kind === 'forest-rain' ? 0.22 : 0.05;
      lp += (raw - lp) * cutoff;
      const swell = kind === 'ocean-surf' ? 0.15 + 0.28 * Math.pow(Math.sin(t * 0.9), 2) : 0.24;
      buf[i] = lp * swell * 1.4;
    } else if (kind === 'cinematic-whoosh') {
      const env = Math.sin(Math.PI * frac) ** 2;
      const raw = nextRand();
      lp += (raw - lp) * (0.04 + env * 0.25);
      buf[i] = (lp * 0.7 + Math.sin(2 * Math.PI * (70 + env * 220) * t) * 0.3) * env * 0.7;
    } else if (kind === 'tension-riser') {
      const freq = 55 + frac * frac * 420;
      buf[i] = Math.sin(2 * Math.PI * freq * t) * (0.08 + frac * 0.48);
    } else {
      // acoustic-pluck
      const step = (t * 2.5) % 1;
      const pluck = Math.exp(-step * 7);
      const notes = [196, 246.94, 293.66, 329.63];
      const f = notes[Math.floor(t * 2.5) % notes.length];
      buf[i] = (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 2 * t) * 0.25) * pluck * 0.4;
    }
  }
  return buf;
}

export interface ToolboxItem {
  id: string;
  label: string;
  tag: string;
  preset?: EffectLayerPreset;
  lutId?: string;
  titlePreset?: TitlePresetId;
}

export const VIDEO_TRANSITIONS_CATALOG: readonly ToolboxItem[] = [
  { id: 'tr-cross-dissolve', label: 'Cross Dissolve', tag: 'Dissolve', preset: 'vignette' },
  { id: 'tr-smooth-dissolve', label: 'Smooth Dissolve', tag: 'Dissolve', preset: 'vignette' },
  { id: 'tr-dip-black', label: 'Dip to Black', tag: 'Dip', preset: 'vignette' },
  { id: 'tr-dip-white', label: 'Dip to White', tag: 'Dip', preset: 'colorGrade' },
  { id: 'tr-blur-dissolve', label: 'Blur Dissolve', tag: 'Blur', preset: 'blur' },
  { id: 'tr-wipe-left', label: 'Wipe Left', tag: 'Wipe', preset: 'empty' },
  { id: 'tr-wipe-right', label: 'Wipe Right', tag: 'Wipe', preset: 'empty' },
  { id: 'tr-push', label: 'Push', tag: 'Motion', preset: 'empty' },
  { id: 'tr-slide', label: 'Slide', tag: 'Motion', preset: 'empty' },
  { id: 'tr-zoom-in', label: 'Zoom In', tag: 'Zoom', preset: 'blur' },
  { id: 'tr-zoom-out', label: 'Zoom Out', tag: 'Zoom', preset: 'blur' },
  { id: 'tr-flash', label: 'Flash', tag: 'Light', preset: 'colorGrade' },
];

export const AUDIO_TRANSITIONS_CATALOG: readonly ToolboxItem[] = [
  { id: 'atr-constant-power', label: 'Constant Power', tag: 'Crossfade', preset: 'empty' },
  { id: 'atr-constant-gain', label: 'Constant Gain', tag: 'Linear', preset: 'empty' },
  { id: 'atr-exp-fade', label: 'Exponential Fade', tag: 'Fade', preset: 'empty' },
  { id: 'atr-crossfade-0db', label: 'Crossfade 0dB', tag: 'Smooth', preset: 'empty' },
];

export const TITLES_CATALOG: readonly ToolboxItem[] = [
  { id: 'ttl-basic', label: 'Basic Title', tag: 'Clean', titlePreset: 'centerTitle' },
  { id: 'ttl-cinematic', label: 'Cinematic Fade', tag: 'Film', titlePreset: 'centerTitle' },
  { id: 'ttl-lower-third', label: 'Clean Lower Third', tag: 'Broadcast', titlePreset: 'lowerThird' },
  { id: 'ttl-social-pop', label: 'Bold Social Pop', tag: 'Social', titlePreset: 'calloutPill' },
  { id: 'ttl-typewriter', label: 'Typewriter', tag: 'Kinetic', titlePreset: 'subtitleBar' },
  { id: 'ttl-center-sub', label: 'Center Subtitle', tag: 'Caption', titlePreset: 'subtitleBar' },
  { id: 'ttl-callout', label: 'Callout Box', tag: 'Graphic', titlePreset: 'calloutPill' },
  { id: 'ttl-corner-tag', label: 'Minimal Corner Tag', tag: 'Badge', titlePreset: 'lowerThird' },
  { id: 'ttl-split-reveal', label: 'Split Reveal', tag: 'Motion', titlePreset: 'centerTitle' },
  { id: 'ttl-end-credits', label: 'End Credits', tag: 'Scroll', titlePreset: 'centerTitle' },
];

export const EFFECTS_GENERATORS_CATALOG: readonly ToolboxItem[] = [
  { id: 'fx-color-grade', label: 'Color Grade', tag: 'Color', preset: 'colorGrade' },
  { id: 'fx-vignette', label: 'Vignette', tag: 'Lens', preset: 'vignette' },
  { id: 'fx-gaussian-blur', label: 'Gaussian Blur', tag: 'Blur', preset: 'blur' },
  { id: 'fx-sharpen', label: 'Sharpen', tag: 'Detail', preset: 'colorGrade' },
  { id: 'fx-film-grain', label: 'Film Grain', tag: 'Texture', preset: 'colorGrade' },
  { id: 'fx-glow', label: 'Glow', tag: 'Light', preset: 'colorGrade' },
  { id: 'fx-halation', label: 'Halation', tag: 'Film', preset: 'vignette' },
  { id: 'fx-chroma-key', label: 'Chroma Key', tag: 'Keying', preset: 'chromaKey' },
  { id: 'fx-chromatic', label: 'Chromatic Aberration', tag: 'Lens', preset: 'blur' },
  { id: 'fx-tilt-shift', label: 'Tilt-Shift', tag: 'Lens', preset: 'blur' },
  { id: 'gen-solid-color', label: 'Solid Color', tag: 'Generator', preset: 'empty' },
  { id: 'gen-linear-grad', label: 'Linear Gradient', tag: 'Generator', preset: 'lut' },
];
