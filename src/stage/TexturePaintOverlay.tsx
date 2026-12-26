import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Paintbrush,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import {
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmDownloadProgress,
  type WasmEngineManifest,
} from '../lib/wasmLoader';
import type { PbrMapSlot } from './types';

export type PaintedPbrMaps = Partial<Record<PbrMapSlot, string>>;

interface TexturePaintOverlayProps {
  open: boolean;
  nodeName: string;
  meshGlbBlob: Blob | null;
  onApplyPbrMaps: (maps: PaintedPbrMaps) => void;
  onClose: () => void;
}

interface TextureCraftPageApi {
  request: (method: string, params?: Record<string, unknown>) => Promise<unknown>;
  commands?: () => Promise<unknown>;
}

interface PaintIframeWindow extends Window {
  texturecraft?: TextureCraftPageApi;
}

interface LoadedStagePaintBundle {
  manifest: WasmEngineManifest;
  source: 'r2' | 'local';
  wasmBytes: Uint8Array;
  jsSource: string;
  inlineSnippetSources: Record<string, string>;
  phosphorBlobUrl: string;
  hdrBlobUrl: string;
}

let cachedStageBundle: LoadedStagePaintBundle | null = null;
let inflightStageBundle: Promise<LoadedStagePaintBundle> | null = null;

async function fetchLocalStageManifest(signal?: AbortSignal): Promise<WasmEngineManifest> {
  const res = await fetch('/wasm-local/stage/v1/manifest.json', {
    credentials: 'same-origin',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Local stage WASM manifest unavailable (${res.status})`);
  }
  const manifest = (await res.json()) as WasmEngineManifest;
  const rewrite = (url: string | null): string | null => {
    if (!url) return null;
    const idx = url.indexOf('/stage/v1/');
    return idx >= 0 ? `/wasm-local${url.slice(idx)}` : url;
  };
  return {
    ...manifest,
    entry: {
      ...manifest.entry,
      wasmUrl: rewrite(manifest.entry.wasmUrl),
      jsUrl: rewrite(manifest.entry.jsUrl),
      htmlUrl: rewrite(manifest.entry.htmlUrl),
    },
    files: manifest.files.map((f) => ({
      ...f,
      url: rewrite(f.url) || f.url,
    })),
  };
}

async function fetchTextCors(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!res.ok) throw new Error(`Asset fetch failed (${res.status}): ${url}`);
  return res.text();
}

async function fetchBlobUrlCors(
  url: string,
  mime: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!res.ok) throw new Error(`Asset fetch failed (${res.status}): ${url}`);
  const ab = await res.arrayBuffer();
  return URL.createObjectURL(new Blob([ab], { type: mime }));
}

async function loadStagePaintBundle(
  onProgress: (progress: WasmDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<LoadedStagePaintBundle> {
  if (cachedStageBundle) {
    onProgress({
      loadedBytes: cachedStageBundle.wasmBytes.byteLength,
      totalBytes: cachedStageBundle.wasmBytes.byteLength,
      percent: 100,
    });
    return cachedStageBundle;
  }
  if (inflightStageBundle) return inflightStageBundle;

  inflightStageBundle = (async () => {
    let manifest: WasmEngineManifest;
    let source: 'r2' | 'local';
    try {
      manifest = await fetchWasmEngineManifest('stage', 'v1', signal);
      source = 'r2';
    } catch {
      manifest = await fetchLocalStageManifest(signal);
      source = 'local';
    }

    const wasmUrl = manifest.entry.wasmUrl;
    const jsUrl = manifest.entry.jsUrl;
    if (!wasmUrl || !jsUrl) {
      throw new Error('Stage 3D Texture Paint manifest is missing WASM or JS entry URL.');
    }

    const phosphorFile = manifest.files.find((f) => f.path.endsWith('Phosphor.ttf'));
    const hdrFile = manifest.files.find((f) => f.path.endsWith('studio_small_09_512.hdr'));
    const snippetFiles = manifest.files.filter(
      (f) => f.path.startsWith('snippets/') && f.path.endsWith('.js'),
    );

    const [wasmBytes, jsSource, phosphorBlobUrl, hdrBlobUrl, snippetPairs] = await Promise.all([
      fetchWasmBinary(wasmUrl, {
        gzipEmbedded: manifest.entry.gzipEmbedded,
        expectedSha256: manifest.entry.wasmSha256,
        totalBytesHint: manifest.entry.wasmBytes,
        onProgress,
        signal,
      }),
      fetchTextCors(jsUrl, signal),
      phosphorFile
        ? fetchBlobUrlCors(phosphorFile.url, 'font/ttf', signal)
        : Promise.resolve(''),
      hdrFile
        ? fetchBlobUrlCors(hdrFile.url, 'image/vnd.radiance', signal)
        : Promise.resolve(''),
      Promise.all(
        snippetFiles.map(async (sf) => [sf.path, await fetchTextCors(sf.url, signal)] as const),
      ),
    ]);

    const inlineSnippetSources: Record<string, string> = {};
    for (const [k, v] of snippetPairs) {
      inlineSnippetSources[k] = v;
    }

    const bundle: LoadedStagePaintBundle = {
      manifest,
      source,
      wasmBytes,
      jsSource,
      inlineSnippetSources,
      phosphorBlobUrl,
      hdrBlobUrl,
    };
    cachedStageBundle = bundle;
    return bundle;
  })();

  try {
    return await inflightStageBundle;
  } finally {
    inflightStageBundle = null;
  }
}

/**
 * Rewrites relative `./snippets/...` imports inside wasm-bindgen's generated JS glue
 * to same-origin Blob URLs so the module runs cleanly inside a same-origin `srcdoc`
 * iframe with zero external subresource requests under COEP: require-corp.
 */
function buildPatchedJsModuleBlobUrl(bundle: LoadedStagePaintBundle): {
  jsBlobUrl: string;
  revokeAll: () => void;
} {
  const createdUrls: string[] = [];
  let js = bundle.jsSource;

  for (const [relPath, code] of Object.entries(bundle.inlineSnippetSources)) {
    const snippetUrl = URL.createObjectURL(
      new Blob([code], { type: 'text/javascript; charset=utf-8' }),
    );
    createdUrls.push(snippetUrl);
    // Only rewrite ES module `from './snippets/...'` specifiers; preserve literal
    // `"./snippets/..."` keys inside the WebAssembly.instantiate imports object!
    const escaped = relPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    js = js.replace(
      new RegExp(`(from\\s+['"])(?:\\./)?${escaped}(['"])`, 'g'),
      `$1${snippetUrl}$2`,
    );
  }

  const jsBlobUrl = URL.createObjectURL(
    new Blob([js], { type: 'text/javascript; charset=utf-8' }),
  );
  createdUrls.push(jsBlobUrl);

  return {
    jsBlobUrl,
    revokeAll: () => {
      for (const u of createdUrls) URL.revokeObjectURL(u);
    },
  };
}

function buildIframeSrcDoc(
  jsBlobUrl: string,
  wasmBlobUrl: string,
  phosphorBlobUrl: string,
  hdrBlobUrl: string,
): string {
  const assetMapJson = JSON.stringify({
    'Phosphor.ttf': phosphorBlobUrl,
    'studio_small_09_512.hdr': hdrBlobUrl,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
  <meta name="color-scheme" content="dark">
  <title>Gleedwave Stage — 3D Texture Paint</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; overscroll-behavior: none; background: #090d16; }
    #texturecraft_canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none;
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    #texturecraft_loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 12px; padding: 0 16px; text-align: center; color: #94a3b8; font: 13px system-ui, -apple-system, sans-serif; pointer-events: none; background: #090d16; }
    #texturecraft_loading h1 { margin: 0; color: #f8fafc; font-size: 16px; font-weight: 700; }
    #texturecraft_progress { width: 240px; height: 4px; border: 0; border-radius: 2px; background: #1e293b; accent-color: #38bdf8; }
    #texturecraft_status { font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <canvas id="texturecraft_canvas"></canvas>
  <div id="texturecraft_loading" role="status" aria-live="polite">
    <h1>Gleedwave Stage — 3D Texture Paint</h1>
    <progress id="texturecraft_progress" max="1" value="0.5"></progress>
    <p id="texturecraft_status">Starting WebGPU / WebGL2 paint renderer&hellip;</p>
  </div>
  <script type="module">
    const ASSET_MAP = ${assetMapJson};
    const origFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
      const name = rawUrl.split('?')[0].split('/').pop() || '';
      if (name && ASSET_MAP[name]) {
        return origFetch(ASSET_MAP[name]);
      }
      return origFetch(input, init);
    };

    try {
      const mod = await import(${JSON.stringify(jsBlobUrl)});
      const wasmRes = await origFetch(${JSON.stringify(wasmBlobUrl)});
      const wasmAb = await wasmRes.arrayBuffer();
      await mod.default({ module_or_path: wasmAb });
      window.parent.postMessage({ type: 'gw-stage-paint:booted' }, '*');
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      const el = document.getElementById('texturecraft_status');
      if (el) el.textContent = 'Renderer initialization failed: ' + msg;
      window.parent.postMessage({ type: 'gw-stage-paint:error', message: msg }, '*');
    }
  </script>
</body>
</html>`;
}

function classifyExportSlot(nameOrChannel: string): PbrMapSlot | null {
  const lower = nameOrChannel.toLowerCase();
  if (lower.includes('basecolor') || lower.includes('base_color') || lower.includes('albedo') || lower.includes('diffuse')) {
    return 'baseColor';
  }
  if (lower.includes('normal')) return 'normal';
  if (lower.includes('roughness')) return 'roughness';
  if (lower.includes('metal')) return 'metalness';
  if (lower.includes('ao') || lower.includes('occlusion')) return 'ao';
  if (lower.includes('emissive')) return 'emissive';
  return null;
}

function rgbaPixelsToPngDataUrl(
  width: number,
  height: number,
  pixels: number[],
): string | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(Uint8ClampedArray.from(pixels.slice(0, width * height * 4)));
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function TexturePaintOverlay({
  open,
  nodeName,
  meshGlbBlob,
  onApplyPbrMaps,
  onClose,
}: TexturePaintOverlayProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'booting' | 'ready' | 'error'>('idle');
  const [sourceLabel, setSourceLabel] = useState<'r2' | 'local' | null>(null);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressBytes, setProgressBytes] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('Preparing 3D Texture Paint engine…');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [meshInjected, setMeshInjected] = useState(false);

  const cleanupRef = useRef<(() => void) | null>(null);

  const bootEngine = useCallback(async (signal?: AbortSignal) => {
    setPhase('downloading');
    setErrorMsg(null);
    setProgressPct(0);
    setStatusMsg('Downloading Gleedwave Stage 3D Texture Paint WASM from R2…');

    try {
      const bundle = await loadStagePaintBundle((p) => {
        if (p.percent !== null) setProgressPct(p.percent);
        const loadedMb = (p.loadedBytes / (1024 * 1024)).toFixed(1);
        const totalMb = p.totalBytes > 0 ? (p.totalBytes / (1024 * 1024)).toFixed(1) : '?';
        setProgressBytes(`${loadedMb} / ${totalMb} MiB`);
      }, signal);

      if (signal?.aborted) return;

      setSourceLabel(bundle.source);
      setPhase('booting');
      setStatusMsg('Initializing WebGPU / WebGL2 texture canvas…');

      const wasmCopy = new Uint8Array(bundle.wasmBytes.byteLength);
      wasmCopy.set(bundle.wasmBytes);
      const wasmBlobUrl = URL.createObjectURL(
        new Blob([wasmCopy.buffer], { type: 'application/wasm' }),
      );
      const { jsBlobUrl, revokeAll } = buildPatchedJsModuleBlobUrl(bundle);

      cleanupRef.current?.();
      cleanupRef.current = () => {
        URL.revokeObjectURL(wasmBlobUrl);
        revokeAll();
      };

      setSrcDoc(
        buildIframeSrcDoc(jsBlobUrl, wasmBlobUrl, bundle.phosphorBlobUrl, bundle.hdrBlobUrl),
      );
    } catch (err) {
      if (signal?.aborted) return;
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load 3D Texture Paint engine');
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setSrcDoc(null);
      setPhase('idle');
      setMeshInjected(false);
      cleanupRef.current?.();
      cleanupRef.current = null;
      return;
    }

    const controller = new AbortController();
    void bootEngine(controller.signal);

    return () => {
      controller.abort();
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [open, bootEngine]);

  // Listen for iframe boot handshake & inject the selected Three.js node's GLB mesh
  useEffect(() => {
    if (!open) return;

    const injectSelectedMesh = async () => {
      const win = iframeRef.current?.contentWindow as PaintIframeWindow | null;
      if (!win) return;

      // Poll briefly until window.texturecraft registers inside eframe startup
      for (let i = 0; i < 40; i += 1) {
        if (win.texturecraft) break;
        await new Promise((r) => window.setTimeout(r, 150));
      }

      setPhase('ready');
      setStatusMsg('3D Texture Paint ready');

      if (meshGlbBlob && !meshInjected) {
        try {
          const canvas = win.document.getElementById('texturecraft_canvas');
          if (canvas && typeof DataTransfer !== 'undefined') {
            const safeName = `${nodeName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'stage_mesh'}.glb`;
            const file = new File([meshGlbBlob], safeName, { type: 'model/gltf-binary' });
            const dt = new DataTransfer();
            dt.items.add(file);
            canvas.dispatchEvent(
              new DragEvent('drop', {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
              }),
            );
            setMeshInjected(true);
            setStatusMsg(`Loaded "${nodeName}" into 3D Texture Paint`);
          }
        } catch {
          // User can also drop or pick a mesh manually inside the viewport
        }
      }
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; message?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'gw-stage-paint:booted') {
        void injectSelectedMesh();
      } else if (data.type === 'gw-stage-paint:error') {
        setPhase('error');
        setErrorMsg(data.message || 'WebGPU/WebGL2 paint canvas failed to initialize.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open, meshGlbBlob, nodeName, meshInjected]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleApplyToStage = async () => {
    const win = iframeRef.current?.contentWindow as PaintIframeWindow | null;
    const api = win?.texturecraft;
    if (!api) {
      setErrorMsg('Paint engine API is still initializing — please wait a moment and try again.');
      return;
    }

    setApplying(true);
    setErrorMsg(null);
    setStatusMsg('Extracting painted PBR maps (BaseColor, Normal, Roughness, Metalness, AO, Emissive)…');

    try {
      const planReply = (await api.request('command.run', {
        id: 'export.plan',
        params: { preset: 'Separate maps' },
      })) as {
        ok?: boolean;
        result?: { files?: { name?: string; map?: number; channel?: string }[] };
        files?: { name?: string; map?: number; channel?: string }[];
      };

      const plannedFiles = planReply?.result?.files ?? planReply?.files ?? [];
      const collected: PaintedPbrMaps = {};

      // Query each planned map slot (or probe indices 0..5 if plan shape differs)
      const targets: { index: number; hint: string }[] =
        plannedFiles.length > 0
          ? plannedFiles.map((f, idx) => ({
              index: typeof f.map === 'number' ? f.map : idx,
              hint: `${f.name ?? ''} ${f.channel ?? ''}`,
            }))
          : [
              { index: 0, hint: 'basecolor' },
              { index: 1, hint: 'normal' },
              { index: 2, hint: 'roughness' },
              { index: 3, hint: 'metallic' },
              { index: 4, hint: 'ao' },
              { index: 5, hint: 'emissive' },
            ];

      for (const target of targets) {
        const slot = classifyExportSlot(target.hint);
        if (!slot || collected[slot]) continue;

        const previewReply = (await api.request('command.run', {
          id: 'export.preview',
          params: { preset: 'Separate maps', map: target.index, side: 1024 },
        })) as {
          ok?: boolean;
          result?: { width?: number; height?: number; pixels?: number[] } | null;
          width?: number;
          height?: number;
          pixels?: number[];
        };

        const payload = previewReply?.result ?? previewReply;
        if (payload && payload.width && payload.height && Array.isArray(payload.pixels)) {
          const dataUrl = rgbaPixelsToPngDataUrl(payload.width, payload.height, payload.pixels);
          if (dataUrl) {
            collected[slot] = dataUrl;
          }
        }
      }

      const appliedCount = Object.keys(collected).length;
      if (appliedCount === 0) {
        setErrorMsg(
          'No open texture project found to extract maps from. Paint or open a mesh in the 3D viewport first, or upload PBR maps directly in the Material Inspector.',
        );
      } else {
        onApplyPbrMaps(collected);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract PBR maps from paint viewport.');
    } finally {
      setApplying(false);
    }
  };

  if (!open) return null;

  return (
    <div
      id="stage-texture-paint-overlay"
      className="stage-paint-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Gleedwave Stage 3D Texture Paint"
      data-paint-phase={phase}
      data-paint-source={sourceLabel ?? 'none'}
    >
      <header className="stage-paint-header">
        <div className="stage-paint-brand">
          <GleedwaveEmblem size={24} />
          <div className="stage-paint-titles">
            <span className="stage-paint-title">Gleedwave Stage · 3D Texture Paint</span>
            <span className="stage-paint-sub">
              Target mesh: <strong>{nodeName}</strong>
              {sourceLabel ? ` · WASM via ${sourceLabel.toUpperCase()}` : ''}
            </span>
          </div>
        </div>

        <div className="stage-paint-actions">
          <span className="stage-paint-status mono" aria-live="polite">
            {phase === 'downloading'
              ? `Downloading ${progressPct}% (${progressBytes})`
              : statusMsg}
          </span>

          <button
            id="stage-paint-apply-btn"
            type="button"
            className="btn btn-primary btn-sm"
            disabled={phase !== 'ready' || applying}
            onClick={() => void handleApplyToStage()}
          >
            {applying ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
            <span>{applying ? 'Extracting PBR Maps…' : 'Apply Painted Maps to Stage'}</span>
          </button>

          <button
            id="stage-paint-close-btn"
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close 3D Texture Paint"
          >
            <X size={14} /> Close
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="stage-paint-alert" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void bootEngine()}
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      <div className="stage-paint-body">
        {srcDoc ? (
          <iframe
            ref={iframeRef}
            id="stage-texture-paint-iframe"
            title="Gleedwave Stage 3D Texture Paint Viewport"
            className="stage-paint-iframe"
            srcDoc={srcDoc}
            allow="clipboard-read; clipboard-write"
          />
        ) : (
          <div className="stage-paint-loader">
            <GleedwaveEmblem size={52} alt="Gleedwave Stage emblem" />
            <h3>Loading Gleedwave Stage 3D Texture Paint</h3>
            <p>
              Streaming rebranded Rust WebGPU/WebGL2 PBR texture painting engine from Cloudflare R2
              (zero impact on main bundle size).
            </p>
            <div className="stage-paint-progress-track">
              <div
                className="stage-paint-progress-fill"
                style={{ width: `${Math.max(6, progressPct)}%` }}
              />
            </div>
            <span className="mono stage-paint-progress-meta">
              {phase === 'downloading'
                ? `${progressPct}% · ${progressBytes || 'connecting…'}`
                : statusMsg}
            </span>
            {meshGlbBlob && (
              <span className="stage-paint-mesh-pill">
                <Upload size={12} /> Ready to load {nodeName}.glb (
                {(meshGlbBlob.size / 1024).toFixed(1)} KiB)
              </span>
            )}
          </div>
        )}
      </div>

      <footer className="stage-paint-footer">
        <span>
          <Paintbrush size={12} /> Paint BaseColor, Normal, Roughness, Metalness, AO &amp; Emissive
          directly on 3D UVs — then click <strong>Apply Painted Maps to Stage</strong>.
        </span>
        <span className="mono">COOP/COEP Isolated · MIT OR Apache-2.0 Engine</span>
      </footer>
    </div>
  );
}
