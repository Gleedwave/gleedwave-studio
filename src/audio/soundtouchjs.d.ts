declare module 'soundtouchjs' {
  export interface FifoSampleBuffer {
    readonly frameCount: number;
    putSamples(samples: Float32Array, position?: number, numFrames?: number): void;
    receiveSamples(output: Float32Array, maxFrames?: number): void;
  }

  export class SoundTouch {
    tempo: number;
    pitch: number;
    pitchSemitones: number;
    rate: number;
    readonly inputBuffer: FifoSampleBuffer;
    readonly outputBuffer: FifoSampleBuffer;
    process(): void;
    clear(): void;
  }
}
