import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const COOP_COEP_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

// Keep every emitted file comfortably under Cloudflare's 25 MiB per-asset limit.
const FFMPEG_WASM_CHUNK_BYTES = 18 * 1024 * 1024;

/**
 * Self-hosts @excalidraw/excalidraw font assets under /excalidraw-assets/fonts
 * and @ffmpeg/core ESM assets under /ffmpeg-core/ (splitting ffmpeg-core.wasm
 * into <25 MiB chunks for Cloudflare Workers Static Assets) so zero third-party
 * CDN assets are needed under COEP: require-corp.
 */
function studioSelfHostedAssets(): Plugin {
  const fontsSourceDir = path.resolve(
    import.meta.dirname,
    'node_modules/@excalidraw/excalidraw/dist/prod/fonts',
  );
  const ffmpegCoreDir = path.resolve(
    import.meta.dirname,
    'node_modules/@ffmpeg/core/dist/esm',
  );
  const ortDistDir = path.resolve(
    import.meta.dirname,
    'node_modules/onnxruntime-web/dist',
  );
  const ORT_MJS_FILES = new Set([
    'ort.webgpu.min.mjs',
    'ort-wasm-simd-threaded.asyncify.mjs',
    'ort-wasm-simd-threaded.jsep.mjs',
    'ort-wasm-simd-threaded.mjs',
  ]);
  const fontsUrlPrefix = '/excalidraw-assets/fonts/';
  const ffmpegUrlPrefix = '/ffmpeg-core/';
  const ortUrlPrefix = '/ort/';

  return {
    name: 'studio-self-hosted-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = req.url?.split('?')[0];
        if (!reqPath) {
          next();
          return;
        }

        // 0a. SoundCraft WASM assets under /wasm/soundcraft/ (COEP-safe MIME & CORP headers)
        if (reqPath.startsWith('/wasm/soundcraft/')) {
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          if (reqPath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (reqPath.endsWith('manifest.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=300');
          } else if (reqPath.endsWith('.js')) {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        }

        // 0. ONNX Runtime Web small same-origin .mjs pthread loaders (~72 KB total; large .wasm stays on R2)
        if (reqPath.startsWith(ortUrlPrefix)) {
          const rel = decodeURIComponent(reqPath.slice(ortUrlPrefix.length));
          if (ORT_MJS_FILES.has(rel)) {
            const target = path.join(ortDistDir, rel);
            if (fs.existsSync(target)) {
              res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
              res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
              fs.createReadStream(target).pipe(res);
              return;
            }
          }
        }

        // 1. Excalidraw self-hosted fonts
        if (reqPath.startsWith(fontsUrlPrefix)) {
          const relPath = decodeURIComponent(reqPath.slice(fontsUrlPrefix.length));
          const target = path.resolve(fontsSourceDir, relPath);
          if (
            !target.startsWith(fontsSourceDir) ||
            !fs.existsSync(target) ||
            fs.statSync(target).isDirectory()
          ) {
            next();
            return;
          }
          if (target.endsWith('.woff2')) {
            res.setHeader('Content-Type', 'font/woff2');
          } else if (target.endsWith('.woff')) {
            res.setHeader('Content-Type', 'font/woff');
          } else if (target.endsWith('.ttf')) {
            res.setHeader('Content-Type', 'font/ttf');
          }
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          fs.createReadStream(target).pipe(res);
          return;
        }

        // 2. FFmpeg.wasm self-hosted ESM core & chunked WASM
        if (reqPath.startsWith(ffmpegUrlPrefix)) {
          const rel = reqPath.slice(ffmpegUrlPrefix.length);
          const wasmPath = path.join(ffmpegCoreDir, 'ffmpeg-core.wasm');
          const jsPath = path.join(ffmpegCoreDir, 'ffmpeg-core.js');

          if (rel === 'ffmpeg-core.js' && fs.existsSync(jsPath)) {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
            fs.createReadStream(jsPath).pipe(res);
            return;
          }

          if (rel === 'manifest.json' && fs.existsSync(wasmPath)) {
            const totalBytes = fs.statSync(wasmPath).size;
            const partCount = Math.ceil(totalBytes / FFMPEG_WASM_CHUNK_BYTES);
            const parts = Array.from(
              { length: partCount },
              (_, idx) => `/ffmpeg-core/ffmpeg-core.wasm.part${idx}`,
            );
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
            res.end(
              JSON.stringify({
                coreUrl: '/ffmpeg-core/ffmpeg-core.js',
                wasmParts: parts,
                totalBytes,
              }),
            );
            return;
          }

          const partMatch = /^ffmpeg-core\.wasm\.part(\d+)$/.exec(rel);
          if (partMatch && fs.existsSync(wasmPath)) {
            const idx = Number(partMatch[1]);
            const totalBytes = fs.statSync(wasmPath).size;
            const start = idx * FFMPEG_WASM_CHUNK_BYTES;
            if (start >= totalBytes) {
              res.statusCode = 404;
              res.end('Not found');
              return;
            }
            const end = Math.min(totalBytes - 1, start + FFMPEG_WASM_CHUNK_BYTES - 1);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Length', String(end - start + 1));
            res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
            fs.createReadStream(wasmPath, { start, end }).pipe(res);
            return;
          }
        }

        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = req.url?.split('?')[0];
        if (reqPath && reqPath.startsWith('/wasm/soundcraft/')) {
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          if (reqPath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (reqPath.endsWith('manifest.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=300');
          } else if (reqPath.endsWith('.js')) {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        }
        next();
      });
    },
    closeBundle() {
      // Copy tiny ONNX Runtime Web .mjs pthread loaders into dist/ort/ (~72 KB total)
      const ortOutDir = path.resolve(import.meta.dirname, 'dist/ort');
      if (fs.existsSync(ortDistDir)) {
        fs.mkdirSync(ortOutDir, { recursive: true });
        for (const fname of ORT_MJS_FILES) {
          const src = path.join(ortDistDir, fname);
          if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(ortOutDir, fname));
          }
        }
      }

      // Strip any large ort-wasm-*.wasm emitted by bundler into dist/assets/
      // (worker fetches ort-wasm-simd-threaded.jsep.wasm lazily from R2 so dist/ stays <25 MiB)
      const assetsOutDir = path.resolve(import.meta.dirname, 'dist/assets');
      if (fs.existsSync(assetsOutDir)) {
        for (const entry of fs.readdirSync(assetsOutDir)) {
          if (entry.startsWith('ort-wasm-') && entry.endsWith('.wasm')) {
            fs.rmSync(path.join(assetsOutDir, entry), { force: true });
          }
        }
      }

      // Copy Excalidraw fonts into dist/excalidraw-assets/fonts
      const fontsOutDir = path.resolve(
        import.meta.dirname,
        'dist/excalidraw-assets/fonts',
      );
      if (fs.existsSync(fontsSourceDir)) {
        fs.mkdirSync(fontsOutDir, { recursive: true });
        fs.cpSync(fontsSourceDir, fontsOutDir, { recursive: true });
      }

      // Copy FFmpeg core JS + split ffmpeg-core.wasm into <25 MiB chunks in dist/ffmpeg-core
      const ffmpegOutDir = path.resolve(import.meta.dirname, 'dist/ffmpeg-core');
      const jsPath = path.join(ffmpegCoreDir, 'ffmpeg-core.js');
      const wasmPath = path.join(ffmpegCoreDir, 'ffmpeg-core.wasm');

      if (fs.existsSync(jsPath) && fs.existsSync(wasmPath)) {
        fs.mkdirSync(ffmpegOutDir, { recursive: true });
        fs.copyFileSync(jsPath, path.join(ffmpegOutDir, 'ffmpeg-core.js'));

        const wasmBuf = fs.readFileSync(wasmPath);
        const totalBytes = wasmBuf.byteLength;
        const partCount = Math.ceil(totalBytes / FFMPEG_WASM_CHUNK_BYTES);
        const wasmParts: string[] = [];

        for (let i = 0; i < partCount; i += 1) {
          const start = i * FFMPEG_WASM_CHUNK_BYTES;
          const end = Math.min(totalBytes, start + FFMPEG_WASM_CHUNK_BYTES);
          const partName = `ffmpeg-core.wasm.part${i}`;
          fs.writeFileSync(
            path.join(ffmpegOutDir, partName),
            wasmBuf.subarray(start, end),
          );
          wasmParts.push(`/ffmpeg-core/${partName}`);
        }

        fs.writeFileSync(
          path.join(ffmpegOutDir, 'manifest.json'),
          JSON.stringify(
            {
              coreUrl: '/ffmpeg-core/ffmpeg-core.js',
              wasmParts,
              totalBytes,
            },
            null,
            2,
          ),
        );
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), studioSelfHostedAssets()],
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
  },
  resolve: {
    dedupe: ['@huggingface/transformers'],
    alias: {
      '@huggingface/transformers': path.resolve(
        import.meta.dirname,
        'node_modules/@huggingface/transformers/dist/transformers.web.js',
      ),
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', 'onnxruntime-web', '@resvg/resvg-wasm'],
  },
  worker: {
    format: 'es',
  },
  server: {
    headers: COOP_COEP_HEADERS,
  },
  preview: {
    headers: COOP_COEP_HEADERS,
  },
  build: {
    outDir: 'dist',
  },
});
