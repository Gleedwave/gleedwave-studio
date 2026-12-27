import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { GleedwaveEmblem } from '../GleedwaveBrand';
import {
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmDownloadProgress,
  type WasmEngineManifest,
} from '../../lib/wasmLoader';

export type FullWasmEngineId = 'cut-full' | 'audio-full';

export interface ProEngineClipSummary {
  id: string;
  name: string;
  track: string;
  startSec: number;
  durationSec: number;
  kind?: string;
}

export interface ProEngineSharedState {
  route: '/cut' | '/audio';
  projectName: string;
  theme: 'dark' | 'light';
  playheadSec: number;
  totalDurationSec: number;
  bpm?: number;
  musicalKey?: string;
  clips: ProEngineClipSummary[];
  mediaCount: number;
}

interface LoadedFullEngineBundle {
  engineId: FullWasmEngineId;
  manifest: WasmEngineManifest;
  source: 'r2' | 'local';
  wasmBytes: Uint8Array;
  jsSource: string;
  inlineSnippetSources: Record<string, string>;
}

const bundleCache = new Map<FullWasmEngineId, LoadedFullEngineBundle>();
const inflightCache = new Map<FullWasmEngineId, Promise<LoadedFullEngineBundle>>();

async function fetchLocalFullManifest(
  engineId: FullWasmEngineId,
  signal?: AbortSignal,
): Promise<WasmEngineManifest> {
  const res = await fetch(`/wasm-local/${engineId}/v1/manifest.json`, {
    credentials: 'same-origin',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Local ${engineId} manifest unavailable (${res.status})`);
  }
  const manifest = (await res.json()) as WasmEngineManifest;
  const marker = `/${engineId}/v1/`;
  const rewrite = (url: string | null): string | null => {
    if (!url) return null;
    const idx = url.indexOf(marker);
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

async function loadFullWasmBundle(
  engineId: FullWasmEngineId,
  onProgress: (p: WasmDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<LoadedFullEngineBundle> {
  const existing = bundleCache.get(engineId);
  if (existing) {
    onProgress({
      loadedBytes: existing.wasmBytes.byteLength,
      totalBytes: existing.wasmBytes.byteLength,
      percent: 100,
    });
    return existing;
  }
  const pending = inflightCache.get(engineId);
  if (pending) return pending;

  const task = (async () => {
    let manifest: WasmEngineManifest;
    let source: 'r2' | 'local';
    try {
      manifest = await fetchWasmEngineManifest(engineId, 'v1', signal);
      source = 'r2';
    } catch {
      manifest = await fetchLocalFullManifest(engineId, signal);
      source = 'local';
    }

    const wasmUrl = manifest.entry.wasmUrl;
    const jsUrl = manifest.entry.jsUrl;
    if (!wasmUrl || !jsUrl) {
      throw new Error(`Manifest for ${engineId} is missing WASM or JS entry URL.`);
    }

    const snippetFiles = manifest.files.filter(
      (f) => f.path.startsWith('snippets/') && f.path.endsWith('.js'),
    );

    const [wasmBytes, jsSource, snippetPairs] = await Promise.all([
      fetchWasmBinary(wasmUrl, {
        gzipEmbedded: manifest.entry.gzipEmbedded,
        expectedSha256: manifest.entry.wasmSha256,
        totalBytesHint: manifest.entry.wasmBytes,
        onProgress,
        signal,
      }),
      fetchTextCors(jsUrl, signal),
      Promise.all(
        snippetFiles.map(async (sf) => [sf.path, await fetchTextCors(sf.url, signal)] as const),
      ),
    ]);

    const inlineSnippetSources: Record<string, string> = {};
    for (const [k, v] of snippetPairs) {
      inlineSnippetSources[k] = v;
    }

    const bundle: LoadedFullEngineBundle = {
      engineId,
      manifest,
      source,
      wasmBytes,
      jsSource,
      inlineSnippetSources,
    };
    bundleCache.set(engineId, bundle);
    return bundle;
  })();

  inflightCache.set(engineId, task);
  try {
    return await task;
  } finally {
    inflightCache.delete(engineId);
  }
}

function buildPatchedJsModuleBlobUrl(bundle: LoadedFullEngineBundle): {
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

function buildProEngineSrcDoc(
  engineId: FullWasmEngineId,
  jsBlobUrl: string,
  wasmBlobUrl: string,
  initialSharedState: ProEngineSharedState,
): string {
  const isFilmCraft = engineId === 'cut-full';
  const canvasId = isFilmCraft ? 'filmcraft_canvas' : 'soundcraft_canvas';
  const loadingId = isFilmCraft ? 'loading' : 'soundcraft_loading';
  const title = isFilmCraft
    ? 'Gleedwave Cut — Pro Mode (FilmCraft)'
    : 'Gleedwave Audio — Pro Mode (SoundCraft)';
  const bootBg = initialSharedState.theme === 'light' ? '#f8fafc' : '#090d16';
  const bootInk = initialSharedState.theme === 'light' ? '#0f172a' : '#f8fafc';
  const bootMuted = initialSharedState.theme === 'light' ? '#475569' : '#94a3b8';

  const audioUnlockScript = isFilmCraft
    ? ''
    : `
    (function () {
      var Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig) return;
      var ctxs = [];
      function Wrapped(opts) { var c = new Orig(opts); ctxs.push(c); return c; }
      Wrapped.prototype = Orig.prototype;
      window.AudioContext = Wrapped;
      if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
      function resumeAll() {
        ctxs.forEach(function (c) { if (c.state === 'suspended') { c.resume().catch(function () {}); } });
      }
      ['pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach(function (ev) {
        window.addEventListener(ev, resumeAll, { capture: true });
      });
    })();`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
  <meta name="color-scheme" content="${initialSharedState.theme}">
  <title>${title}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; overscroll-behavior: none; background: ${bootBg}; }
    #${canvasId} { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none;
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    #${loadingId} { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 10px; padding: 0 20px; text-align: center; color: ${bootMuted}; font: 13px system-ui, -apple-system, sans-serif; pointer-events: none; background: ${bootBg}; }
    #${loadingId} h1 { margin: 0; color: ${bootInk}; font-size: 16px; font-weight: 700; letter-spacing: -0.02em; }
    #status { font-size: 12px; color: ${bootMuted}; max-width: 460px; }
  </style>
</head>
<body>
  <canvas id="${canvasId}"></canvas>
  <div id="${loadingId}" role="status" aria-live="polite">
    <h1>${title}</h1>
    <div id="status">Initializing WebAssembly canvas&hellip;</div>
  </div>
  <script>
    window.__GLEEDWAVE_SHARED_STATE__ = ${JSON.stringify(initialSharedState)};
    window.addEventListener('message', function (ev) {
      if (!ev || !ev.data || typeof ev.data !== 'object') return;
      if (ev.data.type === 'gw-pro-bridge:sync-state' && ev.data.payload) {
        window.__GLEEDWAVE_SHARED_STATE__ = ev.data.payload;
        window.dispatchEvent(new CustomEvent('gleedwave:shared-state-sync', { detail: ev.data.payload }));
        window.parent.postMessage({
          type: 'gw-pro-bridge:sync-ack',
          engineId: ${JSON.stringify(engineId)},
          clipCount: (ev.data.payload.clips || []).length
        }, '*');
      }
    });
    ${audioUnlockScript}
  </script>
  <script type="module">
    try {
      const mod = await import(${JSON.stringify(jsBlobUrl)});
      window.wasmBindings = mod;
      const wasmRes = await fetch(${JSON.stringify(wasmBlobUrl)});
      const wasmAb = await wasmRes.arrayBuffer();
      const wasm = await mod.default({ module_or_path: wasmAb });
      window.dispatchEvent(new CustomEvent('TrunkApplicationStarted', { detail: { wasm } }));
      const ld = document.getElementById(${JSON.stringify(loadingId)});
      if (ld) ld.style.display = 'none';
      window.parent.postMessage({
        type: 'gw-pro-bridge:booted',
        engineId: ${JSON.stringify(engineId)},
        crossOriginIsolated: Boolean(window.crossOriginIsolated)
      }, '*');
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      const st = document.getElementById('status');
      if (st) st.textContent = 'Engine startup note: ' + msg;
      window.parent.postMessage({
        type: 'gw-pro-bridge:error',
        engineId: ${JSON.stringify(engineId)},
        message: msg
      }, '*');
    }
  </script>
</body>
</html>`;
}

interface ProWasmEngineFrameProps {
  engineId: FullWasmEngineId;
  engineLabel: 'FilmCraft' | 'SoundCraft';
  sharedState: ProEngineSharedState;
  onStatusChange?: (status: 'idle' | 'loading' | 'ready' | 'error') => void;
  onReturnFastMode: () => void;
}

export function ProWasmEngineFrame({
  engineId,
  engineLabel,
  sharedState,
  onStatusChange,
  onReturnFastMode,
}: ProWasmEngineFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const sharedStateRef = useRef(sharedState);
  sharedStateRef.current = sharedState;

  const [phase, setPhase] = useState<'downloading' | 'booting' | 'ready' | 'error'>('downloading');
  const [source, setSource] = useState<'r2' | 'local' | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('Connecting to R2…');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const [noticeUrl, setNoticeUrl] = useState<string | null>(null);
  const [lastSyncedClips, setLastSyncedClips] = useState<number>(sharedState.clips.length);
  const [bootNonce, setBootNonce] = useState(0);

  const postSharedStateToIframe = useCallback((stateToSend: ProEngineSharedState) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        {
          type: 'gw-pro-bridge:sync-state',
          engineId,
          payload: stateToSend,
        },
        '*',
      );
    } catch {
      // ignore cross-frame race during unload
    }
  }, [engineId]);

  useEffect(() => {
    onStatusChange?.(phase === 'ready' ? 'ready' : phase === 'error' ? 'error' : 'loading');
  }, [phase, onStatusChange]);

  useEffect(() => {
    const ac = new AbortController();
    let mounted = true;

    const boot = async () => {
      setPhase('downloading');
      setErrorMsg(null);
      setProgressPct(0);
      setProgressLabel(`Streaming ${engineLabel} WASM from Cloudflare R2…`);

      try {
        const bundle = await loadFullWasmBundle(
          engineId,
          (p) => {
            if (!mounted) return;
            if (p.percent !== null) setProgressPct(p.percent);
            const loadedMb = (p.loadedBytes / (1024 * 1024)).toFixed(1);
            const totalMb = p.totalBytes > 0 ? (p.totalBytes / (1024 * 1024)).toFixed(1) : '?';
            setProgressLabel(`${loadedMb} / ${totalMb} MiB`);
          },
          ac.signal,
        );

        if (!mounted || ac.signal.aborted) return;
        setSource(bundle.source);
        setNoticeUrl(bundle.manifest.upstream?.noticeUrl ?? null);
        setPhase('booting');
        setProgressLabel('Decompressed WASM — mounting WebGL2 / WebGPU canvas…');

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

        const html = buildProEngineSrcDoc(
          engineId,
          jsBlobUrl,
          wasmBlobUrl,
          sharedStateRef.current,
        );
        setSrcDoc(html);
      } catch (err) {
        if (!mounted || ac.signal.aborted) return;
        setPhase('error');
        setErrorMsg(err instanceof Error ? err.message : `Failed to load ${engineLabel} engine.`);
      }
    };

    void boot();

    return () => {
      mounted = false;
      ac.abort();
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [engineId, engineLabel, bootNonce]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!ev.data || typeof ev.data !== 'object') return;
      if (ev.data.engineId !== engineId) return;
      if (ev.data.type === 'gw-pro-bridge:booted') {
        setPhase('ready');
        postSharedStateToIframe(sharedStateRef.current);
      } else if (ev.data.type === 'gw-pro-bridge:sync-ack') {
        if (typeof ev.data.clipCount === 'number') {
          setLastSyncedClips(ev.data.clipCount);
        }
      } else if (ev.data.type === 'gw-pro-bridge:error') {
        setPhase('error');
        setErrorMsg(String(ev.data.message || `${engineLabel} canvas failed to initialize.`));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [engineId, engineLabel, postSharedStateToIframe]);

  // Keep Pro Mode synced whenever Fast Mode project/clips/theme change
  useEffect(() => {
    if (phase === 'ready') {
      postSharedStateToIframe(sharedState);
    }
  }, [phase, sharedState, postSharedStateToIframe]);

  return (
    <section
      id={`${engineId}-pro-engine-stage`}
      className="gw-pro-wasm-stage"
      data-pro-engine={engineId}
      data-pro-phase={phase}
      aria-label={`${engineLabel} Pro Mode WASM Engine`}
    >
      {/* Slim Pro Engine Sync Header */}
      <div className="gw-pro-wasm-bar">
        <div className="gw-pro-wasm-bar-left">
          <span className="gw-pro-wasm-badge">
            <Cpu size={12} />
            <span>{engineLabel} Pro WASM</span>
          </span>
          <span className="gw-pro-wasm-meta mono">
            r2://gleedwave-studio/wasm/{engineId}/v1/
          </span>
          <span className="gw-pro-wasm-sync-pill" title="Active project state preserved across modes">
            <Layers size={11} />
            <span>
              {lastSyncedClips} clip{lastSyncedClips === 1 ? '' : 's'} synced ·{' '}
              {sharedState.projectName || 'Untitled'}
            </span>
          </span>
          {source && (
            <span className="gw-pro-wasm-origin-pill">
              <ShieldCheck size={11} />
              <span>{source === 'r2' ? 'R2 Edge CDN' : 'Local Staged'}</span>
            </span>
          )}
        </div>

        <div className="gw-pro-wasm-bar-right">
          {noticeUrl && (
            <a
              href={noticeUrl}
              target="_blank"
              rel="noreferrer"
              className="gw-pro-wasm-link"
              title="View upstream open-source NOTICE & license"
            >
              <span>Licenses</span>
              <ExternalLink size={10} />
            </a>
          )}
          <button
            id={`${engineId}-sync-state-btn`}
            type="button"
            className="gw-pro-wasm-action"
            onClick={() => postSharedStateToIframe(sharedState)}
            title="Re-sync active Fast Mode clips and project metadata via postMessage"
          >
            <CheckCircle2 size={11} />
            <span>Sync State</span>
          </button>
          <button
            id={`${engineId}-reload-engine-btn`}
            type="button"
            className="gw-pro-wasm-action"
            onClick={() => {
              bundleCache.delete(engineId);
              setSrcDoc(null);
              setBootNonce((n) => n + 1);
            }}
            title={`Reload ${engineLabel} WASM engine`}
          >
            <RefreshCw size={11} />
            <span>Reload</span>
          </button>
          <button
            id={`${engineId}-return-fast-btn`}
            type="button"
            className="gw-pro-wasm-action primary"
            onClick={onReturnFastMode}
          >
            <ArrowLeft size={11} />
            <span>Fast Mode</span>
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="gw-pro-wasm-viewport">
        {srcDoc && (
          <iframe
            ref={iframeRef}
            id={`${engineId}-wasm-iframe`}
            title={`Gleedwave ${engineLabel} Pro WASM Engine`}
            srcDoc={srcDoc}
            className="gw-pro-wasm-iframe"
            allow="autoplay; clipboard-read; clipboard-write"
          />
        )}

        {phase !== 'ready' && (
          <div className="gw-pro-wasm-overlay" role="status" aria-live="polite">
            <div className="gw-pro-wasm-card">
              <GleedwaveEmblem size={42} />
              <h3>
                {phase === 'error'
                  ? `${engineLabel} Engine Load Issue`
                  : `Starting ${engineLabel} Pro Engine`}
              </h3>
              {phase === 'error' ? (
                <>
                  <p className="gw-pro-wasm-err">
                    <AlertTriangle size={14} />
                    <span>{errorMsg || 'Unable to boot WebGL2/WebGPU WASM engine.'}</span>
                  </p>
                  <div className="gw-pro-wasm-card-actions">
                    <button
                      type="button"
                      className="gw-pro-wasm-action primary"
                      onClick={() => setBootNonce((n) => n + 1)}
                    >
                      <RefreshCw size={12} />
                      <span>Retry R2 Load</span>
                    </button>
                    <button
                      type="button"
                      className="gw-pro-wasm-action"
                      onClick={onReturnFastMode}
                    >
                      <ArrowLeft size={12} />
                      <span>Back to Fast Mode</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="gw-pro-wasm-progress-track">
                    <div
                      className="gw-pro-wasm-progress-fill"
                      style={{
                        width: `${phase === 'booting' ? 100 : Math.max(8, progressPct)}%`,
                      }}
                    />
                  </div>
                  <p className="gw-pro-wasm-status-text">
                    <Loader2 size={12} className="spin" />
                    <span>{progressLabel}</span>
                  </p>
                  <p className="gw-pro-wasm-sub">
                    Full Rust/WASM desktop engine streamed from R2 · Active clips preserved in Fast
                    Mode.
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
