/**
 * COEP/COOP-safe AudioWorklet WASM DSP runtime for Gleedwave Audio (/audio).
 *
 * Fetches the headless `gleedwave-audio-dsp` (soundcraft-dsp + soundcraft-mix)
 * WASM bundle from Cloudflare R2 (`https://templates.gleedwave.ai/wasm/audio/v1/`)
 * — with optional same-origin `/wasm-local/audio/v1/` fallback during local Vite dev —
 * and registers the zero-DOM `gleedwave-dsp-track` and `gleedwave-dsp-master`
 * AudioWorkletProcessors without degrading `window.crossOriginIsolated`.
 */

import {
  createCoepSafeScriptBlobUrl,
  fetchWasmBinary,
  fetchWasmEngineManifest,
  type WasmEngineManifest,
} from '../lib/wasmLoader';
import type { TrackFxConfig } from './types';

export interface WasmMasterTelemetry {
  peakLinear: number;
  momentaryLufs: number;
  shortTermLufs: number;
  truePeakDb: number;
  gainReductionDb: number;
}

export interface WasmDspStatus {
  mode: 'idle' | 'loading' | 'wasm-worklet' | 'web-audio-fallback';
  source: 'r2' | 'local' | null;
  abiVersion: number | null;
  pluginCount: number | null;
  wasmBytes: number;
  error: string | null;
}

export interface LoadedAudioWasmBundle {
  wasmBytes: ArrayBuffer;
  workletBlobUrl: string;
  manifest: WasmEngineManifest;
  source: 'r2' | 'local';
}

export interface TrackDspNodeHandle {
  input: AudioNode;
  output: AudioNode;
  isWasm: boolean;
  updateParams: (fx: TrackFxConfig, pan: number, volumeDb: number) => void;
  dispose: () => void;
}

let cachedBundle: LoadedAudioWasmBundle | null = null;
let inflightLoad: Promise<LoadedAudioWasmBundle | null> | null = null;

const registeredContexts = new WeakMap<BaseAudioContext, Promise<boolean>>();

const statusListeners = new Set<(status: WasmDspStatus) => void>();
let currentStatus: WasmDspStatus = {
  mode: 'idle',
  source: null,
  abiVersion: null,
  pluginCount: null,
  wasmBytes: 0,
  error: null,
};

function emitStatus(patch: Partial<WasmDspStatus>): void {
  currentStatus = { ...currentStatus, ...patch };
  for (const fn of statusListeners) {
    try {
      fn(currentStatus);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getAudioWasmDspStatus(): WasmDspStatus {
  return currentStatus;
}

export function subscribeAudioWasmDspStatus(
  listener: (status: WasmDspStatus) => void,
): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

async function fetchLocalDevManifest(signal?: AbortSignal): Promise<WasmEngineManifest> {
  const res = await fetch('/wasm-local/audio/v1/manifest.json', {
    credentials: 'same-origin',
    cache: 'no-cache',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Local dev WASM manifest unavailable (${res.status})`);
  }
  const manifest = (await res.json()) as WasmEngineManifest;
  const rewriteToLocal = (url: string | null): string | null => {
    if (!url) return null;
    const filename = url.split('/').pop();
    return filename ? `/wasm-local/audio/v1/${filename}` : url;
  };
  return {
    ...manifest,
    entry: {
      ...manifest.entry,
      wasmUrl: rewriteToLocal(manifest.entry.wasmUrl),
      jsUrl: rewriteToLocal(manifest.entry.jsUrl),
      workletUrl: rewriteToLocal(manifest.entry.workletUrl),
    },
  };
}

async function loadFromManifest(
  manifest: WasmEngineManifest,
  source: 'r2' | 'local',
  signal?: AbortSignal,
): Promise<LoadedAudioWasmBundle> {
  const { wasmUrl, wasmBytes, wasmSha256, gzipEmbedded, workletUrl } = manifest.entry;
  if (!wasmUrl || !workletUrl) {
    throw new Error('Audio WASM manifest is missing entry.wasmUrl or entry.workletUrl');
  }

  const [binary, workletBlobUrl] = await Promise.all([
    fetchWasmBinary(wasmUrl, {
      gzipEmbedded,
      expectedSha256: wasmSha256,
      totalBytesHint: wasmBytes,
      signal,
    }),
    createCoepSafeScriptBlobUrl(workletUrl, signal),
  ]);

  const copy = new Uint8Array(binary.byteLength);
  copy.set(binary);

  return {
    wasmBytes: copy.buffer,
    workletBlobUrl,
    manifest,
    source,
  };
}

/**
 * Lazily fetches and caches the headless `soundcraft-dsp` + `soundcraft-mix` WASM bundle.
 * Prefers the canonical R2 bucket (`https://templates.gleedwave.ai/wasm/audio/v1/`),
 * falling back cleanly to same-origin `/wasm-local/audio/v1/` in local dev/preview
 * and finally to native Web Audio nodes if neither is reachable.
 */
export async function loadAudioWasmBundle(
  signal?: AbortSignal,
): Promise<LoadedAudioWasmBundle | null> {
  if (cachedBundle) return cachedBundle;
  if (inflightLoad) return inflightLoad;
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    emitStatus({ mode: 'web-audio-fallback', error: 'WebAssembly unavailable' });
    return null;
  }

  emitStatus({ mode: 'loading', error: null });

  inflightLoad = (async () => {
    // 1. Primary: Cloudflare R2 (`https://templates.gleedwave.ai/wasm/audio/v1/` or VITE_WASM_BASE_URL)
    try {
      const manifest = await fetchWasmEngineManifest('audio', 'v1', signal);
      if (manifest.mode === 'headless-worker' && manifest.entry.workletUrl) {
        const bundle = await loadFromManifest(manifest, 'r2', signal);
        cachedBundle = bundle;
        emitStatus({
          source: 'r2',
          wasmBytes: bundle.wasmBytes.byteLength,
          error: null,
        });
        return bundle;
      }
    } catch {
      // Fall through to local dev/preview fallback when R2 is unreachable or unseeded
    }

    // 2. Local dev / preview fallback (served by vite.config.ts with CORP: same-origin)
    try {
      const localManifest = await fetchLocalDevManifest(signal);
      if (localManifest.entry.wasmUrl && localManifest.entry.workletUrl) {
        const bundle = await loadFromManifest(localManifest, 'local', signal);
        cachedBundle = bundle;
        emitStatus({
          source: 'local',
          wasmBytes: bundle.wasmBytes.byteLength,
          error: null,
        });
        return bundle;
      }
    } catch (err) {
      emitStatus({
        mode: 'web-audio-fallback',
        source: null,
        error: err instanceof Error ? err.message : 'WASM audio engine unavailable',
      });
    }

    return null;
  })();

  try {
    return await inflightLoad;
  } finally {
    inflightLoad = null;
  }
}

export function getCachedAudioWasmBundle(): LoadedAudioWasmBundle | null {
  return cachedBundle;
}

/**
 * Registers `gleedwave-dsp-worklet.js` on a given `AudioContext` or `OfflineAudioContext`
 * at most once, using a COEP-safe same-origin Blob URL.
 */
export async function ensureAudioWorkletRegistered(
  ctx: BaseAudioContext,
  bundle: LoadedAudioWasmBundle,
): Promise<boolean> {
  if (!ctx.audioWorklet) return false;

  const existing = registeredContexts.get(ctx);
  if (existing) return existing;

  const promise = (async () => {
    try {
      await ctx.audioWorklet.addModule(bundle.workletBlobUrl);
      return true;
    } catch (err) {
      emitStatus({
        mode: 'web-audio-fallback',
        error: err instanceof Error ? err.message : 'AudioWorklet registration failed',
      });
      return false;
    }
  })();

  registeredContexts.set(ctx, promise);
  return promise;
}

export function createWasmTrackDspNode(
  ctx: BaseAudioContext,
  bundle: LoadedAudioWasmBundle,
  fx: TrackFxConfig,
  pan: number,
  volumeDb: number,
): TrackDspNodeHandle | null {
  if (typeof AudioWorkletNode === 'undefined') return null;

  try {
    const node = new AudioWorkletNode(ctx, 'gleedwave-dsp-track', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
      processorOptions: {
        // Structured-clone a slice so the cached master ArrayBuffer stays reusable
        wasmBytes: bundle.wasmBytes.slice(0),
        params: {
          eqLowDb: fx.eqLowDb,
          eqMidDb: fx.eqMidDb,
          eqHighDb: fx.eqHighDb,
          compEnabled: fx.compEnabled,
          compThreshold: fx.compThreshold,
          compRatio: fx.compRatio,
          saturation: fx.saturation,
          chorusMix: fx.chorusMix,
          delayMix: fx.delayMix,
          delayTime: fx.delayTime,
          reverbMix: fx.reverbMix,
          pan,
          volumeDb,
        },
      },
    });

    node.port.onmessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; abiVersion?: number; pluginCount?: number; message?: string };
      if (msg?.type === 'ready') {
        emitStatus({
          mode: 'wasm-worklet',
          source: bundle.source,
          abiVersion: msg.abiVersion ?? 1,
          pluginCount: msg.pluginCount ?? null,
          wasmBytes: bundle.wasmBytes.byteLength,
          error: null,
        });
      } else if (msg?.type === 'error' && msg.message) {
        emitStatus({ error: msg.message });
      }
    };

    return {
      input: node,
      output: node,
      isWasm: true,
      updateParams: (nextFx, nextPan, nextVolDb) => {
        node.port.postMessage({
          type: 'params',
          params: {
            eqLowDb: nextFx.eqLowDb,
            eqMidDb: nextFx.eqMidDb,
            eqHighDb: nextFx.eqHighDb,
            compEnabled: nextFx.compEnabled,
            compThreshold: nextFx.compThreshold,
            compRatio: nextFx.compRatio,
            saturation: nextFx.saturation,
            chorusMix: nextFx.chorusMix,
            delayMix: nextFx.delayMix,
            delayTime: nextFx.delayTime,
            reverbMix: nextFx.reverbMix,
            pan: nextPan,
            volumeDb: nextVolDb,
          },
        });
      },
      dispose: () => {
        try {
          node.port.postMessage({ type: 'dispose' });
          node.disconnect();
        } catch {
          // Ignore already disconnected worklet node
        }
      },
    };
  } catch {
    return null;
  }
}

export interface MasterDspWorkletHandle {
  node: AudioWorkletNode;
  setParams: (volumeDb: number, thresholdDb?: number, ceilingDb?: number) => void;
  reset: () => void;
  dispose: () => void;
}

export function createWasmMasterDspNode(
  ctx: BaseAudioContext,
  bundle: LoadedAudioWasmBundle,
  volumeDb: number,
  onTelemetry?: (telemetry: WasmMasterTelemetry) => void,
): MasterDspWorkletHandle | null {
  if (typeof AudioWorkletNode === 'undefined') return null;

  try {
    const node = new AudioWorkletNode(ctx, 'gleedwave-dsp-master', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
      processorOptions: {
        wasmBytes: bundle.wasmBytes.slice(0),
        volumeDb,
        thresholdDb: -1.5,
        ceilingDb: -0.3,
      },
    });

    node.port.onmessage = (event: MessageEvent) => {
      const msg = event.data as
        | ({ type: 'meter' } & WasmMasterTelemetry)
        | { type: 'ready'; abiVersion?: number; pluginCount?: number }
        | { type: 'error'; message?: string };

      if (msg?.type === 'ready') {
        emitStatus({
          mode: 'wasm-worklet',
          source: bundle.source,
          abiVersion: msg.abiVersion ?? 1,
          pluginCount: msg.pluginCount ?? null,
          wasmBytes: bundle.wasmBytes.byteLength,
          error: null,
        });
      } else if (msg?.type === 'meter' && onTelemetry) {
        onTelemetry({
          peakLinear: msg.peakLinear,
          momentaryLufs: msg.momentaryLufs,
          shortTermLufs: msg.shortTermLufs,
          truePeakDb: msg.truePeakDb,
          gainReductionDb: msg.gainReductionDb,
        });
      } else if (msg?.type === 'error' && msg.message) {
        emitStatus({ error: msg.message });
      }
    };

    return {
      node,
      setParams: (volDb, thresholdDb = -1.5, ceilingDb = -0.3) => {
        node.port.postMessage({
          type: 'params',
          volumeDb: volDb,
          thresholdDb,
          ceilingDb,
        });
      },
      reset: () => {
        node.port.postMessage({ type: 'reset' });
      },
      dispose: () => {
        try {
          node.port.postMessage({ type: 'dispose' });
          node.disconnect();
        } catch {
          // Ignore already disconnected worklet node
        }
      },
    };
  } catch {
    return null;
  }
}
