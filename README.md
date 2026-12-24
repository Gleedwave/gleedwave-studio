# Gleedwave Studio (`studio.gleedwave.ai`)

Lightweight, static-first React + Vite creative suite built for **Cloudflare Pages** with zero server/GPU compute and full Cross-Origin Isolation (`COOP` + `COEP`).

## Routes

| Route | App | Description |
| --- | --- | --- |
| `/` | **Studio Home** | Overview dashboard with workspace cards, `window.crossOriginIsolated` status, and Export to Drive action |
| `/cut` | **Gleedwave Cut** | Video timeline editor shell structured for OpenCut & `ffmpeg.wasm` |
| `/stage` | **Gleedwave Stage** | Interactive Three.js WebGL viewport with camera presets, lighting rig, and material controls |
| `/canvas` | **Gleedwave Canvas** | Layout/poster artboard editor prepared for OpenDesign integration (SVG & JSON export) |
| `/board` | **Gleedwave Board** | Self-hosted infinite whiteboard powered by `@excalidraw/excalidraw` |
| `/photo` | **Gleedwave Photo** | COEP-safe local Canvas 2D crop, transform & filter editor |
| `/audio` | **Gleedwave Audio** | Interactive waveform player & trimmer powered by `wavesurfer.js` + Web Audio API WAV export |
| `/code` | **Gleedwave Code** | Split-screen HTML/CSS/JS sandboxed iframe preview (structured for Pyodide/Python) |

## Cloudflare Pages Configuration

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Cross-Origin Isolation:** `public/_headers` is copied verbatim to `dist/_headers`:
  ```text
  /*
    Cross-Origin-Opener-Policy: same-origin
    Cross-Origin-Embedder-Policy: require-corp
  ```
- **SPA Routing:** Do not use a `/* /index.html 200` rule in `_redirects` (Cloudflare Workers Static Assets flags it as an infinite loop, code `100324`). Configure `"not_found_handling": "single-page-application"` in your Workers Static Assets / `wrangler.jsonc` settings (Cloudflare Pages also falls back to `index.html` automatically when no `404.html` is present).
- **COEP Asset Safety:** Fonts/icons use system typography + bundled `lucide-react`, and Excalidraw font assets are copied locally to `dist/excalidraw-assets/fonts` during the build so zero third-party CDN assets are requested.

## Local Development

```bash
npm install
npm run dev
npm run build
npm run preview
```
