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

## WASM Engine & Codec Components (MIT OR Apache-2.0, hosted on R2 — not bundled in `dist/`)

Gleedwave Studio integrates WebAssembly engines and crates derived from the following open-source projects by the ArtCraft team and contributors. Full upstream license texts (`LICENSE-APACHE`, `LICENSE-MIT`), `NOTICE`, and `ATTRIBUTION.md` files are preserved verbatim in [`THIRD_PARTY_LICENSES/artcraft-upstream/`](./THIRD_PARTY_LICENSES/artcraft-upstream/) and shipped alongside each R2-hosted WASM bundle (`https://templates.gleedwave.ai/wasm/<engine>/NOTICE.txt`).

> **Trademark Notice:** Gleedwave Studio is an independent product by Gleedwave and is not affiliated with, endorsed by, or sponsored by the ArtCraft Team. All ArtCraft names, wordmarks, and proprietary brand marks (`docs/brand/`, raven icon) have been removed and replaced with Gleedwave Studio branding in compliance with upstream `docs/brand/LICENSE-brand.txt`.

### SoundCraft (Audio DSP & Mixing — `/audio`)
- **Upstream Repository:** https://github.com/storytold/soundcraft
- **Copyright:** Copyright (c) 2026 ArtCraft Team and the SoundCraft contributors
- **License:** MIT OR Apache-2.0
- **Preserved Notices:** [`THIRD_PARTY_LICENSES/artcraft-upstream/soundcraft/`](./THIRD_PARTY_LICENSES/artcraft-upstream/soundcraft/)

### TextureCraft (3D PBR Texture Painting & Baking — `/stage`)
- **Upstream Repository:** https://github.com/storytold/texturecraft
- **Copyright:** Copyright (c) 2026 ArtCraft Team and the TextureCraft contributors
- **License:** MIT OR Apache-2.0 (includes Phosphor Icons under MIT, Poly Haven `studio_small_09_512.hdr` under CC0-1.0, and ICU4X Unicode data under Unicode-3.0)
- **Preserved Notices:** [`THIRD_PARTY_LICENSES/artcraft-upstream/texturecraft/`](./THIRD_PARTY_LICENSES/artcraft-upstream/texturecraft/)

### Craft Anything (Binary, Archive, WASM & JS AST Inspection — `/code`)
- **Upstream Repository:** https://github.com/storytold/craft-anything
- **Copyright:** Copyright (c) 2026 ArtCraft Team and the Craft Anything contributors
- **License:** MIT OR Apache-2.0 (includes Lucide icons under ISC, `jpeg-encoder` under `(MIT OR Apache-2.0) AND IJG`, and ICU4X under Unicode-3.0; proprietary raven icon removed)
- **Preserved Notices:** [`THIRD_PARTY_LICENSES/artcraft-upstream/craft-anything/`](./THIRD_PARTY_LICENSES/artcraft-upstream/craft-anything/)

### FilmCraft (Media Container Demuxers, Codecs & Color Science — `/cut`)
- **Upstream Repository:** https://github.com/storytold/filmcraft
- **Copyright:** Copyright (c) 2026 ArtCraft Team and the FilmCraft contributors
- **License:** MIT OR Apache-2.0 (note: `filmcraft-codecs` depends on unmodified `symphonia` 0.5.5 under **MPL-2.0**)
- **Preserved Notices:** [`THIRD_PARTY_LICENSES/artcraft-upstream/filmcraft/`](./THIRD_PARTY_LICENSES/artcraft-upstream/filmcraft/)

Rebuild / stage R2 WASM bundles with `npm run wasm:r2 -- --dry-run`; see `scripts/upload-wasm-r2.mjs --help`.

