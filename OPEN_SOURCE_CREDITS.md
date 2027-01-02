# Open Source Credits & Third-Party Template Licenses

Gleedwave Studio (`studio.gleedwave.ai/canvas`) incorporates design templates converted from the following open-source MIT-licensed repositories via `scripts/convert-templates.mjs`.

---

## Canvix

- **Repository:** https://github.com/mir-ashiq/canvix
- **License:** MIT License

```text
MIT License

Copyright (c) 2026 Ashiq Hussain Mir

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## OpenTempl

- **Repository:** https://github.com/noah-thing/opentempl
- **License:** MIT License

```text
MIT License

Copyright (c) 2026 Noah

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## Stage 3D Library assets (CC0, hosted on R2 — not bundled in `dist/`)

- **Kenney** 3D asset kits — CC0 1.0 (https://kenney.nl/assets), via the `shorepine/kenney` mirror.
- **Quaternius** CC0 packs — CC0 1.0 (https://quaternius.com), via the `trebeljahr/quaternius-showcase` mirror; only packs documented as CC0-1.0 are included.
- **Poly Haven** 1K HDRIs — CC0 1.0 (https://polyhaven.com/hdris).

Rebuild / refresh with `npm run stage:r2 -- --dry-run`; see `scripts/upload-stage-models-r2.mjs --help`.

---

## Gleedwave Parametric Originals

- **Generator:** `scripts/build-1000-templates.mjs` (`scripts/lib/templates/*`)
- **License:** CC0 / Original (Gleedwave Studio)
- **Typography:** References open-source fonts from the Google Fonts catalog (`public/google-fonts-catalog.json`, SIL Open Font License / Apache 2.0 / Ubuntu Font License per upstream font).

---

## Marketifyall (Preserved R2 Batch)

- **Notes:** 13 legacy templates preserved from prior R2 batches in `templates-index.json`; upstream license should be verified separately before redistribution outside Gleedwave Studio.

---

## OpenReel Video

- **Repository:** https://github.com/Augani/openreel-video
- **License:** MIT License
- **Usage:** Gleedwave Cut (`src/cut/openReelEngines.ts`, `src/cut/webCodecsPipeline.ts`, `src/cut/mediaBunnyExport.ts`) selectively adapts MIT-licensed patterns from OpenReel Video for sync-lock ripple deletion, Web Audio RMS/transient beat detection, live dialogue-aware audio ducking, byte-budget LRU frame caching, and WebCodecs + MediaBunny export architecture.

---

## Design Icon Library (MIT, hosted on R2 — not bundled in `src/` or `dist/`)

- **Phosphor Icons** (`@phosphor-icons/core`, `fill` and `duotone` weights) — MIT License (https://github.com/phosphor-icons/core).
- **Tabler Icons** (`@tabler/icons`, `filled` and `outline` weights) — MIT License (https://github.com/tabler/tabler-icons).
- **Builder:** `npm run icons:r2 -- --dry-run` / `node scripts/build-design-icons.mjs --upload` (hosted at `https://templates.gleedwave.ai/design-assets/icons/`).

---

## Design Logo Marks Library (CC0-1.0 / MIT, hosted on R2 — not bundled in `src/` or `dist/`)

- **Gleedwave Studio Original Logo Marks** (13 bespoke emblems + 4 upgraded organic hand-illustrated v2 hero marks traced via `potrace` & `svgo`: `laurel-wreath-v2`, `minimal-rose-v2`, `croissant-v2`, `surfboard-v2` + 100 expansion marks in `scripts/logo-marks-expansion.mjs`: 25 Animals, 25 Birds, 25 Trees, and 25 editable Letter Styles monogram frames) — **CC0 1.0 Universal** (Public Domain).
- **Phosphor Icons** (`@phosphor-icons/core`, 31 curated `fill` emblems) — **MIT License** (https://github.com/phosphor-icons/core).
- **Builders:** `npm run logo-marks:r2 -- --dry-run` (`scripts/build-logo-marks.mjs` + `scripts/logo-marks-expansion.mjs`) and `npm run logo-marks:vectorize -- --input <file> --slug <slug> --category <category> [--upload]` (`scripts/vectorize-logo-mark.mjs`), hosted at `https://templates.gleedwave.ai/design-assets/logo-marks/`.

---

## Design Vector Booleans, Font Outlining & SVG Rasterizer (Lazy-Loaded Client-Side)

- **`@resvg/resvg-wasm`** — MPL-2.0 License (https://github.com/yisibl/resvg-js). Used lazily in `src/design/exportResvg.ts` for pixel-accurate 1×/2×/3× SVG-to-PNG rasterization.
- **`paper`** (`paper-core`) — MIT License (https://github.com/paperjs/paper.js). Used lazily in headless `PaperScope` mode inside `src/design/vectorBooleans.ts` for Unite, Subtract, Intersect, Exclude, and Simplify operations.
- **`opentype.js`** — MIT License (https://github.com/opentypejs/opentype.js). Used lazily in `src/design/textToPath.ts` for converting text and circular `<textPath>` seals into raw SVG Bézier `<path>` outlines.
- **`woff2-encoder`** (`woff2-encoder/decompress`) — MIT License (https://github.com/itskyedo/woff2-encoder). Used lazily in `src/design/fontBufferLoader.ts` to decompress bundled `.woff2` fonts for `opentype.js` in the browser.



