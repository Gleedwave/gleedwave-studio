/**
 * Real client-side neural people & part segmentation for `/photo` using
 * `@mediapipe/tasks-vision` (Apache-2.0):
 * - MediaPipe `ImageSegmenter` (`selfie_multiclass_256x256.tflite`) for
 *   Hair (1), Body-Skin (2), Face-Skin (3), Clothes (4), and Background (0).
 * - MediaPipe `FaceLandmarker` (`face_landmarker.task`) for exact Eyes
 *   contours (left + right, slightly expanded for lashes/lids) and Face oval
 *   refinement on high-contrast/monochrome portraits.
 *
 * Strictly lazy-loaded on first part-mask click. Caches both loaded models and
 * per-photo inference outputs so subsequent part clicks on the same photo are
 * instantaneous. Never falls back to fake geometric blobs.
 */

import type { FaceLandmarker, ImageSegmenter, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  extractGuideImageData,
  floatMaskToAlphaGrid,
  refineMaskWithGuidedFilter,
} from './guidedFilter';

export interface AlphaMaskGrid {
  w: number;
  h: number;
  /** 0..255 alpha values row-major (length = w * h) */
  data: number[];
}

export type PeoplePartMaskKind = 'face' | 'eyes' | 'skin-body' | 'hair' | 'clothes';

export interface PartMaskResult {
  alphaGrid: AlphaMaskGrid | null;
  coverage: number;
  backend: 'GPU' | 'CPU';
  notDetectedMessage?: string;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const SELFIE_MULTICLASS_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Official MediaPipe Face Mesh contour landmark indices
const LEFT_EYE_INDICES = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
];
const RIGHT_EYE_INDICES = [
  362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398,
];
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];

let visionFilesetPromise: Promise<unknown> | null = null;
let segmenterInstance: ImageSegmenter | null = null;
let segmenterDelegate: 'GPU' | 'CPU' = 'GPU';
let segmenterInitPromise: Promise<ImageSegmenter> | null = null;

let landmarkerInstance: FaceLandmarker | null = null;
let landmarkerDelegate: 'GPU' | 'CPU' = 'GPU';
let landmarkerInitPromise: Promise<FaceLandmarker> | null = null;

interface CachedMulticlass {
  photoKey: string;
  width: number;
  height: number;
  /** 6 Float32Array confidence maps (0=bg, 1=hair, 2=body-skin, 3=face-skin, 4=clothes, 5=others) */
  classes: Float32Array[];
  backend: 'GPU' | 'CPU';
}

interface CachedLandmarks {
  photoKey: string;
  faces: NormalizedLandmark[][];
  backend: 'GPU' | 'CPU';
}

let lastMulticlassCache: CachedMulticlass | null = null;
let lastLandmarksCache: CachedLandmarks | null = null;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function isMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Safari/i.test(ua) && !/Chrome|Chromium/i.test(ua));
}

async function getVisionFileset() {
  if (!visionFilesetPromise) {
    visionFilesetPromise = import('@mediapipe/tasks-vision').then(({ FilesetResolver }) =>
      FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL),
    );
  }
  return visionFilesetPromise;
}

async function getImageSegmenter(
  onStatus?: (msg: string) => void,
): Promise<{ segmenter: ImageSegmenter; delegate: 'GPU' | 'CPU' }> {
  if (segmenterInstance) {
    return { segmenter: segmenterInstance, delegate: segmenterDelegate };
  }
  if (!segmenterInitPromise) {
    segmenterInitPromise = (async () => {
      onStatus?.('Loading Face/Body AI...');
      const [{ ImageSegmenter: MpImageSegmenter }, vision] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        getVisionFileset(),
      ]);
      // Prefer GPU delegate, falling back cleanly to CPU
      const preferCpuFirst = isMobileOrSafari() && typeof WebGL2RenderingContext === 'undefined';
      const delegates: ('GPU' | 'CPU')[] = preferCpuFirst ? ['CPU'] : ['GPU', 'CPU'];
      let lastErr: unknown = null;
      for (const delegate of delegates) {
        try {
          const inst = await MpImageSegmenter.createFromOptions(
            vision as Parameters<typeof MpImageSegmenter.createFromOptions>[0],
            {
              baseOptions: {
                modelAssetPath: SELFIE_MULTICLASS_MODEL_URL,
                delegate,
              },
              runningMode: 'IMAGE',
              outputCategoryMask: false,
              outputConfidenceMasks: true,
            },
          );
          segmenterInstance = inst;
          segmenterDelegate = delegate;
          return inst;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('Failed to initialize ImageSegmenter');
    })().catch((err) => {
      segmenterInitPromise = null;
      throw err;
    });
  }
  const segmenter = await segmenterInitPromise;
  return { segmenter, delegate: segmenterDelegate };
}

async function getFaceLandmarker(
  onStatus?: (msg: string) => void,
): Promise<{ landmarker: FaceLandmarker; delegate: 'GPU' | 'CPU' }> {
  if (landmarkerInstance) {
    return { landmarker: landmarkerInstance, delegate: landmarkerDelegate };
  }
  if (!landmarkerInitPromise) {
    landmarkerInitPromise = (async () => {
      onStatus?.('Loading Face Landmark AI...');
      const [{ FaceLandmarker: MpFaceLandmarker }, vision] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        getVisionFileset(),
      ]);
      const preferCpuFirst = isMobileOrSafari() && typeof WebGL2RenderingContext === 'undefined';
      const delegates: ('GPU' | 'CPU')[] = preferCpuFirst ? ['CPU'] : ['GPU', 'CPU'];
      let lastErr: unknown = null;
      for (const delegate of delegates) {
        try {
          const inst = await MpFaceLandmarker.createFromOptions(
            vision as Parameters<typeof MpFaceLandmarker.createFromOptions>[0],
            {
              baseOptions: {
                modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                delegate,
              },
              runningMode: 'IMAGE',
              numFaces: 4,
              minFaceDetectionConfidence: 0.35,
              minFacePresenceConfidence: 0.35,
              outputFaceBlendshapes: false,
              outputFacialTransformationMatrixes: false,
            },
          );
          landmarkerInstance = inst;
          landmarkerDelegate = delegate;
          return inst;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('Failed to initialize FaceLandmarker');
    })().catch((err) => {
      landmarkerInitPromise = null;
      throw err;
    });
  }
  const landmarker = await landmarkerInitPromise;
  return { landmarker, delegate: landmarkerDelegate };
}

/**
 * Draw source image to a clean bounded canvas (safe for iOS/mobile GPU textures).
 */
function prepareInferenceCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  maxEdge = 768,
): HTMLCanvasElement {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const scale = Math.min(1, maxEdge / Math.max(1, natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(source, 0, 0, w, h);
  }
  return c;
}

/**
 * Separable 2-pass box feather on a 0..1 float buffer (2-3px smooth edge).
 */
function featherFloatGrid(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        sum += src[row + kx];
        cnt++;
      }
      tmp[row + x] = sum / Math.max(1, cnt);
    }
  }

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      let cnt = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        sum += tmp[ky * w + x];
        cnt++;
      }
      dst[y * w + x] = sum / Math.max(1, cnt);
    }
  }

  return dst;
}

/**
 * Bilinearly resample a float mask to the target aspect-ratio AlphaMaskGrid with subtle feathering.
 */
function resampleFloatMaskToGrid(
  src: Float32Array,
  srcW: number,
  srcH: number,
  targetAspectW: number,
  targetAspectH: number,
  maxDim = 192,
  featherPx = 2,
): { alphaGrid: AlphaMaskGrid; coverage: number } {
  const scale = Math.min(1, maxDim / Math.max(1, targetAspectW, targetAspectH));
  const dstW = Math.max(32, Math.round(targetAspectW * scale));
  const dstH = Math.max(32, Math.round(targetAspectH * scale));

  const resampled = new Float32Array(dstW * dstH);
  for (let y = 0; y < dstH; y++) {
    const sy = (y / Math.max(1, dstH - 1)) * (srcH - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dstW; x++) {
      const sx = (x / Math.max(1, dstW - 1)) * (srcW - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = sx - x0;
      const v00 = src[y0 * srcW + x0] ?? 0;
      const v10 = src[y0 * srcW + x1] ?? 0;
      const v01 = src[y1 * srcW + x0] ?? 0;
      const v11 = src[y1 * srcW + x1] ?? 0;
      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      // Soft S-curve sharpening around 0.35..0.65 so probability boundaries stay crisp
      const p = top + (bot - top) * fy;
      const crisp = clamp01((p - 0.22) / 0.52);
      resampled[y * dstW + x] = crisp;
    }
  }

  const feathered = featherPx > 0 ? featherFloatGrid(resampled, dstW, dstH, featherPx) : resampled;
  const data = new Array<number>(dstW * dstH);
  let activeCount = 0;
  for (let i = 0; i < dstW * dstH; i++) {
    const val = Math.round(clamp01(feathered[i]) * 255);
    data[i] = val;
    if (val >= 32) activeCount++;
  }
  return {
    alphaGrid: { w: dstW, h: dstH, data },
    coverage: activeCount / Math.max(1, dstW * dstH),
  };
}

/**
 * Run (or reuse cached) MediaPipe `selfie_multiclass_256x256.tflite` segmentation.
 */
async function runMulticlassSegmentation(
  source: HTMLImageElement | HTMLCanvasElement,
  photoKey: string,
  onStatus?: (msg: string) => void,
): Promise<CachedMulticlass> {
  if (lastMulticlassCache && lastMulticlassCache.photoKey === photoKey) {
    return lastMulticlassCache;
  }

  const { segmenter, delegate } = await getImageSegmenter(onStatus);
  onStatus?.('Analyzing person & parts...');
  const inferCanvas = prepareInferenceCanvas(source, isMobileOrSafari() ? 512 : 768);
  const result = segmenter.segment(inferCanvas);
  try {
    const confMasks = result.confidenceMasks ?? [];
    if (confMasks.length < 5) {
      throw new Error('Multiclass segmenter returned fewer than 5 confidence classes');
    }
    const width = confMasks[0].width;
    const height = confMasks[0].height;
    const classes: Float32Array[] = [];
    for (let i = 0; i < confMasks.length; i++) {
      // Copy float buffer before closing MediaPipe MPImage/MPMask
      classes.push(new Float32Array(confMasks[i].getAsFloat32Array()));
    }
    const cached: CachedMulticlass = {
      photoKey,
      width,
      height,
      classes,
      backend: delegate,
    };
    lastMulticlassCache = cached;
    return cached;
  } finally {
    result.close();
    inferCanvas.width = 0;
    inferCanvas.height = 0;
  }
}

/**
 * Run (or reuse cached) MediaPipe `FaceLandmarker` detection.
 */
async function runFaceLandmarks(
  source: HTMLImageElement | HTMLCanvasElement,
  photoKey: string,
  onStatus?: (msg: string) => void,
): Promise<CachedLandmarks> {
  if (lastLandmarksCache && lastLandmarksCache.photoKey === photoKey) {
    return lastLandmarksCache;
  }

  const { landmarker, delegate } = await getFaceLandmarker(onStatus);
  onStatus?.('Detecting facial landmarks...');
  const inferCanvas = prepareInferenceCanvas(source, isMobileOrSafari() ? 512 : 768);
  try {
    const res = landmarker.detect(inferCanvas);
    const faces = (res.faceLandmarks ?? []).map((lms) =>
      lms.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z, visibility: pt.visibility })),
    );
    const cached: CachedLandmarks = {
      photoKey,
      faces,
      backend: delegate,
    };
    lastLandmarksCache = cached;
    return cached;
  } finally {
    inferCanvas.width = 0;
    inferCanvas.height = 0;
  }
}

export interface DetectedFaceRegion {
  /** Normalized bounding box 0..1 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Roll angle in radians from left-to-right eye vector */
  rollRad: number;
  /** Normalized eye centers 0..1 for targeted eye crispness */
  leftEye: { x: number; y: number; r: number };
  rightEye: { x: number; y: number; r: number };
}

/**
 * Reuse the cached MediaPipe FaceLandmarker to return aligned face crop boxes
 * and eye centers for AI Face Recovery (zero duplicate model loads).
 */
export async function detectFaceLandmarksForRecovery(
  source: HTMLImageElement | HTMLCanvasElement,
  photoKey: string,
  onStatus?: (msg: string) => void,
): Promise<{ faces: DetectedFaceRegion[]; backend: 'GPU' | 'CPU' }> {
  const cached = await runFaceLandmarks(source, photoKey, onStatus);
  const faces: DetectedFaceRegion[] = [];

  for (const lms of cached.faces) {
    if (!lms.length) continue;
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (const pt of lms) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const bw = Math.max(0.02, maxX - minX);
    const bh = Math.max(0.02, maxY - minY);
    // Expand box around face oval (include forehead, chin, and ears like GFPGAN/CodeFormer)
    const padX = bw * 0.28;
    const padTop = bh * 0.36;
    const padBottom = bh * 0.22;
    const x0 = Math.max(0, minX - padX);
    const y0 = Math.max(0, minY - padTop);
    const x1 = Math.min(1, maxX + padX);
    const y1 = Math.min(1, maxY + padBottom);

    // Compute eye centers from MediaPipe eye corner landmarks (33/133 = left, 362/263 = right)
    const leA = lms[33] ?? lms[0];
    const leB = lms[133] ?? lms[0];
    const reA = lms[362] ?? lms[0];
    const reB = lms[263] ?? lms[0];
    const leftEyeX = (leA.x + leB.x) * 0.5;
    const leftEyeY = (leA.y + leB.y) * 0.5;
    const rightEyeX = (reA.x + reB.x) * 0.5;
    const rightEyeY = (reA.y + reB.y) * 0.5;
    const leftEyeR = Math.max(0.012, Math.hypot(leB.x - leA.x, leB.y - leA.y) * 0.72);
    const rightEyeR = Math.max(0.012, Math.hypot(reB.x - reA.x, reB.y - reA.y) * 0.72);
    const rollRad = Math.atan2(rightEyeY - leftEyeY, Math.max(1e-4, rightEyeX - leftEyeX));

    faces.push({
      x: x0,
      y: y0,
      w: Math.max(0.02, x1 - x0),
      h: Math.max(0.02, y1 - y0),
      rollRad,
      leftEye: { x: leftEyeX, y: leftEyeY, r: leftEyeR },
      rightEye: { x: rightEyeX, y: rightEyeY, r: rightEyeR },
    });
  }

  return { faces, backend: cached.backend };
}

/**
 * Rasterize polygon contours from normalized FaceLandmarker landmarks into an AlphaMaskGrid.
 */
function rasterizeLandmarkContours(
  faces: NormalizedLandmark[][],
  contourGroups: readonly (readonly number[])[],
  targetAspectW: number,
  targetAspectH: number,
  options: { maxDim?: number; expandPx?: number; featherPx?: number } = {},
): { alphaGrid: AlphaMaskGrid; coverage: number } {
  const maxDim = options.maxDim ?? 192;
  const expandPx = options.expandPx ?? 2;
  const featherPx = options.featherPx ?? 2;
  const scale = Math.min(1, maxDim / Math.max(1, targetAspectW, targetAspectH));
  const w = Math.max(32, Math.round(targetAspectW * scale));
  const h = Math.max(32, Math.round(targetAspectH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const empty = new Array<number>(w * h).fill(0);
  if (!ctx || faces.length === 0) {
    return { alphaGrid: { w, h, data: empty }, coverage: 0 };
  }

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, expandPx * 2);

  for (const landmarks of faces) {
    for (const indices of contourGroups) {
      if (indices.length < 3) continue;
      ctx.beginPath();
      let started = false;
      for (const idx of indices) {
        const pt = landmarks[idx];
        if (!pt) continue;
        const px = pt.x * w;
        const py = pt.y * h;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      if (started) {
        ctx.closePath();
        ctx.fill();
        if (expandPx > 0) ctx.stroke();
      }
    }
  }

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const rawFloat = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    rawFloat[i] = rgba[i * 4 + 3] / 255;
  }

  const feathered = featherPx > 0 ? featherFloatGrid(rawFloat, w, h, featherPx) : rawFloat;
  const data = new Array<number>(w * h);
  let activeCount = 0;
  for (let i = 0; i < w * h; i++) {
    const val = Math.round(clamp01(feathered[i]) * 255);
    data[i] = val;
    if (val >= 24) activeCount++;
  }
  c.width = 0;
  c.height = 0;
  return {
    alphaGrid: { w, h, data },
    coverage: activeCount / Math.max(1, w * h),
  };
}

/**
 * Real neural people & part mask generator (MediaPipe ImageSegmenter + FaceLandmarker).
 * Never synthesizes fake geometric blobs; returns `alphaGrid: null` + crisp message if
 * the requested part is not present in the photo.
 */
export async function detectPeoplePartMask(
  source: HTMLImageElement | HTMLCanvasElement,
  kind: PeoplePartMaskKind,
  photoKey: string,
  onStatus?: (msg: string) => void,
): Promise<PartMaskResult> {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  // 1. Eyes -> MediaPipe FaceLandmarker exact eye contours
  if (kind === 'eyes') {
    onStatus?.('Detecting Eyes...');
    const lm = await runFaceLandmarks(source, photoKey, onStatus);
    if (lm.faces.length === 0) {
      return {
        alphaGrid: null,
        coverage: 0,
        backend: lm.backend,
        notDetectedMessage: 'No eyes found in this photo',
      };
    }
    const { alphaGrid, coverage } = rasterizeLandmarkContours(
      lm.faces,
      [LEFT_EYE_INDICES, RIGHT_EYE_INDICES],
      natW,
      natH,
      { maxDim: 192, expandPx: 2.2, featherPx: 1 },
    );
    if (coverage < 0.0001) {
      return {
        alphaGrid: null,
        coverage: 0,
        backend: lm.backend,
        notDetectedMessage: 'No eyes found in this photo',
      };
    }
    return { alphaGrid, coverage, backend: lm.backend };
  }

  // 2. Hair, Skin / Body, Face, Clothes -> MediaPipe ImageSegmenter (selfie_multiclass_256x256)
  const labelMap: Record<Exclude<PeoplePartMaskKind, 'eyes'>, string> = {
    face: 'Detecting Face...',
    hair: 'Detecting Hair...',
    'skin-body': 'Detecting Skin / Body...',
    clothes: 'Detecting Clothes...',
  };
  onStatus?.(labelMap[kind]);

  const seg = await runMulticlassSegmentation(source, photoKey, onStatus);
  const { width: sw, height: sh, classes } = seg;
  const len = sw * sh;
  const combined = new Float32Array(len);

  if (kind === 'hair') {
    const hair = classes[1];
    for (let i = 0; i < len; i++) combined[i] = hair[i] ?? 0;
  } else if (kind === 'skin-body') {
    const bodySkin = classes[2];
    const faceSkin = classes[3];
    for (let i = 0; i < len; i++) {
      combined[i] = Math.max(bodySkin[i] ?? 0, faceSkin[i] ?? 0);
    }
  } else if (kind === 'face') {
    const faceSkin = classes[3];
    for (let i = 0; i < len; i++) combined[i] = faceSkin[i] ?? 0;
  } else if (kind === 'clothes') {
    const clothes = classes[4];
    for (let i = 0; i < len; i++) combined[i] = clothes[i] ?? 0;
  }

  const guideImg = extractGuideImageData(source, 256);
  let alphaGrid: AlphaMaskGrid;
  let coverage: number;
  if (guideImg) {
    // Snap soft 256×256 neural confidence onto real RGB edges (hair strands, beard, clothing seams)
    const crisp = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      crisp[i] = clamp01((combined[i] - 0.22) / 0.52);
    }
    const radius = kind === 'hair' ? 7 : 5;
    const eps = kind === 'hair' ? 8e-4 : 1.2e-3;
    const refined = refineMaskWithGuidedFilter(crisp, sw, sh, guideImg, radius, eps);
    const converted = floatMaskToAlphaGrid(refined, guideImg.width, guideImg.height);
    alphaGrid = converted.alphaGrid;
    coverage = converted.coverage;
  } else {
    const fallback = resampleFloatMaskToGrid(combined, sw, sh, natW, natH, 192, 2);
    alphaGrid = fallback.alphaGrid;
    coverage = fallback.coverage;
  }

  // Refine Face with FaceLandmarker oval if selfie_multiclass missed a monochrome/B&W portrait
  if (kind === 'face' && coverage < 0.002) {
    try {
      const lm = await runFaceLandmarks(source, photoKey, onStatus);
      if (lm.faces.length > 0) {
        const ovalRes = rasterizeLandmarkContours(
          lm.faces,
          [FACE_OVAL_INDICES],
          natW,
          natH,
          { maxDim: 192, expandPx: 1.5, featherPx: 2 },
        );
        if (ovalRes.coverage >= 0.001) {
          return { alphaGrid: ovalRes.alphaGrid, coverage: ovalRes.coverage, backend: lm.backend };
        }
      }
    } catch {
      // Fall through to not-detected message
    }
  }

  if (coverage < 0.001) {
    const notFoundLabels: Record<Exclude<PeoplePartMaskKind, 'eyes'>, string> = {
      face: 'No face detected in this photo',
      hair: 'No hair detected in this photo',
      'skin-body': 'No person skin/body detected in this photo',
      clothes: 'No clothes detected in this photo',
    };
    return {
      alphaGrid: null,
      coverage: 0,
      backend: seg.backend,
      notDetectedMessage: notFoundLabels[kind],
    };
  }

  return { alphaGrid, coverage, backend: seg.backend };
}

/**
 * Convert an HTMLCanvasElement mask (white RGB or non-zero alpha, e.g. SlimSAM)
 * to a compact AlphaMaskGrid.
 */
export function canvasMaskToAlphaGrid(
  maskCanvas: HTMLCanvasElement,
  maxDim = 192,
): AlphaMaskGrid {
  const srcW = Math.max(1, maskCanvas.width);
  const srcH = Math.max(1, maskCanvas.height);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  const data = new Array<number>(w * h).fill(0);
  if (!ctx) return { w, h, data };

  ctx.drawImage(maskCanvas, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    const a = img[i * 4 + 3];
    const r = img[i * 4];
    data[i] = Math.round(Math.max(0, Math.min(255, (a / 255) * r)));
  }
  tmp.width = 0;
  tmp.height = 0;
  return { w, h, data };
}

/**
 * Convert a mask data URL (from MODNet/BiRefNet Subject or SegFormer-B0 Sky)
 * into a high-res AlphaMaskGrid, optionally inverted (for Background) and
 * edge-snapped via Fast Guided Filter when `guideSource` is provided.
 */
export async function maskDataUrlToAlphaGrid(
  maskDataUrl: string,
  maxDim = 256,
  invert = false,
  guideSource?: HTMLImageElement | HTMLCanvasElement,
): Promise<{ alphaGrid: AlphaMaskGrid; coverage: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode AI mask data URL'));
    el.src = maskDataUrl;
  });

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  const data = new Array<number>(w * h).fill(0);
  if (!ctx) return { alphaGrid: { w, h, data }, coverage: 0 };

  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const rawFloat = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    // alphaMatteToMaskDataUrl encodes matte in alpha channel with white RGB
    const raw = rgba[i * 4 + 3] / 255;
    rawFloat[i] = invert ? 1 - raw : raw;
  }
  tmp.width = 0;
  tmp.height = 0;

  if (guideSource) {
    const guideImg = extractGuideImageData(guideSource, maxDim);
    if (guideImg) {
      const refined = refineMaskWithGuidedFilter(rawFloat, w, h, guideImg, 6, 1.0e-3);
      return floatMaskToAlphaGrid(refined, guideImg.width, guideImg.height);
    }
  }

  return floatMaskToAlphaGrid(rawFloat, w, h);
}

/**
 * Clear per-photo cached inference outputs when switching photos.
 */
export function clearPartMaskPhotoCache(): void {
  lastMulticlassCache = null;
  lastLandmarksCache = null;
}

/**
 * Dispose loaded MediaPipe models & caches on unmount to free GPU/WASM memory.
 */
export function disposePartMaskModels(): void {
  clearPartMaskPhotoCache();
  try {
    segmenterInstance?.close();
  } catch {
    // ignore
  }
  try {
    landmarkerInstance?.close();
  } catch {
    // ignore
  }
  segmenterInstance = null;
  segmenterInitPromise = null;
  landmarkerInstance = null;
  landmarkerInitPromise = null;
}
