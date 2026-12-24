import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const COOP_COEP_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/**
 * Self-hosts @excalidraw/excalidraw font assets under /excalidraw-assets/fonts
 * so Excalidraw never fetches third-party CDN assets blocked by COEP require-corp.
 */
function excalidrawSelfHostedAssets(): Plugin {
  const fontsSourceDir = path.resolve(
    import.meta.dirname,
    'node_modules/@excalidraw/excalidraw/dist/prod/fonts',
  );
  const urlPrefix = '/excalidraw-assets/fonts/';

  return {
    name: 'excalidraw-self-hosted-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = req.url?.split('?')[0];
        if (!reqPath || !reqPath.startsWith(urlPrefix)) {
          next();
          return;
        }
        const relPath = decodeURIComponent(reqPath.slice(urlPrefix.length));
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
      });
    },
    closeBundle() {
      const outDir = path.resolve(
        import.meta.dirname,
        'dist/excalidraw-assets/fonts',
      );
      if (fs.existsSync(fontsSourceDir)) {
        fs.mkdirSync(outDir, { recursive: true });
        fs.cpSync(fontsSourceDir, outDir, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), excalidrawSelfHostedAssets()],
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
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
