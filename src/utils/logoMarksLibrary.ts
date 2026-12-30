import type {
  CanvasLayer,
  CanvasPageData,
  CircularSealBadgeConfig,
  EditableLetterMarkConfig,
  InterlockingMonogramConfig,
} from '../components/canvas/types';

export const LOGO_MARKS_MANIFEST_URL =
  'https://templates.gleedwave.ai/design-assets/logo-marks/manifest.json';

export const LOGO_MARK_CATEGORIES = [
  'Botanical & Floral',
  'Café, Food & Bakery',
  'Craft, Salon & Local Business',
  'Outdoor, Coastal & Lifestyle',
  'Animals',
  'Birds',
  'Trees',
  'Letter Styles',
] as const;

export type LogoMarkCategory = (typeof LOGO_MARK_CATEGORIES)[number];

export interface LogoMarkItem {
  id: string;
  name: string;
  category: string;
  tags: string[];
  url: string;
  license?: string;
  kind?: 'vector' | 'editable-letter-mark';
  defaultLetter?: string;
  defaultFontFamily?: string;
}

export interface LogoMarksManifest {
  version: number;
  updatedAt: string;
  baseUrl: string;
  licenses: string[];
  categories: Array<{ id: string; label: string }>;
  count: number;
  marks: LogoMarkItem[];
}

// Module-level in-memory caches so /design never refetches manifest or SVGs on template click
let cachedManifest: LogoMarksManifest | null = null;
let manifestPromise: Promise<LogoMarksManifest | null> | null = null;
const svgCache = new Map<string, string>();
const svgInflight = new Map<string, Promise<string | null>>();

export function getCachedLogoMarksManifest(): LogoMarksManifest | null {
  return cachedManifest;
}

export function getCachedLogoMarkSvg(url?: string): string | null {
  if (!url) return null;
  return svgCache.get(url) ?? null;
}

/**
 * Lazy-loads the R2 logo-marks manifest once and caches it in memory.
 */
export async function fetchLogoMarksManifest(): Promise<LogoMarksManifest | null> {
  if (cachedManifest) return cachedManifest;
  if (manifestPromise) return manifestPromise;

  manifestPromise = fetch(LOGO_MARKS_MANIFEST_URL)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as LogoMarksManifest;
      if (!data || !Array.isArray(data.marks)) {
        throw new Error('Invalid logo-marks manifest');
      }
      cachedManifest = data;
      return data;
    })
    .catch(() => {
      manifestPromise = null;
      return null;
    });

  return manifestPromise;
}

/**
 * Lazy-loads a single normalized R2 SVG mark once and caches its markup in memory.
 */
export async function fetchLogoMarkSvg(url: string): Promise<string | null> {
  if (!url) return null;
  const cached = svgCache.get(url);
  if (cached) return cached;

  const inflight = svgInflight.get(url);
  if (inflight) return inflight;

  const req = fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = (await res.text()).trim();
      if (!text.toLowerCase().includes('<svg')) {
        throw new Error('Invalid SVG response');
      }
      svgCache.set(url, text);
      return text;
    })
    .catch(() => null)
    .finally(() => {
      svgInflight.delete(url);
    });

  svgInflight.set(url, req);
  return req;
}

/**
 * Hydrates any `logoMarkUrl` layers on a page whose `customSvg` has not yet been
 * fetched from R2. Used both on template instantiation and right before PNG/SVG export
 * so lazy-loaded R2 marks always render crisply with their active primary color.
 */
export async function hydratePageLogoMarks(page: CanvasPageData): Promise<CanvasPageData> {
  const missing = page.layers.filter(
    (l) => l.kind === 'shape' && l.shapeType === 'custom-svg' && l.logoMarkUrl && !l.customSvg,
  );
  if (missing.length === 0) return page;

  const fetched = await Promise.all(
    missing.map(async (layer) => ({
      id: layer.id,
      svg: await fetchLogoMarkSvg(layer.logoMarkUrl!),
    })),
  );
  const byId = new Map<string, string>();
  for (const item of fetched) {
    if (item.svg) byId.set(item.id, item.svg);
  }
  if (byId.size === 0) return page;

  return {
    ...page,
    layers: page.layers.map((l): CanvasLayer => {
      const svg = byId.get(l.id);
      return svg ? { ...l, customSvg: svg } : l;
    }),
  };
}

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Computes an auto-scaled font size for circular `<textPath>` arcs so long brand
 * names never collide with the left/right `•` or `★` dividers at 9 and 3 o'clock.
 */
export function computeCircularBadgeFontSize(
  text: string,
  radius: number,
  baseSize: number,
  minSize: number,
  letterSpacingEm: number,
): number {
  const clean = text.trim();
  if (!clean) return baseSize;
  // Reserve ~36 degrees of breathing room around each divider (144 deg max sweep)
  const maxArcPx = radius * ((142 * Math.PI) / 180);
  // Generous uppercase display width factor + explicit tracking
  const charWidthFactor = 0.68 + Math.max(0, letterSpacingEm);
  const fitted = maxArcPx / (clean.length * charWidthFactor);
  return Math.max(minSize, Math.min(baseSize, Math.floor(fitted)));
}

/**
 * Builds a crisp, 1000x1000 `currentColor` circular `<textPath>` seal badge SVG.
 * Top and bottom arcs auto-scale their `font-size` based on text length so long
 * brand names never collide with `•` or `★` dividers.
 */
export function buildCircularSealBadgeSvg(
  config: CircularSealBadgeConfig,
  uid = 'seal',
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '') || 'seal';
  const radius = Math.max(280, Math.min(445, config.radius ?? 402));
  const cx = 500;
  const cy = 500;
  const outerRingR = config.outerRingRadius ?? Math.min(486, radius + 68);
  const innerRingR = config.innerRingRadius ?? Math.max(210, radius - 68);
  const ringStyle =
    config.ringStyle ?? (config.showRings === false ? 'none' : 'double');
  const divider =
    config.divider === '★' ? '★' : config.divider === 'none' ? 'none' : '•';
  const fontFamily = config.fontFamily || '"Cinzel", "Playfair Display", Georgia, serif';

  const topText = (config.topText || '').trim().toUpperCase();
  const bottomText = (config.bottomText || '').trim().toUpperCase();

  const topTrackingEm = Math.max(0.04, Math.min(0.45, config.spread ?? 0.24));
  const bottomTrackingEm = Math.min(0.48, topTrackingEm + 0.04);
  const topFontSize = computeCircularBadgeFontSize(topText, radius, 54, 24, topTrackingEm);
  const bottomFontSize = computeCircularBadgeFontSize(bottomText, radius, 38, 20, bottomTrackingEm);

  // Top arc: clockwise from 9 o'clock to 3 o'clock (top half)
  const topPathD = `M ${cx - radius},${cy} A ${radius},${radius} 0 1,1 ${cx + radius},${cy}`;
  // Bottom arc: counter-clockwise from 9 o'clock to 3 o'clock (bottom half, reads left-to-right)
  const bottomRadius = radius + Math.round(bottomFontSize * 0.42);
  const bottomPathD = `M ${cx - bottomRadius},${cy} A ${bottomRadius},${bottomRadius} 0 1,0 ${cx + bottomRadius},${cy}`;

  const dividerSize = divider === '★' ? 30 : 34;

  let ringsMarkup = '';
  if (ringStyle === 'double') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="5" />` +
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR - 14}" fill="none" stroke="currentColor" stroke-width="1.75" opacity="0.6" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.85" />`;
  } else if (ringStyle === 'single') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="3.5" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2" opacity="0.7" />`;
  } else if (ringStyle === 'dashed') {
    ringsMarkup =
      `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="7 12" stroke-linecap="round" />` +
      `<circle cx="${cx}" cy="${cy}" r="${innerRingR}" fill="none" stroke="currentColor" stroke-width="2" opacity="0.75" />`;
  }

  const topTextMarkup = topText
    ? `<text fill="currentColor" font-family="${escapeXmlText(fontFamily)}" font-size="${topFontSize}" font-weight="600" letter-spacing="${(topFontSize * topTrackingEm).toFixed(1)}" dominant-baseline="central"><textPath href="#top-${safeUid}" startOffset="50%" text-anchor="middle">${escapeXmlText(topText)}</textPath></text>`
    : '';

  const bottomTextMarkup = bottomText
    ? `<text fill="currentColor" font-family="${escapeXmlText(fontFamily)}" font-size="${bottomFontSize}" font-weight="500" letter-spacing="${(bottomFontSize * bottomTrackingEm).toFixed(1)}" dominant-baseline="central"><textPath href="#bot-${safeUid}" startOffset="50%" text-anchor="middle">${escapeXmlText(bottomText)}</textPath></text>`
    : '';

  const dividersMarkup =
    divider === 'none'
      ? ''
      : `<text x="${cx - radius}" y="${cy}" fill="currentColor" font-family="Georgia, serif" font-size="${dividerSize}" text-anchor="middle" dominant-baseline="central">${divider}</text>` +
        `<text x="${cx + radius}" y="${cy}" fill="currentColor" font-family="Georgia, serif" font-size="${dividerSize}" text-anchor="middle" dominant-baseline="central">${divider}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" fill="currentColor"><defs><path id="top-${safeUid}" d="${topPathD}" /><path id="bot-${safeUid}" d="${bottomPathD}" /></defs>${ringsMarkup}${topTextMarkup}${bottomTextMarkup}${dividersMarkup}</svg>`;
}

/**
 * Derives 2 uppercase monogram initials from the first letter of the first two
 * words of a brand name (falling back to first two letters of a single word).
 */
export function deriveMonogramInitials(brandName?: string): [string, string] {
  const words = (brandName || '')
    .trim()
    .split(/[\s&•|/-]+/)
    .map((w) => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/g, ''))
    .filter(Boolean);
  if (words.length >= 2) {
    return [words[0][0].toUpperCase(), words[1][0].toUpperCase()];
  }
  if (words.length === 1 && words[0].length >= 2) {
    return [words[0][0].toUpperCase(), words[0][1].toUpperCase()];
  }
  if (words.length === 1) {
    const ch = words[0][0].toUpperCase();
    return [ch, ch];
  }
  return ['A', 'B'];
}

/**
 * Builds an interlocking/offset 2-letter serif monogram SVG (`viewBox="0 0 600 600"`).
 * The top letter uses a background-colored `paint-order="stroke"` so it cleanly
 * slices through the bottom letter; `cutoutColor` updates dynamically on palette swap.
 */
export function buildInterlockingMonogramSvg(
  config: InterlockingMonogramConfig,
  uid = 'mono',
  transparentCutout = false,
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '') || 'mono';
  const [fallbackFirst, fallbackSecond] = deriveMonogramInitials(config.brandName);
  const first = (config.firstLetter || fallbackFirst || 'A').trim().slice(0, 1).toUpperCase();
  const second = (config.secondLetter || fallbackSecond || 'B').trim().slice(0, 1).toUpperCase();
  const fontFamily = config.fontFamily || '"Playfair Display", Georgia, serif';
  const fontWeight = config.fontWeight ?? 600;
  const fontStyle = config.fontStyle ?? 'normal';
  const cutoutColor = config.cutoutColor || '#f4f2ec';
  const frame = config.frame ?? 'none';

  const isDiamond = frame === 'diamond';
  const isCircle = frame === 'circle';
  const fontSize = isDiamond ? 204 : isCircle ? 236 : 264;
  const strokeWidth = isDiamond ? 22 : 26;

  // Offset coordinates create a balanced interlocking diagonal overlap
  const x1 = isDiamond ? 252 : 240;
  const y1 = isDiamond ? 286 : 272;
  const x2 = isDiamond ? 348 : 360;
  const y2 = isDiamond ? 344 : 344;

  let frameMarkup = '';
  if (frame === 'circle') {
    frameMarkup =
      '<circle cx="300" cy="300" r="278" fill="none" stroke="currentColor" stroke-width="3.5" />';
  } else if (frame === 'diamond') {
    frameMarkup =
      '<polygon points="300,22 578,300 300,578 22,300" fill="none" stroke="currentColor" stroke-width="3.5" />';
  } else if (frame === 'rule') {
    frameMarkup =
      '<line x1="176" y1="538" x2="424" y2="538" stroke="currentColor" stroke-width="3" opacity="0.65" />';
  }

  const sharedAttrs =
    `font-family="${escapeXmlText(fontFamily)}" ` +
    `font-size="${fontSize}" ` +
    `font-weight="${fontWeight}" ` +
    `font-style="${fontStyle}" ` +
    'text-anchor="middle" dominant-baseline="central"';

  if (transparentCutout) {
    const maskId = `mono-cut-${safeUid}`;
    const maskDefs =
      `<defs><mask id="${maskId}">` +
      '<rect x="0" y="0" width="600" height="600" fill="#ffffff" />' +
      `<text x="${x2}" y="${y2}" fill="#000000" stroke="#000000" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke" ${sharedAttrs}>${escapeXmlText(second)}</text>` +
      '</mask></defs>';
    const bottomLetter = `<text x="${x1}" y="${y1}" fill="currentColor" mask="url(#${maskId})" ${sharedAttrs}>${escapeXmlText(first)}</text>`;
    const topLetter = `<text x="${x2}" y="${y2}" fill="currentColor" ${sharedAttrs}>${escapeXmlText(second)}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" fill="currentColor">${maskDefs}${frameMarkup}${bottomLetter}${topLetter}</svg>`;
  }

  const bottomLetter = `<text x="${x1}" y="${y1}" fill="currentColor" ${sharedAttrs}>${escapeXmlText(first)}</text>`;
  const topLetter =
    `<text x="${x2}" y="${y2}" fill="currentColor" ` +
    `stroke="${escapeXmlText(cutoutColor)}" stroke-width="${strokeWidth}" ` +
    `stroke-linejoin="round" paint-order="stroke" ${sharedAttrs}>${escapeXmlText(second)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" fill="currentColor">${frameMarkup}${bottomLetter}${topLetter}</svg>`;
}

/**
 * Renders an editable R2 `letter-styles` template SVG by substituting `{{LETTER}}`
 * and `{{FONT_FAMILY}}`, auto-scaling font-size slightly for 2–3 character monograms,
 * and scoping any `<mask id="...">` IDs with `uid` so multiple marks never collide.
 */
export function renderEditableLetterMarkSvg(
  config: EditableLetterMarkConfig,
  uid = 'lm',
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '') || 'lm';
  const rawLetter = (config.letter || 'A').trim().slice(0, 3) || 'A';
  const escapedLetter = escapeXmlText(rawLetter);
  const rawFont = (config.fontFamily || '"Playfair Display", Georgia, serif').trim();
  const escapedFont = escapeXmlText(rawFont);

  let svg = config.templateSvg
    .replaceAll('{{LETTER}}', escapedLetter)
    .replaceAll('{{FONT_FAMILY}}', escapedFont);

  // Auto-scale font-size slightly when user enters 2 or 3 letters (e.g. "AB", "A&B")
  if (rawLetter.length >= 2) {
    const scaleFactor = rawLetter.length === 2 ? 0.72 : 0.56;
    svg = svg.replace(/font-size="(\d+(?:\.\d+)?)"/g, (_m, sizeStr: string) => {
      const nextSize = Math.max(36, Math.round(Number(sizeStr) * scaleFactor));
      return `font-size="${nextSize}"`;
    });
  }

  // Scope mask IDs uniquely per instance
  svg = svg
    .replace(/id="(lm-[a-z0-9-]+)"/gi, `id="$1-${safeUid}"`)
    .replace(/url\(#(lm-[a-z0-9-]+)\)/gi, `url(#$1-${safeUid})`);

  return svg;
}
