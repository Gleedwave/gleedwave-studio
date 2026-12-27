import {
  GOOGLE_FONT_CATEGORIES,
  POPULAR_GOOGLE_FONTS,
  RAW_GOOGLE_FONTS,
  type GoogleFontCategory,
} from './googleFontsCatalog';
import {
  loadCustomFontByFamily,
  loadMultilingualFont,
  lookupMultilingualFont,
} from './multilingualFonts';

export type { GoogleFontCategory };

export interface GoogleFontItem {
  family: string;
  category: GoogleFontCategory;
  cssFamily: string;
  isSystem?: boolean;
  isPopular?: boolean;
}

export const SYSTEM_FONT_ITEMS: GoogleFontItem[] = [
  {
    family: 'System Sans',
    category: 'sans-serif',
    cssFamily:
      '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    isSystem: true,
    isPopular: true,
  },
  {
    family: 'Editorial Serif',
    category: 'serif',
    cssFamily: 'Georgia, "Times New Roman", Cambria, serif',
    isSystem: true,
    isPopular: true,
  },
  {
    family: 'System Mono',
    category: 'monospace',
    cssFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    isSystem: true,
    isPopular: true,
  },
];

function fallbackForCategory(cat: GoogleFontCategory): string {
  switch (cat) {
    case 'serif':
      return 'Georgia, serif';
    case 'monospace':
      return 'ui-monospace, monospace';
    case 'handwriting':
      return 'cursive';
    case 'display':
      return 'system-ui, sans-serif';
    default:
      return 'system-ui, -apple-system, sans-serif';
  }
}

export function buildCssFontStack(
  family: string,
  category: GoogleFontCategory = 'sans-serif',
): string {
  const sys = SYSTEM_FONT_ITEMS.find(
    (s) => s.family.toLowerCase() === family.toLowerCase() || s.cssFamily === family,
  );
  if (sys) return sys.cssFamily;
  const clean = family.replace(/["']/g, '').trim();
  return `"${clean}", ${fallbackForCategory(category)}`;
}

const popularSet = new Set(POPULAR_GOOGLE_FONTS);

export const ALL_GOOGLE_FONTS: GoogleFontItem[] = RAW_GOOGLE_FONTS.map(
  ([family, catIdx]) => {
    const category = GOOGLE_FONT_CATEGORIES[catIdx] ?? 'sans-serif';
    return {
      family,
      category,
      cssFamily: buildCssFontStack(family, category),
      isPopular: popularSet.has(family),
    };
  },
);

const fontByLowerName = new Map<string, GoogleFontItem>();
for (const item of SYSTEM_FONT_ITEMS) {
  fontByLowerName.set(item.family.toLowerCase(), item);
}
for (const item of ALL_GOOGLE_FONTS) {
  fontByLowerName.set(item.family.toLowerCase(), item);
}

export const TOTAL_GOOGLE_FONTS_COUNT = ALL_GOOGLE_FONTS.length;

/** Extracts a clean display name from any CSS `font-family` stack. */
export function extractFontDisplayName(cssFamily: string | undefined): string {
  if (!cssFamily || !cssFamily.trim()) return 'System Sans';
  const sys = SYSTEM_FONT_ITEMS.find((s) => s.cssFamily === cssFamily);
  if (sys) return sys.family;
  const first = cssFamily.split(',')[0]?.replace(/["']/g, '').trim() ?? '';
  if (!first) return 'System Sans';
  if (first === '-apple-system' || first === 'system-ui') return 'System Sans';
  if (first === 'ui-monospace') return 'System Mono';
  const known = fontByLowerName.get(first.toLowerCase());
  return known ? known.family : first;
}

export function lookupGoogleFont(nameOrCss: string | undefined): GoogleFontItem | null {
  if (!nameOrCss) return null;
  const display = extractFontDisplayName(nameOrCss);
  return fontByLowerName.get(display.toLowerCase()) ?? null;
}

// Recent fonts persisted in localStorage
const RECENT_KEY = 'gleedwave_studio_recent_fonts_v1';

export function getRecentFonts(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function recordRecentFont(family: string): void {
  const clean = extractFontDisplayName(family);
  if (!clean) return;
  try {
    const prev = getRecentFonts().filter((f) => f !== clean);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([clean, ...prev].slice(0, 12)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Searches the full static 1,960+ Google Fonts catalog instantaneously (0ms, zero network).
 * Popular designer fonts appear first when query is empty.
 */
export function searchGoogleFonts(options: {
  query?: string;
  category?: GoogleFontCategory | 'all';
  limit?: number;
}): { items: GoogleFontItem[]; totalMatches: number } {
  const q = (options.query ?? '').trim().toLowerCase();
  const cat = options.category ?? 'all';
  const limit = options.limit ?? 60;

  let pool: GoogleFontItem[];
  if (!q) {
    const popularItems: GoogleFontItem[] = [];
    for (const name of POPULAR_GOOGLE_FONTS) {
      const found = fontByLowerName.get(name.toLowerCase());
      if (found && (cat === 'all' || found.category === cat)) {
        popularItems.push(found);
      }
    }
    const rest = ALL_GOOGLE_FONTS.filter(
      (f) => !f.isPopular && (cat === 'all' || f.category === cat),
    );
    const sys = SYSTEM_FONT_ITEMS.filter(
      (s) => cat === 'all' || s.category === cat,
    );
    pool = [...sys, ...popularItems, ...rest];
  } else {
    const startsWith: GoogleFontItem[] = [];
    const contains: GoogleFontItem[] = [];
    for (const item of [...SYSTEM_FONT_ITEMS, ...ALL_GOOGLE_FONTS]) {
      if (cat !== 'all' && item.category !== cat) continue;
      const lower = item.family.toLowerCase();
      if (lower.startsWith(q)) startsWith.push(item);
      else if (lower.includes(q)) contains.push(item);
    }
    pool = [...startsWith, ...contains];
  }

  return {
    items: pool.slice(0, limit),
    totalMatches: pool.length,
  };
}

// COOP/COEP-safe on-demand Google Fonts loader via CORS fetch → inline <style> sheet
// (Guarantees Access-Control-Allow-Origin compliance under COEP: require-corp and 0 console errors when offline.)
const loadedFamilies = new Set<string>();
const pendingFamilies = new Map<string, Promise<boolean>>();
const STYLE_ELEMENT_ID = 'gleedwave-google-fonts-sheet';

function getOrCreateFontStyleEl(): HTMLStyleElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ELEMENT_ID;
    document.head.appendChild(el);
  }
  return el;
}

/**
 * Loads a Google Font family on demand using CORS-mode `fetch` so it remains
 * 100% compatible with `Cross-Origin-Embedder-Policy: require-corp` (`SharedArrayBuffer`).
 * Never throws or logs console errors when offline or in restricted environments.
 */
const BUNDLED_LOCAL_FONTS = new Set([
  'inter',
  'space grotesk',
  'playfair display',
  'bebas neue',
  'jetbrains mono',
]);

export async function loadGoogleFontCoepSafe(
  familyOrCss: string,
  weight = 400,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;

  // 0. Already bundled locally via @fontsource/* (0 network, 0 CORS)
  const displayName = extractFontDisplayName(familyOrCss).toLowerCase();
  if (BUNDLED_LOCAL_FONTS.has(displayName)) {
    return true;
  }

  // 1. Check user-uploaded IndexedDB custom fonts ("My Fonts")
  const customLoaded = await loadCustomFontByFamily(familyOrCss);
  if (customLoaded) return true;

  // 2. Check multilingual SIL OFL font pack hosted on templates.gleedwave.ai/fonts/
  const multiEntry = lookupMultilingualFont(familyOrCss);
  if (multiEntry) {
    const r2Loaded = await loadMultilingualFont(multiEntry.family, weight);
    if (r2Loaded) return true;
  }

  const item = lookupGoogleFont(familyOrCss);
  if (item?.isSystem) return true;

  const family = item?.family ?? multiEntry?.family;
  if (!family) return false;
  if (loadedFamilies.has(family)) return true;

  // Avoid cross-origin fetch errors when no COEP-safe font proxy is configured on localhost
  const proxyBase = (import.meta.env.VITE_FONTS_PROXY_URL as string | undefined)?.trim();
  const isLocalDev =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (isLocalDev && !proxyBase) {
    loadedFamilies.add(family);
    return false;
  }

  const inflight = pendingFamilies.get(family);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const encoded = encodeURIComponent(family).replace(/%20/g, '+');
      const cssBase = proxyBase
        ? `${proxyBase.replace(/\/+$/, '')}/css2`
        : '/api/fonts/css2';
      const cssUrl = `${cssBase}?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`;
      let res = await fetch(cssUrl, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) {
        const fallbackUrl = `${cssBase}?family=${encoded}&display=swap`;
        res = await fetch(fallbackUrl, { mode: 'cors', credentials: 'omit' });
        if (!res.ok) return false;
      }
      const cssText = await res.text();
      if (!cssText.includes('@font-face')) return false;

      const styleEl = getOrCreateFontStyleEl();
      if (styleEl && !styleEl.textContent?.includes(`font-family: '${family}'`)) {
        styleEl.appendChild(document.createTextNode(`\n/* ${family} */\n${cssText}\n`));
      }
      loadedFamilies.add(family);
      if ('fonts' in document) {
        await document.fonts.load(`${weight} 16px "${family}"`).catch(() => {});
      }
      return true;
    } catch {
      // Offline or blocked network: silently fall back to system stack with 0 console errors
      return false;
    } finally {
      pendingFamilies.delete(family);
    }
  })();

  pendingFamilies.set(family, task);
  return task;
}

/**
 * Loads a small batch of font names cleanly (e.g. active Brand Kit fonts or visible picker rows).
 */
export function preloadGoogleFonts(families: (string | undefined)[]): void {
  for (const fam of families) {
    if (fam) void loadGoogleFontCoepSafe(fam);
  }
}
