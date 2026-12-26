import {
  createLayerId,
  type CanvasSizePreset,
  type ImageLayer,
  type PhotoLayer,
  type PhotoTemplatePreset,
  type ShapeLayer,
  type TextLayer,
} from './types';

export const CANVAS_SIZE_PRESETS: CanvasSizePreset[] = [
  { id: 'landscape-hd', label: '1200 × 800', category: 'Editorial', width: 1200, height: 800 },
  { id: 'square-1080', label: '1080 × 1080', category: 'Square', width: 1080, height: 1080 },
  { id: 'portrait-4-5', label: '1080 × 1350', category: 'Portrait 4:5', width: 1080, height: 1350 },
  { id: 'story-9-16', label: '1080 × 1920', category: 'Story 9:16', width: 1080, height: 1920 },
  { id: 'widescreen-16-9', label: '1920 × 1080', category: 'Widescreen', width: 1920, height: 1080 },
  { id: 'poster-a4', label: '1240 × 1754', category: 'Poster', width: 1240, height: 1754 },
];

/**
 * Generates a crisp client-side procedural studio backdrop data URL (zero external network fetches).
 */
export function createProceduralBackdropDataUrl(
  width: number,
  height: number,
  variant: 'sunset-dunes' | 'alpine-dusk' | 'studio-prism' | 'minimal-grid',
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (variant === 'sunset-dunes') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.45, '#1e3a5f');
    sky.addColorStop(0.75, '#f97316');
    sky.addColorStop(1, '#fde68a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const sun = ctx.createRadialGradient(
      width * 0.72,
      height * 0.42,
      8,
      width * 0.72,
      height * 0.42,
      Math.min(width, height) * 0.32,
    );
    sun.addColorStop(0, 'rgba(255, 247, 237, 0.95)');
    sun.addColorStop(0.35, 'rgba(251, 146, 60, 0.55)');
    sun.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, width, height);

    ctx.beginPath();
    ctx.moveTo(0, height * 0.74);
    ctx.bezierCurveTo(
      width * 0.32,
      height * 0.6,
      width * 0.64,
      height * 0.84,
      width,
      height * 0.68,
    );
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = '#1e293b';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, height * 0.84);
    ctx.bezierCurveTo(
      width * 0.38,
      height * 0.74,
      width * 0.7,
      height * 0.92,
      width,
      height * 0.8,
    );
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.fill();
  } else if (variant === 'alpine-dusk') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#020617');
    grad.addColorStop(0.5, '#0f2942');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(
      width * 0.25,
      height * 0.25,
      10,
      width * 0.25,
      height * 0.25,
      Math.max(width, height) * 0.65,
    );
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.48)');
    glow.addColorStop(0.6, 'rgba(99, 102, 241, 0.14)');
    glow.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  } else if (variant === 'studio-prism') {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#f8fafc');
    bg.addColorStop(0.5, '#e2e8f0');
    bg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const orb1 = ctx.createRadialGradient(
      width * 0.22,
      height * 0.26,
      10,
      width * 0.22,
      height * 0.26,
      width * 0.45,
    );
    orb1.addColorStop(0, 'rgba(59, 130, 246, 0.38)');
    orb1.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, width, height);

    const orb2 = ctx.createRadialGradient(
      width * 0.78,
      height * 0.72,
      10,
      width * 0.78,
      height * 0.72,
      width * 0.48,
    );
    orb2.addColorStop(0, 'rgba(236, 72, 153, 0.32)');
    orb2.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  return canvas.toDataURL('image/png');
}

export const PHOTO_TEMPLATES: PhotoTemplatePreset[] = [
  {
    id: 'editorial-horizon',
    name: 'Editorial Horizon',
    category: 'editorial',
    description: '1200 × 800 layered photo frame with serif display headline',
    docWidth: 1200,
    docHeight: 800,
    backgroundColor: '#0f172a',
    swatch: ['#0f172a', '#f97316', '#fde68a'],
    buildLayers: (w, h) => {
      const backdrop: ImageLayer = {
        id: createLayerId('img'),
        name: 'Horizon Backdrop',
        kind: 'image',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 0,
        y: 0,
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        src: createProceduralBackdropDataUrl(w, h, 'sunset-dunes'),
        naturalWidth: w,
        naturalHeight: h,
        mask: null,
      };
      const badge: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Pill Badge',
        kind: 'shape',
        shapeKind: 'rounded-rect',
        visible: true,
        locked: false,
        opacity: 92,
        blendMode: 'normal',
        x: 72,
        y: 68,
        width: 210,
        height: 40,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: '#0f172a',
        fillEnabled: true,
        strokeColor: '#38bdf8',
        strokeWidth: 1.5,
        cornerRadius: 20,
      };
      const tag: TextLayer = {
        id: createLayerId('text'),
        name: 'Issue Tag',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 82,
        y: 78,
        width: 190,
        height: 24,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'GLEEDWAVE STUDIO',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 13,
        fontWeight: 600,
        fontStyle: 'normal',
        color: '#e2e8f0',
        align: 'center',
        lineHeight: 1.2,
        letterSpacing: 1.8,
      };
      const title: TextLayer = {
        id: createLayerId('text'),
        name: 'Headline',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 72,
        y: Math.round(h * 0.56),
        width: 680,
        height: 150,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'Golden Hour\nColor Study',
        fontFamily: '"Playfair Display", Georgia, serif',
        fontSize: 72,
        fontWeight: 700,
        fontStyle: 'normal',
        color: '#ffffff',
        align: 'left',
        lineHeight: 1.05,
        letterSpacing: -1,
        shadow: {
          enabled: true,
          color: '#000000',
          blur: 24,
          offsetX: 0,
          offsetY: 8,
          opacity: 0.45,
        },
      };
      const sub: TextLayer = {
        id: createLayerId('text'),
        name: 'Subtitle',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 88,
        blendMode: 'normal',
        x: 74,
        y: Math.round(h * 0.79),
        width: 540,
        height: 54,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'Drag, resize, rotate, or drop your own photo onto the stage.',
        fontFamily: '"Inter", sans-serif',
        fontSize: 20,
        fontWeight: 400,
        fontStyle: 'normal',
        color: '#e2e8f0',
        align: 'left',
        lineHeight: 1.35,
        letterSpacing: 0,
      };
      return [backdrop, badge, tag, title, sub];
    },
  },
  {
    id: 'product-spotlight',
    name: 'Product Spotlight',
    category: 'product',
    description: '1080 × 1080 clean studio showcase card',
    docWidth: 1080,
    docHeight: 1080,
    backgroundColor: '#f8fafc',
    swatch: ['#f8fafc', '#3b82f6', '#ec4899'],
    buildLayers: (w, h) => {
      const backdrop: ImageLayer = {
        id: createLayerId('img'),
        name: 'Prism Backdrop',
        kind: 'image',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 0,
        y: 0,
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        src: createProceduralBackdropDataUrl(w, h, 'studio-prism'),
        naturalWidth: w,
        naturalHeight: h,
        mask: null,
      };
      const card: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Glass Card',
        kind: 'shape',
        shapeKind: 'rounded-rect',
        visible: true,
        locked: false,
        opacity: 88,
        blendMode: 'normal',
        x: 110,
        y: 120,
        width: w - 220,
        height: h - 240,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: '#ffffff',
        fillEnabled: true,
        strokeColor: '#cbd5e1',
        strokeWidth: 2,
        cornerRadius: 36,
        shadow: {
          enabled: true,
          color: '#0f172a',
          blur: 40,
          offsetX: 0,
          offsetY: 18,
          opacity: 0.14,
        },
      };
      const accent: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Accent Circle',
        kind: 'shape',
        shapeKind: 'ellipse',
        visible: true,
        locked: false,
        opacity: 95,
        blendMode: 'normal',
        x: Math.round(w / 2 - 150),
        y: 230,
        width: 300,
        height: 300,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: '#2563eb',
        fillEnabled: true,
        strokeColor: '#93c5fd',
        strokeWidth: 6,
        cornerRadius: 0,
      };
      const title: TextLayer = {
        id: createLayerId('text'),
        name: 'Product Title',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 160,
        y: 600,
        width: w - 320,
        height: 110,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'PURE STUDIO EDITION',
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 54,
        fontWeight: 700,
        fontStyle: 'normal',
        color: '#0f172a',
        align: 'center',
        lineHeight: 1.1,
        letterSpacing: -1.2,
      };
      const sub: TextLayer = {
        id: createLayerId('text'),
        name: 'Caption',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 78,
        blendMode: 'normal',
        x: 200,
        y: 740,
        width: w - 400,
        height: 60,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'Drop your product photo here and align with snap guides',
        fontFamily: '"Inter", sans-serif',
        fontSize: 24,
        fontWeight: 500,
        fontStyle: 'normal',
        color: '#475569',
        align: 'center',
        lineHeight: 1.35,
        letterSpacing: 0,
      };
      return [backdrop, card, accent, title, sub];
    },
  },
  {
    id: 'midnight-poster',
    name: 'Midnight Poster',
    category: 'poster',
    description: '1080 × 1350 bold vertical typography poster',
    docWidth: 1080,
    docHeight: 1350,
    backgroundColor: '#020617',
    swatch: ['#020617', '#1d4ed8', '#38bdf8'],
    buildLayers: (w, h) => {
      const backdrop: ImageLayer = {
        id: createLayerId('img'),
        name: 'Alpine Dusk',
        kind: 'image',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 0,
        y: 0,
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        src: createProceduralBackdropDataUrl(w, h, 'alpine-dusk'),
        naturalWidth: w,
        naturalHeight: h,
        mask: null,
      };
      const frame: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Border Frame',
        kind: 'shape',
        shapeKind: 'rect',
        visible: true,
        locked: false,
        opacity: 40,
        blendMode: 'normal',
        x: 48,
        y: 48,
        width: w - 96,
        height: h - 96,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: '#000000',
        fillEnabled: false,
        strokeColor: '#93c5fd',
        strokeWidth: 2,
        cornerRadius: 0,
      };
      const headline: TextLayer = {
        id: createLayerId('text'),
        name: 'Display Title',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 84,
        y: 160,
        width: w - 168,
        height: 290,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'MIDNIGHT\nSESSIONS',
        fontFamily: '"Bebas Neue", sans-serif',
        fontSize: 148,
        fontWeight: 700,
        fontStyle: 'normal',
        color: '#f8fafc',
        align: 'left',
        lineHeight: 0.94,
        letterSpacing: 4,
      };
      const star: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Star Accent',
        kind: 'shape',
        shapeKind: 'star',
        visible: true,
        locked: false,
        opacity: 90,
        blendMode: 'normal',
        x: w - 210,
        y: h - 240,
        width: 110,
        height: 110,
        rotation: 12,
        flipX: false,
        flipY: false,
        fillColor: '#38bdf8',
        fillEnabled: true,
        strokeColor: '#ffffff',
        strokeWidth: 0,
        cornerRadius: 0,
        sides: 5,
      };
      return [backdrop, frame, headline, star];
    },
  },
  {
    id: 'social-story',
    name: 'Creator Story',
    category: 'social',
    description: '1080 × 1920 vertical story with technical grid',
    docWidth: 1080,
    docHeight: 1920,
    backgroundColor: '#0b1120',
    swatch: ['#0b1120', '#2563eb', '#f8fafc'],
    buildLayers: (w, h) => {
      const bg: ImageLayer = {
        id: createLayerId('img'),
        name: 'Studio Grid',
        kind: 'image',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 0,
        y: 0,
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        src: createProceduralBackdropDataUrl(w, h, 'minimal-grid'),
        naturalWidth: w,
        naturalHeight: h,
        mask: null,
      };
      const block: ShapeLayer = {
        id: createLayerId('shape'),
        name: 'Photo Placeholder',
        kind: 'shape',
        shapeKind: 'rounded-rect',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 90,
        y: 260,
        width: w - 180,
        height: 980,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: '#1e293b',
        fillEnabled: true,
        strokeColor: '#3b82f6',
        strokeWidth: 3,
        cornerRadius: 32,
      };
      const title: TextLayer = {
        id: createLayerId('text'),
        name: 'Story Headline',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: 90,
        y: 1320,
        width: w - 180,
        height: 180,
        rotation: 0,
        flipX: false,
        flipY: false,
        text: 'Behind the Lens',
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 78,
        fontWeight: 700,
        fontStyle: 'normal',
        color: '#f8fafc',
        align: 'center',
        lineHeight: 1.1,
        letterSpacing: -1.5,
      };
      return [bg, block, title];
    },
  },
  {
    id: 'blank-studio',
    name: 'Blank Canvas',
    category: 'blank',
    description: '1200 × 800 clean transparent canvas',
    docWidth: 1200,
    docHeight: 800,
    backgroundColor: '#ffffff',
    transparentBackground: true,
    swatch: ['#ffffff', '#e2e8f0', '#94a3b8'],
    buildLayers: () => [],
  },
];

export function createDefaultPhotoLayers(): {
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  layers: PhotoLayer[];
  selectedLayerId: string | null;
} {
  const starter = PHOTO_TEMPLATES[0];
  const layers = starter.buildLayers(starter.docWidth, starter.docHeight);
  return {
    docWidth: starter.docWidth,
    docHeight: starter.docHeight,
    backgroundColor: starter.backgroundColor,
    transparentBackground: Boolean(starter.transparentBackground),
    layers,
    selectedLayerId: layers[layers.length - 1]?.id ?? null,
  };
}
