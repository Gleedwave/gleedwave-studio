#!/usr/bin/env node
/**
 * generate-starter-packs.mjs
 *
 * Generates 60 original, editable Gleedwave Studio starter-pack templates across 3 families:
 *   - Family A: Logos (20 templates, 1080x1080, category: "Logos")
 *   - Family B: Flyers & Signs (20 templates, 1275x1650 [8.5x11] & 1080x1350, category: "Flyers & Signs")
 *   - Family C: Collages (20 templates, 1080x1350 / 1080x1080 / 1920x1080, category: "Collages")
 *
 * Stages outputs in ./r2-staging-starter-packs/ for lazy R2 hosting under:
 *   r2://gleedwave-studio/design-templates/starter-packs/
 * and merges all 60 entries into templates-index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'r2-staging-starter-packs');
const PACK_PREFIX = 'design-templates/starter-packs';
const PUBLIC_BASE = 'https://templates.gleedwave.ai';

// ---- Google Fonts catalog stacks ----
const F = {
  inter: '"Inter", system-ui, sans-serif',
  space: '"Space Grotesk", "Inter", system-ui, sans-serif',
  outfit: '"Outfit", "Inter", system-ui, sans-serif',
  dmSans: '"DM Sans", "Inter", system-ui, sans-serif',
  syne: '"Syne", "Space Grotesk", sans-serif',
  playfair: '"Playfair Display", Georgia, serif',
  cormorant: '"Cormorant Garamond", Georgia, serif',
  fraunces: '"Fraunces", Georgia, serif',
  lora: '"Lora", Georgia, serif',
  bebas: '"Bebas Neue", Impact, sans-serif',
  oswald: '"Oswald", "Bebas Neue", sans-serif',
  abril: '"Abril Fatface", Georgia, serif',
  righteous: '"Righteous", "Space Grotesk", sans-serif',
  pacifico: '"Pacifico", cursive',
  caveat: '"Caveat", cursive',
  mono: '"JetBrains Mono", monospace',
};

const FONT_GENERIC = new Map([
  [F.inter, { em: 0.52, generic: 'Inter, Helvetica, Arial, sans-serif' }],
  [F.space, { em: 0.55, generic: 'Space Grotesk, Helvetica, Arial, sans-serif' }],
  [F.outfit, { em: 0.53, generic: 'Outfit, Helvetica, Arial, sans-serif' }],
  [F.dmSans, { em: 0.52, generic: 'DM Sans, Helvetica, Arial, sans-serif' }],
  [F.syne, { em: 0.62, generic: 'Syne, Helvetica, Arial, sans-serif' }],
  [F.playfair, { em: 0.53, generic: 'Playfair Display, Georgia, serif' }],
  [F.cormorant, { em: 0.46, generic: 'Cormorant Garamond, Georgia, serif' }],
  [F.fraunces, { em: 0.55, generic: 'Fraunces, Georgia, serif' }],
  [F.lora, { em: 0.52, generic: 'Lora, Georgia, serif' }],
  [F.bebas, { em: 0.42, generic: 'Bebas Neue, Impact, Arial Narrow, sans-serif' }],
  [F.oswald, { em: 0.46, generic: 'Oswald, Arial Narrow, sans-serif' }],
  [F.abril, { em: 0.56, generic: 'Abril Fatface, Georgia, serif' }],
  [F.righteous, { em: 0.56, generic: 'Righteous, Helvetica, sans-serif' }],
  [F.pacifico, { em: 0.52, generic: 'Pacifico, Brush Script MT, cursive' }],
  [F.caveat, { em: 0.46, generic: 'Caveat, Comic Sans MS, cursive' }],
  [F.mono, { em: 0.6, generic: 'JetBrains Mono, Menlo, monospace' }],
]);

// ---- Verified CORS-safe R2 Stock Photos (hosted on templates.gleedwave.ai) ----
const R2_PHOTOS = {
  landscapes: [
    `${PUBLIC_BASE}/photos/thumbs/landscapes-lake-placid-new-york-interesting-rapids--28b67679.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-lake-placid-new-york-old-barn-in-a-valle-dc8bdce2.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-lake-placid-adirondack-mountains-unesco--422cc250.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-saranac-lake-new-york-adirondack-park-un-599ef16b.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-adirondack-mountains-whiteface-mountain--573b07f3.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-2022-09-22-14-23-30-sk-tatry-jh-n9-d1b5e986.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-2022-09-22-14-13-17-sk-tatry-jh-n9-44f1ccf4.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-outback-alberta-68e02c2a.webp`,
    `${PUBLIC_BASE}/photos/thumbs/landscapes-dock-lake-968db234.webp`,
  ],
  portraits: [
    `${PUBLIC_BASE}/photos/thumbs/portraits-romantic-park-9dff9256.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/portraits-girl-portrait-7aa147ad.webp`,
    `${PUBLIC_BASE}/photos/thumbs/portraits-woman-face-752081d4.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/portraits-woman-glasses-789e1303.webp`,
    `${PUBLIC_BASE}/photos/thumbs/portraits-smiling-man-4899a2dc.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/portraits-face-female-2e25b23f.jpg`,
  ],
  desk: [
    `${PUBLIC_BASE}/photos/thumbs/devices-top-workspace-801f26cf.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/devices-top-workspace-b33aef6f.webp`,
    `${PUBLIC_BASE}/photos/thumbs/devices-top-workspace-38534090.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/devices-top-workspace-d2a68283.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/devices-office-work-661586e5.webp`,
    `${PUBLIC_BASE}/photos/thumbs/devices-office-desk-8c728161.webp`,
    `${PUBLIC_BASE}/photos/thumbs/devices-top-workspace-1bf7c308.webp`,
  ],
  textures: [
    `${PUBLIC_BASE}/photos/thumbs/textures-orillia-ontario-canada-leacock-museum-ga-5f1ee317.webp`,
    `${PUBLIC_BASE}/photos/thumbs/textures-orillia-ontario-canada-leacock-museum-bo-c6385823.webp`,
    `${PUBLIC_BASE}/photos/thumbs/textures-orillia-ontario-canada-leacock-museum-bo-53dc34cd.webp`,
    `${PUBLIC_BASE}/photos/thumbs/textures-brickwall-building-27394b49.webp`,
    `${PUBLIC_BASE}/photos/thumbs/textures-wood-panels-7ddf4562.webp`,
    `${PUBLIC_BASE}/photos/thumbs/textures-petrified-wood-1-ae3c1616.webp`,
  ],
  abstract: [
    `${PUBLIC_BASE}/photos/thumbs/abstract-abstract-background-3519a654.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/abstract-bokeh-abstract-82e8a0fb.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/abstract-bokeh-abstract-3f44eec7.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/abstract-abstract-background-0cd7325d.jpg`,
    `${PUBLIC_BASE}/photos/thumbs/abstract-peacock-feather-cd350748.webp`,
    `${PUBLIC_BASE}/photos/thumbs/abstract-abstract-bokeh-7067389a.jpg`,
  ],
};

function pickPhotos(pool, count, offset = 0) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(pool[(i + offset) % pool.length]);
  }
  return out;
}

// ---- Reusable Quick Fill Brand Palettes ----
const LOGO_PALETTES = [
  { id: 'coastal', name: 'Coastal Ink', bg: '#f8fafc', primary: '#0c4a6e', accent: '#0284c7', ink: '#0f172a', muted: '#475569' },
  { id: 'espresso', name: 'Roast & Cream', bg: '#fbf7f0', primary: '#3b2416', accent: '#b45309', ink: '#29170d', muted: '#785a46' },
  { id: 'botanical', name: 'Sage Botanical', bg: '#f3f6f1', primary: '#2d4a36', accent: '#6b8f71', ink: '#1f3325', muted: '#526b58' },
  { id: 'obsidian', name: 'Obsidian Gold', bg: '#111318', primary: '#f8fafc', accent: '#eab308', ink: '#f8fafc', muted: '#94a3b8' },
  { id: 'blush', name: 'Blush Studio', bg: '#fdf2f4', primary: '#6b2137', accent: '#e11d48', ink: '#3b1020', muted: '#9d5368' },
];

const FLYER_PALETTES = [
  { id: 'editorial', name: 'Ivory & Ink', bg: '#faf8f4', bgEnd: '#f1ece2', primary: '#18181b', accent: '#d97706', ink: '#18181b', muted: '#52525b', card: '#ffffff' },
  { id: 'midnight', name: 'Midnight Cyan', bg: '#0b1120', bgEnd: '#172554', primary: '#f8fafc', accent: '#38bdf8', ink: '#f8fafc', muted: '#cbd5e1', card: '#111c33' },
  { id: 'terracotta', name: 'Terracotta Warm', bg: '#fff7ed', bgEnd: '#ffedd5', primary: '#431407', accent: '#ea580c', ink: '#431407', muted: '#9a3412', card: '#ffffff' },
  { id: 'emerald', name: 'Forest Mint', bg: '#062c22', bgEnd: '#0b4635', primary: '#ecfdf5', accent: '#34d399', ink: '#ecfdf5', muted: '#a7f3d0', card: '#0a3a2c' },
  { id: 'cobalt', name: 'Electric Cobalt', bg: '#eff6ff', bgEnd: '#dbeafe', primary: '#0f172a', accent: '#2563eb', ink: '#0f172a', muted: '#475569', card: '#ffffff' },
];

// ---- Layer Builders ----
function baseLayer(id, kind, name, x, y, w, h, extra = {}) {
  return {
    id,
    kind,
    name,
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
    rotation: extra.rotation ?? 0,
    opacity: extra.opacity ?? 1,
    visible: true,
    locked: false,
    ...extra,
  };
}

function rectL(id, name, x, y, w, h, fill, opts = {}) {
  return baseLayer(id, 'shape', name, x, y, w, h, {
    shapeType: opts.pill ? 'pill' : 'rect',
    fill,
    ...(opts.fillEnd ? { fillEnd: opts.fillEnd, fillGradientAngle: opts.angle ?? 135 } : {}),
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    radius: opts.radius ?? 0,
    ...opts,
  });
}

function circleL(id, name, x, y, w, h, fill, opts = {}) {
  return baseLayer(id, 'shape', name, x, y, w, h, {
    shapeType: 'circle',
    fill,
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    ...opts,
  });
}

function shapeL(id, name, shapeType, x, y, w, h, fill, opts = {}) {
  return baseLayer(id, 'shape', name, x, y, w, h, {
    shapeType,
    fill,
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    radius: opts.radius ?? 0,
    ...opts,
  });
}

function svgL(id, name, x, y, w, h, customSvg, opts = {}) {
  return baseLayer(id, 'shape', name, x, y, w, h, {
    shapeType: 'custom-svg',
    fill: opts.fill ?? '#0f172a',
    stroke: opts.stroke ?? 'transparent',
    strokeWidth: opts.strokeWidth ?? 0,
    customSvg,
    ...opts,
  });
}

function textL(id, name, x, y, w, h, text, opts = {}) {
  return baseLayer(id, 'text', name, x, y, w, h, {
    text,
    fontFamily: opts.font ?? F.inter,
    fontSize: opts.size ?? 42,
    fontWeight: opts.weight ?? 700,
    fontStyle: opts.italic ? 'italic' : 'normal',
    textDecoration: 'none',
    textAlign: opts.align ?? 'left',
    lineHeight: opts.lh ?? 1.15,
    letterSpacing: opts.ls ?? 0,
    color: opts.color ?? '#0f172a',
    ...opts,
  });
}

function imageL(id, name, x, y, w, h, src, opts = {}) {
  return baseLayer(id, 'image', name, x, y, w, h, {
    src,
    fit: 'cover',
    radius: opts.radius ?? 0,
    filters: opts.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
    ...opts,
  });
}

// ---- Original Clean Vector Icons (100% custom SVG paths) ----
const ICONS = {
  wave: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><circle cx="60" cy="46" r="24" fill="${a}" opacity="0.9"/><path d="M14 70 Q32 52 52 68 T92 66 Q102 62 108 68 L108 86 L14 86 Z" fill="${c}"/><path d="M14 86 Q36 74 60 86 T108 84 L108 98 L14 98 Z" fill="${a}" opacity="0.65"/></svg>`,
  coffee: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M44 26 C40 34 48 40 44 48 M60 22 C56 30 64 36 60 44 M76 26 C72 34 80 40 76 48" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/><path d="M28 54 H84 V78 C84 92 72 100 56 100 C40 100 28 92 28 78 Z" fill="${c}"/><path d="M84 60 H94 C101 60 104 66 104 72 C104 78 100 84 94 84 H84" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/><rect x="24" y="102" width="66" height="6" rx="3" fill="${a}"/></svg>`,
  botanical: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M60 104 V24" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/><path d="M60 82 C36 80 24 62 28 46 C44 48 56 62 60 82 Z" fill="none" stroke="${c}" stroke-width="3"/><path d="M60 72 C84 70 96 52 92 36 C76 38 64 52 60 72 Z" fill="${a}" opacity="0.85"/><path d="M60 48 C46 42 40 28 46 18 C56 22 62 34 60 48 Z" fill="none" stroke="${c}" stroke-width="3"/><circle cx="60" cy="20" r="5" fill="${a}"/></svg>`,
  barber: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M30 88 L88 30 M32 30 L90 88" stroke="${c}" stroke-width="5.5" stroke-linecap="round"/><circle cx="30" cy="90" r="11" fill="none" stroke="${a}" stroke-width="4.5"/><circle cx="90" cy="90" r="11" fill="none" stroke="${a}" stroke-width="4.5"/><polygon points="60,14 66,24 78,24 68,31 72,42 60,35 48,42 52,31 42,24 54,24" fill="${a}"/></svg>`,
  leafLine: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M26 94 C36 50 66 26 96 24 C92 58 68 86 26 94 Z" fill="none" stroke="${c}" stroke-width="3.5" stroke-linejoin="round"/><path d="M24 96 L80 40" stroke="${a}" stroke-width="3" stroke-linecap="round"/><path d="M46 74 L46 56 M60 60 L76 60" stroke="${a}" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  cafeArch: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M22 98 V56 A38 38 0 0 1 98 56 V98 Z" fill="none" stroke="${c}" stroke-width="3.5"/><circle cx="60" cy="54" r="16" fill="${a}"/><path d="M22 76 H98 M36 86 H84" stroke="${c}" stroke-width="3" stroke-linecap="round"/></svg>`,
  petLine: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><circle cx="38" cy="46" r="10" fill="${a}"/><circle cx="60" cy="34" r="10" fill="${a}"/><circle cx="82" cy="46" r="10" fill="${a}"/><path d="M36 74 C36 58 84 58 84 74 C84 88 72 94 60 94 C48 94 36 88 36 74 Z" fill="none" stroke="${c}" stroke-width="4.5"/><circle cx="52" cy="72" r="3" fill="${c}"/><circle cx="68" cy="72" r="3" fill="${c}"/></svg>`,
  solstice: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M24 72 A36 36 0 0 1 96 72" fill="${a}" opacity="0.9"/><line x1="14" y1="74" x2="106" y2="74" stroke="${c}" stroke-width="4" stroke-linecap="round"/><line x1="26" y1="86" x2="94" y2="86" stroke="${c}" stroke-width="3" stroke-linecap="round"/><line x1="40" y1="96" x2="80" y2="96" stroke="${a}" stroke-width="3" stroke-linecap="round"/></svg>`,
  bakery: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M22 76 C22 50 42 36 60 36 C78 36 98 50 98 76 Z" fill="${a}"/><path d="M38 56 L46 42 M60 54 L60 38 M82 56 L74 42" stroke="${c}" stroke-width="4" stroke-linecap="round"/><rect x="18" y="76" width="84" height="10" rx="5" fill="${c}"/></svg>`,
  prism: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><polygon points="60,14 104,92 16,92" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><polygon points="60,34 86,82 34,82" fill="${a}" opacity="0.88"/><line x1="60" y1="14" x2="60" y2="92" stroke="${c}" stroke-width="3"/></svg>`,
  vortex: (c, a) => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><polygon points="22,26 52,26 68,94 38,94" fill="${c}"/><polygon points="56,26 98,26 76,70 52,70" fill="${a}"/></svg>`,
  qrGraphic: (c, a) => `<svg viewBox="0 0 140 140" xmlns="http://www.w3.org/2000/svg"><rect width="140" height="140" rx="10" fill="#ffffff"/><g fill="${c}"><rect x="12" y="12" width="36" height="36" rx="4"/><rect x="18" y="18" width="24" height="24" rx="2" fill="#ffffff"/><rect x="24" y="24" width="12" height="12" rx="1"/><rect x="92" y="12" width="36" height="36" rx="4"/><rect x="98" y="18" width="24" height="24" rx="2" fill="#ffffff"/><rect x="104" y="24" width="12" height="12" rx="1"/><rect x="12" y="92" width="36" height="36" rx="4"/><rect x="18" y="98" width="24" height="24" rx="2" fill="#ffffff"/><rect x="24" y="104" width="12" height="12" rx="1"/><rect x="58" y="16" width="10" height="10"/><rect x="74" y="16" width="10" height="22"/><rect x="58" y="34" width="10" height="20"/><rect x="16" y="58" width="20" height="10"/><rect x="44" y="58" width="24" height="10"/><rect x="76" y="58" width="12" height="24"/><rect x="96" y="58" width="28" height="10"/><rect x="16" y="74" width="12" height="10"/><rect x="36" y="74" width="28" height="10"/><rect x="58" y="92" width="14" height="14" fill="${a}"/><rect x="80" y="92" width="12" height="32"/><rect x="100" y="80" width="24" height="12"/><rect x="100" y="100" width="12" height="24"/><rect x="116" y="108" width="12" height="16"/><rect x="58" y="114" width="16" height="10"/></g></svg>`,
};

// ============================================================================
// FAMILY A: LOGOS (20 Templates, 1080x1080, category: "Logos")
// ============================================================================
function buildLogoTemplates() {
  const W = 1080;
  const H = 1080;
  const specs = [
    // 4 Circular Badge Seals
    {
      id: 'gw-sp-logo-surf-club',
      title: 'Pacific Swell Surf Badge',
      tier: 'free',
      tags: ['logo', 'badge', 'seal', 'surf', 'outdoor', 'club', 'circle'],
      sub: 'badge',
      bg: '#f4f9fc', primary: '#0c4a6e', accent: '#0284c7', ink: '#0c4a6e', muted: '#475569',
      brand: 'PACIFIC SWELL', tagline: 'SURF & COASTAL CLUB · EST. 2019', icon: 'wave',
      brandFont: F.bebas, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-coffee-roaster',
      title: 'Ember & Bean Coffee Seal',
      tier: 'free',
      tags: ['logo', 'badge', 'coffee', 'roaster', 'cafe', 'circle'],
      sub: 'badge',
      bg: '#fbf6ee', primary: '#3b2416', accent: '#b45309', ink: '#29170d', muted: '#785a46',
      brand: 'EMBER & BEAN', tagline: 'SMALL BATCH COFFEE ROASTERS', icon: 'coffee',
      brandFont: F.fraunces, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-botanical-shop',
      title: 'Meadow & Moss Floral Seal',
      tier: 'free',
      tags: ['logo', 'badge', 'botanical', 'floral', 'flower', 'shop'],
      sub: 'badge',
      bg: '#f3f6f1', primary: '#2d4a36', accent: '#6b8f71', ink: '#1f3325', muted: '#526b58',
      brand: 'MEADOW & MOSS', tagline: 'BOTANICAL FLOWER STUDIO', icon: 'botanical',
      brandFont: F.playfair, tagFont: F.dmSans,
    },
    {
      id: 'gw-sp-logo-vintage-barber',
      title: 'Crown & Blade Barber Seal',
      tier: 'pro',
      tags: ['logo', 'badge', 'barber', 'vintage', 'studio', 'dark'],
      sub: 'badge',
      bg: '#111318', primary: '#f8fafc', accent: '#d97706', ink: '#f8fafc', muted: '#94a3b8',
      brand: 'CROWN & BLADE', tagline: 'CLASSIC BARBER & GROOMING', icon: 'barber',
      brandFont: F.oswald, tagFont: F.inter,
    },

    // 4 Minimalist Monograms
    {
      id: 'gw-sp-logo-monogram-diamond',
      title: 'Atelier Lumiere Diamond Monogram',
      tier: 'free',
      tags: ['logo', 'monogram', 'diamond', 'luxury', 'serif', 'minimal'],
      sub: 'monogram-diamond',
      bg: '#faf8f5', primary: '#1c1917', accent: '#b45309', ink: '#1c1917', muted: '#78716c',
      initials: 'AL', brand: 'ATELIER LUMIERE', tagline: 'FINE INTERIORS & OBJECTS',
      brandFont: F.cormorant, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-monogram-luxury',
      title: 'Maison Vale Luxury Mark',
      tier: 'pro',
      tags: ['logo', 'monogram', 'luxury', 'studio', 'gold', 'dark'],
      sub: 'monogram-square',
      bg: '#0f1117', primary: '#f8fafc', accent: '#eab308', ink: '#f8fafc', muted: '#94a3b8',
      initials: 'MV', brand: 'MAISON VALE', tagline: 'CREATIVE DIRECTION · PARIS',
      brandFont: F.playfair, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-monogram-circle',
      title: 'Kestrel Studio Monogram',
      tier: 'free',
      tags: ['logo', 'monogram', 'circle', 'minimal', 'modern'],
      sub: 'monogram-circle',
      bg: '#f8fafc', primary: '#0f172a', accent: '#2563eb', ink: '#0f172a', muted: '#64748b',
      initials: 'KS', brand: 'KESTREL STUDIO', tagline: 'ARCHITECTURE & DESIGN',
      brandFont: F.playfair, tagFont: F.space,
    },
    {
      id: 'gw-sp-logo-monogram-arch',
      title: 'North & Oak Arch Monogram',
      tier: 'free',
      tags: ['logo', 'monogram', 'arch', 'editorial', 'boutique'],
      sub: 'monogram-arch',
      bg: '#f5f0e8', primary: '#2c221e', accent: '#9a5b3c', ink: '#2c221e', muted: '#6b5a52',
      initials: 'NO', brand: 'NORTH & OAK', tagline: 'HANDCRAFTED GOODS',
      brandFont: F.cormorant, tagFont: F.dmSans,
    },

    // 4 Bold Modern Wordmarks
    {
      id: 'gw-sp-logo-wordmark-tech',
      title: 'Vortex Labs Tech Wordmark',
      tier: 'free',
      tags: ['logo', 'wordmark', 'tech', 'dark', 'charcoal', 'startup'],
      sub: 'wordmark-tech',
      bg: '#12141a', primary: '#ffffff', accent: '#38bdf8', ink: '#ffffff', muted: '#94a3b8',
      brand: 'VORTEX', tagline: 'NEXT-GEN COMPUTE LABS', icon: 'vortex',
      brandFont: F.syne, tagFont: F.mono,
    },
    {
      id: 'gw-sp-logo-wordmark-streetwear',
      title: 'Kinetic 84 Streetwear Mark',
      tier: 'pro',
      tags: ['logo', 'wordmark', 'streetwear', 'stencil', 'bold', 'urban'],
      sub: 'wordmark-street',
      bg: '#18181b', primary: '#fafafa', accent: '#ef4444', ink: '#fafafa', muted: '#a1a1aa',
      brand: 'KINETIC // 84', tagline: 'LIMITED EDITION APPARATUS',
      brandFont: F.bebas, tagFont: F.mono,
    },
    {
      id: 'gw-sp-logo-wordmark-editorial',
      title: 'Velour Editorial Serif Mark',
      tier: 'free',
      tags: ['logo', 'wordmark', 'editorial', 'italic', 'serif', 'fashion'],
      sub: 'wordmark-editorial',
      bg: '#fcfaf7', primary: '#1c1917', accent: '#9f1239', ink: '#1c1917', muted: '#78716c',
      brand: 'velour', tagline: 'MAGAZINE & CREATIVE HOUSE',
      brandFont: F.playfair, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-wordmark-beauty',
      title: 'Sable Pastel Beauty Mark',
      tier: 'free',
      tags: ['logo', 'wordmark', 'beauty', 'pastel', 'skincare', 'soft'],
      sub: 'wordmark-beauty',
      bg: '#fdf2f4', primary: '#6b2137', accent: '#f472b6', ink: '#4c1425', muted: '#9d5368',
      brand: 'sable.', tagline: 'CLEAN BOTANICAL SKINCARE',
      brandFont: F.fraunces, tagFont: F.outfit,
    },

    // 4 Hand-Crafted / Botanical & Line-Art Marks
    {
      id: 'gw-sp-logo-lineart-floral',
      title: 'Fern & Clay Botanical Mark',
      tier: 'free',
      tags: ['logo', 'line-art', 'botanical', 'leaf', 'ceramics', 'organic'],
      sub: 'lineart',
      bg: '#f4f6f0', primary: '#2f4538', accent: '#7c9a6e', ink: '#25382d', muted: '#5a6e60',
      brand: 'FERN & CLAY', tagline: 'ORGANIC CERAMICS · EST 2024', icon: 'leafLine',
      brandFont: F.cormorant, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-lineart-cafe',
      title: 'Sunbeam Arched Cafe Mark',
      tier: 'free',
      tags: ['logo', 'line-art', 'cafe', 'arch', 'coffee', 'warm'],
      sub: 'lineart',
      bg: '#fef9f0', primary: '#451a03', accent: '#d97706', ink: '#451a03', muted: '#92400e',
      brand: 'SUNBEAM CAFE', tagline: 'ARTISAN ESPRESSO & PASTRY', icon: 'cafeArch',
      brandFont: F.fraunces, tagFont: F.dmSans,
    },
    {
      id: 'gw-sp-logo-lineart-pet',
      title: 'Bark & Brush Pet Grooming',
      tier: 'free',
      tags: ['logo', 'line-art', 'pet', 'dog', 'grooming', 'paw'],
      sub: 'lineart',
      bg: '#fffbeb', primary: '#1e293b', accent: '#ea580c', ink: '#1e293b', muted: '#64748b',
      brand: 'BARK & BRUSH', tagline: 'GENTLE PET SPA & GROOMING', icon: 'petLine',
      brandFont: F.outfit, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-lineart-wellness',
      title: 'Solstice Wellness Line Mark',
      tier: 'pro',
      tags: ['logo', 'line-art', 'wellness', 'sun', 'horizon', 'yoga'],
      sub: 'lineart',
      bg: '#faf5f0', primary: '#3f2e26', accent: '#c26d48', ink: '#3f2e26', muted: '#856c5e',
      brand: 'SOLSTICE', tagline: 'MINDFUL MOVEMENT & SPA', icon: 'solstice',
      brandFont: F.playfair, tagFont: F.inter,
    },

    // 4 Playful / Retro Badges
    {
      id: 'gw-sp-logo-retro-bakery',
      title: 'Golden Crumb Bakery Emblem',
      tier: 'free',
      tags: ['logo', 'retro', 'bakery', 'pastry', 'emblem', 'warm'],
      sub: 'retro-bakery',
      bg: '#fef3c7', primary: '#78350f', accent: '#d97706', ink: '#451a03', muted: '#92400e',
      brand: 'GOLDEN CRUMB', tagline: 'FRESH SOURDOUGH DAILY', icon: 'bakery',
      brandFont: F.abril, tagFont: F.dmSans,
    },
    {
      id: 'gw-sp-logo-retro-boutique',
      title: 'Marigold Striped Boutique Badge',
      tier: 'pro',
      tags: ['logo', 'retro', 'striped', 'awning', 'boutique', 'playful'],
      sub: 'retro-stripes',
      bg: '#fff1f2', primary: '#881337', accent: '#fb7185', ink: '#4c0519', muted: '#9f1239',
      brand: 'Marigold', tagline: 'CURATED HOME & GIFTS',
      brandFont: F.pacifico, tagFont: F.inter,
    },
    {
      id: 'gw-sp-logo-retro-70s',
      title: 'Sunset 70s Script Club',
      tier: 'pro',
      tags: ['logo', 'retro', '70s', 'script', 'club', 'vintage'],
      sub: 'retro-script',
      bg: '#fff7ed', primary: '#9a3412', accent: '#f97316', ink: '#431407', muted: '#c2410c',
      brand: 'Sunset Club', tagline: 'GOOD VIBES SINCE 1978',
      brandFont: F.righteous, tagFont: F.space,
    },
    {
      id: 'gw-sp-logo-retro-prism',
      title: 'Prism Bold Geometric Mark',
      tier: 'free',
      tags: ['logo', 'geometric', 'prism', 'modern', 'agency', 'playful'],
      sub: 'retro-prism',
      bg: '#0f172a', primary: '#f8fafc', accent: '#a855f7', ink: '#f8fafc', muted: '#cbd5e1',
      brand: 'PRISM CREATIVE', tagline: 'BRAND & MOTION STUDIO', icon: 'prism',
      brandFont: F.space, tagFont: F.mono,
    },
  ];

  return specs.map((s) => {
    const layers = [];
    const id = s.id;

    if (s.sub === 'badge') {
      layers.push(circleL(`${id}-outer`, 'Outer Seal Ring', 150, 150, 780, 780, 'transparent', {
        stroke: s.primary, strokeWidth: 10, smartRole: 'logo-frame',
      }));
      layers.push(circleL(`${id}-inner`, 'Inner Seal Ring', 186, 186, 708, 708, 'transparent', {
        stroke: s.accent, strokeWidth: 3, smartRole: 'logo-accent',
      }));
      layers.push(svgL(`${id}-icon`, 'Emblem Icon', 410, 265, 260, 260, ICONS[s.icon](s.primary, s.accent), {
        fill: s.primary, smartRole: 'logo-icon',
      }));
      layers.push(rectL(`${id}-div`, 'Divider Line', 340, 560, 400, 4, s.accent, {
        radius: 2, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 210, 588, 660, 110, s.brand, {
        font: s.brandFont, size: s.brandFont === F.bebas ? 94 : 66, weight: 800,
        align: 'center', ls: 5, color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 240, 708, 600, 56, s.tagline, {
        font: s.tagFont, size: 22, weight: 700, align: 'center', ls: 4,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'monogram-diamond') {
      layers.push(shapeL(`${id}-frame`, 'Diamond Frame', 'diamond', 240, 130, 600, 600, 'transparent', {
        stroke: s.primary, strokeWidth: 6, smartRole: 'logo-frame',
      }));
      layers.push(shapeL(`${id}-frame2`, 'Inner Diamond', 'diamond', 274, 164, 532, 532, 'transparent', {
        stroke: s.accent, strokeWidth: 2, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-mono`, 'Monogram Initials', 320, 322, 440, 210, s.initials, {
        font: s.brandFont, size: 190, weight: 600, align: 'center', ls: 10,
        color: s.primary, smartRole: 'logo-monogram',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 140, 775, 800, 82, s.brand, {
        font: s.brandFont, size: 54, weight: 700, align: 'center', ls: 10,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 865, 720, 48, s.tagline, {
        font: s.tagFont, size: 21, weight: 600, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'monogram-square') {
      layers.push(rectL(`${id}-frame`, 'Luxury Border', 255, 165, 570, 520, 'transparent', {
        stroke: s.accent, strokeWidth: 5, radius: 6, smartRole: 'logo-frame',
      }));
      layers.push(rectL(`${id}-frame-in`, 'Inner Hairline', 275, 185, 530, 480, 'transparent', {
        stroke: s.primary, strokeWidth: 1.5, opacity: 0.45, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-mono`, 'Monogram Initials', 300, 290, 480, 240, s.initials, {
        font: s.brandFont, size: 196, weight: 700, align: 'center', ls: 12,
        color: s.primary, smartRole: 'logo-monogram',
      }));
      layers.push(rectL(`${id}-bar`, 'Gold Accent Bar', 460, 560, 160, 4, s.accent, {
        radius: 2, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 140, 745, 800, 80, s.brand, {
        font: s.brandFont, size: 56, weight: 700, align: 'center', ls: 12,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 835, 720, 48, s.tagline, {
        font: s.tagFont, size: 20, weight: 600, align: 'center', ls: 6,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'monogram-circle') {
      layers.push(circleL(`${id}-frame`, 'Circle Frame', 290, 150, 500, 500, 'transparent', {
        stroke: s.primary, strokeWidth: 7, smartRole: 'logo-frame',
      }));
      layers.push(circleL(`${id}-dot`, 'Accent Dot', 524, 134, 32, 32, s.accent, {
        smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-mono`, 'Monogram Initials', 310, 295, 460, 210, s.initials, {
        font: s.brandFont, size: 184, weight: 700, align: 'center', ls: 6,
        color: s.primary, smartRole: 'logo-monogram',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 140, 720, 800, 84, s.brand, {
        font: s.tagFont, size: 54, weight: 700, align: 'center', ls: 10,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 814, 720, 48, s.tagline, {
        font: s.tagFont, size: 22, weight: 500, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'monogram-arch') {
      layers.push(shapeL(`${id}-frame`, 'Arch Frame', 'frame-arch', 290, 145, 500, 540, 'transparent', {
        stroke: s.primary, strokeWidth: 6, smartRole: 'logo-frame',
      }));
      layers.push(shapeL(`${id}-frame2`, 'Inner Arch', 'frame-arch', 316, 172, 448, 486, 'transparent', {
        stroke: s.accent, strokeWidth: 2, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-mono`, 'Monogram Initials', 320, 325, 440, 210, s.initials, {
        font: s.brandFont, size: 188, weight: 600, align: 'center', ls: 8,
        color: s.primary, smartRole: 'logo-monogram',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 140, 745, 800, 80, s.brand, {
        font: s.brandFont, size: 58, weight: 700, align: 'center', ls: 9,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 835, 720, 48, s.tagline, {
        font: s.tagFont, size: 21, weight: 600, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'wordmark-tech') {
      layers.push(svgL(`${id}-icon`, 'Tech Emblem', 430, 230, 220, 220, ICONS.vortex(s.primary, s.accent), {
        fill: s.primary, smartRole: 'logo-icon',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Wordmark', 110, 490, 860, 140, s.brand, {
        font: s.brandFont, size: 112, weight: 800, align: 'center', ls: 14,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(rectL(`${id}-pill`, 'Tagline Pill', 310, 665, 460, 56, s.accent, {
        pill: true, opacity: 0.16, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 220, 678, 640, 44, s.tagline, {
        font: s.tagFont, size: 22, weight: 600, align: 'center', ls: 4,
        color: s.accent, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'wordmark-street') {
      layers.push(rectL(`${id}-bar1`, 'Top Accent Rule', 140, 340, 800, 10, s.accent, {
        smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-brand`, 'Streetwear Wordmark', 100, 385, 880, 180, s.brand, {
        font: s.brandFont, size: 152, weight: 800, align: 'center', ls: 10,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(rectL(`${id}-bar2`, 'Bottom Rule', 140, 590, 800, 6, s.primary, {
        smartRole: 'logo-frame',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 140, 632, 800, 54, s.tagline, {
        font: s.tagFont, size: 24, weight: 700, align: 'center', ls: 6,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'wordmark-editorial') {
      layers.push(textL(`${id}-brand`, 'Editorial Wordmark', 120, 355, 840, 210, s.brand, {
        font: s.brandFont, size: 178, weight: 600, italic: true, align: 'center', ls: -2,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(rectL(`${id}-rule`, 'Editorial Divider', 430, 590, 220, 3, s.accent, {
        smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 625, 720, 50, s.tagline, {
        font: s.tagFont, size: 22, weight: 600, align: 'center', ls: 7,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'wordmark-beauty') {
      layers.push(circleL(`${id}-orb`, 'Soft Pastel Aura', 260, 260, 560, 560, s.accent, {
        opacity: 0.14, smartRole: 'logo-bg-decor',
      }));
      layers.push(textL(`${id}-brand`, 'Beauty Wordmark', 140, 395, 800, 175, s.brand, {
        font: s.brandFont, size: 152, weight: 600, align: 'center', ls: -2,
        color: s.primary, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 595, 720, 54, s.tagline, {
        font: s.tagFont, size: 23, weight: 600, align: 'center', ls: 6,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'lineart') {
      layers.push(svgL(`${id}-icon`, 'Line-Art Icon', 370, 195, 340, 340, ICONS[s.icon](s.primary, s.accent), {
        fill: s.primary, smartRole: 'logo-icon',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 120, 585, 840, 120, s.brand, {
        font: s.brandFont, size: 84, weight: 700, align: 'center', ls: 6,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(rectL(`${id}-rule`, 'Accent Line', 440, 722, 200, 3, s.accent, {
        smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 160, 754, 760, 52, s.tagline, {
        font: s.tagFont, size: 22, weight: 600, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'retro-bakery') {
      layers.push(shapeL(`${id}-burst`, 'Retro Seal Burst', 'badge-burst', 170, 170, 740, 740, '#ffffff', {
        stroke: s.primary, strokeWidth: 8, smartRole: 'logo-frame',
      }));
      layers.push(svgL(`${id}-icon`, 'Bakery Emblem', 415, 275, 250, 230, ICONS.bakery(s.primary, s.accent), {
        fill: s.primary, smartRole: 'logo-icon',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 210, 535, 660, 105, s.brand, {
        font: s.brandFont, size: 68, weight: 700, align: 'center', ls: 2,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 260, 650, 560, 48, s.tagline, {
        font: s.tagFont, size: 22, weight: 700, align: 'center', ls: 4,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'retro-stripes') {
      // Striped boutique awning backdrop (removable for transparent export)
      for (let i = 0; i < 6; i++) {
        layers.push(rectL(`${id}-stripe-${i}`, `Awning Stripe ${i + 1}`, i * 180, 0, 90, H, s.accent, {
          opacity: 0.22, smartRole: 'logo-bg-decor',
        }));
      }
      layers.push(circleL(`${id}-medallion`, 'Boutique Medallion', 210, 210, 660, 660, '#ffffff', {
        stroke: s.primary, strokeWidth: 8, smartRole: 'logo-frame',
      }));
      layers.push(circleL(`${id}-medallion-in`, 'Inner Ring', 240, 240, 600, 600, 'transparent', {
        stroke: s.accent, strokeWidth: 3, smartRole: 'logo-accent',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 230, 405, 620, 160, s.brand, {
        font: s.brandFont, size: 112, weight: 700, align: 'center',
        color: s.primary, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 270, 595, 540, 52, s.tagline, {
        font: s.tagFont, size: 22, weight: 700, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    } else if (s.sub === 'retro-script') {
      layers.push(circleL(`${id}-sun`, 'Retro Sun', 290, 180, 500, 500, s.accent, {
        opacity: 0.85, smartRole: 'logo-icon',
      }));
      layers.push(rectL(`${id}-cut1`, 'Sun Stripe 1', 260, 470, 560, 16, s.bg, { smartRole: 'logo-bg-decor' }));
      layers.push(rectL(`${id}-cut2`, 'Sun Stripe 2', 260, 514, 560, 20, s.bg, { smartRole: 'logo-bg-decor' }));
      layers.push(rectL(`${id}-ribbon`, 'Club Banner', 150, 540, 780, 160, s.primary, {
        radius: 26, smartRole: 'logo-frame',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 170, 568, 740, 115, s.brand, {
        font: s.brandFont, size: 92, weight: 700, align: 'center', ls: 2,
        color: '#ffffff', smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 180, 748, 720, 54, s.tagline, {
        font: s.tagFont, size: 26, weight: 700, align: 'center', ls: 5,
        color: s.ink, smartRole: 'logo-tagline',
      }));
    } else {
      // retro-prism
      layers.push(svgL(`${id}-icon`, 'Geometric Prism', 360, 190, 360, 360, ICONS.prism(s.primary, s.accent), {
        fill: s.primary, smartRole: 'logo-icon',
      }));
      layers.push(textL(`${id}-brand`, 'Brand Name', 110, 595, 860, 110, s.brand, {
        font: s.brandFont, size: 78, weight: 800, align: 'center', ls: 6,
        color: s.ink, smartRole: 'logo-brand',
      }));
      layers.push(textL(`${id}-tag`, 'Tagline', 160, 720, 760, 52, s.tagline, {
        font: s.tagFont, size: 22, weight: 600, align: 'center', ls: 5,
        color: s.muted, smartRole: 'logo-tagline',
      }));
    }

    return {
      id,
      title: s.title,
      category: 'Logos',
      tier: s.tier,
      tags: s.tags,
      width: W,
      height: H,
      aspectRatio: '1:1',
      accent: s.accent,
      bg: s.bg,
      ink: s.ink,
      headline: s.brand,
      swatches: [s.primary, s.accent, s.bg],
      document: {
        schemaVersion: 2,
        templateId: id,
        templateCategory: 'Logos',
        templateMediaType: 'static',
        quickFill: {
          family: 'logo',
          supportsTransparentBg: true,
          palettes: LOGO_PALETTES,
        },
        activePageId: `${id}-p1`,
        pages: [
          {
            id: `${id}-p1`,
            name: 'Logo Mark',
            width: W,
            height: H,
            background: {
              mode: 'solid',
              colorA: s.bg,
              colorB: s.bg,
              angle: 135,
              texture: 'none',
              textureOpacity: 0,
            },
            layers,
          },
        ],
      },
    };
  });
}

// ============================================================================
// FAMILY B: FLYERS, POSTERS & BUSINESS SIGNS (20 Templates, 8.5x11 & 1080x1350)
// ============================================================================
function buildFlyerTemplates() {
  const LETTER = { w: 1275, h: 1650, aspect: 'Letter' };
  const PORTRAIT = { w: 1080, h: 1350, aspect: '4:5' };

  const specs = [
    // 4 Essential Store Signs
    {
      id: 'gw-sp-flyer-we-are-open',
      title: 'We Are Open Store Sign',
      tier: 'free',
      size: LETTER,
      tags: ['sign', 'open', 'storefront', 'business', 'print', 'hours'],
      layout: 'store-sign',
      bg: '#064e3b', bgEnd: '#047857', card: '#ffffff', primary: '#064e3b', accent: '#fbbf24', ink: '#064e3b', muted: '#475569',
      kicker: 'WELCOME IN', headline: 'WE ARE\nOPEN', subhead: 'Come on in — we are happy to serve you today.',
      meta: 'MON – FRI: 9:00 AM – 7:00 PM\nSAT – SUN: 10:00 AM – 5:00 PM',
      contact: 'hello@yourshop.com · (555) 234-5678',
      fontHead: F.bebas,
    },
    {
      id: 'gw-sp-flyer-we-are-closed',
      title: 'We Are Closed Store Sign',
      tier: 'free',
      size: LETTER,
      tags: ['sign', 'closed', 'storefront', 'business', 'hours', 'print'],
      layout: 'store-sign',
      bg: '#18181b', bgEnd: '#27272a', card: '#fafaf9', primary: '#18181b', accent: '#ef4444', ink: '#18181b', muted: '#52525b',
      kicker: 'SORRY WE MISSED YOU', headline: 'WE ARE\nCLOSED', subhead: 'We look forward to seeing you when we reopen.',
      meta: 'REGULAR HOURS: TUE – SUN · 9 AM – 6 PM\nCLOSED MONDAYS & HOLIDAYS',
      contact: 'Order online anytime at yourshop.com',
      fontHead: F.bebas,
    },
    {
      id: 'gw-sp-flyer-scan-qr',
      title: 'Scan Here QR Code Sign',
      tier: 'free',
      size: LETTER,
      tags: ['sign', 'qr', 'scan', 'menu', 'wifi', 'storefront'],
      layout: 'qr-sign',
      bg: '#f8fafc', bgEnd: '#e0f2fe', card: '#ffffff', primary: '#0f172a', accent: '#2563eb', ink: '#0f172a', muted: '#475569',
      kicker: 'QUICK ACCESS', headline: 'SCAN HERE', subhead: 'Point your phone camera at the code below for instant access.',
      meta: 'DIGITAL MENU · WI-FI · ONLINE CHECK-IN',
      contact: 'https://studio.gleedwave.ai',
      qrUrl: 'https://studio.gleedwave.ai',
      fontHead: F.space,
    },
    {
      id: 'gw-sp-flyer-announcement',
      title: 'Important Announcement Notice',
      tier: 'free',
      size: LETTER,
      tags: ['sign', 'notice', 'announcement', 'office', 'storefront'],
      layout: 'notice-sign',
      bg: '#fffbeb', bgEnd: '#fef3c7', card: '#ffffff', primary: '#78350f', accent: '#d97706', ink: '#1c1917', muted: '#57534e',
      kicker: 'PUBLIC NOTICE', headline: 'IMPORTANT\nANNOUNCEMENT', subhead: 'Our lobby will undergo scheduled maintenance this Friday morning. Please use the West Entrance.',
      meta: 'EFFECTIVE: FRIDAY, MAY 15 · 8:00 AM – 12:00 PM',
      contact: 'Questions? Call Front Desk at (555) 890-1122',
      fontHead: F.oswald,
    },

    // 4 Business & Hiring
    {
      id: 'gw-sp-flyer-now-hiring',
      title: 'Now Hiring Team Flyer',
      tier: 'free',
      size: PORTRAIT,
      tags: ['hiring', 'jobs', 'careers', 'business', 'flyer', 'recruitment'],
      layout: 'bold-promo',
      bg: '#0f172a', bgEnd: '#1e293b', card: '#1e293b', primary: '#f8fafc', accent: '#38bdf8', ink: '#f8fafc', muted: '#cbd5e1',
      kicker: 'JOIN OUR GROWING TEAM', headline: 'WE ARE\nNOW HIRING', subhead: 'Full-Time & Part-Time Roles · Competitive Pay & Flexible Hours',
      meta: 'OPEN ROLES: SHIFT LEAD · BARISTA · CREATIVE ASSOCIATE',
      contact: 'Apply today at careers@yourbrand.com',
      fontHead: F.bebas,
    },
    {
      id: 'gw-sp-flyer-service-cleaning',
      title: 'Local Service & Cleaning Flyer',
      tier: 'free',
      size: LETTER,
      tags: ['service', 'cleaning', 'local', 'business', 'flyer', 'home'],
      layout: 'service-flyer',
      bg: '#f0fdf4', bgEnd: '#dcfce7', card: '#ffffff', primary: '#14532d', accent: '#16a34a', ink: '#0f172a', muted: '#475569',
      kicker: 'TRUSTED LOCAL PROS', headline: 'SPARKLING HOME\nCLEANING', subhead: 'Eco-friendly deep cleans, weekly upkeep & move-out refreshes.',
      meta: 'STARTING AT $99 · 100% SATISFACTION GUARANTEE',
      contact: 'Book Free Quote: (555) 310-4455 · freshhome.co',
      fontHead: F.outfit,
    },
    {
      id: 'gw-sp-flyer-real-estate',
      title: 'Real Estate Just Sold / For Lease',
      tier: 'pro',
      size: PORTRAIT,
      tags: ['real estate', 'just sold', 'for lease', 'property', 'flyer'],
      layout: 'photo-hero',
      photo: R2_PHOTOS.landscapes[1],
      bg: '#0c1626', bgEnd: '#15253d', card: '#132238', primary: '#f8fafc', accent: '#eab308', ink: '#f8fafc', muted: '#cbd5e1',
      kicker: 'JUST SOLD · OVER ASKING', headline: '428 MAPLE\nCREST DR.', subhead: '4 Beds · 3.5 Baths · 2,840 Sq Ft · Modern Architectural Finish',
      meta: 'SOLD IN 6 DAYS · $895,000',
      contact: 'Jordan Ellis · Premier Realty · (555) 601-7788',
      fontHead: F.playfair,
    },
    {
      id: 'gw-sp-flyer-consulting',
      title: 'Legal & Consulting Promo Flyer',
      tier: 'pro',
      tags: ['legal', 'consulting', 'advisory', 'business', 'corporate'],
      size: LETTER,
      layout: 'editorial-split',
      bg: '#faf8f5', bgEnd: '#f2ede4', card: '#ffffff', primary: '#1e293b', accent: '#b45309', ink: '#0f172a', muted: '#475569',
      kicker: 'STRATEGIC ADVISORY', headline: 'CLARITY FOR\nCOMPLEX DECISIONS', subhead: 'Business formation, contract review, and fractional counsel for founders.',
      meta: 'COMPLIMENTARY 30-MIN STRATEGY CONSULTATION',
      contact: 'veritasadvisory.com · (555) 412-9000',
      fontHead: F.playfair,
    },

    // 4 Events & Workshops
    {
      id: 'gw-sp-flyer-weekend-market',
      title: 'Weekend Market Pop-Up Poster',
      tier: 'free',
      size: PORTRAIT,
      tags: ['market', 'popup', 'weekend', 'event', 'artisan', 'poster'],
      layout: 'arch-event',
      bg: '#fef7ed', bgEnd: '#ffedd5', card: '#ffffff', primary: '#431407', accent: '#ea580c', ink: '#431407', muted: '#7c2d12',
      kicker: 'LOCAL MAKERS & FOOD', headline: 'WEEKEND\nPOP-UP MARKET', subhead: '40+ independent artists, fresh bakes, vintage finds & live acoustic sets.',
      meta: 'SAT & SUN · MAY 16–17 · 10 AM – 4 PM · FREE ENTRY',
      contact: 'Harbor Courtyard · 210 Pier Ave',
      fontHead: F.fraunces,
    },
    {
      id: 'gw-sp-flyer-live-music',
      title: 'Live Music Concert Night Poster',
      tier: 'pro',
      size: PORTRAIT,
      tags: ['music', 'concert', 'live', 'night', 'event', 'poster'],
      layout: 'bold-promo',
      bg: '#140c24', bgEnd: '#2e1065', card: '#1f1238', primary: '#faf5ff', accent: '#f43f5e', ink: '#faf5ff', muted: '#d8b4fe',
      kicker: 'ONE NIGHT ONLY · LIVE STAGE', headline: 'MIDNIGHT\nECHOES LIVE', subhead: 'Featuring The Neon Harbor Quartet + Special Opening Guests',
      meta: 'FRIDAY, JUNE 12 · DOORS 7:30 PM · TICKETS $22',
      contact: 'The Velvet Hall · Tickets at velvethall.live',
      fontHead: F.bebas,
    },
    {
      id: 'gw-sp-flyer-art-workshop',
      title: 'Art & Creative Workshop Flyer',
      tier: 'free',
      size: PORTRAIT,
      tags: ['art', 'workshop', 'creative', 'class', 'event', 'flyer'],
      layout: 'arch-event',
      bg: '#f5f3ff', bgEnd: '#ede9fe', card: '#ffffff', primary: '#2e1065', accent: '#7c3aed', ink: '#1e1b4b', muted: '#5b21b6',
      kicker: 'HANDS-ON STUDIO SESSION', headline: 'BOTANICAL\nWATERCOLOR', subhead: 'All pigments, cotton paper & refreshments included. Beginners welcome.',
      meta: 'SATURDAY, MAY 23 · 1:00 PM – 3:30 PM · $45',
      contact: 'Reserve your seat: studio@atelierbloom.co',
      fontHead: F.playfair,
    },
    {
      id: 'gw-sp-flyer-event-schedule',
      title: 'Clean Event Schedule Card',
      tier: 'free',
      size: LETTER,
      tags: ['schedule', 'program', 'agenda', 'event', 'conference'],
      layout: 'schedule-card',
      bg: '#ffffff', bgEnd: '#f8fafc', card: '#f8fafc', primary: '#0f172a', accent: '#0ea5e9', ink: '#0f172a', muted: '#475569',
      kicker: 'SUMMIT PROGRAM · DAY 01', headline: 'EVENT\nSCHEDULE', subhead: '09:00 AM — Doors Open & Espresso Bar\n10:00 AM — Opening Keynote\n12:30 PM — Community Lunch\n02:00 PM — Breakout Labs\n05:00 PM — Closing Mixer',
      meta: 'OCTOBER 14 · GRAND PAVILION HALL B',
      contact: 'Full digital guide: summit2026.org',
      fontHead: F.space,
    },

    // 4 Food, Retail & Seasonal
    {
      id: 'gw-sp-flyer-bistro-menu',
      title: 'Dark Cafe & Bistro Menu',
      tier: 'pro',
      size: LETTER,
      tags: ['menu', 'cafe', 'bistro', 'restaurant', 'food', 'dark'],
      layout: 'menu-dark',
      bg: '#141210', bgEnd: '#1f1b17', card: '#1c1814', primary: '#fef3c7', accent: '#d97706', ink: '#fafaf9', muted: '#a8a29e',
      kicker: 'SEASONAL KITCHEN & ESPRESSO', headline: 'BISTRO\nMENU', subhead: 'Truffle Brioche Toast — $14\nSmoked Salmon Tartine — $17\nWild Mushroom Risotto — $22\nCardamom Honey Latte — $6.50',
      meta: 'SERVED DAILY · 8:00 AM – 9:00 PM',
      contact: 'Cedar & Salt Bistro · 84 Elm St · (555) 722-3010',
      fontHead: F.playfair,
    },
    {
      id: 'gw-sp-flyer-sale-50-off',
      title: 'Up To 50% Off Sale Promo',
      tier: 'free',
      size: PORTRAIT,
      tags: ['sale', 'discount', 'promo', 'retail', '50% off', 'shopping'],
      layout: 'bold-promo',
      bg: '#991b1b', bgEnd: '#dc2626', card: '#ffffff', primary: '#ffffff', accent: '#fde047', ink: '#ffffff', muted: '#fecaca',
      kicker: 'LIMITED TIME SEASONAL EVENT', headline: 'UP TO\n50% OFF', subhead: 'Fresh markdowns across all seasonal styles, accessories & gift sets.',
      meta: 'THIS WEEKEND ONLY · IN-STORE & ONLINE',
      contact: 'Use code SAVE50 at checkout · yourstore.com',
      fontHead: F.bebas,
    },
    {
      id: 'gw-sp-flyer-grand-opening',
      title: 'Grand Opening Ribbon Poster',
      tier: 'free',
      size: PORTRAIT,
      tags: ['grand opening', 'launch', 'ribbon', 'retail', 'celebration'],
      layout: 'editorial-split',
      bg: '#fffbeb', bgEnd: '#fef3c7', card: '#ffffff', primary: '#78350f', accent: '#d97706', ink: '#1c1917', muted: '#57534e',
      kicker: 'YOU ARE INVITED', headline: 'GRAND\nOPENING', subhead: 'Join us for ribbon cutting, complimentary treats & 20% off opening day.',
      meta: 'SATURDAY, JUNE 6 · 11:00 AM – 6:00 PM',
      contact: '142 Main Street · Downtown Plaza',
      fontHead: F.abril,
    },
    {
      id: 'gw-sp-flyer-holiday-party',
      title: 'Holiday & Seasonal Party Invite',
      tier: 'pro',
      tags: ['holiday', 'party', 'seasonal', 'celebration', 'invite'],
      size: PORTRAIT,
      layout: 'bold-promo',
      bg: '#062c22', bgEnd: '#0f4c3a', card: '#0a3d2f', primary: '#fef3c7', accent: '#fbbf24', ink: '#fefce8', muted: '#a7f3d0',
      kicker: 'CHEERS TO THE SEASON', headline: 'HOLIDAY\nSOIREE', subhead: 'Festive cocktails, seasonal bites, vinyl DJ set & winter photo booth.',
      meta: 'DECEMBER 18 · 7:00 PM – 11:00 PM · RSVP BY DEC 10',
      contact: 'The Glasshouse Loft · rsvp@yourstudio.co',
      fontHead: F.playfair,
    },

    // 4 Info & Community
    {
      id: 'gw-sp-flyer-book-club',
      title: 'Book Club Meeting Flyer',
      tier: 'free',
      size: PORTRAIT,
      tags: ['book club', 'reading', 'community', 'library', 'meeting'],
      layout: 'arch-event',
      bg: '#eff6ff', bgEnd: '#dbeafe', card: '#ffffff', primary: '#1e3a8a', accent: '#2563eb', ink: '#0f172a', muted: '#475569',
      kicker: 'MONTHLY READING CIRCLE', headline: 'BOOK CLUB\nMEETING', subhead: 'Bring your favorite passage, warm tea & fresh perspectives. New readers welcome!',
      meta: 'EVERY 3RD THURSDAY · 6:30 PM · FREE',
      contact: 'Willow Branch Library · Room 204',
      fontHead: F.fraunces,
    },
    {
      id: 'gw-sp-flyer-5step-infographic',
      title: 'Clean 5-Step Infographic',
      tier: 'pro',
      size: LETTER,
      tags: ['infographic', '5-step', 'guide', 'workflow', 'checklist'],
      layout: 'infographic-5',
      bg: '#f8fafc', bgEnd: '#f1f5f9', card: '#ffffff', primary: '#0f172a', accent: '#0d9488', ink: '#0f172a', muted: '#475569',
      kicker: 'QUICK REFERENCE GUIDE', headline: '5 STEPS TO\nBETTER FOCUS', subhead: '1. Define one clear daily priority\n2. Silence non-urgent notifications\n3. Work in 45-minute deep sprints\n4. Take a 10-minute screen break\n5. Review wins before closing up',
      meta: 'SAVE & SHARE WITH YOUR TEAM',
      contact: 'gleedwave.ai · Productivity Playbook',
      fontHead: F.space,
    },
    {
      id: 'gw-sp-flyer-fundraiser',
      title: 'Fundraiser & Volunteer Day',
      tier: 'free',
      size: LETTER,
      tags: ['fundraiser', 'volunteer', 'charity', 'community', 'nonprofit'],
      layout: 'service-flyer',
      bg: '#fff1f2', bgEnd: '#ffe4e6', card: '#ffffff', primary: '#881337', accent: '#e11d48', ink: '#1f2937', muted: '#4b5563',
      kicker: 'COMMUNITY IMPACT DAY', headline: 'VOLUNTEER &\nFUNDRAISER', subhead: 'Help us plant 200 neighborhood trees and support local youth programs.',
      meta: 'SUNDAY, MAY 31 · 9:00 AM – 2:00 PM · GREENWAY PARK',
      contact: 'Sign up or donate: communitygreen.org',
      fontHead: F.outfit,
    },
    {
      id: 'gw-sp-flyer-thank-you-order',
      title: 'Thank You For Your Order Card',
      tier: 'free',
      size: PORTRAIT,
      tags: ['thank you', 'order', 'packaging', 'insert', 'small business'],
      layout: 'thank-you',
      bg: '#fdfbf7', bgEnd: '#f5efe6', card: '#ffffff', primary: '#292524', accent: '#d97706', ink: '#1c1917', muted: '#78716c',
      kicker: 'PACKED WITH CARE', headline: 'THANK YOU\nFOR YOUR ORDER!', subhead: 'Every small-batch order supports our independent studio. Tag us when you unbox!',
      meta: 'ENJOY 15% OFF NEXT TIME · CODE: THANKYOU15',
      contact: '@yourbrand · yourbrand.shop',
      fontHead: F.playfair,
    },
  ];

  return specs.map((s) => {
    const W = s.size.w;
    const H = s.size.h;
    const pad = Math.round(W * 0.08);
    const id = s.id;
    const layers = [];

    if (s.layout === 'store-sign') {
      layers.push(rectL(`${id}-card`, 'Sign Card Frame', pad, pad, W - pad * 2, H - pad * 2, s.card, {
        radius: 36, smartRole: 'flyer-card',
        shadow: { enabled: true, color: 'rgba(15,23,42,0.18)', blur: 32, offsetX: 0, offsetY: 16 },
      }));
      layers.push(rectL(`${id}-border`, 'Inner Border', pad + 26, pad + 26, W - (pad + 26) * 2, H - (pad + 26) * 2, 'transparent', {
        stroke: s.accent, strokeWidth: 5, radius: 24, smartRole: 'flyer-accent',
      }));
      layers.push(rectL(`${id}-pill`, 'Kicker Pill', Math.round(W * 0.28), Math.round(H * 0.14), Math.round(W * 0.44), 66, s.accent, {
        pill: true, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', Math.round(W * 0.28), Math.round(H * 0.152), Math.round(W * 0.44), 44, s.kicker, {
        font: F.space, size: 28, weight: 800, align: 'center', ls: 4, color: '#0f172a',
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad + 40, Math.round(H * 0.23), W - (pad + 40) * 2, Math.round(H * 0.34), s.headline, {
        font: s.fontHead, size: 230, weight: 800, align: 'center', lh: 0.94, ls: 6,
        color: s.ink, smartRole: 'flyer-headline',
      }));
      layers.push(textL(`${id}-sub`, 'Subheadline', pad + 70, Math.round(H * 0.57), W - (pad + 70) * 2, 110, s.subhead, {
        font: F.inter, size: 34, weight: 500, align: 'center', lh: 1.35,
        color: s.muted, smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-hours-bg`, 'Hours Box', pad + 70, Math.round(H * 0.67), W - (pad + 70) * 2, 175, s.bg, {
        radius: 20, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Hours / Schedule', pad + 90, Math.round(H * 0.695), W - (pad + 90) * 2, 130, s.meta, {
        font: F.space, size: 32, weight: 700, align: 'center', lh: 1.5,
        color: '#ffffff', smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Contact Info', pad + 60, Math.round(H * 0.83), W - (pad + 60) * 2, 60, s.contact, {
        font: F.inter, size: 26, weight: 600, align: 'center', color: s.muted, smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'qr-sign') {
      layers.push(rectL(`${id}-card`, 'Sign Card', pad, pad, W - pad * 2, H - pad * 2, s.card, {
        radius: 36, stroke: s.accent, strokeWidth: 4, smartRole: 'flyer-card',
      }));
      layers.push(rectL(`${id}-top`, 'Header Band', pad, pad, W - pad * 2, 230, s.accent, {
        radius: 32, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', pad + 40, pad + 34, W - (pad + 40) * 2, 42, s.kicker, {
        font: F.mono, size: 24, weight: 700, align: 'center', ls: 5, color: '#dbeafe',
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad + 40, pad + 82, W - (pad + 40) * 2, 120, s.headline, {
        font: s.fontHead, size: 108, weight: 800, align: 'center', ls: 4, color: '#ffffff',
        smartRole: 'flyer-headline',
      }));
      layers.push(textL(`${id}-sub`, 'Instructions', pad + 80, Math.round(H * 0.27), W - (pad + 80) * 2, 100, s.subhead, {
        font: F.inter, size: 32, weight: 500, align: 'center', lh: 1.35, color: s.muted,
        smartRole: 'flyer-subheadline',
      }));
      // QR Code Frame + Graphic Slot
      layers.push(rectL(`${id}-qr-frame`, 'QR Frame Border', Math.round(W * 0.24), Math.round(H * 0.36), Math.round(W * 0.52), Math.round(W * 0.52), '#ffffff', {
        radius: 28, stroke: s.primary, strokeWidth: 6, smartRole: 'flyer-card',
      }));
      layers.push(svgL(`${id}-qr-slot`, 'QR Code Slot', Math.round(W * 0.28), Math.round(H * 0.385), Math.round(W * 0.44), Math.round(W * 0.44), ICONS.qrGraphic(s.primary, s.accent), {
        fill: s.primary, smartRole: 'flyer-qr-slot',
      }));
      layers.push(textL(`${id}-meta`, 'QR Label', pad + 60, Math.round(H * 0.77), W - (pad + 60) * 2, 60, s.meta, {
        font: F.space, size: 28, weight: 700, align: 'center', ls: 3, color: s.primary,
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Target URL', pad + 60, Math.round(H * 0.83), W - (pad + 60) * 2, 54, s.contact, {
        font: F.mono, size: 26, weight: 600, align: 'center', color: s.accent,
        smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'notice-sign') {
      layers.push(rectL(`${id}-top-bar`, 'Warning Accent Bar', 0, 0, W, 38, s.accent, { smartRole: 'flyer-accent' }));
      layers.push(rectL(`${id}-bot-bar`, 'Bottom Accent Bar', 0, H - 38, W, 38, s.accent, { smartRole: 'flyer-accent' }));
      layers.push(rectL(`${id}-card`, 'Notice Surface', pad, Math.round(H * 0.08), W - pad * 2, Math.round(H * 0.84), s.card, {
        radius: 28, stroke: s.accent, strokeWidth: 4, smartRole: 'flyer-card',
      }));
      layers.push(rectL(`${id}-pill`, 'Notice Pill', Math.round(W * 0.3), Math.round(H * 0.14), Math.round(W * 0.4), 60, s.accent, {
        pill: true, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Notice Badge', Math.round(W * 0.3), Math.round(H * 0.151), Math.round(W * 0.4), 40, s.kicker, {
        font: F.space, size: 26, weight: 800, align: 'center', ls: 4, color: '#ffffff',
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad + 50, Math.round(H * 0.22), W - (pad + 50) * 2, 270, s.headline, {
        font: s.fontHead, size: 122, weight: 700, align: 'center', lh: 1.04, ls: 3, color: s.ink,
        smartRole: 'flyer-headline',
      }));
      layers.push(rectL(`${id}-div`, 'Divider', Math.round(W * 0.38), Math.round(H * 0.42), Math.round(W * 0.24), 6, s.accent, {
        radius: 3, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-sub`, 'Announcement Body', pad + 70, Math.round(H * 0.47), W - (pad + 70) * 2, 260, s.subhead, {
        font: F.inter, size: 38, weight: 500, align: 'center', lh: 1.48, color: s.muted,
        smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-box`, 'Date Box', pad + 60, Math.round(H * 0.67), W - (pad + 60) * 2, 130, '#fef3c7', {
        radius: 18, stroke: s.accent, strokeWidth: 2, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Effective Date', pad + 80, Math.round(H * 0.695), W - (pad + 80) * 2, 84, s.meta, {
        font: F.space, size: 30, weight: 700, align: 'center', color: s.primary,
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Contact Line', pad + 60, Math.round(H * 0.81), W - (pad + 60) * 2, 60, s.contact, {
        font: F.inter, size: 28, weight: 600, align: 'center', color: s.muted,
        smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'bold-promo') {
      layers.push(circleL(`${id}-orb1`, 'Glow Orb', W - 360, -140, 560, 560, s.accent, { opacity: 0.2, smartRole: 'flyer-accent' }));
      layers.push(circleL(`${id}-orb2`, 'Bottom Orb', -180, H - 360, 480, 480, s.accent, { opacity: 0.14, smartRole: 'flyer-accent' }));
      layers.push(rectL(`${id}-frame`, 'Outer Frame', pad * 0.6, pad * 0.6, W - pad * 1.2, H - pad * 1.2, 'transparent', {
        stroke: s.accent, strokeWidth: 3, radius: 24, opacity: 0.55, smartRole: 'flyer-accent',
      }));
      layers.push(rectL(`${id}-pill`, 'Kicker Pill', pad, Math.round(H * 0.11), Math.round(W * 0.56), 54, s.accent, {
        pill: true, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', pad + 18, Math.round(H * 0.12), Math.round(W * 0.56) - 36, 36, s.kicker, {
        font: F.space, size: 22, weight: 800, align: 'center', ls: 3, color: '#0f172a',
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad, Math.round(H * 0.19), W - pad * 2, Math.round(H * 0.34), s.headline, {
        font: s.fontHead, size: s.fontHead === F.bebas ? 186 : 120, weight: 800, align: 'left', lh: 0.94, ls: 3,
        color: s.ink, smartRole: 'flyer-headline',
      }));
      layers.push(textL(`${id}-sub`, 'Subheadline', pad, Math.round(H * 0.55), W - pad * 2, 130, s.subhead, {
        font: F.inter, size: 32, weight: 500, align: 'left', lh: 1.4,
        color: s.muted, smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-card`, 'Details Strip', pad, Math.round(H * 0.7), W - pad * 2, 135, s.card, {
        radius: 20, opacity: 0.92, stroke: s.accent, strokeWidth: 2, smartRole: 'flyer-card',
      }));
      layers.push(textL(`${id}-meta`, 'Date / Price / Details', pad + 32, Math.round(H * 0.73), W - pad * 2 - 64, 86, s.meta, {
        font: F.space, size: 28, weight: 700, align: 'left', lh: 1.35,
        color: s.card === '#ffffff' ? '#0f172a' : s.ink, smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Contact / CTA', pad, Math.round(H * 0.86), W - pad * 2, 56, s.contact, {
        font: F.mono, size: 24, weight: 600, align: 'left', color: s.accent, smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'photo-hero') {
      layers.push(imageL(`${id}-photo`, 'Property Photo', pad, pad, W - pad * 2, Math.round(H * 0.44), s.photo, {
        radius: 24, smartRole: 'flyer-photo',
      }));
      layers.push(rectL(`${id}-pill`, 'Status Pill', pad + 26, pad + 26, 390, 56, s.accent, {
        pill: true, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Status', pad + 40, pad + 38, 362, 36, s.kicker, {
        font: F.space, size: 22, weight: 800, align: 'center', ls: 3, color: '#0f172a',
      }));
      layers.push(textL(`${id}-head`, 'Property Headline', pad, Math.round(H * 0.54), W - pad * 2, 195, s.headline, {
        font: s.fontHead, size: 86, weight: 700, align: 'left', lh: 1.05, color: s.ink,
        smartRole: 'flyer-headline',
      }));
      layers.push(textL(`${id}-sub`, 'Specs', pad, Math.round(H * 0.71), W - pad * 2, 95, s.subhead, {
        font: F.inter, size: 28, weight: 500, align: 'left', lh: 1.35, color: s.muted,
        smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-bar`, 'Price Bar', pad, Math.round(H * 0.79), W - pad * 2, 86, s.accent, {
        radius: 16, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Price / Days', pad + 28, Math.round(H * 0.81), W - pad * 2 - 56, 48, s.meta, {
        font: F.space, size: 30, weight: 800, align: 'center', ls: 2, color: '#0f172a',
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Agent Contact', pad, Math.round(H * 0.89), W - pad * 2, 50, s.contact, {
        font: F.inter, size: 24, weight: 600, align: 'center', color: s.muted,
        smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'arch-event' || s.layout === 'thank-you') {
      layers.push(shapeL(`${id}-arch`, 'Editorial Arch Card', 'frame-arch', pad, pad, W - pad * 2, H - pad * 2, s.card, {
        stroke: s.accent, strokeWidth: 4, smartRole: 'flyer-card',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', pad + 60, Math.round(H * 0.16), W - (pad + 60) * 2, 46, s.kicker, {
        font: F.space, size: 24, weight: 700, align: 'center', ls: 5, color: s.accent,
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad + 50, Math.round(H * 0.23), W - (pad + 50) * 2, 240, s.headline, {
        font: s.fontHead, size: 96, weight: 700, align: 'center', lh: 1.05, color: s.primary,
        smartRole: 'flyer-headline',
      }));
      layers.push(rectL(`${id}-rule`, 'Accent Divider', Math.round(W * 0.38), Math.round(H * 0.44), Math.round(W * 0.24), 5, s.accent, {
        radius: 3, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-sub`, 'Description', pad + 80, Math.round(H * 0.48), W - (pad + 80) * 2, 180, s.subhead, {
        font: F.inter, size: 30, weight: 500, align: 'center', lh: 1.45, color: s.muted,
        smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-pill`, 'Details Box', pad + 70, Math.round(H * 0.67), W - (pad + 70) * 2, 110, s.primary, {
        radius: 18, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Date / Code / Price', pad + 90, Math.round(H * 0.695), W - (pad + 90) * 2, 64, s.meta, {
        font: F.space, size: 25, weight: 700, align: 'center', ls: 2, color: '#ffffff',
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Location / Social', pad + 60, Math.round(H * 0.8), W - (pad + 60) * 2, 54, s.contact, {
        font: F.inter, size: 24, weight: 600, align: 'center', color: s.muted,
        smartRole: 'flyer-contact',
      }));
    } else if (s.layout === 'menu-dark' || s.layout === 'schedule-card' || s.layout === 'infographic-5') {
      const isDarkBg = s.layout === 'menu-dark';
      layers.push(rectL(`${id}-card`, 'Main Panel', pad, pad, W - pad * 2, H - pad * 2, s.card, {
        radius: 28, stroke: s.accent, strokeWidth: 3, smartRole: 'flyer-card',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', pad + 56, pad + 56, W - (pad + 56) * 2, 44, s.kicker, {
        font: F.mono, size: 24, weight: 700, align: 'center', ls: 5, color: s.accent,
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad + 56, pad + 114, W - (pad + 56) * 2, 220, s.headline, {
        font: s.fontHead, size: 108, weight: 800, align: 'center', lh: 1.02, color: s.ink,
        smartRole: 'flyer-headline',
      }));
      layers.push(rectL(`${id}-rule`, 'Accent Rule', Math.round(W * 0.35), Math.round(H * 0.27), Math.round(W * 0.3), 5, s.accent, {
        radius: 3, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-sub`, 'Items / Steps', pad + 76, Math.round(H * 0.32), W - (pad + 76) * 2, Math.round(H * 0.42), s.subhead, {
        font: isDarkBg ? F.lora : F.inter, size: 36, weight: 500, align: s.layout === 'menu-dark' ? 'center' : 'left',
        lh: 1.85, color: s.ink, smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-box`, 'Footer Band', pad + 56, Math.round(H * 0.76), W - (pad + 56) * 2, 100, s.accent, {
        radius: 16, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Hours / Note', pad + 76, Math.round(H * 0.78), W - (pad + 76) * 2, 62, s.meta, {
        font: F.space, size: 28, weight: 700, align: 'center', ls: 2, color: '#ffffff',
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Contact Info', pad + 56, Math.round(H * 0.855), W - (pad + 56) * 2, 54, s.contact, {
        font: F.inter, size: 25, weight: 600, align: 'center', color: s.muted,
        smartRole: 'flyer-contact',
      }));
    } else {
      // service-flyer / editorial-split
      layers.push(rectL(`${id}-top`, 'Header Banner', 0, 0, W, Math.round(H * 0.36), s.primary, {
        smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-kicker`, 'Kicker', pad, Math.round(H * 0.06), W - pad * 2, 46, s.kicker, {
        font: F.space, size: 26, weight: 700, align: 'left', ls: 4, color: s.accent,
      }));
      layers.push(textL(`${id}-head`, 'Headline', pad, Math.round(H * 0.11), W - pad * 2, Math.round(H * 0.22), s.headline, {
        font: s.fontHead, size: 102, weight: 800, align: 'left', lh: 1.04, color: '#ffffff',
        smartRole: 'flyer-headline',
      }));
      layers.push(rectL(`${id}-card`, 'Content Card', pad, Math.round(H * 0.33), W - pad * 2, Math.round(H * 0.56), s.card, {
        radius: 28, smartRole: 'flyer-card',
        shadow: { enabled: true, color: 'rgba(15,23,42,0.12)', blur: 28, offsetX: 0, offsetY: 14 },
      }));
      layers.push(textL(`${id}-sub`, 'Subheadline', pad + 56, Math.round(H * 0.39), W - (pad + 56) * 2, 240, s.subhead, {
        font: F.inter, size: 38, weight: 500, align: 'left', lh: 1.48, color: s.ink,
        smartRole: 'flyer-subheadline',
      }));
      layers.push(rectL(`${id}-meta-box`, 'Offer Band', pad + 56, Math.round(H * 0.62), W - (pad + 56) * 2, 130, s.accent, {
        radius: 18, smartRole: 'flyer-accent',
      }));
      layers.push(textL(`${id}-meta`, 'Price / Offer / Date', pad + 80, Math.round(H * 0.65), W - (pad + 80) * 2, 76, s.meta, {
        font: F.space, size: 30, weight: 800, align: 'center', color: '#ffffff',
        smartRole: 'flyer-meta',
      }));
      layers.push(textL(`${id}-contact`, 'Contact Details', pad + 56, Math.round(H * 0.78), W - (pad + 56) * 2, 70, s.contact, {
        font: F.space, size: 28, weight: 700, align: 'center', color: s.primary,
        smartRole: 'flyer-contact',
      }));
    }

    return {
      id,
      title: s.title,
      category: 'Flyers & Signs',
      tier: s.tier,
      tags: s.tags,
      width: W,
      height: H,
      aspectRatio: s.size.aspect,
      accent: s.accent,
      bg: s.bg,
      bgEnd: s.bgEnd,
      ink: s.ink,
      headline: s.headline.replace(/\n/g, ' '),
      swatches: [s.primary, s.accent, s.bg],
      document: {
        schemaVersion: 2,
        templateId: id,
        templateCategory: 'Flyers & Signs',
        templateMediaType: 'static',
        quickFill: {
          family: 'flyer',
          palettes: FLYER_PALETTES,
          ...(s.qrUrl ? { qrPlaceholderUrl: s.qrUrl } : {}),
        },
        activePageId: `${id}-p1`,
        pages: [
          {
            id: `${id}-p1`,
            name: 'Page 1',
            width: W,
            height: H,
            background: {
              mode: 'linear',
              colorA: s.bg,
              colorB: s.bgEnd,
              angle: 145,
              texture: 'none',
              textureOpacity: 0,
            },
            layers,
          },
        ],
      },
    };
  });
}

// ============================================================================
// FAMILY C: PHOTO COLLAGES & VISION BOARDS (20 Templates, category: "Collages")
// ============================================================================
function buildCollageTemplates() {
  const SQ = { w: 1080, h: 1080, aspect: '1:1' };
  const PT = { w: 1080, h: 1350, aspect: '4:5' };
  const WD = { w: 1920, h: 1080, aspect: '16:9' };

  const specs = [
    // 4 Minimalist Editorial Grids
    {
      id: 'gw-sp-collage-grid-2x2',
      title: 'Minimalist 2×2 Editorial Grid',
      tier: 'free',
      size: SQ,
      tags: ['collage', 'grid', '2x2', 'minimal', 'editorial', 'photos'],
      bg: '#faf9f6', ink: '#1c1917', accent: '#a8a29e', titleText: 'QUIET MOMENTS', subText: 'EDITION 01 · 2026',
      gap: 20, radius: 10,
      slots: (W, H) => [
        { x: 56, y: 56, w: 474, h: 430 },
        { x: 550, y: 56, w: 474, h: 430 },
        { x: 56, y: 506, w: 474, h: 430 },
        { x: 550, y: 506, w: 474, h: 430 },
      ],
      photos: pickPhotos([...R2_PHOTOS.landscapes, ...R2_PHOTOS.desk], 4, 0),
      titlePos: { x: 56, y: 958, w: 560, h: 52, align: 'left', size: 32, font: F.playfair },
      subPos: { x: 640, y: 966, w: 384, h: 38, align: 'right', size: 18, font: F.mono },
    },
    {
      id: 'gw-sp-collage-grid-3x3',
      title: 'Clean 3×3 Gallery Grid',
      tier: 'free',
      size: SQ,
      tags: ['collage', 'grid', '3x3', 'gallery', 'square', 'minimal'],
      bg: '#ffffff', ink: '#0f172a', accent: '#64748b', titleText: 'NINE FRAMES', subText: 'CURATED PHOTO ARCHIVE',
      gap: 16, radius: 6,
      slots: () => {
        const out = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            out.push({ x: 64 + c * 322, y: 120 + r * 302, w: 306, h: 286 });
          }
        }
        return out;
      },
      photos: pickPhotos([...R2_PHOTOS.landscapes, ...R2_PHOTOS.textures, ...R2_PHOTOS.desk], 9, 1),
      titlePos: { x: 64, y: 38, w: 500, h: 52, align: 'left', size: 36, font: F.space },
      subPos: { x: 580, y: 48, w: 436, h: 36, align: 'right', size: 18, font: F.inter },
    },
    {
      id: 'gw-sp-collage-4panel-neutral',
      title: '4-Panel Neutral Gallery Wall',
      tier: 'free',
      size: PT,
      tags: ['collage', '4-panel', 'neutral', 'gallery', 'editorial'],
      bg: '#f5f2eb', ink: '#292524', accent: '#a8a29e', titleText: 'STUDIO NOTES', subText: 'SPRING ARCHIVE · 2026',
      gap: 22, radius: 8,
      slots: () => [
        { x: 64, y: 140, w: 464, h: 610 },
        { x: 552, y: 140, w: 464, h: 390 },
        { x: 64, y: 774, w: 464, h: 490 },
        { x: 552, y: 554, w: 464, h: 710 },
      ],
      photos: pickPhotos([...R2_PHOTOS.desk, ...R2_PHOTOS.textures], 4, 0),
      titlePos: { x: 64, y: 46, w: 560, h: 64, align: 'left', size: 46, font: F.cormorant },
      subPos: { x: 640, y: 64, w: 376, h: 36, align: 'right', size: 18, font: F.mono },
    },
    {
      id: 'gw-sp-collage-magazine-spread',
      title: 'Asymmetric Magazine Spread',
      tier: 'pro',
      size: WD,
      tags: ['collage', 'magazine', 'spread', 'asymmetric', 'widescreen'],
      bg: '#fcfbf8', ink: '#18181b', accent: '#b45309', titleText: 'THE VISUAL\nJOURNAL', subText: 'ISSUE NO. 14 · FIELD PHOTOGRAPHY',
      gap: 24, radius: 6,
      slots: () => [
        { x: 72, y: 72, w: 690, h: 936 },
        { x: 790, y: 72, w: 520, h: 520 },
        { x: 1338, y: 72, w: 510, h: 520 },
        { x: 790, y: 620, w: 1058, h: 388 },
      ],
      photos: pickPhotos([...R2_PHOTOS.landscapes, ...R2_PHOTOS.portraits], 4, 2),
      titlePos: { x: 108, y: 820, w: 600, h: 150, align: 'left', size: 54, font: F.playfair, color: '#ffffff' },
      subPos: { x: 790, y: 954, w: 600, h: 36, align: 'left', size: 18, font: F.mono, color: '#ffffff' },
    },

    // 4 Polaroid & Filmstrip Layouts
    {
      id: 'gw-sp-collage-scattered-polaroids',
      title: 'Scattered Polaroids with Shadows',
      tier: 'free',
      size: PT,
      tags: ['collage', 'polaroid', 'instant', 'scrapbook', 'memories'],
      bg: '#f2ece1', ink: '#292524', accent: '#d97706', titleText: 'Instant Memories', subText: 'CAPTURED ON FILM',
      polaroid: true, gap: 20, radius: 4,
      slots: () => [
        { x: 95, y: 180, w: 410, h: 420, rot: -5 },
        { x: 565, y: 215, w: 410, h: 420, rot: 4 },
        { x: 120, y: 710, w: 410, h: 420, rot: 3 },
        { x: 555, y: 695, w: 410, h: 420, rot: -4 },
      ],
      photos: pickPhotos([...R2_PHOTOS.portraits, ...R2_PHOTOS.landscapes], 4, 0),
      titlePos: { x: 64, y: 42, w: 952, h: 74, align: 'center', size: 62, font: F.caveat },
      subPos: { x: 64, y: 1255, w: 952, h: 40, align: 'center', size: 20, font: F.mono },
    },
    {
      id: 'gw-sp-collage-35mm-filmstrip',
      title: 'Vertical 35mm Filmstrip',
      tier: 'free',
      size: PT,
      tags: ['collage', 'filmstrip', '35mm', 'analog', 'camera', 'dark'],
      bg: '#0f1012', ink: '#fafaf9', accent: '#f59e0b', titleText: 'KODAK 400 · ROLL 08', subText: '35MM CONTACT STRIP',
      filmstrip: true, gap: 24, radius: 4,
      slots: () => [
        { x: 170, y: 130, w: 740, h: 350 },
        { x: 170, y: 508, w: 740, h: 350 },
        { x: 170, y: 886, w: 740, h: 350 },
      ],
      photos: pickPhotos(R2_PHOTOS.landscapes, 3, 3),
      titlePos: { x: 170, y: 46, w: 740, h: 52, align: 'center', size: 30, font: F.mono, color: '#f59e0b' },
      subPos: { x: 170, y: 1268, w: 740, h: 40, align: 'center', size: 20, font: F.mono, color: '#94a3b8' },
    },
    {
      id: 'gw-sp-collage-tape-prints',
      title: 'Tape-Corner Instant Prints',
      tier: 'free',
      size: SQ,
      tags: ['collage', 'tape', 'polaroid', 'scrapbook', 'aesthetic'],
      bg: '#f7f3ec', ink: '#292524', accent: '#d6c3a5', titleText: 'Weekend Roll', subText: 'ANALOG DIARY',
      polaroid: true, tape: true, gap: 22, radius: 4,
      slots: () => [
        { x: 88, y: 150, w: 420, h: 360, rot: -3 },
        { x: 564, y: 170, w: 420, h: 360, rot: 3 },
        { x: 310, y: 575, w: 460, h: 350, rot: -1 },
      ],
      photos: pickPhotos([...R2_PHOTOS.desk, ...R2_PHOTOS.landscapes], 3, 1),
      titlePos: { x: 64, y: 40, w: 952, h: 68, align: 'center', size: 58, font: F.caveat },
      subPos: { x: 64, y: 1005, w: 952, h: 36, align: 'center', size: 18, font: F.mono },
    },
    {
      id: 'gw-sp-collage-dark-gallery',
      title: 'Dark Gallery Wall Polaroids',
      tier: 'pro',
      size: WD,
      tags: ['collage', 'dark', 'gallery', 'polaroid', 'widescreen'],
      bg: '#121316', ink: '#f8fafc', accent: '#eab308', titleText: 'AFTER HOURS GALLERY', subText: 'COLLECTION 2026',
      polaroid: true, gap: 24, radius: 4,
      slots: () => [
        { x: 95, y: 175, w: 390, h: 490, rot: -2 },
        { x: 545, y: 150, w: 390, h: 490, rot: 2 },
        { x: 995, y: 180, w: 390, h: 490, rot: -1.5 },
        { x: 1445, y: 155, w: 390, h: 490, rot: 2.5 },
      ],
      photos: pickPhotos([...R2_PHOTOS.portraits, ...R2_PHOTOS.abstract], 4, 1),
      titlePos: { x: 95, y: 840, w: 1200, h: 72, align: 'left', size: 48, font: F.playfair, color: '#f8fafc' },
      subPos: { x: 1320, y: 862, w: 515, h: 40, align: 'right', size: 22, font: F.mono, color: '#eab308' },
    },

    // 4 Vision & Mood Boards
    {
      id: 'gw-sp-collage-vision-2026',
      title: '2026 Vision Board',
      tier: 'free',
      size: WD,
      tags: ['collage', 'vision board', '2026', 'goals', 'manifest', 'moodboard'],
      bg: '#f8f5ef', ink: '#1c1917', accent: '#b45309', titleText: '2026 VISION BOARD', subText: 'CLARITY · HEALTH · TRAVEL · CREATIVE GROWTH',
      gap: 18, radius: 14,
      slots: () => [
        { x: 56, y: 130, w: 560, h: 440 },
        { x: 636, y: 130, w: 410, h: 440 },
        { x: 1066, y: 130, w: 390, h: 440 },
        { x: 1476, y: 130, w: 388, h: 440 },
        { x: 56, y: 590, w: 420, h: 420 },
        { x: 496, y: 590, w: 620, h: 420 },
        { x: 1136, y: 590, w: 728, h: 420 },
      ],
      photos: pickPhotos([...R2_PHOTOS.landscapes, ...R2_PHOTOS.desk, ...R2_PHOTOS.portraits], 7, 0),
      titlePos: { x: 56, y: 36, w: 820, h: 68, align: 'left', size: 52, font: F.playfair },
      subPos: { x: 900, y: 56, w: 964, h: 38, align: 'right', size: 20, font: F.mono },
    },
    {
      id: 'gw-sp-collage-interior-moodboard',
      title: 'Interior & Palette Moodboard',
      tier: 'free',
      size: PT,
      tags: ['collage', 'moodboard', 'interior', 'palette', 'design'],
      bg: '#f4f1ea', ink: '#292524', accent: '#8c6d53', titleText: 'MATERIAL PALETTE', subText: 'WARM LINEN · OAK · TRAVERTINE',
      swatchesRow: ['#e7dfd5', '#c5b4a0', '#8c6d53', '#4a3b31', '#1c1917'],
      gap: 20, radius: 10,
      slots: () => [
        { x: 64, y: 150, w: 620, h: 520 },
        { x: 704, y: 150, w: 312, h: 250 },
        { x: 704, y: 420, w: 312, h: 250 },
        { x: 64, y: 690, w: 465, h: 440 },
        { x: 549, y: 690, w: 467, h: 440 },
      ],
      photos: pickPhotos([...R2_PHOTOS.textures, ...R2_PHOTOS.desk], 5, 0),
      titlePos: { x: 64, y: 46, w: 600, h: 64, align: 'left', size: 46, font: F.cormorant },
      subPos: { x: 64, y: 108, w: 680, h: 32, align: 'left', size: 17, font: F.mono },
    },
    {
      id: 'gw-sp-collage-travel-scrapbook',
      title: 'Travel Scrapbook Collage',
      tier: 'free',
      size: PT,
      tags: ['collage', 'travel', 'scrapbook', 'vacation', 'trip'],
      bg: '#fef7ed', ink: '#431407', accent: '#ea580c', titleText: 'POSTCARDS FROM AWAY', subText: 'SUMMER EXPEDITION · VOL. 2',
      polaroid: true, tape: true, gap: 20, radius: 8,
      slots: () => [
        { x: 76, y: 170, w: 500, h: 440, rot: -2 },
        { x: 610, y: 210, w: 390, h: 460, rot: 3 },
        { x: 96, y: 710, w: 440, h: 440, rot: 2 },
        { x: 576, y: 740, w: 430, h: 420, rot: -3 },
      ],
      photos: pickPhotos(R2_PHOTOS.landscapes, 4, 2),
      titlePos: { x: 64, y: 46, w: 952, h: 66, align: 'center', size: 52, font: F.fraunces },
      subPos: { x: 64, y: 1264, w: 952, h: 38, align: 'center', size: 19, font: F.mono },
    },
    {
      id: 'gw-sp-collage-career-pinboard',
      title: 'Career & Goal Pinboard',
      tier: 'pro',
      size: WD,
      tags: ['collage', 'career', 'goals', 'pinboard', 'workspace', 'vision'],
      bg: '#0f172a', ink: '#f8fafc', accent: '#38bdf8', titleText: 'NEXT CHAPTER ROADMAP', subText: 'BUILD · SHIP · SCALE · 2026',
      gap: 20, radius: 16,
      slots: () => [
        { x: 64, y: 150, w: 580, h: 420 },
        { x: 668, y: 150, w: 584, h: 420 },
        { x: 1276, y: 150, w: 580, h: 420 },
        { x: 64, y: 594, w: 880, h: 420 },
        { x: 968, y: 594, w: 888, h: 420 },
      ],
      photos: pickPhotos([...R2_PHOTOS.desk, ...R2_PHOTOS.abstract], 5, 0),
      titlePos: { x: 64, y: 44, w: 1000, h: 70, align: 'left', size: 54, font: F.space, color: '#f8fafc' },
      subPos: { x: 1120, y: 64, w: 736, h: 38, align: 'right', size: 22, font: F.mono, color: '#38bdf8' },
    },

    // 4 Seasonal & Event Dumps
    {
      id: 'gw-sp-collage-photo-dump-2026',
      title: '2026 Photo Dump Grid',
      tier: 'free',
      size: PT,
      tags: ['collage', 'photo dump', '2026', 'social', 'instagram', 'recap'],
      bg: '#ffffff', ink: '#0f172a', accent: '#2563eb', titleText: '2026 PHOTO DUMP', subText: 'HIGHLIGHTS & FAVORITE FRAMES',
      gap: 14, radius: 12,
      slots: () => [
        { x: 48, y: 150, w: 320, h: 370 },
        { x: 382, y: 150, w: 320, h: 370 },
        { x: 716, y: 150, w: 316, h: 370 },
        { x: 48, y: 534, w: 486, h: 370 },
        { x: 548, y: 534, w: 484, h: 370 },
        { x: 48, y: 918, w: 984, h: 370 },
      ],
      photos: pickPhotos([...R2_PHOTOS.portraits, ...R2_PHOTOS.landscapes], 6, 0),
      titlePos: { x: 48, y: 42, w: 984, h: 64, align: 'center', size: 52, font: F.bebas },
      subPos: { x: 48, y: 102, w: 984, h: 34, align: 'center', size: 17, font: F.mono },
    },
    {
      id: 'gw-sp-collage-sunset-gradient',
      title: 'Sunset Gradient Photo Grid',
      tier: 'free',
      size: SQ,
      tags: ['collage', 'sunset', 'gradient', 'warm', 'summer', 'grid'],
      bg: '#ffedd5', bgEnd: '#fecdd3', ink: '#431407', accent: '#ea580c', titleText: 'GOLDEN HOUR', subText: 'CHASING THE LIGHT',
      gap: 18, radius: 18,
      slots: () => [
        { x: 56, y: 140, w: 475, h: 430 },
        { x: 549, y: 140, w: 475, h: 430 },
        { x: 56, y: 588, w: 308, h: 420 },
        { x: 382, y: 588, w: 316, h: 420 },
        { x: 716, y: 588, w: 308, h: 420 },
      ],
      photos: pickPhotos([...R2_PHOTOS.abstract, ...R2_PHOTOS.landscapes], 5, 1),
      titlePos: { x: 56, y: 38, w: 540, h: 62, align: 'left', size: 48, font: F.fraunces },
      subPos: { x: 610, y: 58, w: 414, h: 36, align: 'right', size: 18, font: F.mono },
    },
    {
      id: 'gw-sp-collage-seasonal-travel',
      title: 'Autumn & Summer Travel Grid',
      tier: 'free',
      size: PT,
      tags: ['collage', 'autumn', 'summer', 'travel', 'nature', 'grid'],
      bg: '#f5efe6', ink: '#3b2416', accent: '#b45309', titleText: 'SEASONAL ESCAPE', subText: 'MOUNTAINS · LAKES · TRAILS',
      gap: 18, radius: 10,
      slots: () => [
        { x: 56, y: 150, w: 968, h: 440 },
        { x: 56, y: 608, w: 475, h: 330 },
        { x: 549, y: 608, w: 475, h: 330 },
        { x: 56, y: 956, w: 475, h: 330 },
        { x: 549, y: 956, w: 475, h: 330 },
      ],
      photos: pickPhotos(R2_PHOTOS.landscapes, 5, 4),
      titlePos: { x: 56, y: 42, w: 968, h: 64, align: 'center', size: 48, font: F.playfair },
      subPos: { x: 56, y: 104, w: 968, h: 32, align: 'center', size: 17, font: F.mono },
    },
    {
      id: 'gw-sp-collage-wedding-keepsake',
      title: 'Wedding & Family Keepsake',
      tier: 'pro',
      size: SQ,
      tags: ['collage', 'wedding', 'family', 'keepsake', 'romantic', 'classic'],
      bg: '#fcfaf7', ink: '#292524', accent: '#a8a29e', titleText: 'Forever & Always', subText: 'EST. JUNE 2026',
      gap: 20, radius: 6,
      slots: () => [
        { x: 64, y: 64, w: 466, h: 560 },
        { x: 550, y: 64, w: 466, h: 270 },
        { x: 550, y: 354, w: 466, h: 270 },
        { x: 64, y: 644, w: 952, h: 260 },
      ],
      photos: pickPhotos(R2_PHOTOS.portraits, 4, 0),
      titlePos: { x: 64, y: 924, w: 952, h: 72, align: 'center', size: 54, font: F.cormorant, italic: true },
      subPos: { x: 64, y: 1002, w: 952, h: 36, align: 'center', size: 18, font: F.mono },
    },

    // 4 Creative Cutouts & Social Frames
    {
      id: 'gw-sp-collage-heart-mosaic',
      title: 'Heart Photo Mosaic Collage',
      tier: 'pro',
      size: SQ,
      tags: ['collage', 'heart', 'mosaic', 'love', 'creative', 'social'],
      bg: '#fff1f2', ink: '#881337', accent: '#e11d48', titleText: 'MY FAVORITES', subText: 'WITH LOVE · 2026',
      gap: 14, radius: 22,
      slots: () => [
        // Heart-arranged 7-tile mosaic
        { x: 176, y: 150, w: 280, h: 240 },
        { x: 624, y: 150, w: 280, h: 240 },
        { x: 86, y: 406, w: 290, h: 240 },
        { x: 395, y: 406, w: 290, h: 240 },
        { x: 704, y: 406, w: 290, h: 240 },
        { x: 240, y: 662, w: 290, h: 230 },
        { x: 550, y: 662, w: 290, h: 230 },
      ],
      photos: pickPhotos([...R2_PHOTOS.portraits, ...R2_PHOTOS.landscapes], 7, 1),
      titlePos: { x: 80, y: 44, w: 920, h: 66, align: 'center', size: 50, font: F.fraunces },
      subPos: { x: 80, y: 944, w: 920, h: 42, align: 'center', size: 20, font: F.mono },
    },
    {
      id: 'gw-sp-collage-split-trio',
      title: 'Split Portrait Trio Frame',
      tier: 'free',
      size: PT,
      tags: ['collage', 'trio', 'portrait', 'arch', 'social', 'vertical'],
      bg: '#faf8f5', ink: '#1c1917', accent: '#b45309', titleText: 'IN THREE PARTS', subText: 'PORTRAIT SERIES',
      gap: 18, radius: 20,
      slots: () => [
        { x: 56, y: 170, w: 310, h: 980, clipMask: 'arch' },
        { x: 385, y: 170, w: 310, h: 980, clipMask: 'arch' },
        { x: 714, y: 170, w: 310, h: 980, clipMask: 'arch' },
      ],
      photos: pickPhotos(R2_PHOTOS.portraits, 3, 1),
      titlePos: { x: 56, y: 48, w: 968, h: 68, align: 'center', size: 54, font: F.playfair },
      subPos: { x: 56, y: 1210, w: 968, h: 40, align: 'center', size: 20, font: F.mono },
    },
    {
      id: 'gw-sp-collage-bw-editorial',
      title: 'B&W Editorial 2×3 Grid',
      tier: 'free',
      size: PT,
      tags: ['collage', 'bw', 'monochrome', 'editorial', '2x3', 'grid'],
      bg: '#141414', ink: '#fafafa', accent: '#a1a1aa', titleText: 'MONOCHROME', subText: 'CONTACT SHEET 06',
      bw: true, gap: 16, radius: 4,
      slots: () => {
        const out = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            out.push({ x: 64 + c * 484, y: 160 + r * 366, w: 468, h: 350 });
          }
        }
        return out;
      },
      photos: pickPhotos([...R2_PHOTOS.portraits, ...R2_PHOTOS.landscapes], 6, 2),
      titlePos: { x: 64, y: 46, w: 560, h: 64, align: 'left', size: 48, font: F.space, color: '#fafafa' },
      subPos: { x: 640, y: 66, w: 376, h: 36, align: 'right', size: 18, font: F.mono, color: '#a1a1aa' },
    },
    {
      id: 'gw-sp-collage-art-gallery-mat',
      title: 'Framed Art Gallery Mat Board',
      tier: 'pro',
      size: PT,
      tags: ['collage', 'art gallery', 'mat board', 'frames', 'exhibition'],
      bg: '#f4f2ee', ink: '#1c1917', accent: '#1c1917', titleText: 'Art Gallery', subText: 'EXHIBITION ARCHIVE · 2026',
      matBoard: true, gap: 24, radius: 2,
      slots: () => {
        const out = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            out.push({ x: 100 + c * 308, y: 215 + r * 320, w: 264, h: 274 });
          }
        }
        return out;
      },
      photos: pickPhotos([...R2_PHOTOS.landscapes, ...R2_PHOTOS.textures, ...R2_PHOTOS.abstract], 9, 2),
      titlePos: { x: 64, y: 68, w: 952, h: 80, align: 'center', size: 68, font: F.cormorant },
      subPos: { x: 64, y: 1225, w: 952, h: 40, align: 'center', size: 18, font: F.mono },
    },
  ];

  return specs.map((s) => {
    const W = s.size.w;
    const H = s.size.h;
    const id = s.id;
    const slots = s.slots(W, H);
    const layers = [];

    // Filmstrip sprocket holes for 35mm layout
    if (s.filmstrip) {
      layers.push(rectL(`${id}-strip`, 'Film Strip Base', 90, 96, W - 180, H - 192, '#18181b', {
        radius: 12, stroke: '#27272a', strokeWidth: 3, smartRole: 'collage-accent',
      }));
      for (let i = 0; i < 12; i++) {
        const sy = 128 + i * 94;
        layers.push(rectL(`${id}-sp-l-${i}`, 'Sprocket Left', 112, sy, 32, 44, '#09090b', { radius: 6 }));
        layers.push(rectL(`${id}-sp-r-${i}`, 'Sprocket Right', W - 144, sy, 32, 44, '#09090b', { radius: 6 }));
      }
    }

    // Photo slots (+ optional polaroid/mat-board frames behind each)
    slots.forEach((slot, idx) => {
      const n = idx + 1;
      const rot = slot.rot ?? 0;

      if (s.polaroid) {
        layers.push(rectL(
          `${id}-frame-${n}`,
          `Polaroid Frame ${n}`,
          slot.x - 18,
          slot.y - 18,
          slot.w + 36,
          slot.h + 86,
          '#ffffff',
          {
            radius: 6,
            rotation: rot,
            shadow: { enabled: true, color: 'rgba(15,23,42,0.2)', blur: 24, offsetX: 0, offsetY: 12 },
            smartRole: `collage-frame-${n}`,
          },
        ));
      } else if (s.matBoard) {
        layers.push(rectL(
          `${id}-frame-${n}`,
          `Gallery Frame ${n}`,
          slot.x - 16,
          slot.y - 16,
          slot.w + 32,
          slot.h + 32,
          '#ffffff',
          {
            radius: 2,
            stroke: '#1c1917',
            strokeWidth: 4,
            shadow: { enabled: true, color: 'rgba(15,23,42,0.12)', blur: 14, offsetX: 0, offsetY: 6 },
            smartRole: `collage-frame-${n}`,
          },
        ));
      }

      layers.push(imageL(
        `${id}-slot-${n}`,
        `Photo Slot ${n}`,
        slot.x,
        slot.y,
        slot.w,
        slot.h,
        s.photos[idx],
        {
          radius: s.radius,
          rotation: rot,
          ...(slot.clipMask ? { clipMask: slot.clipMask } : {}),
          ...(s.bw ? { filters: { brightness: 102, contrast: 112, saturation: 0, blur: 0 } } : {}),
          smartRole: `collage-slot-${n}`,
        },
      ));

      if (s.tape) {
        layers.push(rectL(
          `${id}-tape-${n}`,
          `Washi Tape ${n}`,
          slot.x + slot.w / 2 - 58,
          slot.y - 34,
          116,
          32,
          s.accent,
          { radius: 2, opacity: 0.72, rotation: rot - 6, smartRole: 'collage-accent' },
        ));
      }
    });

    // Optional color swatch dots for interior moodboard
    if (s.swatchesRow) {
      s.swatchesRow.forEach((hex, idx) => {
        layers.push(circleL(`${id}-sw-${idx}`, `Palette Swatch ${idx + 1}`, 64 + idx * 96, 1170, 68, 68, hex, {
          stroke: '#ffffff', strokeWidth: 4, smartRole: 'collage-accent',
        }));
      });
    }

    // Optional title & subtitle
    if (s.titlePos) {
      layers.push(textL(`${id}-title`, 'Collage Title', s.titlePos.x, s.titlePos.y, s.titlePos.w, s.titlePos.h, s.titleText, {
        font: s.titlePos.font,
        size: s.titlePos.size,
        weight: 700,
        italic: Boolean(s.titlePos.italic),
        align: s.titlePos.align,
        color: s.titlePos.color ?? s.ink,
        ls: 2,
        smartRole: 'collage-title',
      }));
    }
    if (s.subPos) {
      layers.push(textL(`${id}-sub`, 'Collage Subtitle', s.subPos.x, s.subPos.y, s.subPos.w, s.subPos.h, s.subText, {
        font: s.subPos.font,
        size: s.subPos.size,
        weight: 600,
        align: s.subPos.align,
        color: s.subPos.color ?? s.accent,
        ls: 3,
        smartRole: 'collage-subtitle',
      }));
    }

    return {
      id,
      title: s.title,
      category: 'Collages',
      tier: s.tier,
      tags: s.tags,
      width: W,
      height: H,
      aspectRatio: s.size.aspect,
      accent: s.accent,
      bg: s.bg,
      bgEnd: s.bgEnd,
      ink: s.ink,
      headline: s.titleText.replace(/\n/g, ' '),
      swatches: [s.bg, s.ink, s.accent],
      document: {
        schemaVersion: 2,
        templateId: id,
        templateCategory: 'Collages',
        templateMediaType: 'static',
        quickFill: {
          family: 'collage',
          photoSlotCount: slots.length,
          defaultGap: s.gap,
        },
        activePageId: `${id}-p1`,
        pages: [
          {
            id: `${id}-p1`,
            name: 'Collage Board',
            width: W,
            height: H,
            background: {
              mode: s.bgEnd ? 'linear' : 'solid',
              colorA: s.bg,
              colorB: s.bgEnd ?? s.bg,
              angle: 135,
              texture: 'none',
              textureOpacity: 0,
            },
            layers,
          },
        ],
      },
    };
  });
}

// ============================================================================
// SELF-CONTAINED SVG THUMBNAIL RENDERER
// Renders shapes, custom-svg, text, and stylized photo-frame scenes cleanly
// without external <image href> (which browsers block inside <img> SVG tags).
// ============================================================================
function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PHOTO_SCENE_PALETTES = [
  ['#dbeafe', '#93c5fd', '#1d4ed8', '#0f172a'],
  ['#fef3c7', '#fcd34d', '#d97706', '#78350f'],
  ['#dcfce7', '#86efac', '#15803d', '#14532d'],
  ['#fce7f3', '#f9a8d4', '#be185d', '#500724'],
  ['#e0e7ff', '#a5b4fc', '#4338ca', '#1e1b4b'],
  ['#ffedd5', '#fdba74', '#c2410c', '#431407'],
  ['#f1f5f9', '#cbd5e1', '#475569', '#0f172a'],
];

function renderPhotoPlaceholderScene(idx, x, y, w, h, rx, bw, defs, clipId) {
  const pal = bw
    ? ['#e4e4e7', '#a1a1aa', '#52525b', '#18181b']
    : PHOTO_SCENE_PALETTES[idx % PHOTO_SCENE_PALETTES.length];
  const gradId = `psg-${idx}`;
  defs.push(`<linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${pal[0]}"/><stop offset="100%" stop-color="${pal[1]}"/></linearGradient>`);
  defs.push(`<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>`);
  const sunX = Math.round(x + w * (0.28 + (idx % 3) * 0.22));
  const sunY = Math.round(y + h * 0.28);
  const sunR = Math.round(Math.min(w, h) * 0.14);
  const m1 = `${x},${y + h} ${Math.round(x + w * 0.34)},${Math.round(y + h * 0.46)} ${Math.round(x + w * 0.72)},${y + h}`;
  const m2 = `${Math.round(x + w * 0.36)},${y + h} ${Math.round(x + w * 0.72)},${Math.round(y + h * 0.38)} ${x + w},${y + h}`;
  return `<g clip-path="url(#${clipId})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${gradId})"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#ffffff" opacity="0.72"/><polygon points="${m1}" fill="${pal[2]}" opacity="0.72"/><polygon points="${m2}" fill="${pal[3]}" opacity="0.58"/></g>`;
}

function renderCustomSvgThumb(layer) {
  const inner = String(layer.customSvg || '').trim();
  const vbMatch = inner.match(/viewBox="([^"]+)"/i);
  const vb = vbMatch ? vbMatch[1] : '0 0 120 120';
  const body = inner.replace(/^<svg[^>]*>/i, '').replace(/<\/svg>$/i, '');
  return `<svg x="${layer.x}" y="${layer.y}" width="${layer.w}" height="${layer.h}" viewBox="${vb}">${body}</svg>`;
}

function renderStarterThumbSvg(page, maxSide = 440) {
  const { width: W, height: H, background: bg, layers } = page;
  const defs = [];
  const body = [];

  if (bg.mode === 'linear') {
    defs.push(`<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${bg.colorA}"/><stop offset="100%" stop-color="${bg.colorB}"/></linearGradient>`);
    body.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
  } else {
    body.push(`<rect width="${W}" height="${H}" fill="${bg.colorA}"/>`);
  }

  let imgIdx = 0;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.visible) continue;
    const cx = l.x + l.w / 2;
    const cy = l.y + l.h / 2;
    const tr = l.rotation ? ` transform="rotate(${l.rotation} ${Math.round(cx)} ${Math.round(cy)})"` : '';
    const op = l.opacity !== 1 ? ` opacity="${l.opacity}"` : '';

    if (l.kind === 'image') {
      const bw = l.filters && l.filters.saturation === 0;
      const rx = l.clipMask === 'arch' ? Math.round(l.w / 2) : Math.min(l.radius || 0, l.w / 2, l.h / 2);
      const scene = renderPhotoPlaceholderScene(imgIdx++, l.x, l.y, l.w, l.h, rx, bw, defs, `cp-${i}`);
      body.push(`<g${tr}${op}>${scene}</g>`);
      continue;
    }

    if (l.kind === 'text') {
      const meta = FONT_GENERIC.get(l.fontFamily) ?? { em: 0.54, generic: 'Helvetica, Arial, sans-serif' };
      const lines = String(l.text || '').split('\n');
      const lh = (l.lineHeight || 1.15) * l.fontSize;
      const anchor = l.textAlign === 'center' ? 'middle' : l.textAlign === 'right' ? 'end' : 'start';
      const ax = l.textAlign === 'center' ? l.x + l.w / 2 : l.textAlign === 'right' ? l.x + l.w : l.x;
      const firstY = l.y + l.fontSize * 0.86;
      const spans = lines
        .map((ln, idx) => `<tspan x="${Math.round(ax)}" y="${Math.round(firstY + idx * lh)}">${xmlEscape(ln)}</tspan>`)
        .join('');
      const ls = l.letterSpacing ? ` letter-spacing="${l.letterSpacing}"` : '';
      body.push(
        `<text font-family='${meta.generic}' font-size="${l.fontSize}" font-weight="${l.fontWeight}"${l.fontStyle === 'italic' ? ' font-style="italic"' : ''} fill="${l.color}" text-anchor="${anchor}"${ls}${tr}${op}>${spans}</text>`,
      );
      continue;
    }

    const st = l.stroke && l.stroke !== 'transparent' && l.strokeWidth > 0
      ? ` stroke="${l.stroke}" stroke-width="${l.strokeWidth}"`
      : '';
    const fill = l.fill === 'transparent' ? 'none' : l.fill;

    if (l.shapeType === 'custom-svg' && l.customSvg) {
      body.push(`<g${tr}${op}>${renderCustomSvgThumb(l)}</g>`);
    } else if (l.shapeType === 'circle') {
      body.push(`<ellipse cx="${Math.round(cx)}" cy="${Math.round(cy)}" rx="${Math.round(l.w / 2)}" ry="${Math.round(l.h / 2)}" fill="${fill}"${st}${tr}${op}/>`);
    } else if (l.shapeType === 'diamond') {
      const pts = `${Math.round(cx)},${l.y} ${l.x + l.w},${Math.round(cy)} ${Math.round(cx)},${l.y + l.h} ${l.x},${Math.round(cy)}`;
      body.push(`<polygon points="${pts}" fill="${fill}"${st}${tr}${op}/>`);
    } else if (l.shapeType === 'badge-burst') {
      const r = Math.min(l.w, l.h) / 2;
      const pts = [];
      for (let k = 0; k < 28; k++) {
        const rad = k % 2 === 0 ? r : r * 0.84;
        const a = (k * Math.PI) / 14 - Math.PI / 2;
        pts.push(`${Math.round(cx + Math.cos(a) * rad)},${Math.round(cy + Math.sin(a) * rad)}`);
      }
      body.push(`<polygon points="${pts.join(' ')}" fill="${fill}"${st}${tr}${op}/>`);
    } else if (l.shapeType === 'frame-arch') {
      const r = l.w / 2;
      const arcY = l.y + r;
      const d = `M ${l.x} ${l.y + l.h} L ${l.x} ${arcY} A ${r} ${r} 0 0 1 ${l.x + l.w} ${arcY} L ${l.x + l.w} ${l.y + l.h} Z`;
      body.push(`<path d="${d}" fill="${fill}"${st}${tr}${op}/>`);
    } else {
      const rx = l.shapeType === 'pill' ? Math.round(Math.min(l.w, l.h) / 2) : Math.min(l.radius || 0, Math.round(l.w / 2), Math.round(l.h / 2));
      body.push(`<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}"${rx ? ` rx="${rx}"` : ''} fill="${fill}"${st}${tr}${op}/>`);
    }
  }

  const scale = maxSide / Math.max(W, H);
  const tw = Math.round(W * scale);
  const th = Math.round(H * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${tw}" height="${th}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`;
}

// ============================================================================
// MAIN: Build 60 Templates + Merge into R2 templates-index.json
// ============================================================================
async function main() {
  const logos = buildLogoTemplates();
  const flyers = buildFlyerTemplates();
  const collages = buildCollageTemplates();
  const all = [...logos, ...flyers, ...collages];

  console.log(`Generated starter pack templates: Logos=${logos.length}, Flyers & Signs=${flyers.length}, Collages=${collages.length} (Total=${all.length})`);

  const itemsDir = path.join(OUT, PACK_PREFIX, 'items');
  const thumbsDir = path.join(OUT, PACK_PREFIX, 'thumbs');
  fs.mkdirSync(itemsDir, { recursive: true });
  fs.mkdirSync(thumbsDir, { recursive: true });

  const catalogEntries = [];

  for (const tpl of all) {
    const relItem = `${PACK_PREFIX}/items/${tpl.id}.json`;
    const relThumb = `${PACK_PREFIX}/thumbs/${tpl.id}.svg`;
    const itemFile = {
      id: tpl.id,
      title: tpl.title,
      category: tpl.category,
      tier: tpl.tier,
      width: tpl.width,
      height: tpl.height,
      source: 'Gleedwave Starter Pack',
      document: tpl.document,
    };
    fs.writeFileSync(path.join(OUT, relItem), JSON.stringify(itemFile));
    const thumbSvg = renderStarterThumbSvg(tpl.document.pages[0], 440);
    fs.writeFileSync(path.join(OUT, relThumb), thumbSvg);

    catalogEntries.push({
      id: tpl.id,
      title: tpl.title,
      category: tpl.category,
      tags: tpl.tags,
      tier: tpl.tier,
      type: 'static',
      width: tpl.width,
      height: tpl.height,
      aspectRatio: tpl.aspectRatio,
      aspect_ratio: tpl.aspectRatio,
      source: 'Gleedwave',
      file: relItem,
      thumb: relThumb,
      jsonUrl: `${PUBLIC_BASE}/${relItem}`,
      thumbUrl: `${PUBLIC_BASE}/${relThumb}`,
      thumb_url: `${PUBLIC_BASE}/${relThumb}`,
      license: 'CC0/Original',
      accent: tpl.accent,
      bg: tpl.bg,
      ...(tpl.bgEnd ? { bgEnd: tpl.bgEnd } : {}),
      ink: tpl.ink,
      headline: tpl.headline,
      swatches: tpl.swatches,
      pageCount: 1,
      quickFillFamily: tpl.document.quickFill.family,
    });
  }

  // Write standalone starter-packs manifest
  fs.writeFileSync(
    path.join(OUT, PACK_PREFIX, 'manifest.json'),
    JSON.stringify({ version: 1, count: catalogEntries.length, templates: catalogEntries }, null, 2),
  );

  // Fetch live templates-index.json and merge cleanly (deduplicating any previous gw-sp-* entries)
  console.log(`Fetching live index from ${PUBLIC_BASE}/templates-index.json ...`);
  const res = await fetch(`${PUBLIC_BASE}/templates-index.json`);
  if (!res.ok) {
    throw new Error(`Failed to fetch live templates-index.json: HTTP ${res.status}`);
  }
  const liveData = await res.json();
  const liveList = Array.isArray(liveData)
    ? liveData
    : Array.isArray(liveData.templates)
      ? liveData.templates
      : Array.isArray(liveData.items)
        ? liveData.items
        : [];

  const newIds = new Set(catalogEntries.map((e) => e.id));
  const preserved = liveList.filter((e) => e && e.id && !newIds.has(e.id) && !String(e.id).startsWith('gw-sp-'));
  const merged = [...catalogEntries, ...preserved];

  const outIndex = Array.isArray(liveData)
    ? merged
    : {
        ...liveData,
        updatedAt: new Date().toISOString(),
        total: merged.length,
        templates: merged,
      };

  fs.writeFileSync(path.join(OUT, 'templates-index.json'), JSON.stringify(outIndex));
  console.log(`Staged ${catalogEntries.length} new starter-pack templates + ${preserved.length} existing = ${merged.length} total in ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
