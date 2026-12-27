import {
  DEFAULT_ADJUSTMENTS,
  createLayerId,
  type ColorAdjustments,
  type ImageLayer,
  type LayerBlendMode,
  type PhotoDocumentSnapshot,
  type PhotoLayer,
  type PhotoProjectState,
  type ShapeLayer,
  type TextLayer,
} from './types';

export interface PhotoDocumentJSON {
  schema: 'gleedwave.photo.v1';
  version: 3;
  name: string;
  exportedAt: string;
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  adjustments: ColorAdjustments;
  activePresetId: string | null;
}

const VALID_BLEND_MODES = new Set<LayerBlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'soft-light',
  'hard-light',
  'difference',
]);

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeAdjustmentsObject(raw: unknown): Partial<ColorAdjustments> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const a = raw as Record<string, unknown>;
  return {
    exposure: clampNum(a.exposure, 0, -100, 100),
    contrast: clampNum(a.contrast, 0, -100, 100),
    highlights: clampNum(a.highlights, 0, -100, 100),
    shadows: clampNum(a.shadows, 0, -100, 100),
    whites: clampNum(a.whites, 0, -100, 100),
    blacks: clampNum(a.blacks, 0, -100, 100),
    temperature: clampNum(a.temperature, 0, -100, 100),
    tint: clampNum(a.tint, 0, -100, 100),
    vibrance: clampNum(a.vibrance, 0, -100, 100),
    saturation: clampNum(a.saturation, 0, -100, 100),
    clarity: clampNum(a.clarity, 0, -100, 100),
    sharpen: clampNum(a.sharpen, 0, 0, 100),
    sharpenRadius: clampNum(a.sharpenRadius, 1.5, 0.5, 5),
    noiseReduction: clampNum(a.noiseReduction, 0, 0, 100),
    dehaze: clampNum(a.dehaze, 0, -100, 100),
    levelsBlack: clampNum(a.levelsBlack, 0, 0, 240),
    levelsMid: clampNum(a.levelsMid, 1, 0.2, 3),
    levelsWhite: clampNum(a.levelsWhite, 255, 15, 255),
    toneCurve: a.toneCurve as ColorAdjustments['toneCurve'],
    hsl: a.hsl as ColorAdjustments['hsl'],
    blur: clampNum(a.blur, 0, 0, 20),
    motionBlur: clampNum(a.motionBlur, 0, 0, 40),
    glow: clampNum(a.glow, 0, 0, 100),
    duotone: clampNum(a.duotone, 0, 0, 100),
    duotoneDark: typeof a.duotoneDark === 'string' ? a.duotoneDark : '#0f172a',
    duotoneLight: typeof a.duotoneLight === 'string' ? a.duotoneLight : '#38bdf8',
    sepia: clampNum(a.sepia, 0, 0, 100),
    halftone: clampNum(a.halftone, 0, 0, 100),
    pixelate: clampNum(a.pixelate, 0, 0, 100),
    invert: clampNum(a.invert, 0, 0, 100),
    grayscale: clampNum(a.grayscale, 0, 0, 100),
    chromaticAberration: clampNum(a.chromaticAberration, 0, 0, 100),
    vignette: clampNum(a.vignette, 0, -100, 100),
    grain: clampNum(a.grain, 0, 0, 100),
    fade: clampNum(a.fade, 0, 0, 100),
  };
}

function sanitizeLayer(raw: unknown): PhotoLayer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawKind = r.kind === 'raster' ? 'image' : r.kind;
  if (
    rawKind !== 'image' &&
    rawKind !== 'text' &&
    rawKind !== 'shape' &&
    rawKind !== 'adjustment'
  ) {
    return null;
  }

  const base = {
    id: typeof r.id === 'string' && r.id.trim() ? r.id : createLayerId(rawKind),
    name: typeof r.name === 'string' && r.name.trim() ? r.name : 'Layer',
    visible: typeof r.visible === 'boolean' ? r.visible : true,
    locked: typeof r.locked === 'boolean' ? r.locked : false,
    opacity: clampNum(r.opacity, 100, 0, 100),
    blendMode:
      typeof r.blendMode === 'string' && VALID_BLEND_MODES.has(r.blendMode as LayerBlendMode)
        ? (r.blendMode as LayerBlendMode)
        : ('normal' as LayerBlendMode),
    x: clampNum(r.x, 0, -20000, 20000),
    y: clampNum(r.y, 0, -20000, 20000),
    width: clampNum(r.width, 240, 4, 16384),
    height: clampNum(r.height, 160, 4, 16384),
    rotation: clampNum(r.rotation, 0, -3600, 3600),
    flipX: Boolean(r.flipX),
    flipY: Boolean(r.flipY),
    skewX: clampNum(r.skewX, 0, -45, 45),
    skewY: clampNum(r.skewY, 0, -45, 45),
    clippedToBelow: Boolean(r.clippedToBelow),
    shadow:
      r.shadow && typeof r.shadow === 'object'
        ? {
            enabled: Boolean((r.shadow as Record<string, unknown>).enabled),
            color:
              typeof (r.shadow as Record<string, unknown>).color === 'string'
                ? ((r.shadow as Record<string, unknown>).color as string)
                : '#000000',
            blur: clampNum((r.shadow as Record<string, unknown>).blur, 16, 0, 120),
            offsetX: clampNum((r.shadow as Record<string, unknown>).offsetX, 0, -200, 200),
            offsetY: clampNum((r.shadow as Record<string, unknown>).offsetY, 6, -200, 200),
            opacity: clampNum((r.shadow as Record<string, unknown>).opacity, 0.35, 0, 1),
          }
        : undefined,
    mask:
      r.mask && typeof r.mask === 'object'
        ? {
            enabled: Boolean((r.mask as Record<string, unknown>).enabled),
            inverted: Boolean((r.mask as Record<string, unknown>).inverted),
            feather: clampNum((r.mask as Record<string, unknown>).feather, 0, 0, 50),
            maskDataUrl:
              typeof (r.mask as Record<string, unknown>).maskDataUrl === 'string'
                ? ((r.mask as Record<string, unknown>).maskDataUrl as string)
                : null,
            width: clampNum((r.mask as Record<string, unknown>).width, 0, 0, 16384),
            height: clampNum((r.mask as Record<string, unknown>).height, 0, 0, 16384),
          }
        : null,
  };

  if (rawKind === 'adjustment') {
    return {
      ...base,
      kind: 'adjustment',
      adjustments: sanitizeAdjustmentsObject(r.adjustments) ?? {},
      activeLut: null,
    };
  }

  if (rawKind === 'image') {
    const src =
      typeof r.src === 'string'
        ? r.src
        : typeof r.dataUrl === 'string'
          ? r.dataUrl
          : '';
    if (!src) return null;

    const sanitizedAdj = sanitizeAdjustmentsObject(r.adjustments);

    let sanitizedLut: ImageLayer['activeLut'] = null;
    if (r.activeLut && typeof r.activeLut === 'object') {
      const l = r.activeLut as Record<string, unknown>;
      if (typeof l.id === 'string' && typeof l.name === 'string') {
        const rawCube = l.cubeLut as Record<string, unknown> | null | undefined;
        const cubeLut =
          rawCube &&
          typeof rawCube === 'object' &&
          typeof rawCube.size === 'number' &&
          Array.isArray(rawCube.table)
            ? {
                title: typeof rawCube.title === 'string' ? rawCube.title : l.name,
                size: rawCube.size,
                domainMin: (Array.isArray(rawCube.domainMin) && rawCube.domainMin.length === 3
                  ? rawCube.domainMin
                  : [0, 0, 0]) as [number, number, number],
                domainMax: (Array.isArray(rawCube.domainMax) && rawCube.domainMax.length === 3
                  ? rawCube.domainMax
                  : [1, 1, 1]) as [number, number, number],
                table: rawCube.table as number[],
                rawText: typeof rawCube.rawText === 'string' ? rawCube.rawText : '',
              }
            : null;
        sanitizedLut = {
          id: l.id,
          name: l.name,
          intensity: clampNum(l.intensity, 100, 0, 100),
          cubeLut,
        };
      }
    }

    const imgLayer: ImageLayer = {
      ...base,
      kind: 'image',
      src,
      naturalWidth: clampNum(r.naturalWidth ?? r.bitmapWidth, base.width, 1, 16384),
      naturalHeight: clampNum(r.naturalHeight ?? r.bitmapHeight, base.height, 1, 16384),
      adjustments: sanitizedAdj,
      activeLut: sanitizedLut,
      frameMask: typeof r.frameMask === 'string' ? (r.frameMask as ImageLayer['frameMask']) : 'none',
    };
    return imgLayer;
  }

  if (rawKind === 'text') {
    const textLayer: TextLayer = {
      ...base,
      kind: 'text',
      text: typeof r.text === 'string' ? r.text : 'Text Layer',
      fontFamily:
        typeof r.fontFamily === 'string' && r.fontFamily.trim()
          ? r.fontFamily
          : '"Inter", sans-serif',
      fontSize: clampNum(r.fontSize, 48, 8, 600),
      fontWeight: clampNum(r.fontWeight, 700, 100, 900),
      fontStyle: r.fontStyle === 'italic' ? 'italic' : 'normal',
      underline: Boolean(r.underline),
      strikethrough: Boolean(r.strikethrough),
      textTransform:
        r.textTransform === 'uppercase' ||
        r.textTransform === 'lowercase' ||
        r.textTransform === 'capitalize'
          ? r.textTransform
          : 'none',
      color: typeof r.color === 'string' ? r.color : '#ffffff',
      fillType: r.fillType === 'gradient' ? 'gradient' : 'solid',
      gradientColor2: typeof r.gradientColor2 === 'string' ? r.gradientColor2 : '#38bdf8',
      gradientAngle: clampNum(r.gradientAngle, 90, 0, 360),
      align:
        r.align === 'left' || r.align === 'center' || r.align === 'right'
          ? r.align
          : 'left',
      direction:
        r.direction === 'rtl' || r.direction === 'ltr' ? r.direction : 'auto',
      lineHeight: clampNum(r.lineHeight, 1.2, 0.7, 3),
      letterSpacing: clampNum(r.letterSpacing, 0, -10, 40),
      strokeColor: typeof r.strokeColor === 'string' ? r.strokeColor : undefined,
      strokeWidth: clampNum(r.strokeWidth, 0, 0, 40),
      bgEnabled: Boolean(r.bgEnabled),
      bgColor: typeof r.bgColor === 'string' ? r.bgColor : '#0f172a',
      bgPaddingX: clampNum(r.bgPaddingX, 16, 0, 120),
      bgPaddingY: clampNum(r.bgPaddingY, 8, 0, 120),
      bgRadius: clampNum(r.bgRadius, 12, 0, 200),
    };
    return textLayer;
  }

  const shapeKind =
    r.shapeKind === 'rect' ||
    r.shapeKind === 'rounded-rect' ||
    r.shapeKind === 'circle' ||
    r.shapeKind === 'ellipse' ||
    r.shapeKind === 'triangle' ||
    r.shapeKind === 'star' ||
    r.shapeKind === 'line' ||
    r.shapeKind === 'arrow' ||
    r.shapeKind === 'polygon' ||
    r.shapeKind === 'badge'
      ? r.shapeKind
      : 'rounded-rect';

  const shapeLayer: ShapeLayer = {
    ...base,
    kind: 'shape',
    shapeKind,
    fillColor: typeof r.fillColor === 'string' ? r.fillColor : '#3b82f6',
    fillEnabled: typeof r.fillEnabled === 'boolean' ? r.fillEnabled : true,
    strokeColor: typeof r.strokeColor === 'string' ? r.strokeColor : '#ffffff',
    strokeWidth: clampNum(r.strokeWidth, 0, 0, 100),
    cornerRadius: clampNum(r.cornerRadius, 16, 0, 1000),
    sides: clampNum(r.sides, 5, 3, 12),
  };
  return shapeLayer;
}

export function serializePhotoDocument(
  state: PhotoDocumentSnapshot,
  projectName: string,
): string {
  const payload: PhotoDocumentJSON = {
    schema: 'gleedwave.photo.v1',
    version: 3,
    name: projectName.trim() || 'Untitled Photo',
    exportedAt: new Date().toISOString(),
    docWidth: state.docWidth,
    docHeight: state.docHeight,
    backgroundColor: state.backgroundColor,
    transparentBackground: state.transparentBackground,
    layers: state.layers,
    selectedLayerId: state.selectedLayerId,
    adjustments: state.adjustments,
    activePresetId: state.activePresetId,
  };
  return JSON.stringify(payload, null, 2);
}

export function parsePhotoDocumentJSON(rawText: string): {
  name?: string;
  snapshot: PhotoDocumentSnapshot;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Could not parse canvas state.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON file does not contain a valid photo document object.');
  }

  const rec = parsed as Record<string, unknown>;
  if (!Array.isArray(rec.layers)) {
    throw new Error('JSON document is missing a valid "layers" array.');
  }

  const layers = rec.layers
    .map(sanitizeLayer)
    .filter((l): l is PhotoLayer => l !== null);

  const docWidth = Math.round(clampNum(rec.docWidth, 1200, 64, 8192));
  const docHeight = Math.round(clampNum(rec.docHeight, 800, 64, 8192));

  const selectedLayerId =
    typeof rec.selectedLayerId === 'string' &&
    layers.some((l) => l.id === rec.selectedLayerId)
      ? rec.selectedLayerId
      : (layers[layers.length - 1]?.id ?? null);

  const adjustments: ColorAdjustments = {
    ...DEFAULT_ADJUSTMENTS,
    ...(rec.adjustments && typeof rec.adjustments === 'object'
      ? (rec.adjustments as Partial<ColorAdjustments>)
      : {}),
  };

  return {
    name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : undefined,
    snapshot: {
      docWidth,
      docHeight,
      backgroundColor:
        typeof rec.backgroundColor === 'string' && rec.backgroundColor.trim()
          ? rec.backgroundColor
          : '#0f172a',
      transparentBackground: Boolean(rec.transparentBackground),
      layers,
      selectedLayerId,
      adjustments,
      activePresetId:
        typeof rec.activePresetId === 'string' ? rec.activePresetId : null,
    },
  };
}

export function normalizeStoredPhotoProject(
  raw: unknown,
  fallback: PhotoProjectState,
): PhotoProjectState {
  if (!raw || typeof raw !== 'object') return fallback;
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.layers)) return fallback;

  const layers = rec.layers
    .map(sanitizeLayer)
    .filter((l): l is PhotoLayer => l !== null);

  if (layers.length === 0 && rec.version !== 3) return fallback;

  return {
    version: 3,
    docWidth: Math.round(clampNum(rec.docWidth, fallback.docWidth, 64, 8192)),
    docHeight: Math.round(clampNum(rec.docHeight, fallback.docHeight, 64, 8192)),
    backgroundColor:
      typeof rec.backgroundColor === 'string' && rec.backgroundColor.trim()
        ? rec.backgroundColor
        : fallback.backgroundColor,
    transparentBackground:
      typeof rec.transparentBackground === 'boolean'
        ? rec.transparentBackground
        : fallback.transparentBackground,
    layers,
    selectedLayerId:
      typeof rec.selectedLayerId === 'string' &&
      layers.some((l) => l.id === rec.selectedLayerId)
        ? rec.selectedLayerId
        : (layers[layers.length - 1]?.id ?? null),
    adjustments: {
      ...DEFAULT_ADJUSTMENTS,
      ...(rec.adjustments && typeof rec.adjustments === 'object'
        ? (rec.adjustments as Partial<ColorAdjustments>)
        : {}),
    },
    activePresetId:
      typeof rec.activePresetId === 'string' ? rec.activePresetId : null,
    theme: rec.theme === 'light' ? 'light' : 'dark',
    snapEnabled: typeof rec.snapEnabled === 'boolean' ? rec.snapEnabled : true,
    showGrid: typeof rec.showGrid === 'boolean' ? rec.showGrid : false,
    exportQuality: clampNum(rec.exportQuality, 0.92, 0.1, 1),
  };
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function readImageFileToLayer(
  file: File,
  docWidth: number,
  docHeight: number,
): Promise<{ layer: ImageLayer; naturalWidth: number; naturalHeight: number }> {
  return readFileAsDataUrl(file).then(
    (dataUrl) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const nw = Math.max(1, img.naturalWidth || 800);
          const nh = Math.max(1, img.naturalHeight || 600);
          const maxW = docWidth * 0.86;
          const maxH = docHeight * 0.86;
          const scale = Math.min(1, maxW / nw, maxH / nh);
          const w = Math.max(24, Math.round(nw * scale));
          const h = Math.max(24, Math.round(nh * scale));
          const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Image';
          const layer: ImageLayer = {
            id: createLayerId('img'),
            name: cleanName.slice(0, 42),
            kind: 'image',
            visible: true,
            locked: false,
            opacity: 100,
            blendMode: 'normal',
            x: Math.round((docWidth - w) / 2),
            y: Math.round((docHeight - h) / 2),
            width: w,
            height: h,
            rotation: 0,
            flipX: false,
            flipY: false,
            src: dataUrl,
            naturalWidth: nw,
            naturalHeight: nh,
            mask: null,
          };
          resolve({ layer, naturalWidth: nw, naturalHeight: nh });
        };
        img.onerror = () => reject(new Error(`Could not decode image ${file.name}`));
        img.src = dataUrl;
      }),
  );
}
