import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Cpu, Loader2, RefreshCw, ShieldCheck, Zap } from 'lucide-react';
import {
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmDownloadProgress,
  type WasmEngineManifest,
} from '../lib/wasmLoader';

export interface ProWasmEngineFrameProps {
  engine: 'cut-full' | 'audio-full';
  title: string;
  projectName: string;
  /** Serializable media / clip summary forwarded to the WASM iframe via postMessage */
  sharedPayload: Record<string, unknown>;
  onSwitchFastMode: () => void;
  onReadyChange?: (ready: boolean) => void;
}

interface LoadedFullBundle {
  manifest: WasmEngineManifest;
  wasmBlobUrl: string;
  jsBlobUrl: string;
  srcDoc: string;
}

const bundleCache = new Map<string, LoadedFullBundle>();

async function loadFullWasmBundle(
  engine: 'cut-full' | 'audio-full',
  onProgress: (p: WasmDownloadProgress) => void,
  signal: AbortSignal,
): Promise<LoadedFullBundle> {
  const cached = bundleCache.get(engine);
  if (cached) return cached;

  const manifest = await fetchWasmEngineManifest(engine, 'v1', signal);
  const { wasmUrl, jsUrl, wasmBytes, wasmSha256, gzipEmbedded } = manifest.entry;
  if (!wasmUrl || !jsUrl) {
    throw new Error(`Manifest for ${engine} is missing entry wasmUrl or jsUrl.`);
  }

  const [wasmBytesBuf, jsText] = await Promise.all([
    fetchWasmBinary(wasmUrl, {
      gzipEmbedded,
      expectedSha256: wasmSha256,
      totalBytesHint: wasmBytes,
      onProgress,
      signal,
    }),
    fetch(jsUrl, { mode: 'cors', credentials: 'omit', signal }).then(async (r) => {
      if (!r.ok) throw new Error(`Failed to fetch ${engine} JS glue (${r.status})`);
      return r.text();
    }),
  ]);

  // Inline any Trunk snippet imports so they resolve cleanly from a same-origin Blob module
  let patchedJs = jsText;
  const snippetFiles = manifest.files.filter(
    (f) => f.path.startsWith('snippets/') && f.path.endsWith('.js'),
  );
  for (const snippet of snippetFiles) {
    const snippetSource = await fetch(snippet.url, {
      mode: 'cors',
      credentials: 'omit',
      signal,
    }).then((r) => (r.ok ? r.text() : ''));
    if (snippetSource) {
      const snippetBlob = URL.createObjectURL(
        new Blob([snippetSource], { type: 'text/javascript; charset=utf-8' }),
      );
      patchedJs = patchedJs.replaceAll(`./${snippet.path}`, snippetBlob);
    }
  }

  const wasmCopy = new Uint8Array(wasmBytesBuf.byteLength);
  wasmCopy.set(wasmBytesBuf);
  const wasmBlobUrl = URL.createObjectURL(
    new Blob([wasmCopy.buffer], { type: 'application/wasm' }),
  );
  const jsBlobUrl = URL.createObjectURL(
    new Blob([patchedJs], { type: 'text/javascript; charset=utf-8' }),
  );

  const canvasId = engine === 'cut-full' ? 'filmcraft_canvas' : 'soundcraft_canvas';
  const srcDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="color-scheme" content="dark" />
  <title>${manifest.name}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #090d16; color: #e2e8f0; font: 13px system-ui, -apple-system, sans-serif; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
    #gw-pro-boot { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: #090d16; pointer-events: none; transition: opacity 220ms ease; }
    #gw-pro-boot.hidden { opacity: 0; }
  </style>
</head>
<body>
  <canvas id="${canvasId}"></canvas>
  <div id="gw-pro-boot"><strong>${manifest.name}</strong><span id="gw-pro-status">Initializing WebAssembly canvas…</span></div>
  <script type="module">
    window.__GLEEDWAVE_SHARED_STATE__ = null;
    window.addEventListener('message', (ev) => {
      if (ev.data && ev.data.type === 'gleedwave:sync-project') {
        window.__GLEEDWAVE_SHARED_STATE__ = ev.data.payload;
        window.dispatchEvent(new CustomEvent('gleedwave:project-synced', { detail: ev.data.payload }));
      }
    });
    try {
      const mod = await import(${JSON.stringify(jsBlobUrl)});
      const init = mod.default;
      if (typeof init === 'function') {
        await init({ module_or_path: ${JSON.stringify(wasmBlobUrl)} });
      }
      document.getElementById('gw-pro-boot')?.classList.add('hidden');
      window.parent?.postMessage({ type: 'gleedwave:pro-ready', engine: ${JSON.stringify(engine)} }, '*');
    } catch (err) {
      const el = document.getElementById('gw-pro-status');
      if (el) el.textContent = 'Engine init note: ' + (err?.message || String(err));
      window.parent?.postMessage({ type: 'gleedwave:pro-error', engine: ${JSON.stringify(engine)}, message: err?.message || String(err) }, '*');
    }
  </script>
</body>
</html>`;

  const bundle: LoadedFullBundle = { manifest, wasmBlobUrl, jsBlobUrl, srcDoc };
  bundleCache.set(engine, bundle);
  return bundle;
}

export function ProWasmEngineFrame({
  engine,
  title,
  projectName,
  sharedPayload,
  onSwitchFastMode,
  onReadyChange,
}: ProWasmEngineFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [bundle, setBundle] = useState<LoadedFullBundle | null>(() => bundleCache.get(engine) ?? null);
  const [progress, setProgress] = useState<WasmDownloadProgress>({
    loadedBytes: 0,
    totalBytes: 0,
    percent: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    onReadyChange?.(false);

    void loadFullWasmBundle(engine, setProgress, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setBundle(loaded);
        onReadyChange?.(true);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to stream Pro WASM engine from R2.');
        onReadyChange?.(false);
      });

    return () => {
      controller.abort();
    };
  }, [engine, retryTick, onReadyChange]);

  // Preserve loaded clips/media when switching modes via postMessage
  useEffect(() => {
    const sendSync = () => {
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: 'gleedwave:sync-project',
          engine,
          projectName,
          payload: sharedPayload,
        },
        '*',
      );
    };
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'gleedwave:pro-ready' && ev.data?.engine === engine) {
        sendSync();
      }
    };
    window.addEventListener('message', onMessage);
    if (bundle) {
      const timer = window.setTimeout(sendSync, 250);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('message', onMessage);
      };
    }
    return () => window.removeEventListener('message', onMessage);
  }, [bundle, engine, projectName, sharedPayload]);

  return (
    <div
      id={`pro-wasm-frame-${engine}`}
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        background: '#090d16',
        position: 'relative',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '6px 14px',
          background: 'rgba(15, 23, 42, 0.96)',
          borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
          fontSize: '0.73rem',
          color: '#cbd5e1',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cpu size={14} color="#60a5fa" />
          <strong style={{ color: '#f8fafc' }}>{title}</strong>
          <span style={{ opacity: 0.7 }}>· R2 Streamed WASM ({engine}/v1)</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 7px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.14)',
              color: '#6ee7b7',
              fontSize: '0.67rem',
              fontWeight: 650,
            }}
          >
            <ShieldCheck size={11} /> Clips &amp; Media Synced
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {bundle?.manifest.upstream.noticeUrl && (
            <a
              href={bundle.manifest.upstream.noticeUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#93c5fd', fontSize: '0.7rem', textDecoration: 'none' }}
            >
              NOTICE &amp; Licenses
            </a>
          )}
          <button
            type="button"
            onClick={onSwitchFastMode}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(148, 163, 184, 0.28)',
              background: 'rgba(30, 41, 59, 0.9)',
              color: '#f8fafc',
              fontSize: '0.7rem',
              fontWeight: 650,
              cursor: 'pointer',
            }}
          >
            <Zap size={11} color="#34d399" /> Return to Fast Mode
          </button>
        </div>
      </div>

      {error ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
            textAlign: 'center',
            color: '#cbd5e1',
          }}
        >
          <AlertTriangle size={28} color="#f59e0b" />
          <strong style={{ fontSize: '0.96rem', color: '#f8fafc' }}>
            {title} could not finish loading
          </strong>
          <p style={{ margin: 0, maxWidth: 460, fontSize: '0.78rem', color: '#94a3b8' }}>
            {error}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 999,
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 650,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} /> Retry R2 Stream
            </button>
            <button
              type="button"
              onClick={onSwitchFastMode}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'transparent',
                color: '#e2e8f0',
                fontWeight: 650,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              Back to Fast Mode
            </button>
          </div>
        </div>
      ) : !bundle ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
            color: '#cbd5e1',
          }}
        >
          <Loader2 size={28} className="spin" color="#60a5fa" />
          <strong style={{ color: '#f8fafc', fontSize: '0.95rem' }}>
            Streaming {title} from Cloudflare R2…
          </strong>
          <div
            style={{
              width: 260,
              height: 6,
              borderRadius: 999,
              background: '#1e293b',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress.percent ?? 22}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #2563eb, #8b5cf6)',
                transition: 'width 160ms ease',
              }}
            />
          </div>
          <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
            {progress.totalBytes > 0
              ? `${(progress.loadedBytes / (1024 * 1024)).toFixed(1)} / ${(progress.totalBytes / (1024 * 1024)).toFixed(1)} MiB (${progress.percent ?? 0}%)`
              : 'Connecting to r2://gleedwave-studio/wasm/…'}
          </span>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          title={title}
          srcDoc={bundle.srcDoc}
          style={{ flex: 1, width: '100%', height: '100%', border: 'none', background: '#090d16' }}
          allow="cross-origin-isolated; autoplay; clipboard-read; clipboard-write"
        />
      )}
    </div>
  );
}
