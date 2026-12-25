/**
 * Small bundled offline fallback set of open-source `@fontsource` `.woff2` fonts
 * (Latin subsets only to keep the bundle ultra-lean and fast).
 * Ensures Studio editors (Canvas, Cut, Brand Kit, Photo) always render crisp
 * typography even with zero network access or strict offline environments.
 */
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';

export const BUNDLED_OFFLINE_FONT_FAMILIES = new Set([
  'inter',
  'playfair display',
  'bebas neue',
  'space grotesk',
  'jetbrains mono',
]);
