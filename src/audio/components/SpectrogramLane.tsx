import { useEffect, useRef, useState } from 'react';
import {
  computeFallbackSpectrogramFromPeaks,
  computeSpectrogramMatrix,
  freqHzToNormY,
  normYToFreqHz,
  spectralMagnitudeToRgb,
} from '../spectralProcessor';
import { createId, type AudioClip, type DawTrack, type SpectralHealRegion } from '../types';
import { getCachedAudioBuffer } from '../webAudioEngine';

interface SpectrogramLaneProps {
  track: DawTrack;
  trackClips: AudioClip[];
  zoomPxPerSec: number;
  timelineWidth: number;
  brushAttenuationDb: number;
  onAddRegion: (region: SpectralHealRegion) => void;
  onDeleteRegion: (regionId: string) => void;
}

const LANE_H = 112;
const MATRIX_ROWS = 48;

export function SpectrogramLane({
  track,
  trackClips,
  zoomPxPerSec,
  timelineWidth,
  brushAttenuationDb,
  onAddRegion,
  onDeleteRegion,
}: SpectrogramLaneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragBox, setDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  // Render STFT heatmap onto Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(300, Math.min(4096, Math.round(timelineWidth)));
    canvas.width = width;
    canvas.height = LANE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Dark obsidian spectrogram background
    ctx.fillStyle = '#090c14';
    ctx.fillRect(0, 0, width, LANE_H);

    // Subtle frequency grid lines
    const guideFreqs = [80, 250, 1000, 4000, 12000];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (const hz of guideFreqs) {
      const y = Math.round(freqHzToNormY(hz) * LANE_H) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Draw STFT heatmap for each clip on this track
    for (const clip of trackClips) {
      const clipX = Math.max(0, Math.round(clip.startSec * zoomPxPerSec));
      const clipW = Math.max(12, Math.min(width - clipX, Math.round(clip.durationSec * zoomPxPerSec)));
      if (clipW <= 0 || clipX >= width) continue;

      const cols = Math.max(24, Math.min(240, Math.round(clipW / 3)));
      const buf = getCachedAudioBuffer(clip.assetId);
      const matrix = buf
        ? computeSpectrogramMatrix(buf, cols, MATRIX_ROWS, 512)
        : computeFallbackSpectrogramFromPeaks(clip.peaks, cols, MATRIX_ROWS);

      const img = ctx.createImageData(cols, MATRIX_ROWS);
      for (let r = 0; r < MATRIX_ROWS; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const mag = matrix[c * MATRIX_ROWS + r] ?? 0;
          const [red, grn, blu] = spectralMagnitudeToRgb(mag);
          const p = (r * cols + c) * 4;
          img.data[p] = red;
          img.data[p + 1] = grn;
          img.data[p + 2] = blu;
          img.data[p + 3] = 240;
        }
      }

      const off = document.createElement('canvas');
      off.width = cols;
      off.height = MATRIX_ROWS;
      const offCtx = off.getContext('2d');
      if (offCtx) {
        offCtx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, clipX, 0, clipW, LANE_H);
      }
    }

    // Draw frequency scale labels on left
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '10px JetBrains Mono, monospace';
    for (const hz of guideFreqs) {
      const y = Math.max(11, Math.min(LANE_H - 3, Math.round(freqHzToNormY(hz) * LANE_H)));
      const label = hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
      ctx.fillText(label, 6, y);
    }
  }, [trackClips, zoomPxPerSec, timelineWidth]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.audio-heal-region-box')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(LANE_H, e.clientY - rect.top));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }
    setDragBox({ x0: x, y0: y, x1: x, y1: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragBox) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(LANE_H, e.clientY - rect.top));
    setDragBox((prev) => (prev ? { ...prev, x1: x, y1: y } : null));
  };

  const handlePointerUp = () => {
    if (!dragBox) return;
    const xMin = Math.min(dragBox.x0, dragBox.x1);
    const xMax = Math.max(dragBox.x0, dragBox.x1);
    const yMin = Math.min(dragBox.y0, dragBox.y1);
    const yMax = Math.max(dragBox.y0, dragBox.y1);
    setDragBox(null);

    // Support both drag-box and single-click spot heal (minimum 16px x 16px brush)
    const effXMin = xMax - xMin < 10 ? Math.max(0, xMin - 8) : xMin;
    const effXMax = xMax - xMin < 10 ? xMin + 8 : xMax;
    const effYMin = yMax - yMin < 10 ? Math.max(0, yMin - 8) : yMin;
    const effYMax = yMax - yMin < 10 ? Math.min(LANE_H, yMin + 8) : yMax;

    const startSec = Number((effXMin / Math.max(1, zoomPxPerSec)).toFixed(3));
    const endSec = Number(Math.max(startSec + 0.08, effXMax / Math.max(1, zoomPxPerSec)).toFixed(3));
    const maxHz = Math.round(normYToFreqHz(effYMin / LANE_H));
    const minHz = Math.round(Math.min(maxHz - 40, normYToFreqHz(effYMax / LANE_H)));

    onAddRegion({
      id: createId('heal'),
      startSec,
      endSec,
      minHz: Math.max(40, minHz),
      maxHz: Math.max(minHz + 40, maxHz),
      attenuationDb: brushAttenuationDb,
    });
  };

  return (
    <div
      id={`audio-spectrum-lane-${track.id}`}
      className="audio-spectrum-lane"
      style={{ width: timelineWidth, height: LANE_H }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      title="Spot Heal Brush: Drag over any cough, click, or hum to attenuate that time-frequency region"
    >
      <canvas ref={canvasRef} className="audio-spectrum-canvas" />

      {/* Existing Spot Heal Regions */}
      {track.spectralRegions.map((reg) => {
        const left = reg.startSec * zoomPxPerSec;
        const w = Math.max(8, (reg.endSec - reg.startSec) * zoomPxPerSec);
        const top = freqHzToNormY(reg.maxHz) * LANE_H;
        const bottom = freqHzToNormY(reg.minHz) * LANE_H;
        const h = Math.max(10, bottom - top);
        return (
          <button
            key={reg.id}
            type="button"
            className="audio-heal-region-box"
            style={{ left, top, width: w, height: h }}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteRegion(reg.id);
            }}
            title={`Spot Heal ${reg.minHz}–${reg.maxHz} Hz (${reg.attenuationDb} dB) — Click to remove`}
          >
            <span className="mono">{reg.attenuationDb}dB</span>
          </button>
        );
      })}

      {/* Live drag preview */}
      {dragBox && (
        <div
          className="audio-heal-region-preview"
          style={{
            left: Math.min(dragBox.x0, dragBox.x1),
            top: Math.min(dragBox.y0, dragBox.y1),
            width: Math.max(4, Math.abs(dragBox.x1 - dragBox.x0)),
            height: Math.max(4, Math.abs(dragBox.y1 - dragBox.y0)),
          }}
        />
      )}
    </div>
  );
}
