/**
 * Complete procedural creative libraries for Gleedwave Cut:
 * - 12+ Styled Title Presets wired to Google Fonts + Brand Kit
 * - 16 Real Working WebGL2/Canvas Video Effects (grouped in 4 categories)
 * - 12 1-Click Visual Filter Presets with live CSS & grade patches
 * - 18 Categorized Procedural 3D LUT Presets + live graded thumbnail renderer
 * - 11 Working Video Transitions with preview styles
 * 100% client-side, zero external assets, COOP/COEP safe.
 */
import {
  DEFAULT_COLOR_GRADE,
  type ClipColorGrade,
  type TextClip,
  type TransitionKind,
  type VideoEffectId,
} from './types';
import { buildLiveGradeCss, gradePixel } from './colorUtils';

/* ============================================================================
   1. 12+ STYLED TITLE CARDS (Wired to 1,960+ Google Fonts & Brand Kit)
   ============================================================================ */

export interface ResolveTitlePreset {
  id: string;
  label: string;
  category: 'Lower Third' | 'Captions' | 'Cinema' | 'Social';
  desc: string;
  fontFamily: string;
  previewBg: string;
  clip: Omit<TextClip, 'id' | 'track' | 'start'>;
}

export const RESOLVE_TITLE_PRESETS: ResolveTitlePreset[] = [
  {
    id: 'clean-lower-third',
    label: 'Clean Lower Third',
    category: 'Lower Third',
    desc: 'Crisp dual-line name + role bar',
    fontFamily: 'Inter',
    previewBg: 'linear-gradient(135deg, #0f172a, #1e293b)',
    clip: {
      text: 'Alex Rivera',
      subtitle: 'Creative Director · Gleedwave',
      duration: 3.5,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.88)',
      pillBg: true,
      textShadow: true,
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: 24,
      position: 'bottom',
      posX: 28,
      posY: 84,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      animation: 'slide',
    },
  },
  {
    id: 'bold-pop-hormozi',
    label: 'Bold Pop Captions',
    category: 'Captions',
    desc: 'Hormozi-style high-impact yellow punch',
    fontFamily: 'Montserrat',
    previewBg: 'linear-gradient(135deg, #18181b, #27272a)',
    clip: {
      text: 'WATCH THIS CUT',
      duration: 2.8,
      color: '#fde047',
      bgColor: 'rgba(0, 0, 0, 0.4)',
      pillBg: false,
      textShadow: true,
      strokeColor: '#020617',
      strokeWidth: 3,
      fontFamily: '"Montserrat", system-ui, sans-serif',
      fontSize: 34,
      letterSpacing: 1,
      position: 'center',
      posX: 50,
      posY: 74,
      opacity: 1,
      fadeIn: 0.1,
      fadeOut: 0.1,
      animation: 'pop',
    },
  },
  {
    id: 'cinematic-title',
    label: 'Cinematic Title',
    category: 'Cinema',
    desc: 'Wide-tracked theatrical serif opener',
    fontFamily: 'Playfair Display',
    previewBg: 'linear-gradient(135deg, #020617, #172554)',
    clip: {
      text: 'THE HORIZON',
      subtitle: 'A GLEEDWAVE STUDIO FILM',
      duration: 4.0,
      color: '#f8fafc',
      bgColor: 'rgba(2, 6, 23, 0.25)',
      pillBg: false,
      textShadow: true,
      fontFamily: '"Playfair Display", Georgia, serif',
      fontSize: 36,
      letterSpacing: 6,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.5,
      fadeOut: 0.5,
      animation: 'fade',
    },
  },
  {
    id: 'minimal-subtitle',
    label: 'Minimal Subtitle',
    category: 'Captions',
    desc: 'Clean broadcast bottom subtitle pill',
    fontFamily: 'Plus Jakarta Sans',
    previewBg: 'linear-gradient(135deg, #0f172a, #334155)',
    clip: {
      text: 'Edited 100% locally in Gleedwave Cut',
      duration: 3.4,
      color: '#f8fafc',
      bgColor: 'rgba(2, 6, 23, 0.74)',
      pillBg: true,
      textShadow: false,
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: 20,
      position: 'bottom',
      posX: 50,
      posY: 88,
      opacity: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
      animation: 'fade',
    },
  },
  {
    id: 'doc-name-plate',
    label: 'Documentary Name Plate',
    category: 'Lower Third',
    desc: 'Editorial serif + mono location tag',
    fontFamily: 'Merriweather',
    previewBg: 'linear-gradient(135deg, #1c1917, #292524)',
    clip: {
      text: 'Dr. Maya Lin',
      subtitle: 'SAN FRANCISCO · ARCHIVE INTERVIEW',
      duration: 4.0,
      color: '#fef3c7',
      bgColor: 'rgba(28, 25, 23, 0.86)',
      pillBg: true,
      textShadow: true,
      fontFamily: '"Merriweather", Georgia, serif',
      fontSize: 23,
      letterSpacing: 0.5,
      position: 'bottom',
      posX: 26,
      posY: 82,
      opacity: 1,
      fadeIn: 0.3,
      fadeOut: 0.3,
      animation: 'slide',
    },
  },
  {
    id: 'typewriter-intro',
    label: 'Typewriter Intro',
    category: 'Cinema',
    desc: 'Monospace terminal character reveal',
    fontFamily: 'JetBrains Mono',
    previewBg: 'linear-gradient(135deg, #020617, #064e3b)',
    clip: {
      text: 'SCENE 01 // DAYLIGHT STUDIO',
      duration: 3.2,
      color: '#34d399',
      bgColor: 'rgba(2, 6, 23, 0.84)',
      pillBg: true,
      textShadow: false,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      fontSize: 20,
      letterSpacing: 1.5,
      position: 'center',
      posX: 50,
      posY: 48,
      opacity: 1,
      fadeIn: 0.1,
      fadeOut: 0.25,
      animation: 'typewriter',
    },
  },
  {
    id: 'glitch-headline',
    label: 'Glitch Headline',
    category: 'Social',
    desc: 'Cyber RGB chromatic stutter title',
    fontFamily: 'Space Grotesk',
    previewBg: 'linear-gradient(135deg, #311042, #0f172a)',
    clip: {
      text: 'SYSTEM OVERRIDE',
      subtitle: 'LIVE RENDER PIPELINE',
      duration: 2.6,
      color: '#f8fafc',
      bgColor: 'rgba(15, 23, 42, 0.55)',
      pillBg: false,
      textShadow: true,
      strokeColor: '#06b6d4',
      strokeWidth: 1,
      fontFamily: '"Space Grotesk", system-ui, sans-serif',
      fontSize: 34,
      letterSpacing: 3,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.1,
      fadeOut: 0.15,
      animation: 'glitch',
    },
  },
  {
    id: 'callout-arrow-label',
    label: 'Callout Arrow Label',
    category: 'Social',
    desc: 'Pointer tag for tutorials & demos',
    fontFamily: 'DM Sans',
    previewBg: 'linear-gradient(135deg, #1d4ed8, #0f172a)',
    clip: {
      text: '↗ Key Detail Here',
      duration: 3.0,
      color: '#ffffff',
      bgColor: 'rgba(37, 99, 235, 0.92)',
      pillBg: true,
      textShadow: true,
      fontFamily: '"DM Sans", system-ui, sans-serif',
      fontSize: 19,
      position: 'top',
      posX: 72,
      posY: 26,
      opacity: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
      animation: 'pop',
    },
  },
  {
    id: 'quote-card',
    label: 'Quote Card',
    category: 'Cinema',
    desc: 'Editorial italic pull-quote overlay',
    fontFamily: 'Lora',
    previewBg: 'linear-gradient(135deg, #1e1b4b, #312e81)',
    clip: {
      text: '“Design is intelligence made visible.”',
      subtitle: '— Alina Wheeler',
      duration: 4.0,
      color: '#f8fafc',
      bgColor: 'rgba(15, 23, 42, 0.78)',
      pillBg: true,
      textShadow: true,
      fontFamily: '"Lora", Georgia, serif',
      fontSize: 24,
      lineHeight: 1.35,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.35,
      fadeOut: 0.35,
      animation: 'fade',
    },
  },
  {
    id: 'end-screen-subscribe',
    label: 'End Screen Subscribe',
    category: 'Social',
    desc: 'Creator outro CTA pill with high contrast',
    fontFamily: 'Poppins',
    previewBg: 'linear-gradient(135deg, #be123c, #881337)',
    clip: {
      text: 'SUBSCRIBE & FOLLOW',
      subtitle: 'New studio builds every week',
      duration: 4.0,
      color: '#ffffff',
      bgColor: 'rgba(225, 29, 72, 0.92)',
      pillBg: true,
      textShadow: true,
      fontFamily: '"Poppins", system-ui, sans-serif',
      fontSize: 26,
      letterSpacing: 1.5,
      position: 'center',
      posX: 50,
      posY: 78,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      animation: 'pop',
    },
  },
  {
    id: 'chapter-marker',
    label: 'Chapter Marker',
    category: 'Lower Third',
    desc: 'Minimal top-left chapter slate badge',
    fontFamily: 'Oswald',
    previewBg: 'linear-gradient(135deg, #0f172a, #0369a1)',
    clip: {
      text: 'CHAPTER 02 · COLOR GRADING',
      duration: 3.0,
      color: '#e0f2fe',
      bgColor: 'rgba(2, 6, 23, 0.82)',
      pillBg: true,
      textShadow: false,
      fontFamily: '"Oswald", system-ui, sans-serif',
      fontSize: 19,
      letterSpacing: 2.5,
      position: 'top',
      posX: 28,
      posY: 14,
      opacity: 0.98,
      fadeIn: 0.2,
      fadeOut: 0.2,
      animation: 'slide',
    },
  },
  {
    id: 'stacked-kinetic-text',
    label: 'Stacked Kinetic Text',
    category: 'Social',
    desc: 'Oversized bold display headline + subline',
    fontFamily: 'Bebas Neue',
    previewBg: 'linear-gradient(135deg, #ea580c, #7c2d12)',
    clip: {
      text: 'CREATE WITHOUT LIMITS',
      subtitle: 'ZERO SERVER GPU · 100% BROWSER',
      duration: 3.0,
      color: '#ffffff',
      bgColor: 'rgba(0, 0, 0, 0.3)',
      pillBg: false,
      textShadow: true,
      strokeColor: '#0f172a',
      strokeWidth: 2,
      fontFamily: '"Bebas Neue", system-ui, sans-serif',
      fontSize: 42,
      letterSpacing: 3,
      lineHeight: 1.05,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.18,
      fadeOut: 0.18,
      animation: 'pop',
    },
  },
];

/* ============================================================================
   2. 16 REAL WORKING VIDEO EFFECTS (Grouped into 4 Categories)
   ============================================================================ */

export type VideoEffectCategory =
  | 'Blur & Glow'
  | 'Stylize'
  | 'Transform / Lens'
  | 'Overlays';

export interface ResolveEffectMeta {
  id: VideoEffectId;
  label: string;
  category: VideoEffectCategory;
  desc: string;
  defaultIntensity: number;
  swatch: string;
}

export const RESOLVE_EFFECT_CATALOG: ResolveEffectMeta[] = [
  // Blur & Glow
  {
    id: 'gaussian-blur',
    label: 'Gaussian Blur',
    category: 'Blur & Glow',
    desc: 'Smooth optical defocus blur',
    defaultIntensity: 35,
    swatch: 'linear-gradient(135deg, #38bdf8, #1d4ed8)',
  },
  {
    id: 'directional-blur',
    label: 'Directional Blur',
    category: 'Blur & Glow',
    desc: 'Horizontal motion streak softness',
    defaultIntensity: 40,
    swatch: 'linear-gradient(90deg, #0ea5e9, #6366f1, #0ea5e9)',
  },
  {
    id: 'radial-zoom-blur',
    label: 'Radial Zoom Blur',
    category: 'Blur & Glow',
    desc: 'Speed-burst radial edge vignette blur',
    defaultIntensity: 45,
    swatch: 'radial-gradient(circle, #e0f2fe, #1e40af)',
  },
  {
    id: 'glow-halation',
    label: 'Glow / Halation',
    category: 'Blur & Glow',
    desc: 'Warm filmic highlight bloom & halation',
    defaultIntensity: 50,
    swatch: 'radial-gradient(circle, #fde68a, #ea580c, #1c1917)',
  },
  // Stylize
  {
    id: 'glitch',
    label: 'Glitch',
    category: 'Stylize',
    desc: 'Digital RGB tear & horizontal slice stutter',
    defaultIntensity: 60,
    swatch: 'linear-gradient(135deg, #22d3ee, #0f172a 50%, #f43f5e)',
  },
  {
    id: 'film-grain',
    label: 'Film Grain',
    category: 'Stylize',
    desc: 'Organic 35mm cinema grain texture',
    defaultIntensity: 42,
    swatch: 'linear-gradient(135deg, #475569, #0f172a)',
  },
  {
    id: 'chromatic-aberration',
    label: 'Chromatic Aberration',
    category: 'Stylize',
    desc: 'RGB prism lens edge fringe split',
    defaultIntensity: 55,
    swatch: 'linear-gradient(135deg, #06b6d4, #0f172a 50%, #ec4899)',
  },
  {
    id: 'split-rgb',
    label: 'Split RGB',
    category: 'Stylize',
    desc: 'Wide red/cyan channel separation shift',
    defaultIntensity: 60,
    swatch: 'linear-gradient(90deg, #ef4444, #22c55e, #3b82f6)',
  },
  {
    id: 'vhs-scanlines',
    label: 'VHS',
    category: 'Stylize',
    desc: 'CRT scanlines + analog color drift',
    defaultIntensity: 55,
    swatch: 'repeating-linear-gradient(0deg, #312e81 0 3px, #0f172a 3px 6px)',
  },
  {
    id: 'zoom-pulse',
    label: 'Zoom Pulse',
    category: 'Transform / Lens',
    desc: 'Rhythmic beat-synced scale pump',
    defaultIntensity: 50,
    swatch: 'radial-gradient(circle, #a78bfa, #312e81)',
  },
  {
    id: 'halftone',
    label: 'Halftone',
    category: 'Stylize',
    desc: 'Comic & print dot-matrix screen pattern',
    defaultIntensity: 55,
    swatch: 'radial-gradient(circle, #f8fafc 25%, #0f172a 26%)',
  },
  {
    id: 'pixelate-mosaic',
    label: 'Pixelate',
    category: 'Stylize',
    desc: 'Stylized mosaic censor & retro grid',
    defaultIntensity: 50,
    swatch: 'conic-gradient(#38bdf8 90deg, #0f172a 90deg 180deg, #38bdf8 180deg 270deg, #0f172a 270deg)',
  },
  {
    id: 'old-movie',
    label: 'Old Movie',
    category: 'Stylize',
    desc: 'Warm sepia flicker, scratches & vintage vignette',
    defaultIntensity: 65,
    swatch: 'linear-gradient(135deg, #d97706, #451a03)',
  },
  {
    id: 'sharpen',
    label: 'Sharpen',
    category: 'Stylize',
    desc: 'Crisp micro-contrast & edge clarity',
    defaultIntensity: 45,
    swatch: 'linear-gradient(135deg, #e2e8f0, #334155)',
  },
  {
    id: 'drop-shadow',
    label: 'Drop Shadow',
    category: 'Stylize',
    desc: 'Floating studio depth shadow frame',
    defaultIntensity: 60,
    swatch: 'linear-gradient(135deg, #64748b, #020617)',
  },
  // Transform / Lens
  {
    id: 'camera-shake',
    label: 'Camera Shake',
    category: 'Transform / Lens',
    desc: 'Handheld kinetic micro-jitter motion',
    defaultIntensity: 45,
    swatch: 'linear-gradient(135deg, #f97316, #7c2d12)',
  },
  {
    id: 'ken-burns',
    label: 'Ken Burns Slow Zoom',
    category: 'Transform / Lens',
    desc: 'Smooth continuous documentary push-in',
    defaultIntensity: 50,
    swatch: 'linear-gradient(135deg, #10b981, #064e3b)',
  },
  {
    id: 'mirror-flip',
    label: 'Mirror / Flip',
    category: 'Transform / Lens',
    desc: 'Horizontal mirror reflection effect',
    defaultIntensity: 100,
    swatch: 'linear-gradient(90deg, #8b5cf6 50%, #3b82f6 50%)',
  },
  // Overlays
  {
    id: 'vignette',
    label: 'Vignette',
    category: 'Overlays',
    desc: 'Soft lens corner darkening focus',
    defaultIntensity: 55,
    swatch: 'radial-gradient(circle, #94a3b8, #020617)',
  },
  {
    id: 'letterbox-239',
    label: 'Letterbox (2.39:1)',
    category: 'Overlays',
    desc: 'Anamorphic widescreen cinema bars',
    defaultIntensity: 100,
    swatch: 'linear-gradient(180deg, #000 18%, #334155 18% 82%, #000 82%)',
  },
  {
    id: 'adjustment-clip',
    label: 'Adjustment Clip',
    category: 'Overlays',
    desc: 'Master editorial contrast & polish pass',
    defaultIntensity: 50,
    swatch: 'linear-gradient(135deg, #f59e0b, #3b82f6)',
  },
];

/* ============================================================================
   3. 12 1-CLICK VISUAL FILTER PRESETS (Toolbox → Filters)
   ============================================================================ */

export interface ResolveFilterPreset {
  id: string;
  label: string;
  desc: string;
  swatch: [string, string, string];
  grade: Partial<ClipColorGrade>;
}

export const RESOLVE_FILTER_PRESETS: ResolveFilterPreset[] = [
  {
    id: 'flt-clean-bright',
    label: 'Clean Bright',
    desc: 'Airy lifted exposure & crisp whites',
    swatch: ['#f8fafc', '#bae6fd', '#38bdf8'],
    grade: { exposure: 0.25, contrast: 104, saturation: 108, highlights: 14, shadows: 18, whites: 10 },
  },
  {
    id: 'flt-warm-golden',
    label: 'Warm Golden',
    desc: 'Golden hour amber warmth & glow',
    swatch: ['#fef3c7', '#f59e0b', '#b45309'],
    grade: { exposure: 0.1, contrast: 106, saturation: 118, temperature: 34, tint: 6, highlights: 10 },
  },
  {
    id: 'flt-cool-teal',
    label: 'Cool Teal',
    desc: 'Crisp cyan shadows & clean skin tones',
    swatch: ['#ccfbf1', '#0d9488', '#134e4a'],
    grade: { contrast: 110, saturation: 106, temperature: -28, tint: -8, shadows: -8 },
  },
  {
    id: 'flt-crisp-bw',
    label: 'Crisp B&W',
    desc: 'Punchy monochrome silver contrast',
    swatch: ['#f8fafc', '#64748b', '#09090b'],
    grade: { contrast: 126, saturation: 0, blacks: -14, whites: 16, clarity: 22 },
  },
  {
    id: 'flt-fade-film',
    label: 'Fade Film',
    desc: 'Lifted matte blacks & soft nostalgic roll',
    swatch: ['#fde68a', '#9ca3af', '#374151'],
    grade: { contrast: 88, saturation: 86, temperature: 12, blacks: 24, grain: 28, vignette: 18 },
  },
  {
    id: 'flt-moody-dark',
    label: 'Moody Dark',
    desc: 'Deep cinematic shadows & subdued color',
    swatch: ['#334155', '#1e293b', '#020617'],
    grade: { exposure: -0.32, contrast: 118, saturation: 82, temperature: -12, shadows: -26, vignette: 35 },
  },
  {
    id: 'flt-vibrant-pop',
    label: 'Vibrant Pop',
    desc: 'Social-ready punchy vibrance & clarity',
    swatch: ['#f472b6', '#fb923c', '#2563eb'],
    grade: { exposure: 0.12, contrast: 112, saturation: 132, vibrance: 28, clarity: 18 },
  },
  {
    id: 'flt-vintage-sepia',
    label: 'Vintage Sepia',
    desc: 'Warm archival bronze & soft grain',
    swatch: ['#fef3c7', '#a16207', '#451a03'],
    grade: { contrast: 96, saturation: 46, temperature: 48, tint: 10, grain: 35, vignette: 30 },
  },
  {
    id: 'flt-soft-pastel',
    label: 'Soft Pastel',
    desc: 'Gentle lifted contrast & dreamy blush',
    swatch: ['#fce7f3', '#ddd6fe', '#bae6fd'],
    grade: { exposure: 0.22, contrast: 86, saturation: 92, tint: 16, shadows: 22, highlights: -10 },
  },
  {
    id: 'flt-high-contrast',
    label: 'High Contrast',
    desc: 'Bold dramatic blacks & electric highlights',
    swatch: ['#ffffff', '#3b82f6', '#020617'],
    grade: { contrast: 138, saturation: 114, blacks: -22, whites: 20, clarity: 28 },
  },
  {
    id: 'flt-night-blue',
    label: 'Night Blue',
    desc: 'Moonlit indigo twilight grade',
    swatch: ['#60a5fa', '#1e3a8a', '#020617'],
    grade: { exposure: -0.25, contrast: 114, saturation: 96, temperature: -44, tint: 12, vignette: 32 },
  },
  {
    id: 'flt-neutral-log',
    label: 'Neutral Log',
    desc: 'Flat wide-latitude grading base',
    swatch: ['#e2e8f0', '#94a3b8', '#475569'],
    grade: { exposure: 0, contrast: 82, saturation: 78, shadows: 20, highlights: -20 },
  },
];

/* ============================================================================
   4. 18 CATEGORIZED PROCEDURAL 3D LUT PRESETS (Color Page LUT Gallery)
   ============================================================================ */

export type LutCategoryId =
  | 'all'
  | 'Film Looks'
  | 'Cinema'
  | 'Log to Rec.709'
  | 'Vintage'
  | 'B&W'
  | 'Social/Pop'
  | 'My LUTs';

export interface ResolveLutPreset {
  id: string;
  name: string;
  category: Exclude<LutCategoryId, 'all' | 'My LUTs'>;
  desc: string;
  grade: ClipColorGrade;
}

function makeLutGrade(patch: Partial<ClipColorGrade>): ClipColorGrade {
  return {
    ...structuredClone(DEFAULT_COLOR_GRADE),
    ...patch,
    lift: { ...DEFAULT_COLOR_GRADE.lift, ...(patch.lift ?? {}) },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(patch.gamma ?? {}) },
    gain: { ...DEFAULT_COLOR_GRADE.gain, ...(patch.gain ?? {}) },
    offset: { ...(DEFAULT_COLOR_GRADE.offset ?? { r: 0, g: 0, b: 0, y: 0 }), ...(patch.offset ?? {}) },
  };
}

export const RESOLVE_LUT_CATALOG: ResolveLutPreset[] = [
  // Film Looks (3)
  {
    id: 'lut-kodak-2383',
    name: 'Kodak 2383 Print',
    category: 'Film Looks',
    desc: 'Classic theatrical 35mm print emulation',
    grade: makeLutGrade({
      contrast: 118,
      saturation: 112,
      temperature: 14,
      lift: { r: -0.08, g: 0.02, b: 0.14, y: -0.05 },
      gain: { r: 0.14, g: 0.05, b: -0.08, y: 0.05 },
      grain: 18,
      vignette: 16,
    }),
  },
  {
    id: 'lut-fuji-eterna',
    name: 'Fuji Eterna 250D',
    category: 'Film Looks',
    desc: 'Silky emerald greens & gentle skin roll-off',
    grade: makeLutGrade({
      contrast: 106,
      saturation: 98,
      temperature: -6,
      tint: -10,
      lift: { r: -0.05, g: 0.08, b: 0.06, y: 0.02 },
      gamma: { r: 0.02, g: 0.04, b: -0.02, y: 0.02 },
      grain: 14,
    }),
  },
  {
    id: 'lut-portra-400',
    name: 'Portra Warm 400',
    category: 'Film Looks',
    desc: 'Creamy highlights & flattering golden midtones',
    grade: makeLutGrade({
      exposure: 0.14,
      contrast: 96,
      saturation: 108,
      temperature: 22,
      tint: 8,
      gamma: { r: 0.1, g: 0.04, b: -0.08, y: 0.04 },
      grain: 20,
    }),
  },

  // Cinema (3)
  {
    id: 'lut-teal-orange',
    name: 'Teal & Orange',
    category: 'Cinema',
    desc: 'Blockbuster complementary shadow/highlight split',
    grade: makeLutGrade({
      contrast: 120,
      saturation: 120,
      lift: { r: -0.18, g: 0.06, b: 0.22, y: -0.06 },
      gamma: { r: 0.06, g: 0.02, b: -0.06, y: 0 },
      gain: { r: 0.24, g: 0.08, b: -0.18, y: 0.04 },
      vignette: 22,
    }),
  },
  {
    id: 'lut-anamorphic-mood',
    name: 'Anamorphic Moody',
    category: 'Cinema',
    desc: 'Deep slate lows & cool steel highlights',
    grade: makeLutGrade({
      exposure: -0.18,
      contrast: 122,
      saturation: 84,
      temperature: -18,
      lift: { r: -0.12, g: 0, b: 0.16, y: -0.08 },
      gain: { r: 0.02, g: 0.06, b: 0.12, y: 0 },
      vignette: 32,
    }),
  },
  {
    id: 'lut-scifi-tungsten',
    name: 'Sci-Fi Tungsten',
    category: 'Cinema',
    desc: 'Electric cyan & magenta neon night look',
    grade: makeLutGrade({
      contrast: 124,
      saturation: 118,
      temperature: -30,
      tint: 18,
      lift: { r: -0.1, g: 0.08, b: 0.24, y: -0.05 },
      gain: { r: 0.16, g: -0.06, b: 0.14, y: 0.04 },
    }),
  },

  // Log to Rec.709 (3)
  {
    id: 'lut-slog3-709',
    name: 'S-Log3 → Rec.709',
    category: 'Log to Rec.709',
    desc: 'Sony S-Log3 neutral broadcast conversion',
    grade: makeLutGrade({
      exposure: 0.08,
      contrast: 124,
      saturation: 122,
      shadows: -12,
      highlights: 10,
      blacks: -10,
      whites: 10,
    }),
  },
  {
    id: 'lut-clog2-709',
    name: 'C-Log2 → Rec.709',
    category: 'Log to Rec.709',
    desc: 'Canon C-Log2 warm organic Rec.709 transform',
    grade: makeLutGrade({
      exposure: 0.05,
      contrast: 120,
      saturation: 118,
      temperature: 10,
      tint: 4,
      blacks: -8,
      whites: 8,
    }),
  },
  {
    id: 'lut-vlog-709',
    name: 'V-Log → Rec.709',
    category: 'Log to Rec.709',
    desc: 'Panasonic V-Log crisp neutral contrast',
    grade: makeLutGrade({
      exposure: 0.04,
      contrast: 126,
      saturation: 116,
      clarity: 12,
      blacks: -12,
      whites: 12,
    }),
  },

  // Vintage (3)
  {
    id: 'lut-kodachrome-70s',
    name: '1970s Kodachrome',
    category: 'Vintage',
    desc: 'Rich nostalgic reds & warm golden highlights',
    grade: makeLutGrade({
      contrast: 114,
      saturation: 116,
      temperature: 30,
      tint: 8,
      lift: { r: 0.06, g: -0.02, b: -0.1, y: 0.02 },
      gain: { r: 0.16, g: 0.06, b: -0.14, y: 0.02 },
      grain: 32,
      vignette: 26,
    }),
  },
  {
    id: 'lut-90s-disposable',
    name: '90s Disposable Matte',
    category: 'Vintage',
    desc: 'Green-tinted shadows & lifted analog matte',
    grade: makeLutGrade({
      contrast: 90,
      saturation: 92,
      temperature: 8,
      tint: -12,
      blacks: 22,
      lift: { r: -0.04, g: 0.12, b: 0.04, y: 0.06 },
      grain: 38,
    }),
  },
  {
    id: 'lut-sepia-archive',
    name: 'Warm Sepia Archive',
    category: 'Vintage',
    desc: 'Antique bronze monochrome patina',
    grade: makeLutGrade({
      contrast: 104,
      saturation: 38,
      temperature: 54,
      tint: 10,
      grain: 34,
      vignette: 34,
    }),
  },

  // B&W (3)
  {
    id: 'lut-trix-400',
    name: 'Tri-X 400 Contrast',
    category: 'B&W',
    desc: 'Iconic photojournalism punchy grain B&W',
    grade: makeLutGrade({
      contrast: 134,
      saturation: 0,
      blacks: -18,
      whites: 18,
      clarity: 26,
      grain: 34,
    }),
  },
  {
    id: 'lut-silver-gelatin',
    name: 'Silver Gelatin Soft',
    category: 'B&W',
    desc: 'Fine-art gallery midtone smoothness',
    grade: makeLutGrade({
      exposure: 0.1,
      contrast: 108,
      saturation: 0,
      shadows: 14,
      highlights: -8,
      grain: 14,
    }),
  },
  {
    id: 'lut-noir-shadows',
    name: 'Noir Deep Shadows',
    category: 'B&W',
    desc: 'Chiaroscuro crushed blacks & dramatic vignette',
    grade: makeLutGrade({
      exposure: -0.22,
      contrast: 146,
      saturation: 0,
      blacks: -28,
      whites: 22,
      vignette: 44,
    }),
  },

  // Social / Pop (3)
  {
    id: 'lut-creator-vibrant',
    name: 'Creator Vibrant',
    category: 'Social/Pop',
    desc: 'Clean YouTube & Reels pop with crisp skin',
    grade: makeLutGrade({
      exposure: 0.14,
      contrast: 112,
      saturation: 126,
      vibrance: 24,
      temperature: 10,
      clarity: 16,
    }),
  },
  {
    id: 'lut-golden-vlog',
    name: 'Golden Hour Vlog',
    category: 'Social/Pop',
    desc: 'Sun-kissed warm travel & lifestyle polish',
    grade: makeLutGrade({
      exposure: 0.12,
      contrast: 106,
      saturation: 120,
      temperature: 32,
      tint: 6,
      highlights: 12,
      shadows: 12,
    }),
  },
  {
    id: 'lut-editorial-crisp',
    name: 'Editorial Crisp',
    category: 'Social/Pop',
    desc: 'Clean modern studio white balance & micro-detail',
    grade: makeLutGrade({
      exposure: 0.08,
      contrast: 114,
      saturation: 104,
      temperature: -6,
      clarity: 24,
      sharpen: 30,
    }),
  },
];

/* ============================================================================
   5. 11 WORKING VIDEO TRANSITIONS
   ============================================================================ */

export interface ResolveTransitionPreset {
  kind: TransitionKind;
  label: string;
  desc: string;
  duration: number;
  previewClass: string;
}

export const RESOLVE_TRANSITION_CATALOG: ResolveTransitionPreset[] = [
  { kind: 'cross-dissolve', label: 'Cross Dissolve', desc: 'Smooth opacity blend', duration: 0.6, previewClass: 'tr-dissolve' },
  { kind: 'dip-to-black', label: 'Dip to Black', desc: 'Cinematic black fade', duration: 0.7, previewClass: 'tr-dip-black' },
  { kind: 'dip-to-white', label: 'Dip to White', desc: 'Bright flash transition', duration: 0.6, previewClass: 'tr-dip-white' },
  { kind: 'slide-left', label: 'Slide Left', desc: 'Crisp leftward push', duration: 0.5, previewClass: 'tr-slide-left' },
  { kind: 'slide-right', label: 'Slide Right', desc: 'Crisp rightward push', duration: 0.5, previewClass: 'tr-slide-right' },
  { kind: 'wipe', label: 'Linear Wipe', desc: 'Clean horizontal reveal wipe', duration: 0.55, previewClass: 'tr-wipe' },
  { kind: 'zoom-in', label: 'Zoom In', desc: 'Dynamic punch-in entrance', duration: 0.45, previewClass: 'tr-zoom-in' },
  { kind: 'zoom-out', label: 'Zoom Out', desc: 'Wide reveal pull-back', duration: 0.45, previewClass: 'tr-zoom-out' },
  { kind: 'whip-pan', label: 'Whip Pan', desc: 'High-energy directional swipe', duration: 0.4, previewClass: 'tr-whip' },
  { kind: 'glitch', label: 'Glitch Flash', desc: 'Digital RGB stutter flash', duration: 0.4, previewClass: 'tr-glitch' },
  { kind: 'blur-dissolve', label: 'Blur Dissolve', desc: 'Soft dreamlike optical blend', duration: 0.6, previewClass: 'tr-blur' },
];

/* ============================================================================
   6. LIVE GRADED LUT PREVIEW THUMBNAIL RENDERER (Zero Blank Icons!)
   ============================================================================ */

let cachedFallbackCanvas: HTMLCanvasElement | null = null;

/**
 * Generates a vibrant, realistic scenic reference canvas (warm sunset + teal sea + skin/color swatches)
 * so LUT preview thumbnails always look rich and informative even before a user drops media onto V1.
 */
function getFallbackScenicCanvas(): HTMLCanvasElement {
  if (cachedFallbackCanvas) return cachedFallbackCanvas;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 72;
  const ctx = c.getContext('2d');
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 44);
    sky.addColorStop(0, '#1e3a8a');
    sky.addColorStop(0.55, '#f97316');
    sky.addColorStop(1, '#fde68a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 128, 44);

    // Sun glow
    const sun = ctx.createRadialGradient(84, 34, 2, 84, 34, 24);
    sun.addColorStop(0, '#fffbeb');
    sun.addColorStop(0.5, 'rgba(251, 146, 60, 0.7)');
    sun.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(50, 8, 68, 44);

    // Mountains
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(28, 22);
    ctx.lineTo(56, 38);
    ctx.lineTo(94, 24);
    ctx.lineTo(128, 40);
    ctx.lineTo(128, 44);
    ctx.closePath();
    ctx.fill();

    // Teal water foreground
    const sea = ctx.createLinearGradient(0, 44, 0, 72);
    sea.addColorStop(0, '#0d9488');
    sea.addColorStop(1, '#0f172a');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 44, 128, 28);

    // Foliage / portrait accent & highlight
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(20, 56, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5cfa8';
    ctx.beginPath();
    ctx.arc(64, 52, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  cachedFallbackCanvas = c;
  return c;
}

/**
 * Renders a crisp 128×72 live graded thumbnail data URL for any LUT / Filter grade
 * using the active video frame (or fallback scenic reference) through our exact pixel grader!
 */
export function renderGradedThumbnailDataUrl(
  source: HTMLVideoElement | HTMLImageElement | null,
  grade: ClipColorGrade,
  fallbackImg?: HTMLImageElement | null,
): string {
  const W = 128;
  const H = 72;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';

  const isFrameNonBlack = (data: Uint8ClampedArray): boolean => {
    let maxVal = 0;
    for (let i = 0; i < data.length; i += 64) {
      const m = Math.max(data[i], data[i + 1], data[i + 2]);
      if (m > maxVal) maxVal = m;
      if (maxVal >= 12) return true;
    }
    return false;
  };

  let drewLive = false;
  if (source) {
    try {
      if (
        source instanceof HTMLVideoElement &&
        source.readyState >= 2 &&
        source.videoWidth > 0
      ) {
        ctx.drawImage(source, 0, 0, W, H);
        const probe = ctx.getImageData(0, 0, W, H).data;
        drewLive = isFrameNonBlack(probe);
      } else if (
        source instanceof HTMLImageElement &&
        source.complete &&
        source.naturalWidth > 0
      ) {
        ctx.drawImage(source, 0, 0, W, H);
        const probe = ctx.getImageData(0, 0, W, H).data;
        drewLive = isFrameNonBlack(probe);
      }
    } catch {
      drewLive = false;
    }
  }
  if (!drewLive && fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
    try {
      ctx.drawImage(fallbackImg, 0, 0, W, H);
      const probe = ctx.getImageData(0, 0, W, H).data;
      drewLive = isFrameNonBlack(probe);
    } catch {
      drewLive = false;
    }
  }
  if (!drewLive) {
    ctx.drawImage(getFallbackScenicCanvas(), 0, 0, W, H);
  }

  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = gradePixel(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, grade);
    d[i] = Math.round(r * 255);
    d[i + 1] = Math.round(g * 255);
    d[i + 2] = Math.round(b * 255);
  }
  ctx.putImageData(img, 0, 0);

  // Subtle vignette preview if present
  if ((grade.vignette ?? 0) > 6) {
    const vGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.2, W / 2, H / 2, W * 0.66);
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(1, `rgba(0,0,0,${Math.min(0.7, (grade.vignette / 100) * 0.65).toFixed(2)})`);
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, W, H);
  }

  try {
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return '';
  }
}

/** Quick CSS filter string for instant Filter Preview Cards */
export function buildFilterCardCss(gradePatch: Partial<ClipColorGrade>): string {
  const full = makeLutGrade(gradePatch);
  return buildLiveGradeCss(full).filter;
}

/* ============================================================================
   5. 105 STYLED TEXT PRESETS (21 × Titles / Captions / Neon / Social / Stickers)
   Rendered by the shared Canvas 2D textEngine for both preview and export.
   ============================================================================ */

export type TextPresetCategory =
  | 'Titles'
  | 'Captions'
  | 'Neon'
  | 'Social'
  | 'Stickers';

export const TEXT_PRESET_CATEGORIES: TextPresetCategory[] = [
  'Titles',
  'Captions',
  'Neon',
  'Social',
  'Stickers',
];

export type StyledTextPresetClip = Omit<TextClip, 'id' | 'track' | 'start'>;

export interface StyledTextPreset {
  id: string;
  label: string;
  category: TextPresetCategory;
  clip: StyledTextPresetClip;
}

interface PresetFont {
  name: string;
  stack: string;
  weight: number;
}

const stackOf = (name: string, fallback: string) => `"${name}", ${fallback}`;

const TITLE_FONTS: PresetFont[] = [
  { name: 'Playfair Display', stack: stackOf('Playfair Display', 'serif'), weight: 700 },
  { name: 'Cinzel', stack: stackOf('Cinzel', 'serif'), weight: 700 },
  { name: 'Bebas Neue', stack: stackOf('Bebas Neue', 'sans-serif'), weight: 400 },
  { name: 'Abril Fatface', stack: stackOf('Abril Fatface', 'serif'), weight: 400 },
  { name: 'Oswald', stack: stackOf('Oswald', 'sans-serif'), weight: 600 },
  { name: 'DM Serif Display', stack: stackOf('DM Serif Display', 'serif'), weight: 400 },
  { name: 'Space Grotesk', stack: stackOf('Space Grotesk', 'sans-serif'), weight: 700 },
];
const CAPTION_FONTS: PresetFont[] = [
  { name: 'Inter', stack: stackOf('Inter', 'system-ui, sans-serif'), weight: 700 },
  { name: 'Poppins', stack: stackOf('Poppins', 'sans-serif'), weight: 600 },
  { name: 'Montserrat', stack: stackOf('Montserrat', 'sans-serif'), weight: 700 },
  { name: 'Roboto Condensed', stack: stackOf('Roboto Condensed', 'sans-serif'), weight: 700 },
  { name: 'Raleway', stack: stackOf('Raleway', 'sans-serif'), weight: 600 },
  { name: 'Archivo Black', stack: stackOf('Archivo Black', 'sans-serif'), weight: 400 },
  { name: 'Noto Sans Myanmar', stack: stackOf('Noto Sans Myanmar', 'sans-serif'), weight: 700 },
];
const NEON_FONTS: PresetFont[] = [
  { name: 'Orbitron', stack: stackOf('Orbitron', 'sans-serif'), weight: 700 },
  { name: 'Monoton', stack: stackOf('Monoton', 'cursive'), weight: 400 },
  { name: 'Righteous', stack: stackOf('Righteous', 'sans-serif'), weight: 400 },
  { name: 'Pacifico', stack: stackOf('Pacifico', 'cursive'), weight: 400 },
  { name: 'Russo One', stack: stackOf('Russo One', 'sans-serif'), weight: 400 },
  { name: 'Lobster', stack: stackOf('Lobster', 'cursive'), weight: 400 },
  { name: 'Space Grotesk', stack: stackOf('Space Grotesk', 'sans-serif'), weight: 700 },
];
const SOCIAL_FONTS: PresetFont[] = [
  { name: 'Anton', stack: stackOf('Anton', 'sans-serif'), weight: 400 },
  { name: 'Poppins', stack: stackOf('Poppins', 'sans-serif'), weight: 800 },
  { name: 'Montserrat', stack: stackOf('Montserrat', 'sans-serif'), weight: 800 },
  { name: 'Lilita One', stack: stackOf('Lilita One', 'sans-serif'), weight: 400 },
  { name: 'Archivo Black', stack: stackOf('Archivo Black', 'sans-serif'), weight: 400 },
  { name: 'Caveat', stack: stackOf('Caveat', 'cursive'), weight: 700 },
  { name: 'Inter', stack: stackOf('Inter', 'system-ui, sans-serif'), weight: 800 },
];
const STICKER_FONTS: PresetFont[] = [
  { name: 'Bangers', stack: stackOf('Bangers', 'cursive'), weight: 400 },
  { name: 'Luckiest Guy', stack: stackOf('Luckiest Guy', 'cursive'), weight: 400 },
  { name: 'Permanent Marker', stack: stackOf('Permanent Marker', 'cursive'), weight: 400 },
  { name: 'Fredoka', stack: stackOf('Fredoka', 'sans-serif'), weight: 700 },
  { name: 'Lilita One', stack: stackOf('Lilita One', 'sans-serif'), weight: 400 },
  { name: 'Baloo 2', stack: stackOf('Baloo 2', 'sans-serif'), weight: 800 },
  { name: 'Press Start 2P', stack: stackOf('Press Start 2P', 'monospace'), weight: 400 },
];

interface PresetPalette {
  name: string;
  main: string;
  accent: string;
  dark: string;
}

const PALETTES: PresetPalette[] = [
  { name: 'Ivory', main: '#fafaf9', accent: '#f59e0b', dark: '#0f172a' },
  { name: 'Gold', main: '#facc15', accent: '#b45309', dark: '#1c1917' },
  { name: 'Crimson', main: '#fb7185', accent: '#be123c', dark: '#1f0a12' },
];
const NEON_PALETTES: PresetPalette[] = [
  { name: 'Cyan', main: '#e0fbff', accent: '#22d3ee', dark: '#06222b' },
  { name: 'Magenta', main: '#ffe4fb', accent: '#e879f9', dark: '#2a0a2e' },
  { name: 'Lime', main: '#f3ffd9', accent: '#a3e635', dark: '#142206' },
];
const SOCIAL_PALETTES: PresetPalette[] = [
  { name: 'Sunset', main: '#ffffff', accent: '#f97316', dark: '#7c2d12' },
  { name: 'Violet', main: '#ffffff', accent: '#8b5cf6', dark: '#2e1065' },
  { name: 'Mint', main: '#052e16', accent: '#34d399', dark: '#ecfdf5' },
];
const STICKER_PALETTES: PresetPalette[] = [
  { name: 'Pop Yellow', main: '#fde047', accent: '#111827', dark: '#ffffff' },
  { name: 'Hot Pink', main: '#ffffff', accent: '#ec4899', dark: '#500724' },
  { name: 'Sky', main: '#ffffff', accent: '#0ea5e9', dark: '#082f49' },
];

const SAMPLE_TEXT: Record<TextPresetCategory, string[]> = {
  Titles: ['Your Title', 'MAIN EVENT', 'Chapter One', 'The Journey', 'Golden Hour', 'Opening Night', 'Behind the Scenes'],
  Captions: ['Add your caption here', 'Subtitles that pop', 'Speak your story', 'Clear & readable', 'Watch closely', 'Line one\nLine two', 'မင်္ဂလာပါ'],
  Neon: ['NEON NIGHTS', 'After Dark', 'Open 24/7', 'Glow Up', 'Synthwave', 'Electric', 'LIVE'],
  Social: ['Follow Me', 'NEW VIDEO', 'Like & Subscribe', 'Link in bio', 'Part 1', 'Trending', 'POV:'],
  Stickers: ['WOW!', 'BOOM', 'Love it', 'OMG!', 'Level Up', 'Cool!', 'Yes!'],
};

function buildCategoryPresets(
  category: TextPresetCategory,
  fonts: PresetFont[],
  palettes: PresetPalette[],
): StyledTextPreset[] {
  const out: StyledTextPreset[] = [];
  for (let i = 0; i < 21; i += 1) {
    const font = fonts[i % fonts.length];
    const pal = palettes[Math.floor(i / fonts.length) % palettes.length];
    const text = SAMPLE_TEXT[category][i % SAMPLE_TEXT[category].length];
    const alt = i % 2 === 1;
    const base: StyledTextPresetClip = {
      text,
      duration: 4,
      color: pal.main,
      bgColor: 'transparent',
      pillBg: false,
      textShadow: false,
      fontFamily: font.stack,
      fontWeight: font.weight,
      fontSize: 40,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.2,
      fadeOut: 0.2,
      animation: 'fade',
      align: 'center',
    };
    let clip: StyledTextPresetClip;
    switch (category) {
      case 'Titles':
        clip = {
          ...base,
          fontSize: 48 + (i % 3) * 4,
          letterSpacing: alt ? 4 : 1,
          textCase: i % 3 === 0 ? 'upper' : 'none',
          italic: i % 7 === 3,
          shadow: { color: '#000000', opacity: 0.55, blur: 14, distance: 3 },
          strokeWidth: i % 5 === 0 ? 1 : 0,
          strokeColor: pal.accent,
          underline: i % 9 === 4,
          animation: i % 4 === 0 ? 'slide' : i % 4 === 1 ? 'fade' : i % 4 === 2 ? 'pop' : 'typewriter',
        };
        break;
      case 'Captions':
        clip = {
          ...base,
          fontSize: 28 + (i % 3) * 2,
          position: 'bottom',
          posY: 84,
          color: alt ? '#ffffff' : pal.main,
          strokeWidth: alt ? 0 : 3,
          strokeColor: '#000000',
          background: alt
            ? { enabled: true, color: pal.dark, opacity: 0.55 + (i % 4) * 0.1, radius: 6 + (i % 5) * 4 }
            : { enabled: false, color: pal.dark, opacity: 0.7, radius: 8 },
          shadow: { color: '#000000', opacity: 0.6, blur: 6, distance: 2 },
          lineHeight: 1.25,
          animation: 'fade',
        };
        break;
      case 'Neon':
        clip = {
          ...base,
          fontSize: 46,
          color: pal.main,
          strokeWidth: 1,
          strokeColor: pal.accent,
          letterSpacing: alt ? 5 : 2,
          shadow: { color: pal.accent, opacity: 1, blur: 14 + (i % 3) * 6, distance: 0 },
          background: i % 6 === 5
            ? { enabled: true, color: pal.dark, opacity: 0.85, radius: 14 }
            : { enabled: false, color: pal.dark, opacity: 0.8, radius: 12 },
          textCase: i % 3 === 0 ? 'upper' : 'none',
          animation: i % 3 === 0 ? 'pop' : 'fade',
        };
        break;
      case 'Social':
        clip = {
          ...base,
          fontSize: 38 + (i % 3) * 3,
          color: pal.main,
          textCase: i % 2 === 0 ? 'upper' : 'none',
          background: {
            enabled: true,
            color: pal.accent,
            opacity: 1,
            radius: i % 3 === 0 ? 4 : i % 3 === 1 ? 14 : 40,
          },
          shadow: { color: pal.dark, opacity: 0.35, blur: 10, distance: 4 },
          rotation: i % 4 === 3 ? -3 : 0,
          animation: i % 3 === 0 ? 'slide' : 'pop',
        };
        break;
      default:
        clip = {
          ...base,
          fontSize: 52,
          color: pal.main,
          strokeWidth: 4,
          strokeColor: pal.accent,
          shadow: { color: pal.dark, opacity: 0.9, blur: 0, distance: 4 + (i % 3) * 2 },
          rotation: [-6, 5, -3, 4, -8, 6, 0][i % 7],
          textCase: 'upper',
          animation: 'pop',
        };
    }
    out.push({
      id: `${category.toLowerCase()}-${String(i + 1).padStart(2, '0')}`,
      label: `${font.name} · ${pal.name}`,
      category,
      clip,
    });
  }
  return out;
}

export const STYLED_TEXT_PRESETS: StyledTextPreset[] = [
  ...buildCategoryPresets('Titles', TITLE_FONTS, PALETTES),
  ...buildCategoryPresets('Captions', CAPTION_FONTS, PALETTES),
  ...buildCategoryPresets('Neon', NEON_FONTS, NEON_PALETTES),
  ...buildCategoryPresets('Social', SOCIAL_FONTS, SOCIAL_PALETTES),
  ...buildCategoryPresets('Stickers', STICKER_FONTS, STICKER_PALETTES),
];
