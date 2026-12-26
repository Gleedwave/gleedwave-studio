import { useEffect, useRef } from 'react';
import {
  Mic,
  Pause,
  Piano,
  Play,
  Repeat,
  SkipBack,
  Timer,
  Volume2,
} from 'lucide-react';
import { formatTimecode } from '../types';

interface TransportBarProps {
  isPlaying: boolean;
  isRecording: boolean;
  currentTimeSec: number;
  totalDurationSec: number;
  bpm: number;
  loopEnabled: boolean;
  metronomeEnabled: boolean;
  masterVolumeDb: number;
  dockOpen: boolean;
  getMasterLevel: () => number;
  onSkipStart: () => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onMasterVolumeChange: (db: number) => void;
  onToggleDock: () => void;
}

export function TransportBar({
  isPlaying,
  isRecording,
  currentTimeSec,
  totalDurationSec,
  bpm,
  loopEnabled,
  metronomeEnabled,
  masterVolumeDb,
  dockOpen,
  getMasterLevel,
  onSkipStart,
  onTogglePlay,
  onToggleRecord,
  onToggleLoop,
  onToggleMetronome,
  onMasterVolumeChange,
  onToggleDock,
}: TransportBarProps) {
  const meterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = meterCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const { width, height } = canvas;
          ctx.clearRect(0, 0, width, height);
          const lvl = isPlaying ? Math.max(0.06, getMasterLevel()) : getMasterLevel();
          const bars = 22;
          const gap = 2;
          const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
          const lit = Math.round(lvl * bars);
          for (let i = 0; i < bars; i += 1) {
            const x = i * (barW + gap);
            const isLit = i < lit;
            if (!isLit) {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
            } else if (i > bars * 0.82) {
              ctx.fillStyle = '#ef4444';
            } else if (i > bars * 0.62) {
              ctx.fillStyle = '#f59e0b';
            } else {
              ctx.fillStyle = '#10b981';
            }
            ctx.beginPath();
            ctx.roundRect(x, 3, barW, height - 6, 1.5);
            ctx.fill();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getMasterLevel]);

  const beatFloat = (currentTimeSec * Math.max(40, bpm)) / 60;
  const barNum = Math.floor(beatFloat / 4) + 1;
  const beatNum = Math.floor(beatFloat % 4) + 1;

  return (
    <footer className="as-transport-bar" aria-label="Playback Transport">
      <div className="as-transport-left">
        <button
          id="audio-transport-skip-start"
          type="button"
          className="as-icon-btn"
          onClick={onSkipStart}
          title="Skip to start (Home)"
          aria-label="Skip to start"
        >
          <SkipBack size={15} />
        </button>

        <button
          id="audio-transport-play-btn"
          type="button"
          className={`as-play-btn ${isPlaying ? 'playing' : ''}`}
          onClick={onTogglePlay}
          title="Play / Pause (Space)"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>

        <button
          id="audio-transport-record-btn"
          type="button"
          className={`as-icon-btn as-rec-btn ${isRecording ? 'recording' : ''}`}
          onClick={onToggleRecord}
          title="Record Microphone to active track"
          aria-pressed={isRecording}
        >
          <Mic size={15} />
        </button>

        <button
          id="audio-transport-loop-btn"
          type="button"
          className={`as-icon-btn ${loopEnabled ? 'active' : ''}`}
          onClick={onToggleLoop}
          title="Toggle Loop Region"
          aria-pressed={loopEnabled}
        >
          <Repeat size={14} />
        </button>

        <button
          id="audio-transport-metronome-btn"
          type="button"
          className={`as-icon-btn ${metronomeEnabled ? 'active' : ''}`}
          onClick={onToggleMetronome}
          title="Toggle Metronome Click"
          aria-pressed={metronomeEnabled}
        >
          <Timer size={14} />
        </button>
      </div>

      <div className="as-transport-center">
        <div className="as-timecode-display mono" aria-label="Timecode">
          <span className="as-tc-main">{formatTimecode(currentTimeSec)}</span>
          <span className="as-tc-sep">/</span>
          <span className="as-tc-total">{formatTimecode(totalDurationSec)}</span>
          <span className="as-tc-bar">
            Bar {barNum}.{beatNum}
          </span>
        </div>
      </div>

      <div className="as-transport-right">
        <div className="as-master-meter-wrap" title="Master output level">
          <Volume2 size={14} className="as-muted-icon" />
          <input
            id="audio-master-volume"
            type="range"
            min={-36}
            max={6}
            step={0.5}
            value={masterVolumeDb}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="as-range as-range-sm"
            aria-label="Master Volume dB"
          />
          <span className="as-db-readout mono">
            {masterVolumeDb > 0 ? `+${masterVolumeDb}` : masterVolumeDb}dB
          </span>
          <canvas
            ref={meterCanvasRef}
            width={118}
            height={18}
            className="as-meter-canvas"
            aria-label="Master volume meter"
          />
        </div>

        <button
          id="audio-toggle-instruments-dock"
          type="button"
          className={`as-btn as-btn-subtle ${dockOpen ? 'active' : ''}`}
          onClick={onToggleDock}
          aria-expanded={dockOpen}
          title="Toggle Playable Synth Keyboard, 16-Step Drum Machine & Mic Recorder"
        >
          <Piano size={14} />
          <span>Synth &amp; Drums</span>
        </button>
      </div>
    </footer>
  );
}
