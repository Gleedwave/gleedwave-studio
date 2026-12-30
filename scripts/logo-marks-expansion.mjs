/**
 * Expansion catalog for Gleedwave Studio R2 logo-marks library:
 *   - 25 Animals (organic CC0-1.0 silhouettes)
 *   - 25 Birds (organic CC0-1.0 silhouettes)
 *   - 25 Trees (organic CC0-1.0 silhouettes)
 *   - 25 Letter Styles (editable text-icons with `kind: "editable-letter-mark"` and `{{LETTER}}` token)
 *
 * All artwork is authored strictly under CC0-1.0 Universal for Gleedwave Studio,
 * using `viewBox="0 0 256 256"` and `currentColor` exclusively (zero hardcoded hex colors).
 */

export const EXPANSION_CATEGORIES = [
  { id: 'animals', label: 'Animals' },
  { id: 'birds', label: 'Birds' },
  { id: 'trees', label: 'Trees' },
  { id: 'letter-styles', label: 'Letter Styles' },
];

function svgFill(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">${inner}</svg>`;
}

export const EXPANSION_SVGS = {
  // ==================== ANIMALS (25) ====================
  lion: svgFill(`
    <path d="M128 24c14 0 24 8 34 4 12-4 24 6 26 18 12 4 20 16 18 28 10 10 12 24 6 36 8 12 4 28-6 36 2 14-6 26-18 32-4 14-16 22-30 22-10 10-22 14-30 14s-20-4-30-14c-14 0-26-8-30-22-12-6-20-18-18-32-10-8-14-24-6-36-6-12-4-26 6-36-2-12 6-24 18-28 2-12 14-22 26-18 10 4 20-4 34-4Zm0 42c-28 0-48 22-48 52 0 32 22 58 48 64 26-6 48-32 48-64 0-30-20-52-48-52Z" fill-rule="evenodd"/>
    <path d="M104 106a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm48 0a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm-24 22c-10 0-16 6-14 14 2 6 8 10 14 12 6-2 12-6 14-12 2-8-4-14-14-14Z"/>
  `),
  wolf: svgFill(`
    <path d="M68 34 94 74c10-4 22-6 34-6s24 2 34 6l26-40 12 58c10 14 16 30 14 48-4 22-18 38-34 48l-28 38c-10 8-38 8-48 0l-28-38c-16-10-30-26-34-48-2-18 4-34 14-48l12-58Zm24 78c-10 4-16 10-18 16 10 4 20 2 28-4l-10-12Zm72 0-10 12c8 6 18 8 28 4-2-6-8-12-18-16Zm-36 44c-10 0-18 6-16 14 2 8 10 12 16 14 6-2 14-6 16-14 2-8-6-14-16-14Z" fill-rule="evenodd"/>
  `),
  fox: svgFill(`
    <path d="M44 36 96 76c10-4 20-6 32-6s22 2 32 6l52-40-6 68c12 16 18 34 12 52-8 24-36 42-62 56l-28 16-28-16c-26-14-54-32-62-56-6-18 0-36 12-52l-6-68Zm22 86c-8 4-14 12-16 20 12 2 24-2 32-10l-16-10Zm124 0-16 10c8 8 20 12 32 10-2-8-8-16-16-20Zm-62 58c-10 0-16 6-14 14 2 6 8 10 14 12 6-2 12-6 14-12 2-8-4-14-14-14Z" fill-rule="evenodd"/>
  `),
  bear: svgFill(`
    <path d="M68 42a26 26 0 0 1 36 10c8-2 16-4 24-4s16 2 24 4a26 26 0 1 1 34 34c8 14 12 30 10 48-4 38-30 74-68 78-38-4-64-40-68-78-2-18 2-34 10-48a26 26 0 0 1-2-44Zm30 72a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm60 0a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-30 22c-16 0-28 12-28 26s12 24 28 24 28-10 28-24-12-26-28-26Z" fill-rule="evenodd"/>
  `),
  deer: svgFill(`
    <path d="M128 228c-18 0-32-12-36-28l-14-44-28-14c-8-4-12-12-8-20 4-6 12-8 20-6l26 8 6-22c-22-12-38-34-44-62a7 7 0 0 1 13-3c4 18 14 32 28 42l-6-28a6 6 0 1 1 12-2l8 36c6 2 14 4 23 4s17-2 23-4l8-36a6 6 0 1 1 12 2l-6 28c14-10 24-24 28-42a7 7 0 0 1 13 3c-6 28-22 50-44 62l6 22 26-8c8-2 16 0 20 6 4 8 0 16-8 20l-28 14-14 44c-4 16-18 28-36 28Z"/>
  `),
  stag: svgFill(`
    <path d="M128 232c-20-6-36-22-40-44l-10-46-24-18c-8-6-8-18 2-22l28-8 8-22c-26-10-48-34-54-64a6 6 0 1 1 12-2c4 16 14 30 26 40l-4-26a6 6 0 1 1 12-2l6 36c8 4 16 8 24 10l-4-24a6 6 0 1 1 12-2l6 28h12l6-28a6 6 0 1 1 12 2l-4 24c8-2 16-6 24-10l6-36a6 6 0 1 1 12 2l-4 26c12-10 22-24 26-40a6 6 0 1 1 12 2c-6 30-28 54-54 64l8 22 28 8c10 4 10 16 2 22l-24 18-10 46c-4 22-20 38-40 44Z"/>
  `),
  elephant: svgFill(`
    <path d="M78 60c-30 0-50 24-50 56 0 28 16 48 38 54v42a10 10 0 0 0 20 0v-22h28v22a10 10 0 0 0 20 0v-26h32v26a10 10 0 0 0 20 0v-44c10-6 18-16 22-28 4 14 6 32-4 44-4 6 0 14 8 14 14 0 24-14 24-38 0-48-28-92-76-98-18-2-36-2-54-2H78Zm82 46a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z" fill-rule="evenodd"/>
  `),
  whale: svgFill(`
    <path d="M26 154c0-46 38-82 90-82 44 0 80 28 90 66 10-8 22-20 26-34 4 16 2 34-8 46 12 4 22 14 24 26-14-4-28-2-38 6-14 18-42 28-78 28-58 0-106-22-106-56Zm54-20a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z" fill-rule="evenodd"/>
    <path d="M108 58c-2-14-12-26-26-28 12-4 24 2 30 14 6-12 18-18 30-14-14 2-24 14-26 28h-8Z"/>
  `),
  dolphin: svgFill(`
    <path d="M214 198c-16-4-30-14-38-28-14-24-38-36-66-32-18 2-34 10-48 22-6 6-14 8-22 6 8-12 14-24 16-36-10 2-20 0-28-6 12-10 24-16 38-18 14-30 46-54 84-56 4-14 14-26 28-32-6 14-4 28 2 40 24 14 40 40 42 70 2 18-4 36-14 50 12 6 20 14 22 24-10-4-16-6-16-6Zm-98-98a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" fill-rule="evenodd"/>
  `),
  horse: svgFill(`
    <path d="M160 28c10 10 18 24 20 40 16 14 28 34 32 58 2 10-4 20-14 22-8 2-16-2-20-10l-14-24-14 8c-4 22 2 46 18 68l16 34H62l12-48c-14-14-22-34-22-56 0-34 20-64 52-76l8-18c14 0 28 4 40 12l8-10Zm-6 44a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" fill-rule="evenodd"/>
  `),
  cat: svgFill(`
    <path d="M64 36 96 68c10-4 20-6 32-6s22 2 32 6l32-32 6 58c10 16 14 34 10 54-6 36-34 68-80 72-46-4-74-36-80-72-4-20 0-38 10-54l6-58Zm34 80a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm60 0a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-30 24c-6 0-10 4-8 10 2 4 6 6 8 8 2-2 6-4 8-8 2-6-2-10-8-10Z" fill-rule="evenodd"/>
  `),
  dog: svgFill(`
    <path d="M58 48c-22 10-32 38-24 64 4 14 14 24 26 26 4 38 30 74 68 78 38-4 64-40 68-78 12-2 22-12 26-26 8-26-2-54-24-64-14-6-28-2-38 8-10-4-20-6-32-6s-22 2-32 6c-10-10-24-14-38-8Zm40 68a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm60 0a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-30 24c-12 0-20 8-18 18 2 8 10 14 18 16 8-2 16-8 18-16 2-10-6-18-18-18Z" fill-rule="evenodd"/>
  `),
  rabbit: svgFill(`
    <path d="M98 22c-16 0-26 24-22 58 2 14 6 26 12 36-18 12-30 32-30 56 0 34 30 60 70 60s70-26 70-60c0-24-12-44-30-56 6-10 10-22 12-36 4-34-6-58-22-58-14 0-24 24-22 56 0 8 2 16 4 24-6-2-14-2-24 0 2-8 4-16 4-24 2-32-8-56-22-56Zm6 126a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm48 0a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z" fill-rule="evenodd"/>
  `),
  frog: svgFill(`
    <path d="M76 52a28 28 0 0 1 48 14h8a28 28 0 1 1 52 14c18 14 30 36 30 60 0 42-38 72-86 72s-86-30-86-72c0-24 12-46 30-60a28 28 0 0 1 4-28Zm14 24a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm76 0a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-82 70c12 16 28 24 44 24s32-8 44-24c-14 6-28 10-44 10s-30-4-44-10Z" fill-rule="evenodd"/>
  `),
  turtle: svgFill(`
    <path d="M128 46c-14 0-24 14-22 30 8-2 14-4 22-4s14 2 22 4c2-16-8-30-22-30Zm-60 44c-14-8-30-2-36 12 8 12 20 18 32 18l4-30Zm120 0 4 30c12 0 24-6 32-18-6-14-22-20-36-12ZM68 178c-12 6-20 18-18 32 14 2 26-4 34-14l-16-18Zm120 0-16 18c8 10 20 16 34 14 2-14-6-26-18-32Z"/>
    <path d="M128 84c-38 0-64 28-64 64s26 64 64 64 64-28 64-64-26-64-64-64Zm0 26 24 18-8 34h-32l-8-34 24-18Z" fill-rule="evenodd"/>
  `),
  butterfly: svgFill(`
    <path d="M118 118C94 74 56 44 32 58c-18 10-14 48 6 70 14 14 34 20 56 18-24 10-42 30-34 52 8 20 34 22 52 6 8-8 12-18 14-30v-56h-8Zm20 0c24-44 62-74 86-60 18 10 14 48-6 70-14 14-34 20-56 18 24 10 42 30 34 52-8 20-34 22-52 6-8-8-12-18-14-30v-56h8Z"/>
    <rect x="121" y="72" width="14" height="114" rx="7"/>
    <path d="M122 76c-8-16-18-26-28-30a5 5 0 0 1 4-9c14 6 24 18 30 35l-6 4Zm12 0c8-16 18-26 28-30a5 5 0 0 0-4-9c-14 6-24 18-30 35l6 4Z"/>
  `),
  bee: svgFill(`
    <path d="M116 96C84 64 46 58 34 78c-10 16 4 44 36 52 16 4 32 2 46-4V96Zm24 0c32-32 70-38 82-18 10 16-4 44-36 52-16 4-32 2-46-4V96Z"/>
    <path d="M128 62c-16 0-28 14-28 32v76c0 24 14 44 28 54 14-10 28-30 28-54V94c0-18-12-32-28-32Zm-18 64h36v14h-36v-14Zm0 28h36v14h-36v-14Z" fill-rule="evenodd"/>
  `),
  fish: svgFill(`
    <path d="M30 128c26-38 72-60 116-54 22 2 42 12 58 26l26-28v112l-26-28c-16 14-36 24-58 26-44 6-90-16-116-54Zm52-14a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm50-12c-10 16-10 36 0 52 14-12 20-32 14-48-4-4-10-6-14-4Z" fill-rule="evenodd"/>
  `),
  octopus: svgFill(`
    <path d="M128 32c-40 0-68 28-68 68 0 24 12 44 30 56-16 14-34 24-52 24a9 9 0 0 0 0 18c24 0 46-12 62-28-4 18-12 34-24 44a9 9 0 0 0 12 14c16-14 26-34 30-56v48a9 9 0 0 0 18 0v-48c4 22 14 42 30 56a9 9 0 0 0 12-14c-12-10-20-26-24-44 16 16 38 28 62 28a9 9 0 0 0 0-18c-18 0-36-10-52-24 18-12 30-32 30-56 0-40-28-68-68-68Zm-24 62a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm48 0a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" fill-rule="evenodd"/>
  `),
  panda: svgFill(`
    <path d="M64 38a28 28 0 0 1 40 12c8-2 16-4 24-4s16 2 24 4a28 28 0 1 1 36 38c8 14 12 30 10 48-4 40-32 74-70 76-38-2-66-36-70-76-2-18 2-34 10-48a28 28 0 0 1-4-50Zm34 70c-14 4-22 18-18 32 4 12 18 18 30 12 12-6 14-20 8-32-4-10-12-14-20-12Zm60 0c-8-2-16 2-20 12-6 12-4 26 8 32 12 6 26 0 30-12 4-14-4-28-18-32Zm-30 46c-10 0-16 6-14 14 2 6 8 10 14 12 6-2 12-6 14-12 2-8-4-14-14-14Z" fill-rule="evenodd"/>
  `),
  tiger: svgFill(`
    <path d="M66 42a22 22 0 0 1 32 12c10-4 20-6 30-6s20 2 30 6a22 22 0 1 1 30 30c12 18 18 38 14 60-6 38-34 68-74 74-40-6-68-36-74-74-4-22 2-42 14-60a22 22 0 0 1-2-42Zm54 24h16l-8 26-8-26Zm-44 26 22 12-6 10-16-22Zm104 0-16 22-6-10 22-12Zm-82 28a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm60 0a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-30 28c-12 0-20 8-18 16 2 8 10 12 18 16 8-4 16-8 18-16 2-8-6-16-18-16Z" fill-rule="evenodd"/>
  `),
  koala: svgFill(`
    <path d="M58 58c-24 0-40 22-38 48 2 22 16 38 36 42 8 36 36 64 72 64s64-28 72-64c20-4 34-20 36-42 2-26-14-48-38-48-12 0-22 6-30 14-12-8-26-12-40-12s-28 4-40 12c-8-8-18-14-30-14Zm40 62a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm60 0a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-30 6c-14 0-22 14-20 32 2 14 10 24 20 24s18-10 20-24c2-18-6-32-20-32Z" fill-rule="evenodd"/>
  `),
  seahorse: svgFill(`
    <path d="M142 32c-24 0-42 18-44 42l-26 10a7 7 0 0 0 4 13l26-4c6 12 18 20 30 24-14 14-22 34-20 56 2 28 22 50 48 50 20 0 36-14 36-32 0-16-12-28-26-28-10 0-18 8-18 16a7 7 0 0 0 14 0c0-2 2-4 4-4 6 0 12 6 12 16 0 10-8 18-22 18-18 0-32-16-32-38 0-20 12-36 30-46 14-8 24-22 24-40 0-30-16-53-40-53Zm-6 28a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" fill-rule="evenodd"/>
  `),
  gecko: svgFill(`
    <path d="M128 28c-16 0-28 14-26 32 2 10 8 18 14 24-16 4-32 0-44-12a8 8 0 0 0-12 10c14 16 34 24 54 22-2 16-2 32 2 46-18 6-34 2-46-10a8 8 0 0 0-12 10c14 16 36 22 58 16 8 24 22 44 44 58a9 9 0 0 0 10-15c-18-12-30-28-36-48 18 4 38-2 52-16a8 8 0 0 0-12-10c-10 10-24 14-40 10 2-14 2-28 0-42 18 2 38-6 52-22a8 8 0 0 0-12-10c-12 12-26 16-40 12 6-6 12-14 14-24 2-18-10-32-26-32Z"/>
  `),
  hedgehog: svgFill(`
    <path d="M116 64 98 44l-8 24-24-12 4 26-26 4 14 22-22 14 22 16-14 22 28 6c16 14 40 22 68 22h52c14 0 24-10 24-22 0-10-6-18-16-22-8-34-34-60-68-68l-16-14Zm74 78a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z" fill-rule="evenodd"/>
  `),

  // ==================== BIRDS (25) ====================
  eagle: svgFill(`
    <path d="M128 96c-28-36-70-54-104-46 14 20 32 34 52 42-20 4-38 14-50 28 24 4 48 0 68-10-10 14-14 30-10 48 16-10 30-24 38-42h12c8 18 22 32 38 42 4-18 0-34-10-48 20 10 44 14 68 10-12-14-30-24-50-28 20-8 38-22 52-42-34-8-76 10-104 46Zm0 30-22 86h44l-22-86Zm0-72c-12 0-22 10-22 22 0 8 4 14 10 18h24c6-4 10-10 10-18 0-12-10-22-22-22Z"/>
  `),
  owl: svgFill(`
    <path d="M72 34 98 54c10-4 20-6 30-6s20 2 30 6l26-20 6 44c16 18 24 42 22 70-4 46-36 76-84 78-48-2-80-32-84-78-2-28 6-52 22-70l6-44Zm28 62a20 20 0 1 0 0 40 20 20 0 0 0 0-40Zm56 0a20 20 0 1 0 0 40 20 20 0 0 0 0-40Zm-28 32-12 18 12 16 12-16-12-18Z" fill-rule="evenodd"/>
  `),
  swan: svgFill(`
    <path d="M158 36c-22 0-38 18-38 42 0 16 8 30 14 44-28-6-62-2-90 18-8 6-14 14-16 24 12 24 48 40 94 40 52 0 96-18 106-44-16-10-36-14-56-10 10-18 18-38 18-62 0-30-14-52-32-52Zm2 20a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
    <path d="M36 210c22 10 46 10 68 0 16-8 32-8 48 0 22 10 46 10 68 0a6 6 0 0 1 5 11c-25 12-52 12-78 0-12-6-26-6-38 0-26 12-53 12-78 0a6 6 0 0 1 5-11Z"/>
  `),
  heron: svgFill(`
    <path d="M154 34c-16 0-28 12-28 28 0 12 8 24 14 36-30 8-58 26-74 52l48 10 10 66h12l-6-62 18 2 14 60h12l-14-64c24-12 40-32 42-56-14-6-30-8-46-4 4-14 10-28 20-38l30-10-30-10c-6-6-14-10-22-10Z"/>
  `),
  hummingbird: svgFill(`
    <path d="M116 40c-20 26-26 56-18 86-22-16-48-24-74-20 14 22 36 38 62 44-16 14-28 32-32 54 22-8 44-22 60-40 16-4 32-12 44-24 10-10 16-22 20-34l54-22-54 6c-4-14-16-24-30-22-10-14-20-22-32-28Z"/>
  `),
  dove: svgFill(`
    <path d="M108 42c-22 24-30 58-22 92-18-8-38-10-58-4 14 20 34 34 58 40-10 14-16 30-16 48 22-10 42-24 58-42 26-2 52-14 70-34 8-10 14-20 18-32l18-10-22-8c-4-14-16-24-30-22-18-16-46-28-74-28Z"/>
  `),
  raven: svgFill(`
    <path d="M158 40c-16 0-30 8-38 22-26 14-50 40-62 72l-26 52 54-16c12 10 26 16 42 18l8 36h14l-4-36c24-6 44-24 52-48 8-22 4-46-8-64l34-14-34-10c-8-8-20-12-32-12Zm4 24a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
  `),
  falcon: svgFill(`
    <path d="M228 48c-46 6-90 26-120 62l-24-12c-16-8-36-4-48 10l28 12c-16 14-28 32-36 52l56-24c16 14 38 22 62 20-12 14-18 32-18 52 24-12 46-32 60-58 24-28 38-68 40-114Z"/>
  `),
  kingfisher: svgFill(`
    <path d="M138 56c-18 0-34 10-44 26-22 14-42 36-52 64l-14 40 48-16c18 14 42 20 66 14 30-8 52-34 56-66l38-22-44 2c-8-24-28-42-54-42Zm12 24a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
  `),
  peacock: svgFill(`
    <path d="M128 32c-54 0-98 44-98 98 0 28 12 52 30 70l22-18c-12-14-20-32-20-52 0-36 30-66 66-66s66 30 66 66c0 20-8 38-20 52l22 18c18-18 30-42 30-70 0-54-44-98-98-98Zm0 54c-14 0-24 12-24 26 0 12 6 22 12 32l-18 76h60l-18-76c6-10 12-20 12-32 0-14-10-26-24-26Z"/>
  `),
  robin: svgFill(`
    <path d="M148 54c-18 0-32 10-40 24-24 10-44 28-56 54l-24 28 46-6c16 20 42 32 70 28 34-4 60-32 62-66 0-14-4-26-12-36l26-10-26-8c-10-6-22-8-34-6h-12Zm12 26a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
    <path d="M114 180v42h12v-42h-12Zm24 0v42h12v-42h-12Z"/>
  `),
  swallow: svgFill(`
    <path d="M128 102c-26-38-68-62-104-58 18 28 44 50 74 64-24 18-48 44-58 76 28-14 54-34 74-58l14 48 14-48c20 24 46 44 74 58-10-32-34-58-58-76 30-14 56-36 74-64-36-4-78 20-104 58Z"/>
  `),
  flamingo: svgFill(`
    <path d="M148 32c-20 0-34 16-32 36 2 14 10 26 16 40-26 6-48 24-54 50 18 14 44 18 68 10l6 56h12l-4-58 16 28-24 24 8 8 32-30-18-36c12-12 18-28 16-46-2-18-10-34-18-48 6-8 14-12 24-10 4-14-12-24-28-24Z"/>
  `),
  pelican: svgFill(`
    <path d="M150 42c-16 0-30 14-30 32 0 14 8 28 14 40-34-2-70 14-88 46-6 10-8 22-4 32 22 18 54 26 88 20 36-6 64-32 70-66 4-20-2-40-14-56h42c-4 22-20 38-42 40 2-14 0-28-6-40h42c-10-16-28-26-48-26-4-12-12-22-24-22Z"/>
  `),
  toucan: svgFill(`
    <path d="M114 48c-26 0-48 20-52 48-6 36 6 74 28 104l-18 24h56c24-26 36-62 32-100 28 4 56-4 72-24-14-32-52-52-94-48-8-2-16-4-24-4Zm10 26a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z" fill-rule="evenodd"/>
  `),
  cardinal: svgFill(`
    <path d="M142 28 118 68c-24 12-44 34-54 62l-26 54 50-14c16 14 38 22 62 18 32-6 56-34 58-68 0-14-4-26-10-38l28-14-30-10c-8-14-24-26-54-30Zm10 46a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
  `),
  crow: svgFill(`
    <path d="M164 46c-18 0-32 10-40 26-26 12-52 34-68 64l-24 44 52-10c14 10 30 16 48 16l6 38h14l-4-38c26-6 46-24 54-50 6-18 4-38-4-54l32-12-30-10c-10-10-22-14-36-14Z"/>
  `),
  wren: svgFill(`
    <path d="M156 76c-16 0-30 10-36 24-22 4-42 16-54 34l-32-28-6 12 28 38c14 22 40 36 68 34 36-2 64-30 66-66 0-12-4-24-10-32l24-8-24-6c-8-2-16-2-24-2Zm-38 112v36h10v-36h-10Zm24 0v36h10v-36h-10Z"/>
  `),
  sparrow: svgFill(`
    <path d="M160 64c-16 0-30 10-38 22-24 10-46 28-60 54l-28 24 48-2c16 18 40 28 66 24 32-4 58-30 60-64 0-12-4-24-10-34l26-10-26-8c-10-4-24-6-38-6Z"/>
    <path d="M116 184v40h10v-40h-10Zm24 0v40h10v-40h-10Z"/>
  `),
  stork: svgFill(`
    <path d="M148 34c-14 0-26 12-26 26 0 12 6 24 12 34-34 8-64 28-80 58 22 14 48 20 74 16l8 58h12l-6-58 18 2 10 56h12l-10-58c24-10 40-30 42-54-16-8-34-10-52-6 4-14 10-28 20-38l44-16-44-6c-8-8-18-14-30-14Z"/>
  `),
  crane: svgFill(`
    <path d="M128 84c-28-28-68-42-100-34 14 26 40 46 70 56-16 16-24 38-22 62 18-12 36-28 48-48l8 86h12l6-86c16 18 36 32 58 40-6-22-18-42-36-56 26-10 48-28 60-52-32-6-72 8-104 32Zm0-48c-10 0-18 8-18 18 0 8 4 14 10 18h16c6-4 10-10 10-18 0-10-8-18-18-18Z"/>
  `),
  hawk: svgFill(`
    <path d="M224 44c-48 10-92 34-122 72l-46-12c-10 10-16 22-16 36l40 8-32 42 54-18c16 12 36 18 58 16l-10 40c26-12 48-34 62-62 18-32 22-76 12-122Z"/>
  `),
  bluejay: svgFill(`
    <path d="M148 34 122 64c-26 12-50 34-62 64l-32 54 58-16c16 16 40 24 64 20 34-6 58-34 60-68 0-14-4-28-12-40l28-12-30-10c-10-12-26-22-48-22Zm10 42a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
  `),
  phoenix: svgFill(`
    <path d="M128 24c-10 14-14 30-8 46-28-24-66-32-96-18 16 24 40 42 68 50-24 10-44 28-54 52 24-4 48-12 68-26-10 22-14 48-8 74 14-14 24-30 30-48 6 18 16 34 30 48 6-26 2-52-8-74 20 14 44 22 68 26-10-24-30-42-54-52 28-8 52-26 68-50-30-14-68-6-96 18 6-16 2-32-8-46Z"/>
  `),
  duck: svgFill(`
    <path d="M162 46c-20 0-36 16-36 36 0 12 6 22 14 30-32-2-66 10-88 34-12 14-16 30-12 46 20 16 52 24 88 22 46-2 84-26 92-60 4-16-2-32-12-44 2-14-2-28-10-38l30-8-28-12c-10-4-24-6-38-6Zm8 22a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill-rule="evenodd"/>
  `),

  // ==================== TREES (25) ====================
  oak: svgFill(`
    <path d="M128 26c-22 0-40 12-48 30-22 2-40 20-40 44 0 14 6 26 16 34-6 10-8 22-4 34 8 20 30 30 52 24h14v38H96a6 6 0 0 0 0 12h64a6 6 0 0 0 0-12h-22v-38h14c22 6 44-4 52-24 4-12 2-24-4-34 10-8 16-20 16-34 0-24-18-42-40-44-8-18-26-30-48-30Z"/>
  `),
  pine: svgFill(`
    <path d="M128 22 78 92h26l-36 52h28l-40 58h64v32h16v-32h64l-40-58h28l-36-52h26L128 22Z"/>
  `),
  willow: svgFill(`
    <path d="M128 28c-48 0-86 38-86 92 0 24 6 46 16 64h14c-8-18-12-38-12-60 0-32 16-58 40-70-12 22-18 52-18 86 0 16 2 32 6 44h14c-4-16-6-32-6-48 0-32 8-60 22-78v168h20V58c14 18 22 46 22 78 0 16-2 32-6 48h14c4-12 6-28 6-44 0-34-6-64-18-86 24 12 40 38 40 70 0 22-4 42-12 60h14c10-18 16-40 16-64 0-54-38-92-86-92Z"/>
  `),
  palm: svgFill(`
    <path d="M128 84c-14-26-44-42-76-36 22 14 40 30 52 50-30-6-62 4-82 28 26 4 54 4 78-4-20 18-32 42-34 68 18-18 36-34 56-44l-14 84h28l-14-84c20 10 38 26 56 44-2-26-14-50-34-68 24 8 52 8 78 4-20-24-52-34-82-28 12-20 30-36 52-50-32-6-62 10-76 36Z"/>
  `),
  maple: svgFill(`
    <path d="M128 22 108 64l-26-12 8 34-46-6 26 32-24 18 38 14-8 24 44-8v68h16v-68l44 8-8-24 38-14-24-18 26-32-46 6 8-34-26 12-20-42Z"/>
  `),
  cedar: svgFill(`
    <path d="M128 24 94 74h68L128 24Zm-44 64-24 36h136l-24-36H84Zm-32 50-24 44h200l-24-44H52Zm68 54v40h16v-40h-16Z"/>
  `),
  cypress: svgFill(`
    <path d="M128 20c-18 36-34 86-34 134 0 26 12 44 26 50v28h16v-28c14-6 26-24 26-50 0-48-16-98-34-134Z"/>
  `),
  bonsai: svgFill(`
    <path d="M84 54c-26 0-46 16-46 36s20 32 46 32h18c4 14 2 28-10 40H64l12 36h104l12-36h-48c-12-12-12-26-4-38h40c24 0 42-14 42-32s-18-32-42-32c-16 0-30 8-36 18-8-14-26-24-60-24Z"/>
  `),
  'olive-tree': svgFill(`
    <path d="M128 32c-46 0-84 32-84 74 0 36 28 66 64 72 4 14 0 30-14 42h68c-14-12-18-28-14-42 36-6 64-36 64-72 0-42-38-74-84-74Zm-18 92c-12-8-22-18-28-30 14 4 24 14 28 30Zm36 0c4-16 14-26 28-30-6 12-16 22-28 30Z" fill-rule="evenodd"/>
  `),
  birch: svgFill(`
    <path d="M128 26c-34 0-62 34-62 78 0 38 22 68 54 74v52h16v-52c32-6 54-36 54-74 0-44-28-78-62-78Zm-6 162h12v6h-12v-6Zm0 18h12v6h-12v-6Z" fill-rule="evenodd"/>
  `),
  redwood: svgFill(`
    <path d="M128 18 92 78h18l-28 48h20l-32 56h44v52h28v-52h44l-32-56h20l-28-48h18L128 18Z"/>
  `),
  sakura: svgFill(`
    <path d="M128 32c-22 0-42 12-52 30-24 2-44 22-44 46 0 22 16 40 36 44 10 14 28 22 46 20 2 18-6 36-22 50h72c-16-14-24-32-22-50 18 2 36-6 46-20 20-4 36-22 36-44 0-24-20-44-44-46-10-18-30-30-52-30Zm-34 52a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm68 10a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-34 22a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" fill-rule="evenodd"/>
  `),
  acacia: svgFill(`
    <path d="M128 62c-58 0-104 20-104 44 0 18 28 32 66 36l28 36v54h20v-54l28-36c38-4 66-18 66-36 0-24-46-44-104-44Z"/>
  `),
  'fern-tree': svgFill(`
    <path d="M128 100c-14-34-44-56-82-56 18 18 36 38 48 60-28-6-56 4-74 26 26 4 52 2 76-8-14 14-24 32-28 52 16-14 34-26 52-34v92h16v-92c18 8 36 20 52 34-4-20-14-38-28-52 24 10 50 12 76 8-18-22-46-32-74-26 12-22 30-42 48-60-38 0-68 22-82 56Z"/>
  `),
  mangrove: svgFill(`
    <path d="M128 32c-46 0-82 30-82 70 0 32 24 58 58 66l-34 62h16l26-54 16 54h16l-8-56 26 56h16l-32-62c34-8 58-34 58-66 0-40-36-70-82-70Z"/>
  `),
  spruce: svgFill(`
    <path d="M128 20 96 68h18l-30 42h20l-34 46h22l-38 48h66v30h16v-30h66l-38-48h22l-34-46h20l-30-42h18L128 20Z"/>
  `),
  juniper: svgFill(`
    <path d="M128 24c-24 22-46 58-50 98-4 32 10 58 38 66v44h24v-44c28-8 42-34 38-66-4-40-26-76-50-98Z"/>
  `),
  aspen: svgFill(`
    <path d="M128 24c-32 18-56 58-56 100 0 34 20 60 48 68v40h16v-40c28-8 48-34 48-68 0-42-24-82-56-100Zm0 38c6 26 6 58 0 92-6-34-6-66 0-92Z" fill-rule="evenodd"/>
  `),
  chestnut: svgFill(`
    <path d="M128 26c-48 0-86 38-86 86 0 42 30 76 70 82v38h32v-38c40-6 70-40 70-82 0-48-38-86-86-86Zm-28 96 28 26 28-26-10 38h-36l-10-38Z" fill-rule="evenodd"/>
  `),
  ginkgo: svgFill(`
    <path d="M128 36c-52 0-96 28-100 72 20 26 52 44 92 48v76h16v-76c40-4 72-22 92-48-4-44-48-72-100-72Zm0 22 10 56h-20l10-56Z" fill-rule="evenodd"/>
  `),
  'cypress-cluster': svgFill(`
    <path d="M72 64c-14 28-24 68-24 104 0 20 8 34 18 38v26h12v-26c10-4 18-18 18-38 0-36-10-76-24-104Zm56-38c-18 36-30 84-30 130 0 26 10 42 22 48v28h16v-28c12-6 22-22 22-48 0-46-12-94-30-130Zm56 46c-14 26-22 62-22 96 0 20 8 32 16 36v28h12v-28c8-4 16-16 16-36 0-34-8-70-22-96Z"/>
  `),
  'mountain-pine': svgFill(`
    <path d="M22 214 82 114l28 46 38-64 86 118H22Z" opacity="0.35"/>
    <path d="M128 32 86 96h22l-32 48h24l-36 52h56v34h16v-34h56l-36-52h24l-32-48h22L128 32Z"/>
  `),
  'forest-trio': svgFill(`
    <path d="M64 76 34 132h18l-24 46h30v54h12v-54h30l-24-46h18L64 76Zm64-48L86 104h22l-30 56h42v72h16v-72h42l-30-56h22L128 28Zm64 52-30 54h18l-24 44h30v54h12v-54h30l-24-44h18l-30-54Z"/>
  `),
  'apple-tree': svgFill(`
    <path d="M128 28c-48 0-86 36-86 82 0 40 28 72 68 80v42h36v-42c40-8 68-40 68-80 0-46-38-82-86-82Zm-34 52a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm68 8a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm-34 38a12 12 0 1 0 0 24 12 12 0 0 0 0-24Z" fill-rule="evenodd"/>
  `),
  'weeping-willow': svgFill(`
    <path d="M128 24c-54 0-96 42-96 100 0 32 8 60 22 82h14c-12-22-18-48-18-76 0-36 18-66 44-78-14 26-22 60-22 98 0 20 4 40 10 56h14c-6-18-8-38-8-58 0-34 10-66 26-84v166h28V64c16 18 26 50 26 84 0 20-2 40-8 58h14c6-16 10-36 10-56 0-38-8-72-22-98 26 12 44 42 44 78 0 28-6 54-18 76h14c14-22 22-50 22-82 0-58-42-100-96-100Z"/>
  `),

  // ==================== LETTER STYLES (25 Editable Text-Icons) ====================
  'letter-double-ring': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <circle cx="128" cy="128" r="108" stroke="currentColor" stroke-width="6"/>
    <circle cx="128" cy="128" r="94" stroke="currentColor" stroke-width="2.5"/>
    <text x="128" y="136" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="112" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-crest-shield': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M128 22 214 54v66c0 54-36 94-86 114-50-20-86-60-86-114V54l86-32Z" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/>
    <path d="M128 38 198 64v56c0 44-28 76-70 94-42-18-70-50-70-94V64l70-26Z" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
    <text x="128" y="128" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="98" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-octagon-frame': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <polygon points="84,26 172,26 230,84 230,172 172,230 84,230 26,172 26,84" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <polygon points="90,40 166,40 216,90 216,166 166,216 90,216 40,166 40,90" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="108" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-diamond-frame': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <polygon points="128,18 238,128 128,238 18,128" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <polygon points="128,36 220,128 128,220 36,128" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="92" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-arch-window': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M44 226V108a84 84 0 0 1 168 0v118H44Z" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <path d="M58 212V108a70 70 0 0 1 140 0v104H58Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <text x="128" y="138" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="104" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-laurel-frame': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <path d="M104 222c-46-16-74-60-68-112 4-34 20-62 46-80a5 5 0 0 1 6 8c-20 16-36 40-40 70-4 46 18 84 58 100a5 5 0 0 1-2 14Zm48 0a5 5 0 0 1-2-14c40-16 62-54 58-100-4-30-20-54-40-70a5 5 0 0 1 6-8c26 18 42 46 46 80 6 52-22 96-68 112Z"/>
    <path d="M62 66c-16-6-22-20-12-30 12 4 22 16 12 30Zm-18 36c-16-2-26-14-18-26 12 2 24 12 18 26Zm-4 38c-16 2-26-10-20-24 12 0 24 10 20 24Zm12 38c-14 6-26-4-22-18 12-2 24 6 22 18Zm142-112c16-6 22-20 12-30-12 4-22 16-12 30Zm18 36c16-2 26-14 18-26-12 2-24 12-18 26Zm4 38c16 2 26-10 20-24-12 0-24 10-20 24Zm-12 38c14 6 26-4 22-18-12-2-24 6-22 18Z"/>
    <text x="128" y="132" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="104" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-square-brackets': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M78 36H38v184h40M178 36h40v184h-40" stroke="currentColor" stroke-width="8" stroke-linecap="square" stroke-linejoin="miter"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="116" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-serif-block': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <defs><mask id="lm-block-cut"><rect width="256" height="256" fill="white"/><text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="black" font-family="{{FONT_FAMILY}}" font-size="136" font-weight="700">{{LETTER}}</text></mask></defs>
    <rect x="24" y="24" width="208" height="208" rx="18" fill="currentColor" mask="url(#lm-block-cut)"/>
  </svg>`,

  'letter-pill-badge': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <rect x="22" y="56" width="212" height="144" rx="72" stroke="currentColor" stroke-width="7"/>
    <rect x="34" y="68" width="188" height="120" rx="60" stroke="currentColor" stroke-width="2"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="92" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-ribbon-banner': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <circle cx="128" cy="116" r="84" stroke="currentColor" stroke-width="6"/>
    <path d="M52 192h152l-14 24 14 18H52l14-18-14-24Z" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>
    <text x="128" y="122" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="100" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-vertical-rules': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <line x1="42" y1="36" x2="42" y2="220" stroke="currentColor" stroke-width="6"/>
    <line x1="56" y1="54" x2="56" y2="202" stroke="currentColor" stroke-width="2"/>
    <line x1="214" y1="36" x2="214" y2="220" stroke="currentColor" stroke-width="6"/>
    <line x1="200" y1="54" x2="200" y2="202" stroke="currentColor" stroke-width="2"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="118" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-split-frame': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M34 92V34h188v58M34 164v58h188v-58" stroke="currentColor" stroke-width="7" stroke-linecap="square"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="112" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-starburst-seal': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M128 18 148 42l32-8 6 32 32 10-12 30 22 24-22 24 12 30-32 10-6 32-32-8-20 24-20-24-32 8-6-32-32-10 12-30-22-24 22-24-12-30 32-10 6-32 32 8 20-24Z" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="96" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-hexagon-crest': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <polygon points="128,20 222,74 222,182 128,236 34,182 34,74" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <polygon points="128,36 208,82 208,174 128,220 48,174 48,82" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="106" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-corner-brackets': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M32 84V32h52M172 32h52v52M224 172v52h-52M84 224H32v-52" stroke="currentColor" stroke-width="8" stroke-linecap="square"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="118" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-stamped-seal': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <circle cx="128" cy="128" r="106" stroke="currentColor" stroke-width="7" stroke-dasharray="14 8"/>
    <circle cx="128" cy="128" r="88" stroke="currentColor" stroke-width="3"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="104" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-art-deco-gate': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M44 224V56h24V32h120v24h24v168H44Z" stroke="currentColor" stroke-width="6" stroke-linejoin="miter"/>
    <path d="M58 210V68h20V46h100v22h20v142H58Z" stroke="currentColor" stroke-width="2"/>
    <text x="128" y="136" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="106" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-oval-cameo': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <ellipse cx="128" cy="128" rx="86" ry="110" stroke="currentColor" stroke-width="6"/>
    <ellipse cx="128" cy="128" rx="72" ry="96" stroke="currentColor" stroke-width="2"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="108" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-double-square': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <rect x="28" y="28" width="200" height="200" stroke="currentColor" stroke-width="6"/>
    <rect x="44" y="44" width="168" height="168" stroke="currentColor" stroke-width="2.5"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="112" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-botanical-arch': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M48 214V112a80 80 0 0 1 160 0v102" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
    <line x1="36" y1="214" x2="220" y2="214" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
    <circle cx="128" cy="48" r="6" fill="currentColor"/>
    <text x="128" y="138" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="108" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-minimal-underline': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <line x1="48" y1="44" x2="208" y2="44" stroke="currentColor" stroke-width="3"/>
    <line x1="48" y1="212" x2="208" y2="212" stroke="currentColor" stroke-width="7"/>
    <text x="128" y="132" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="126" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-circle-cutout': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">
    <defs><mask id="lm-circle-cut"><rect width="256" height="256" fill="white"/><text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="black" font-family="{{FONT_FAMILY}}" font-size="132" font-weight="700">{{LETTER}}</text></mask></defs>
    <circle cx="128" cy="128" r="108" fill="currentColor" mask="url(#lm-circle-cut)"/>
  </svg>`,

  'letter-diamond-crest': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <rect x="52" y="52" width="152" height="152" stroke="currentColor" stroke-width="5"/>
    <rect x="52" y="52" width="152" height="152" transform="rotate(45 128 128)" stroke="currentColor" stroke-width="5"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="96" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-notched-ticket': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <path d="M56 32h144a24 24 0 0 0 24 24v144a24 24 0 0 0-24 24H56a24 24 0 0 0-24-24V56a24 24 0 0 0 24-24Z" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="112" font-weight="600">{{LETTER}}</text>
  </svg>`,

  'letter-minimal-dot-ring': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <circle cx="128" cy="128" r="106" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 15"/>
    <circle cx="128" cy="128" r="90" stroke="currentColor" stroke-width="2"/>
    <text x="128" y="134" text-anchor="middle" dominant-baseline="central" fill="currentColor" font-family="{{FONT_FAMILY}}" font-size="108" font-weight="600">{{LETTER}}</text>
  </svg>`,
};

export const EXPANSION_LOGO_MARKS = [
  // Animals (25)
  { id: 'lion', name: 'Lion', categoryId: 'animals', source: 'cc0-exp', tags: ['lion', 'king', 'mane', 'wildlife', 'crest', 'animal'] },
  { id: 'wolf', name: 'Wolf', categoryId: 'animals', source: 'cc0-exp', tags: ['wolf', 'pack', 'wild', 'forest', 'animal'] },
  { id: 'fox', name: 'Fox', categoryId: 'animals', source: 'cc0-exp', tags: ['fox', 'clever', 'woodland', 'craft', 'animal'] },
  { id: 'bear', name: 'Bear', categoryId: 'animals', source: 'cc0-exp', tags: ['bear', 'grizzly', 'mountain', 'outdoor', 'animal'] },
  { id: 'deer', name: 'Deer', categoryId: 'animals', source: 'cc0-exp', tags: ['deer', 'antler', 'forest', 'nature', 'animal'] },
  { id: 'stag', name: 'Stag', categoryId: 'animals', source: 'cc0-exp', tags: ['stag', 'buck', 'antlers', 'heritage', 'animal'] },
  { id: 'elephant', name: 'Elephant', categoryId: 'animals', source: 'cc0-exp', tags: ['elephant', 'wisdom', 'safari', 'strong', 'animal'] },
  { id: 'whale', name: 'Whale', categoryId: 'animals', source: 'cc0-exp', tags: ['whale', 'ocean', 'marine', 'coastal', 'animal'] },
  { id: 'dolphin', name: 'Dolphin', categoryId: 'animals', source: 'cc0-exp', tags: ['dolphin', 'sea', 'coastal', 'wave', 'animal'] },
  { id: 'horse', name: 'Horse', categoryId: 'animals', source: 'cc0-exp', tags: ['horse', 'equestrian', 'stallion', 'crest', 'animal'] },
  { id: 'cat', name: 'Cat', categoryId: 'animals', source: 'cc0-exp', tags: ['cat', 'feline', 'pet', 'cafe', 'animal'] },
  { id: 'dog', name: 'Dog', categoryId: 'animals', source: 'cc0-exp', tags: ['dog', 'hound', 'pet', 'grooming', 'animal'] },
  { id: 'rabbit', name: 'Rabbit', categoryId: 'animals', source: 'cc0-exp', tags: ['rabbit', 'hare', 'bunny', 'garden', 'animal'] },
  { id: 'frog', name: 'Frog', categoryId: 'animals', source: 'cc0-exp', tags: ['frog', 'pond', 'amphibian', 'nature', 'animal'] },
  { id: 'turtle', name: 'Turtle', categoryId: 'animals', source: 'cc0-exp', tags: ['turtle', 'tortoise', 'sea', 'eco', 'animal'] },
  { id: 'butterfly', name: 'Butterfly', categoryId: 'animals', source: 'cc0-exp', tags: ['butterfly', 'beauty', 'salon', 'botanical', 'animal'] },
  { id: 'bee', name: 'Honey Bee', categoryId: 'animals', source: 'cc0-exp', tags: ['bee', 'honey', 'organic', 'farm', 'animal'] },
  { id: 'fish', name: 'Fish', categoryId: 'animals', source: 'cc0-exp', tags: ['fish', 'seafood', 'marine', 'coastal', 'animal'] },
  { id: 'octopus', name: 'Octopus', categoryId: 'animals', source: 'cc0-exp', tags: ['octopus', 'kraken', 'ocean', 'studio', 'animal'] },
  { id: 'panda', name: 'Panda', categoryId: 'animals', source: 'cc0-exp', tags: ['panda', 'bamboo', 'cute', 'tea', 'animal'] },
  { id: 'tiger', name: 'Tiger', categoryId: 'animals', source: 'cc0-exp', tags: ['tiger', 'wild', 'bold', 'sport', 'animal'] },
  { id: 'koala', name: 'Koala', categoryId: 'animals', source: 'cc0-exp', tags: ['koala', 'eucalyptus', 'australia', 'cute', 'animal'] },
  { id: 'seahorse', name: 'Seahorse', categoryId: 'animals', source: 'cc0-exp', tags: ['seahorse', 'marine', 'coastal', 'spa', 'animal'] },
  { id: 'gecko', name: 'Gecko', categoryId: 'animals', source: 'cc0-exp', tags: ['gecko', 'lizard', 'tropical', 'desert', 'animal'] },
  { id: 'hedgehog', name: 'Hedgehog', categoryId: 'animals', source: 'cc0-exp', tags: ['hedgehog', 'woodland', 'cozy', 'garden', 'animal'] },

  // Birds (25)
  { id: 'eagle', name: 'Eagle', categoryId: 'birds', source: 'cc0-exp', tags: ['eagle', 'crest', 'wings', 'heritage', 'bird'] },
  { id: 'owl', name: 'Owl', categoryId: 'birds', source: 'cc0-exp', tags: ['owl', 'wisdom', 'book', 'night', 'bird'] },
  { id: 'swan', name: 'Swan', categoryId: 'birds', source: 'cc0-exp', tags: ['swan', 'grace', 'luxury', 'lake', 'bird'] },
  { id: 'heron', name: 'Heron', categoryId: 'birds', source: 'cc0-exp', tags: ['heron', 'marsh', 'editorial', 'coastal', 'bird'] },
  { id: 'hummingbird', name: 'Hummingbird', categoryId: 'birds', source: 'cc0-exp', tags: ['hummingbird', 'nectar', 'floral', 'light', 'bird'] },
  { id: 'dove', name: 'Dove', categoryId: 'birds', source: 'cc0-exp', tags: ['dove', 'peace', 'wedding', 'organic', 'bird'] },
  { id: 'raven', name: 'Raven', categoryId: 'birds', source: 'cc0-exp', tags: ['raven', 'gothic', 'mystic', 'studio', 'bird'] },
  { id: 'falcon', name: 'Falcon', categoryId: 'birds', source: 'cc0-exp', tags: ['falcon', 'speed', 'flight', 'sport', 'bird'] },
  { id: 'kingfisher', name: 'Kingfisher', categoryId: 'birds', source: 'cc0-exp', tags: ['kingfisher', 'river', 'nature', 'crest', 'bird'] },
  { id: 'peacock', name: 'Peacock', categoryId: 'birds', source: 'cc0-exp', tags: ['peacock', 'luxury', 'boutique', 'plume', 'bird'] },
  { id: 'robin', name: 'Robin', categoryId: 'birds', source: 'cc0-exp', tags: ['robin', 'songbird', 'garden', 'bakery', 'bird'] },
  { id: 'swallow', name: 'Swallow', categoryId: 'birds', source: 'cc0-exp', tags: ['swallow', 'flight', 'travel', 'vintage', 'bird'] },
  { id: 'flamingo', name: 'Flamingo', categoryId: 'birds', source: 'cc0-exp', tags: ['flamingo', 'tropical', 'resort', 'lounge', 'bird'] },
  { id: 'pelican', name: 'Pelican', categoryId: 'birds', source: 'cc0-exp', tags: ['pelican', 'harbor', 'coastal', 'seafood', 'bird'] },
  { id: 'toucan', name: 'Toucan', categoryId: 'birds', source: 'cc0-exp', tags: ['toucan', 'tropical', 'coffee', 'roaster', 'bird'] },
  { id: 'cardinal', name: 'Cardinal', categoryId: 'birds', source: 'cc0-exp', tags: ['cardinal', 'crest', 'winter', 'garden', 'bird'] },
  { id: 'crow', name: 'Crow', categoryId: 'birds', source: 'cc0-exp', tags: ['crow', 'craft', 'roaster', 'bold', 'bird'] },
  { id: 'wren', name: 'Wren', categoryId: 'birds', source: 'cc0-exp', tags: ['wren', 'botanical', 'atelier', 'songbird', 'bird'] },
  { id: 'sparrow', name: 'Sparrow', categoryId: 'birds', source: 'cc0-exp', tags: ['sparrow', 'minimal', 'studio', 'songbird', 'bird'] },
  { id: 'stork', name: 'Stork', categoryId: 'birds', source: 'cc0-exp', tags: ['stork', 'nursery', 'family', 'grace', 'bird'] },
  { id: 'crane', name: 'Crane', categoryId: 'birds', source: 'cc0-exp', tags: ['crane', 'zen', 'tea', 'editorial', 'bird'] },
  { id: 'hawk', name: 'Hawk', categoryId: 'birds', source: 'cc0-exp', tags: ['hawk', 'raptor', 'wings', 'outdoor', 'bird'] },
  { id: 'bluejay', name: 'Bluejay', categoryId: 'birds', source: 'cc0-exp', tags: ['bluejay', 'woodland', 'crest', 'nature', 'bird'] },
  { id: 'phoenix', name: 'Phoenix', categoryId: 'birds', source: 'cc0-exp', tags: ['phoenix', 'flame', 'rebirth', 'crest', 'bird'] },
  { id: 'duck', name: 'Duck', categoryId: 'birds', source: 'cc0-exp', tags: ['duck', 'lake', 'farm', 'outdoor', 'bird'] },

  // Trees (25)
  { id: 'oak', name: 'Oak Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['oak', 'heritage', 'roots', 'estate', 'tree'] },
  { id: 'pine', name: 'Pine Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['pine', 'evergreen', 'mountain', 'camp', 'tree'] },
  { id: 'willow', name: 'Willow Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['willow', 'botanical', 'wellness', 'spa', 'tree'] },
  { id: 'palm', name: 'Palm Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['palm', 'tropical', 'beach', 'resort', 'tree'] },
  { id: 'maple', name: 'Maple Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['maple', 'autumn', 'harvest', 'wood', 'tree'] },
  { id: 'cedar', name: 'Cedar Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['cedar', 'timber', 'craft', 'nordic', 'tree'] },
  { id: 'cypress', name: 'Cypress Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['cypress', 'tuscan', 'vineyard', 'villa', 'tree'] },
  { id: 'bonsai', name: 'Bonsai Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['bonsai', 'zen', 'tea', 'studio', 'tree'] },
  { id: 'olive-tree', name: 'Olive Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['olive', 'mediterranean', 'grove', 'oil', 'tree'] },
  { id: 'birch', name: 'Birch Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['birch', 'nordic', 'woodland', 'clean', 'tree'] },
  { id: 'redwood', name: 'Redwood', categoryId: 'trees', source: 'cc0-exp', tags: ['redwood', 'sequoia', 'forest', 'pacific', 'tree'] },
  { id: 'sakura', name: 'Sakura Blossom', categoryId: 'trees', source: 'cc0-exp', tags: ['sakura', 'cherry', 'blossom', 'spring', 'tree'] },
  { id: 'acacia', name: 'Acacia Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['acacia', 'savanna', 'safari', 'sun', 'tree'] },
  { id: 'fern-tree', name: 'Fern Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['fern', 'tropical', 'greenhouse', 'botanical', 'tree'] },
  { id: 'mangrove', name: 'Mangrove', categoryId: 'trees', source: 'cc0-exp', tags: ['mangrove', 'roots', 'coastal', 'eco', 'tree'] },
  { id: 'spruce', name: 'Spruce Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['spruce', 'alpine', 'cabin', 'winter', 'tree'] },
  { id: 'juniper', name: 'Juniper', categoryId: 'trees', source: 'cc0-exp', tags: ['juniper', 'gin', 'botanical', 'apothecary', 'tree'] },
  { id: 'aspen', name: 'Aspen Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['aspen', 'grove', 'mountain', 'autumn', 'tree'] },
  { id: 'chestnut', name: 'Chestnut Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['chestnut', 'orchard', 'farm', 'estate', 'tree'] },
  { id: 'ginkgo', name: 'Ginkgo Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['ginkgo', 'botanical', 'zen', 'heritage', 'tree'] },
  { id: 'cypress-cluster', name: 'Cypress Cluster', categoryId: 'trees', source: 'cc0-exp', tags: ['cypress', 'cluster', 'hills', 'estate', 'tree'] },
  { id: 'mountain-pine', name: 'Mountain Pine', categoryId: 'trees', source: 'cc0-exp', tags: ['mountain', 'pine', 'peak', 'outdoor', 'tree'] },
  { id: 'forest-trio', name: 'Forest Trio', categoryId: 'trees', source: 'cc0-exp', tags: ['forest', 'trio', 'woods', 'camp', 'tree'] },
  { id: 'apple-tree', name: 'Apple Tree', categoryId: 'trees', source: 'cc0-exp', tags: ['apple', 'orchard', 'cider', 'farm', 'tree'] },
  { id: 'weeping-willow', name: 'Weeping Willow', categoryId: 'trees', source: 'cc0-exp', tags: ['weeping', 'willow', 'lake', 'botanical', 'tree'] },

  // Letter Styles (25 editable text-icons)
  { id: 'letter-double-ring', name: 'Double Ring', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'ring', 'seal', 'letter', 'serif'] },
  { id: 'letter-crest-shield', name: 'Crest Shield', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'crest', 'shield', 'letter', 'heritage'] },
  { id: 'letter-octagon-frame', name: 'Octagon Frame', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'octagon', 'geometric', 'letter'] },
  { id: 'letter-diamond-frame', name: 'Diamond Frame', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cormorant Garamond", Georgia, serif', tags: ['monogram', 'diamond', 'luxury', 'letter'] },
  { id: 'letter-arch-window', name: 'Editorial Arch', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'arch', 'boutique', 'letter'] },
  { id: 'letter-laurel-frame', name: 'Laurel Frame', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cormorant Garamond", Georgia, serif', tags: ['monogram', 'laurel', 'wreath', 'letter'] },
  { id: 'letter-square-brackets', name: 'Square Brackets', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Bricolage Grotesque", sans-serif', tags: ['monogram', 'bracket', 'modern', 'letter'] },
  { id: 'letter-serif-block', name: 'Serif Block', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Abril Fatface", Georgia, serif', tags: ['monogram', 'block', 'bold', 'letter'] },
  { id: 'letter-pill-badge', name: 'Pill Badge', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Fraunces", Georgia, serif', tags: ['monogram', 'pill', 'badge', 'letter'] },
  { id: 'letter-ribbon-banner', name: 'Ribbon Crest', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'ribbon', 'banner', 'letter'] },
  { id: 'letter-vertical-rules', name: 'Vertical Rules', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cormorant Garamond", Georgia, serif', tags: ['monogram', 'rules', 'editorial', 'letter'] },
  { id: 'letter-split-frame', name: 'Split Frame', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Space Grotesk", sans-serif', tags: ['monogram', 'split', 'modern', 'letter'] },
  { id: 'letter-starburst-seal', name: 'Starburst Seal', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Fraunces", Georgia, serif', tags: ['monogram', 'starburst', 'seal', 'letter'] },
  { id: 'letter-hexagon-crest', name: 'Hexagon Crest', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'hexagon', 'geometric', 'letter'] },
  { id: 'letter-corner-brackets', name: 'Corner Brackets', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'corners', 'studio', 'letter'] },
  { id: 'letter-stamped-seal', name: 'Stamped Seal', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Fraunces", Georgia, serif', tags: ['monogram', 'stamp', 'craft', 'letter'] },
  { id: 'letter-art-deco-gate', name: 'Art Deco Gate', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'deco', 'luxury', 'letter'] },
  { id: 'letter-oval-cameo', name: 'Oval Cameo', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cormorant Garamond", Georgia, serif', tags: ['monogram', 'oval', 'cameo', 'letter'] },
  { id: 'letter-double-square', name: 'Double Square', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'square', 'classic', 'letter'] },
  { id: 'letter-botanical-arch', name: 'Botanical Arch', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cormorant Garamond", Georgia, serif', tags: ['monogram', 'arch', 'botanical', 'letter'] },
  { id: 'letter-minimal-underline', name: 'Editorial Rule', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'minimal', 'rule', 'letter'] },
  { id: 'letter-circle-cutout', name: 'Circle Cutout', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Abril Fatface", Georgia, serif', tags: ['monogram', 'circle', 'bold', 'letter'] },
  { id: 'letter-diamond-crest', name: 'Double Diamond', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Cinzel", Georgia, serif', tags: ['monogram', 'diamond', 'crest', 'letter'] },
  { id: 'letter-notched-ticket', name: 'Notched Stamp', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Fraunces", Georgia, serif', tags: ['monogram', 'ticket', 'stamp', 'letter'] },
  { id: 'letter-minimal-dot-ring', name: 'Dotted Halo', categoryId: 'letter-styles', source: 'cc0-exp', kind: 'editable-letter-mark', defaultLetter: 'A', defaultFontFamily: '"Playfair Display", Georgia, serif', tags: ['monogram', 'dotted', 'halo', 'letter'] },
];
