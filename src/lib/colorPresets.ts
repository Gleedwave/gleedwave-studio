import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_ADJUSTMENTS,
  type ColorAdjustments,
} from '../components/photo/types';
import {
  DEFAULT_COLOR_GRADE,
  type ClipColorGrade,
  type ColorWheelValue,
} from '../cut/types';

export interface CubeLutData {
  title: string;
  size: number; // e.g. 17 or 33
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Flattened RGB triplets in standard .cube order (r fastest, then g, then b) */
  table: number[];
  /** Raw .cube file text for ffmpeg.wasm lut3d export */
  rawText: string;
}

export interface SharedColorPreset {
  id: string;
  name: string;
  category:
    | 'portrait'
    | 'landscape'
    | 'cinematic'
    | 'editorial'
    | 'film'
    | 'street'
    | 'bw'
    | 'custom'
    | 'lut';
  /** Optional custom group/folder name for user-saved presets (defaults to "My Presets") */
  group?: string;
  description: string;
  swatch: [string, string, string];
  isBuiltIn?: boolean;
  photoAdjustments: Partial<ColorAdjustments>;
  cutGrade: Partial<ClipColorGrade>;
  cubeLut?: CubeLutData;
  createdAt?: number;
}

const PRESETS_STORAGE_KEY = 'gleedwave_studio_color_presets_v1';
const PRESETS_CHANGED_EVENT = 'gleedwave:color-presets-changed';

export const BUILTIN_COLOR_PRESETS: SharedColorPreset[] = [
  {
    id: 'clean-natural',
    name: 'Clean Natural',
    category: 'editorial',
    description: 'Balanced Rec.709 clarity & natural skin tones',
    swatch: ['#e0f2fe', '#93c5fd', '#1e293b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 6,
      contrast: 10,
      highlights: -10,
      shadows: 14,
      whites: 8,
      blacks: -4,
      temperature: 4,
      tint: 0,
      vibrance: 14,
      saturation: 4,
      clarity: 12,
      vignette: 8,
    },
    cutGrade: {
      exposure: 0.08,
      contrast: 108,
      saturation: 108,
      highlights: -8,
      shadows: 12,
      temperature: 6,
      vignette: 8,
    },
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    category: 'film',
    description: 'Soft Kodak-inspired warm highlights & lifted blacks',
    swatch: ['#fde68a', '#f59e0b', '#78350f'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 8,
      contrast: 14,
      highlights: -18,
      shadows: 18,
      whites: 6,
      blacks: 10,
      temperature: 26,
      tint: 8,
      vibrance: 12,
      saturation: -6,
      clarity: 6,
      vignette: 22,
      grain: 20,
      fade: 16,
    },
    cutGrade: {
      lift: { r: 0.06, g: 0.03, b: -0.05, y: 0.04 },
      gain: { r: 0.14, g: 0.06, b: -0.1, y: 0.04 },
      exposure: 0.12,
      contrast: 106,
      saturation: 96,
      temperature: 34,
      tint: 8,
      vignette: 22,
    },
  },
  {
    id: 'teal-orange',
    name: 'Teal & Orange',
    category: 'cinematic',
    description: 'Blockbuster warm skin tones against cool teal shadows',
    swatch: ['#fb923c', '#0d9488', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 2,
      contrast: 24,
      highlights: -14,
      shadows: 8,
      blacks: -12,
      temperature: 14,
      tint: -10,
      vibrance: 22,
      saturation: 12,
      clarity: 18,
      vignette: 28,
    },
    cutGrade: {
      lift: { r: -0.25, g: 0.05, b: 0.3, y: -0.04 },
      gamma: { r: 0.06, g: 0, b: -0.04, y: 0 },
      gain: { r: 0.28, g: 0.08, b: -0.22, y: 0.05 },
      contrast: 116,
      saturation: 116,
      vignette: 26,
    },
  },
  {
    id: 'moody-matte',
    name: 'Moody Matte',
    category: 'cinematic',
    description: 'Deep desaturated shadows with velvety matte fade',
    swatch: ['#475569', '#1e293b', '#020617'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -14,
      contrast: 24,
      highlights: -26,
      shadows: -10,
      whites: -10,
      blacks: -16,
      temperature: -10,
      tint: -4,
      vibrance: -14,
      saturation: -22,
      clarity: 22,
      vignette: 40,
      grain: 14,
      fade: 24,
    },
    cutGrade: {
      lift: { r: -0.05, g: 0.01, b: 0.09, y: -0.06 },
      gamma: { r: -0.03, g: -0.02, b: 0.04, y: -0.08 },
      exposure: -0.24,
      contrast: 118,
      saturation: 74,
      temperature: -14,
      vignette: 38,
    },
  },
  {
    id: 'vintage-90s',
    name: 'Vintage 90s',
    category: 'film',
    description: 'Nostalgic consumer 35mm green-warm cast & soft grain',
    swatch: ['#a7f3d0', '#f59e0b', '#451a03'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 8,
      highlights: -20,
      shadows: 24,
      temperature: 18,
      tint: -14,
      vibrance: -8,
      saturation: -12,
      clarity: -8,
      vignette: 26,
      grain: 28,
      fade: 28,
    },
    cutGrade: {
      lift: { r: 0.04, g: 0.1, b: -0.02, y: 0.08 },
      gamma: { r: 0.08, g: 0.05, b: -0.08, y: 0.02 },
      contrast: 96,
      saturation: 84,
      temperature: 22,
      tint: -16,
      vignette: 26,
    },
  },
  {
    id: 'crisp-bw',
    name: 'Crisp B&W',
    category: 'bw',
    description: 'High-contrast monochrome with deep blacks & silver whites',
    swatch: ['#f8fafc', '#64748b', '#09090b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 46,
      highlights: 12,
      shadows: -16,
      whites: 22,
      blacks: -24,
      saturation: -100,
      clarity: 32,
      vignette: 28,
      grain: 16,
      fade: 4,
    },
    cutGrade: {
      lift: { r: 0, g: 0, b: 0, y: -0.1 },
      gain: { r: 0, g: 0, b: 0, y: 0.14 },
      contrast: 134,
      saturation: 0,
      vignette: 34,
    },
  },
  {
    id: 'soft-pastel',
    name: 'Soft Pastel',
    category: 'editorial',
    description: 'Airy lifted shadows & gentle blush highlights',
    swatch: ['#fce7f3', '#bae6fd', '#cbd5e1'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 16,
      contrast: -12,
      highlights: -10,
      shadows: 28,
      whites: 10,
      temperature: 10,
      tint: 14,
      vibrance: 8,
      saturation: -14,
      clarity: -10,
      fade: 20,
    },
    cutGrade: {
      lift: { r: 0.08, g: 0.05, b: 0.09, y: 0.12 },
      exposure: 0.25,
      contrast: 90,
      saturation: 86,
      temperature: 12,
      tint: 16,
      vignette: 4,
    },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    category: 'film',
    description: 'Sun-drenched amber glow with rich sunset contrast',
    swatch: ['#fef08a', '#fb923c', '#9a3412'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 10,
      contrast: 14,
      highlights: -8,
      shadows: 14,
      temperature: 42,
      tint: 10,
      vibrance: 24,
      saturation: 14,
      clarity: 8,
      vignette: 18,
    },
    cutGrade: {
      gain: { r: 0.24, g: 0.1, b: -0.18, y: 0.06 },
      exposure: 0.16,
      contrast: 108,
      saturation: 120,
      temperature: 44,
      tint: 10,
      vignette: 18,
    },
  },
  {
    id: 'cyber-cool',
    name: 'Cyber Cool',
    category: 'cinematic',
    description: 'Electric cyan-indigo night grade with punchy contrast',
    swatch: ['#22d3ee', '#3b82f6', '#1e1b4b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -4,
      contrast: 26,
      highlights: -12,
      shadows: 10,
      blacks: -14,
      temperature: -30,
      tint: 12,
      vibrance: 26,
      saturation: 8,
      clarity: 22,
      vignette: 34,
    },
    cutGrade: {
      lift: { r: -0.18, g: -0.02, b: 0.28, y: -0.04 },
      gain: { r: -0.06, g: 0.12, b: 0.24, y: 0.04 },
      contrast: 122,
      saturation: 118,
      temperature: -36,
      tint: 14,
      vignette: 32,
    },
  },
  {
    id: 'editorial-hc',
    name: 'Editorial High-Contrast',
    category: 'editorial',
    description: 'Magazine-ready crisp micro-contrast & punchy whites',
    swatch: ['#ffffff', '#38bdf8', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 36,
      highlights: 10,
      shadows: -14,
      whites: 18,
      blacks: -20,
      temperature: -4,
      vibrance: 16,
      saturation: 6,
      clarity: 30,
      vignette: 16,
    },
    cutGrade: {
      lift: { r: 0, g: 0, b: 0, y: -0.08 },
      gain: { r: 0.04, g: 0.04, b: 0.04, y: 0.1 },
      contrast: 128,
      saturation: 110,
      highlights: 12,
      shadows: -14,
      vignette: 16,
    },
  },
  {
    id: 'faded-cine',
    name: 'Faded Cine',
    category: 'film',
    description: 'Indie A24-style muted greens, low contrast & soft roll-off',
    swatch: ['#d1fae5', '#64748b', '#1f2937'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -2,
      contrast: 6,
      highlights: -24,
      shadows: 22,
      temperature: -8,
      tint: -12,
      vibrance: -12,
      saturation: -20,
      clarity: 4,
      vignette: 20,
      grain: 18,
      fade: 30,
    },
    cutGrade: {
      lift: { r: -0.06, g: 0.06, b: 0.02, y: 0.08 },
      contrast: 96,
      saturation: 76,
      temperature: -10,
      tint: -14,
      vignette: 20,
    },
  },
  // ── Portrait ────────────────────────────────────────────────────────────────
  {
    id: 'portrait-clean-skin',
    name: 'Clean Skin',
    category: 'portrait',
    description: 'Soft skin-friendly contrast with gentle highlight roll-off',
    swatch: ['#fef2f2', '#fca5a5', '#7c2d12'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 8,
      contrast: -4,
      highlights: -14,
      shadows: 18,
      whites: 6,
      blacks: -2,
      temperature: 6,
      tint: 4,
      vibrance: 10,
      saturation: -6,
      texture: -10,
      clarity: -6,
      vignette: 8,
    },
    cutGrade: {
      exposure: 0.1,
      contrast: 98,
      saturation: 96,
      highlights: -12,
      shadows: 16,
      temperature: 6,
      tint: 4,
      vignette: 8,
    },
  },
  {
    id: 'portrait-soft-glow',
    name: 'Soft Glow',
    category: 'portrait',
    description: 'Luminous dreamy bloom with airy shadows and warm midtones',
    swatch: ['#fffbeb', '#fde68a', '#92400e'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 14,
      contrast: -10,
      highlights: -8,
      shadows: 24,
      whites: 10,
      temperature: 12,
      tint: 8,
      vibrance: 12,
      saturation: -4,
      clarity: -16,
      glow: 22,
      fade: 10,
    },
    cutGrade: {
      exposure: 0.18,
      contrast: 92,
      saturation: 98,
      highlights: -8,
      shadows: 22,
      temperature: 12,
      tint: 8,
      vignette: 6,
    },
  },
  {
    id: 'portrait-golden-portrait',
    name: 'Golden Portrait',
    category: 'portrait',
    description: 'Warm sunlit honey tones with rich skin vibrancy',
    swatch: ['#fef3c7', '#f59e0b', '#78350f'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 8,
      contrast: 10,
      highlights: -12,
      shadows: 16,
      whites: 8,
      blacks: -6,
      temperature: 28,
      tint: 8,
      vibrance: 18,
      saturation: 4,
      clarity: 4,
      vignette: 16,
    },
    cutGrade: {
      exposure: 0.1,
      contrast: 106,
      saturation: 108,
      highlights: -10,
      shadows: 14,
      temperature: 28,
      tint: 8,
      vignette: 16,
    },
  },
  {
    id: 'portrait-moody-editorial',
    name: 'Moody Editorial',
    category: 'portrait',
    description: 'Deep sculpted shadows and muted studio saturation',
    swatch: ['#cbd5e1', '#475569', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -10,
      contrast: 22,
      highlights: -20,
      shadows: -12,
      whites: 4,
      blacks: -18,
      temperature: -6,
      tint: 2,
      vibrance: -10,
      saturation: -18,
      clarity: 14,
      vignette: 32,
      fade: 12,
    },
    cutGrade: {
      exposure: -0.16,
      contrast: 116,
      saturation: 82,
      highlights: -18,
      shadows: -12,
      temperature: -6,
      vignette: 30,
    },
  },
  {
    id: 'portrait-studio-crisp',
    name: 'Studio Crisp',
    category: 'portrait',
    description: 'Clean commercial lighting with sharp micro-detail',
    swatch: ['#f8fafc', '#94a3b8', '#1e293b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 6,
      contrast: 18,
      highlights: -6,
      shadows: 10,
      whites: 14,
      blacks: -12,
      temperature: 2,
      tint: 0,
      vibrance: 14,
      saturation: 2,
      texture: 12,
      clarity: 16,
      sharpen: 18,
    },
    cutGrade: {
      exposure: 0.08,
      contrast: 114,
      saturation: 104,
      highlights: -6,
      shadows: 10,
      temperature: 2,
      vignette: 6,
    },
  },
  // ── Landscape & Travel ──────────────────────────────────────────────────────
  {
    id: 'landscape-crisp-alpine',
    name: 'Crisp Alpine',
    category: 'landscape',
    description: 'Clear mountain air with cool highlights and deep sky contrast',
    swatch: ['#e0f2fe', '#38bdf8', '#0c4a6e'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 18,
      highlights: -16,
      shadows: 14,
      whites: 14,
      blacks: -12,
      temperature: -12,
      tint: 2,
      vibrance: 24,
      saturation: 8,
      clarity: 20,
      dehaze: 18,
    },
    cutGrade: {
      exposure: 0.06,
      contrast: 114,
      saturation: 112,
      highlights: -14,
      shadows: 14,
      temperature: -12,
      vignette: 8,
    },
  },
  {
    id: 'landscape-coastal-blue',
    name: 'Coastal Blue',
    category: 'landscape',
    description: 'Breezy ocean aquas with bright sunlit whites',
    swatch: ['#ecfeff', '#06b6d4', '#164e63'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 10,
      contrast: 12,
      highlights: -10,
      shadows: 18,
      whites: 12,
      blacks: -6,
      temperature: -16,
      tint: -6,
      vibrance: 28,
      saturation: 10,
      clarity: 10,
      dehaze: 12,
    },
    cutGrade: {
      exposure: 0.14,
      contrast: 108,
      saturation: 114,
      highlights: -10,
      shadows: 16,
      temperature: -16,
      tint: -6,
      vignette: 6,
    },
  },
  {
    id: 'landscape-desert-warm',
    name: 'Desert Warm',
    category: 'landscape',
    description: 'Terracotta warmth and golden canyon highlights',
    swatch: ['#ffedd5', '#ea580c', '#7c2d12'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 6,
      contrast: 16,
      highlights: -14,
      shadows: 12,
      whites: 8,
      blacks: -10,
      temperature: 34,
      tint: 8,
      vibrance: 22,
      saturation: 10,
      clarity: 16,
      dehaze: 10,
      vignette: 14,
    },
    cutGrade: {
      exposure: 0.08,
      contrast: 112,
      saturation: 114,
      highlights: -14,
      shadows: 12,
      temperature: 34,
      tint: 8,
      vignette: 14,
    },
  },
  {
    id: 'landscape-lush-greens',
    name: 'Lush Greens',
    category: 'landscape',
    description: 'Rich emerald foliage and natural woodland depth',
    swatch: ['#dcfce7', '#16a34a', '#14532d'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 2,
      contrast: 14,
      highlights: -14,
      shadows: 16,
      whites: 6,
      blacks: -10,
      temperature: 4,
      tint: -12,
      vibrance: 28,
      saturation: 12,
      clarity: 14,
      dehaze: 10,
      vignette: 12,
    },
    cutGrade: {
      exposure: 0.04,
      contrast: 110,
      saturation: 116,
      highlights: -12,
      shadows: 14,
      temperature: 4,
      tint: -12,
      vignette: 12,
    },
  },
  {
    id: 'landscape-stormy-contrast',
    name: 'Stormy Contrast',
    category: 'landscape',
    description: 'Dramatic moody skies with punchy micro-contrast',
    swatch: ['#94a3b8', '#334155', '#020617'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -10,
      contrast: 32,
      highlights: -28,
      shadows: -6,
      whites: 10,
      blacks: -22,
      temperature: -18,
      tint: -4,
      vibrance: 8,
      saturation: -16,
      clarity: 32,
      dehaze: 28,
      vignette: 32,
    },
    cutGrade: {
      exposure: -0.16,
      contrast: 126,
      saturation: 84,
      highlights: -24,
      shadows: -8,
      temperature: -18,
      vignette: 30,
    },
  },
  // ── Film & Cinematic ────────────────────────────────────────────────────────
  {
    id: 'film-kodak-portra-warm',
    name: 'Kodak Portra Warm',
    category: 'film',
    description: 'Creamy pastel highlights, warm skin tones & soft analog grain',
    swatch: ['#fef3c7', '#fbbf24', '#78350f'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 10,
      contrast: 6,
      highlights: -18,
      shadows: 20,
      whites: 6,
      blacks: 8,
      temperature: 22,
      tint: 6,
      vibrance: 14,
      saturation: -4,
      clarity: -4,
      grain: 18,
      fade: 12,
      vignette: 12,
    },
    cutGrade: {
      exposure: 0.14,
      contrast: 104,
      saturation: 98,
      highlights: -16,
      shadows: 18,
      temperature: 24,
      tint: 6,
      vignette: 12,
    },
  },
  {
    id: 'film-fuji-cool-green',
    name: 'Fuji Cool Green',
    category: 'film',
    description: 'Classic Japanese film stock with cool emerald shadows',
    swatch: ['#d1fae5', '#10b981', '#064e3b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 12,
      highlights: -14,
      shadows: 14,
      whites: 8,
      blacks: -4,
      temperature: -12,
      tint: -16,
      vibrance: 16,
      saturation: -4,
      clarity: 6,
      grain: 16,
      fade: 10,
    },
    cutGrade: {
      exposure: 0.06,
      contrast: 108,
      saturation: 98,
      highlights: -12,
      shadows: 12,
      temperature: -12,
      tint: -16,
      vignette: 10,
    },
  },
  {
    id: 'film-fade-matte',
    name: 'Fade Matte',
    category: 'cinematic',
    description: 'Lifted matte blacks with subdued cinematic color palette',
    swatch: ['#cbd5e1', '#64748b', '#1e293b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 2,
      contrast: 4,
      highlights: -20,
      shadows: 18,
      whites: -6,
      blacks: 14,
      temperature: 6,
      tint: -4,
      vibrance: -10,
      saturation: -18,
      clarity: 4,
      grain: 14,
      fade: 34,
      vignette: 18,
    },
    cutGrade: {
      exposure: 0.04,
      contrast: 96,
      saturation: 80,
      highlights: -18,
      shadows: 16,
      temperature: 6,
      vignette: 18,
    },
  },
  {
    id: 'film-90s-vintage',
    name: '90s Vintage',
    category: 'film',
    description: 'Retro point-and-shoot warmth, soft halation & nostalgic grain',
    swatch: ['#fde68a', '#d97706', '#451a03'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 6,
      contrast: 10,
      highlights: -22,
      shadows: 22,
      blacks: 8,
      temperature: 22,
      tint: -10,
      vibrance: -4,
      saturation: -10,
      clarity: -8,
      grain: 30,
      fade: 24,
      vignette: 24,
    },
    cutGrade: {
      exposure: 0.08,
      contrast: 98,
      saturation: 88,
      highlights: -20,
      shadows: 20,
      temperature: 24,
      tint: -10,
      vignette: 24,
    },
  },
  // ── Street & Night ──────────────────────────────────────────────────────────
  {
    id: 'street-neon-night',
    name: 'Neon Night',
    category: 'street',
    description: 'Electric magenta-cyan nightlife glow with deep obsidian shadows',
    swatch: ['#f472b6', '#22d3ee', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -6,
      contrast: 28,
      highlights: -10,
      shadows: 12,
      whites: 14,
      blacks: -20,
      temperature: -24,
      tint: 20,
      vibrance: 34,
      saturation: 14,
      clarity: 20,
      vignette: 34,
    },
    cutGrade: {
      exposure: -0.08,
      contrast: 122,
      saturation: 122,
      highlights: -8,
      shadows: 10,
      temperature: -24,
      tint: 20,
      vignette: 34,
    },
  },
  {
    id: 'street-rainy-slate',
    name: 'Rainy Slate',
    category: 'street',
    description: 'Overcast wet-asphalt blues with cool desaturated midtones',
    swatch: ['#cbd5e1', '#475569', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -6,
      contrast: 20,
      highlights: -18,
      shadows: 8,
      whites: 4,
      blacks: -14,
      temperature: -26,
      tint: -6,
      vibrance: -8,
      saturation: -22,
      clarity: 24,
      dehaze: 14,
      vignette: 26,
    },
    cutGrade: {
      exposure: -0.1,
      contrast: 116,
      saturation: 78,
      highlights: -16,
      shadows: 8,
      temperature: -26,
      tint: -6,
      vignette: 26,
    },
  },
  {
    id: 'street-hc-urban',
    name: 'High Contrast Urban',
    category: 'street',
    description: 'Gritty street photography punch with crisp architectural edges',
    swatch: ['#e2e8f0', '#64748b', '#09090b'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 0,
      contrast: 38,
      highlights: -8,
      shadows: -10,
      whites: 18,
      blacks: -24,
      temperature: -6,
      tint: 0,
      vibrance: 8,
      saturation: -12,
      texture: 18,
      clarity: 34,
      dehaze: 14,
      vignette: 28,
    },
    cutGrade: {
      exposure: 0,
      contrast: 130,
      saturation: 90,
      highlights: -6,
      shadows: -10,
      temperature: -6,
      vignette: 28,
    },
  },
  {
    id: 'street-warm-tungsten',
    name: 'Warm Tungsten',
    category: 'street',
    description: 'Amber streetlamp glow with rich nocturnal shadow depth',
    swatch: ['#fed7aa', '#f97316', '#1c1917'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -4,
      contrast: 22,
      highlights: -16,
      shadows: 14,
      whites: 8,
      blacks: -16,
      temperature: 32,
      tint: 6,
      vibrance: 18,
      saturation: 6,
      clarity: 16,
      grain: 12,
      vignette: 30,
    },
    cutGrade: {
      exposure: -0.06,
      contrast: 118,
      saturation: 110,
      highlights: -14,
      shadows: 12,
      temperature: 32,
      tint: 6,
      vignette: 30,
    },
  },
  // ── Black & White ───────────────────────────────────────────────────────────
  {
    id: 'bw-classic-silver',
    name: 'Classic Silver',
    category: 'bw',
    description: 'Timeless silver-gelatin tonal curve with balanced midtones',
    swatch: ['#f1f5f9', '#94a3b8', '#0f172a'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 4,
      contrast: 24,
      highlights: -6,
      shadows: 10,
      whites: 14,
      blacks: -14,
      saturation: -100,
      clarity: 18,
      grain: 14,
      vignette: 16,
    },
    cutGrade: {
      exposure: 0.06,
      contrast: 118,
      saturation: 0,
      highlights: -6,
      shadows: 10,
      vignette: 16,
    },
  },
  {
    id: 'bw-high-key',
    name: 'High Key B&W',
    category: 'bw',
    description: 'Bright airy monochrome with luminous whites and soft grays',
    swatch: ['#ffffff', '#cbd5e1', '#475569'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 22,
      contrast: 8,
      highlights: 16,
      shadows: 32,
      whites: 24,
      blacks: 4,
      saturation: -100,
      clarity: 6,
      fade: 8,
    },
    cutGrade: {
      exposure: 0.34,
      contrast: 104,
      saturation: 0,
      highlights: 16,
      shadows: 28,
      vignette: 4,
    },
  },
  {
    id: 'bw-dramatic-noir',
    name: 'Dramatic Noir',
    category: 'bw',
    description: 'Inky crushed blacks with razor-sharp chiaroscuro highlights',
    swatch: ['#e2e8f0', '#334155', '#020617'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: -10,
      contrast: 56,
      highlights: 14,
      shadows: -28,
      whites: 24,
      blacks: -34,
      saturation: -100,
      clarity: 38,
      grain: 18,
      vignette: 42,
    },
    cutGrade: {
      exposure: -0.16,
      contrast: 144,
      saturation: 0,
      highlights: 14,
      shadows: -26,
      vignette: 40,
    },
  },
  {
    id: 'bw-soft-matte',
    name: 'Soft Matte B&W',
    category: 'bw',
    description: 'Gentle low-contrast film monochrome with velvety faded blacks',
    swatch: ['#e2e8f0', '#94a3b8', '#334155'],
    isBuiltIn: true,
    photoAdjustments: {
      exposure: 6,
      contrast: 6,
      highlights: -14,
      shadows: 22,
      whites: -4,
      blacks: 12,
      saturation: -100,
      clarity: -4,
      grain: 22,
      fade: 28,
      vignette: 14,
    },
    cutGrade: {
      exposure: 0.08,
      contrast: 96,
      saturation: 0,
      highlights: -14,
      shadows: 20,
      vignette: 14,
    },
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function scaleWheel(
  wheel: ColorWheelValue | undefined,
  t: number,
): ColorWheelValue {
  if (!wheel) return { r: 0, g: 0, b: 0, y: 0 };
  return {
    r: Number((wheel.r * t).toFixed(3)),
    g: Number((wheel.g * t).toFixed(3)),
    b: Number((wheel.b * t).toFixed(3)),
    y: Number((wheel.y * t).toFixed(3)),
  };
}

/** Scales a preset's Photo adjustments by intensity (0..100%). */
export function scalePhotoAdjustments(
  partial: Partial<ColorAdjustments>,
  intensityPct: number,
): ColorAdjustments {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  const out: ColorAdjustments = { ...DEFAULT_ADJUSTMENTS };
  for (const key of Object.keys(DEFAULT_ADJUSTMENTS) as (keyof ColorAdjustments)[]) {
    const baseVal = DEFAULT_ADJUSTMENTS[key];
    const targetVal = partial[key] ?? baseVal;
    if (typeof baseVal === 'number' && typeof targetVal === 'number') {
      const scaled =
        key === 'blur' || key === 'sharpenRadius' || key === 'levelsMid'
          ? Number((baseVal + (targetVal - baseVal) * t).toFixed(2))
          : Math.round(baseVal + (targetVal - baseVal) * t);
      (out as unknown as Record<string, unknown>)[key] = scaled;
    } else if (targetVal !== undefined) {
      (out as unknown as Record<string, unknown>)[key] = targetVal;
    }
  }

  // Preserve & scale complex nested adjustment objects (Tone Curve, HSL, 3-Way Color Grading, Point Color)
  if (partial.toneCurve && t > 0) {
    const scalePts = (pts: [number, number][]): [number, number][] =>
      pts.map(([x, y]) => [x, Number((x + (y - x) * t).toFixed(3))]);
    out.toneCurve = {
      rgb: scalePts(partial.toneCurve.rgb),
      r: scalePts(partial.toneCurve.r),
      g: scalePts(partial.toneCurve.g),
      b: scalePts(partial.toneCurve.b),
    };
  }

  if (partial.hsl && t > 0) {
    const scaledHsl: NonNullable<ColorAdjustments['hsl']> = {};
    for (const [ch, val] of Object.entries(partial.hsl)) {
      if (!val) continue;
      scaledHsl[ch as keyof typeof scaledHsl] = {
        h: Math.round(val.h * t),
        s: Math.round(val.s * t),
        l: Math.round(val.l * t),
      };
    }
    out.hsl = scaledHsl;
  }

  if (partial.colorGrading && t > 0) {
    const cg = partial.colorGrading;
    const scaleCgWheel = (w: { hue: number; sat: number; lum: number }) => ({
      hue: w.hue,
      sat: Math.round(w.sat * t),
      lum: Math.round(w.lum * t),
    });
    out.colorGrading = {
      shadows: scaleCgWheel(cg.shadows),
      midtones: scaleCgWheel(cg.midtones),
      highlights: scaleCgWheel(cg.highlights),
      blending: cg.blending,
      balance: Math.round(cg.balance * t),
    };
  }

  if (partial.pointColor && t > 0) {
    const pc = partial.pointColor;
    out.pointColor = {
      enabled: pc.enabled,
      targetRgb: [...pc.targetRgb] as [number, number, number],
      hueShift: Math.round(pc.hueShift * t),
      saturationShift: Math.round(pc.saturationShift * t),
      luminanceShift: Math.round(pc.luminanceShift * t),
      range: pc.range,
    };
  }

  return out;
}

/** Scales a preset's Cut ClipColorGrade by intensity (0..100%). */
export function scaleCutGrade(
  partial: Partial<ClipColorGrade>,
  intensityPct: number,
): ClipColorGrade {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  return {
    lift: scaleWheel(partial.lift, t),
    gamma: scaleWheel(partial.gamma, t),
    gain: scaleWheel(partial.gain, t),
    exposure: Number(lerp(DEFAULT_COLOR_GRADE.exposure, partial.exposure ?? 0, t).toFixed(2)),
    contrast: Math.round(lerp(DEFAULT_COLOR_GRADE.contrast, partial.contrast ?? 100, t)),
    saturation: Math.round(lerp(DEFAULT_COLOR_GRADE.saturation, partial.saturation ?? 100, t)),
    temperature: Math.round(lerp(DEFAULT_COLOR_GRADE.temperature, partial.temperature ?? 0, t)),
    tint: Math.round(lerp(DEFAULT_COLOR_GRADE.tint, partial.tint ?? 0, t)),
    highlights: Math.round(lerp(DEFAULT_COLOR_GRADE.highlights, partial.highlights ?? 0, t)),
    shadows: Math.round(lerp(DEFAULT_COLOR_GRADE.shadows, partial.shadows ?? 0, t)),
    vignette: Math.round(lerp(DEFAULT_COLOR_GRADE.vignette, partial.vignette ?? 0, t)),
  };
}

/** Converts Photo adjustments into an approximate Cut ClipColorGrade for cross-tool parity. */
export function photoAdjustmentsToCutGrade(adj: ColorAdjustments): Partial<ClipColorGrade> {
  return {
    exposure: Number(Math.max(-2, Math.min(2, adj.exposure / 55)).toFixed(2)),
    contrast: Math.round(Math.max(50, Math.min(160, 100 + adj.contrast * 0.65))),
    saturation: Math.round(Math.max(0, Math.min(200, 100 + adj.saturation))),
    temperature: Math.round(Math.max(-100, Math.min(100, adj.temperature))),
    tint: Math.round(Math.max(-100, Math.min(100, adj.tint))),
    highlights: Math.round(Math.max(-100, Math.min(100, adj.highlights))),
    shadows: Math.round(Math.max(-100, Math.min(100, adj.shadows))),
    vignette: Math.round(Math.max(0, Math.min(100, Math.max(0, adj.vignette)))),
  };
}

/** Converts a Cut ClipColorGrade into Photo ColorAdjustments for cross-tool parity. */
export function cutGradeToPhotoAdjustments(grade: ClipColorGrade): Partial<ColorAdjustments> {
  return {
    exposure: Math.round(Math.max(-100, Math.min(100, grade.exposure * 55))),
    contrast: Math.round(Math.max(-100, Math.min(100, (grade.contrast - 100) * 1.4))),
    saturation: Math.round(Math.max(-100, Math.min(100, grade.saturation - 100))),
    temperature: Math.round(Math.max(-100, Math.min(100, grade.temperature))),
    tint: Math.round(Math.max(-100, Math.min(100, grade.tint))),
    highlights: Math.round(Math.max(-100, Math.min(100, grade.highlights))),
    shadows: Math.round(Math.max(-100, Math.min(100, grade.shadows))),
    vignette: Math.round(Math.max(-100, Math.min(100, grade.vignette))),
  };
}

/**
 * Trilinear 3D LUT sampling for .cube LUTs (r, g, b in 0..1).
 */
export function sampleCubeLutRgb(
  rIn: number,
  gIn: number,
  bIn: number,
  lut: CubeLutData,
  intensity = 1,
): [number, number, number] {
  const size = lut.size;
  if (size < 2 || lut.table.length < size * size * size * 3) {
    return [rIn, gIn, bIn];
  }
  const nr = Math.max(
    0,
    Math.min(1, (rIn - lut.domainMin[0]) / Math.max(1e-5, lut.domainMax[0] - lut.domainMin[0])),
  );
  const ng = Math.max(
    0,
    Math.min(1, (gIn - lut.domainMin[1]) / Math.max(1e-5, lut.domainMax[1] - lut.domainMin[1])),
  );
  const nb = Math.max(
    0,
    Math.min(1, (bIn - lut.domainMin[2]) / Math.max(1e-5, lut.domainMax[2] - lut.domainMin[2])),
  );

  const fr = nr * (size - 1);
  const fg = ng * (size - 1);
  const fb = nb * (size - 1);

  const r0 = Math.floor(fr);
  const g0 = Math.floor(fg);
  const b0 = Math.floor(fb);
  const r1 = Math.min(size - 1, r0 + 1);
  const g1 = Math.min(size - 1, g0 + 1);
  const b1 = Math.min(size - 1, b0 + 1);

  const dr = fr - r0;
  const dg = fg - g0;
  const db = fb - b0;

  const idx = (ri: number, gi: number, bi: number) =>
    ((bi * size + gi) * size + ri) * 3;

  const t = lut.table;
  const c000 = idx(r0, g0, b0);
  const c100 = idx(r1, g0, b0);
  const c010 = idx(r0, g1, b0);
  const c110 = idx(r1, g1, b0);
  const c001 = idx(r0, g0, b1);
  const c101 = idx(r1, g0, b1);
  const c011 = idx(r0, g1, b1);
  const c111 = idx(r1, g1, b1);

  const interpChannel = (ch: number) => {
    const c00 = lerp(t[c000 + ch], t[c100 + ch], dr);
    const c10 = lerp(t[c010 + ch], t[c110 + ch], dr);
    const c01 = lerp(t[c001 + ch], t[c101 + ch], dr);
    const c11 = lerp(t[c011 + ch], t[c111 + ch], dr);
    const c0 = lerp(c00, c10, dg);
    const c1 = lerp(c01, c11, dg);
    return lerp(c0, c1, db);
  };

  const outR = lerp(rIn, interpChannel(0), intensity);
  const outG = lerp(gIn, interpChannel(1), intensity);
  const outB = lerp(bIn, interpChannel(2), intensity);
  return [
    Math.max(0, Math.min(1, outR)),
    Math.max(0, Math.min(1, outG)),
    Math.max(0, Math.min(1, outB)),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const hex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Parses an Adobe/DaVinci standard `.cube` 3D LUT file into a SharedColorPreset
 * with both exact 3D LUT lookup data AND derived parametric preview approximations for Cut.
 */
export function parseCubeFileToPreset(
  rawText: string,
  fileName: string,
): SharedColorPreset {
  const lines = rawText.split(/\r?\n/);
  let title = fileName.replace(/\.cube$/i, '').trim() || 'Custom LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const table: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.toUpperCase().startsWith('TITLE')) {
      const m = /TITLE\s+"?([^"]+)"?/i.exec(line);
      if (m && m[1].trim()) title = m[1].trim();
      continue;
    }
    if (line.toUpperCase().startsWith('LUT_3D_SIZE')) {
      const n = Number(line.split(/\s+/)[1]);
      if (Number.isInteger(n) && n >= 2 && n <= 65) size = n;
      continue;
    }
    if (line.toUpperCase().startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMin = [p[0], p[1], p[2]];
      continue;
    }
    if (line.toUpperCase().startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMax = [p[0], p[1], p[2]];
      continue;
    }
    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && Number.isFinite(parts[2])) {
      table.push(parts[0], parts[1], parts[2]);
    }
  }

  if (size < 2) {
    const inferred = Math.round(Math.cbrt(table.length / 3));
    if (inferred >= 2 && inferred * inferred * inferred * 3 === table.length) {
      size = inferred;
    } else {
      throw new Error('Invalid .cube file: missing valid LUT_3D_SIZE or RGB table.');
    }
  }

  const expected = size * size * size * 3;
  if (table.length < expected) {
    throw new Error(
      `Incomplete .cube LUT: expected ${size}³ (${size * size * size}) entries, got ${Math.floor(table.length / 3)}.`,
    );
  }

  const trimmedTable = table.slice(0, expected);
  const cubeLut: CubeLutData = {
    title,
    size,
    domainMin,
    domainMax,
    table: trimmedTable,
    rawText,
  };

  // Sample shadows, midtones, and highlights to generate live swatch & Cut real-time approximation
  const sh = sampleCubeLutRgb(0.18, 0.18, 0.18, cubeLut, 1);
  const md = sampleCubeLutRgb(0.5, 0.5, 0.5, cubeLut, 1);
  const hi = sampleCubeLutRgb(0.84, 0.84, 0.84, cubeLut, 1);
  const satSample = sampleCubeLutRgb(0.85, 0.35, 0.25, cubeLut, 1);

  const lumaIn = 0.2126 * 0.85 + 0.7152 * 0.35 + 0.0722 * 0.25;
  const satIn = Math.max(0.85, 0.35, 0.25) - Math.min(0.85, 0.35, 0.25);
  const satOut = Math.max(...satSample) - Math.min(...satSample);
  const satRatio = satIn > 0.01 ? satOut / satIn : 1;

  const mdLuma = (md[0] + md[1] + md[2]) / 3;
  const hiLuma = (hi[0] + hi[1] + hi[2]) / 3;
  const shLuma = (sh[0] + sh[1] + sh[2]) / 3;
  const contrastEst = Math.round(
    Math.max(60, Math.min(155, 100 * ((hiLuma - shLuma) / 0.66))),
  );
  const tempEst = Math.round(Math.max(-80, Math.min(80, (md[0] - md[2]) * 260)));
  const tintEst = Math.round(Math.max(-80, Math.min(80, ((md[0] + md[2]) / 2 - md[1]) * 240)));
  const expEst = Number(Math.max(-1.2, Math.min(1.2, (mdLuma - 0.5) * 2.2)).toFixed(2));
  const satPct = Math.round(Math.max(0, Math.min(180, satRatio * 100)));
  void lumaIn;

  return {
    id: `lut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: title.slice(0, 28),
    category: 'lut',
    description: `${size}³ .cube 3D LUT`,
    swatch: [
      rgbToHex(hi[0], hi[1], hi[2]),
      rgbToHex(md[0], md[1], md[2]),
      rgbToHex(sh[0], sh[1], sh[2]),
    ],
    photoAdjustments: {},
    cutGrade: {
      lift: {
        r: Number(((sh[0] - 0.18) * 1.6).toFixed(2)),
        g: Number(((sh[1] - 0.18) * 1.6).toFixed(2)),
        b: Number(((sh[2] - 0.18) * 1.6).toFixed(2)),
        y: 0,
      },
      gamma: {
        r: Number(((md[0] - 0.5) * 1.4).toFixed(2)),
        g: Number(((md[1] - 0.5) * 1.4).toFixed(2)),
        b: Number(((md[2] - 0.5) * 1.4).toFixed(2)),
        y: 0,
      },
      gain: {
        r: Number(((hi[0] - 0.84) * 1.6).toFixed(2)),
        g: Number(((hi[1] - 0.84) * 1.6).toFixed(2)),
        b: Number(((hi[2] - 0.84) * 1.6).toFixed(2)),
        y: 0,
      },
      exposure: expEst,
      contrast: contrastEst,
      saturation: satPct,
      temperature: tempEst,
      tint: tintEst,
    },
    cubeLut,
    createdAt: Date.now(),
  };
}

function readCustomPresets(): SharedColorPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is SharedColorPreset =>
        Boolean(p) &&
        typeof p === 'object' &&
        typeof p.id === 'string' &&
        typeof p.name === 'string',
    );
  } catch {
    return [];
  }
}

function writeCustomPresets(list: SharedColorPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(PRESETS_CHANGED_EVENT));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getAllColorPresets(): SharedColorPreset[] {
  return [...readCustomPresets(), ...BUILTIN_COLOR_PRESETS];
}

export function getColorPresetById(id: string | null | undefined): SharedColorPreset | null {
  if (!id) return null;
  return getAllColorPresets().find((p) => p.id === id) ?? null;
}

export function saveCustomColorPreset(input: {
  name: string;
  group?: string;
  photoAdjustments?: ColorAdjustments;
  cutGrade?: ClipColorGrade;
}): SharedColorPreset {
  const photoAdj: Partial<ColorAdjustments> = input.photoAdjustments
    ? (JSON.parse(JSON.stringify(input.photoAdjustments)) as Partial<ColorAdjustments>)
    : input.cutGrade
      ? cutGradeToPhotoAdjustments(input.cutGrade)
      : {};
  const cutGr = input.cutGrade
    ? structuredClone(input.cutGrade)
    : input.photoAdjustments
      ? photoAdjustmentsToCutGrade(input.photoAdjustments)
      : {};

  const temp = (photoAdj.temperature ?? 0) / 100;
  const sat = 1 + (photoAdj.saturation ?? 0) / 100;
  const s1 = rgbToHex(
    Math.min(1, 0.85 + Math.max(0, temp) * 0.15),
    0.84,
    Math.min(1, 0.85 + Math.max(0, -temp) * 0.15),
  );
  const s2 =
    sat <= 0.1
      ? '#64748b'
      : temp >= 0.1
        ? '#f59e0b'
        : temp <= -0.1
          ? '#38bdf8'
          : '#6366f1';

  const groupLabel = input.group?.trim() || 'My Presets';

  const preset: SharedColorPreset = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim() || 'Custom Look',
    category: 'custom',
    group: groupLabel,
    description: `${groupLabel} · Saved Studio look`,
    swatch: [s1, s2, '#0f172a'],
    photoAdjustments: photoAdj,
    cutGrade: cutGr,
    createdAt: Date.now(),
  };

  const next = [preset, ...readCustomPresets()].slice(0, 100);
  writeCustomPresets(next);
  return preset;
}

export function renameCustomColorPreset(id: string, nextName: string): void {
  const trimmed = nextName.trim();
  if (!trimmed) return;
  const next = readCustomPresets().map((p) => (p.id === id ? { ...p, name: trimmed } : p));
  writeCustomPresets(next);
}

export async function importCubeFilePreset(file: File): Promise<SharedColorPreset> {
  const text = await file.text();
  const preset = parseCubeFileToPreset(text, file.name);
  const next = [preset, ...readCustomPresets()].slice(0, 100);
  writeCustomPresets(next);
  return preset;
}

export function deleteCustomColorPreset(id: string): void {
  const next = readCustomPresets().filter((p) => p.id !== id);
  writeCustomPresets(next);
}

export function useColorPresetsStore() {
  const [presets, setPresets] = useState<SharedColorPreset[]>(() => getAllColorPresets());

  useEffect(() => {
    const sync = () => setPresets(getAllColorPresets());
    window.addEventListener(PRESETS_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PRESETS_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const savePreset = useCallback(
    (input: {
      name: string;
      group?: string;
      photoAdjustments?: ColorAdjustments;
      cutGrade?: ClipColorGrade;
    }) => saveCustomColorPreset(input),
    [],
  );

  const renamePreset = useCallback((id: string, nextName: string) => {
    renameCustomColorPreset(id, nextName);
  }, []);

  const importCube = useCallback((file: File) => importCubeFilePreset(file), []);

  const removePreset = useCallback((id: string) => {
    deleteCustomColorPreset(id);
  }, []);

  return {
    presets,
    savePreset,
    renamePreset,
    importCube,
    removePreset,
  };
}
