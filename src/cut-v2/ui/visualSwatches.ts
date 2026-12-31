import { parseCubeLut } from '../color/lutParser.ts';
import { BUILTIN_LUTS } from '../media/sampleLibrary.ts';

function encodeSvg(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgb01ToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** Trilinearly samples a 3D LUT parsed by parseCubeLut for live swatch grading. */
function applyCubeToHex(hex: string, lutId: string): string {
  const entry = BUILTIN_LUTS[lutId];
  if (!entry || !entry.cube) return hex;
  const parsed = parseCubeLut(entry.cube);
  if (parsed.type !== '3d' || parsed.size < 2) return hex;
  const [r, g, b] = hexToRgb01(hex);
  const s = parsed.size;
  const maxIdx = s - 1;
  const rx = r * maxIdx;
  const gy = g * maxIdx;
  const bz = b * maxIdx;
  const r0 = Math.floor(rx);
  const g0 = Math.floor(gy);
  const b0 = Math.floor(bz);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);
  const fr = rx - r0;
  const fg = gy - g0;
  const fb = bz - b0;

  const at = (ri: number, gi: number, bi: number): [number, number, number] => {
    const idx = ((bi * s + gi) * s + ri) * 3;
    return [parsed.data[idx], parsed.data[idx + 1], parsed.data[idx + 2]];
  };

  const c000 = at(r0, g0, b0);
  const c100 = at(r1, g0, b0);
  const c010 = at(r0, g1, b0);
  const c110 = at(r1, g1, b0);
  const c001 = at(r0, g0, b1);
  const c101 = at(r1, g0, b1);
  const c011 = at(r0, g1, b1);
  const c111 = at(r1, g1, b1);

  const mix = (a: number, bVal: number, t: number) => a + (bVal - a) * t;
  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c00 = mix(c000[ch], c100[ch], fr);
    const c10 = mix(c010[ch], c110[ch], fr);
    const c01 = mix(c001[ch], c101[ch], fr);
    const c11 = mix(c011[ch], c111[ch], fr);
    const c0 = mix(c00, c10, fg);
    const c1 = mix(c01, c11, fg);
    out[ch] = mix(c0, c1, fb);
  }
  return rgb01ToHex(out[0], out[1], out[2]);
}

const lutSwatchCache = new Map<string, string>();

/**
 * Generates a live-graded mini landscape swatch showing the exact .cube LUT
 * color shift on sky, sun, skin-tone/midtones, foliage, and deep shadows.
 */
export function getLutPreviewSwatch(lutId: string): string {
  const cached = lutSwatchCache.get(lutId);
  if (cached) return cached;
  const sky1 = applyCubeToHex('#1d4ed8', lutId);
  const sky2 = applyCubeToHex('#fb923c', lutId);
  const sun = applyCubeToHex('#fef08a', lutId);
  const hill = applyCubeToHex('#15803d', lutId);
  const shadow = applyCubeToHex('#1e293b', lutId);
  const water = applyCubeToHex('#0e7490', lutId);
  const skin = applyCubeToHex('#eab38a', lutId);

  const url = encodeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 54">
    <defs>
      <linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${sky1}"/>
        <stop offset="100%" stop-color="${sky2}"/>
      </linearGradient>
    </defs>
    <rect width="96" height="54" fill="url(#s)"/>
    <circle cx="70" cy="17" r="8" fill="${sun}"/>
    <path d="M0 36 L22 20 L48 33 L74 18 L96 32 L96 54 L0 54 Z" fill="${hill}"/>
    <path d="M0 40 L34 27 L64 40 L96 33 L96 54 L0 54 Z" fill="${shadow}" opacity="0.88"/>
    <rect y="40" width="96" height="14" fill="${water}" opacity="0.85"/>
    <circle cx="24" cy="39" r="6" fill="${skin}" stroke="rgba(0,0,0,0.25)" stroke-width="1"/>
  </svg>`);
  lutSwatchCache.set(lutId, url);
  return url;
}

const transitionSwatchCache = new Map<string, string>();

/**
 * Generates a dual-clip visual motion swatch illustrating wipe, dissolve,
 * dip-to-black/white, push, slide, zoom, or flash transitions.
 */
export function getTransitionPreviewSwatch(id: string): string {
  const cached = transitionSwatchCache.get(id);
  if (cached) return cached;

  let inner = '';
  if (id.includes('dip-black')) {
    inner = `
      <rect width="36" height="54" fill="#2563eb"/>
      <rect x="36" width="24" height="54" fill="#09090b"/>
      <rect x="60" width="36" height="54" fill="#0d9488"/>
      <rect width="96" height="54" fill="url(#fadeB)"/>`;
  } else if (id.includes('dip-white') || id.includes('flash')) {
    inner = `
      <rect width="38" height="54" fill="#2563eb"/>
      <rect x="38" width="20" height="54" fill="#ffffff"/>
      <rect x="58" width="38" height="54" fill="#f59e0b"/>`;
  } else if (id.includes('wipe-left') || id.includes('push')) {
    inner = `
      <rect width="96" height="54" fill="#0ea5e9"/>
      <polygon points="0,0 54,0 42,54 0,54" fill="#6366f1"/>
      <path d="M58 27 L42 27 M47 21 L41 27 L47 33" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  } else if (id.includes('wipe-right') || id.includes('slide')) {
    inner = `
      <rect width="96" height="54" fill="#6366f1"/>
      <polygon points="44,0 96,0 96,54 56,54" fill="#10b981"/>
      <path d="M38 27 L54 27 M49 21 L55 27 L49 33" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  } else if (id.includes('zoom')) {
    inner = `
      <rect width="96" height="54" fill="#1e1b4b"/>
      <rect x="18" y="10" width="60" height="34" rx="4" fill="#3b82f6" opacity="0.7"/>
      <rect x="30" y="17" width="36" height="20" rx="3" fill="#22d3ee"/>
      <circle cx="48" cy="27" r="4" fill="#fff"/>`;
  } else if (id.includes('blur')) {
    inner = `
      <defs><filter id="b"><feGaussianBlur stdDeviation="3"/></filter></defs>
      <rect width="48" height="54" fill="#3b82f6" filter="url(#b)"/>
      <rect x="48" width="48" height="54" fill="#ec4899" filter="url(#b)"/>
      <line x1="48" y1="0" x2="48" y2="54" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.75"/>`;
  } else if (id.startsWith('atr-')) {
    // Audio crossfade curve
    inner = `
      <rect width="96" height="54" fill="#09090b"/>
      <path d="M6 12 Q48 12 90 44" stroke="#34d399" stroke-width="2.5" fill="none"/>
      <path d="M6 44 Q48 12 90 12" stroke="#38bdf8" stroke-width="2.5" fill="none"/>
      <circle cx="48" cy="22" r="3" fill="#ffffff"/>`;
  } else {
    // Cross dissolve / smooth dissolve
    inner = `
      <defs>
        <linearGradient id="cd" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#3b82f6"/>
          <stop offset="50%" stop-color="#8b5cf6"/>
          <stop offset="100%" stop-color="#14b8a6"/>
        </linearGradient>
      </defs>
      <rect width="96" height="54" fill="url(#cd)"/>
      <text x="16" y="33" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="700" opacity="0.85">A</text>
      <text x="68" y="33" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="700" opacity="0.85">B</text>
      <path d="M36 27 L60 27" stroke="#ffffff" stroke-width="2" stroke-dasharray="3 2"/>`;
  }

  const url = encodeSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 54">${inner}</svg>`
  );
  transitionSwatchCache.set(id, url);
  return url;
}

const effectSwatchCache = new Map<string, string>();

/**
 * Generates a real visual effect swatch (vignette, blur, grain, glow, halation,
 * chroma key, chromatic aberration, tilt-shift, solid color, linear gradient).
 */
export function getEffectPreviewSwatch(id: string): string {
  const cached = effectSwatchCache.get(id);
  if (cached) return cached;

  let inner = '';
  if (id === 'fx-vignette') {
    inner = `
      <defs>
        <radialGradient id="vg" cx="50%" cy="50%" r="60%">
          <stop offset="35%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#09090b"/>
        </radialGradient>
      </defs>
      <rect width="96" height="54" fill="url(#vg)"/>
      <circle cx="48" cy="27" r="14" fill="#fde047" opacity="0.85"/>`;
  } else if (id === 'fx-gaussian-blur' || id === 'fx-tilt-shift') {
    inner = `
      <defs><filter id="gb"><feGaussianBlur stdDeviation="3.2"/></filter></defs>
      <rect width="96" height="54" fill="#1e293b"/>
      <circle cx="32" cy="26" r="14" fill="#3b82f6" filter="url(#gb)"/>
      <circle cx="64" cy="28" r="14" fill="#f97316" filter="url(#gb)"/>`;
  } else if (id === 'fx-chroma-key') {
    inner = `
      <rect width="96" height="54" fill="#16a34a"/>
      <rect x="48" width="48" height="54" fill="#18181b"/>
      <rect x="48" y="0" width="12" height="12" fill="#27272a"/><rect x="72" y="0" width="12" height="12" fill="#27272a"/>
      <rect x="60" y="12" width="12" height="12" fill="#27272a"/><rect x="84" y="12" width="12" height="12" fill="#27272a"/>
      <rect x="48" y="24" width="12" height="12" fill="#27272a"/><rect x="72" y="24" width="12" height="12" fill="#27272a"/>
      <rect x="60" y="36" width="12" height="12" fill="#27272a"/><rect x="84" y="36" width="12" height="12" fill="#27272a"/>
      <circle cx="48" cy="27" r="12" fill="#e4e4e7"/>`;
  } else if (id === 'fx-chromatic') {
    inner = `
      <rect width="96" height="54" fill="#09090b"/>
      <circle cx="43" cy="27" r="15" fill="none" stroke="#ef4444" stroke-width="3" opacity="0.85"/>
      <circle cx="48" cy="27" r="15" fill="none" stroke="#22c55e" stroke-width="3" opacity="0.85"/>
      <circle cx="53" cy="27" r="15" fill="none" stroke="#3b82f6" stroke-width="3" opacity="0.85"/>`;
  } else if (id === 'fx-glow' || id === 'fx-halation') {
    inner = `
      <defs>
        <radialGradient id="gl" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="40%" stop-color="${id === 'fx-halation' ? '#ef4444' : '#38bdf8'}"/>
          <stop offset="100%" stop-color="#09090b"/>
        </radialGradient>
      </defs>
      <rect width="96" height="54" fill="url(#gl)"/>`;
  } else if (id === 'fx-film-grain') {
    inner = `
      <rect width="96" height="54" fill="#27272a"/>
      <rect x="0" y="0" width="96" height="27" fill="#52525b"/>
      <g fill="#f4f4f5" opacity="0.45">
        <circle cx="12" cy="10" r="1.2"/><circle cx="28" cy="18" r="1"/><circle cx="44" cy="9" r="1.4"/>
        <circle cx="66" cy="20" r="1.1"/><circle cx="82" cy="12" r="1.3"/><circle cx="19" cy="36" r="1.2"/>
        <circle cx="38" cy="44" r="1"/><circle cx="56" cy="34" r="1.4"/><circle cx="76" cy="42" r="1.2"/>
      </g>`;
  } else if (id === 'gen-solid-color') {
    inner = `<rect width="96" height="54" fill="#2563eb"/>`;
  } else if (id === 'gen-linear-grad') {
    inner = `
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ec4899"/>
          <stop offset="50%" stop-color="#8b5cf6"/>
          <stop offset="100%" stop-color="#06b6d4"/>
        </linearGradient>
      </defs>
      <rect width="96" height="54" fill="url(#lg)"/>`;
  } else {
    // Color Grade / Sharpen
    inner = `
      <rect width="32" height="54" fill="#ef4444"/>
      <rect x="32" width="32" height="54" fill="#22c55e"/>
      <rect x="64" width="32" height="54" fill="#3b82f6"/>
      <rect width="96" height="54" fill="rgba(9,9,11,0.22)"/>`;
  }

  const url = encodeSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 54">${inner}</svg>`
  );
  effectSwatchCache.set(id, url);
  return url;
}
