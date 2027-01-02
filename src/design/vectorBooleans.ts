/**
 * Client-side headless Vector Boolean Operations & Path Simplification for `/design`.
 *
 * - Dynamically imports `paper` (MIT) ONLY on demand when the user invokes a boolean
 *   or simplify action — zero impact on the initial `/design` page load bundle.
 * - Initializes `new paper.PaperScope()` against a detached 1x1 offscreen canvas so
 *   it never conflicts with the editor DOM, Konva/Canvas stages, or React state.
 * - Preserves fill, gradient, stroke, opacity, shadow, and blur from the target layer
 *   and returns clean normalized SVG `<path d="...">` geometry ready for the existing
 *   undo/redo stack.
 */

import type PaperCore from 'paper/dist/paper-core';
import { buildShapeInnerSvg } from '../components/canvas/shapeSvg';
import { createId, type CanvasLayer } from '../components/canvas/types';
import { fetchLogoMarkSvg, getCachedLogoMarkSvg } from '../utils/logoMarksLibrary';

export type VectorBooleanOp = 'unite' | 'subtract' | 'intersect' | 'exclude' | 'simplify';

export interface VectorBooleanSuccess {
  ok: true;
  op: VectorBooleanOp;
  layer: CanvasLayer;
  /** Normalized SVG `<path d="...">` in 0..100 x 0..100 space (matches `shapeType: 'svg-path'`). */
  pathData: string;
  /** Raw SVG `<path d="...">` in local 0..w x 0..h pixel space. */
  rawPathData: string;
  bounds: { x: number; y: number; w: number; h: number };
  consumedLayerIds: string[];
}

export interface VectorBooleanFailure {
  ok: false;
  reason: string;
}

export type VectorBooleanResult = VectorBooleanSuccess | VectorBooleanFailure;

type PaperLib = typeof PaperCore;

let cachedPaperScope: paper.PaperScope | null = null;
let paperScopePromise: Promise<paper.PaperScope> | null = null;

async function getHeadlessPaperScope(): Promise<paper.PaperScope> {
  if (cachedPaperScope) return cachedPaperScope;
  if (paperScopePromise) return paperScopePromise;

  paperScopePromise = (async () => {
    // Use paper-core (no Acorn / PaperScript compiler) for minimal lazy chunk size.
    const mod = (await import('paper/dist/paper-core')) as unknown as {
      default?: PaperLib;
    } & PaperLib;
    const paperLib = (mod.default ?? mod) as PaperLib;
    const scope = new paperLib.PaperScope();

    if (typeof document !== 'undefined') {
      const offscreen = document.createElement('canvas');
      offscreen.width = 1;
      offscreen.height = 1;
      scope.setup(offscreen);
    } else {
      scope.setup(new scope.Size(1, 1));
    }

    cachedPaperScope = scope;
    return scope;
  })().catch((err) => {
    paperScopePromise = null;
    throw err;
  });

  return paperScopePromise;
}

/**
 * Returns true if a layer is a vector shape eligible for boolean/simplify operations.
 */
export function isVectorBooleanLayer(layer: CanvasLayer): boolean {
  if (layer.kind !== 'shape') return false;
  if (layer.locked) return false;
  // Un-outlined text-based logo badges must be converted to outlines first
  if (layer.circularBadge || layer.interlockingMonogram || layer.editableLetterMark) {
    return false;
  }
  return true;
}

function parseViewBox(svgMarkup: string, fallbackW: number, fallbackH: number): {
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  preserveAspectRatio: string;
} {
  const openTag = /<svg([^>]*)>/i.exec(svgMarkup)?.[1] ?? '';
  const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(openTag);
  const preserveMatch = /preserveAspectRatio\s*=\s*["']([^"']+)["']/i.exec(openTag);
  const preserveAspectRatio = preserveMatch?.[1]?.trim() || 'xMidYMid meet';

  if (vbMatch) {
    const nums = vbMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
      return {
        vx: nums[0],
        vy: nums[1],
        vw: nums[2],
        vh: nums[3],
        preserveAspectRatio,
      };
    }
  }

  const wMatch = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i.exec(openTag);
  const hMatch = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i.exec(openTag);
  const vw = wMatch && Number(wMatch[1]) > 0 ? Number(wMatch[1]) : fallbackW;
  const vh = hMatch && Number(hMatch[1]) > 0 ? Number(hMatch[1]) : fallbackH;
  return { vx: 0, vy: 0, vw, vh, preserveAspectRatio };
}

function collectLeafPathItems(
  item: paper.Item,
  out: paper.PathItem[],
): void {
  if (!item) return;

  // Skip clip-mask items so clipping boxes don't turn into solid rectangles
  if (item.clipMask) return;

  if (item.className === 'CompoundPath') {
    const cp = item as paper.CompoundPath;
    if (cp.children && cp.children.length > 0) {
      out.push(cp);
    }
    return;
  }

  if (item.className === 'Path') {
    const p = item as paper.Path;
    if (p.segments && p.segments.length >= 2) {
      out.push(p);
    }
    return;
  }

  if (item.children && item.children.length > 0) {
    for (const child of item.children) {
      collectLeafPathItems(child, out);
    }
  }
}

function combinePathItems(
  scope: paper.PaperScope,
  items: paper.PathItem[],
  forceCloseForBoolean: boolean,
): paper.PathItem | null {
  const prepared: paper.PathItem[] = [];

  for (const raw of items) {
    const cloned = raw.clone({ insert: false }) as paper.PathItem;
    if (forceCloseForBoolean) {
      if (cloned.className === 'Path') {
        const p = cloned as paper.Path;
        if (!p.closed && p.segments.length >= 3) {
          p.closed = true;
        }
      } else if (cloned.className === 'CompoundPath') {
        for (const child of (cloned as paper.CompoundPath).children) {
          if (child.className === 'Path') {
            const cp = child as paper.Path;
            if (!cp.closed && cp.segments.length >= 3) {
              cp.closed = true;
            }
          }
        }
      }
    }
    prepared.push(cloned);
  }

  if (prepared.length === 0) return null;
  if (prepared.length === 1) return prepared[0];

  if (!forceCloseForBoolean) {
    const compound = new scope.CompoundPath({ insert: false });
    for (const it of prepared) {
      if (it.className === 'CompoundPath') {
        for (const child of [...it.children]) {
          compound.addChild(child);
        }
      } else {
        compound.addChild(it);
      }
    }
    return compound;
  }

  let acc: paper.PathItem = prepared[0];
  for (let i = 1; i < prepared.length; i += 1) {
    try {
      const merged = acc.unite(prepared[i], { insert: false });
      acc.remove();
      prepared[i].remove();
      acc = merged;
    } catch {
      // Fallback: collect into CompoundPath if unite fails on a degenerate subpath
      const compound = new scope.CompoundPath({ insert: false });
      if (acc.className === 'CompoundPath') {
        for (const c of [...acc.children]) compound.addChild(c);
      } else {
        compound.addChild(acc);
      }
      const cur = prepared[i];
      if (cur.className === 'CompoundPath') {
        for (const c of [...cur.children]) compound.addChild(c);
      } else {
        compound.addChild(cur);
      }
      acc = compound;
    }
  }
  return acc;
}

async function layerToPaperPathItem(
  scope: paper.PaperScope,
  layer: CanvasLayer,
  forceCloseForBoolean: boolean,
): Promise<paper.PathItem | null> {
  const w = Math.max(1, layer.w);
  const h = Math.max(1, layer.h);

  let localItem: paper.PathItem | null = null;

  if (layer.shapeType === 'svg-path' && layer.pathData) {
    const cp = new scope.CompoundPath(layer.pathData);
    cp.remove();
    // Scale from normalized 0..100 coordinates into 0..w x 0..h
    cp.scale(w / 100, h / 100, new scope.Point(0, 0));
    localItem = cp;
  } else if (layer.shapeType === 'custom-svg') {
    const rawSvg =
      layer.customSvg ??
      (layer.logoMarkUrl
        ? getCachedLogoMarkSvg(layer.logoMarkUrl) ?? (await fetchLogoMarkSvg(layer.logoMarkUrl))
        : null);
    if (!rawSvg) return null;

    const cleaned = rawSvg
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');

    const { vx, vy, vw, vh, preserveAspectRatio } = parseViewBox(cleaned, w, h);
    const imported = scope.project.importSVG(cleaned, {
      expandShapes: true,
      insert: true,
    });
    if (!imported) return null;

    // Flatten matrix transforms onto leaf geometry before extracting
    imported.applyMatrix = true;
    const leaves: paper.PathItem[] = [];
    collectLeafPathItems(imported, leaves);
    const combined = combinePathItems(scope, leaves, forceCloseForBoolean);
    imported.remove();
    if (!combined) return null;

    // Map SVG viewBox into layer's 0..w x 0..h local space
    combined.translate(new scope.Point(-vx, -vy));
    if (preserveAspectRatio.toLowerCase() === 'none') {
      combined.scale(w / vw, h / vh, new scope.Point(0, 0));
    } else {
      const s = Math.min(w / vw, h / vh);
      combined.scale(s, s, new scope.Point(0, 0));
      const offsetX = (w - vw * s) / 2;
      const offsetY = (h - vh * s) / 2;
      combined.translate(new scope.Point(offsetX, offsetY));
    }
    localItem = combined;
  } else {
    // Built-in geometric shapes (rect, circle, triangle, star, hexagon, pill, badge-burst, icons, etc.)
    const inner = buildShapeInnerSvg(
      layer.shapeType ?? 'rect',
      w,
      h,
      layer.fill && layer.fill !== 'transparent' ? layer.fill : '#2563eb',
      layer.stroke ?? 'transparent',
      layer.strokeWidth ?? 0,
      layer.radius ?? 0,
      layer.pathData,
      undefined,
    );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
    const imported = scope.project.importSVG(svg, {
      expandShapes: true,
      insert: true,
    });
    if (!imported) return null;

    imported.applyMatrix = true;
    const leaves: paper.PathItem[] = [];
    collectLeafPathItems(imported, leaves);
    const combined = combinePathItems(scope, leaves, forceCloseForBoolean);
    imported.remove();
    localItem = combined;
  }

  if (!localItem) return null;

  // Apply flipH / flipV around local center
  if (layer.flipH || layer.flipV) {
    localItem.scale(
      layer.flipH ? -1 : 1,
      layer.flipV ? -1 : 1,
      new scope.Point(w / 2, h / 2),
    );
  }

  // Translate to page space
  localItem.translate(new scope.Point(layer.x, layer.y));

  // Rotate around layer center in page space
  if (layer.rotation) {
    localItem.rotate(layer.rotation, new scope.Point(layer.x + w / 2, layer.y + h / 2));
  }

  return localItem;
}

function simplifyPathItem(item: paper.PathItem, tolerance: number): void {
  if (item.className === 'Path') {
    (item as paper.Path).simplify(tolerance);
  } else if (item.className === 'CompoundPath') {
    for (const child of (item as paper.CompoundPath).children) {
      if (child.className === 'Path') {
        (child as paper.Path).simplify(tolerance);
      }
    }
  }
}

function extractCleanPathData(item: paper.PathItem): string {
  const direct = (item as paper.PathItem & { pathData?: string }).pathData;
  if (typeof direct === 'string' && direct.trim().length > 0) {
    return direct.trim();
  }
  const exported = item.exportSVG({ asString: false, precision: 3 }) as Element | null;
  const d = exported?.getAttribute('d');
  return d ? d.trim() : '';
}

const OP_LABELS: Record<VectorBooleanOp, string> = {
  unite: 'United Path',
  subtract: 'Subtracted Path',
  intersect: 'Intersected Path',
  exclude: 'Excluded Path',
  simplify: 'Simplified Path',
};

/**
 * Executes a headless Paper.js vector boolean operation (`unite`, `subtract`,
 * `intersect`, `exclude`) or path simplification (`simplify`) on selected vector layers.
 *
 * The first layer in `layers` acts as the target layer whose fill, gradient, stroke,
 * opacity, shadow, and blur are preserved on the resulting `svg-path` CanvasLayer.
 */
export async function runVectorBooleanOp(
  layers: CanvasLayer[],
  op: VectorBooleanOp,
  options?: { simplifyTolerance?: number },
): Promise<VectorBooleanResult> {
  if (op !== 'simplify' && layers.length < 2) {
    return {
      ok: false,
      reason: 'Select at least 2 vector shapes to run boolean operations.',
    };
  }
  if (layers.length === 0) {
    return {
      ok: false,
      reason: 'Select at least 1 vector shape to simplify.',
    };
  }

  const hasTextBadge = layers.some(
    (l) => Boolean(l.circularBadge || l.interlockingMonogram || l.editableLetterMark),
  );
  if (hasTextBadge) {
    return {
      ok: false,
      reason: 'Convert circular seals or letter marks to outlines first before applying boolean tools.',
    };
  }

  const eligible = layers.filter(isVectorBooleanLayer);
  if (op !== 'simplify' && eligible.length < 2) {
    return {
      ok: false,
      reason: 'Select at least 2 unlocked vector shape layers.',
    };
  }
  if (eligible.length === 0) {
    return {
      ok: false,
      reason: 'Selected layers contain no editable vector paths.',
    };
  }

  const scope = await getHeadlessPaperScope();
  scope.activate();
  scope.project.clear();

  const forceClose = op !== 'simplify';

  try {
    const operands: paper.PathItem[] = [];
    for (const layer of eligible) {
      const item = await layerToPaperPathItem(scope, layer, forceClose);
      if (item) {
        operands.push(item);
      }
    }

    if (op !== 'simplify' && operands.length < 2) {
      return {
        ok: false,
        reason: 'Could not extract vector paths from at least 2 selected shapes.',
      };
    }
    if (operands.length === 0) {
      return {
        ok: false,
        reason: 'Could not extract vector paths from the selected layer.',
      };
    }

    let resultItem: paper.PathItem;

    if (op === 'simplify') {
      const tolerance = options?.simplifyTolerance ?? 2.5;
      const combined = combinePathItems(scope, operands, false);
      if (!combined) {
        return { ok: false, reason: 'Could not prepare vector path for simplification.' };
      }
      simplifyPathItem(combined, tolerance);
      resultItem = combined;
    } else {
      let acc = operands[0];
      for (let i = 1; i < operands.length; i += 1) {
        const next = operands[i];
        let combined: paper.PathItem;
        if (op === 'unite') {
          combined = acc.unite(next, { insert: false });
        } else if (op === 'subtract') {
          combined = acc.subtract(next, { insert: false });
        } else if (op === 'intersect') {
          combined = acc.intersect(next, { insert: false });
        } else {
          combined = acc.exclude(next, { insert: false });
        }
        acc.remove();
        next.remove();
        acc = combined;
      }
      resultItem = acc;
    }

    const bounds = resultItem.bounds;
    if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) || bounds.width < 0.5 || bounds.height < 0.5) {
      resultItem.remove();
      return {
        ok: false,
        reason:
          op === 'intersect' || op === 'subtract'
            ? 'Boolean result is empty — ensure the selected shapes overlap.'
            : 'Boolean operation produced an empty path.',
      };
    }

    // Normalize geometry to local origin (0, 0) for raw pixel-space path data
    resultItem.translate(new scope.Point(-bounds.x, -bounds.y));
    const rawPathData = extractCleanPathData(resultItem);

    // Scale into 0..100 x 0..100 normalized space for CanvasLayer `svg-path`
    const normalizedItem = resultItem.clone({ insert: false }) as paper.PathItem;
    normalizedItem.scale(100 / bounds.width, 100 / bounds.height, new scope.Point(0, 0));
    const pathData = extractCleanPathData(normalizedItem);

    normalizedItem.remove();
    resultItem.remove();

    if (!pathData) {
      return {
        ok: false,
        reason: 'Boolean operation produced no valid SVG path commands.',
      };
    }

    const target = eligible[0];
    const nextX = Math.round(bounds.x * 10) / 10;
    const nextY = Math.round(bounds.y * 10) / 10;
    const nextW = Math.max(2, Math.round(bounds.width * 10) / 10);
    const nextH = Math.max(2, Math.round(bounds.height * 10) / 10);

    const nextLayer: CanvasLayer = {
      id: createId('shape'),
      kind: 'shape',
      shapeType: 'svg-path',
      name: `${OP_LABELS[op]}${target.name ? ` · ${target.name}` : ''}`,
      x: nextX,
      y: nextY,
      w: nextW,
      h: nextH,
      rotation: 0,
      opacity: target.opacity,
      visible: target.visible,
      locked: false,
      groupId: target.groupId ?? null,
      fill: target.fill && target.fill !== 'transparent' ? target.fill : '#2563eb',
      fillEnd: target.fillEnd,
      fillGradientAngle: target.fillGradientAngle,
      stroke: target.stroke ?? 'transparent',
      strokeWidth: target.strokeWidth ?? 0,
      radius: 0,
      pathData,
      layerBlur: target.layerBlur,
      shadow: target.shadow ? { ...target.shadow } : undefined,
      smartRole: target.smartRole,
    };

    return {
      ok: true,
      op,
      layer: nextLayer,
      pathData,
      rawPathData,
      bounds: { x: nextX, y: nextY, w: nextW, h: nextH },
      consumedLayerIds: eligible.map((l) => l.id),
    };
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error && err.message
          ? `Vector boolean failed: ${err.message}`
          : 'Vector boolean operation failed on the selected shapes.',
    };
  } finally {
    scope.project.clear();
  }
}
