/**
 * Gleedwave Studio R2 + D1 Companion Worker API (optional deployment alongside
 * `gleedwave-studio-app` static assets).
 *
 * Routes:
 *   GET  /api/r2/*                                 -> Public R2 catalog (templates, thumbs, fonts, video loops, showcase media, WASM engines)
 *   GET  /wasm-embed/*                             -> COEP/COOP-isolated R2 read-through for iframe-embedded WASM canvases (e.g. /stage Texture Paint)
 *   GET  /api/brands/:userId/:brandId/kit.json     -> Read Shared Brand Kit from R2 `/brands/{user_id}/{brand_id}/kit.json`
 *   PUT  /api/brands/:userId/:brandId/kit.json     -> Write Shared Brand Kit to R2
 *   POST /api/brands/:userId/:brandId/assets       -> Upload logoLight / logoDark / watermark to R2
 *   GET  /api/showcase                             -> List finished video Showcase posts from D1
 *   POST /api/showcase                             -> Upload MP4 (<=50MB, <=60s), WebP thumb, optional project.json + enforce daily rate limit
 *   POST /api/showcase/:postId/like                -> Increment post like counter in D1
 *   POST /api/showcase/:postId/report              -> Flag a post as reported in D1
 */

interface R2ObjectBodyLike {
  body: ReadableStream | null;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  json<T = unknown>(): Promise<T>;
}

interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    opts?: { httpMetadata?: { contentType?: string; cacheControl?: string } },
  ): Promise<unknown>;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export interface StudioApiEnv {
  STUDIO_R2: R2BucketLike;
  STUDIO_DB: D1DatabaseLike;
  PUBLIC_ASSET_ORIGIN?: string;
}

const MAX_SHOWCASE_BYTES = 50 * 1024 * 1024;
const MAX_SHOWCASE_DURATION_SEC = 60;
const DAILY_POST_LIMIT = 5;

function corsHeaders(extra: Record<string, string> = {}): Headers {
  const h = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
  return h;
}

function inferR2ContentType(key: string, stored?: string): string {
  if (stored && stored !== 'application/octet-stream') return stored;
  const lower = key.toLowerCase();
  if (lower.endsWith('.wasm')) return 'application/wasm';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'text/javascript; charset=utf-8';
  if (lower.endsWith('.html')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.otf')) return 'font/otf';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.hdr')) return 'image/vnd.radiance';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'text/plain; charset=utf-8';
  return stored || 'application/octet-stream';
}

function inferR2CacheControl(key: string, stored?: string): string {
  if (stored) return stored;
  const lower = key.toLowerCase();
  if (lower.endsWith('.html')) return 'no-cache';
  if (
    lower.endsWith('index.json') ||
    lower.endsWith('manifest.json') ||
    lower.endsWith('kit.json')
  ) {
    return 'public, max-age=60';
  }
  return 'public, max-age=31536000, immutable';
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
  });
}

function sanitizeSeg(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
}

export default {
  async fetch(request: Request, env: StudioApiEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const assetOrigin = (env.PUBLIC_ASSET_ORIGIN || url.origin).replace(/\/+$/, '');

    // 1. Public R2 read-through (COEP-safe CORP: cross-origin + strict WASM MIME)
    if (request.method === 'GET' && pathname.startsWith('/api/r2/')) {
      const key = decodeURIComponent(pathname.slice('/api/r2/'.length)).replace(/^\/+/, '');
      if (!key || key.includes('..')) {
        return jsonResponse({ error: 'Invalid asset path' }, 400);
      }
      const obj = await env.STUDIO_R2.get(key);
      if (!obj || !obj.body) return jsonResponse({ error: 'Not found' }, 404);
      return new Response(obj.body, {
        status: 200,
        headers: corsHeaders({
          'Content-Type': inferR2ContentType(key, obj.httpMetadata?.contentType),
          'Cache-Control': inferR2CacheControl(key, obj.httpMetadata?.cacheControl),
        }),
      });
    }

    // 1a. COEP/COOP-isolated same-origin WASM embed route (/wasm-embed/<engine>/<ver>/...)
    if (request.method === 'GET' && pathname.startsWith('/wasm-embed/')) {
      let rel = decodeURIComponent(pathname.slice('/wasm-embed/'.length)).replace(/^\/+/, '');
      if (!rel || rel.includes('..')) {
        return jsonResponse({ error: 'Invalid embed path' }, 400);
      }
      if (rel.endsWith('/')) {
        rel = `${rel}index.html`;
      } else if (!rel.split('/').pop()?.includes('.')) {
        rel = `${rel}/index.html`;
      }
      const key = `wasm/${rel}`;
      const obj = await env.STUDIO_R2.get(key);
      if (!obj || !obj.body) return jsonResponse({ error: 'Not found' }, 404);
      const headers = new Headers({
        'Content-Type': inferR2ContentType(key, obj.httpMetadata?.contentType),
        'Cache-Control': inferR2CacheControl(key, obj.httpMetadata?.cacheControl),
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
      });
      return new Response(obj.body, { status: 200, headers });
    }

    // 1b. COEP-safe Google Fonts CSS2 & WOFF2 Proxy (/api/fonts/css2 & /api/fonts/file)
    if (request.method === 'GET' && pathname === '/api/fonts/css2') {
      const upstream = new URL('https://fonts.googleapis.com/css2');
      url.searchParams.forEach((value, key) => {
        if (key === 'family' || key === 'display' || key === 'text') {
          upstream.searchParams.append(key, value);
        }
      });
      if (!upstream.searchParams.has('family')) {
        return jsonResponse({ error: 'Missing family query parameter' }, 400);
      }
      const res = await fetch(upstream.toString(), {
        headers: {
          'User-Agent':
            request.headers.get('User-Agent') ||
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
        },
      });
      if (!res.ok) {
        return jsonResponse({ error: `Font upstream HTTP ${res.status}` }, res.status);
      }
      let css = await res.text();
      css = css.replace(
        /https:\/\/fonts\.gstatic\.com\/([^)\s'"]+)/g,
        (_m, relPath: string) => `${assetOrigin}/api/fonts/file/${relPath}`,
      );
      return new Response(css, {
        status: 200,
        headers: corsHeaders({
          'Content-Type': 'text/css; charset=utf-8',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800',
        }),
      });
    }

    if (request.method === 'GET' && pathname.startsWith('/api/fonts/file/')) {
      const rel = pathname.slice('/api/fonts/file/'.length).replace(/^\/+/, '');
      if (!rel || rel.includes('..')) {
        return jsonResponse({ error: 'Invalid font path' }, 400);
      }
      const upstream = `https://fonts.gstatic.com/${rel}`;
      const res = await fetch(upstream);
      if (!res.ok || !res.body) {
        return jsonResponse({ error: 'Font binary not found' }, 404);
      }
      return new Response(res.body, {
        status: 200,
        headers: corsHeaders({
          'Content-Type': res.headers.get('Content-Type') || 'font/woff2',
          'Cache-Control': 'public, max-age=31536000, immutable',
        }),
      });
    }

    // 2. Shared Brand Kit JSON read/write: /api/brands/:userId/:brandId/kit.json
    const kitMatch = /^\/api\/brands\/([^/]+)\/([^/]+)\/kit\.json$/.exec(pathname);
    if (kitMatch) {
      const userId = sanitizeSeg(kitMatch[1]);
      const brandId = sanitizeSeg(kitMatch[2]);
      const key = `brands/${userId}/${brandId}/kit.json`;

      if (request.method === 'GET') {
        const obj = await env.STUDIO_R2.get(key);
        if (!obj) return jsonResponse({ error: 'Brand kit not found' }, 404);
        return jsonResponse(await obj.json());
      }

      if (request.method === 'PUT') {
        const body = await request.text();
        await env.STUDIO_R2.put(key, body, {
          httpMetadata: {
            contentType: 'application/json; charset=utf-8',
            cacheControl: 'no-cache',
          },
        });
        return jsonResponse({ ok: true, key: `/${key}` });
      }
    }

    // 3. Brand Kit Asset Upload: /api/brands/:userId/:brandId/assets
    const assetMatch = /^\/api\/brands\/([^/]+)\/([^/]+)\/assets$/.exec(pathname);
    if (assetMatch && request.method === 'POST') {
      const userId = sanitizeSeg(assetMatch[1]);
      const brandId = sanitizeSeg(assetMatch[2]);
      const form = await request.formData();
      const file = form.get('file');
      const slot = sanitizeSeg(String(form.get('slot') || 'logo'));
      if (!(file instanceof File)) {
        return jsonResponse({ error: 'Missing asset file' }, 400);
      }
      if (file.size > 10 * 1024 * 1024) {
        return jsonResponse({ error: 'Brand asset exceeds 10 MB limit' }, 413);
      }
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const key = `brands/${userId}/${brandId}/${slot}.${ext}`;
      await env.STUDIO_R2.put(key, await file.arrayBuffer(), {
        httpMetadata: {
          contentType: file.type || 'image/png',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
      return jsonResponse({
        ok: true,
        key: `/${key}`,
        url: `${assetOrigin}/api/r2/${key}`,
      });
    }

    // 4. Showcase Feed List: GET /api/showcase
    if (request.method === 'GET' && pathname === '/api/showcase') {
      const tag = url.searchParams.get('tag')?.trim().toLowerCase() || '';
      const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit')) || 24));
      const { results } = await env.STUDIO_DB.prepare(
        `SELECT id, user_id, title, tags, aspect_ratio, creator, created_at, likes, reported,
                video_url, thumb_url, project_url, duration_sec, size_bytes
         FROM showcase_posts
         WHERE reported = 0
         ORDER BY created_at DESC
         LIMIT ?`,
      )
        .bind(limit)
        .all();

      const filtered = tag
        ? results.filter((row) =>
            String(row.tags || '')
              .toLowerCase()
              .includes(tag),
          )
        : results;
      return jsonResponse({ posts: filtered });
    }

    // 5. Showcase Publish: POST /api/showcase
    if (request.method === 'POST' && pathname === '/api/showcase') {
      const form = await request.formData();
      const userId = sanitizeSeg(String(form.get('userId') || 'guest'));
      const creator = String(form.get('creator') || 'Studio Creator').slice(0, 64);
      const title = String(form.get('title') || 'Untitled Video').slice(0, 120);
      const tags = String(form.get('tags') || 'studio,video').slice(0, 240);
      const aspectRatio = String(form.get('aspectRatio') || '16:9').slice(0, 16);
      const durationSec = Number(form.get('durationSec') || 0);
      const video = form.get('video');
      const thumb = form.get('thumb');
      const projectJson = form.get('projectJson');

      if (!(video instanceof File)) {
        return jsonResponse({ error: 'Missing MP4 video file' }, 400);
      }
      if (video.size > MAX_SHOWCASE_BYTES) {
        return jsonResponse({ error: 'Video exceeds 50 MB limit' }, 413);
      }
      if (durationSec > MAX_SHOWCASE_DURATION_SEC) {
        return jsonResponse({ error: 'Video exceeds 60 second duration limit' }, 400);
      }

      // Daily rate limit check (24h window)
      const since = Date.now() - 24 * 60 * 60 * 1000;
      const countRow = await env.STUDIO_DB.prepare(
        `SELECT COUNT(*) AS cnt FROM showcase_posts WHERE user_id = ? AND created_at > ?`,
      )
        .bind(userId, since)
        .first<{ cnt: number }>();

      if ((countRow?.cnt ?? 0) >= DAILY_POST_LIMIT) {
        return jsonResponse(
          { error: `Daily limit reached (${DAILY_POST_LIMIT} Showcase posts per 24 hours).` },
          429,
        );
      }

      const postId = `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const baseKey = `showcase/${userId}/${postId}`;
      const videoKey = `${baseKey}/video.mp4`;
      const thumbKey = `${baseKey}/thumb.webp`;
      const projectKey = `${baseKey}/project.json`;

      await env.STUDIO_R2.put(videoKey, await video.arrayBuffer(), {
        httpMetadata: {
          contentType: video.type || 'video/mp4',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      let thumbUrl = '';
      if (thumb instanceof File) {
        await env.STUDIO_R2.put(thumbKey, await thumb.arrayBuffer(), {
          httpMetadata: {
            contentType: 'image/webp',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        thumbUrl = `${assetOrigin}/api/r2/${thumbKey}`;
      }

      let projectUrl: string | null = null;
      if (typeof projectJson === 'string' && projectJson.trim()) {
        await env.STUDIO_R2.put(projectKey, projectJson, {
          httpMetadata: {
            contentType: 'application/json; charset=utf-8',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        projectUrl = `${assetOrigin}/api/r2/${projectKey}`;
      }

      const createdAt = Date.now();
      const videoUrl = `${assetOrigin}/api/r2/${videoKey}`;

      await env.STUDIO_DB.prepare(
        `INSERT INTO showcase_posts
          (id, user_id, title, tags, aspect_ratio, creator, created_at, likes, reported, video_url, thumb_url, project_url, duration_sec, size_bytes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)`,
      )
        .bind(
          postId,
          userId,
          title,
          tags,
          aspectRatio,
          creator,
          createdAt,
          videoUrl,
          thumbUrl,
          projectUrl,
          durationSec,
          video.size,
        )
        .run();

      return jsonResponse(
        {
          id: postId,
          user_id: userId,
          title,
          tags,
          aspect_ratio: aspectRatio,
          creator,
          created_at: createdAt,
          likes: 0,
          reported: 0,
          video_url: videoUrl,
          thumb_url: thumbUrl,
          project_url: projectUrl,
          duration_sec: durationSec,
          size_bytes: video.size,
        },
        201,
      );
    }

    // 6. Like & Report endpoints
    const likeMatch = /^\/api\/showcase\/([^/]+)\/like$/.exec(pathname);
    if (likeMatch && request.method === 'POST') {
      const postId = sanitizeSeg(likeMatch[1]);
      await env.STUDIO_DB.prepare(`UPDATE showcase_posts SET likes = likes + 1 WHERE id = ?`)
        .bind(postId)
        .run();
      return jsonResponse({ ok: true });
    }

    const reportMatch = /^\/api\/showcase\/([^/]+)\/report$/.exec(pathname);
    if (reportMatch && request.method === 'POST') {
      const postId = sanitizeSeg(reportMatch[1]);
      await env.STUDIO_DB.prepare(`UPDATE showcase_posts SET reported = 1 WHERE id = ?`)
        .bind(postId)
        .run();
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Endpoint not found' }, 404);
  },
};
