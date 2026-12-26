import { slugify } from './util.mjs';

/**
 * Font pairings drawn from the 1,961-family Google Fonts catalog
 * (`public/google-fonts-catalog.json`). Every family is validated against the
 * catalog at build time and the CSS stack is generated exactly like
 * `buildCssStackForCategory` in `src/utils/fontLibrary.ts`, so the Studio
 * FontPicker recognises and lazy-loads each family.
 *
 * Tuple: [family, desiredWeight, avgCharWidthEm]
 */
const GROUPS = {
  'modern-sans': {
    heads: [
      ['Poppins', 700, 0.56],
      ['Montserrat', 800, 0.6],
      ['Sora', 700, 0.58],
      ['Manrope', 800, 0.55],
      ['Outfit', 700, 0.52],
      ['Plus Jakarta Sans', 800, 0.56],
      ['Lexend', 700, 0.58],
      ['Space Grotesk', 700, 0.55],
      ['Figtree', 800, 0.53],
      ['Red Hat Display', 800, 0.54],
      ['Bricolage Grotesque', 700, 0.54],
      ['Epilogue', 800, 0.56],
      ['Syne', 800, 0.6],
      ['Unbounded', 700, 0.68],
      ['Rubik', 800, 0.55],
      ['Archivo', 800, 0.54],
      ['Raleway', 800, 0.56],
      ['Josefin Sans', 700, 0.5],
    ],
    bodies: [
      ['Inter', 400, 0.52],
      ['DM Sans', 400, 0.52],
      ['Work Sans', 400, 0.54],
      ['Karla', 400, 0.5],
      ['Nunito Sans', 400, 0.52],
      ['Source Sans 3', 400, 0.48],
      ['IBM Plex Sans', 400, 0.53],
      ['Mulish', 400, 0.52],
      ['Public Sans', 400, 0.53],
      ['Libre Franklin', 400, 0.53],
    ],
  },
  'bold-display': {
    heads: [
      ['Bebas Neue', 400, 0.4],
      ['Anton', 400, 0.42],
      ['Oswald', 700, 0.45],
      ['Staatliches', 400, 0.46],
      ['League Spartan', 800, 0.56],
      ['Archivo Black', 400, 0.62],
      ['Teko', 600, 0.42],
      ['Fjalla One', 400, 0.46],
      ['Passion One', 700, 0.5],
      ['Russo One', 400, 0.58],
      ['Dela Gothic One', 400, 0.72],
      ['Alfa Slab One', 400, 0.62],
      ['Paytone One', 400, 0.56],
      ['Lilita One', 400, 0.5],
      ['Bungee', 400, 0.62],
      ['Titan One', 400, 0.58],
      ['Bangers', 400, 0.48],
    ],
    bodies: [
      ['Barlow', 400, 0.48],
      ['Roboto', 400, 0.5],
      ['Open Sans', 400, 0.54],
      ['Lato', 400, 0.5],
      ['Jost', 400, 0.5],
    ],
  },
  'editorial-serif': {
    heads: [
      ['Playfair Display', 700, 0.54],
      ['DM Serif Display', 400, 0.5],
      ['Fraunces', 700, 0.56],
      ['Cormorant Garamond', 700, 0.44],
      ['Lora', 700, 0.54],
      ['Libre Baskerville', 700, 0.58],
      ['Bodoni Moda', 700, 0.54],
      ['Instrument Serif', 400, 0.42],
      ['Gloock', 400, 0.54],
      ['Yeseva One', 400, 0.54],
      ['Prata', 400, 0.54],
      ['Rozha One', 400, 0.58],
      ['Young Serif', 400, 0.54],
      ['Noto Serif Display', 700, 0.52],
      ['EB Garamond', 700, 0.46],
      ['Abril Fatface', 400, 0.56],
      ['Marcellus', 400, 0.54],
      ['Cinzel', 700, 0.68],
    ],
    bodies: [
      ['Inter', 400, 0.52],
      ['DM Sans', 400, 0.52],
      ['Source Serif 4', 400, 0.5],
      ['Spectral', 400, 0.48],
      ['Merriweather', 400, 0.58],
      ['Crimson Pro', 400, 0.44],
      ['Libre Franklin', 400, 0.53],
    ],
  },
  'script-handwritten': {
    heads: [
      ['Pacifico', 400, 0.56],
      ['Lobster', 400, 0.5],
      ['Caveat', 700, 0.42],
      ['Permanent Marker', 400, 0.56],
      ['Dancing Script', 700, 0.48],
      ['Satisfy', 400, 0.46],
      ['Sacramento', 400, 0.4],
      ['Great Vibes', 400, 0.42],
      ['Amatic SC', 700, 0.38],
      ['Kalam', 700, 0.5],
      ['Shadows Into Light', 400, 0.44],
      ['Gochi Hand', 400, 0.48],
      ['Oleo Script', 700, 0.54],
    ],
    bodies: [
      ['Quicksand', 500, 0.5],
      ['Nunito Sans', 400, 0.52],
      ['Karla', 400, 0.5],
      ['Mulish', 400, 0.52],
      ['DM Sans', 400, 0.52],
    ],
  },
  'tech-mono': {
    heads: [
      ['Space Mono', 700, 0.62],
      ['JetBrains Mono', 800, 0.62],
      ['DM Mono', 500, 0.62],
      ['IBM Plex Mono', 700, 0.62],
      ['Roboto Mono', 700, 0.62],
      ['Orbitron', 800, 0.68],
      ['Chakra Petch', 700, 0.54],
      ['Michroma', 400, 0.7],
      ['Exo 2', 800, 0.52],
      ['Syncopate', 700, 0.74],
      ['Krona One', 400, 0.7],
      ['Audiowide', 400, 0.62],
      ['Courier Prime', 700, 0.62],
    ],
    bodies: [
      ['IBM Plex Sans', 400, 0.53],
      ['Inter', 400, 0.52],
      ['Space Grotesk', 400, 0.54],
      ['JetBrains Mono', 400, 0.62],
    ],
  },
  'retro-playful': {
    heads: [
      ['Righteous', 400, 0.56],
      ['Limelight', 400, 0.56],
      ['Monoton', 400, 0.72],
      ['Rubik Mono One', 400, 0.78],
      ['Special Elite', 400, 0.56],
      ['Baloo 2', 800, 0.54],
      ['Fredoka', 600, 0.54],
      ['Chewy', 400, 0.52],
      ['Comfortaa', 700, 0.58],
      ['Climate Crisis', 400, 0.74],
      ['Tilt Warp', 400, 0.56],
      ['Anybody', 800, 0.56],
    ],
    bodies: [
      ['Quicksand', 500, 0.5],
      ['Karla', 400, 0.5],
      ['Nunito Sans', 400, 0.52],
      ['DM Sans', 400, 0.52],
    ],
  },
};

function cssStack(family, category) {
  const q = `"${family}"`;
  switch (category) {
    case 'serif':
      return `${q}, Georgia, "Times New Roman", serif`;
    case 'monospace':
      return `${q}, ui-monospace, "SF Mono", Menlo, monospace`;
    case 'handwriting':
      return `${q}, "Segoe Script", cursive`;
    case 'display':
      return `${q}, "Avenir Next", "Arial Black", sans-serif`;
    default:
      return `${q}, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  }
}

function nearestWeight(weights, desired) {
  if (weights.includes(desired)) return desired;
  return weights.reduce((best, w) => (Math.abs(w - desired) < Math.abs(best - desired) ? w : best), weights[0]);
}

/** Generic font stack for SVG thumbnails (web fonts cannot load inside <img> SVG). */
export function thumbStack(category) {
  switch (category) {
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    case 'monospace':
      return 'ui-monospace, Menlo, Consolas, monospace';
    case 'handwriting':
      return '"Segoe Script", "Comic Sans MS", cursive';
    case 'display':
      return 'Impact, "Arial Black", sans-serif';
    default:
      return 'Helvetica, Arial, sans-serif';
  }
}

export function loadCatalog(raw) {
  const byName = new Map();
  for (const [family, category, weights] of raw.fonts) {
    byName.set(family.toLowerCase(), { family, category, weights });
  }
  return { total: raw.fonts.length, byName };
}

function resolve(catalog, tuple) {
  const [family, desired, em] = tuple;
  const entry = catalog.byName.get(family.toLowerCase());
  if (!entry) throw new Error(`Font "${family}" is not in the Google Fonts catalog (${catalog.total} families).`);
  return {
    family: entry.family,
    category: entry.category,
    weight: nearestWeight(entry.weights, desired),
    em,
    css: cssStack(entry.family, entry.category),
  };
}

/** Builds every head×body pairing (each head gets 3 deterministic body companions). */
export function buildFontPairs(catalog) {
  const pairs = [];
  for (const [group, def] of Object.entries(GROUPS)) {
    def.heads.forEach((headTuple, hi) => {
      const head = resolve(catalog, headTuple);
      for (let k = 0; k < 3; k += 1) {
        const body = resolve(catalog, def.bodies[(hi + k) % def.bodies.length]);
        pairs.push({
          id: `${slugify(head.family)}__${slugify(body.family)}`,
          group,
          head,
          body,
        });
      }
    });
  }
  return pairs;
}

export const FONT_GROUPS = Object.keys(GROUPS);
