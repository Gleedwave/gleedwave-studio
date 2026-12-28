/**
 * Gleedwave AI Voice Cleanup Engine (RNNoise WASM).
 * - Lazily fetches `rnnoise.wasm` (112 KB) from R2 (`https://templates.gleedwave.ai/audio/models/rnnoise.wasm`)
 *   with COEP-safe CORS (`mode: 'cors', credentials: 'omit'`) so `dist/` stays strictly lean.
 * - Runs neural speech denoising inside an `AudioWorkletNode` (`gleedwave-rnnoise-enhancer`)
 *   with real-time `strength` (0..1) and `bypass` (Before/After) parameters.
 * - Also provides `processBufferWithRnnoise()` for non-destructive offline export rendering.
 */

export const RNNOISE_WASM_URL = 'https://templates.gleedwave.ai/audio/models/rnnoise.wasm';
const RNNOISE_FRAME_SIZE = 480;

let cachedWasmModule: WebAssembly.Module | null = null;
let wasmLoadPromise: Promise<WebAssembly.Module | null> | null = null;

interface RnnoiseExports {
  c: WebAssembly.Memory;
  d: () => void; // __wasm_call_ctors
  e: (state: number, model: number) => number; // rnnoise_init
  f: (model: number) => number; // rnnoise_create
  g: (bytes: number) => number; // malloc
  h: (state: number) => void; // rnnoise_destroy
  i: (ptr: number) => void; // free
  j: (state: number, outPtr: number, inPtr: number) => number; // rnnoise_process_frame
}

/**
 * Lazily fetches and compiles `rnnoise.wasm` from R2 once per session.
 */
export async function loadRnnoiseWasmModule(): Promise<WebAssembly.Module | null> {
  if (cachedWasmModule) return cachedWasmModule;
  if (wasmLoadPromise) return wasmLoadPromise;

  wasmLoadPromise = (async () => {
    try {
      const res = await fetch(RNNOISE_WASM_URL, {
        mode: 'cors',
        credentials: 'omit',
      });
      if (!res.ok) {
        throw new Error(`RNNoise WASM fetch failed (${res.status})`);
      }
      const bytes = await res.arrayBuffer();
      const mod = await WebAssembly.compile(bytes);
      cachedWasmModule = mod;
      return mod;
    } catch {
      return null;
    }
  })();

  const mod = await wasmLoadPromise;
  if (!mod) {
    wasmLoadPromise = null;
  }
  return mod;
}

export function isRnnoiseWasmLoaded(): boolean {
  return cachedWasmModule !== null;
}

function instantiateRnnoise(mod: WebAssembly.Module): RnnoiseExports | null {
  try {
    let mem: WebAssembly.Memory | null = null;
    const imports = {
      a: {
        // _emscripten_resize_heap
        a: (requestedSize: number) => {
          if (!mem) return 0;
          const oldBytes = mem.buffer.byteLength;
          if (requestedSize <= oldBytes) return 1;
          const pages = Math.ceil((requestedSize - oldBytes) / 65536);
          try {
            mem.grow(pages);
            return 1;
          } catch {
            return 0;
          }
        },
        // _emscripten_memcpy_big
        b: (dest: number, src: number, num: number) => {
          if (!mem) return;
          new Uint8Array(mem.buffer).copyWithin(dest, src, src + num);
        },
      },
    };
    const instance = new WebAssembly.Instance(mod, imports);
    const exports = instance.exports as unknown as RnnoiseExports;
    mem = exports.c;
    if (typeof exports.d === 'function') {
      exports.d();
    }
    return exports;
  } catch {
    return null;
  }
}

/**
 * Inline COEP-safe AudioWorkletProcessor that runs RNNoise neural denoising in real time.
 */
const RNNOISE_WORKLET_CODE = `
class GleedwaveRnnoiseEnhancerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'strength', defaultValue: 0.75, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'bypass', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.frameSize = 480;
    this.wasm = null;
    this.states = [];
    this.inPtr = 0;
    this.outPtr = 0;
    this.inFifo = [new Float32Array(960), new Float32Array(960)];
    this.outFifo = [new Float32Array(960), new Float32Array(960)];
    this.inFill = 0;
    this.outRead = 0;
    this.outWrite = 0;
    this.envFloor = 0.004;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'init-wasm' && e.data.module) {
        this._initWasm(e.data.module);
      }
    };
  }

  _initWasm(mod) {
    try {
      let mem = null;
      const imports = {
        a: {
          a: (req) => {
            if (!mem) return 0;
            const diff = req - mem.buffer.byteLength;
            if (diff <= 0) return 1;
            try { mem.grow(Math.ceil(diff / 65536)); return 1; } catch { return 0; }
          },
          b: (dest, src, num) => {
            if (!mem) return;
            new Uint8Array(mem.buffer).copyWithin(dest, src, src + num);
          }
        }
      };
      const inst = new WebAssembly.Instance(mod, imports);
      const ex = inst.exports;
      mem = ex.c;
      if (typeof ex.d === 'function') ex.d();
      this.wasm = ex;
      this.states = [ex.f(0), ex.f(0)];
      this.inPtr = ex.g(this.frameSize * 4);
      this.outPtr = ex.g(this.frameSize * 4);
      this.port.postMessage({ type: 'wasm-ready' });
    } catch (err) {
      this.wasm = null;
      this.port.postMessage({ type: 'wasm-error', message: String(err) });
    }
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output || input.length === 0 || output.length === 0) return true;

    const enabled = parameters.enabled[0] > 0.5;
    const bypass = parameters.bypass[0] > 0.5;
    const strength = Math.max(0, Math.min(1, parameters.strength[0]));
    const numCh = Math.min(2, Math.min(input.length, output.length));
    const frames = input[0].length;

    if (!enabled || bypass || strength <= 0.005) {
      for (let ch = 0; ch < output.length; ch++) {
        const src = input[Math.min(ch, input.length - 1)];
        output[ch].set(src);
      }
      return true;
    }

    if (this.wasm && this.states.length >= numCh && this.inPtr && this.outPtr) {
      for (let i = 0; i < frames; i++) {
        for (let ch = 0; ch < numCh; ch++) {
          this.inFifo[ch][this.inFill] = input[ch][i];
        }
        this.inFill++;

        if (this.inFill >= this.frameSize) {
          const heapF32 = new Float32Array(this.wasm.c.buffer);
          const inOff = this.inPtr >> 2;
          const outOff = this.outPtr >> 2;
          for (let ch = 0; ch < numCh; ch++) {
            const fifo = this.inFifo[ch];
            for (let k = 0; k < this.frameSize; k++) {
              heapF32[inOff + k] = fifo[k] * 32767.0;
            }
            this.wasm.j(this.states[ch], this.outPtr, this.inPtr);
            const refreshed = new Float32Array(this.wasm.c.buffer);
            const outBuf = this.outFifo[ch];
            for (let k = 0; k < this.frameSize; k++) {
              const dry = fifo[k];
              const wet = Math.max(-1, Math.min(1, refreshed[outOff + k] / 32767.0));
              outBuf[(this.outWrite + k) % 960] = dry * (1 - strength) + wet * strength;
            }
          }
          this.outWrite = (this.outWrite + this.frameSize) % 960;
          this.inFill = 0;
        }

        const avail = (this.outWrite - this.outRead + 960) % 960;
        if (avail > 0) {
          for (let ch = 0; ch < numCh; ch++) {
            output[ch][i] = this.outFifo[ch][this.outRead];
          }
          this.outRead = (this.outRead + 1) % 960;
        } else {
          for (let ch = 0; ch < numCh; ch++) {
            output[ch][i] = input[ch][i];
          }
        }
      }
      return true;
    }

    // Fallback adaptive noise floor attenuation if WASM not yet loaded
    const thresh = 0.012 * strength;
    for (let i = 0; i < frames; i++) {
      let peak = 0;
      for (let ch = 0; ch < numCh; ch++) {
        const a = Math.abs(input[ch][i]);
        if (a > peak) peak = a;
      }
      this.envFloor = this.envFloor * 0.995 + peak * 0.005;
      const g = this.envFloor < thresh ? 1 - strength * 0.75 : 1.0;
      for (let ch = 0; ch < numCh; ch++) {
        output[ch][i] = input[ch][i] * g;
      }
    }
    return true;
  }
}
registerProcessor('gleedwave-rnnoise-enhancer', GleedwaveRnnoiseEnhancerProcessor);
`;

const registeredRnnoiseContexts = new WeakSet<BaseAudioContext>();

export async function ensureRnnoiseWorklet(ctx: BaseAudioContext): Promise<boolean> {
  if (registeredRnnoiseContexts.has(ctx)) return true;
  if (!('audioWorklet' in ctx) || !ctx.audioWorklet) return false;
  const blobUrl = URL.createObjectURL(
    new Blob([RNNOISE_WORKLET_CODE], { type: 'application/javascript' }),
  );
  try {
    await ctx.audioWorklet.addModule(blobUrl);
    registeredRnnoiseContexts.add(ctx);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * Non-destructive offline RNNoise pass for export rendering (OfflineAudioContext).
 * Returns a new AudioBuffer with neural voice cleanup applied at `strength` (0..1).
 */
export async function processBufferWithRnnoise(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  strength: number,
): Promise<AudioBuffer> {
  const mix = Math.max(0, Math.min(1, strength));
  if (mix <= 0.005) return source;

  const mod = await loadRnnoiseWasmModule();
  if (!mod) return source;

  const wasm = instantiateRnnoise(mod);
  if (!wasm) return source;

  const numCh = source.numberOfChannels;
  const len = source.length;
  const outBuf = ctx.createBuffer(numCh, len, source.sampleRate);
  const inPtr = wasm.g(RNNOISE_FRAME_SIZE * 4);
  const outPtr = wasm.g(RNNOISE_FRAME_SIZE * 4);

  try {
    for (let ch = 0; ch < numCh; ch += 1) {
      const state = wasm.f(0);
      const inData = source.getChannelData(ch);
      const outData = outBuf.getChannelData(ch);
      try {
        for (let pos = 0; pos < len; pos += RNNOISE_FRAME_SIZE) {
          const count = Math.min(RNNOISE_FRAME_SIZE, len - pos);
          const heapIn = new Float32Array(wasm.c.buffer);
          const inOff = inPtr >> 2;
          for (let i = 0; i < RNNOISE_FRAME_SIZE; i += 1) {
            heapIn[inOff + i] = i < count ? inData[pos + i] * 32767.0 : 0;
          }
          wasm.j(state, outPtr, inPtr);
          const heapOut = new Float32Array(wasm.c.buffer);
          const outOff = outPtr >> 2;
          for (let i = 0; i < count; i += 1) {
            const dry = inData[pos + i];
            const wet = Math.max(-1, Math.min(1, heapOut[outOff + i] / 32767.0));
            outData[pos + i] = dry * (1 - mix) + wet * mix;
          }
        }
      } finally {
        wasm.h(state);
      }
    }
  } finally {
    wasm.i(inPtr);
    wasm.i(outPtr);
  }

  return outBuf;
}
