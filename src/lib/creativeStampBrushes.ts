/**
 * Photoshop (.abr)-inspired Creative Stamp & Scatter Brush Library.
 *
 * Shared reusable module designed for both `/board` (BoardPage) and `/photo` (PhotoPage).
 * Every stamp is rendered procedurally with high-detail vector Bezier paths, soft alpha
 * gradients, and organic luminance/feathering at 256×256 resolution and cached offscreen
 * for 60fps Single Stamp placement (with live ghost preview) and Scatter Stroke painting.
 */

export type CreativeStampCategoryId =
  | 'birds-flocks'
  | 'animals-butterflies'
  | 'leaves-petals'
  | 'wedding-overlays'
  | 'nature-sky';

export type StampPlacementMode = 'single' | 'scatter';

export interface CreativeStampCategoryMeta {
  id: CreativeStampCategoryId;
  label: string;
  shortLabel: string;
}

export const CREATIVE_STAMP_CATEGORIES: CreativeStampCategoryMeta[] = [
  { id: 'birds-flocks', label: 'Birds & Flocks', shortLabel: 'Birds' },
  { id: 'animals-butterflies', label: 'Animals & Butterflies', shortLabel: 'Animals' },
  { id: 'leaves-petals', label: 'Leaves, Foliage & Petals', shortLabel: 'Foliage' },
  { id: 'wedding-overlays', label: 'Wedding & Photo Overlays', shortLabel: 'Wedding' },
  { id: 'nature-sky', label: 'Nature & Sky', shortLabel: 'Sky' },
];

export interface CreativeStampBrush {
  id: string;
  name: string;
  category: CreativeStampCategoryId;
  description: string;
  defaultMode: StampPlacementMode;
  defaultSize: number; // px (24 - 360)
  defaultOpacity: number; // 0.05 - 1
  defaultSpacing: number; // fraction of size (0.15 - 1.4)
  defaultScatter: number; // 0 - 1
  defaultAngle: number; // degrees (-180 - 180)
  defaultRotationJitter: number; // 0 - 1 (fraction of ±180°)
  defaultSizeJitter: number; // 0 - 0.85
  defaultOpacityJitter: number; // 0 - 0.6
  suggestedColor?: string;
  /** Renders the stamp centered at (0, 0) within [-size/2, size/2] bounds */
  draw: (ctx: CanvasRenderingContext2D, size: number, color: string) => void;
}

export interface StampDynamicsSettings {
  mode: StampPlacementMode;
  size: number; // px
  opacity: number; // 1 - 100
  color: string;
  angle: number; // degrees -180..180
  scatter: number; // 0 - 100
  rotationJitter: number; // 0 - 100
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return {
      r: Number.isNaN(r) ? 30 : r,
      g: Number.isNaN(g) ? 30 : g,
      b: Number.isNaN(b) ? 30 : b,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 30, g: 30, b: 30 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}

/** Deterministic PRNG for repeatable stamp detail (clouds, bokeh, flocks, mist) */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Helper to draw a sleek bird silhouette at (cx, cy) scaled by s */
function drawSwallowSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  rot: number,
  color: string,
  alpha = 1,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, alpha);

  // Sleek curved wings & forked swallow tail
  ctx.beginPath();
  // Head & beak
  ctx.moveTo(0.46, -0.06);
  ctx.quadraticCurveTo(0.35, -0.14, 0.22, -0.08);
  // Upper sweeping wing
  ctx.bezierCurveTo(0.14, -0.26, -0.08, -0.52, -0.34, -0.62);
  ctx.bezierCurveTo(-0.18, -0.4, -0.05, -0.18, -0.02, -0.04);
  // Back to forked tail
  ctx.quadraticCurveTo(-0.22, 0.02, -0.48, 0.14);
  ctx.lineTo(-0.24, 0.07);
  ctx.lineTo(-0.44, 0.24);
  ctx.quadraticCurveTo(-0.18, 0.12, -0.02, 0.08);
  // Lower sweeping wing
  ctx.bezierCurveTo(-0.08, 0.24, -0.24, 0.44, -0.42, 0.56);
  ctx.bezierCurveTo(-0.16, 0.42, 0.06, 0.24, 0.18, 0.06);
  // Chest to beak
  ctx.quadraticCurveTo(0.32, 0.04, 0.46, -0.06);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGullSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  rot: number,
  color: string,
  alpha = 1,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.moveTo(0, 0.05);
  ctx.bezierCurveTo(-0.14, -0.26, -0.36, -0.34, -0.58, -0.14);
  ctx.bezierCurveTo(-0.36, -0.18, -0.18, -0.06, -0.05, 0.12);
  ctx.lineTo(0, 0.17);
  ctx.lineTo(0.05, 0.12);
  ctx.bezierCurveTo(0.18, -0.06, 0.36, -0.18, 0.58, -0.14);
  ctx.bezierCurveTo(0.36, -0.34, 0.14, -0.26, 0, 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDove(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.46;
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, 0.94);

  // Body & head
  ctx.beginPath();
  ctx.moveTo(0.72, -0.18);
  ctx.quadraticCurveTo(0.56, -0.3, 0.42, -0.22);
  ctx.quadraticCurveTo(0.28, -0.14, 0.18, -0.08);
  // Rear raised wing (feathered curve)
  ctx.bezierCurveTo(0.12, -0.45, -0.18, -0.82, -0.56, -0.86);
  ctx.bezierCurveTo(-0.44, -0.68, -0.5, -0.56, -0.62, -0.5);
  ctx.bezierCurveTo(-0.42, -0.42, -0.24, -0.22, -0.14, -0.02);
  // Fan tail
  ctx.lineTo(-0.74, 0.24);
  ctx.quadraticCurveTo(-0.56, 0.36, -0.42, 0.44);
  ctx.lineTo(-0.1, 0.22);
  // Breast & belly
  ctx.bezierCurveTo(0.18, 0.28, 0.42, 0.14, 0.52, -0.04);
  ctx.quadraticCurveTo(0.62, -0.08, 0.72, -0.18);
  ctx.closePath();
  ctx.fill();

  // Foreground wing with soft translucent highlight
  ctx.fillStyle = rgba(color, 0.72);
  ctx.beginPath();
  ctx.moveTo(0.16, -0.04);
  ctx.bezierCurveTo(0.26, -0.42, 0.08, -0.78, -0.22, -0.92);
  ctx.bezierCurveTo(-0.14, -0.68, -0.22, -0.46, -0.38, -0.34);
  ctx.bezierCurveTo(-0.16, -0.22, -0.02, -0.08, 0.04, 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDistantFlock(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.5;
  const birds: [number, number, number, number, number][] = [
    [-0.58, -0.32, 0.22, -0.22, 0.86],
    [-0.22, -0.46, 0.18, -0.12, 0.74],
    [0.14, -0.34, 0.26, -0.18, 0.92],
    [0.48, -0.18, 0.16, -0.25, 0.68],
    [-0.4, 0.06, 0.28, -0.14, 0.95],
    [-0.02, -0.04, 0.34, -0.2, 1.0],
    [0.34, 0.12, 0.21, -0.1, 0.8],
    [-0.14, 0.34, 0.17, -0.24, 0.66],
    [0.58, -0.44, 0.12, -0.16, 0.52],
  ];
  for (const [bx, by, bs, rot, alpha] of birds) {
    drawGullSilhouette(ctx, bx * s, by * s, bs * s, rot, color, alpha);
  }
}

function drawMonarchButterfly(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.45;
  ctx.save();
  ctx.scale(s, s);

  const drawWingSide = (dir: 1 | -1) => {
    ctx.save();
    ctx.scale(dir, 1);
    // Upper forewing
    ctx.fillStyle = rgba(color, 0.92);
    ctx.beginPath();
    ctx.moveTo(0.05, -0.08);
    ctx.bezierCurveTo(0.28, -0.68, 0.86, -0.82, 0.94, -0.32);
    ctx.bezierCurveTo(0.96, -0.02, 0.58, 0.12, 0.08, 0.08);
    ctx.closePath();
    ctx.fill();

    // Lower hindwing
    ctx.fillStyle = rgba(color, 0.82);
    ctx.beginPath();
    ctx.moveTo(0.06, 0.06);
    ctx.bezierCurveTo(0.54, 0.12, 0.74, 0.48, 0.48, 0.74);
    ctx.bezierCurveTo(0.26, 0.88, 0.06, 0.56, 0.04, 0.22);
    ctx.closePath();
    ctx.fill();

    // Delicate wing cutout veins (negative-space monarch spots)
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(0.46, -0.3, 0.2, 0.1, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.62, -0.1, 0.14, 0.07, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.34, 0.38, 0.15, 0.1, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawWingSide(1);
  drawWingSide(-1);

  // Body & antennae
  ctx.fillStyle = rgba(color, 1);
  ctx.beginPath();
  ctx.ellipse(0, 0.06, 0.055, 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.lineWidth = 0.032;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.02, -0.24);
  ctx.quadraticCurveTo(-0.14, -0.5, -0.22, -0.54);
  ctx.moveTo(0.02, -0.24);
  ctx.quadraticCurveTo(0.14, -0.5, 0.22, -0.54);
  ctx.stroke();
  ctx.restore();
}

function drawSoaringEagle(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.48;
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, 0.96);

  ctx.beginPath();
  // Head
  ctx.moveTo(0, -0.28);
  ctx.quadraticCurveTo(0.08, -0.24, 0.1, -0.14);
  // Right broad feathered wing
  ctx.bezierCurveTo(0.34, -0.34, 0.66, -0.38, 0.96, -0.18);
  ctx.lineTo(0.82, -0.08);
  ctx.lineTo(0.94, 0.0);
  ctx.lineTo(0.76, 0.08);
  ctx.lineTo(0.86, 0.16);
  ctx.bezierCurveTo(0.56, 0.18, 0.3, 0.12, 0.12, 0.16);
  // Fan tail
  ctx.lineTo(0.22, 0.48);
  ctx.quadraticCurveTo(0, 0.56, -0.22, 0.48);
  ctx.lineTo(-0.12, 0.16);
  // Left broad feathered wing
  ctx.bezierCurveTo(-0.3, 0.12, -0.56, 0.18, -0.86, 0.16);
  ctx.lineTo(-0.76, 0.08);
  ctx.lineTo(-0.94, 0.0);
  ctx.lineTo(-0.82, -0.08);
  ctx.lineTo(-0.96, -0.18);
  ctx.bezierCurveTo(-0.66, -0.38, -0.34, -0.34, -0.1, -0.14);
  ctx.quadraticCurveTo(-0.08, -0.24, 0, -0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStagSilhouette(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.46;
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, 0.96);
  ctx.strokeStyle = rgba(color, 0.96);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Body & legs
  ctx.beginPath();
  ctx.moveTo(0.42, -0.38); // nose
  ctx.lineTo(0.26, -0.44); // forehead
  ctx.lineTo(0.14, -0.34); // neck back
  ctx.quadraticCurveTo(0.06, -0.08, -0.16, -0.06); // back
  ctx.quadraticCurveTo(-0.48, -0.06, -0.56, 0.1); // rump
  ctx.lineTo(-0.62, 0.24); // tail
  ctx.lineTo(-0.5, 0.28);
  // Hind leg
  ctx.lineTo(-0.56, 0.84);
  ctx.lineTo(-0.48, 0.84);
  ctx.lineTo(-0.38, 0.34);
  ctx.lineTo(-0.28, 0.82);
  ctx.lineTo(-0.2, 0.82);
  ctx.lineTo(-0.24, 0.28);
  // Belly
  ctx.quadraticCurveTo(0.0, 0.26, 0.16, 0.24);
  // Front legs
  ctx.lineTo(0.14, 0.84);
  ctx.lineTo(0.22, 0.84);
  ctx.lineTo(0.28, 0.3);
  ctx.lineTo(0.42, 0.82);
  ctx.lineTo(0.5, 0.82);
  ctx.lineTo(0.36, 0.16);
  // Chest & throat
  ctx.quadraticCurveTo(0.38, -0.14, 0.32, -0.28);
  ctx.lineTo(0.42, -0.34);
  ctx.closePath();
  ctx.fill();

  // Branching antlers
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(0.24, -0.42);
  ctx.quadraticCurveTo(0.14, -0.68, 0.02, -0.84);
  ctx.moveTo(0.15, -0.62);
  ctx.lineTo(0.28, -0.76);
  ctx.moveTo(0.09, -0.74);
  ctx.lineTo(-0.08, -0.72);

  ctx.moveTo(0.27, -0.42);
  ctx.quadraticCurveTo(0.36, -0.68, 0.48, -0.84);
  ctx.moveTo(0.37, -0.62);
  ctx.lineTo(0.52, -0.66);
  ctx.moveTo(0.42, -0.74);
  ctx.lineTo(0.34, -0.86);
  ctx.stroke();
  ctx.restore();
}

function drawPerchedBird(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.46;
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = rgba(color, 0.95);

  // Songbird silhouette
  ctx.beginPath();
  ctx.moveTo(0.48, -0.46); // beak tip
  ctx.lineTo(0.34, -0.52);
  ctx.quadraticCurveTo(0.2, -0.64, 0.06, -0.5);
  ctx.bezierCurveTo(-0.18, -0.32, -0.38, -0.02, -0.44, 0.24);
  // Long tail
  ctx.lineTo(-0.76, 0.66);
  ctx.lineTo(-0.62, 0.72);
  ctx.lineTo(-0.24, 0.34);
  // Rounded belly & breast
  ctx.bezierCurveTo(0.08, 0.38, 0.36, 0.14, 0.38, -0.18);
  ctx.quadraticCurveTo(0.38, -0.34, 0.48, -0.46);
  ctx.closePath();
  ctx.fill();

  // Legs + thin twig
  ctx.strokeStyle = rgba(color, 0.85);
  ctx.lineWidth = 0.04;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.04, 0.3);
  ctx.lineTo(-0.08, 0.56);
  ctx.moveTo(0.1, 0.28);
  ctx.lineTo(0.08, 0.56);
  ctx.moveTo(-0.56, 0.58);
  ctx.quadraticCurveTo(0.0, 0.54, 0.62, 0.62);
  ctx.stroke();
  ctx.restore();
}

function drawAutumnLeaf(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.46;
  ctx.save();
  ctx.scale(s, s);

  // Maple-style autumn leaf
  ctx.fillStyle = rgba(color, 0.92);
  ctx.beginPath();
  ctx.moveTo(0, -0.9);
  ctx.lineTo(0.14, -0.48);
  ctx.lineTo(0.36, -0.62);
  ctx.lineTo(0.28, -0.32);
  ctx.lineTo(0.76, -0.36);
  ctx.lineTo(0.52, -0.1);
  ctx.lineTo(0.78, 0.08);
  ctx.lineTo(0.36, 0.22);
  ctx.lineTo(0.5, 0.46);
  ctx.lineTo(0.12, 0.38);
  ctx.lineTo(0.04, 0.48);
  ctx.lineTo(-0.04, 0.48);
  ctx.lineTo(-0.12, 0.38);
  ctx.lineTo(-0.5, 0.46);
  ctx.lineTo(-0.36, 0.22);
  ctx.lineTo(-0.78, 0.08);
  ctx.lineTo(-0.52, -0.1);
  ctx.lineTo(-0.76, -0.36);
  ctx.lineTo(-0.28, -0.32);
  ctx.lineTo(-0.36, -0.62);
  ctx.lineTo(-0.14, -0.48);
  ctx.closePath();
  ctx.fill();

  // Stem & subtle cutout veins
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.lineWidth = 0.05;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0.44);
  ctx.quadraticCurveTo(0.04, 0.72, 0.12, 0.88);
  ctx.stroke();

  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.moveTo(0, 0.38);
  ctx.lineTo(0, -0.66);
  ctx.moveTo(0, 0.18);
  ctx.lineTo(0.52, -0.14);
  ctx.moveTo(0, 0.18);
  ctx.lineTo(-0.52, -0.14);
  ctx.stroke();
  ctx.restore();
}

function drawEucalyptusBranch(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.46;
  ctx.save();
  ctx.scale(s, s);
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.lineWidth = 0.04;
  ctx.lineCap = 'round';

  // Graceful curved botanical stem
  ctx.beginPath();
  ctx.moveTo(-0.12, 0.88);
  ctx.bezierCurveTo(-0.08, 0.3, 0.14, -0.25, 0.08, -0.84);
  ctx.stroke();

  // Paired oval eucalyptus leaves along the stem
  const pairs: [number, number, number, number][] = [
    [-0.08, 0.56, 0.24, 0.18],
    [-0.02, 0.28, 0.26, 0.19],
    [0.05, 0.0, 0.24, 0.17],
    [0.09, -0.28, 0.21, 0.15],
    [0.1, -0.54, 0.17, 0.13],
  ];
  for (const [x, y, rx, ry] of pairs) {
    ctx.fillStyle = rgba(color, 0.84);
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.95, y - 0.04, rx, ry, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(color, 0.72);
    ctx.beginPath();
    ctx.ellipse(x + rx * 0.95, y - 0.06, rx, ry, 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tip bud
  ctx.fillStyle = rgba(color, 0.9);
  ctx.beginPath();
  ctx.ellipse(0.08, -0.86, 0.1, 0.14, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFernFrond(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.47;
  ctx.save();
  ctx.scale(s, s);
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.lineWidth = 0.036;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.08, 0.88);
  ctx.quadraticCurveTo(0.08, 0.05, 0.02, -0.86);
  ctx.stroke();

  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const y = 0.68 - t * 1.42;
    const cx = -0.04 + Math.sin(t * Math.PI) * 0.08;
    const len = (1 - t * 0.72) * 0.56;
    const thick = (1 - t * 0.55) * 0.07;

    for (const dir of [-1, 1] as const) {
      ctx.fillStyle = rgba(color, 0.82 - t * 0.12);
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(
        cx + dir * len * 0.5,
        y - thick * 1.4 - 0.06,
        cx + dir * len,
        y - 0.14,
      );
      ctx.quadraticCurveTo(cx + dir * len * 0.45, y + thick * 0.8, cx, y + 0.04);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCherryBlossomPetal(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.44;
  ctx.save();
  ctx.scale(s, s);
  const grad = ctx.createRadialGradient(0, -0.1, 0.06, 0, 0, 0.9);
  grad.addColorStop(0, rgba(color, 0.96));
  grad.addColorStop(0.68, rgba(color, 0.78));
  grad.addColorStop(1, rgba(color, 0.48));
  ctx.fillStyle = grad;

  // Classic notched sakura petal
  ctx.beginPath();
  ctx.moveTo(0, 0.82);
  ctx.bezierCurveTo(-0.56, 0.52, -0.72, -0.22, -0.34, -0.76);
  ctx.quadraticCurveTo(-0.14, -0.88, -0.08, -0.68);
  ctx.lineTo(0, -0.54);
  ctx.lineTo(0.08, -0.68);
  ctx.quadraticCurveTo(0.14, -0.88, 0.34, -0.76);
  ctx.bezierCurveTo(0.72, -0.22, 0.56, 0.52, 0, 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRosePetal(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.45;
  ctx.save();
  ctx.scale(s, s);
  const grad = ctx.createLinearGradient(-0.5, -0.7, 0.5, 0.7);
  grad.addColorStop(0, rgba(color, 0.95));
  grad.addColorStop(0.55, rgba(color, 0.82));
  grad.addColorStop(1, rgba(color, 0.56));
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(-0.08, 0.76);
  ctx.bezierCurveTo(-0.74, 0.46, -0.84, -0.34, -0.26, -0.76);
  ctx.bezierCurveTo(0.16, -0.94, 0.78, -0.52, 0.68, 0.08);
  ctx.bezierCurveTo(0.6, 0.54, 0.24, 0.74, -0.08, 0.76);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGrassBlades(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.47;
  ctx.save();
  ctx.scale(s, s);
  const blades: [number, number, number, number][] = [
    [-0.44, 0.86, -0.72, -0.38],
    [-0.24, 0.88, -0.36, -0.72],
    [-0.06, 0.9, -0.02, -0.86],
    [0.12, 0.88, 0.28, -0.76],
    [0.32, 0.86, 0.62, -0.46],
    [0.48, 0.86, 0.78, -0.14],
  ];
  for (let i = 0; i < blades.length; i++) {
    const [bx, by, tx, ty] = blades[i];
    ctx.fillStyle = rgba(color, 0.78 + (i % 3) * 0.08);
    ctx.beginPath();
    ctx.moveTo(bx - 0.06, by);
    ctx.quadraticCurveTo((bx + tx) * 0.5 - 0.08, (by + ty) * 0.5, tx, ty);
    ctx.quadraticCurveTo((bx + tx) * 0.5 + 0.04, (by + ty) * 0.5 + 0.08, bx + 0.06, by);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawFloralWeddingArch(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.47;
  ctx.save();
  ctx.scale(s, s);

  // Delicate double-ring arch frame
  ctx.strokeStyle = rgba(color, 0.78);
  ctx.lineWidth = 0.028;
  ctx.beginPath();
  ctx.arc(0, 0.14, 0.72, Math.PI, 0);
  ctx.lineTo(0.72, 0.86);
  ctx.moveTo(-0.72, 0.14);
  ctx.lineTo(-0.72, 0.86);
  ctx.stroke();

  ctx.strokeStyle = rgba(color, 0.42);
  ctx.lineWidth = 0.016;
  ctx.beginPath();
  ctx.arc(0, 0.14, 0.65, Math.PI, 0);
  ctx.lineTo(0.65, 0.86);
  ctx.moveTo(-0.65, 0.14);
  ctx.lineTo(-0.65, 0.86);
  ctx.stroke();

  // Botanical leaves & roses along the upper arch crest
  const drawFlower = (fx: number, fy: number, r: number) => {
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.fillStyle = rgba(color, 0.82);
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * r * 0.52, fy + Math.sin(a) * r * 0.52, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(color, 0.98);
    ctx.beginPath();
    ctx.arc(fx, fy, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let i = 0; i < 14; i++) {
    const theta = Math.PI + (i / 13) * Math.PI;
    const lx = Math.cos(theta) * 0.72;
    const ly = 0.14 + Math.sin(theta) * 0.72;
    ctx.fillStyle = rgba(color, 0.62);
    ctx.beginPath();
    ctx.ellipse(lx, ly, 0.12, 0.055, theta + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFlower(-0.52, -0.34, 0.14);
  drawFlower(-0.22, -0.56, 0.17);
  drawFlower(0.06, -0.6, 0.15);
  drawFlower(0.38, -0.46, 0.16);
  drawFlower(0.62, -0.18, 0.13);
  ctx.restore();
}

function drawCornerGarland(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.47;
  ctx.save();
  ctx.scale(s, s);
  ctx.strokeStyle = rgba(color, 0.75);
  ctx.lineWidth = 0.032;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.78, 0.78);
  ctx.quadraticCurveTo(-0.76, -0.76, 0.78, -0.78);
  ctx.stroke();

  // Leaves fanning along corner arc
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const omt = 1 - t;
    const x = omt * omt * -0.78 + 2 * omt * t * -0.76 + t * t * 0.78;
    const y = omt * omt * 0.78 + 2 * omt * t * -0.76 + t * t * -0.78;
    ctx.fillStyle = rgba(color, 0.68);
    ctx.beginPath();
    ctx.ellipse(x + 0.08, y + 0.08, 0.14, 0.06, t * 1.4 - 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Three corner blooms
  const blooms: [number, number, number][] = [
    [-0.56, -0.56, 0.18],
    [-0.24, -0.68, 0.13],
    [-0.68, -0.24, 0.13],
  ];
  for (const [bx, by, r] of blooms) {
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.fillStyle = rgba(color, 0.85);
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * r * 0.5, by + Math.sin(a) * r * 0.5, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(color, 1);
    ctx.beginPath();
    ctx.arc(bx, by, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSoftBokeh(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.48;
  const rng = createRng(90210);
  const count = 9;
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * r * 0.62;
    const cx = Math.cos(angle) * dist;
    const cy = Math.sin(angle) * dist;
    const cr = r * (0.16 + rng() * 0.28);
    const alpha = 0.22 + rng() * 0.48;

    const grad = ctx.createRadialGradient(cx, cy, cr * 0.1, cx, cy, cr);
    grad.addColorStop(0, rgba(color, alpha * 0.55));
    grad.addColorStop(0.76, rgba(color, alpha * 0.72));
    grad.addColorStop(0.92, rgba(color, alpha));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFairyLights(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.48;
  ctx.save();
  ctx.scale(s, s);

  // Draped catenary string
  ctx.strokeStyle = rgba(color, 0.55);
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.moveTo(-0.96, -0.44);
  ctx.quadraticCurveTo(0, 0.26, 0.96, -0.44);
  ctx.stroke();

  // Glowing bulbs along the curve
  const bulbs = 7;
  for (let i = 0; i < bulbs; i++) {
    const t = (i + 0.5) / bulbs;
    const omt = 1 - t;
    const x = omt * omt * -0.96 + t * t * 0.96;
    const y = omt * omt * -0.44 + 2 * omt * t * 0.26 + t * t * -0.44 + 0.08;

    const halo = ctx.createRadialGradient(x, y, 0.02, x, y, 0.22);
    halo.addColorStop(0, rgba(color, 0.98));
    halo.addColorStop(0.35, rgba(color, 0.55));
    halo.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(color, 1);
    ctx.beginPath();
    ctx.arc(x, y, 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSunbeams(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.49;
  ctx.save();
  ctx.translate(-r * 0.65, -r * 0.72);
  const rays = [
    { a: 0.48, w: 0.16, len: r * 1.95, op: 0.45 },
    { a: 0.68, w: 0.24, len: r * 2.1, op: 0.55 },
    { a: 0.88, w: 0.14, len: r * 1.85, op: 0.4 },
    { a: 1.06, w: 0.2, len: r * 1.9, op: 0.48 },
    { a: 1.24, w: 0.12, len: r * 1.7, op: 0.35 },
  ];
  for (const ray of rays) {
    ctx.save();
    ctx.rotate(ray.a);
    const grad = ctx.createLinearGradient(0, 0, ray.len, 0);
    grad.addColorStop(0, rgba(color, ray.op));
    grad.addColorStop(0.55, rgba(color, ray.op * 0.45));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.04);
    ctx.lineTo(ray.len, -ray.len * Math.tan(ray.w * 0.5));
    ctx.lineTo(ray.len, ray.len * Math.tan(ray.w * 0.5));
    ctx.lineTo(0, r * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Soft sun source glow
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
  glow.addColorStop(0, rgba(color, 0.72));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSoftMist(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.48;
  const rng = createRng(4411);
  for (let i = 0; i < 16; i++) {
    const px = (rng() - 0.5) * r * 1.2;
    const py = (rng() - 0.5) * r * 0.52;
    const pr = r * (0.28 + rng() * 0.32);
    const grad = ctx.createRadialGradient(px, py, pr * 0.08, px, py, pr);
    grad.addColorStop(0, rgba(color, 0.24));
    grad.addColorStop(0.55, rgba(color, 0.11));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(px, py, pr * 1.35, pr * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSparklesConfetti(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.46;
  const rng = createRng(7717);
  const drawStar = (x: number, y: number, sr: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? sr : sr * 0.24;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawStar(0, 0, r * 0.36, 0.96);
  drawStar(-r * 0.48, -r * 0.32, r * 0.22, 0.85);
  drawStar(r * 0.44, -r * 0.26, r * 0.18, 0.78);
  drawStar(r * 0.34, r * 0.42, r * 0.24, 0.88);
  drawStar(-r * 0.38, r * 0.38, r * 0.16, 0.72);

  for (let i = 0; i < 12; i++) {
    const a = rng() * Math.PI * 2;
    const d = r * (0.2 + rng() * 0.75);
    const pr = r * (0.03 + rng() * 0.045);
    ctx.fillStyle = rgba(color, 0.45 + rng() * 0.5);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCumulusCloud(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.48;
  const puffs: [number, number, number, number][] = [
    [-0.44, 0.18, 0.32, 0.55],
    [-0.22, -0.02, 0.38, 0.72],
    [0.06, -0.14, 0.44, 0.84],
    [0.34, 0.02, 0.34, 0.68],
    [0.52, 0.2, 0.26, 0.52],
    [0.02, 0.2, 0.46, 0.62],
  ];
  for (const [px, py, pr, op] of puffs) {
    const x = px * r;
    const y = py * r;
    const rad = pr * r;
    const grad = ctx.createRadialGradient(x, y - rad * 0.18, rad * 0.1, x, y, rad);
    grad.addColorStop(0, rgba(color, op));
    grad.addColorStop(0.65, rgba(color, op * 0.52));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWispyHaze(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const r = size * 0.48;
  const streaks: [number, number, number, number, number][] = [
    [-0.2, -0.22, 0.75, 0.12, -0.12],
    [0.05, 0.0, 0.88, 0.16, -0.06],
    [-0.08, 0.22, 0.68, 0.13, 0.05],
    [0.24, -0.12, 0.54, 0.1, -0.16],
  ];
  for (const [px, py, rx, ry, rot] of streaks) {
    ctx.save();
    ctx.translate(px * r, py * r);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * r);
    grad.addColorStop(0, rgba(color, 0.44));
    grad.addColorStop(0.55, rgba(color, 0.18));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawPineSilhouettes(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const s = size * 0.48;
  const drawTree = (tx: number, baseY: number, h: number, w: number, alpha: number) => {
    ctx.save();
    ctx.fillStyle = rgba(color, alpha);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const topY = baseY - h + t * h * 0.66;
      const botY = topY + h * (0.28 + t * 0.06);
      const halfW = w * (0.26 + t * 0.74);
      ctx.beginPath();
      ctx.moveTo(tx, topY);
      ctx.lineTo(tx + halfW, botY);
      ctx.lineTo(tx - halfW, botY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(tx - w * 0.1, baseY - h * 0.12, w * 0.2, h * 0.12);
    ctx.restore();
  };

  drawTree(-0.48 * s, 0.84 * s, 1.12 * s, 0.32 * s, 0.78);
  drawTree(0, 0.86 * s, 1.62 * s, 0.44 * s, 0.96);
  drawTree(0.46 * s, 0.84 * s, 1.24 * s, 0.34 * s, 0.84);
}

export const CREATIVE_STAMP_BRUSHES: CreativeStampBrush[] = [
  // ── Birds & Flocks ──
  {
    id: 'stamp-flying-swallow',
    name: 'Flying Swallows',
    category: 'birds-flocks',
    description: 'Graceful gliding swallows — single or flock scatter',
    defaultMode: 'scatter',
    defaultSize: 78,
    defaultOpacity: 0.92,
    defaultSpacing: 0.85,
    defaultScatter: 0.55,
    defaultAngle: -10,
    defaultRotationJitter: 0.22,
    defaultSizeJitter: 0.36,
    defaultOpacityJitter: 0.2,
    suggestedColor: '#1e293b',
    draw: (ctx, size, color) => {
      drawSwallowSilhouette(ctx, 0, 0, size * 0.78, -0.15, color, 0.96);
    },
  },
  {
    id: 'stamp-dove',
    name: 'Peaceful Dove',
    category: 'birds-flocks',
    description: 'Soft feathered wedding dove in flight',
    defaultMode: 'single',
    defaultSize: 120,
    defaultOpacity: 0.94,
    defaultSpacing: 1.05,
    defaultScatter: 0.3,
    defaultAngle: 0,
    defaultRotationJitter: 0.12,
    defaultSizeJitter: 0.22,
    defaultOpacityJitter: 0.12,
    suggestedColor: '#475569',
    draw: drawDove,
  },
  {
    id: 'stamp-bird-flock',
    name: 'Distant Bird Flock',
    category: 'birds-flocks',
    description: 'Horizon flock cluster for landscape & sky backdrops',
    defaultMode: 'single',
    defaultSize: 180,
    defaultOpacity: 0.88,
    defaultSpacing: 0.95,
    defaultScatter: 0.4,
    defaultAngle: 0,
    defaultRotationJitter: 0.1,
    defaultSizeJitter: 0.3,
    defaultOpacityJitter: 0.2,
    suggestedColor: '#1e293b',
    draw: drawDistantFlock,
  },
  {
    id: 'stamp-seagull',
    name: 'Soaring Seagulls',
    category: 'birds-flocks',
    description: 'Coastal seagull wings with organic scatter',
    defaultMode: 'scatter',
    defaultSize: 82,
    defaultOpacity: 0.9,
    defaultSpacing: 0.9,
    defaultScatter: 0.6,
    defaultAngle: 0,
    defaultRotationJitter: 0.24,
    defaultSizeJitter: 0.42,
    defaultOpacityJitter: 0.22,
    suggestedColor: '#334155',
    draw: (ctx, size, color) => {
      drawGullSilhouette(ctx, 0, 0, size * 0.78, 0, color, 0.95);
    },
  },

  // ── Animals & Butterflies ──
  {
    id: 'stamp-monarch-butterfly',
    name: 'Monarch Butterflies',
    category: 'animals-butterflies',
    description: 'Detailed monarch butterfly with negative-space veins',
    defaultMode: 'scatter',
    defaultSize: 86,
    defaultOpacity: 0.94,
    defaultSpacing: 0.92,
    defaultScatter: 0.58,
    defaultAngle: -12,
    defaultRotationJitter: 0.35,
    defaultSizeJitter: 0.35,
    defaultOpacityJitter: 0.18,
    suggestedColor: '#ea580c',
    draw: drawMonarchButterfly,
  },
  {
    id: 'stamp-soaring-eagle',
    name: 'Soaring Eagle',
    category: 'animals-butterflies',
    description: 'Broad-winged eagle silhouette for dramatic skies',
    defaultMode: 'single',
    defaultSize: 150,
    defaultOpacity: 0.95,
    defaultSpacing: 1.15,
    defaultScatter: 0.25,
    defaultAngle: 0,
    defaultRotationJitter: 0.12,
    defaultSizeJitter: 0.2,
    defaultOpacityJitter: 0.1,
    suggestedColor: '#0f172a',
    draw: drawSoaringEagle,
  },
  {
    id: 'stamp-stag-silhouette',
    name: 'Deer / Stag Silhouette',
    category: 'animals-butterflies',
    description: 'Antlered stag silhouette for forest & editorial scenes',
    defaultMode: 'single',
    defaultSize: 156,
    defaultOpacity: 0.95,
    defaultSpacing: 1.2,
    defaultScatter: 0.2,
    defaultAngle: 0,
    defaultRotationJitter: 0.04,
    defaultSizeJitter: 0.18,
    defaultOpacityJitter: 0.08,
    suggestedColor: '#1e293b',
    draw: drawStagSilhouette,
  },
  {
    id: 'stamp-perched-bird',
    name: 'Perched Songbird',
    category: 'animals-butterflies',
    description: 'Songbird resting on a slender botanical twig',
    defaultMode: 'single',
    defaultSize: 112,
    defaultOpacity: 0.94,
    defaultSpacing: 1.1,
    defaultScatter: 0.25,
    defaultAngle: 0,
    defaultRotationJitter: 0.08,
    defaultSizeJitter: 0.16,
    defaultOpacityJitter: 0.1,
    suggestedColor: '#1e293b',
    draw: drawPerchedBird,
  },

  // ── Leaves, Foliage & Petals ──
  {
    id: 'stamp-autumn-leaves',
    name: 'Falling Autumn Leaves',
    category: 'leaves-petals',
    description: 'Maple leaf scatter with organic spin & drift',
    defaultMode: 'scatter',
    defaultSize: 74,
    defaultOpacity: 0.9,
    defaultSpacing: 0.72,
    defaultScatter: 0.68,
    defaultAngle: 0,
    defaultRotationJitter: 0.85,
    defaultSizeJitter: 0.4,
    defaultOpacityJitter: 0.22,
    suggestedColor: '#d97706',
    draw: drawAutumnLeaf,
  },
  {
    id: 'stamp-eucalyptus',
    name: 'Eucalyptus Branch',
    category: 'leaves-petals',
    description: 'Botanical silver-dollar eucalyptus sprig',
    defaultMode: 'single',
    defaultSize: 136,
    defaultOpacity: 0.88,
    defaultSpacing: 0.85,
    defaultScatter: 0.35,
    defaultAngle: 15,
    defaultRotationJitter: 0.25,
    defaultSizeJitter: 0.24,
    defaultOpacityJitter: 0.15,
    suggestedColor: '#2f6f4e',
    draw: drawEucalyptusBranch,
  },
  {
    id: 'stamp-fern-frond',
    name: 'Fern Branch',
    category: 'leaves-petals',
    description: 'Lush woodland fern frond for framing & foliage',
    defaultMode: 'single',
    defaultSize: 140,
    defaultOpacity: 0.88,
    defaultSpacing: 0.85,
    defaultScatter: 0.35,
    defaultAngle: -10,
    defaultRotationJitter: 0.25,
    defaultSizeJitter: 0.26,
    defaultOpacityJitter: 0.15,
    suggestedColor: '#15803d',
    draw: drawFernFrond,
  },
  {
    id: 'stamp-cherry-blossom',
    name: 'Cherry Blossom Petals',
    category: 'leaves-petals',
    description: 'Floating notched sakura petals with airy scatter',
    defaultMode: 'scatter',
    defaultSize: 56,
    defaultOpacity: 0.88,
    defaultSpacing: 0.68,
    defaultScatter: 0.78,
    defaultAngle: 0,
    defaultRotationJitter: 0.95,
    defaultSizeJitter: 0.45,
    defaultOpacityJitter: 0.26,
    suggestedColor: '#f472b6',
    draw: drawCherryBlossomPetal,
  },
  {
    id: 'stamp-rose-petals',
    name: 'Rose Petals',
    category: 'leaves-petals',
    description: 'Romantic soft-gradient rose petals for wedding frames',
    defaultMode: 'scatter',
    defaultSize: 62,
    defaultOpacity: 0.9,
    defaultSpacing: 0.72,
    defaultScatter: 0.75,
    defaultAngle: 0,
    defaultRotationJitter: 0.92,
    defaultSizeJitter: 0.42,
    defaultOpacityJitter: 0.24,
    suggestedColor: '#e11d48',
    draw: drawRosePetal,
  },
  {
    id: 'stamp-grass-blades',
    name: 'Grass Blades',
    category: 'leaves-petals',
    description: 'Meadow grass tuft for foregrounds & silhouettes',
    defaultMode: 'scatter',
    defaultSize: 88,
    defaultOpacity: 0.92,
    defaultSpacing: 0.48,
    defaultScatter: 0.22,
    defaultAngle: 0,
    defaultRotationJitter: 0.08,
    defaultSizeJitter: 0.3,
    defaultOpacityJitter: 0.18,
    suggestedColor: '#166534',
    draw: drawGrassBlades,
  },

  // ── Wedding & Portrait Photo Overlays ──
  {
    id: 'stamp-wedding-arch',
    name: 'Floral Wedding Arch',
    category: 'wedding-overlays',
    description: 'Botanical double-ring floral arch backdrop',
    defaultMode: 'single',
    defaultSize: 260,
    defaultOpacity: 0.88,
    defaultSpacing: 1.25,
    defaultScatter: 0,
    defaultAngle: 0,
    defaultRotationJitter: 0,
    defaultSizeJitter: 0,
    defaultOpacityJitter: 0,
    suggestedColor: '#b45309',
    draw: drawFloralWeddingArch,
  },
  {
    id: 'stamp-corner-garland',
    name: 'Corner Floral Garland',
    category: 'wedding-overlays',
    description: 'Corner botanical garland for invitations & portraits',
    defaultMode: 'single',
    defaultSize: 190,
    defaultOpacity: 0.88,
    defaultSpacing: 1.15,
    defaultScatter: 0,
    defaultAngle: 0,
    defaultRotationJitter: 0,
    defaultSizeJitter: 0,
    defaultOpacityJitter: 0,
    suggestedColor: '#be185d',
    draw: drawCornerGarland,
  },
  {
    id: 'stamp-soft-bokeh',
    name: 'Soft Bokeh Lights',
    category: 'wedding-overlays',
    description: 'Dreamy out-of-focus bokeh light circles',
    defaultMode: 'scatter',
    defaultSize: 148,
    defaultOpacity: 0.72,
    defaultSpacing: 0.65,
    defaultScatter: 0.72,
    defaultAngle: 0,
    defaultRotationJitter: 0.8,
    defaultSizeJitter: 0.45,
    defaultOpacityJitter: 0.32,
    suggestedColor: '#fbbf24',
    draw: drawSoftBokeh,
  },
  {
    id: 'stamp-fairy-lights',
    name: 'Hanging Fairy Lights',
    category: 'wedding-overlays',
    description: 'Warm draped string of glowing fairy lights',
    defaultMode: 'single',
    defaultSize: 240,
    defaultOpacity: 0.86,
    defaultSpacing: 0.9,
    defaultScatter: 0.1,
    defaultAngle: 0,
    defaultRotationJitter: 0.05,
    defaultSizeJitter: 0.12,
    defaultOpacityJitter: 0.1,
    suggestedColor: '#f59e0b',
    draw: drawFairyLights,
  },
  {
    id: 'stamp-sunbeams',
    name: 'Sunbeams / God Rays',
    category: 'wedding-overlays',
    description: 'Volumetric golden-hour light rays overlay',
    defaultMode: 'single',
    defaultSize: 280,
    defaultOpacity: 0.62,
    defaultSpacing: 1.1,
    defaultScatter: 0.15,
    defaultAngle: 0,
    defaultRotationJitter: 0.06,
    defaultSizeJitter: 0.1,
    defaultOpacityJitter: 0.1,
    suggestedColor: '#fcd34d',
    draw: drawSunbeams,
  },
  {
    id: 'stamp-soft-mist',
    name: 'Soft Mist / Fog Cloud',
    category: 'wedding-overlays',
    description: 'Atmospheric ground fog & dreamy haze layers',
    defaultMode: 'scatter',
    defaultSize: 210,
    defaultOpacity: 0.56,
    defaultSpacing: 0.45,
    defaultScatter: 0.42,
    defaultAngle: 0,
    defaultRotationJitter: 0.16,
    defaultSizeJitter: 0.34,
    defaultOpacityJitter: 0.25,
    suggestedColor: '#94a3b8',
    draw: drawSoftMist,
  },
  {
    id: 'stamp-sparkles-confetti',
    name: 'Sparkles & Confetti',
    category: 'wedding-overlays',
    description: 'Celebratory 4-point sparkles & glimmering dots',
    defaultMode: 'scatter',
    defaultSize: 96,
    defaultOpacity: 0.92,
    defaultSpacing: 0.68,
    defaultScatter: 0.72,
    defaultAngle: 0,
    defaultRotationJitter: 0.75,
    defaultSizeJitter: 0.44,
    defaultOpacityJitter: 0.28,
    suggestedColor: '#eab308',
    draw: drawSparklesConfetti,
  },

  // ── Nature & Sky ──
  {
    id: 'stamp-cumulus-cloud',
    name: 'Cumulus Clouds',
    category: 'nature-sky',
    description: 'Soft layered cumulus cloud puffs',
    defaultMode: 'single',
    defaultSize: 210,
    defaultOpacity: 0.74,
    defaultSpacing: 0.65,
    defaultScatter: 0.38,
    defaultAngle: 0,
    defaultRotationJitter: 0.08,
    defaultSizeJitter: 0.3,
    defaultOpacityJitter: 0.2,
    suggestedColor: '#64748b',
    draw: drawCumulusCloud,
  },
  {
    id: 'stamp-wispy-haze',
    name: 'Wispy Haze',
    category: 'nature-sky',
    description: 'High-altitude cirrus streaks & atmospheric wisps',
    defaultMode: 'scatter',
    defaultSize: 196,
    defaultOpacity: 0.64,
    defaultSpacing: 0.55,
    defaultScatter: 0.35,
    defaultAngle: 0,
    defaultRotationJitter: 0.1,
    defaultSizeJitter: 0.28,
    defaultOpacityJitter: 0.22,
    suggestedColor: '#64748b',
    draw: drawWispyHaze,
  },
  {
    id: 'stamp-pine-silhouettes',
    name: 'Pine Silhouettes',
    category: 'nature-sky',
    description: 'Evergreen conifer treeline cluster',
    defaultMode: 'scatter',
    defaultSize: 148,
    defaultOpacity: 0.94,
    defaultSpacing: 0.66,
    defaultScatter: 0.18,
    defaultAngle: 0,
    defaultRotationJitter: 0.03,
    defaultSizeJitter: 0.32,
    defaultOpacityJitter: 0.14,
    suggestedColor: '#1e3a2f',
    draw: drawPineSilhouettes,
  },
];

const stampById = new Map<string, CreativeStampBrush>(
  CREATIVE_STAMP_BRUSHES.map((s) => [s.id, s]),
);

export function getCreativeStampById(id: string): CreativeStampBrush | undefined {
  return stampById.get(id);
}

const STAMP_CACHE_LIMIT = 80;
const stampBitmapCache = new Map<string, HTMLCanvasElement>();

/**
 * Renders and caches a crisp offscreen bitmap for a creative stamp at a given color & resolution.
 */
export function getCreativeStampCanvas(
  stamp: CreativeStampBrush,
  color: string,
  resolution = 256,
): HTMLCanvasElement {
  const key = `${stamp.id}|${color.toLowerCase()}|${resolution}`;
  const cached = stampBitmapCache.get(key);
  if (cached) return cached;

  if (stampBitmapCache.size >= STAMP_CACHE_LIMIT) {
    const oldest = stampBitmapCache.keys().next().value;
    if (oldest) stampBitmapCache.delete(oldest);
  }

  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.translate(resolution / 2, resolution / 2);
    stamp.draw(ctx, resolution * 0.9, color);
    ctx.restore();
  }

  stampBitmapCache.set(key, canvas);
  return canvas;
}

/**
 * Renders a single creative stamp onto any target 2D canvas context with position,
 * diameter, rotation (radians), and opacity.
 */
export function drawCreativeStampOnContext(
  ctx: CanvasRenderingContext2D,
  stamp: CreativeStampBrush,
  options: {
    x: number;
    y: number;
    size: number;
    color: string;
    opacity: number;
    angleRad: number;
  },
): void {
  const bitmap = getCreativeStampCanvas(stamp, options.color, 256);
  const half = options.size * 0.5;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.max(0.01, Math.min(1, options.opacity));
  ctx.translate(options.x, options.y);
  if (options.angleRad !== 0) {
    ctx.rotate(options.angleRad);
  }
  ctx.drawImage(bitmap, -half, -half, options.size, options.size);
  ctx.restore();
}

/**
 * Renders a high-contrast thumbnail preview of a creative stamp onto a preview canvas.
 */
export function renderCreativeStampPreview(
  canvas: HTMLCanvasElement,
  stamp: CreativeStampBrush,
  color = '#f4f4f7',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const previewColor = color;
  if (stamp.defaultMode === 'scatter') {
    const dim = Math.min(w, h) * 0.62;
    const positions: [number, number, number, number, number][] = [
      [w * 0.22, h * 0.56, dim * 0.72, -0.24, 0.72],
      [w * 0.5, h * 0.46, dim * 0.96, 0.08, 0.96],
      [w * 0.78, h * 0.54, dim * 0.76, 0.3, 0.78],
    ];
    for (const [x, y, sz, rot, op] of positions) {
      drawCreativeStampOnContext(ctx, stamp, {
        x,
        y,
        size: sz,
        color: previewColor,
        opacity: op,
        angleRad: rot,
      });
    }
  } else {
    const dim = Math.min(w * 0.84, h * 0.88);
    drawCreativeStampOnContext(ctx, stamp, {
      x: w * 0.5,
      y: h * 0.5,
      size: dim,
      color: previewColor,
      opacity: 0.96,
      angleRad: 0,
    });
  }
}
