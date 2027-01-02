/**
 * SoundCraft WASM Engine Bridge for Gleedwave Studio (/audio)
 *
 * Lazy-loads the compiled storytold/soundcraft web bundle from `/wasm/soundcraft/`
 * only when `/audio` is mounted, keeping zero overhead on all other Studio routes.
 *
 * Responsibilities:
 *  - Fetches `/wasm/soundcraft/manifest.json` and dynamically imports the Trunk ESM glue + WASM
 *  - Installs the WebAudio `AudioContext` capture-and-resume hook BEFORE WASM instantiation so
 *    cpal's startup AudioContext resumes cleanly on the first user gesture
 *  - Mounts an offscreen headless `<canvas id="soundcraft_canvas">` by default so `eframe::WebRunner`
 *    boots and exposes `window.soundcraft` (`docInspect()`, `execute(...)`, `commands()`, etc.)
 *    without forcing egui chrome onto the `#0d0d0d`–`#171717` Gleedwave Studio UI
 *  - Provides clean file import/export helpers wired to SoundCraft's control channel
 *  - Handles clean unmount when navigating away from `/audio`
 */

export interface SoundCraftManifestFile {
  name: string;
  url: string;
  bytes: number;
  sha256?: string;
  storage: 'static' | 'r2';
  contentType: string;
}

export interface SoundCraftManifest {
  engine: 'soundcraft';
  version: string;
  commit?: string;
  builtAt: string;
  loadMode: 'headless-worker' | 'full-wasm';
  jsEntry: string;
  wasmEntry: string;
  totalBytes: number;
  r2Routed: boolean;
  files: SoundCraftManifestFile[];
}

export interface SoundCraftControlResponse {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

export interface SoundCraftPageApi {
  request: (method: string, params?: Record<string, unknown>) => Promise<SoundCraftControlResponse>;
  execute: (command: string, params?: Record<string, unknown>) => Promise<SoundCraftControlResponse>;
  commands: () => Promise<SoundCraftControlResponse>;
  docInspect: (params?: Record<string, unknown>) => Promise<SoundCraftControlResponse>;
  uiInspect?: (params?: Record<string, unknown>) => Promise<SoundCraftControlResponse>;
  screenshot?: (params?: Record<string, unknown>) => Promise<SoundCraftControlResponse>;
  [key: string]: unknown;
}

declare global {
  interface Window {
    soundcraft?: SoundCraftPageApi;
    webkitAudioContext?: typeof AudioContext;
  }
}

export type SoundCraftEngineStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export interface SoundCraftLoadResult {
  status: 'ready' | 'fallback';
  api: SoundCraftPageApi | null;
  manifest: SoundCraftManifest | null;
  reason?: string;
}

const MANIFEST_URL = '/wasm/soundcraft/manifest.json';
const CANVAS_ID = 'soundcraft_canvas';
const HOST_ID = 'soundcraft_headless_host';
const LOADING_ID = 'soundcraft_loading';
const GESTURE_EVENTS = ['pointerdown', 'mousedown', 'touchstart', 'keydown'] as const;

let capturedContexts: AudioContext[] = [];
const contextAnalysers = new WeakMap<AudioContext, AnalyserNode>();
let activeSoundCraftAnalyser: AnalyserNode | null = null;
let audioHookInstalled = false;
let connectTapInstalled = false;
let gestureListenersAttached = false;
let activeLoadPromise: Promise<SoundCraftLoadResult> | null = null;
let loadedManifest: SoundCraftManifest | null = null;
let isInitialized = false;
let attachedResizeObserver: ResizeObserver | null = null;
let attachedTargetEl: HTMLElement | null = null;
let pendingResizeRafId: number | null = null;
let cachedHostEl: HTMLDivElement | null = null;
let cachedCanvasEl: HTMLCanvasElement | null = null;

function ensureAnalyserForContext(ctx: AudioContext): AnalyserNode {
  let analyser = contextAnalysers.get(ctx);
  if (!analyser) {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.8;
    contextAnalysers.set(ctx, analyser);
  }
  activeSoundCraftAnalyser = analyser;
  return analyser;
}

function installDestinationAnalyserTap(): void {
  if (typeof window === 'undefined' || connectTapInstalled || typeof AudioNode === 'undefined') {
    return;
  }
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (
    this: AudioNode,
    destinationNode: AudioNode | AudioParam,
    outputIndex?: number,
    inputIndex?: number,
  ): AudioNode | void {
    const result = (origConnect as (...args: unknown[]) => AudioNode | void).apply(this, [
      destinationNode,
      ...(outputIndex !== undefined ? [outputIndex] : []),
      ...(inputIndex !== undefined ? [inputIndex] : []),
    ]);

    try {
      const ctx = this.context as AudioContext | undefined;
      if (
        ctx &&
        capturedContexts.includes(ctx) &&
        destinationNode === ctx.destination &&
        this !== contextAnalysers.get(ctx)
      ) {
        const analyser = ensureAnalyserForContext(ctx);
        (origConnect as (dest: AudioNode) => AudioNode).call(this, analyser);
      }
    } catch {
      // Never interfere with WebAudio graph routing if tapping fails
    }

    return result;
  } as typeof AudioNode.prototype.connect;
  connectTapInstalled = true;
}

/**
 * Returns the live AnalyserNode tapped onto SoundCraft's AudioContext output, if available.
 */
export function getSoundCraftAnalyserNode(): AnalyserNode | null {
  if (activeSoundCraftAnalyser) return activeSoundCraftAnalyser;
  for (let i = capturedContexts.length - 1; i >= 0; i -= 1) {
    const ctx = capturedContexts[i];
    if (ctx.state !== 'closed') {
      return ensureAnalyserForContext(ctx);
    }
  }
  return null;
}

function handleUserGestureResume(): void {
  for (const ctx of capturedContexts) {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore autoplay rejection on non-activation gestures
      });
    }
  }
}

/**
 * Installs the AudioContext wrapper BEFORE SoundCraft WASM instantiates so cpal's
 * startup output AudioContext is captured and resumed on the first user gesture.
 */
export function installAudioContextResumeHook(): void {
  if (typeof window === 'undefined') return;

  installDestinationAnalyserTap();

  if (!audioHookInstalled) {
    const OrigAudioContext = window.AudioContext || window.webkitAudioContext;
    if (OrigAudioContext) {
      const WrappedAudioContext = function (
        this: AudioContext,
        options?: AudioContextOptions,
      ): AudioContext {
        const ctx = new OrigAudioContext(options);
        capturedContexts.push(ctx);
        ensureAnalyserForContext(ctx);
        return ctx;
      } as unknown as typeof AudioContext;

      WrappedAudioContext.prototype = OrigAudioContext.prototype;
      Object.setPrototypeOf(WrappedAudioContext, OrigAudioContext);

      window.AudioContext = WrappedAudioContext;
      if (window.webkitAudioContext) {
        window.webkitAudioContext = WrappedAudioContext;
      }
      audioHookInstalled = true;
    }
  }

  if (!gestureListenersAttached) {
    for (const ev of GESTURE_EVENTS) {
      window.addEventListener(ev, handleUserGestureResume, { capture: true, passive: true });
    }
    gestureListenersAttached = true;
  }
}

export function detachAudioGestureListeners(): void {
  if (typeof window === 'undefined' || !gestureListenersAttached) return;
  for (const ev of GESTURE_EVENTS) {
    window.removeEventListener(ev, handleUserGestureResume, { capture: true });
  }
  gestureListenersAttached = false;
}

export async function resumeSoundCraftAudio(): Promise<AudioContextState[]> {
  const states: AudioContextState[] = [];
  for (const ctx of capturedContexts) {
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore if called outside a user gesture
      }
    }
    states.push(ctx.state);
  }
  return states;
}

export async function suspendSoundCraftAudio(): Promise<void> {
  for (const ctx of capturedContexts) {
    if (ctx.state === 'running') {
      try {
        await ctx.suspend();
      } catch {
        // Ignore already-closed contexts
      }
    }
  }
}

export function getSoundCraftAudioState(): {
  hookInstalled: boolean;
  contextCount: number;
  states: AudioContextState[];
} {
  return {
    hookInstalled: audioHookInstalled,
    contextCount: capturedContexts.length,
    states: capturedContexts.map((c) => c.state),
  };
}

function applyHeadlessHostStyles(host: HTMLDivElement): void {
  host.setAttribute('data-soundcraft-host', 'headless');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    inset: 'auto',
    left: '-10000px',
    top: '-10000px',
    width: '640px',
    height: '360px',
    opacity: '0',
    pointerEvents: 'none',
    overflow: 'hidden',
    zIndex: '-1',
  });
}

function ensureHeadlessHost(): { host: HTMLDivElement; canvas: HTMLCanvasElement } {
  let host =
    cachedHostEl ?? (document.getElementById(HOST_ID) as HTMLDivElement | null);
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    applyHeadlessHostStyles(host);
    document.body.appendChild(host);
  } else if (!host.isConnected) {
    applyHeadlessHostStyles(host);
    document.body.appendChild(host);
  }
  cachedHostEl = host;

  let canvas =
    cachedCanvasEl ?? (document.getElementById(CANVAS_ID) as HTMLCanvasElement | null);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = CANVAS_ID;
    canvas.width = 640;
    canvas.height = 360;
    Object.assign(canvas.style, {
      width: '100%',
      height: '100%',
      display: 'block',
    });
    host.appendChild(canvas);
  } else if (canvas.parentElement !== host) {
    host.appendChild(canvas);
  }
  cachedCanvasEl = canvas;

  return { host, canvas };
}

function syncAttachedCanvasSize(target: HTMLElement, canvas: HTMLCanvasElement): void {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cssW = Math.max(1, target.clientWidth);
  const cssH = Math.max(1, target.clientHeight);
  const pixelW = Math.max(1, Math.round(cssW * dpr));
  const pixelH = Math.max(1, Math.round(cssH * dpr));

  if (canvas.width !== pixelW) {
    canvas.width = pixelW;
  }
  if (canvas.height !== pixelH) {
    canvas.height = pixelH;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('resize'));
  }
}

/**
 * Moves `#soundcraft_headless_host` and its `<canvas id="soundcraft_canvas">` into a visible
 * stage container, keeps its pixel dimensions synced via ResizeObserver, and triggers a window
 * resize so `eframe::WebRunner` repaints cleanly at full size.
 */
export function attachSoundCraftCanvas(target: HTMLElement): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (attachedResizeObserver) {
    attachedResizeObserver.disconnect();
    attachedResizeObserver = null;
  }
  if (pendingResizeRafId !== null) {
    window.cancelAnimationFrame(pendingResizeRafId);
    pendingResizeRafId = null;
  }

  const { host, canvas } = ensureHeadlessHost();
  attachedTargetEl = target;

  if (host.parentElement !== target) {
    target.appendChild(host);
  }

  host.setAttribute('data-soundcraft-host', 'attached');
  host.removeAttribute('aria-hidden');
  Object.assign(host.style, {
    position: 'relative',
    inset: '0',
    left: '0',
    top: '0',
    width: '100%',
    height: '100%',
    opacity: '1',
    pointerEvents: 'auto',
    display: 'block',
    overflow: 'hidden',
    zIndex: '1',
  });

  Object.assign(canvas.style, {
    width: '100%',
    height: '100%',
    display: 'block',
  });

  syncAttachedCanvasSize(target, canvas);
  pendingResizeRafId = window.requestAnimationFrame(() => {
    pendingResizeRafId = null;
    if (attachedTargetEl === target) {
      syncAttachedCanvasSize(target, canvas);
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    attachedResizeObserver = new ResizeObserver(() => {
      if (attachedTargetEl === target) {
        syncAttachedCanvasSize(target, canvas);
      }
    });
    attachedResizeObserver.observe(target);
  }
}

/**
 * Detaches `#soundcraft_headless_host` from the visible stage back to `document.body`
 * with hidden offscreen styles and disconnects the ResizeObserver.
 */
export function detachSoundCraftCanvas(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (attachedResizeObserver) {
    attachedResizeObserver.disconnect();
    attachedResizeObserver = null;
  }
  if (pendingResizeRafId !== null) {
    window.cancelAnimationFrame(pendingResizeRafId);
    pendingResizeRafId = null;
  }
  attachedTargetEl = null;

  const host =
    cachedHostEl ?? (document.getElementById(HOST_ID) as HTMLDivElement | null);
  if (!host) return;
  cachedHostEl = host;

  applyHeadlessHostStyles(host);
  if (host.parentElement !== document.body) {
    document.body.appendChild(host);
  }
}

async function waitForSoundCraftApi(timeoutMs = 12000): Promise<SoundCraftPageApi | null> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const api = window.soundcraft;
    if (
      api &&
      typeof api.docInspect === 'function' &&
      typeof api.execute === 'function'
    ) {
      return api;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 60));
  }
  return null;
}

export async function fetchSoundCraftManifest(): Promise<SoundCraftManifest> {
  const res = await fetch(MANIFEST_URL, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Failed to fetch SoundCraft manifest (${res.status})`);
  }
  const manifest = (await res.json()) as SoundCraftManifest;
  if (!manifest.jsEntry || !manifest.wasmEntry) {
    throw new Error('Invalid SoundCraft manifest: missing jsEntry or wasmEntry');
  }
  loadedManifest = manifest;
  return manifest;
}

export function getLoadedSoundCraftManifest(): SoundCraftManifest | null {
  return loadedManifest;
}

export interface SoundCraftLoadOptions {
  onProgress?: (label: string, percent: number | null) => void;
}

/**
 * Forwards a local File (e.g. `.scraftz` or `.wav`) onto SoundCraft's headless canvas
 * via a synthetic drop event so SoundCraft's WebShell reads it as bytes without server uploads.
 */
export function forwardFileToSoundCraftCanvas(file: File): boolean {
  if (typeof document === 'undefined' || typeof DataTransfer === 'undefined') return false;
  const canvas = document.getElementById(CANVAS_ID);
  if (!canvas) return false;
  try {
    const dt = new DataTransfer();
    dt.items.add(file);
    const dropEv = new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer: dt,
    });
    canvas.dispatchEvent(dropEv);
    return true;
  } catch {
    return false;
  }
}

async function fetchWasmWithProgress(
  wasmUrl: string,
  expectedBytes: number | undefined,
  onProgress?: (label: string, percent: number | null) => void,
): Promise<ArrayBuffer> {
  onProgress?.('Fetching WASM…', 0);
  const res = await fetch(wasmUrl, { cache: 'default' });
  if (!res.ok) {
    throw new Error(`Failed to fetch SoundCraft WASM (${res.status})`);
  }

  const headerLen = Number(res.headers.get('content-length') || 0);
  const totalBytes = headerLen > 0 ? headerLen : (expectedBytes ?? 0);
  const reader = res.body?.getReader();
  if (!reader) {
    const buf = await res.arrayBuffer();
    onProgress?.('Compiling WASM…', 95);
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let received = 0;
  let lastEmit = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      const now = performance.now();
      if (now - lastEmit >= 90) {
        lastEmit = now;
        if (totalBytes > 0) {
          const pct = Math.min(94, Math.round((received / totalBytes) * 94));
          onProgress?.(`Loading WASM ${pct}%`, pct);
        } else {
          const mb = (received / (1024 * 1024)).toFixed(1);
          onProgress?.(`Loading WASM ${mb} MB`, null);
        }
      }
    }
  }

  onProgress?.('Initializing WASM…', 96);
  const merged = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged.buffer;
}

/**
 * Lazy-loads the SoundCraft WASM runtime on `/audio` without forcing egui chrome onto the page.
 * Returns `{ status: 'ready', api }` when `window.soundcraft` is live, or `{ status: 'fallback' }`
 * so the existing Fast React UI remains fully functional if WebGPU/WebGL2/WASM is unavailable.
 */
export function loadSoundCraftWasm(options?: SoundCraftLoadOptions): Promise<SoundCraftLoadResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve({
      status: 'fallback',
      api: null,
      manifest: null,
      reason: 'Not running in a browser environment',
    });
  }

  if (isInitialized && window.soundcraft && typeof window.soundcraft.docInspect === 'function') {
    installAudioContextResumeHook();
    return Promise.resolve({
      status: 'ready',
      api: window.soundcraft,
      manifest: loadedManifest,
    });
  }

  if (activeLoadPromise) {
    return activeLoadPromise;
  }

  activeLoadPromise = (async (): Promise<SoundCraftLoadResult> => {
    try {
      installAudioContextResumeHook();
      const manifest = await fetchSoundCraftManifest();
      ensureHeadlessHost();

      const jsModule = (await import(/* @vite-ignore */ manifest.jsEntry)) as {
        default?: (input?: unknown) => Promise<unknown>;
      };
      if (typeof jsModule.default !== 'function') {
        throw new Error('SoundCraft JS glue does not export a default init function');
      }

      const wasmFileEntry = manifest.files.find((f) => f.url === manifest.wasmEntry);
      const wasmBuffer = await fetchWasmWithProgress(
        manifest.wasmEntry,
        wasmFileEntry?.bytes,
        options?.onProgress,
      );
      await jsModule.default({ module_or_path: wasmBuffer });

      const api = await waitForSoundCraftApi(12000);
      if (!api) {
        return {
          status: 'fallback',
          api: null,
          manifest,
          reason: 'Timed out waiting for window.soundcraft API (WebGPU/WebGL2 may be unavailable)',
        };
      }

      isInitialized = true;
      return {
        status: 'ready',
        api,
        manifest,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return {
        status: 'fallback',
        api: null,
        manifest: loadedManifest,
        reason,
      };
    } finally {
      activeLoadPromise = null;
    }
  })();

  return activeLoadPromise;
}

/**
 * Cleanly executes a SoundCraft command via `window.soundcraft.execute(...)`.
 */
export async function executeSoundCraftCommand(
  command: string,
  params?: Record<string, unknown>,
): Promise<SoundCraftControlResponse> {
  const api = window.soundcraft;
  if (!api || typeof api.execute !== 'function') {
    return { ok: false, error: 'SoundCraft WASM engine is not ready' };
  }
  void resumeSoundCraftAudio();
  return api.execute(command, params);
}

/**
 * Inspects the active SoundCraft document state via `window.soundcraft.docInspect()`.
 */
export async function inspectSoundCraftDocument(
  params?: Record<string, unknown>,
): Promise<SoundCraftControlResponse> {
  const api = window.soundcraft;
  if (!api || typeof api.docInspect !== 'function') {
    return { ok: false, error: 'SoundCraft WASM engine is not ready' };
  }
  return api.docInspect(params);
}

/**
 * File import/export helpers wired to SoundCraft's browser dialog & download hooks.
 */
export function openSoundCraftSessionDialog(): Promise<SoundCraftControlResponse> {
  return executeSoundCraftCommand('session.open');
}

export function importSoundCraftAudioDialog(): Promise<SoundCraftControlResponse> {
  return executeSoundCraftCommand('file.import_audio');
}

export function importSoundCraftMidiDialog(): Promise<SoundCraftControlResponse> {
  return executeSoundCraftCommand('file.import_midi');
}

export function saveSoundCraftSessionBundle(): Promise<SoundCraftControlResponse> {
  return executeSoundCraftCommand('session.save');
}

/**
 * Cleanly tears down listeners and suspends SoundCraft audio when leaving `/audio`.
 * Keeps the offscreen host hidden and inert so navigating away produces zero console errors.
 */
export function unmountSoundCraftRoute(): void {
  detachSoundCraftCanvas();
  detachAudioGestureListeners();
  void suspendSoundCraftAudio();

  const loadingEl = document.getElementById(LOADING_ID);
  if (loadingEl) {
    loadingEl.remove();
  }

  const host = document.getElementById(HOST_ID);
  if (host) {
    host.style.display = 'none';
  }
}

/**
 * Restores the offscreen host container if the user navigates back to `/audio`.
 */
export function remountSoundCraftHostIfLoaded(): void {
  if (!isInitialized) return;
  installAudioContextResumeHook();
  const host = document.getElementById(HOST_ID);
  if (host) {
    host.style.display = 'block';
  }
}
