import type {
  CanvasDocument,
  CanvasLayer,
  InterlockingMonogramFrame,
  QuickFillPalettePreset,
} from './types';
import type { TemplateCatalogEntry } from './templateCatalog';
import {
  buildInterlockingMonogramSvg,
  deriveMonogramInitials,
  renderEditableLetterMarkSvg,
} from '../../utils/logoMarksLibrary';

const LOGO_MARKS_CDN = 'https://templates.gleedwave.ai/design-assets/logo-marks';

/**
 * Curated 2-color matte brand palettes for 1-click recoloring in QuickFillInspector.
 * Each palette pairs a matte paper/obsidian ground with a single crisp ink/primary tone.
 */
export const MATTE_LOGO_PALETTES: QuickFillPalettePreset[] = [
  {
    id: 'matte-sage-linen',
    name: 'Linen & Forest',
    bg: '#f4f2ec',
    primary: '#1f3a2e',
    accent: '#1f3a2e',
    ink: '#1f3a2e',
    muted: '#4d6458',
  },
  {
    id: 'matte-espresso-oat',
    name: 'Oat & Espresso',
    bg: '#f7f1e6',
    primary: '#342016',
    accent: '#342016',
    ink: '#342016',
    muted: '#6e5344',
  },
  {
    id: 'matte-obsidian-bone',
    name: 'Obsidian & Bone',
    bg: '#161618',
    primary: '#f2ede4',
    accent: '#f2ede4',
    ink: '#f2ede4',
    muted: '#b8b1a5',
  },
  {
    id: 'matte-terracotta-chalk',
    name: 'Chalk & Clay',
    bg: '#faf5f0',
    primary: '#8c3b2b',
    accent: '#8c3b2b',
    ink: '#8c3b2b',
    muted: '#a66253',
  },
  {
    id: 'matte-coastal-navy',
    name: 'Sand & Deep Navy',
    bg: '#f3f5f8',
    primary: '#142942',
    accent: '#142942',
    ink: '#142942',
    muted: '#4a607a',
  },
  {
    id: 'matte-plum-blush',
    name: 'Blush & Plum',
    bg: '#f9f1f3',
    primary: '#4a192c',
    accent: '#4a192c',
    ink: '#4a192c',
    muted: '#7c4a5e',
  },
];

interface WordmarkLogoSpec {
  id: string;
  title: string;
  brand: string;
  tagline: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  markId: string;
  markPath: string;
  palette: QuickFillPalettePreset;
  tags: string[];
  taglineTrackingPx?: number;
}

interface CircularSealLogoSpec {
  id: string;
  title: string;
  topText: string;
  bottomText: string;
  divider: '•' | '★';
  fontFamily: string;
  markId: string;
  markPath: string;
  palette: QuickFillPalettePreset;
  tags: string[];
}

function makeWordmarkDocument(spec: WordmarkLogoSpec): CanvasDocument {
  const { palette } = spec;
  // 1080x1080 with generous ~35% outer padding:
  // visual composition lives cleanly inside x: [190..890], y: [230..850]
  const layers: CanvasLayer[] = [
    {
      id: `${spec.id}-mark`,
      kind: 'shape',
      shapeType: 'custom-svg',
      name: 'Logo Mark',
      smartRole: 'logo-icon',
      logoMarkId: spec.markId,
      logoMarkUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
      x: 444,
      y: 256,
      w: 192,
      h: 192,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
    },
    {
      id: `${spec.id}-brand`,
      kind: 'text',
      name: 'Brand Name',
      smartRole: 'logo-brand',
      x: 190,
      y: 492,
      w: 700,
      h: 132,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.brand,
      fontFamily: spec.fontFamily,
      fontSize: spec.fontSize,
      fontWeight: spec.fontWeight,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.08,
      letterSpacing: 1.5,
      color: palette.ink,
    },
    {
      id: `${spec.id}-rule`,
      kind: 'shape',
      shapeType: 'rect',
      name: 'Hairline Divider',
      smartRole: 'logo-accent',
      x: 468,
      y: 652,
      w: 144,
      h: 2,
      rotation: 0,
      opacity: 0.45,
      visible: true,
      locked: false,
      fill: palette.accent,
      stroke: 'transparent',
      strokeWidth: 0,
    },
    {
      id: `${spec.id}-tagline`,
      kind: 'text',
      name: 'Tagline',
      smartRole: 'logo-tagline',
      x: 200,
      y: 682,
      w: 680,
      h: 54,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.tagline.toUpperCase(),
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: 20,
      fontWeight: 600,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.3,
      // 0.25em–0.35em tracked all-caps tagline (20px * 0.28 = 5.6px)
      letterSpacing: spec.taglineTrackingPx ?? 5.6,
      color: palette.muted ?? palette.primary,
    },
  ];

  return {
    schemaVersion: 2,
    templateId: spec.id,
    templateCategory: 'Logos',
    templateMediaType: 'static',
    quickFill: {
      family: 'logo',
      supportsTransparentBg: true,
      palettes: MATTE_LOGO_PALETTES,
    },
    activePageId: `${spec.id}-page`,
    pages: [
      {
        id: `${spec.id}-page`,
        name: spec.title,
        width: 1080,
        height: 1080,
        background: {
          mode: 'solid',
          colorA: palette.bg,
          colorB: palette.bg,
          angle: 135,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      },
    ],
  };
}

function makeCircularSealDocument(spec: CircularSealLogoSpec): CanvasDocument {
  const { palette } = spec;
  // 1080x1080 with ~33% outer padding: 680x680 circular seal centered at (200, 200)
  const layers: CanvasLayer[] = [
    {
      id: `${spec.id}-seal`,
      kind: 'shape',
      shapeType: 'custom-svg',
      name: 'Circular Seal Ring',
      smartRole: 'logo-badge',
      circularBadge: {
        topText: spec.topText,
        bottomText: spec.bottomText,
        divider: spec.divider,
        fontFamily: spec.fontFamily,
        radius: 402,
        outerRingRadius: 470,
        innerRingRadius: 334,
        showRings: true,
      },
      x: 200,
      y: 200,
      w: 680,
      h: 680,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
    },
    {
      id: `${spec.id}-mark`,
      kind: 'shape',
      shapeType: 'custom-svg',
      name: 'Center Logo Mark',
      smartRole: 'logo-icon',
      logoMarkId: spec.markId,
      logoMarkUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
      x: 422,
      y: 422,
      w: 236,
      h: 236,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
    },
  ];

  return {
    schemaVersion: 2,
    templateId: spec.id,
    templateCategory: 'Logos',
    templateMediaType: 'static',
    quickFill: {
      family: 'logo',
      supportsTransparentBg: true,
      palettes: MATTE_LOGO_PALETTES,
    },
    activePageId: `${spec.id}-page`,
    pages: [
      {
        id: `${spec.id}-page`,
        name: spec.title,
        width: 1080,
        height: 1080,
        background: {
          mode: 'solid',
          colorA: palette.bg,
          colorB: palette.bg,
          angle: 135,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      },
    ],
  };
}

const WORDMARK_SPECS: WordmarkLogoSpec[] = [
  {
    id: 'starter-logo-botanical-atelier',
    title: 'Atelier Botanica — Wordmark',
    brand: 'Atelier Botanica',
    tagline: 'BOTANICAL APOTHECARY • EST. 2024',
    fontFamily: '"Playfair Display", Georgia, serif',
    fontSize: 78,
    fontWeight: 600,
    markId: 'laurel-wreath',
    markPath: 'laurel-wreath-v2.svg',
    palette: MATTE_LOGO_PALETTES[0],
    tags: ['logo', 'botanical', 'laurel', 'wordmark', 'serif', 'playfair'],
    taglineTrackingPx: 5.8,
  },
  {
    id: 'starter-logo-solstice-roasters',
    title: 'Solstice Roasters — Café Logo',
    brand: 'Solstice',
    tagline: 'SMALL BATCH ROASTERY • PORTLAND',
    fontFamily: '"Fraunces", Georgia, serif',
    fontSize: 96,
    fontWeight: 600,
    markId: 'espresso-cup',
    markPath: 'cafe-food/espresso-cup.svg',
    palette: MATTE_LOGO_PALETTES[1],
    tags: ['logo', 'cafe', 'coffee', 'espresso', 'roastery', 'fraunces'],
    taglineTrackingPx: 5.4,
  },
  {
    id: 'starter-logo-maison-lumiere',
    title: 'Maison Lumière — Salon Mark',
    brand: 'Maison Lumière',
    tagline: 'HAIR & BEAUTY ATELIER',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: 88,
    fontWeight: 600,
    markId: 'sparkle-star',
    markPath: 'craft-salon/sparkle-star.svg',
    palette: MATTE_LOGO_PALETTES[5],
    tags: ['logo', 'salon', 'beauty', 'sparkle', 'cormorant', 'editorial'],
    taglineTrackingPx: 6.4,
  },
  {
    id: 'starter-logo-velvet-barber',
    title: 'Velvet & Steel — Craft Emblem',
    brand: 'Velvet & Steel',
    tagline: 'BESPOKE BARBER & GROOMING',
    fontFamily: '"Abril Fatface", Georgia, serif',
    fontSize: 82,
    fontWeight: 400,
    markId: 'barber-scissors',
    markPath: 'craft-salon/barber-scissors.svg',
    palette: MATTE_LOGO_PALETTES[2],
    tags: ['logo', 'barber', 'craft', 'scissors', 'abril-fatface', 'obsidian'],
    taglineTrackingPx: 5.6,
  },
  {
    id: 'starter-logo-tide-timber',
    title: 'Tide & Timber — Coastal Wordmark',
    brand: 'TIDE & TIMBER',
    tagline: 'COASTAL GOODS • PACIFIC NORTHWEST',
    fontFamily: '"Bricolage Grotesque", "Inter", sans-serif',
    fontSize: 74,
    fontWeight: 700,
    markId: 'surfboard',
    markPath: 'surfboard-v2.svg',
    palette: MATTE_LOGO_PALETTES[4],
    tags: ['logo', 'coastal', 'surf', 'outdoor', 'bricolage', 'modern'],
    taglineTrackingPx: 5.2,
  },
  // Animals (Wordmark)
  {
    id: 'starter-logo-fox-pine',
    title: 'Fox & Pine — Animal Wordmark',
    brand: 'Fox & Pine',
    tagline: 'CRAFTED GOODS • EST. 2026',
    fontFamily: '"Fraunces", Georgia, serif',
    fontSize: 84,
    fontWeight: 600,
    markId: 'fox',
    markPath: 'animals/fox.svg',
    palette: MATTE_LOGO_PALETTES[3],
    tags: ['logo', 'animals', 'fox', 'wordmark', 'craft', 'fraunces'],
    taglineTrackingPx: 5.6,
  },
  // Birds (Wordmark)
  {
    id: 'starter-logo-kingfisher-studio',
    title: 'Kingfisher Studio — Bird Wordmark',
    brand: 'Kingfisher',
    tagline: 'CREATIVE DESIGN HOUSE • LONDON',
    fontFamily: '"Playfair Display", Georgia, serif',
    fontSize: 82,
    fontWeight: 600,
    markId: 'kingfisher',
    markPath: 'birds/kingfisher.svg',
    palette: MATTE_LOGO_PALETTES[4],
    tags: ['logo', 'birds', 'kingfisher', 'wordmark', 'studio', 'playfair'],
    taglineTrackingPx: 5.8,
  },
  // Trees (Wordmark)
  {
    id: 'starter-logo-cedar-stone',
    title: 'Cedar & Stone — Tree Wordmark',
    brand: 'CEDAR & STONE',
    tagline: 'TIMBER & ARCHITECTURE • OREGON',
    fontFamily: '"Bricolage Grotesque", "Inter", sans-serif',
    fontSize: 74,
    fontWeight: 700,
    markId: 'cedar',
    markPath: 'trees/cedar.svg',
    palette: MATTE_LOGO_PALETTES[2],
    tags: ['logo', 'trees', 'cedar', 'wordmark', 'architecture', 'bricolage'],
    taglineTrackingPx: 5.4,
  },
];

const CIRCULAR_SEAL_SPECS: CircularSealLogoSpec[] = [
  {
    id: 'starter-logo-meadow-seal',
    title: 'Meadow & Olive — Circular Seal',
    topText: 'MEADOW & OLIVE STUDIO',
    bottomText: 'BOTANICAL GOODS • EST 2026',
    divider: '•',
    fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    markId: 'olive-branch',
    markPath: 'botanical/olive-branch.svg',
    palette: MATTE_LOGO_PALETTES[0],
    tags: ['logo', 'seal', 'badge', 'circular', 'olive', 'botanical', 'cinzel'],
  },
  {
    id: 'starter-logo-bakery-seal',
    title: 'Maison Brioche — Bakery Seal',
    topText: 'MAISON BRIOCHE PATISSERIE',
    bottomText: 'ARTISAN BAKERY • PARIS',
    divider: '★',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    markId: 'croissant',
    markPath: 'croissant-v2.svg',
    palette: MATTE_LOGO_PALETTES[3],
    tags: ['logo', 'seal', 'badge', 'circular', 'bakery', 'croissant', 'cafe'],
  },
  {
    id: 'starter-logo-alpine-seal',
    title: 'Northridge Goods — Alpine Seal',
    topText: 'NORTHRIDGE OUTFITTERS',
    bottomText: 'ALPINE SUPPLY CO • EST 2026',
    divider: '★',
    fontFamily: '"Bricolage Grotesque", "Inter", sans-serif',
    markId: 'mountain-peaks',
    markPath: 'outdoor-coastal/mountain-peaks.svg',
    palette: MATTE_LOGO_PALETTES[4],
    tags: ['logo', 'seal', 'badge', 'circular', 'mountain', 'outdoor', 'bricolage'],
  },
  // Animals (Circular Seal)
  {
    id: 'starter-logo-red-stag-seal',
    title: 'Red Stag Goods — Animal Seal',
    topText: 'RED STAG PROVISION CO',
    bottomText: 'HERITAGE LEATHER • EST 2026',
    divider: '★',
    fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    markId: 'stag',
    markPath: 'animals/stag.svg',
    palette: MATTE_LOGO_PALETTES[1],
    tags: ['logo', 'animals', 'stag', 'seal', 'circular', 'heritage', 'cinzel'],
  },
  // Birds (Circular Seal)
  {
    id: 'starter-logo-silver-heron-seal',
    title: 'Silver Heron Tea — Bird Seal',
    topText: 'SILVER HERON TEA HOUSE',
    bottomText: 'SINGLE ESTATE • KYOTO',
    divider: '•',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    markId: 'heron',
    markPath: 'birds/heron.svg',
    palette: MATTE_LOGO_PALETTES[0],
    tags: ['logo', 'birds', 'heron', 'seal', 'circular', 'tea', 'cormorant'],
  },
  // Trees (Circular Seal)
  {
    id: 'starter-logo-ginkgo-seal',
    title: 'Ginkgo Botanicals — Tree Seal',
    topText: 'GINKGO BOTANICALS',
    bottomText: 'ORGANIC APOTHECARY • EST 2026',
    divider: '•',
    fontFamily: '"Fraunces", Georgia, serif',
    markId: 'ginkgo',
    markPath: 'trees/ginkgo.svg',
    palette: MATTE_LOGO_PALETTES[5],
    tags: ['logo', 'trees', 'ginkgo', 'seal', 'circular', 'botanical', 'fraunces'],
  },
];

const STARTER_DOC_MAP = new Map<string, CanvasDocument>();
export const STARTER_LOGO_CATALOG_ENTRIES: TemplateCatalogEntry[] = [];

for (const spec of WORDMARK_SPECS) {
  STARTER_DOC_MAP.set(spec.id, makeWordmarkDocument(spec));
  STARTER_LOGO_CATALOG_ENTRIES.push({
    id: spec.id,
    title: spec.title,
    category: 'Logos',
    tags: spec.tags,
    tier: 'free',
    aspectRatio: '1:1',
    aspect_ratio: '1:1',
    jsonUrl: '',
    thumbUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    thumb_url: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    license: 'CC0-1.0 / MIT',
    type: 'static',
    width: 1080,
    height: 1080,
    source: 'gleedwave-logo-starter',
    accent: spec.palette.primary,
    bg: spec.palette.bg,
    ink: spec.palette.ink,
    headline: spec.brand,
    swatches: [spec.palette.bg, spec.palette.primary],
    pageCount: 1,
    quickFillFamily: 'logo',
  });
}

for (const spec of CIRCULAR_SEAL_SPECS) {
  STARTER_DOC_MAP.set(spec.id, makeCircularSealDocument(spec));
  STARTER_LOGO_CATALOG_ENTRIES.push({
    id: spec.id,
    title: spec.title,
    category: 'Logos',
    tags: spec.tags,
    tier: 'free',
    aspectRatio: '1:1',
    aspect_ratio: '1:1',
    jsonUrl: '',
    thumbUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    thumb_url: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    license: 'CC0-1.0 / MIT',
    type: 'static',
    width: 1080,
    height: 1080,
    source: 'gleedwave-logo-starter',
    accent: spec.palette.primary,
    bg: spec.palette.bg,
    ink: spec.palette.ink,
    headline: spec.topText,
    swatches: [spec.palette.bg, spec.palette.primary],
    pageCount: 1,
    quickFillFamily: 'logo',
  });
}

interface InterlockingMonogramLogoSpec {
  id: string;
  title: string;
  brandName: string;
  tagline: string;
  fontFamily: string;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  frame: InterlockingMonogramFrame;
  palette: QuickFillPalettePreset;
  taglineFontSize: number;
  taglineTrackingPx: number;
  tags: string[];
}

function makeInterlockingMonogramDocument(spec: InterlockingMonogramLogoSpec): CanvasDocument {
  const { palette } = spec;
  const [firstLetter, secondLetter] = deriveMonogramInitials(spec.brandName);
  // Generous 35%+ outer whitespace on 1080x1080 artboard
  const boxSize = spec.frame === 'none' ? 440 : 480;
  const boxX = Math.round((1080 - boxSize) / 2);
  const boxY = spec.frame === 'none' ? 236 : 206;
  const taglineY = spec.frame === 'rule' ? 706 : 736;

  const layers: CanvasLayer[] = [
    {
      id: `${spec.id}-monogram`,
      kind: 'shape',
      shapeType: 'custom-svg',
      name: 'Interlocking Monogram',
      smartRole: 'logo-monogram-svg',
      interlockingMonogram: {
        firstLetter,
        secondLetter,
        fontFamily: spec.fontFamily,
        fontWeight: spec.fontWeight ?? 600,
        fontStyle: spec.fontStyle ?? 'normal',
        cutoutColor: palette.bg,
        frame: spec.frame,
        brandName: spec.brandName,
      },
      x: boxX,
      y: boxY,
      w: boxSize,
      h: boxSize,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
    },
    {
      id: `${spec.id}-tagline`,
      kind: 'text',
      name: 'Tagline',
      smartRole: 'logo-tagline',
      x: 190,
      y: taglineY,
      w: 700,
      h: 48,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.tagline.toUpperCase(),
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: spec.taglineFontSize,
      fontWeight: 600,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.3,
      letterSpacing: spec.taglineTrackingPx,
      color: palette.muted ?? palette.primary,
    },
  ];

  return {
    schemaVersion: 2,
    templateId: spec.id,
    templateCategory: 'Logos',
    templateMediaType: 'static',
    quickFill: {
      family: 'logo',
      supportsTransparentBg: true,
      palettes: MATTE_LOGO_PALETTES,
    },
    activePageId: `${spec.id}-page`,
    pages: [
      {
        id: `${spec.id}-page`,
        name: spec.title,
        width: 1080,
        height: 1080,
        background: {
          mode: 'solid',
          colorA: palette.bg,
          colorB: palette.bg,
          angle: 135,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      },
    ],
  };
}

function makeMonogramThumbDataUrl(spec: InterlockingMonogramLogoSpec): string {
  const [firstLetter, secondLetter] = deriveMonogramInitials(spec.brandName);
  const inner = buildInterlockingMonogramSvg({
    firstLetter,
    secondLetter,
    fontFamily: spec.fontFamily,
    fontWeight: spec.fontWeight ?? 600,
    fontStyle: spec.fontStyle ?? 'normal',
    cutoutColor: spec.palette.bg,
    frame: spec.frame,
    brandName: spec.brandName,
  }).replace(/\bcurrentColor\b/gi, spec.palette.primary);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">` +
    `<rect width="1000" height="1000" fill="${spec.palette.bg}" />` +
    `<g transform="translate(200 170) scale(1)">${inner}</g>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const MONOGRAM_SPECS: InterlockingMonogramLogoSpec[] = [
  {
    id: 'starter-logo-monogram-circle',
    title: 'Atelier Botanica — Circle Monogram',
    brandName: 'Atelier Botanica',
    tagline: 'ATELIER BOTANICA • PARIS',
    fontFamily: '"Playfair Display", Georgia, serif',
    fontWeight: 600,
    frame: 'circle',
    palette: MATTE_LOGO_PALETTES[0],
    taglineFontSize: 19,
    // 0.316em tracking
    taglineTrackingPx: 6.0,
    tags: ['logo', 'monogram', 'serif', 'circle', 'playfair', 'interlocking'],
  },
  {
    id: 'starter-logo-monogram-diamond',
    title: 'Château Verre — Diamond Monogram',
    brandName: 'Château Verre',
    tagline: 'CHÂTEAU VERRE • FINE PERFUMERY',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 600,
    frame: 'diamond',
    palette: MATTE_LOGO_PALETTES[5],
    taglineFontSize: 18,
    // 0.322em tracking
    taglineTrackingPx: 5.8,
    tags: ['logo', 'monogram', 'serif', 'diamond', 'cormorant', 'interlocking'],
  },
  {
    id: 'starter-logo-monogram-rule',
    title: 'Maison Noir — Ruled Monogram',
    brandName: 'Maison Noir',
    tagline: 'MAISON NOIR • ARCHITECTURAL STUDIO',
    fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    fontWeight: 600,
    frame: 'rule',
    palette: MATTE_LOGO_PALETTES[2],
    taglineFontSize: 18,
    // 0.30em tracking
    taglineTrackingPx: 5.4,
    tags: ['logo', 'monogram', 'serif', 'rule', 'cinzel', 'interlocking'],
  },
  {
    id: 'starter-logo-monogram-clean',
    title: 'Solstice Roasters — Offset Monogram',
    brandName: 'Solstice Roasters',
    tagline: 'SOLSTICE ROASTERS • SMALL BATCH',
    fontFamily: '"Fraunces", Georgia, serif',
    fontWeight: 600,
    frame: 'none',
    palette: MATTE_LOGO_PALETTES[1],
    taglineFontSize: 19,
    // 0.305em tracking
    taglineTrackingPx: 5.8,
    tags: ['logo', 'monogram', 'serif', 'minimal', 'fraunces', 'interlocking'],
  },
];

for (const spec of MONOGRAM_SPECS) {
  STARTER_DOC_MAP.set(spec.id, makeInterlockingMonogramDocument(spec));
  const thumb = makeMonogramThumbDataUrl(spec);
  STARTER_LOGO_CATALOG_ENTRIES.push({
    id: spec.id,
    title: spec.title,
    category: 'Logos',
    tags: spec.tags,
    tier: 'free',
    aspectRatio: '1:1',
    aspect_ratio: '1:1',
    jsonUrl: '',
    thumbUrl: thumb,
    thumb_url: thumb,
    license: 'CC0-1.0',
    type: 'static',
    width: 1080,
    height: 1080,
    source: 'gleedwave-logo-starter',
    accent: spec.palette.primary,
    bg: spec.palette.bg,
    ink: spec.palette.ink,
    headline: spec.brandName,
    swatches: [spec.palette.bg, spec.palette.primary],
    pageCount: 1,
    quickFillFamily: 'logo',
  });
}

interface EditableLetterBadgeSpec {
  id: string;
  title: string;
  brand: string;
  tagline: string;
  letter: string;
  fontFamily: string;
  brandFontSize: number;
  brandFontWeight: number;
  markId: string;
  markPath: string;
  templateSvg: string;
  palette: QuickFillPalettePreset;
  taglineTrackingPx: number;
  tags: string[];
}

function makeEditableLetterBadgeDocument(spec: EditableLetterBadgeSpec): CanvasDocument {
  const { palette } = spec;
  const markLayerId = `${spec.id}-letter-mark`;
  const editableLetterMark = {
    templateSvg: spec.templateSvg,
    letter: spec.letter,
    fontFamily: spec.fontFamily,
  };
  const layers: CanvasLayer[] = [
    {
      id: markLayerId,
      kind: 'shape',
      shapeType: 'custom-svg',
      name: 'Editable Letter Mark',
      smartRole: 'logo-icon',
      logoMarkId: spec.markId,
      logoMarkUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
      editableLetterMark,
      customSvg: renderEditableLetterMarkSvg(editableLetterMark, markLayerId),
      x: 422,
      y: 224,
      w: 236,
      h: 236,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
    },
    {
      id: `${spec.id}-brand`,
      kind: 'text',
      name: 'Brand Name',
      smartRole: 'logo-brand',
      x: 190,
      y: 504,
      w: 700,
      h: 118,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.brand,
      fontFamily: spec.fontFamily,
      fontSize: spec.brandFontSize,
      fontWeight: spec.brandFontWeight,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.08,
      letterSpacing: 1.8,
      color: palette.ink,
    },
    {
      id: `${spec.id}-rule`,
      kind: 'shape',
      shapeType: 'rect',
      name: 'Hairline Divider',
      smartRole: 'logo-accent',
      x: 468,
      y: 650,
      w: 144,
      h: 2,
      rotation: 0,
      opacity: 0.38,
      visible: true,
      locked: false,
      fill: palette.primary,
      stroke: 'transparent',
      strokeWidth: 0,
      radius: 1,
    },
    {
      id: `${spec.id}-tagline`,
      kind: 'text',
      name: 'Tagline',
      smartRole: 'logo-tagline',
      x: 190,
      y: 684,
      w: 700,
      h: 48,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.tagline.toUpperCase(),
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: 19,
      fontWeight: 600,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'center',
      lineHeight: 1.3,
      letterSpacing: spec.taglineTrackingPx,
      color: palette.muted ?? palette.primary,
    },
  ];

  return {
    schemaVersion: 2,
    templateId: spec.id,
    templateCategory: 'Logos',
    templateMediaType: 'static',
    quickFill: {
      family: 'logo',
      supportsTransparentBg: true,
      palettes: MATTE_LOGO_PALETTES,
    },
    activePageId: `${spec.id}-page`,
    pages: [
      {
        id: `${spec.id}-page`,
        name: spec.title,
        width: 1080,
        height: 1080,
        background: {
          mode: 'solid',
          colorA: palette.bg,
          colorB: palette.bg,
          angle: 135,
          texture: 'none',
          textureOpacity: 0,
        },
        layers,
      },
    ],
  };
}

const LETTER_BADGE_SPECS: EditableLetterBadgeSpec[] = [
  {
    id: 'starter-logo-letter-double-ring',
    title: 'Aurelia Atelier — Letter Ring',
    brand: 'Aurelia Atelier',
    tagline: 'FINE JEWELRY • GENEVA',
    letter: 'A',
    fontFamily: '"Playfair Display", Georgia, serif',
    brandFontSize: 74,
    brandFontWeight: 600,
    markId: 'letter-double-ring',
    markPath: 'letter-styles/letter-double-ring.svg',
    templateSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none"><circle cx="128" cy="128" r="108" stroke="currentColor" stroke-width="6"/><circle cx="128" cy="128" r="94" stroke="currentColor" stroke-width="2.5"/><text x="128" y="136" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="112" font-weight="600">{{LETTER}}</text></svg>',
    palette: MATTE_LOGO_PALETTES[2],
    taglineTrackingPx: 6.0,
    tags: ['logo', 'letter-styles', 'monogram', 'ring', 'editable', 'playfair'],
  },
  {
    id: 'starter-logo-letter-crest-shield',
    title: 'Vanguard Heritage — Letter Crest',
    brand: 'VANGUARD',
    tagline: 'BESPOKE TAILORING • EST. 1998',
    letter: 'V',
    fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    brandFontSize: 72,
    brandFontWeight: 600,
    markId: 'letter-crest-shield',
    markPath: 'letter-styles/letter-crest-shield.svg',
    templateSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none"><path d="M128 22 214 54v66c0 54-36 94-86 114-50-20-86-60-86-114V54l86-32Z" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/><path d="M128 38 198 64v56c0 44-28 76-70 94-42-18-70-50-70-94V64l70-26Z" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><text x="128" y="128" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="98" font-weight="600">{{LETTER}}</text></svg>',
    palette: MATTE_LOGO_PALETTES[4],
    taglineTrackingPx: 5.8,
    tags: ['logo', 'letter-styles', 'crest', 'shield', 'editable', 'cinzel'],
  },
];

for (const spec of LETTER_BADGE_SPECS) {
  STARTER_DOC_MAP.set(spec.id, makeEditableLetterBadgeDocument(spec));
  STARTER_LOGO_CATALOG_ENTRIES.push({
    id: spec.id,
    title: spec.title,
    category: 'Logos',
    tags: spec.tags,
    tier: 'free',
    aspectRatio: '1:1',
    aspect_ratio: '1:1',
    jsonUrl: '',
    thumbUrl: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    thumb_url: `${LOGO_MARKS_CDN}/${spec.markPath}`,
    license: 'CC0-1.0',
    type: 'static',
    width: 1080,
    height: 1080,
    source: 'gleedwave-logo-starter',
    accent: spec.palette.primary,
    bg: spec.palette.bg,
    ink: spec.palette.ink,
    headline: spec.brand,
    swatches: [spec.palette.bg, spec.palette.primary],
    pageCount: 1,
    quickFillFamily: 'logo',
  });
}

export function getStarterLogoTemplateDocument(id: string): CanvasDocument | null {
  const doc = STARTER_DOC_MAP.get(id);
  return doc ? structuredClone(doc) : null;
}
