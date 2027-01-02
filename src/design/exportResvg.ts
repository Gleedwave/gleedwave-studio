/**
 * Client-side Pixel-Accurate SVG-to-PNG Export via `@resvg/resvg-wasm` (MPL-2.0).
 *
 * - Dynamically imports `@resvg/resvg-wasm` and fetches `index_bg.wasm` (~2.4 MiB)
 *   lazily ONLY on export — zero bloat on the initial `/design` page load bundle
 *   and comfortably under the Cloudflare Workers 25 MiB per-asset static limit.
 * - Passes loaded local/R2/custom font `Uint8Array` buffers into `Resvg`
 *   `font.fontBuffers` so custom typography, `<textPath>` seals, masks, and
 *   filters match the editor canvas with zero external font CDN calls.
 * - Supports 1×, 2×, and 3× export scales and provides a clean fallback to native
 *   Canvas 2D export only if WASM fails to initialize.
 */

import resvgWasmAssetUrl from '@resvg/resvg-wasm/index_bg.wasm?url';
import {
  buildPageSvg,
  renderPageToCanvas,
} from '../components/canvas/renderer';
import { getImageClipPolygonPoints } from '../components/canvas/shapeSvg';
import type { CanvasPageData } from '../components/canvas/types';
import { hydratePageLogoMarks } from '../utils/logoMarksLibrary';
import { collectPageFontBuffers, parseCssFontStack } from './fontBufferLoader';

export type ResvgExportScale = 1 | 2 | 3;

export interface ResvgPngExportResult {
  blob: Blob;
  width: number;
  height: number;
  scale: ResvgExportScale;
  engine: 'resvg-wasm' | 'canvas-fallback';
  fontBuffersLoaded: number;
  fallbackReason?: string;
}

type ResvgModule = typeof import('@resvg/resvg-wasm');

const CUSTOM_RESVG_WASM_URL =
  (import.meta.env.VITE_RESVG_WASM_URL as string | undefined)?.trim() || '';

let resvgInitPromise: Promise<ResvgModule> | null = null;

async function ensureResvgInitialized(): Promise<ResvgModule> {
  if (resvgInitPromise) return resvgInitPromise;

  resvgInitPromise = (async () => {
    const mod = await import('@resvg/resvg-wasm');
    const wasmUrl = CUSTOM_RESVG_WASM_URL || resvgWasmAssetUrl;
    const res = await fetch(wasmUrl, {
      mode: wasmUrl.startsWith('http') ? 'cors' : 'same-origin',
      credentials: wasmUrl.startsWith('http') ? 'omit' : 'same-origin',
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch resvg WASM (HTTP ${res.status})`);
    }
    const wasmBytes = await res.arrayBuffer();
    await mod.initWasm(wasmBytes);
    return mod;
  })().catch((err) => {
    // Reset so a transient failure can be retried later
    resvgInitPromise = null;
    throw err;
  });

  return resvgInitPromise;
}

/**
 * Maps generic/system CSS font stacks to the bundled offline font names registered
 * in `fontBuffers` so `resvg` selects the exact bundled typeface.
 */
function normalizeFontFamilyForResvg(familyOrStack: string | undefined): string {
  const stack = parseCssFontStack(familyOrStack);
  if (stack.length === 0) return 'Inter, sans-serif';
  const primary = stack[0].toLowerCase();

  if (
    primary === '-apple-system' ||
    primary === 'blinkmacsystemfont' ||
    primary === 'system-ui' ||
    primary === 'sf pro display' ||
    primary === 'segoe ui' ||
    primary === 'helvetica neue' ||
    primary === 'helvetica' ||
    primary === 'arial'
  ) {
    return 'Inter, sans-serif';
  }
  if (
    primary === 'avenir next' ||
    primary === 'avenir' ||
    primary === 'century gothic' ||
    primary === 'trebuchet ms'
  ) {
    return '"Space Grotesk", Inter, sans-serif';
  }
  if (
    primary === 'georgia' ||
    primary === 'palatino linotype' ||
    primary === 'palatino' ||
    primary === 'times new roman'
  ) {
    return '"Playfair Display", serif';
  }
  if (primary === 'impact' || primary === 'arial black') {
    return '"Bebas Neue", Inter, sans-serif';
  }
  if (
    primary === 'ui-monospace' ||
    primary === 'sf mono' ||
    primary === 'menlo' ||
    primary === 'monaco' ||
    primary === 'consolas'
  ) {
    return '"JetBrains Mono", monospace';
  }
  return familyOrStack!;
}

/**
 * Produces an SVG document tuned for `@resvg/resvg-wasm`:
 * - Normalizes system CSS font stacks onto bundled `fontBuffers` families.
 * - Preserves `layerBlur`, shape `flipH`/`flipV`, and polygon/arch image clip masks.
 */
function buildEnhancedResvgSvg(page: CanvasPageData, transparentBg: boolean): string {
  const normalizedPage: CanvasPageData = {
    ...page,
    layers: page.layers.map((layer) => {
      if (layer.kind === 'text') {
        return {
          ...layer,
          fontFamily: normalizeFontFamilyForResvg(layer.fontFamily),
        };
      }
      if (layer.kind === 'shape' && layer.circularBadge) {
        return {
          ...layer,
          circularBadge: {
            ...layer.circularBadge,
            fontFamily: normalizeFontFamilyForResvg(layer.circularBadge.fontFamily),
          },
        };
      }
      if (layer.kind === 'shape' && layer.interlockingMonogram) {
        return {
          ...layer,
          interlockingMonogram: {
            ...layer.interlockingMonogram,
            fontFamily: normalizeFontFamilyForResvg(layer.interlockingMonogram.fontFamily),
          },
        };
      }
      return layer;
    }),
  };

  let svg = buildPageSvg(normalizedPage, transparentBg);

  // Inject clip-mask polygons for editorial image layers (if any) and Gaussian blur defs
  const extraDefs: string[] = [];
  normalizedPage.layers.forEach((layer, idx) => {
    if (!layer.visible) return;
    if (layer.kind === 'image' && layer.clipMask && layer.clipMask !== 'none') {
      const clipId = `img-clip-${idx}`;
      if (layer.clipMask === 'arch') {
        const r = Math.min(layer.w / 2, layer.h / 2);
        const archPath = `M 0 ${layer.h} L 0 ${r} A ${r} ${r} 0 0 1 ${layer.w} ${r} L ${layer.w} ${layer.h} Z`;
        svg = svg.replace(
          new RegExp(`<clipPath id="${clipId}">[\\s\\S]*?<\\/clipPath>`),
          `<clipPath id="${clipId}"><path d="${archPath}" /></clipPath>`,
        );
      } else {
        const pts = getImageClipPolygonPoints(layer.clipMask);
        if (pts && pts.length >= 3) {
          const polyPts = pts
            .map(([px, py]) => `${((px / 100) * layer.w).toFixed(1)},${((py / 100) * layer.h).toFixed(1)}`)
            .join(' ');
          svg = svg.replace(
            new RegExp(`<clipPath id="${clipId}">[\\s\\S]*?<\\/clipPath>`),
            `<clipPath id="${clipId}"><polygon points="${polyPts}" /></clipPath>`,
          );
        }
      }
    }
    if (layer.kind === 'shape' && layer.layerBlur && layer.layerBlur > 0) {
      const blurId = `blur-${idx}`;
      extraDefs.push(
        `<filter id="${blurId}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${(layer.layerBlur / 2).toFixed(1)}" /></filter>`,
      );
    }
  });

  if (extraDefs.length > 0) {
    if (svg.includes('</defs>')) {
      svg = svg.replace('</defs>', `    ${extraDefs.join('\n    ')}\n  </defs>`);
    } else {
      svg = svg.replace(
        /<svg([^>]*)>/,
        `<svg$1>\n  <defs>\n    ${extraDefs.join('\n    ')}\n  </defs>`,
      );
    }
  }

  return svg;
}

/**
 * Resolves any `<image href="...">` assets referenced by the SVG into PNG/JPEG bytes
 * so `resvg.resolveImage(...)` renders embedded photos/logos crisply in WASM.
 */
async function fetchImageHrefAsBytes(href: string): Promise<Uint8Array | null> {
  if (!href) return null;
  try {
    const res = await fetch(href, {
      mode: href.startsWith('http') ? 'cors' : 'same-origin',
      credentials: href.startsWith('http') ? 'omit' : 'same-origin',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const rawBuf = await res.arrayBuffer();
    // resvg natively decodes PNG and JPEG bytes directly
    if (ct.includes('image/png') || ct.includes('image/jpeg') || ct.includes('image/jpg')) {
      return new Uint8Array(rawBuf);
    }
    // Re-encode WebP/GIF/SVG image blobs to PNG via offscreen canvas for resvg compatibility
    if (typeof document !== 'undefined' && typeof createImageBitmap !== 'undefined') {
      const blob = new Blob([rawBuf], { type: ct || 'image/png' });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const pngBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png'),
        );
        if (pngBlob) {
          return new Uint8Array(await pngBlob.arrayBuffer());
        }
      } else {
        bitmap.close();
      }
    }
    return new Uint8Array(rawBuf);
  } catch {
    return null;
  }
}

/**
 * Rasterizes a raw SVG markup string into a PNG `Blob` using `@resvg/resvg-wasm`.
 */
export async function renderSvgStringToPngWithResvg(
  svgMarkup: string,
  options: {
    scale?: ResvgExportScale;
    fontBuffers?: Uint8Array[];
    background?: string;
  } = {},
): Promise<{ blob: Blob; width: number; height: number }> {
  const { Resvg } = await ensureResvgInitialized();
  const scale = options.scale ?? 2;
  const fontBuffers = options.fontBuffers ?? [];

  const resvg = new Resvg(svgMarkup, {
    fitTo: { mode: 'zoom', value: scale },
    shapeRendering: 2,
    textRendering: 2,
    imageRendering: 0,
    ...(options.background ? { background: options.background } : {}),
    font: {
      fontBuffers,
      defaultFontFamily: 'Inter',
      sansSerifFamily: 'Inter',
      serifFamily: 'Playfair Display',
      monospaceFamily: 'JetBrains Mono',
    },
  });

  try {
    const unresolved = resvg.imagesToResolve();
    if (Array.isArray(unresolved) && unresolved.length > 0) {
      await Promise.all(
        unresolved.map(async (href) => {
          if (typeof href !== 'string') return;
          const bytes = await fetchImageHrefAsBytes(href);
          if (bytes && bytes.byteLength > 0) {
            resvg.resolveImage(href, bytes);
          }
        }),
      );
    }

    const rendered = resvg.render();
    try {
      const pngBytes = rendered.asPng();
      const width = rendered.width;
      const height = rendered.height;
      // Copy into a fresh ArrayBuffer so Blob receives a standard non-SAB buffer
      const copy = new Uint8Array(pngBytes.byteLength);
      copy.set(pngBytes);
      return {
        blob: new Blob([copy.buffer], { type: 'image/png' }),
        width,
        height,
      };
    } finally {
      rendered.free();
    }
  } finally {
    resvg.free();
  }
}

/**
 * Exports a `/design` `CanvasPageData` to a pixel-accurate PNG at 1×, 2×, or 3×
 * scale using `@resvg/resvg-wasm` with loaded local/R2 font `Uint8Array` buffers.
 *
 * Falls back cleanly to native Canvas 2D export ONLY if WASM fails to initialize
 * or render.
 */
export async function exportCanvasPageToPngResvg(
  page: CanvasPageData,
  options: {
    scale?: ResvgExportScale;
    transparentBg?: boolean;
  } = {},
): Promise<ResvgPngExportResult> {
  const scale: ResvgExportScale = options.scale ?? 2;
  const transparentBg = Boolean(options.transparentBg);

  const hydratedPage = await hydratePageLogoMarks(page);

  try {
    const [fontBuffers, svgMarkup] = await Promise.all([
      collectPageFontBuffers(hydratedPage),
      Promise.resolve(buildEnhancedResvgSvg(hydratedPage, transparentBg)),
    ]);

    const { blob, width, height } = await renderSvgStringToPngWithResvg(svgMarkup, {
      scale,
      fontBuffers,
    });

    if (blob.size > 0) {
      return {
        blob,
        width,
        height,
        scale,
        engine: 'resvg-wasm',
        fontBuffersLoaded: fontBuffers.length,
      };
    }
    throw new Error('Resvg rendered an empty PNG buffer.');
  } catch (err) {
    const reason =
      err instanceof Error && err.message ? err.message : 'WASM initialization failed';
    console.warn('[design/exportResvg] Falling back to native canvas PNG export:', reason);

    const canvas = await renderPageToCanvas(hydratedPage, scale, transparentBg);
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b ?? new Blob([], { type: 'image/png' })),
        'image/png',
      );
    });

    return {
      blob,
      width: canvas.width,
      height: canvas.height,
      scale,
      engine: 'canvas-fallback',
      fontBuffersLoaded: 0,
      fallbackReason: reason,
    };
  }
}
