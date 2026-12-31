/**
 * Board Font Registry & Excalidraw Google Fonts Bridge.
 *
 * Excalidraw renders text on Canvas2D & SVG by resolving `element.fontFamily`
 * against `FONT_FAMILY` (`Object.entries(FONT_FAMILY)`). By registering Google Fonts
 * dynamically into `FONT_FAMILY` with deterministic numeric IDs (>= 10000) and
 * loading them on demand via `ensureFontLoaded`, Board text elements render
 * natively with any of the 1,960+ Google Fonts and export accurately to PNG & SVG.
 */
import { FONT_FAMILY } from '@excalidraw/excalidraw';
import {
  buildCssStackForCategory,
  ensureFontLoaded,
  type GoogleFontCategory,
} from '../utils/fontLibrary';
import { recordRecentFont } from '../lib/googleFonts';

export interface QuickFontStylePill {
  id: 'hand' | 'sans' | 'serif' | 'script' | 'mono';
  label: string;
  title: string;
  family: string;
  category: GoogleFontCategory;
  builtinId?: number;
}

export const BOARD_QUICK_FONT_PILLS: QuickFontStylePill[] = [
  {
    id: 'hand',
    label: 'Hand',
    title: 'Hand-drawn (Excalifont)',
    family: 'Excalifont',
    category: 'handwriting',
    builtinId: 5,
  },
  {
    id: 'sans',
    label: 'Sans',
    title: 'Clean Sans (Inter)',
    family: 'Inter',
    category: 'sans-serif',
  },
  {
    id: 'serif',
    label: 'Serif',
    title: 'Editorial Serif (Playfair Display)',
    family: 'Playfair Display',
    category: 'serif',
  },
  {
    id: 'script',
    label: 'Script',
    title: 'Script / Wedding (Great Vibes)',
    family: 'Great Vibes',
    category: 'handwriting',
  },
  {
    id: 'mono',
    label: 'Mono',
    title: 'Monospace (JetBrains Mono)',
    family: 'JetBrains Mono',
    category: 'monospace',
  },
];

/** Curated Calligraphy / Wedding / Invitation script & editorial font names */
export const WEDDING_CALLIGRAPHY_FONTS = new Set<string>([
  'great vibes',
  'alex brush',
  'allura',
  'dancing script',
  'pinyon script',
  'parisienne',
  'sacramento',
  'tangerine',
  'italianno',
  'petit formal script',
  'lavishly yours',
  'herr von muellerhoff',
  'mr de haviland',
  'mrs saint delafield',
  'monsieur la doulaise',
  'rochester',
  'marck script',
  'satisfy',
  'courgette',
  'kaushan script',
  'pacifico',
  'caveat',
  'allison',
  'aguafina script',
  'babylonica',
  'beau rivage',
  'birthstone',
  'birthstone bounce',
  'corinthia',
  'euphoria script',
  'fleur de leah',
  'imperial script',
  'luxurious script',
  'meddon',
  'meie script',
  'niconne',
  'passions conflict',
  'qwigley',
  'rouge script',
  'ruthie',
  'windsong',
  'whisper',
  'cormorant garamond',
  'playfair display',
  'cinzel',
  'bodoni moda',
  'eb garamond',
]);

const BUILTIN_ID_TO_NAME: Record<number, string> = {
  1: 'Virgil',
  2: 'Helvetica',
  3: 'Cascadia',
  5: 'Excalifont',
  6: 'Nunito',
  7: 'Lilita One',
  8: 'Comic Shanns',
  9: 'Liberation Sans',
};

const familyToId = new Map<string, number>();
const idToFamily = new Map<number, string>(
  Object.entries(BUILTIN_ID_TO_NAME).map(([k, v]) => [Number(k), v]),
);

function hashFamilyId(family: string): number {
  let h = 2166136261;
  const lower = family.trim().toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    h ^= lower.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 10000 + ((h >>> 0) % 890000);
}

/**
 * Registers a Google Font family into Excalidraw's mutable `FONT_FAMILY` table
 * and returns its stable numeric `fontFamily` ID.
 */
export function registerBoardGoogleFont(family: string): number {
  const clean = family.trim();
  if (!clean || clean === 'Excalifont') return 5;
  if (clean === 'Nunito') return 6;
  if (clean === 'Lilita One') return 7;
  if (clean === 'Comic Shanns') return 8;

  const lower = clean.toLowerCase();
  const existing = familyToId.get(lower);
  if (existing !== undefined) return existing;

  let id = hashFamilyId(clean);
  while (idToFamily.has(id) && idToFamily.get(id)?.toLowerCase() !== lower) {
    id += 1;
  }

  familyToId.set(lower, id);
  idToFamily.set(id, clean);

  const mutableMap = FONT_FAMILY as unknown as Record<string, number>;
  mutableMap[clean] = id;

  return id;
}

/** Pre-register quick pill fonts immediately so they are ready on first click */
for (const pill of BOARD_QUICK_FONT_PILLS) {
  if (!pill.builtinId) {
    registerBoardGoogleFont(pill.family);
  }
}

export function resolveBoardFontFamilyName(
  fontFamilyId: number,
  customData?: Record<string, unknown>,
): string {
  if (typeof customData?.googleFontFamily === 'string' && customData.googleFontFamily.trim()) {
    return customData.googleFontFamily.trim();
  }
  return idToFamily.get(fontFamilyId) ?? 'Excalifont';
}

export async function loadBoardGoogleFont(family: string): Promise<{
  fontFamilyId: number;
  loaded: boolean;
}> {
  const fontFamilyId = registerBoardGoogleFont(family);
  if (family === 'Excalifont' || family === 'Nunito' || family === 'Comic Shanns') {
    return { fontFamilyId, loaded: true };
  }
  recordRecentFont(family);
  const loaded = await ensureFontLoaded(family, 400);
  return { fontFamilyId, loaded };
}

/**
 * Re-registers and loads any custom Google Fonts referenced by saved scene elements.
 */
export function hydrateBoardFontsFromElements(
  elements: readonly Record<string, unknown>[],
): void {
  const seen = new Set<string>();
  for (const el of elements) {
    if (!el || el.isDeleted) continue;
    const cd = el.customData as Record<string, unknown> | undefined;
    const fam = typeof cd?.googleFontFamily === 'string' ? cd.googleFontFamily.trim() : '';
    if (!fam || seen.has(fam.toLowerCase())) continue;
    seen.add(fam.toLowerCase());
    const id = registerBoardGoogleFont(fam);
    if (typeof el.fontFamily === 'number' && el.fontFamily >= 10000 && el.fontFamily !== id) {
      const mutableMap = FONT_FAMILY as unknown as Record<string, number>;
      mutableMap[fam] = el.fontFamily;
      idToFamily.set(el.fontFamily, fam);
    }
    void ensureFontLoaded(fam, 400);
  }
}

/**
 * Injects Google Fonts `@import` rules into an exported SVG's `<defs><style>`
 * so custom fonts selected in Board render accurately in standalone SVG viewers.
 */
export function injectBoardFontsIntoSvg(
  svgEl: SVGSVGElement,
  elements: readonly Record<string, unknown>[],
): void {
  const customFamilies = new Set<string>();
  for (const el of elements) {
    if (!el || el.isDeleted) continue;
    const cd = el.customData as Record<string, unknown> | undefined;
    const fam = typeof cd?.googleFontFamily === 'string' ? cd.googleFontFamily.trim() : '';
    if (fam && !Object.values(BUILTIN_ID_TO_NAME).includes(fam)) {
      customFamilies.add(fam);
    }
  }
  if (customFamilies.size === 0) return;

  const svgNs = 'http://www.w3.org/2000/svg';
  let defs = svgEl.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS(svgNs, 'defs');
    svgEl.insertBefore(defs, svgEl.firstChild);
  }
  const style = document.createElementNS(svgNs, 'style');
  const imports = [...customFamilies]
    .map((fam) => {
      const encoded = encodeURIComponent(fam).replace(/%20/g, '+');
      return `@import url('https://fonts.googleapis.com/css2?family=${encoded}:wght@400;600;700&display=swap');`;
    })
    .join('\n');
  style.textContent = imports;
  defs.appendChild(style);
}

export function getBoardFontPreviewStack(
  family: string,
  category: GoogleFontCategory = 'sans-serif',
): string {
  if (family === 'Excalifont') return 'Excalifont, cursive';
  return buildCssStackForCategory(family, category);
}
