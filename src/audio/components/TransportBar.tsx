import {
  AudioWaveform,
  Metronome,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  MUSICAL_KEYS,
  formatTimecode,
  type MusicalKey,
} from '../types';

interface TransportBarProps {
  sessionTitle: string;
  trackCount: number;
  isPlaying: boolean;
  isRecording: boolean;
  currentTimeSec: number;
  totalDurationSec: number;
  loopEnabled: boolean;
  metronomeEnabled: boolean;
  zoomPxPerSec: number;
  bpm: number;
  musicalKey: MusicalKey;
  masterVolumeDb: number;
  masterLevel: number; // 0..1
  masterLoudness: { lufs: number; truePeakDb: number };
  onTogglePlay: () => void;
  onSkipStart: () => void;
  onSkipEnd: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onChangeZoom: (pxPerSec: number) => void;
  onChangeBpm: (bpm: number) => void;
  onChangeKey: (key: MusicalKey) => void;
  onChangeMasterVolumeDb: (db: number) => void;
}

export function TransportBar({
  sessionTitle,
  trackCount,
  isPlaying,
  isRecording,
  currentTimeSec,
  totalDurationSec,
  loopEnabled,
  metronomeEnabled,
  zoomPxPerSec,
  bpm,
  musicalKey,
  masterVolumeDb,
  masterLevel,
  masterLoudness,
  onTogglePlay,
  onSkipStart,
  onSkipEnd,
  onToggleLoop,
  onToggleMetronome,
  onChangeZoom,
  onChangeBpm,
  onChangeKey,
  onChangeMasterVolumeDb,
}: TransportBarProps) {
  const zoomPct = Math.round((zoomPxPerSec / 18) * 100);
  const meterPct = Math.round(Math.min(100, Math.max(0, masterLevel * 100)));

  return (
    <footer className="audio-transport-bar" aria-label="Playback transport">
      {/* Left: Session info */}
      <div className="audio-transport-left">
        <span className="audio-transport-badge" aria-hidden="true">
          <AudioWaveform size={15} />
        </span>
        <div className="audio-transport-meta">
          <div className="audio-transport-title">{sessionTitle || 'Untitled Session'}</div>
          <div className="audio-transport-sub">
            {trackCount} {trackCount === 1 ? 'track' : 'tracks'} ·{' '}
            {isRecording ? 'Recording' : isPlaying ? 'Playing' : 'Ready'}
          </div>
        </div>
      </div>

      {/* Center: Transport buttons + crisp timecode */}
      <div className="audio-transport-center">
        <div className="audio-transport-controls">
          <button
            id="audio-transport-loop"
            type="button"
            className={`audio-transport-icon-btn ${loopEnabled ? 'active' : ''}`}
            onClick={onToggleLoop}
            title="Toggle Loop"
            aria-label="Toggle Loop"
            aria-pressed={loopEnabled}
          >
            <Repeat size={15} />
          </button>

          <button
            id="audio-transport-skip-start"
            type="button"
            className="audio-transport-icon-btn"
            onClick={onSkipStart}
            title="Skip to start"
            aria-label="Skip to start"
          >
            <SkipBack size={15} />
          </button>

          <button
            id="audio-transport-play"
            type="button"
            className={`audio-play-btn ${isPlaying ? 'playing' : ''}`}
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={17} /> : <Play size={17} fill="currentColor" />}
          </button>

          <button
            id="audio-transport-skip-end"
            type="button"
            className="audio-transport-icon-btn"
            onClick={onSkipEnd}
            title="Skip to end"
            aria-label="Skip to end"
          >
            <SkipForward size={15} />
          </button>

          <button
            id="audio-transport-metronome"
            type="button"
            className={`audio-transport-icon-btn ${metronomeEnabled ? 'active' : ''}`}
            onClick={onToggleMetronome}
            title="Toggle Metronome"
            aria-label="Toggle Metronome"
            aria-pressed={metronomeEnabled}
          >
            <Metronome size={15} />
          </button>
        </div>

        <div id="audio-timecode" className="audio-timecode mono">
          <span>{formatTimecode(currentTimeSec)}</span>
          <span className="audio-timecode-sep">/</span>
          <span className="audio-timecode-total">{formatTimecode(totalDurationSec)}</span>
        </div>
      </div>

      {/* Right: Zoom, Tempo, Key, Master LUFS + Meter + dB */}
      <div className="audio-transport-right">
        <div className="audio-transport-zoom">
          <input
            id="audio-transport-zoom-slider"
            type="range"
            min={10}
            max={90}
            step={1}
            value={zoomPxPerSec}
            onChange={(e) => onChangeZoom(Number(e.target.value))}
            className="audio-range compact"
            aria-label="Timeline zoom"
          />
          <span className="mono audio-zoom-readout">{zoomPct}%</span>
        </div>

        <div className="audio-transport-stat">
          <span className="audio-stat-label">TEMPO</span>
          <label className="audio-tempo-input-wrap">
            <input
              id="audio-bpm-input"
              type="number"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onChangeBpm(Math.max(40, Math.min(240, Math.round(v))));
              }}
              aria-label="Tempo BPM"
            />
            <span>BPM</span>
          </label>
        </div>

        <div className="audio-transport-stat">
          <span className="audio-stat-label">KEY</span>
          <select
            id="audio-key-select"
            className="audio-key-select"
            value={musicalKey}
            onChange={(e) => onChangeKey(e.target.value as MusicalKey)}
            aria-label="Musical key"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>

        <div id="audio-master-lufs-readout" className="audio-lufs-chip mono" title="Master Bus BS.1770 LUFS">
          {masterLoudness.lufs <= -58 ? '-∞' : masterLoudness.lufs.toFixed(1)} LUFS
        </div>

        <div className="audio-master-meter-group">
          <div className="audio-master-meter-bars" aria-hidden="true">
            <div className="audio-master-meter-bar">
              <div
                className="audio-master-meter-fill"
                style={{ width: `${Math.max(isPlaying ? 18 : 0, meterPct)}%` }}
              />
            </div>
            <div className="audio-master-meter-bar">
              <div
                className="audio-master-meter-fill"
                style={{ width: `${Math.max(isPlaying ? 14 : 0, Math.round(meterPct * 0.92))}%` }}
              />
            </div>
          </div>
          <input
            id="audio-master-vol-slider"
            type="range"
            min={-36}
            max={6}
            step={0.5}
            value={masterVolumeDb}
            onChange={(e) => onChangeMasterVolumeDb(Number(e.target.value))}
            className="audio-range compact audio-master-slider"
            aria-label="Master Volume"
          />
          <span className="mono audio-master-db">{masterVolumeDb.toFixed(1)} dB</span>
        </div>
      </div>
    </footer>
  );
}
