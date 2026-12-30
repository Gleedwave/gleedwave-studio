/**
 * Zero-network procedural SVG backdrop & sky preset libraries for `/photo`.
 *
 * Every preset renders instantaneously as a crisp scalable `data:image/svg+xml`
 * data URL — 0 external CORS failures, 0 broken thumbnails, 4K-crisp on Konva.
 */

export interface BackdropSolidPreset {
  id: string;
  name: string;
  color: string;
}

export interface BackdropGradientPreset {
  id: string;
  name: string;
  color1: string;
  color2: string;
  css: string;
}

export interface BackdropScenicPreset {
  id: string;
  name: string;
  url: string;
  previewCss: string;
}

export type SkyCategory = 'clear' | 'clouds' | 'sunset' | 'night' | 'dramatic';

export interface ProceduralSkyPreset {
  id: string;
  name: string;
  category: SkyCategory;
  url: string;
  dominantRgb: [number, number, number];
  luminance: number;
  swatchGradient: string;
}

export const SKY_CATEGORIES: readonly { id: 'all' | SkyCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'clear', label: 'Clear' },
  { id: 'clouds', label: 'Clouds' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
  { id: 'dramatic', label: 'Dramatic' },
] as const;

function svgToDataUrl(svg: string): string {
  const compact = svg.replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(compact)}`;
}

// ---------------------------------------------------------------------------
// Background Remove — Replacement Backdrops
// ---------------------------------------------------------------------------

export const BACKDROP_SOLID_PRESETS: readonly BackdropSolidPreset[] = [
  { id: 'white', name: 'White', color: '#ffffff' },
  { id: 'studio-gray', name: 'Studio Light Gray', color: '#e5e7eb' },
  { id: 'dark-charcoal', name: 'Dark Charcoal', color: '#18181b' },
  { id: 'black', name: 'Black', color: '#050507' },
  { id: 'soft-beige', name: 'Soft Beige', color: '#ebe3d5' },
  { id: 'sky-blue', name: 'Sky Blue', color: '#7dd3fc' },
] as const;

export const BACKDROP_GRADIENT_PRESETS: readonly BackdropGradientPreset[] = [
  {
    id: 'clean-studio-light',
    name: 'Clean Studio Light',
    color1: '#f8fafc',
    color2: '#cbd5e1',
    css: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 100%)',
  },
  {
    id: 'soft-warm-sunset',
    name: 'Soft Warm Sunset',
    color1: '#fed7aa',
    color2: '#f472b6',
    css: 'linear-gradient(135deg, #fed7aa 0%, #f472b6 100%)',
  },
  {
    id: 'deep-indigo',
    name: 'Deep Indigo',
    color1: '#1e1b4b',
    color2: '#4338ca',
    css: 'linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%)',
  },
  {
    id: 'pastel-mesh',
    name: 'Pastel Mesh',
    color1: '#c4b5fd',
    color2: '#67e8f9',
    css: 'linear-gradient(135deg, #c4b5fd 0%, #fbcfe8 50%, #67e8f9 100%)',
  },
] as const;

export const BACKDROP_SCENIC_PRESETS: readonly BackdropScenicPreset[] = [
  {
    id: 'studio-cyclorama',
    name: 'Studio Cyclorama',
    previewCss: 'radial-gradient(circle at 50% 35%, #f4f4f6 0%, #cbd5e1 62%, #94a3b8 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <radialGradient id="cycGlow" cx="50%" cy="32%" r="65%">
            <stop offset="0%" stop-color="#f8fafc"/>
            <stop offset="55%" stop-color="#dbe2ea"/>
            <stop offset="100%" stop-color="#94a3b8"/>
          </radialGradient>
          <linearGradient id="cycFloor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0"/>
            <stop offset="45%" stop-color="#94a3b8" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#64748b" stop-opacity="0.65"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="900" fill="url(#cycGlow)"/>
        <rect y="560" width="1200" height="340" fill="url(#cycFloor)"/>
        <ellipse cx="600" cy="700" rx="460" ry="70" fill="#475569" opacity="0.14"/>
      </svg>
    `),
  },
  {
    id: 'warm-bokeh',
    name: 'Warm Bokeh',
    previewCss: 'radial-gradient(circle at 25% 30%, #fbbf24 0%, #9a3412 52%, #1c1917 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="wbBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#291712"/>
            <stop offset="50%" stop-color="#5c2a18"/>
            <stop offset="100%" stop-color="#1c1412"/>
          </linearGradient>
          <filter id="wbBlur"><feGaussianBlur stdDeviation="16"/></filter>
        </defs>
        <rect width="1200" height="900" fill="url(#wbBg)"/>
        <g filter="url(#wbBlur)" opacity="0.55">
          <circle cx="210" cy="220" r="110" fill="#fde68a"/>
          <circle cx="480" cy="140" r="78" fill="#fb923c"/>
          <circle cx="840" cy="250" r="135" fill="#fcd34d"/>
          <circle cx="1040" cy="170" r="70" fill="#f97316"/>
          <circle cx="320" cy="540" r="95" fill="#f59e0b"/>
          <circle cx="720" cy="610" r="120" fill="#fbbf24"/>
          <circle cx="980" cy="560" r="88" fill="#fdba74"/>
          <circle cx="150" cy="720" r="85" fill="#ea580c"/>
        </g>
      </svg>
    `),
  },
  {
    id: 'minimal-concrete',
    name: 'Minimal Concrete',
    previewCss: 'linear-gradient(160deg, #52525b 0%, #3f3f46 52%, #27272a 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="mcBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#6b7280"/>
            <stop offset="50%" stop-color="#4b5563"/>
            <stop offset="100%" stop-color="#27272a"/>
          </linearGradient>
          <radialGradient id="mcLight" cx="30%" cy="22%" r="60%">
            <stop offset="0%" stop-color="#e5e7eb" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#18181b" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1200" height="900" fill="url(#mcBg)"/>
        <rect width="1200" height="900" fill="url(#mcLight)"/>
        <line x1="0" y1="620" x2="1200" y2="620" stroke="#18181b" stroke-opacity="0.22" stroke-width="2"/>
        <rect y="620" width="1200" height="280" fill="#18181b" opacity="0.2"/>
      </svg>
    `),
  },
  {
    id: 'soft-forest-blur',
    name: 'Soft Forest Blur',
    previewCss: 'linear-gradient(180deg, #14532d 0%, #166534 48%, #052e16 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sfBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1e462a"/>
            <stop offset="50%" stop-color="#143a24"/>
            <stop offset="100%" stop-color="#071d12"/>
          </linearGradient>
          <filter id="sfBlur"><feGaussianBlur stdDeviation="24"/></filter>
        </defs>
        <rect width="1200" height="900" fill="url(#sfBg)"/>
        <g filter="url(#sfBlur)">
          <circle cx="280" cy="180" r="150" fill="#86efac" opacity="0.28"/>
          <circle cx="760" cy="150" r="170" fill="#bbf7d0" opacity="0.24"/>
          <circle cx="520" cy="430" r="200" fill="#22c55e" opacity="0.22"/>
          <circle cx="1020" cy="390" r="150" fill="#4ade80" opacity="0.2"/>
          <rect x="110" y="0" width="80" height="900" fill="#052e16" opacity="0.45"/>
          <rect x="860" y="0" width="110" height="900" fill="#052e16" opacity="0.4"/>
        </g>
      </svg>
    `),
  },
  {
    id: 'city-dusk',
    name: 'City Dusk',
    previewCss: 'linear-gradient(180deg, #1e1b4b 0%, #4c1d95 46%, #f97316 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cdSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="48%" stop-color="#3b1d5e"/>
            <stop offset="78%" stop-color="#c2410c"/>
            <stop offset="100%" stop-color="#1e1b4b"/>
          </linearGradient>
          <filter id="cdBlur"><feGaussianBlur stdDeviation="12"/></filter>
        </defs>
        <rect width="1200" height="900" fill="url(#cdSky)"/>
        <g filter="url(#cdBlur)" opacity="0.65">
          <rect x="40" y="420" width="130" height="480" fill="#0f172a"/>
          <rect x="200" y="340" width="160" height="560" fill="#111827"/>
          <rect x="410" y="460" width="140" height="440" fill="#0b1120"/>
          <rect x="600" y="300" width="170" height="600" fill="#0f172a"/>
          <rect x="820" y="390" width="150" height="510" fill="#111827"/>
          <rect x="1010" y="450" width="160" height="450" fill="#0b1120"/>
          <circle cx="270" cy="610" r="24" fill="#fde047"/>
          <circle cx="690" cy="540" r="30" fill="#38bdf8"/>
          <circle cx="890" cy="620" r="26" fill="#fb923c"/>
          <circle cx="480" cy="670" r="22" fill="#f472b6"/>
        </g>
      </svg>
    `),
  },
  {
    id: 'ocean-horizon',
    name: 'Ocean Horizon',
    previewCss: 'linear-gradient(180deg, #38bdf8 0%, #bae6fd 52%, #0369a1 55%, #0c4a6e 100%)',
    url: svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ohSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0284c7"/>
            <stop offset="60%" stop-color="#7dd3fc"/>
            <stop offset="100%" stop-color="#e0f2fe"/>
          </linearGradient>
          <linearGradient id="ohSea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0369a1"/>
            <stop offset="45%" stop-color="#0c4a6e"/>
            <stop offset="100%" stop-color="#082f49"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="510" fill="url(#ohSky)"/>
        <rect y="510" width="1200" height="390" fill="url(#ohSea)"/>
        <ellipse cx="600" cy="510" rx="420" ry="22" fill="#e0f2fe" opacity="0.35"/>
      </svg>
    `),
  },
] as const;

// ---------------------------------------------------------------------------
// Sky Replace — 26 Procedural Vector Skies Across 5 Mood Categories
// ---------------------------------------------------------------------------

interface SkySpec {
  id: string;
  name: string;
  category: SkyCategory;
  stops: readonly [string, string, string];
  dominantRgb: [number, number, number];
  luminance: number;
  sun?: { cx: number; cy: number; r: number; color: string; opacity?: number };
  clouds?: { color: string; opacity: number; style: 'soft' | 'cumulus' | 'wispy' | 'storm' };
  stars?: boolean;
  milkyWay?: boolean;
  aurora?: boolean;
}

function buildSkySvg(spec: SkySpec): string {
  const [top, mid, bot] = spec.stops;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" preserveAspectRatio="none">`,
    `<defs>`,
    `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0%" stop-color="${top}"/>`,
    `<stop offset="56%" stop-color="${mid}"/>`,
    `<stop offset="100%" stop-color="${bot}"/>`,
    `</linearGradient>`,
    `<filter id="b1"><feGaussianBlur stdDeviation="22"/></filter>`,
    `<filter id="b2"><feGaussianBlur stdDeviation="10"/></filter>`,
    `</defs>`,
    `<rect width="1200" height="720" fill="url(#g)"/>`,
  ];

  if (spec.sun) {
    const { cx, cy, r, color, opacity = 0.72 } = spec.sun;
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${r * 2.4}" fill="${color}" opacity="${(opacity * 0.32).toFixed(2)}" filter="url(#b1)"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="${opacity.toFixed(2)}" filter="url(#b2)"/>`,
    );
  }

  if (spec.aurora) {
    parts.push(
      `<g filter="url(#b1)" opacity="0.58">`,
      `<path d="M-40,360 Q260,120 580,270 T1240,180 L1240,320 Q880,410 560,340 T-40,460 Z" fill="#34d399"/>`,
      `<path d="M-40,290 Q320,170 680,220 T1240,120 L1240,230 Q840,310 520,270 T-40,360 Z" fill="#38bdf8" opacity="0.7"/>`,
      `<path d="M120,220 Q480,80 940,190 L940,260 Q500,170 120,290 Z" fill="#a78bfa" opacity="0.55"/>`,
      `</g>`,
    );
  }

  if (spec.milkyWay) {
    parts.push(
      `<g filter="url(#b1)" opacity="0.46">`,
      `<ellipse cx="620" cy="310" rx="520" ry="110" transform="rotate(-24 620 310)" fill="#818cf8"/>`,
      `<ellipse cx="600" cy="320" rx="340" ry="55" transform="rotate(-24 600 320)" fill="#e0e7ff"/>`,
      `</g>`,
    );
  }

  if (spec.stars) {
    const starCoords = [
      [85, 72, 1.8], [160, 140, 1.2], [230, 58, 1.5], [310, 185, 1.1],
      [395, 92, 2.0], [470, 48, 1.2], [540, 162, 1.4], [615, 78, 1.9],
      [690, 134, 1.1], [775, 62, 1.6], [860, 175, 1.3], [940, 88, 2.1],
      [1025, 142, 1.2], [1110, 68, 1.7], [140, 265, 1.2], [290, 310, 1.5],
      [445, 250, 1.1], [590, 290, 1.4], [745, 240, 1.8], [895, 305, 1.2],
      [1060, 255, 1.5], [210, 410, 1.1], [650, 390, 1.2], [980, 385, 1.4],
    ];
    parts.push(`<g fill="#f8fafc">`);
    for (const [x, y, r] of starCoords) {
      parts.push(`<circle cx="${x}" cy="${y}" r="${r}" opacity="${r > 1.6 ? '0.92' : '0.68'}"/>`);
    }
    parts.push(`</g>`);
  }

  if (spec.clouds) {
    const { color, opacity, style } = spec.clouds;
    parts.push(`<g fill="${color}" opacity="${opacity}" filter="url(#b1)">`);
    if (style === 'cumulus') {
      parts.push(
        `<ellipse cx="250" cy="430" rx="220" ry="74"/>`,
        `<ellipse cx="320" cy="380" rx="150" ry="68"/>`,
        `<ellipse cx="830" cy="390" rx="260" ry="86"/>`,
        `<ellipse cx="920" cy="340" rx="160" ry="72"/>`,
        `<ellipse cx="560" cy="510" rx="240" ry="62"/>`,
      );
    } else if (style === 'wispy') {
      parts.push(
        `<ellipse cx="310" cy="240" rx="340" ry="26" transform="rotate(-5 310 240)"/>`,
        `<ellipse cx="840" cy="190" rx="320" ry="22" transform="rotate(4 840 190)"/>`,
        `<ellipse cx="560" cy="360" rx="420" ry="28" transform="rotate(-2 560 360)"/>`,
        `<ellipse cx="920" cy="440" rx="280" ry="20"/>`,
      );
    } else if (style === 'storm') {
      parts.push(
        `<ellipse cx="260" cy="250" rx="340" ry="120"/>`,
        `<ellipse cx="720" cy="220" rx="390" ry="135"/>`,
        `<ellipse cx="1020" cy="310" rx="280" ry="110"/>`,
        `<ellipse cx="480" cy="390" rx="360" ry="96"/>`,
      );
    } else {
      parts.push(
        `<ellipse cx="280" cy="340" rx="250" ry="56"/>`,
        `<ellipse cx="780" cy="290" rx="290" ry="64"/>`,
        `<ellipse cx="620" cy="470" rx="310" ry="54"/>`,
      );
    }
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return svgToDataUrl(parts.join(''));
}

const SKY_SPECS: readonly SkySpec[] = [
  // Clear & Blue (5)
  {
    id: 'crisp-azure',
    name: 'Crisp Azure',
    category: 'clear',
    stops: ['#1456b8', '#4294e6', '#cde9fc'],
    dominantRgb: [108, 174, 232],
    luminance: 0.68,
    sun: { cx: 940, cy: 170, r: 62, color: '#fffbeb', opacity: 0.55 },
  },
  {
    id: 'summer-cobalt',
    name: 'Summer Cobalt',
    category: 'clear',
    stops: ['#0b3b96', '#2563eb', '#93c5fd'],
    dominantRgb: [64, 128, 224],
    luminance: 0.56,
  },
  {
    id: 'alpine-blue',
    name: 'Alpine Blue',
    category: 'clear',
    stops: ['#1d4ed8', '#60a5fa', '#e0f2fe'],
    dominantRgb: [122, 182, 240],
    luminance: 0.72,
    clouds: { color: '#ffffff', opacity: 0.34, style: 'wispy' },
  },
  {
    id: 'soft-morning-sky',
    name: 'Soft Morning Sky',
    category: 'clear',
    stops: ['#5b8fd9', '#9ec5f0', '#fef3c7'],
    dominantRgb: [172, 206, 236],
    luminance: 0.78,
    sun: { cx: 280, cy: 520, r: 80, color: '#fef9c3', opacity: 0.62 },
  },
  {
    id: 'tropical-cyan',
    name: 'Tropical Cyan',
    category: 'clear',
    stops: ['#0284c7', '#22d3ee', '#cffafe'],
    dominantRgb: [86, 202, 232],
    luminance: 0.74,
    clouds: { color: '#f0f9ff', opacity: 0.42, style: 'soft' },
  },

  // Clouds (5)
  {
    id: 'cumulus-puffs',
    name: 'Cumulus Puffs',
    category: 'clouds',
    stops: ['#1e64c8', '#5fa4e8', '#d8eefc'],
    dominantRgb: [148, 188, 228],
    luminance: 0.71,
    clouds: { color: '#ffffff', opacity: 0.78, style: 'cumulus' },
  },
  {
    id: 'scattered-cirrus',
    name: 'Scattered Cirrus',
    category: 'clouds',
    stops: ['#2563a8', '#6ea6d8', '#dbeafe'],
    dominantRgb: [142, 180, 218],
    luminance: 0.69,
    clouds: { color: '#f8fafc', opacity: 0.64, style: 'wispy' },
  },
  {
    id: 'dramatic-storm-clouds',
    name: 'Dramatic Storm Clouds',
    category: 'clouds',
    stops: ['#182334', '#3d4f68', '#94a3b8'],
    dominantRgb: [96, 114, 136],
    luminance: 0.42,
    clouds: { color: '#cbd5e1', opacity: 0.48, style: 'storm' },
  },
  {
    id: 'silver-lining',
    name: 'Silver Lining',
    category: 'clouds',
    stops: ['#1f2e46', '#566b85', '#e2e8f0'],
    dominantRgb: [132, 148, 168],
    luminance: 0.56,
    sun: { cx: 610, cy: 360, r: 95, color: '#fffbeb', opacity: 0.7 },
    clouds: { color: '#334155', opacity: 0.56, style: 'storm' },
  },
  {
    id: 'moody-overcast',
    name: 'Moody Overcast',
    category: 'clouds',
    stops: ['#334155', '#64748b', '#cbd5e1'],
    dominantRgb: [128, 138, 152],
    luminance: 0.54,
    clouds: { color: '#e2e8f0', opacity: 0.5, style: 'soft' },
  },

  // Sunset & Golden Hour (6)
  {
    id: 'golden-glow',
    name: 'Golden Glow',
    category: 'sunset',
    stops: ['#243462', '#d97742', '#fde68a'],
    dominantRgb: [232, 152, 92],
    luminance: 0.65,
    sun: { cx: 620, cy: 560, r: 105, color: '#fef08a', opacity: 0.82 },
    clouds: { color: '#fed7aa', opacity: 0.45, style: 'wispy' },
  },
  {
    id: 'fiery-horizon',
    name: 'Fiery Horizon',
    category: 'sunset',
    stops: ['#1e1b4b', '#dc2626', '#fbbf24'],
    dominantRgb: [224, 96, 62],
    luminance: 0.52,
    sun: { cx: 580, cy: 590, r: 95, color: '#fde047', opacity: 0.85 },
    clouds: { color: '#fca5a5', opacity: 0.46, style: 'storm' },
  },
  {
    id: 'amber-dusk',
    name: 'Amber Dusk',
    category: 'sunset',
    stops: ['#2d2648', '#b45309', '#fcd34d'],
    dominantRgb: [212, 136, 72],
    luminance: 0.54,
    clouds: { color: '#fdba74', opacity: 0.48, style: 'soft' },
  },
  {
    id: 'coral-sunset',
    name: 'Coral Sunset',
    category: 'sunset',
    stops: ['#3b4a8a', '#fb7185', '#fed7aa'],
    dominantRgb: [238, 138, 146],
    luminance: 0.66,
    sun: { cx: 360, cy: 540, r: 85, color: '#fff1f2', opacity: 0.72 },
    clouds: { color: '#fecdd3', opacity: 0.5, style: 'wispy' },
  },
  {
    id: 'cotton-candy-pastel',
    name: 'Cotton Candy Pastel',
    category: 'sunset',
    stops: ['#60a5fa', '#f9a8d4', '#fef3c7'],
    dominantRgb: [228, 178, 210],
    luminance: 0.76,
    clouds: { color: '#ffffff', opacity: 0.55, style: 'cumulus' },
  },
  {
    id: 'rose-gold-clouds',
    name: 'Rose Gold Clouds',
    category: 'sunset',
    stops: ['#4a5588', '#e2959d', '#fde8d7'],
    dominantRgb: [224, 166, 172],
    luminance: 0.7,
    clouds: { color: '#ffe4e6', opacity: 0.62, style: 'soft' },
  },

  // Twilight & Night (6)
  {
    id: 'blue-hour',
    name: 'Blue Hour',
    category: 'night',
    stops: ['#0c1938', '#1e3a8a', '#60a5fa'],
    dominantRgb: [48, 86, 164],
    luminance: 0.34,
    clouds: { color: '#93c5fd', opacity: 0.25, style: 'wispy' },
  },
  {
    id: 'deep-twilight',
    name: 'Deep Twilight',
    category: 'night',
    stops: ['#090d24', '#1e1b4b', '#6d28d9'],
    dominantRgb: [58, 44, 128],
    luminance: 0.24,
    stars: true,
  },
  {
    id: 'starry-night',
    name: 'Starry Night',
    category: 'night',
    stops: ['#020617', '#0f172a', '#1e293b'],
    dominantRgb: [22, 34, 62],
    luminance: 0.14,
    stars: true,
  },
  {
    id: 'milky-way',
    name: 'Milky Way',
    category: 'night',
    stops: ['#030712', '#0e1736', '#1e2c52'],
    dominantRgb: [28, 44, 86],
    luminance: 0.18,
    stars: true,
    milkyWay: true,
  },
  {
    id: 'crescent-moon-haze',
    name: 'Crescent Moon Haze',
    category: 'night',
    stops: ['#081022', '#172544', '#334e78'],
    dominantRgb: [42, 66, 108],
    luminance: 0.24,
    sun: { cx: 880, cy: 190, r: 44, color: '#f8fafc', opacity: 0.85 },
    stars: true,
    clouds: { color: '#94a3b8', opacity: 0.26, style: 'wispy' },
  },
  {
    id: 'soft-aurora-borealis',
    name: 'Soft Aurora Borealis',
    category: 'night',
    stops: ['#030a18', '#0a2238', '#134e4a'],
    dominantRgb: [36, 132, 122],
    luminance: 0.26,
    stars: true,
    aurora: true,
  },

  // Creative / Dramatic (4)
  {
    id: 'misty-fog',
    name: 'Misty Fog',
    category: 'dramatic',
    stops: ['#64748b', '#94a3b8', '#e2e8f0'],
    dominantRgb: [164, 174, 186],
    luminance: 0.68,
    clouds: { color: '#f8fafc', opacity: 0.62, style: 'soft' },
  },
  {
    id: 'peach-dawn',
    name: 'Peach Dawn',
    category: 'dramatic',
    stops: ['#52699c', '#f4a28c', '#fff0d6'],
    dominantRgb: [236, 174, 152],
    luminance: 0.74,
    sun: { cx: 740, cy: 520, r: 90, color: '#ffedd5', opacity: 0.78 },
  },
  {
    id: 'violet-storm',
    name: 'Violet Storm',
    category: 'dramatic',
    stops: ['#1e1036', '#4c1d95', '#a78bfa'],
    dominantRgb: [108, 74, 176],
    luminance: 0.38,
    clouds: { color: '#ddd6fe', opacity: 0.42, style: 'storm' },
  },
  {
    id: 'warm-desert-sky',
    name: 'Warm Desert Sky',
    category: 'dramatic',
    stops: ['#25638f', '#d4a373', '#faedcd'],
    dominantRgb: [212, 174, 136],
    luminance: 0.7,
    sun: { cx: 260, cy: 230, r: 72, color: '#fef9c3', opacity: 0.65 },
  },
] as const;

export const PROCEDURAL_SKY_PRESETS: readonly ProceduralSkyPreset[] = SKY_SPECS.map((spec) => ({
  id: spec.id,
  name: spec.name,
  category: spec.category,
  url: buildSkySvg(spec),
  dominantRgb: spec.dominantRgb,
  luminance: spec.luminance,
  swatchGradient: `linear-gradient(180deg, ${spec.stops[0]} 0%, ${spec.stops[1]} 56%, ${spec.stops[2]} 100%)`,
}));
