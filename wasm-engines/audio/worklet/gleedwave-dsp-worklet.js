/**
 * Gleedwave Audio — Headless soundcraft-dsp + soundcraft-mix AudioWorkletProcessor.
 *
 * Registers two zero-DOM, COEP-safe Web Audio processors:
 *   - 'gleedwave-dsp-track':  EQ7 -> Compressor -> Saturator -> Chorus -> ModDelay -> Plate Reverb -> Pan/Gain
 *   - 'gleedwave-dsp-master': Maximizer brickwall limiter + ITU-R BS.1770 LUFS / True-Peak meter
 *
 * Receives pre-fetched WASM bytes (from R2 via src/lib/wasmLoader.ts) in `processorOptions.wasmBytes`
 * and instantiates them directly inside AudioWorkletGlobalScope with zero external fetches.
 */

const BLOCK_CAPACITY = 512;

function instantiateSync(wasmBytes) {
  const mod = new WebAssembly.Module(wasmBytes);
  const inst = new WebAssembly.Instance(mod, {});
  return inst.exports;
}

class GleedwaveTrackDspProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.exports = null;
    this.handle = 0;
    this.leftPtr = 0;
    this.rightPtr = 0;
    this.disposed = false;

    const opts = options && options.processorOptions ? options.processorOptions : {};
    if (opts.wasmBytes) {
      try {
        this.exports = instantiateSync(opts.wasmBytes);
        this.handle = this.exports.gw_track_create(sampleRate, BLOCK_CAPACITY);
        this.leftPtr = this.exports.gw_track_left_ptr(this.handle);
        this.rightPtr = this.exports.gw_track_right_ptr(this.handle);
        if (opts.params) {
          this._applyParams(opts.params);
        }
        this.port.postMessage({
          type: 'ready',
          abiVersion: this.exports.gw_dsp_abi_version(),
          pluginCount: this.exports.gw_dsp_plugin_count(),
        });
      } catch (err) {
        this.port.postMessage({
          type: 'error',
          message: err && err.message ? err.message : String(err),
        });
      }
    }

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'params') {
        this._applyParams(msg.params);
      } else if (msg.type === 'reset' && this.exports && this.handle) {
        this.exports.gw_track_reset(this.handle);
      } else if (msg.type === 'dispose') {
        this._dispose();
      }
    };
  }

  _applyParams(p) {
    if (!this.exports || !this.handle || !p) return;
    this.exports.gw_track_set_params(
      this.handle,
      Number(p.eqLowDb) || 0,
      Number(p.eqMidDb) || 0,
      Number(p.eqHighDb) || 0,
      p.compEnabled ? 1 : 0,
      Number(p.compThreshold ?? -18),
      Number(p.compRatio ?? 4),
      Number(p.saturation) || 0,
      Number(p.chorusMix) || 0,
      Number(p.delayMix) || 0,
      Number(p.delayTime ?? 0.25),
      Number(p.reverbMix) || 0,
      Number(p.pan) || 0,
      Number(p.volumeDb) || 0,
    );
  }

  _dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.exports && this.handle) {
      this.exports.gw_track_destroy(this.handle);
      this.handle = 0;
    }
  }

  process(inputs, outputs) {
    if (this.disposed) return false;
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || output[0];
    const frames = outL.length;

    const inL = input && input[0] ? input[0] : null;
    const inR = input && input[1] ? input[1] : inL;

    if (!this.exports || !this.handle || frames > BLOCK_CAPACITY) {
      if (inL) outL.set(inL);
      else outL.fill(0);
      if (output[1]) {
        if (inR) outR.set(inR);
        else outR.fill(0);
      }
      return true;
    }

    const mem = this.exports.memory.buffer;
    const wasmL = new Float32Array(mem, this.leftPtr, frames);
    const wasmR = new Float32Array(mem, this.rightPtr, frames);

    if (inL) wasmL.set(inL);
    else wasmL.fill(0);
    if (inR) wasmR.set(inR);
    else wasmR.fill(0);

    this.exports.gw_track_process(this.handle, frames);

    // Re-read view in case memory grew (process is zero-alloc, defensive guard).
    const postMem = this.exports.memory.buffer;
    outL.set(new Float32Array(postMem, this.leftPtr, frames));
    if (output[1]) {
      outR.set(new Float32Array(postMem, this.rightPtr, frames));
    }
    return true;
  }
}

class GleedwaveMasterDspProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.exports = null;
    this.handle = 0;
    this.leftPtr = 0;
    this.rightPtr = 0;
    this.disposed = false;
    this.meterCounter = 0;

    const opts = options && options.processorOptions ? options.processorOptions : {};
    if (opts.wasmBytes) {
      try {
        this.exports = instantiateSync(opts.wasmBytes);
        this.handle = this.exports.gw_master_create(sampleRate, BLOCK_CAPACITY);
        this.leftPtr = this.exports.gw_master_left_ptr(this.handle);
        this.rightPtr = this.exports.gw_master_right_ptr(this.handle);
        this.exports.gw_master_set_params(
          this.handle,
          Number(opts.volumeDb ?? 0),
          Number(opts.thresholdDb ?? -1.5),
          Number(opts.ceilingDb ?? -0.3),
        );
        this.port.postMessage({
          type: 'ready',
          abiVersion: this.exports.gw_dsp_abi_version(),
          pluginCount: this.exports.gw_dsp_plugin_count(),
          panCenterGain: this.exports.gw_mix_pan_left_gain(0.0),
        });
      } catch (err) {
        this.port.postMessage({
          type: 'error',
          message: err && err.message ? err.message : String(err),
        });
      }
    }

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'params' && this.exports && this.handle) {
        this.exports.gw_master_set_params(
          this.handle,
          Number(msg.volumeDb ?? 0),
          Number(msg.thresholdDb ?? -1.5),
          Number(msg.ceilingDb ?? -0.3),
        );
      } else if (msg.type === 'reset' && this.exports && this.handle) {
        this.exports.gw_master_reset(this.handle);
      } else if (msg.type === 'dispose') {
        this._dispose();
      }
    };
  }

  _dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.exports && this.handle) {
      this.exports.gw_master_destroy(this.handle);
      this.handle = 0;
    }
  }

  process(inputs, outputs) {
    if (this.disposed) return false;
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || output[0];
    const frames = outL.length;

    const inL = input && input[0] ? input[0] : null;
    const inR = input && input[1] ? input[1] : inL;

    if (!this.exports || !this.handle || frames > BLOCK_CAPACITY) {
      if (inL) outL.set(inL);
      else outL.fill(0);
      if (output[1]) {
        if (inR) outR.set(inR);
        else outR.fill(0);
      }
      return true;
    }

    const mem = this.exports.memory.buffer;
    const wasmL = new Float32Array(mem, this.leftPtr, frames);
    const wasmR = new Float32Array(mem, this.rightPtr, frames);

    if (inL) wasmL.set(inL);
    else wasmL.fill(0);
    if (inR) wasmR.set(inR);
    else wasmR.fill(0);

    this.exports.gw_master_process(this.handle, frames);

    const postMem = this.exports.memory.buffer;
    outL.set(new Float32Array(postMem, this.leftPtr, frames));
    if (output[1]) {
      outR.set(new Float32Array(postMem, this.rightPtr, frames));
    }

    // Report LUFS / peak telemetry at ~20 Hz (every 18 x 128-frame quantums at 48 kHz)
    this.meterCounter += 1;
    if (this.meterCounter >= 18) {
      this.meterCounter = 0;
      this.port.postMessage({
        type: 'meter',
        peakLinear: this.exports.gw_master_peak_linear(this.handle),
        momentaryLufs: this.exports.gw_master_momentary_lufs(this.handle),
        shortTermLufs: this.exports.gw_master_short_term_lufs(this.handle),
        truePeakDb: this.exports.gw_master_true_peak_db(this.handle),
        gainReductionDb: this.exports.gw_master_gain_reduction_db(this.handle),
      });
    }

    return true;
  }
}

registerProcessor('gleedwave-dsp-track', GleedwaveTrackDspProcessor);
registerProcessor('gleedwave-dsp-master', GleedwaveMasterDspProcessor);
