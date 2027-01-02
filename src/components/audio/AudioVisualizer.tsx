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
  /** Layout variant: 'aurora-dock' for Hybrid bottom dock, 'default' for compact React strip. */
  variant?: 'default' | 'aurora-dock';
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
  variant = 'default',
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
    const DEPTH_ROWS = 10;
    const BAR_COLS = 36;
    const spectrumHistory: Float32Array[] = Array.from(
      { length: DEPTH_ROWS },
      () => new Float32Array(BAR_COLS),
    );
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

    const drawAuroraDock = (now: number, live: boolean) => {
      const { w, h, dpr } = resizeCanvas();
      ctx.save();

      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#0f1217');
      bgGrad.addColorStop(1, '#0a0d12');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      const { node, source } = resolveAnalyser();
      const audioRunning =
        live && node !== null && (node.context as AudioContext | undefined)?.state !== 'suspended';

      let peak = 0;
      let rmsSum = 0;
      let hasSignal = false;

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
        hasSignal = peak > 0.002;
      }

      for (let r = DEPTH_ROWS - 1; r > 0; r -= 1) {
        spectrumHistory[r].set(spectrumHistory[r - 1]);
      }

      const frontRow = spectrumHistory[0];
      const t = now * 0.0014;
      for (let c = 0; c < BAR_COLS; c += 1) {
        if (hasSignal && node) {
          const binStart = Math.floor((c / BAR_COLS) * 260);
          const binEnd = Math.max(binStart + 1, Math.floor(((c + 1) / BAR_COLS) * 260));
          let sum = 0;
          for (let b = binStart; b < binEnd; b += 1) sum += freqData[b] || 0;
          const norm = sum / ((binEnd - binStart) * 255);
          frontRow[c] = frontRow[c] * 0.35 + norm * 0.65;
        } else {
          const normX = c / (BAR_COLS - 1);
          const bell1 = Math.exp(-Math.pow((normX - 0.32) / 0.16, 2)) * 0.56;
          const bell2 = Math.exp(-Math.pow((normX - 0.66) / 0.22, 2)) * 0.32;
          const ripple = 0.06 * Math.sin(c * 0.55 + t) + 0.04 * Math.cos(c * 0.25 - t * 0.7);
          const idleVal = Math.max(0.05, Math.min(0.72, bell1 + bell2 + ripple));
          frontRow[c] = idleVal;
          for (let r = 1; r < DEPTH_ROWS; r += 1) {
            const decay = 1 - r * 0.055;
            const shift = Math.sin(c * 0.48 + r * 0.35 + t * 0.6) * 0.04;
            spectrumHistory[r][c] = Math.max(0.04, (bell1 + bell2) * decay + shift);
          }
        }
      }

      const splitX = Math.round(w * 0.65);
      const meterAreaW = Math.round(38 * dpr);
      const specW = Math.max(40, splitX - meterAreaW - 8 * dpr);
      const floorY = h - 10 * dpr;
      const horizonY = Math.round(h * 0.22);

      // 1. LEFT (~65%): 3D Perspective Emerald/Cyan Bar Spectrum Analyzer
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX - meterAreaW, h);
      ctx.clip();

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.06)';
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      for (let r = 0; r <= 5; r += 1) {
        const z = r / 5;
        const y = horizonY + (floorY - horizonY) * Math.pow(z, 1.35);
        ctx.beginPath();
        ctx.moveTo(8 * dpr, y);
        ctx.lineTo(specW + 4 * dpr, y);
        ctx.stroke();
      }

      const padLeft = 14 * dpr;
      const baseSpanW = specW - padLeft;
      for (let r = DEPTH_ROWS - 1; r >= 0; r -= 1) {
        const depthT = r / (DEPTH_ROWS - 1);
        const perspScale = 1 - depthT * 0.32;
        const rowY = floorY - depthT * (floorY - horizonY) * 0.62;
        const rowSpanW = baseSpanW * perspScale;
        const rowOffsetX = padLeft + (baseSpanW - rowSpanW) * 0.56;
        const cellW = rowSpanW / BAR_COLS;
        const barW = Math.max(2 * dpr, cellW * 0.76);
        const maxBarH = h * 0.56 * perspScale;
        const rowAlpha = 0.22 + (1 - depthT) * 0.74;

        for (let c = 0; c < BAR_COLS; c += 1) {
          const val = spectrumHistory[r][c];
          const barH = Math.max(2 * dpr, val * maxBarH);
          const x = rowOffsetX + c * cellW;
          const y = rowY - barH;

          const colRatio = c / (BAR_COLS - 1);
          const isEmeraldPeak = val > 0.42 || (colRatio > 0.2 && colRatio < 0.48 && val > 0.26);

          const barGrad = ctx.createLinearGradient(x, y, x, rowY);
          if (isEmeraldPeak) {
            barGrad.addColorStop(0, `rgba(74, 222, 128, ${rowAlpha.toFixed(2)})`);
            barGrad.addColorStop(0.55, `rgba(20, 184, 166, ${(rowAlpha * 0.85).toFixed(2)})`);
            barGrad.addColorStop(1, `rgba(8, 145, 178, ${(rowAlpha * 0.55).toFixed(2)})`);
          } else {
            barGrad.addColorStop(0, `rgba(56, 189, 248, ${(rowAlpha * 0.88).toFixed(2)})`);
            barGrad.addColorStop(0.6, `rgba(14, 165, 233, ${(rowAlpha * 0.65).toFixed(2)})`);
            barGrad.addColorStop(1, `rgba(15, 23, 42, ${(rowAlpha * 0.55).toFixed(2)})`);
          }

          ctx.fillStyle = barGrad;
          ctx.fillRect(x, y, barW, barH);

          const capH = Math.max(1.5 * dpr, 2.4 * dpr * perspScale);
          ctx.fillStyle = isEmeraldPeak
            ? `rgba(167, 243, 208, ${(rowAlpha * 0.92).toFixed(2)})`
            : `rgba(125, 211, 252, ${(rowAlpha * 0.78).toFixed(2)})`;
          ctx.fillRect(x, y, barW, capH);
        }
      }

      const floorGlow = ctx.createRadialGradient(
        padLeft + baseSpanW * 0.35,
        floorY,
        4 * dpr,
        padLeft + baseSpanW * 0.35,
        floorY,
        baseSpanW * 0.45,
      );
      floorGlow.addColorStop(0, 'rgba(16, 185, 129, 0.16)');
      floorGlow.addColorStop(0.55, 'rgba(34, 211, 238, 0.08)');
      floorGlow.addColorStop(1, 'rgba(15, 18, 23, 0)');
      ctx.fillStyle = floorGlow;
      ctx.fillRect(0, horizonY, splitX - meterAreaW, h - horizonY);
      ctx.restore();

      // 2. Vertical L/R Peak Meter Bar on Right Edge of Left Pane
      const meterTop = Math.round(34 * dpr);
      const meterBottom = Math.round(h - 14 * dpr);
      const meterH = Math.max(24 * dpr, meterBottom - meterTop);
      const meterColW = Math.round(6.5 * dpr);
      const meterGap = Math.round(4 * dpr);
      const meterX = splitX - meterAreaW + Math.round(10 * dpr);

      const levelL = hasSignal ? Math.min(1, peak * 1.15) : 0.62 + 0.06 * Math.sin(t * 2.1);
      const levelR = hasSignal ? Math.min(1, peak * 1.02) : 0.56 + 0.06 * Math.cos(t * 1.9);

      const meterGrad = ctx.createLinearGradient(0, meterBottom, 0, meterTop);
      meterGrad.addColorStop(0, '#0284c7');
      meterGrad.addColorStop(0.35, '#22d3ee');
      meterGrad.addColorStop(0.72, '#4ade80');
      meterGrad.addColorStop(0.9, '#facc15');
      meterGrad.addColorStop(1, '#f43f5e');

      [levelL, levelR].forEach((lvl, idx) => {
        const mx = meterX + idx * (meterColW + meterGap);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(mx, meterTop, meterColW, meterH);

        const fillH = Math.max(2 * dpr, Math.round(lvl * meterH));
        ctx.fillStyle = meterGrad;
        ctx.fillRect(mx, meterBottom - fillH, meterColW, fillH);

        const peakY = meterBottom - Math.min(meterH - 2 * dpr, fillH + 4 * dpr);
        ctx.fillStyle = 'rgba(248, 113, 113, 0.9)';
        ctx.fillRect(mx, peakY, meterColW, Math.max(1.5 * dpr, 2 * dpr));
      });

      // Vertical pane divider between Left (65%) and Right (35%)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(splitX + 0.5, 0);
      ctx.lineTo(splitX + 0.5, h);
      ctx.stroke();

      // 3. RIGHT (~35%): Top Stereo Waveform + Bottom Split Vectorscope & Oscilloscope
      const rightX = splitX + 1;
      const rightW = Math.max(20, w - rightX);
      const midY = Math.round(h * 0.48);

      ctx.beginPath();
      ctx.moveTo(rightX, midY + 0.5);
      ctx.lineTo(w, midY + 0.5);
      ctx.stroke();

      // 3a. Top: Stereo Waveform Trace
      const waveCenterY = Math.round(midY * 0.5);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      ctx.beginPath();
      ctx.moveTo(rightX + 6 * dpr, waveCenterY);
      ctx.lineTo(w - 6 * dpr, waveCenterY);
      ctx.stroke();

      const waveCols = Math.max(40, Math.floor((rightW - 12 * dpr) / (2.2 * dpr)));
      const waveStep = (rightW - 12 * dpr) / waveCols;
      const waveMaxAmp = midY * 0.42;

      ctx.save();
      ctx.shadowColor = 'rgba(45, 212, 191, 0.55)';
      ctx.shadowBlur = 6 * dpr;
      for (let i = 0; i < waveCols; i += 1) {
        const x = rightX + 6 * dpr + i * waveStep;
        let amp = 0;
        if (hasSignal && node) {
          const sampleIdx = Math.floor((i / waveCols) * Math.min(1024, timeData.length));
          amp = Math.min(1, Math.abs(timeData[sampleIdx] || 0) * 2.4);
        } else {
          const nx = i / (waveCols - 1);
          const env =
            0.35 +
            0.55 *
              Math.abs(Math.sin(nx * 14 + t * 0.7)) *
              Math.exp(-Math.pow((nx - 0.5) * 1.4, 2));
          amp = env * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + t * 1.3)));
        }
        const barHalfH = Math.max(1 * dpr, amp * waveMaxAmp);
        const colGrad = ctx.createLinearGradient(
          x,
          waveCenterY - barHalfH,
          x,
          waveCenterY + barHalfH,
        );
        colGrad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
        colGrad.addColorStop(0.5, 'rgba(94, 234, 212, 0.95)');
        colGrad.addColorStop(1, 'rgba(16, 185, 129, 0.35)');
        ctx.fillStyle = colGrad;
        ctx.fillRect(x, waveCenterY - barHalfH, Math.max(1.2 * dpr, waveStep * 0.65), barHalfH * 2);
      }
      ctx.restore();

      // 3b. Bottom Split Divider (Vectorscope | Oscilloscope)
      const bottomMidX = rightX + Math.round(rightW * 0.5);
      const bottomH = h - midY;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(bottomMidX + 0.5, midY);
      ctx.lineTo(bottomMidX + 0.5, h);
      ctx.stroke();

      // 3c. Bottom-Left: Vectorscope / Lissajous X-Pattern
      const vecCx = rightX + (bottomMidX - rightX) * 0.5;
      const vecCy = midY + bottomH * 0.5;
      const vecR = Math.min(bottomMidX - rightX, bottomH) * 0.38;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      ctx.beginPath();
      ctx.moveTo(vecCx - vecR, vecCy - vecR * 0.7);
      ctx.lineTo(vecCx + vecR, vecCy + vecR * 0.7);
      ctx.moveTo(vecCx + vecR, vecCy - vecR * 0.7);
      ctx.lineTo(vecCx - vecR, vecCy + vecR * 0.7);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#5eead4';
      ctx.shadowColor = 'rgba(34, 211, 238, 0.65)';
      ctx.shadowBlur = 7 * dpr;
      ctx.lineWidth = Math.max(1.2, dpr * 1.1);
      ctx.beginPath();
      const vecPts = 96;
      for (let i = 0; i < vecPts; i += 1) {
        const phase = (i / (vecPts - 1)) * Math.PI * 2;
        let lx = 0;
        let ly = 0;
        if (hasSignal && node) {
          const s0 = timeData[(i * 4) % 1024] || 0;
          const s1 = timeData[(i * 4 + 12) % 1024] || 0;
          lx = (s0 - s1) * vecR * 1.8;
          ly = (s0 + s1) * vecR * 1.3;
        } else {
          const lissX = Math.sin(phase * 2 + t * 0.8);
          const lissY = Math.sin(phase * 3 + 0.4) * 0.68;
          lx = lissX * vecR * 0.9;
          ly = lissY * vecR * 0.85;
        }
        const px = vecCx + lx;
        const py = vecCy + ly;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // 3d. Bottom-Right: Dual-Trace Oscilloscope
      const oscX = bottomMidX + 8 * dpr;
      const oscW = Math.max(20, w - oscX - 8 * dpr);
      const oscCy = midY + bottomH * 0.5;
      const oscAmp = bottomH * 0.34;

      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      const oscPts = 80;
      for (let i = 0; i < oscPts; i += 1) {
        const nx = i / (oscPts - 1);
        const px = oscX + nx * oscW;
        const v = hasSignal
          ? (timeData[Math.floor(nx * 512) + 64] || 0) * 1.2
          : Math.sin(nx * Math.PI * 6 - t * 2.2) * 0.45 * Math.sin(nx * Math.PI);
        const py = oscCy + v * oscAmp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.strokeStyle = '#5eead4';
      ctx.shadowColor = 'rgba(45, 212, 191, 0.65)';
      ctx.shadowBlur = 6 * dpr;
      ctx.lineWidth = Math.max(1.3, dpr * 1.2);
      ctx.beginPath();
      for (let i = 0; i < oscPts; i += 1) {
        const nx = i / (oscPts - 1);
        const px = oscX + nx * oscW;
        const v = hasSignal
          ? (timeData[Math.floor(nx * 512)] || 0) * 1.4
          : (Math.sin(nx * Math.PI * 8 + t * 2.6) * 0.55 +
              Math.cos(nx * Math.PI * 3 - t * 1.1) * 0.25) *
            (0.35 + 0.65 * Math.sin(nx * Math.PI));
        const py = oscCy + v * oscAmp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      ctx.restore();

      if (now - lastHudUpdate >= 120) {
        lastHudUpdate = now;
        const rms = Math.sqrt(rmsSum / Math.max(1, timeData.length));
        const peakDb = hasSignal ? Math.round(linearToDb(peak) * 10) / 10 : -60;
        const lufs = hasSignal
          ? Math.round(Math.max(-60, Math.min(0, linearToDb(rms) - 0.691)) * 10) / 10
          : -60;
        setReadout({ peakDb, lufs, source });
      }
    };

    const drawDefaultStrip = (now: number, live: boolean) => {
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

    const drawFrame = variant === 'aurora-dock' ? drawAuroraDock : drawDefaultStrip;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        drawFrame(performance.now(), isPlaying);
      });
      ro.observe(canvas);
    }

    if (!isPlaying) {
      animActiveRef.current = false;
      drawFrame(performance.now(), false);
      setReadout((prev) =>
        prev.peakDb === -60 && prev.lufs === -60
          ? prev
          : { peakDb: -60, lufs: -60, source: preferSoundCraft ? 'SoundCraft WASM' : 'React WebAudio' },
      );
      return () => {
        ro?.disconnect();
      };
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
      ro?.disconnect();
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [isPlaying, preferSoundCraft, getFallbackAnalyser, preset, variant]);

  if (variant === 'aurora-dock') {
    return (
      <section
        id="audio-visualizer-panel"
        className="audio-aurora-dock"
        data-animating={isPlaying ? 'true' : 'false'}
        data-preset={presetId}
        aria-label="Aurora Scope Audio Visualizer"
      >
        <div className="audio-aurora-dock-hud">
          <span className="audio-aurora-dock-title">AURORA SCOPE</span>
          <div className="audio-aurora-dock-pills mono" aria-live="off">
            <span className="audio-aurora-pill">
              PEAK{' '}
              <strong>
                {readout.peakDb <= -59.5 ? '-∞ dB' : `${readout.peakDb.toFixed(1)} dB`}
              </strong>
            </span>
            <span className="audio-aurora-pill">
              LUFS{' '}
              <strong>
                {readout.lufs <= -59.5 ? '-∞' : readout.lufs.toFixed(1)}
              </strong>
            </span>
          </div>
        </div>
        <canvas ref={canvasRef} className="audio-aurora-dock-canvas" />
      </section>
    );
  }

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
