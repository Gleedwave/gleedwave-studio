/**
 * 30 Interactive Split-Screen & Multi-Clip Layout Templates for Gleedwave Cut.
 * Every slot uses normalized 0..100 polygon vertices so CSS clip-path, SVG
 * wireframe thumbnails, live preview, and Canvas 2D video export match 1:1.
 */
import type { SplitScreenLayoutState, SplitScreenSlotMedia } from './types';

export type SplitScreenCategoryId =
  | 'all'
  | 'favorites'
  | '2-screen'
  | '3-screen'
  | '4-screen'
  | '5-6-screen'
  | 'dynamic';

export interface SplitScreenSlotDef {
  /** 1-based slot number (1, 2, 3...) */
  index: number;
  /** Polygon vertices in 0..100 percentage coordinates */
  polygon: [number, number][];
  /** Center point [x, y] in 0..100 for rendering the slot number badge */
  labelPos: [number, number];
  /** Bounding box in 0..100 for fitting media inside the slot */
  bounds: { x: number; y: number; w: number; h: number };
}

export interface SplitScreenTemplate {
  id: string;
  number: number;
  name: string;
  subtitle: string;
  panelGroup: '2-screen' | '3-screen' | '4-screen' | '5-6-screen';
  isDynamic: boolean;
  slots: SplitScreenSlotDef[];
}

function rectSlot(
  index: number,
  x: number,
  y: number,
  w: number,
  h: number,
): SplitScreenSlotDef {
  return {
    index,
    polygon: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    labelPos: [x + w / 2, y + h / 2],
    bounds: { x, y, w, h },
  };
}

function polySlot(
  index: number,
  polygon: [number, number][],
  labelPos?: [number, number],
): SplitScreenSlotDef {
  let minX = 100;
  let minY = 100;
  let maxX = 0;
  let maxY = 0;
  let sumX = 0;
  let sumY = 0;
  for (const [px, py] of polygon) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
    sumX += px;
    sumY += py;
  }
  const cx = labelPos ? labelPos[0] : sumX / polygon.length;
  const cy = labelPos ? labelPos[1] : sumY / polygon.length;
  return {
    index,
    polygon,
    labelPos: [Number(cx.toFixed(1)), Number(cy.toFixed(1))],
    bounds: {
      x: minX,
      y: minY,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
    },
  };
}

/** Generates points along a quadratic Bezier curve from p0 through ctrl to p1. */
function quadArc(
  p0: [number, number],
  ctrl: [number, number],
  p1: [number, number],
  steps = 14,
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * p0[0] + 2 * inv * t * ctrl[0] + t * t * p1[0];
    const y = inv * inv * p0[1] + 2 * inv * t * ctrl[1] + t * t * p1[1];
    pts.push([Number(x.toFixed(2)), Number(y.toFixed(2))]);
  }
  return pts;
}

// Curved arc helpers for Split Screen 25 (right curve) and Split Screen 29 (left curve)
const rightCurveTopToBottom = quadArc([60, 0], [36, 50], [60, 100], 14);
const rightCurveTopHalf = quadArc([60, 0], [48, 25], [48, 50], 8);
const rightCurveBottomHalf = quadArc([48, 50], [48, 75], [60, 100], 8);

const leftCurveTopToBottom = quadArc([40, 0], [64, 50], [40, 100], 14);
const leftCurveTopHalf = quadArc([40, 0], [52, 25], [52, 50], 8);
const leftCurveBottomHalf = quadArc([52, 50], [52, 75], [40, 100], 8);

export const SPLIT_SCREEN_TEMPLATES: SplitScreenTemplate[] = [
  // ================= 2-SCREEN (5) =================
  {
    id: 'split-01',
    number: 1,
    name: 'Split Screen 1',
    subtitle: '2-Panel Side by Side',
    panelGroup: '2-screen',
    isDynamic: false,
    slots: [rectSlot(1, 0, 0, 50, 100), rectSlot(2, 50, 0, 50, 100)],
  },
  {
    id: 'split-02',
    number: 2,
    name: 'Split Screen 2',
    subtitle: '2-Panel Wide Dual',
    panelGroup: '2-screen',
    isDynamic: false,
    slots: [rectSlot(1, 0, 12, 50, 76), rectSlot(2, 50, 12, 50, 76)],
  },
  {
    id: 'split-03',
    number: 3,
    name: 'Split Screen 3',
    subtitle: '2-Panel Top & Bottom',
    panelGroup: '2-screen',
    isDynamic: false,
    slots: [rectSlot(1, 0, 0, 100, 50), rectSlot(2, 0, 50, 100, 50)],
  },
  {
    id: 'split-04',
    number: 4,
    name: 'Split Screen 4',
    subtitle: '2-Panel Diagonal Slash',
    panelGroup: '2-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [58, 0], [42, 100], [0, 100]], [25, 50]),
      polySlot(2, [[58, 0], [100, 0], [100, 100], [42, 100]], [75, 50]),
    ],
  },
  {
    id: 'split-22',
    number: 22,
    name: 'Split Screen 22',
    subtitle: '2-Panel Slanted Horizon',
    panelGroup: '2-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [100, 0], [100, 34], [0, 66]], [50, 26]),
      polySlot(2, [[0, 66], [100, 34], [100, 100], [0, 100]], [50, 74]),
    ],
  },

  // ================= 3-SCREEN (11) =================
  {
    id: 'split-05',
    number: 5,
    name: 'Split Screen 5',
    subtitle: '3-Panel Vertical Columns',
    panelGroup: '3-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 33.33, 100),
      rectSlot(2, 33.33, 0, 33.34, 100),
      rectSlot(3, 66.67, 0, 33.33, 100),
    ],
  },
  {
    id: 'split-06',
    number: 6,
    name: 'Split Screen 6',
    subtitle: '3-Panel Horizontal Rows',
    panelGroup: '3-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 100, 33.33),
      rectSlot(2, 0, 33.33, 100, 33.34),
      rectSlot(3, 0, 66.67, 100, 33.33),
    ],
  },
  {
    id: 'split-07',
    number: 7,
    name: 'Split Screen 7',
    subtitle: '2 Stacked Left + 1 Hero Right',
    panelGroup: '3-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 50, 50),
      rectSlot(2, 0, 50, 50, 50),
      rectSlot(3, 50, 0, 50, 100),
    ],
  },
  {
    id: 'split-08',
    number: 8,
    name: 'Split Screen 8',
    subtitle: '1 Large Top + 2 Bottom',
    panelGroup: '3-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 100, 66),
      rectSlot(2, 0, 66, 50, 34),
      rectSlot(3, 50, 66, 50, 34),
    ],
  },
  {
    id: 'split-09',
    number: 9,
    name: 'Split Screen 9',
    subtitle: '1 Top + 2 Equal Bottom',
    panelGroup: '3-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 100, 50),
      rectSlot(2, 0, 50, 50, 50),
      rectSlot(3, 50, 50, 50, 50),
    ],
  },
  {
    id: 'split-10',
    number: 10,
    name: 'Split Screen 10',
    subtitle: '3-Panel Slanted Right',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [40, 0], [26, 100], [0, 100]], [17, 50]),
      polySlot(2, [[40, 0], [74, 0], [60, 100], [26, 100]], [50, 50]),
      polySlot(3, [[74, 0], [100, 0], [100, 100], [60, 100]], [83, 50]),
    ],
  },
  {
    id: 'split-11',
    number: 11,
    name: 'Split Screen 11',
    subtitle: '3-Panel Slanted Left',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [26, 0], [40, 100], [0, 100]], [17, 50]),
      polySlot(2, [[26, 0], [60, 0], [74, 100], [40, 100]], [50, 50]),
      polySlot(3, [[60, 0], [100, 0], [100, 100], [74, 100]], [83, 50]),
    ],
  },
  {
    id: 'split-12',
    number: 12,
    name: 'Split Screen 12',
    subtitle: '3-Panel Pyramid Fan',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [42, 0], [28, 100], [0, 100]], [18, 50]),
      polySlot(2, [[42, 0], [58, 0], [72, 100], [28, 100]], [50, 55]),
      polySlot(3, [[58, 0], [100, 0], [100, 100], [72, 100]], [82, 50]),
    ],
  },
  {
    id: 'split-13',
    number: 13,
    name: 'Split Screen 13',
    subtitle: '3-Panel Inverted Funnel',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [28, 0], [42, 100], [0, 100]], [18, 50]),
      polySlot(2, [[28, 0], [72, 0], [58, 100], [42, 100]], [50, 45]),
      polySlot(3, [[72, 0], [100, 0], [100, 100], [58, 100]], [82, 50]),
    ],
  },
  {
    id: 'split-23',
    number: 23,
    name: 'Split Screen 23',
    subtitle: '3-Panel V-Chevron Cut',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [100, 0], [100, 32], [50, 82], [0, 32]], [50, 32]),
      polySlot(2, [[0, 32], [50, 82], [50, 100], [0, 100]], [20, 78]),
      polySlot(3, [[100, 32], [100, 100], [50, 100], [50, 82]], [80, 78]),
    ],
  },
  {
    id: 'split-25',
    number: 25,
    name: 'Split Screen 25',
    subtitle: '3-Panel Curved Right Arc',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], ...rightCurveTopHalf, [0, 50]], [25, 25]),
      polySlot(2, [...rightCurveTopToBottom, [100, 100], [100, 0]], [76, 50]),
      polySlot(3, [[0, 50], ...rightCurveBottomHalf, [0, 100]], [25, 75]),
    ],
  },
  {
    id: 'split-29',
    number: 29,
    name: 'Split Screen 29',
    subtitle: '3-Panel Curved Left Arc',
    panelGroup: '3-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], ...leftCurveTopToBottom, [0, 100]], [24, 50]),
      polySlot(2, [...leftCurveTopHalf, [100, 50], [100, 0]], [74, 25]),
      polySlot(3, [...leftCurveBottomHalf, [100, 100], [100, 50]], [74, 75]),
    ],
  },

  // ================= 4-SCREEN (8) =================
  {
    id: 'split-14',
    number: 14,
    name: 'Split Screen 14',
    subtitle: '1 Hero Left + 3 Stacked Right',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 58, 100),
      rectSlot(2, 58, 0, 42, 33.33),
      rectSlot(3, 58, 33.33, 42, 33.34),
      rectSlot(4, 58, 66.67, 42, 33.33),
    ],
  },
  {
    id: 'split-15',
    number: 15,
    name: 'Split Screen 15',
    subtitle: '1 Hero Top + 3 Bottom Strip',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 100, 66),
      rectSlot(2, 0, 66, 33.33, 34),
      rectSlot(3, 33.33, 66, 33.34, 34),
      rectSlot(4, 66.67, 66, 33.33, 34),
    ],
  },
  {
    id: 'split-16',
    number: 16,
    name: 'Split Screen 16',
    subtitle: '3 Top Strip + 1 Hero Bottom',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 33.33, 34),
      rectSlot(2, 33.33, 0, 33.34, 34),
      rectSlot(3, 66.67, 0, 33.33, 34),
      rectSlot(4, 0, 34, 100, 66),
    ],
  },
  {
    id: 'split-17',
    number: 17,
    name: 'Split Screen 17',
    subtitle: '4-Panel Vertical Columns',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 25, 100),
      rectSlot(2, 25, 0, 25, 100),
      rectSlot(3, 50, 0, 25, 100),
      rectSlot(4, 75, 0, 25, 100),
    ],
  },
  {
    id: 'split-18',
    number: 18,
    name: 'Split Screen 18',
    subtitle: '2×2 Classic Quad Grid',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 50, 50),
      rectSlot(2, 50, 0, 50, 50),
      rectSlot(3, 0, 50, 50, 50),
      rectSlot(4, 50, 50, 50, 50),
    ],
  },
  {
    id: 'split-19',
    number: 19,
    name: 'Split Screen 19',
    subtitle: '3 Stacked Left + 1 Hero Right',
    panelGroup: '4-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 42, 33.33),
      rectSlot(2, 0, 33.33, 42, 33.34),
      rectSlot(3, 0, 66.67, 42, 33.33),
      rectSlot(4, 42, 0, 58, 100),
    ],
  },
  {
    id: 'split-21',
    number: 21,
    name: 'Split Screen 21',
    subtitle: '4-Panel Hexagon Chevron',
    panelGroup: '4-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [42, 0], [56, 50], [42, 100], [0, 100]], [24, 50]),
      polySlot(2, [[42, 0], [100, 0], [100, 33.33], [51.3, 33.33]], [74, 17]),
      polySlot(3, [[51.3, 33.33], [100, 33.33], [100, 66.67], [51.3, 66.67], [56, 50]], [76, 50]),
      polySlot(4, [[51.3, 66.67], [100, 66.67], [100, 100], [42, 100]], [74, 83]),
    ],
  },
  {
    id: 'split-30',
    number: 30,
    name: 'Split Screen 30',
    subtitle: '4-Panel X-Diagonal Cross',
    panelGroup: '4-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [100, 0], [50, 50]], [50, 20]),
      polySlot(2, [[0, 100], [50, 50], [100, 100]], [50, 80]),
      polySlot(3, [[0, 0], [50, 50], [0, 100]], [18, 50]),
      polySlot(4, [[100, 0], [100, 100], [50, 50]], [82, 50]),
    ],
  },

  // ================= 5–6 SCREEN (6) =================
  {
    id: 'split-26',
    number: 26,
    name: 'Split Screen 26',
    subtitle: '5-Panel Angled Center Ribbon',
    panelGroup: '5-6-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [38, 0], [32, 50], [0, 50]], [17, 25]),
      polySlot(2, [[0, 50], [32, 50], [26, 100], [0, 100]], [14, 75]),
      polySlot(3, [[38, 0], [74, 0], [62, 100], [26, 100]], [50, 50]),
      polySlot(4, [[74, 0], [100, 0], [100, 50], [68, 50]], [85, 25]),
      polySlot(5, [[68, 50], [100, 50], [100, 100], [62, 100]], [83, 75]),
    ],
  },
  {
    id: 'split-27',
    number: 27,
    name: 'Split Screen 27',
    subtitle: '5-Panel 2-1-2 Cinema Banner',
    panelGroup: '5-6-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 50, 33.33),
      rectSlot(2, 50, 0, 50, 33.33),
      rectSlot(3, 0, 33.33, 100, 33.34),
      rectSlot(4, 0, 66.67, 50, 33.33),
      rectSlot(5, 50, 66.67, 50, 33.33),
    ],
  },
  {
    id: 'split-28',
    number: 28,
    name: 'Split Screen 28',
    subtitle: '5-Panel Asymmetric Bento',
    panelGroup: '5-6-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 34, 66),
      rectSlot(2, 34, 0, 66, 33),
      rectSlot(3, 34, 33, 33, 33),
      rectSlot(4, 67, 33, 33, 67),
      rectSlot(5, 0, 66, 67, 34),
    ],
  },
  {
    id: 'split-20',
    number: 20,
    name: 'Split Screen 20',
    subtitle: '3×2 Classic 6-Panel Grid',
    panelGroup: '5-6-screen',
    isDynamic: false,
    slots: [
      rectSlot(1, 0, 0, 33.33, 50),
      rectSlot(2, 33.33, 0, 33.34, 50),
      rectSlot(3, 66.67, 0, 33.33, 50),
      rectSlot(4, 0, 50, 33.33, 50),
      rectSlot(5, 33.33, 50, 33.34, 50),
      rectSlot(6, 66.67, 50, 33.33, 50),
    ],
  },
  {
    id: 'split-24',
    number: 24,
    name: 'Split Screen 24',
    subtitle: '6-Panel Diagonal Corner Cut',
    panelGroup: '5-6-screen',
    isDynamic: true,
    slots: [
      polySlot(1, [[0, 0], [33.33, 0], [33.33, 38], [0, 66]], [15, 28]),
      polySlot(2, [[0, 66], [33.33, 38], [33.33, 100], [0, 100]], [18, 76]),
      rectSlot(3, 33.33, 0, 33.34, 50),
      rectSlot(4, 33.33, 50, 33.34, 50),
      polySlot(5, [[66.67, 0], [100, 0], [100, 34], [66.67, 62]], [82, 24]),
      polySlot(6, [[66.67, 62], [100, 34], [100, 100], [66.67, 100]], [85, 74]),
    ],
  },
];

export const SPLIT_SCREEN_TEMPLATE_BY_ID: Record<string, SplitScreenTemplate> = Object.fromEntries(
  SPLIT_SCREEN_TEMPLATES.map((t) => [t.id, t]),
);

export function polygonToCssClipPath(polygon: [number, number][]): string {
  return `polygon(${polygon.map(([x, y]) => `${x}% ${y}%`).join(', ')})`;
}

export function polygonToSvgPoints(polygon: [number, number][], w = 160, h = 90): string {
  return polygon.map(([x, y]) => `${((x / 100) * w).toFixed(1)},${((y / 100) * h).toFixed(1)}`).join(' ');
}

export function createInitialSplitScreenState(
  template: SplitScreenTemplate,
  initialMedia?: { mediaId: string; name: string; kind: 'video' | 'image'; posterUrl?: string } | null,
  start = 0,
  duration = 8,
): SplitScreenLayoutState {
  const slots: SplitScreenSlotMedia[] = template.slots.map((slot, i) => ({
    slotIndex: slot.index,
    mediaId: i === 0 && initialMedia ? initialMedia.mediaId : null,
    name: i === 0 && initialMedia ? initialMedia.name : undefined,
    kind: i === 0 && initialMedia ? initialMedia.kind : undefined,
    posterUrl: i === 0 && initialMedia ? initialMedia.posterUrl : undefined,
    zoom: 1,
    offsetX: 50,
    offsetY: 50,
  }));
  return {
    templateId: template.id,
    borderWidth: 3,
    borderColor: '#0f172a',
    slots,
    start,
    duration,
  };
}

/**
 * Draws a Split-Screen layout onto a Canvas 2D context using the exact polygon
 * vertices of each slot so WYSIWYG export matches the live DOM preview 1:1.
 */
export function drawSplitScreenFrame(
  ctx: CanvasRenderingContext2D,
  layout: SplitScreenLayoutState,
  slotSources: Map<number, HTMLVideoElement | HTMLImageElement | HTMLCanvasElement>,
  width: number,
  height: number,
): void {
  const template = SPLIT_SCREEN_TEMPLATE_BY_ID[layout.templateId];
  if (!template) return;

  ctx.save();
  ctx.fillStyle = layout.borderColor || '#0f172a';
  ctx.fillRect(0, 0, width, height);

  for (const slotDef of template.slots) {
    const media = layout.slots.find((s) => s.slotIndex === slotDef.index);
    const source = slotSources.get(slotDef.index);

    ctx.save();
    ctx.beginPath();
    slotDef.polygon.forEach(([px, py], i) => {
      const x = (px / 100) * width;
      const y = (py / 100) * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.clip();

    const bx = (slotDef.bounds.x / 100) * width;
    const by = (slotDef.bounds.y / 100) * height;
    const bw = (slotDef.bounds.w / 100) * width;
    const bh = (slotDef.bounds.h / 100) * height;

    if (source) {
      const sw =
        source instanceof HTMLVideoElement
          ? source.videoWidth
          : source instanceof HTMLImageElement
            ? source.naturalWidth
            : source.width;
      const sh =
        source instanceof HTMLVideoElement
          ? source.videoHeight
          : source instanceof HTMLImageElement
            ? source.naturalHeight
            : source.height;
      if (sw > 0 && sh > 0) {
        const zoom = Math.max(1, media?.zoom ?? 1);
        const scale = Math.max(bw / sw, bh / sh) * zoom;
        const dw = sw * scale;
        const dh = sh * scale;
        const ox = ((media?.offsetX ?? 50) / 100) * (bw - dw);
        const oy = ((media?.offsetY ?? 50) / 100) * (bh - dh);
        ctx.drawImage(source, bx + ox, by + oy, dw, dh);
      }
    } else {
      ctx.fillStyle = '#141720';
      ctx.fillRect(bx, by, bw, bh);
    }
    ctx.restore();

    if (layout.borderWidth > 0) {
      ctx.save();
      ctx.beginPath();
      slotDef.polygon.forEach(([px, py], i) => {
        const x = (px / 100) * width;
        const y = (py / 100) * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = layout.borderColor || '#0f172a';
      ctx.lineWidth = layout.borderWidth * (width / 720);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}
