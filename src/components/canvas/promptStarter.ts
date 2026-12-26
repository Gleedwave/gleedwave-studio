import {
  DEFAULT_FILTERS,
  FONT_OPTIONS,
  createId,
  type CanvasDocument,
  type CanvasLayer,
  type PageBackground,
  type UploadedAsset,
} from './types';
import type { ActiveBrainContext } from '../../utils/brainStore';

const SANS = FONT_OPTIONS[0].family;
const GEO = FONT_OPTIONS[1].family;
const SERIF = FONT_OPTIONS[3].family;
const DISPLAY = FONT_OPTIONS[5].family;
const MONO = FONT_OPTIONS[7].family;

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Creates a clean blank canvas project at the requested pixel dimensions.
 */
export function createBlankCanvasDocument(
  width: number,
  height: number,
  pageName = 'Page 1',
): CanvasDocument {
  const pageId = createId('page');
  return {
    schemaVersion: 2,
    activePageId: pageId,
    pages: [
      {
        id: pageId,
        name: pageName,
        width: Math.max(120, Math.min(4096, Math.round(width))),
        height: Math.max(120, Math.min(4096, Math.round(height))),
        background: {
          mode: 'solid',
          colorA: '#ffffff',
          colorB: '#f1f5f9',
          angle: 135,
          texture: 'none',
          textureOpacity: 0.14,
        },
        layers: [],
      },
    ],
  };
}

/**
 * Creates a ready-to-edit canvas project centered around an uploaded local image/SVG.
 */
export function createDocumentFromUploadedAsset(asset: UploadedAsset): CanvasDocument {
  const pageId = createId('page');
  const maxSide = 1440;
  const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;
  let pageW = 1080;
  let pageH = 1080;
  if (ratio > 1.3) {
    pageW = Math.min(maxSide, Math.max(1280, asset.width));
    pageH = Math.round(pageW / ratio);
  } else if (ratio < 0.78) {
    pageH = Math.min(maxSide, Math.max(1350, asset.height));
    pageW = Math.round(pageH * ratio);
  }

  const pad = Math.round(Math.min(pageW, pageH) * 0.08);
  const availW = pageW - pad * 2;
  const availH = pageH - pad * 2;
  const imgScale = Math.min(availW / Math.max(1, asset.width), availH / Math.max(1, asset.height));
  const w = Math.max(120, Math.round(asset.width * imgScale));
  const h = Math.max(120, Math.round(asset.height * imgScale));

  const isVideo =
    asset.mediaType === 'video' || asset.mimeType.startsWith('video/');

  const mediaLayer: CanvasLayer = isVideo
    ? {
        id: createId('vid'),
        kind: 'video',
        name: asset.name.replace(/\.[^.]+$/, '') || 'Uploaded Video',
        x: Math.round((pageW - w) / 2),
        y: Math.round((pageH - h) / 2),
        w,
        h,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        src: asset.dataUrl,
        assetId: asset.id,
        fit: 'cover',
        radius: 12,
        flipH: false,
        flipV: false,
        filters: { ...DEFAULT_FILTERS },
        muted: false,
        loop: true,
        poster: asset.posterDataUrl,
        durationSec: asset.durationSec,
      }
    : {
        id: createId('img'),
        kind: 'image',
        name: asset.name.replace(/\.[^.]+$/, '') || 'Uploaded Image',
        x: Math.round((pageW - w) / 2),
        y: Math.round((pageH - h) / 2),
        w,
        h,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        src: asset.dataUrl,
        assetId: asset.id,
        fit: 'contain',
        radius: 12,
        flipH: false,
        flipV: false,
        filters: { ...DEFAULT_FILTERS },
      };

  return {
    schemaVersion: 2,
    activePageId: pageId,
    pages: [
      {
        id: pageId,
        name: 'Page 1',
        width: pageW,
        height: pageH,
        background: {
          mode: 'solid',
          colorA: '#ffffff',
          colorB: '#f8fafc',
          angle: 135,
          texture: 'none',
          textureOpacity: 0.14,
        },
        layers: [mediaLayer],
      },
    ],
  };
}

/**
 * Generates an editable multi-layer CanvasDocument tailored to a freeform user
 * idea prompt (dimensions, palette, typography, and accent geometry).
 */
export function createDocumentFromPrompt(
  rawPrompt: string,
  brainContext?: ActiveBrainContext,
): {
  title: string;
  document: CanvasDocument;
} {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  // 1. Infer format dimensions
  let width = 1080;
  let height = 1080;
  let formatTag = 'SOCIAL POST · 1:1';

  if (/(youtube|thumbnail|thumb|video cover)/.test(lower)) {
    width = 1280;
    height = 720;
    formatTag = 'YOUTUBE THUMBNAIL · 16:9';
  } else if (/(story|reel|tiktok|vertical|shorts)/.test(lower)) {
    width = 1080;
    height = 1920;
    formatTag = 'STORY & REEL · 9:16';
  } else if (/(deck|slide|pitch|presentation|keynote)/.test(lower)) {
    width = 1920;
    height = 1080;
    formatTag = 'PRESENTATION · 16:9';
  } else if (/(poster|flyer|event|concert|a4|print|menu|invite)/.test(lower)) {
    width = 1200;
    height = 1600;
    formatTag = 'EVENT POSTER · 3:4';
  } else if (/(banner|header|linkedin|twitter|x )/.test(lower)) {
    width = 1500;
    height = 500;
    formatTag = 'HEADER BANNER · 3:1';
  } else if (/(portrait|carousel)/.test(lower)) {
    width = 1080;
    height = 1350;
    formatTag = 'PORTRAIT POST · 4:5';
  }

  // 2. Infer palette & typography mood
  const isPromo = /(sale|discount|off|promo|offer|deal|flash|black friday)/.test(lower);
  const isQuote = /(quote|minimal|editorial|journal|book|poem|wedding|luxury)/.test(lower);
  const isEco = /(eco|nature|green|plant|organic|coffee|cafe|wellness|yoga)/.test(lower);
  const isDark =
    !isQuote &&
    !isEco &&
    /(tech|ai|launch|saas|gaming|night|music|concert|dark|startup|cyber|code|dev)/.test(lower);

  let background: PageBackground;
  let ink = '#0f172a';
  let subInk = '#475569';
  let accent = '#2563eb';
  let pillBg = '#2563eb';
  let pillInk = '#ffffff';
  let headingFont = SANS;

  if (brainContext && !isPromo && !isEco) {
    const surfaceDark = hexLuminance(brainContext.surfaceColor) < 0.42;
    background = {
      mode: 'linear',
      colorA: brainContext.surfaceColor,
      colorB: surfaceDark ? brainContext.secondaryColor : '#f1f5f9',
      angle: 140,
      texture: surfaceDark ? 'dots' : 'mesh',
      textureOpacity: 0.13,
    };
    ink = surfaceDark ? '#f8fafc' : '#0f172a';
    subInk = surfaceDark ? '#cbd5e1' : '#475569';
    accent = brainContext.accentColor;
    pillBg = brainContext.primaryColor;
    pillInk = '#ffffff';
    headingFont =
      brainContext.headingStyle === 'serif'
        ? SERIF
        : brainContext.headingStyle === 'geometric'
          ? GEO
          : brainContext.headingStyle === 'display'
            ? DISPLAY
            : SANS;
  } else if (isDark) {
    background = {
      mode: 'linear',
      colorA: '#0b1120',
      colorB: '#1e3a8a',
      angle: 140,
      texture: 'dots',
      textureOpacity: 0.14,
    };
    ink = '#ffffff';
    subInk = '#cbd5e1';
    accent = '#38bdf8';
    pillBg = '#2563eb';
    pillInk = '#e0f2fe';
    headingFont = GEO;
  } else if (isPromo) {
    background = {
      mode: 'linear',
      colorA: '#fff7ed',
      colorB: '#fed7aa',
      angle: 145,
      texture: 'dots',
      textureOpacity: 0.14,
    };
    ink = '#1c1917';
    subInk = '#7c2d12';
    accent = '#ea580c';
    pillBg = '#ea580c';
    pillInk = '#ffffff';
    headingFont = DISPLAY;
  } else if (isQuote) {
    background = {
      mode: 'linear',
      colorA: '#faf7f2',
      colorB: '#efe8db',
      angle: 165,
      texture: 'paper',
      textureOpacity: 0.15,
    };
    ink = '#1c1917';
    subInk = '#57534e';
    accent = '#b45309';
    pillBg = '#1c1917';
    pillInk = '#faf7f2';
    headingFont = SERIF;
  } else if (isEco) {
    background = {
      mode: 'linear',
      colorA: '#f0fdf4',
      colorB: '#d1fae5',
      angle: 145,
      texture: 'paper',
      textureOpacity: 0.12,
    };
    ink = '#064e3b';
    subInk = '#047857';
    accent = '#059669';
    pillBg = '#064e3b';
    pillInk = '#ecfdf5';
    headingFont = SERIF;
  } else {
    background = {
      mode: 'linear',
      colorA: '#ffffff',
      colorB: '#e0f2fe',
      angle: 140,
      texture: 'mesh',
      textureOpacity: 0.14,
    };
    ink = '#0f172a';
    subInk = '#475569';
    accent = '#2563eb';
    pillBg = '#0f172a';
    pillInk = '#ffffff';
    headingFont = SANS;
  }

  // 3. Shape clean headline copy from the user's prompt
  const cleanedTopic = prompt
    .replace(/^(create|make|design|build|generate)\s+(a|an|me a|me an)?\s*/i, '')
    .trim();
  const titleWords = (cleanedTopic || 'New Studio Design')
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');
  const headline = titleWords.charAt(0).toUpperCase() + titleWords.slice(1);
  const projectTitle = headline.slice(0, 38);

  const marginX = Math.round(width * 0.085);
  const contentW = Math.round(width - marginX * 2);
  const isWide = width > height * 1.4;
  const headingSize = isWide
    ? Math.round(height * 0.13)
    : Math.round(Math.min(width, height) * 0.086);
  const subSize = Math.max(22, Math.round(headingSize * 0.34));
  const pillSize = Math.max(16, Math.round(headingSize * 0.24));

  const layers: CanvasLayer[] = [
    {
      id: createId('shape'),
      kind: 'shape',
      shapeType: 'circle',
      name: 'Accent Halo',
      x: Math.round(width * 0.62),
      y: Math.round(-height * 0.14),
      w: Math.round(Math.min(width, height) * 0.66),
      h: Math.round(Math.min(width, height) * 0.66),
      rotation: 0,
      opacity: isDark ? 0.2 : 0.16,
      visible: true,
      locked: false,
      fill: accent,
    },
    {
      id: createId('shape'),
      kind: 'shape',
      shapeType: 'line',
      name: 'Accent Rule',
      x: marginX,
      y: Math.round(height * 0.77),
      w: Math.round(contentW * 0.26),
      h: 12,
      rotation: 0,
      opacity: 0.9,
      visible: true,
      locked: false,
      fill: accent,
      stroke: accent,
      strokeWidth: 6,
    },
    {
      id: createId('txt'),
      kind: 'text',
      name: 'Category Pill',
      x: marginX,
      y: Math.round(height * 0.12),
      w: Math.min(contentW, Math.round(pillSize * 16.5)),
      h: Math.round(pillSize * 2.3),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: formatTag,
      fontFamily: MONO,
      fontSize: pillSize,
      fontWeight: 700,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.2,
      letterSpacing: 1.8,
      color: pillInk,
      textBgEnabled: true,
      textBgColor: pillBg,
      textBgRadius: 999,
      textBgPaddingX: 20,
      textBgPaddingY: 10,
    },
    {
      id: createId('txt'),
      kind: 'text',
      name: 'Main Headline',
      x: marginX,
      y: Math.round(height * 0.27),
      w: Math.round(contentW * (isWide ? 0.78 : 0.96)),
      h: Math.round(height * 0.36),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: headline,
      fontFamily: headingFont,
      fontSize: headingSize,
      fontWeight: 800,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.08,
      letterSpacing: -1.8,
      color: ink,
    },
    {
      id: createId('txt'),
      kind: 'text',
      name: 'Supporting Copy',
      x: marginX,
      y: Math.round(height * 0.64),
      w: Math.round(contentW * 0.8),
      h: Math.round(subSize * 3.1),
      rotation: 0,
      opacity: 0.92,
      visible: true,
      locked: false,
      text: 'Click any layer to customize typography, colors, icons, or layout.',
      fontFamily: SANS,
      fontSize: subSize,
      fontWeight: 500,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.35,
      letterSpacing: -0.2,
      color: subInk,
    },
    {
      id: createId('txt'),
      kind: 'text',
      name: 'Footer Credit',
      x: marginX,
      y: Math.round(height * 0.84),
      w: contentW,
      h: Math.round(pillSize * 2),
      rotation: 0,
      opacity: 0.74,
      visible: true,
      locked: false,
      text: 'STUDIO.GLEEDWAVE.AI  ·  GLEEDWAVE DESIGN',
      fontFamily: MONO,
      fontSize: Math.max(15, Math.round(pillSize * 0.92)),
      fontWeight: 600,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 2.2,
      color: subInk,
    },
  ];

  const pageId = createId('page');
  return {
    title: projectTitle,
    document: {
      schemaVersion: 2,
      activePageId: pageId,
      pages: [
        {
          id: pageId,
          name: 'Page 1',
          width,
          height,
          background,
          layers,
        },
      ],
    },
  };
}
