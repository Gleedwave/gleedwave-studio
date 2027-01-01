import { useEffect, useMemo, useRef, useState } from 'react';
import { getSoundCraftAnalyserNode } from '../../lib/soundcraftWasm';

export type VisualizerPresetId =
  | 'midnight-ember'
  | 'cyan-pulse'
  | 'studio-mono'
  | 'neon-wave'
  | 'aurora-emerald';

interface VisualizerPreset {
  id: VisualizerPresetId;
  name: string;
  bgTop: string;
  bgBottom: string;
  auroraStart: string;
  auroraMid: string;
  auroraEnd: string;
  waveStroke: string;
  peakColor: string;
  gridColor: string;
}

export const VISUALIZER_PRESETS: readonly VisualizerPreset[] = [
  {
    id: 'midnight-ember',
    name: 'Midnight Ember',
    bgTop: '#0d0d0d',
    bgBottom: '#171111',
    auroraStart: '#f97316',
    auroraMid: '#f43f5e',
    auroraEnd: '#a855f7',
    waveStroke: '#fde68a',
    peakColor: '#fb923c',
    gridColor: 'rgba(251, 146, 60, 0.08)',
  },
  {
    id: 'cyan-pulse',
    name: 'Cyan Pulse',
    bgTop: '#0d0d0d',
    bgBottom: '#0f161b',
    auroraStart: '#22d3ee',
    auroraMid: '#06b6d4',
    auroraEnd: '#6366f1',
    waveStroke: '#a5f3fc',
    peakColor: '#22d3ee',
    gridColor: 'rgba(34, 211, 238, 0.08)',
  },
  {
    id: 'studio-mono',
    name: 'Studio Mono',
    bgTop: '#0d0d0d',
    bgBottom: '#171717',
    auroraStart: '#e2e8f0',
    auroraMid: '#94a3b8',
    auroraEnd: '#475569',
    waveStroke: '#f8fafc',
    peakColor: '#cbd5e1',
    gridColor: 'rgba(226, 232, 240, 0.07)',
  },
  {
    id: 'neon-wave',
    name: 'Neon Wave',
    bgTop: '#0d0d0d',
    bgBottom: '#150f1d',
    auroraStart: '#ec4899',
    auroraMid: '#8b5cf6',
    auroraEnd: '#22d3ee',
    waveStroke: '#f5d0fe',
    peakColor: '#e879f9',
    gridColor: 'rgba(139, 92, 246, 0.09)',
  },
  {
    id: 'aurora-emerald',
    name: 'Aurora Emerald',
    bgTop: '#0d0d0d',
    bgBottom: '#0e1714',
    auroraStart: '#10b981',
    auroraMid: '#14b8a6',
    auroraEnd: '#38bdf8',
    waveStroke: '#a7f3d0',
    peakColor: '#34d399',
    gridColor: 'rgba(16, 185, 129, 0.08)',
  },
] as const;

export interface AudioVisualizerProps {
  /** Whether playback is active; render loop automatically pauses when false. */
  isPlaying: boolean;
  /** Prefer SoundCraft's tapped AudioContext AnalyserNode when in WASM mode. */
  preferSoundCraft: boolean;
  /** Fallback AnalyserNode from the React WebAudio bus when in Fast React UI mode. */
  getFallbackAnalyser?: () => AnalyserNode | null;
  /** Optional collapsed state for compact bar rendering. */
  compact?: boolean;
  /** Optional controlled color scene preset ID (persisted via IndexedDB). */
  presetId?: VisualizerPresetId;
  /** Optional callback when the user selects a color scene preset. */
  onChangePreset?: (presetId: VisualizerPresetId) => void;
}

function linearToDb(amp: number): number {
  if (amp <= 1e-6) return -60;
  return Math.max(-60, Math.min(0, 20 * Math.log10(amp)));
}

export function AudioVisualizer({
  isPlaying,
  preferSoundCraft,
  getFallbackAnalyser,
  compact = false,
  presetId: controlledPresetId,
  onChangePreset,
}: AudioVisualizerProps) {
  const [internalPresetId, setInternalPresetId] = useState<VisualizerPresetId>('cyan-pulse');
  const presetId = controlledPresetId ?? internalPresetId;
  const setPresetId = (next: VisualizerPresetId) => {
    setInternalPresetId(next);
    onChangePreset?.(next);
  };
  const [readout, setReadout] = useState<{ peakDb: number; lufs: number; source: string }>({
    peakDb: -60,
    lufs: -60,
    source: 'Idle',
  });

  const preset = useMemo(
    () => VISUALIZER_PRESETS.find((p) => p.id === presetId) ?? VISUALIZER_PRESETS[1],
    [presetId],
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const animActiveRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resolveAnalyser = (): { node: AnalyserNode | null; source: string } => {
      if (preferSoundCraft) {
        const sc = getSoundCraftAnalyserNode();
        if (sc) return { node: sc, source: 'SoundCraft WASM' };
      }
      const fb = getFallbackAnalyser?.() ?? null;
      if (fb) return { node: fb, source: 'React WebAudio' };
      const scFallback = getSoundCraftAnalyserNode();
      if (scFallback) return { node: scFallback, source: 'SoundCraft WASM' };
      return { node: null, source: 'Standby' };
    };

    const freqData = new Uint8Array(1024);
    const timeData = new Float32Array(2048);
    let lastHudUpdate = 0;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return { w, h, dpr };
    };

    const drawFrame = (now: number, live: boolean) => {
      const { w, h, dpr } = resizeCanvas();
      ctx.save();

      // Background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, preset.bgTop);
      bgGrad.addColorStop(1, preset.bgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle studio reference grid
      ctx.strokeStyle = preset.gridColor;
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      for (let i = 1; i <= 3; i += 1) {
        const y = Math.round((h * i) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const { node, source } = resolveAnalyser();
      const audioRunning =
        live && node !== null && (node.context as AudioContext | undefined)?.state !== 'suspended';

      let peak = 0;
      let rmsSum = 0;

      if (audioRunning && node) {
        const bins = Math.min(freqData.length, node.frequencyBinCount);
        node.getByteFrequencyData(freqData.subarray(0, bins));
        const samples = Math.min(timeData.length, node.fftSize);
        node.getFloatTimeDomainData(timeData.subarray(0, samples));

        for (let i = 0; i < samples; i += 1) {
          const v = timeData[i];
          const abs = Math.abs(v);
          if (abs > peak) peak = abs;
          rmsSum += v * v;
        }

        // 1. Aurora-style FFT spectrum ribbon + bars
        const barCount = 48;
        const barWidth = w / barCount;
        const auroraGrad = ctx.createLinearGradient(0, h, w, 0);
        auroraGrad.addColorStop(0, preset.auroraStart);
        auroraGrad.addColorStop(0.5, preset.auroraMid);
        auroraGrad.addColorStop(1, preset.auroraEnd);

        ctx.fillStyle = auroraGrad;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < barCount; i += 1) {
          // Logarithmic frequency bin distribution
          const ratio = i / (barCount - 1);
          const binIdx = Math.min(bins - 1, Math.floor(Math.pow(ratio, 1.85) * (bins * 0.65)));
          const mag = freqData[binIdx] / 255;
          const x = i * barWidth + barWidth * 0.5;
          const y = h - mag * h * 0.86;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();

        // Crisp spectrum bars
        ctx.globalAlpha = 0.72;
        for (let i = 0; i < barCount; i += 1) {
          const ratio = i / (barCount - 1);
          const binIdx = Math.min(bins - 1, Math.floor(Math.pow(ratio, 1.85) * (bins * 0.65)));
          const mag = freqData[binIdx] / 255;
          const barH = Math.max(2 * dpr, mag * h * 0.78);
          const x = i * barWidth + barWidth * 0.18;
          const bw = Math.max(1.5 * dpr, barWidth * 0.64);
          ctx.fillRect(x, h - barH, bw, barH);
        }

        // 2. Real-time waveform overlay
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = preset.waveStroke;
        ctx.lineWidth = Math.max(1.25, 1.5 * dpr);
        ctx.beginPath();
        const step = Math.max(1, Math.floor(samples / 180));
        const midY = h * 0.48;
        const ampY = h * 0.34;
        for (let i = 0, px = 0; i < samples; i += step, px += 1) {
          const x = (px / (samples / step)) * w;
          const y = midY + timeData[i] * ampY;
          if (px === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // 3. Peak & Estimated LUFS micro-bar along bottom edge
        const rms = Math.sqrt(rmsSum / samples);
        const peakDb = linearToDb(peak);
        const lufs = Math.max(-60, Math.min(0, linearToDb(rms) - 0.691));
        const peakNorm = Math.max(0, Math.min(1, (peakDb + 60) / 60));

        ctx.globalAlpha = 0.85;
        ctx.fillStyle = preset.peakColor;
        ctx.fillRect(0, h - 2.5 * dpr, w * peakNorm, 2.5 * dpr);

        if (now - lastHudUpdate >= 120) {
          lastHudUpdate = now;
          setReadout({
            peakDb: Math.round(peakDb * 10) / 10,
            lufs: Math.round(lufs * 10) / 10,
            source,
          });
        }
      } else {
        // Static obsidian flatline when paused/stopped (zero idle CPU burn)
        ctx.globalAlpha = 0.32;
        ctx.strokeStyle = preset.waveStroke;
        ctx.lineWidth = Math.max(1, dpr);
        ctx.beginPath();
        const midY = Math.round(h * 0.5) + 0.5;
        ctx.moveTo(0, midY);
        ctx.lineTo(w, midY);
        ctx.stroke();
      }

      ctx.restore();
    };

    if (!isPlaying) {
      animActiveRef.current = false;
      drawFrame(performance.now(), false);
      setReadout((prev) =>
        prev.peakDb === -60 && prev.lufs === -60
          ? prev
          : { peakDb: -60, lufs: -60, source: preferSoundCraft ? 'SoundCraft WASM' : 'React WebAudio' },
      );
      return;
    }

    let cancelled = false;
    animActiveRef.current = true;

    const loop = (now: number) => {
      if (cancelled) return;
      drawFrame(now, true);
      rafRef.current = window.requestAnimationFrame(loop);
    };
    rafRef.current = window.requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      animActiveRef.current = false;
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [isPlaying, preferSoundCraft, getFallbackAnalyser, preset]);

  return (
    <section
      id="audio-visualizer-panel"
      className={`audio-visualizer-panel ${compact ? 'compact' : ''}`}
      data-animating={isPlaying ? 'true' : 'false'}
      data-preset={presetId}
      aria-label="Live Audio Visualizer"
    >
      <div className="audio-visualizer-header">
        <div className="audio-visualizer-title-group">
          <span className="audio-visualizer-label">Aurora Scope</span>
          <span className="audio-visualizer-source mono">{readout.source}</span>
        </div>

        <div className="audio-visualizer-meters mono" aria-live="off">
          <span>
            PEAK <strong>{readout.peakDb <= -59.5 ? '-∞' : `${readout.peakDb.toFixed(1)} dB`}</strong>
          </span>
          <span>
            LUFS <strong>{readout.lufs <= -59.5 ? '-∞' : `${readout.lufs.toFixed(1)}`}</strong>
          </span>
        </div>

        <div className="audio-visualizer-presets" role="group" aria-label="Visualizer color scene">
          {VISUALIZER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`audio-viz-preset-btn ${presetId === p.id ? 'active' : ''}`}
              onClick={() => setPresetId(p.id)}
              title={p.name}
            >
              <span
                className="audio-viz-preset-swatch"
                style={{
                  background: `linear-gradient(135deg, ${p.auroraStart}, ${p.auroraEnd})`,
                }}
              />
              <span className="audio-viz-preset-name">{p.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="audio-visualizer-canvas-wrap">
        <canvas ref={canvasRef} className="audio-visualizer-canvas" />
      </div>
    </section>
  );
}
