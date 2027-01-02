/**
 * Zero-CDN, COEP-safe Font Binary Resolver for `/design`.
 *
 * Resolves raw font `Uint8Array` buffers (`.woff2` / `.ttf` / `.otf`) from:
 *  1. Bundled offline `@fontsource/*` Latin `.woff2` assets (deduplicated by Vite).
 *  2. User-uploaded IndexedDB fonts ("My Fonts").
 *  3. Self-hosted R2 font binaries (`templates.gleedwave.ai/fonts/...` / `VITE_FONTS_BASE_URL`).
 *  4. In-memory font byte cache populated by `fontLibrary.ts`.
 *
 * NEVER hits external font CDNs (`fonts.googleapis.com` / `fonts.gstatic.com`) or
 * backend APIs during outlining or export.
 */

import inter400Url from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import inter700Url from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import playfair400Url from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url';
import playfair700Url from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import bebas400Url from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import spaceGrotesk400Url from '@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2?url';
import spaceGrotesk700Url from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url';
import jetbrains400Url from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url';
import jetbrains700Url from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';

import {
  fetchMultilingualFontBytes,
  getCustomFontBytesByFamily,
  lookupMultilingualFont,
} from '../lib/multilingualFonts';
import { fetchFontBytes, getCachedFontBytes } from '../utils/fontLibrary';
import type { CanvasPageData } from '../components/canvas/types';

export interface ResolvedFontBuffer {
  family: string;
  requestedFamily: string;
  weight: number;
  bytes: Uint8Array;
  source: 'bundled' | 'custom-idb' | 'r2' | 'cache';
  usedFallback: boolean;
}

const BUNDLED_FONT_URLS: Record<string, { 400: string; 700: string; displayName: string }> = {
  inter: { 400: inter400Url, 700: inter700Url, displayName: 'Inter' },
  'playfair display': {
    400: playfair400Url,
    700: playfair700Url,
    displayName: 'Playfair Display',
  },
  'bebas neue': { 400: bebas400Url, 700: bebas400Url, displayName: 'Bebas Neue' },
  'space grotesk': {
    400: spaceGrotesk400Url,
    700: spaceGrotesk700Url,
    displayName: 'Space Grotesk',
  },
  'jetbrains mono': {
    400: jetbrains400Url,
    700: jetbrains700Url,
    displayName: 'JetBrains Mono',
  },
};

/** Maps built-in system / generic CSS stacks used by default templates to bundled offline fonts. */
const SYSTEM_STACK_TO_BUNDLED: Record<string, string> = {
  '-apple-system': 'inter',
  'blinkmacsystemfont': 'inter',
  'system-ui': 'inter',
  'sf pro display': 'inter',
  'segoe ui': 'inter',
  roboto: 'inter',
  'helvetica neue': 'inter',
  helvetica: 'inter',
  arial: 'inter',
  'sans-serif': 'inter',
  'avenir next': 'space grotesk',
  avenir: 'space grotesk',
  'century gothic': 'space grotesk',
  'trebuchet ms': 'space grotesk',
  'gill sans': 'space grotesk',
  georgia: 'playfair display',
  'times new roman': 'playfair display',
  'palatino linotype': 'playfair display',
  palatino: 'playfair display',
  'book antiqua': 'playfair display',
  cambria: 'playfair display',
  serif: 'playfair display',
  impact: 'bebas neue',
  'arial black': 'bebas neue',
  'ui-monospace': 'jetbrains mono',
  'sf mono': 'jetbrains mono',
  menlo: 'jetbrains mono',
  monaco: 'jetbrains mono',
  consolas: 'jetbrains mono',
  monospace: 'jetbrains mono',
};

const GENERIC_FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
]);

const urlBytesCache = new Map<string, Uint8Array>();
const decompressedTtfCache = new WeakMap<Uint8Array, ArrayBuffer>();

export function parseCssFontStack(familyOrStack: string | undefined): string[] {
  if (!familyOrStack) return [];
  return familyOrStack
    .split(',')
    .map((part) => part.replace(/^["'\s]+|["'\s]+$/g, '').trim())
    .filter(Boolean);
}

async function fetchSameOriginFontUrl(url: string): Promise<Uint8Array | null> {
  const cached = urlBytesCache.get(url);
  if (cached) return cached;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 64) return null;
    const bytes = new Uint8Array(buf);
    urlBytesCache.set(url, bytes);
    return bytes;
  } catch {
    return null;
  }
}

async function loadBundledFontBytes(
  bundledKey: string,
  weight: number,
): Promise<{ family: string; weight: number; bytes: Uint8Array } | null> {
  const spec = BUNDLED_FONT_URLS[bundledKey];
  if (!spec) return null;
  const effectiveW = weight >= 600 ? 700 : 400;
  const url = spec[effectiveW];
  const bytes = await fetchSameOriginFontUrl(url);
  if (!bytes) return null;
  return { family: spec.displayName, weight: effectiveW, bytes };
}

/**
 * Resolves a raw font buffer (`Uint8Array`) for the given CSS font stack & weight
 * without hitting any external font CDN.
 *
 * When `strictNamedFont` is true (default for Convert to Outlines), if the primary
 * requested font is a specific named non-system font that is not bundled, not in
 * My Fonts (IndexedDB), not cached, and not on R2, this checks explicit named
 * bundled fallbacks in the stack (e.g. `"Cinzel", "Playfair Display", Georgia`)
 * before returning `null` so the caller can show a clear user-facing notice.
 */
export async function resolveFontBuffer(
  familyOrStack: string | undefined,
  weight = 400,
  options?: { strictNamedFont?: boolean },
): Promise<ResolvedFontBuffer | null> {
  const strict = options?.strictNamedFont ?? true;
  const stack = parseCssFontStack(familyOrStack);
  const requestedFamily = stack[0] || 'Inter';
  const primaryLower = requestedFamily.toLowerCase();

  // 1. Direct bundled @fontsource hit on primary family
  if (BUNDLED_FONT_URLS[primaryLower]) {
    const loaded = await loadBundledFontBytes(primaryLower, weight);
    if (loaded) {
      return {
        ...loaded,
        requestedFamily,
        source: 'bundled',
        usedFallback: false,
      };
    }
  }

  // 2. Built-in system/generic stack primary (e.g. FONT_OPTIONS[0] `-apple-system, ...`)
  if (SYSTEM_STACK_TO_BUNDLED[primaryLower]) {
    const bundledKey = SYSTEM_STACK_TO_BUNDLED[primaryLower];
    const loaded = await loadBundledFontBytes(bundledKey, weight);
    if (loaded) {
      return {
        ...loaded,
        requestedFamily,
        source: 'bundled',
        usedFallback: false,
      };
    }
  }

  // 3. User-uploaded custom font in IndexedDB ("My Fonts")
  const customBytes = await getCustomFontBytesByFamily(requestedFamily);
  if (customBytes) {
    return {
      family: requestedFamily,
      requestedFamily,
      weight,
      bytes: customBytes,
      source: 'custom-idb',
      usedFallback: false,
    };
  }

  // 4. In-memory fontLibrary byte cache
  const cachedBytes = getCachedFontBytes(requestedFamily, weight);
  if (cachedBytes) {
    return {
      family: requestedFamily,
      requestedFamily,
      weight,
      bytes: cachedBytes,
      source: 'cache',
      usedFallback: false,
    };
  }

  // 5. Self-hosted R2 multilingual font pack (templates.gleedwave.ai/fonts/...)
  if (lookupMultilingualFont(requestedFamily)) {
    const multiBytes = await fetchMultilingualFontBytes(requestedFamily, weight);
    if (multiBytes) {
      return {
        family: requestedFamily,
        requestedFamily,
        weight,
        bytes: multiBytes,
        source: 'r2',
        usedFallback: false,
      };
    }
  }

  // 6. Self-hosted R2 fonts via VITE_FONTS_BASE_URL (never calls external CDNs)
  const r2Bytes = await fetchFontBytes(requestedFamily, weight);
  if (r2Bytes) {
    return {
      family: requestedFamily,
      requestedFamily,
      weight,
      bytes: r2Bytes,
      source: 'r2',
      usedFallback: false,
    };
  }

  // 7. Check explicit named fallback families declared in the layer's CSS stack
  //    (e.g. `"Cinzel", "Playfair Display", Georgia, serif` -> matches bundled Playfair Display)
  for (let i = 1; i < stack.length; i += 1) {
    const fam = stack[i];
    const lower = fam.toLowerCase();
    if (BUNDLED_FONT_URLS[lower]) {
      const loaded = await loadBundledFontBytes(lower, weight);
      if (loaded) {
        return {
          ...loaded,
          requestedFamily,
          source: 'bundled',
          usedFallback: true,
        };
      }
    }
    if (!GENERIC_FAMILIES.has(lower)) {
      const fallbackCustom = await getCustomFontBytesByFamily(fam);
      if (fallbackCustom) {
        return {
          family: fam,
          requestedFamily,
          weight,
          bytes: fallbackCustom,
          source: 'custom-idb',
          usedFallback: true,
        };
      }
    }
  }

  // 8. Non-strict mode (used by resvg-wasm PNG export): fall back via generic stack hints
  if (!strict) {
    for (const fam of stack) {
      const mapped = SYSTEM_STACK_TO_BUNDLED[fam.toLowerCase()];
      if (mapped) {
        const loaded = await loadBundledFontBytes(mapped, weight);
        if (loaded) {
          return {
            ...loaded,
            requestedFamily,
            source: 'bundled',
            usedFallback: true,
          };
        }
      }
    }
    const interFallback = await loadBundledFontBytes('inter', weight);
    if (interFallback) {
      return {
        ...interFallback,
        requestedFamily,
        source: 'bundled',
        usedFallback: true,
      };
    }
  }

  return null;
}

/**
 * Collects deduplicated raw font `Uint8Array` buffers for all text / seal / monogram
 * layers on a page, plus baseline bundled fallback fonts (`Inter`, `Playfair Display`,
 * `JetBrains Mono`) so `@resvg/resvg-wasm` renders crisp typography offline.
 */
export async function collectPageFontBuffers(page: CanvasPageData): Promise<Uint8Array[]> {
  const requests: Array<{ family: string; weight: number }> = [
    // Always include baseline bundled Latin fallbacks for resvg defaultFontFamily / serif / mono
    { family: 'Inter', weight: 400 },
    { family: 'Inter', weight: 700 },
    { family: 'Playfair Display', weight: 400 },
    { family: 'Playfair Display', weight: 700 },
    { family: 'JetBrains Mono', weight: 400 },
  ];

  for (const layer of page.layers) {
    if (!layer.visible) continue;
    if (layer.kind === 'text' && layer.fontFamily) {
      requests.push({ family: layer.fontFamily, weight: layer.fontWeight ?? 700 });
    }
    if (layer.circularBadge?.fontFamily) {
      requests.push({ family: layer.circularBadge.fontFamily, weight: 600 });
      requests.push({ family: layer.circularBadge.fontFamily, weight: 400 });
    }
    if (layer.interlockingMonogram?.fontFamily) {
      requests.push({
        family: layer.interlockingMonogram.fontFamily,
        weight: layer.interlockingMonogram.fontWeight ?? 600,
      });
    }
    if (layer.editableLetterMark?.fontFamily) {
      requests.push({ family: layer.editableLetterMark.fontFamily, weight: 600 });
    }
  }

  const seenKeys = new Set<string>();
  const uniqueRequests: Array<{ family: string; weight: number }> = [];
  for (const req of requests) {
    const key = `${req.family.toLowerCase()}@${req.weight >= 600 ? 700 : 400}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueRequests.push(req);
  }

  const resolved = await Promise.all(
    uniqueRequests.map((req) =>
      resolveFontBuffer(req.family, req.weight, { strictNamedFont: false }),
    ),
  );

  // Deduplicate by underlying Uint8Array reference / content fingerprint
  const seenBuffers = new Set<Uint8Array>();
  const seenFingerprints = new Set<string>();
  const out: Uint8Array[] = [];

  for (const item of resolved) {
    if (!item || seenBuffers.has(item.bytes)) continue;
    const fp = `${item.bytes.byteLength}:${item.bytes[0]}:${item.bytes[1]}:${item.bytes[2]}:${item.bytes[3]}:${item.bytes[item.bytes.byteLength - 1]}`;
    if (seenFingerprints.has(fp)) continue;
    seenBuffers.add(item.bytes);
    seenFingerprints.add(fp);
    out.push(item.bytes);
  }

  return out;
}

/** Checks for the 4-byte `wOF2` magic header. */
function isWoff2Bytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x32
  );
}

let woff2DecompressPromise: Promise<(buf: ArrayBuffer | Uint8Array) => Promise<Uint8Array>> | null = null;

async function getWoff2Decompressor(): Promise<(buf: ArrayBuffer | Uint8Array) => Promise<Uint8Array>> {
  if (!woff2DecompressPromise) {
    woff2DecompressPromise = import('woff2-encoder/decompress').then((mod) => mod.default);
  }
  return woff2DecompressPromise;
}

/**
 * Ensures a font buffer is in raw TTF/OTF/WOFF `ArrayBuffer` format accepted by
 * `opentype.parse(...)`. If the buffer is WOFF2 (such as `@fontsource/*` or R2
 * `.woff2`), lazily decompresses it in the browser via MIT-licensed `wawoff2`.
 */
export async function toOpenTypeArrayBuffer(bytes: Uint8Array): Promise<ArrayBuffer> {
  if (!isWoff2Bytes(bytes)) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy.buffer;
  }

  const cached = decompressedTtfCache.get(bytes);
  if (cached) return cached;

  const decompress = await getWoff2Decompressor();
  const ttfBytes = await decompress(bytes);
  const out = new Uint8Array(ttfBytes.byteLength);
  out.set(ttfBytes);
  decompressedTtfCache.set(bytes, out.buffer);
  return out.buffer;
}
