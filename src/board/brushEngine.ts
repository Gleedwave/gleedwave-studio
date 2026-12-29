import type { BrushPreset, PaintToolMode, StrokePoint } from './brushTypes';

/** Deterministic PRNG (Mulberry32) for repeatable brush textures & previews */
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r: Number.isNaN(r) ? 20 : r, g: Number.isNaN(g) ? 20 : g, b: Number.isNaN(b) ? 20 : b };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 20, g: 20, b: 20 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

const STAMP_RES = 96;
const MAX_STAMP_CACHE = 96;
const stampCache = new Map<string, HTMLCanvasElement>();

function getStampCacheKey(brush: BrushPreset, color: string): string {
  return [
    brush.tipShape,
    Math.round(brush.hardness * 20),
    Math.round((brush.nibAngle ?? 0) * 20),
    Math.round((brush.nibRatio ?? 1) * 20),
    Math.round((brush.grainAmount ?? 0) * 20),
    Math.round((brush.wetMix ?? 0) * 20),
    color.toLowerCase(),
  ].join('|');
}

/**
 * Procedurally synthesizes a tinted 96x96 offscreen brush tip stamp.
 * Cached by tip geometry + color so stamping at 60fps has zero per-frame pixel loops.
 */
export function getBrushStamp(brush: BrushPreset, color: string): HTMLCanvasElement {
  const key = getStampCacheKey(brush, color);
  const existing = stampCache.get(key);
  if (existing) return existing;

  if (stampCache.size >= MAX_STAMP_CACHE) {
    const firstKey = stampCache.keys().next().value;
    if (firstKey) stampCache.delete(firstKey);
  }

  const canvas = document.createElement('canvas');
  canvas.width = STAMP_RES;
  canvas.height = STAMP_RES;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const half = STAMP_RES / 2;
  const radius = half - 3;
  const { r, g, b } = hexToRgb(color);
  const rng = createRng(
    brush.tipShape.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17) +
      Math.round((brush.grainAmount ?? 0) * 100),
  );

  const shape = brush.tipShape;

  if (shape === 'round' || shape === 'soft') {
    const inner = clamp(brush.hardness, 0.02, 0.98) * radius;
    const grad = ctx.createRadialGradient(half, half, inner * 0.85, half, half, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    if (shape === 'soft') {
      grad.addColorStop(0.45, `rgba(${r},${g},${b},${0.45 + brush.hardness * 0.35})`);
      grad.addColorStop(0.78, `rgba(${r},${g},${b},${0.12 + brush.hardness * 0.15})`);
    }
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'calligraphy') {
    const angle = brush.nibAngle ?? -0.68;
    const ratio = clamp(brush.nibRatio ?? 0.22, 0.12, 0.9);
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    ctx.scale(1, ratio);
    const grad = ctx.createRadialGradient(0, 0, radius * 0.72, 0, 0, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (shape === 'flat' || shape === 'marker') {
    const angle = brush.nibAngle ?? -0.45;
    const ratio = clamp(brush.nibRatio ?? 0.36, 0.18, 0.85);
    const w = radius * 1.85;
    const h = w * ratio;
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    ctx.fillStyle = `rgba(${r},${g},${b},${shape === 'marker' ? 0.82 : 0.92})`;
    const corner = shape === 'marker' ? h * 0.36 : h * 0.14;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, corner);
    ctx.fill();
    if (shape === 'flat') {
      // Subtle bristle striations along the flat tip
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 14; i++) {
        const yOff = -h / 2 + (i / 13) * h;
        ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.26})`;
        ctx.fillRect(-w / 2, yOff, w, 1 + rng() * 1.4);
      }
    }
    ctx.restore();
  } else if (shape === 'bristle') {
    // Organic multi-tuft bristle cluster for Painting / Artistic
    const tufts = 22;
    for (let i = 0; i < tufts; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * radius * 0.78;
      const bx = half + Math.cos(a) * dist;
      const by = half + Math.sin(a) * dist;
      const br = 3.5 + rng() * (radius * 0.26);
      const alpha = 0.42 + rng() * 0.55;
      const grad = ctx.createRadialGradient(bx, by, br * 0.2, bx, by, br);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (shape === 'pencil-grain' || shape === 'charcoal') {
    // Pixel-level paper grain / porous charcoal mask
    const img = ctx.createImageData(STAMP_RES, STAMP_RES);
    const data = img.data;
    const grain = clamp(brush.grainAmount ?? 0.72, 0.15, 1);
    const isCharcoal = shape === 'charcoal';
    for (let y = 0; y < STAMP_RES; y++) {
      for (let x = 0; x < STAMP_RES; x++) {
        const dx = (x - half) / radius;
        const dy = (y - half) / radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 1) continue;
        // Organic edge distortion for charcoal
        const edgeWarp = isCharcoal
          ? Math.sin(x * 0.32 + y * 0.19) * 0.14 + Math.cos(x * 0.15 - y * 0.28) * 0.12
          : Math.sin(x * 0.5) * 0.04;
        const radial = clamp(1 - (dist + edgeWarp) / (0.98 - (1 - brush.hardness) * 0.18), 0, 1);
        if (radial <= 0) continue;
        const n1 = rng();
        const n2 =
          0.5 +
          0.5 *
            Math.sin(x * (isCharcoal ? 0.45 : 0.9) + Math.cos(y * (isCharcoal ? 0.38 : 0.85)));
        const tooth = n1 * 0.65 + n2 * 0.35;
        const threshold = isCharcoal ? 0.32 + grain * 0.24 : 0.22 + grain * 0.3;
        const grainAlpha = tooth > threshold ? clamp((tooth - threshold) / (1 - threshold), 0, 1) : 0;
        const finalAlpha = radial * (1 - grain + grain * grainAlpha * 1.35);
        const idx = (y * STAMP_RES + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = Math.round(clamp(finalAlpha, 0, 1) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (shape === 'spatter') {
    // Spraypaint droplet cluster with dense core & scattered fine mist
    const dropletCount = 46;
    for (let i = 0; i < dropletCount; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.72) * radius;
      const sx = half + Math.cos(a) * dist;
      const sy = half + Math.sin(a) * dist;
      const size = (1 - dist / radius) * 3.8 + rng() * 2.4;
      const alpha = (0.35 + rng() * 0.65) * clamp(1 - (dist / radius) * 0.55, 0.2, 1);
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, size), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (shape === 'watercolor') {
    // Soft organic wash with characteristic watercolor pigment rim
    const wet = clamp(brush.wetMix ?? 0.8, 0.2, 1);
    const grad = ctx.createRadialGradient(half, half, radius * 0.1, half, half, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},${0.32})`);
    grad.addColorStop(0.68, `rgba(${r},${g},${b},${0.45})`);
    grad.addColorStop(0.86, `rgba(${r},${g},${b},${0.55 + wet * 0.35})`);
    grad.addColorStop(0.95, `rgba(${r},${g},${b},${0.18})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const wobble = 0.86 + Math.sin(theta * 3 + 0.7) * 0.08 + (rng() - 0.5) * 0.08;
      const px = half + Math.cos(theta) * radius * wobble;
      const py = half + Math.sin(theta) * radius * wobble;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'texture-halftone') {
    // Halftone dot grid inside a soft circle mask
    const step = 9;
    for (let y = 6; y < STAMP_RES - 6; y += step) {
      for (let x = 6; x < STAMP_RES - 6; x += step) {
        const dx = (x - half) / radius;
        const dy = (y - half) / radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0.94) continue;
        const dotR = (1 - dist * 0.65) * 3.1;
        ctx.fillStyle = `rgba(${r},${g},${b},${clamp(1 - dist * 0.5, 0.25, 1)})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.8, dotR), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (shape === 'texture-crosshatch') {
    // Fine diagonal cross-hatched pen lines inside a circular clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = `rgba(${r},${g},${b},0.88)`;
    ctx.lineWidth = 2.1;
    const gap = 8;
    for (let offset = -STAMP_RES; offset < STAMP_RES * 2; offset += gap) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + STAMP_RES, STAMP_RES);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(offset + STAMP_RES, 0);
      ctx.lineTo(offset, STAMP_RES);
      ctx.stroke();
    }
    ctx.restore();
    // Soften outer edge
    ctx.globalCompositeOperation = 'destination-in';
    const maskGrad = ctx.createRadialGradient(half, half, radius * 0.45, half, half, radius);
    maskGrad.addColorStop(0, 'rgba(0,0,0,1)');
    maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = maskGrad;
    ctx.fillRect(0, 0, STAMP_RES, STAMP_RES);
  } else if (shape === 'texture-stipple') {
    // Organic stipple grain
    const dots = 85;
    for (let i = 0; i < dots; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * radius;
      const sx = half + Math.cos(a) * dist;
      const sy = half + Math.sin(a) * dist;
      const sr = 0.9 + rng() * 2.1;
      const alpha = (1 - (dist / radius) * 0.65) * (0.45 + rng() * 0.55);
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  stampCache.set(key, canvas);
  return canvas;
}

export class BrushStrokeEngine {
  private ctx: CanvasRenderingContext2D | null = null;
  private brush: BrushPreset | null = null;
  private baseSize = 14;
  private baseOpacity = 1;
  private mode: PaintToolMode = 'brush';
  private stamp: HTMLCanvasElement | null = null;
  private rng: () => number = createRng(42);

  private smoothedPoint: StrokePoint | null = null;
  private lastStampedPoint: StrokePoint | null = null;
  private distanceCarry = 0;
  private totalDistance = 0;

  // Reusable scratch canvas for Smudge sampling
  private smudgeCanvas: HTMLCanvasElement | null = null;
  private smudgeCtx: CanvasRenderingContext2D | null = null;

  private ensureSmudgeScratch(sizePx: number): CanvasRenderingContext2D | null {
    const dim = Math.max(16, Math.min(256, Math.ceil(sizePx)));
    if (!this.smudgeCanvas) {
      this.smudgeCanvas = document.createElement('canvas');
      this.smudgeCtx = this.smudgeCanvas.getContext('2d');
    }
    if (this.smudgeCanvas.width !== dim || this.smudgeCanvas.height !== dim) {
      this.smudgeCanvas.width = dim;
      this.smudgeCanvas.height = dim;
    }
    return this.smudgeCtx;
  }

  public beginStroke(
    ctx: CanvasRenderingContext2D,
    brush: BrushPreset,
    color: string,
    size: number,
    opacity: number,
    mode: PaintToolMode,
    startPoint: StrokePoint,
    seed?: number,
  ): void {
    this.ctx = ctx;
    this.brush = brush;
    this.baseSize = Math.max(1, size);
    this.baseOpacity = clamp(opacity, 0.02, 1);
    this.mode = mode;
    this.stamp = getBrushStamp(brush, mode === 'eraser' ? '#000000' : color);
    this.rng = createRng(seed ?? (Date.now() & 0xffffffff));
    this.smoothedPoint = { ...startPoint };
    this.lastStampedPoint = { ...startPoint };
    this.distanceCarry = 0;
    this.totalDistance = 0;

    // Place initial dab for immediate feedback on tap/click
    if (mode !== 'smudge') {
      const startPressure = clamp(startPoint.pressure || 0.65, 0.12, 1);
      const taperMul = brush.taperStart > 0 ? 0.55 : 1;
      this.placeStamp(startPoint.x, startPoint.y, startPressure * taperMul);
    }
  }

  public addPoint(rawPoint: StrokePoint): void {
    if (!this.ctx || !this.brush || !this.smoothedPoint || !this.lastStampedPoint) return;

    const smooth = clamp(this.brush.smoothing, 0, 0.88);
    const alpha = 1 - smooth * 0.82;

    const dxRaw = rawPoint.x - this.smoothedPoint.x;
    const dyRaw = rawPoint.y - this.smoothedPoint.y;
    const dt = Math.max(1, rawPoint.time - this.smoothedPoint.time);
    const velocity = Math.hypot(dxRaw, dyRaw) / dt; // px per ms

    // If pointer doesn't supply real stylus pressure (stays exactly 0.5 or 0), synthesize velocity-based pressure
    let effectivePressure = rawPoint.pressure;
    if (effectivePressure <= 0 || Math.abs(effectivePressure - 0.5) < 0.001) {
      const velFactor = clamp(1 - velocity * 0.24, 0.32, 1);
      effectivePressure = this.smoothedPoint.pressure * 0.65 + velFactor * 0.35;
    }

    const nextPoint: StrokePoint = {
      x: this.smoothedPoint.x + dxRaw * alpha,
      y: this.smoothedPoint.y + dyRaw * alpha,
      pressure: clamp(effectivePressure, 0.08, 1),
      time: rawPoint.time,
    };

    const segDx = nextPoint.x - this.lastStampedPoint.x;
    const segDy = nextPoint.y - this.lastStampedPoint.y;
    const segLen = Math.hypot(segDx, segDy);
    if (segLen < 0.25) {
      this.smoothedPoint = nextPoint;
      return;
    }

    const stepDist = Math.max(0.9, this.baseSize * clamp(this.brush.spacing, 0.04, 0.85));
    let dist = stepDist - this.distanceCarry;

    while (dist <= segLen) {
      const t = dist / segLen;
      const sx = this.lastStampedPoint.x + segDx * t;
      const sy = this.lastStampedPoint.y + segDy * t;
      const sp = this.lastStampedPoint.pressure + (nextPoint.pressure - this.lastStampedPoint.pressure) * t;
      this.totalDistance += stepDist;

      // Start taper ramp over first few diameters
      const taperDist = Math.max(8, this.baseSize * 2.2 * this.brush.taperStart);
      const startTaper =
        this.brush.taperStart > 0 && this.totalDistance < taperDist
          ? 0.35 + 0.65 * (this.totalDistance / taperDist)
          : 1;

      if (this.mode === 'smudge') {
        this.placeSmudgeStamp(
          sx - (segDx / segLen) * Math.min(stepDist * 1.4, this.baseSize * 0.35),
          sy - (segDy / segLen) * Math.min(stepDist * 1.4, this.baseSize * 0.35),
          sx,
          sy,
          sp * startTaper,
        );
      } else {
        this.placeStamp(sx, sy, sp * startTaper);
      }
      dist += stepDist;
    }

    this.distanceCarry = segLen - (dist - stepDist);
    this.lastStampedPoint = nextPoint;
    this.smoothedPoint = nextPoint;
  }

  public endStroke(): void {
    this.ctx = null;
    this.brush = null;
    this.stamp = null;
    this.smoothedPoint = null;
    this.lastStampedPoint = null;
  }

  private placeStamp(x: number, y: number, pressure: number): void {
    if (!this.ctx || !this.brush || !this.stamp) return;
    const b = this.brush;
    const ctx = this.ctx;

    const pSize = 1 - b.pressureSize + b.pressureSize * pressure;
    const pOpacity = 1 - b.pressureOpacity + b.pressureOpacity * pressure;
    const jitterSize = b.sizeJitter > 0 ? 1 - b.sizeJitter * 0.5 + this.rng() * b.sizeJitter : 1;
    const jitterOpacity =
      b.opacityJitter > 0 ? 1 - b.opacityJitter * 0.5 + this.rng() * b.opacityJitter : 1;

    const diameter = Math.max(1.2, this.baseSize * pSize * jitterSize);
    const radius = diameter * 0.5;

    let sx = x;
    let sy = y;
    if (b.scatter > 0) {
      const scatterR = radius * b.scatter * 1.6 * this.rng();
      const scatterA = this.rng() * Math.PI * 2;
      sx += Math.cos(scatterA) * scatterR;
      sy += Math.sin(scatterA) * scatterR;
    }

    const stampAlpha = clamp(this.baseOpacity * b.flow * pOpacity * jitterOpacity, 0.015, 1);

    ctx.save();
    ctx.globalCompositeOperation = this.mode === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = stampAlpha;
    ctx.translate(sx, sy);
    if (b.angleJitter > 0) {
      ctx.rotate(this.rng() * Math.PI * 2 * b.angleJitter);
    }
    ctx.drawImage(this.stamp, -radius, -radius, diameter, diameter);
    ctx.restore();
  }

  private placeSmudgeStamp(
    srcX: number,
    srcY: number,
    dstX: number,
    dstY: number,
    pressure: number,
  ): void {
    if (!this.ctx || !this.brush || !this.stamp) return;
    const b = this.brush;
    const ctx = this.ctx;
    const pSize = 1 - b.pressureSize * 0.5 + b.pressureSize * 0.5 * pressure;
    const diameter = Math.max(6, this.baseSize * pSize);
    const radius = diameter * 0.5;
    const sCtx = this.ensureSmudgeScratch(diameter);
    if (!sCtx || !this.smudgeCanvas) return;

    const dim = this.smudgeCanvas.width;
    sCtx.clearRect(0, 0, dim, dim);
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.globalAlpha = 1;
    // Sample pixels from the paint canvas at the previous position
    sCtx.drawImage(
      ctx.canvas,
      srcX - radius,
      srcY - radius,
      diameter,
      diameter,
      0,
      0,
      dim,
      dim,
    );
    // Mask with the active brush tip shape
    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.drawImage(this.stamp, 0, 0, dim, dim);

    const strength = clamp((b.smudgeStrength ?? 0.65) * this.baseOpacity * (0.45 + 0.55 * pressure), 0.08, 0.92);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = strength;
    ctx.drawImage(this.smudgeCanvas, dstX - radius, dstY - radius, diameter, diameter);
    ctx.restore();
  }
}

/**
 * Renders a crisp, deterministic Procreate-style S-curve stroke preview
 * directly onto a preview canvas using the brush's real procedural engine.
 */
export function renderBrushStrokePreview(
  canvas: HTMLCanvasElement,
  brush: BrushPreset,
  color = '#f4f4f6',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const engine = new BrushStrokeEngine();
  // Normalize preview brush size so tiny 3px pencils and huge 60px sprays both read clearly in the 44px strip
  const previewSize = clamp(brush.defaultSize * 0.62, 5, h * 0.44);
  const padX = Math.max(18, previewSize * 0.85);
  const usableW = Math.max(20, w - padX * 2);
  const midY = h * 0.52;
  const ampY = h * 0.24;

  const steps = 64;
  const seed = brush.id.split('').reduce((acc, c) => acc * 33 + c.charCodeAt(0), 101);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = padX + t * usableW;
    // Graceful S-wave curve
    const y = midY - Math.sin(t * Math.PI * 2) * ampY;
    // Smooth pressure envelope (taper in -> full body -> taper out)
    const env = Math.sin(t * Math.PI);
    const pressure = clamp(0.18 + env * 0.82, 0.14, 1);
    const pt: StrokePoint = { x, y, pressure, time: i * 16 };
    if (i === 0) {
      engine.beginStroke(ctx, brush, color, previewSize, Math.max(0.55, brush.defaultOpacity), 'brush', pt, seed);
    } else {
      engine.addPoint(pt);
    }
  }
  engine.endStroke();
}
