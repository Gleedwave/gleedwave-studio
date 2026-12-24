import { useEffect, useRef, useState, useCallback, type ChangeEvent } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.esm.js';
import {
  Play,
  Pause,
  Upload,
  Scissors,
  Volume2,
  Repeat,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';

interface AudioProjectState {
  trackName: string;
  trimStart: number;
  trimEnd: number;
  volume: number;
  playbackRate: number;
  loopRegion: boolean;
}

const DEFAULT_AUDIO_STATE: AudioProjectState = {
  trackName: 'studio-demo-synth.wav',
  trimStart: 0.8,
  trimEnd: 4.2,
  volume: 0.85,
  playbackRate: 1,
  loopRegion: false,
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function encodeWavSlice(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
): Blob {
  const sampleRate = buffer.sampleRate;
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(buffer.length, Math.ceil(endSec * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);
  const numChannels = buffer.numberOfChannels;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channels[ch][startSample + i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function createDemoAudioBlob(): Blob {
  const sampleRate = 44100;
  const duration = 6;
  const length = sampleRate * duration;
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const buffer = offline.createBuffer(2, length, sampleRate);
  const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63];

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      const t = i / sampleRate;
      const step = Math.min(notes.length - 1, Math.floor(t));
      const localT = t - step;
      const freq = notes[step];
      const env =
        Math.sin(Math.min(1, localT / 0.06) * (Math.PI / 2)) *
        Math.exp(-localT * 2.4);
      const detune = ch === 0 ? 1 : 1.003;
      const tone =
        0.55 * Math.sin(2 * Math.PI * freq * detune * t) +
        0.22 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * (freq / 2) * t);
      const pad = 0.08 * Math.sin(2 * Math.PI * 130.81 * t);
      data[i] = (tone * env + pad) * 0.55;
    }
  }

  return encodeWavSlice(buffer, 0, duration);
}

export default function AudioPage() {
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null);
  const activeRegionRef = useRef<Region | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const loopRef = useRef(false);

  const {
    projectName,
    setProjectName,
    data: audioState,
    setData: setAudioState,
    saveStatus,
  } = useStudioProject<AudioProjectState>({
    toolId: 'audio',
    defaultName: 'Synth Trim Mix',
    initialData: DEFAULT_AUDIO_STATE,
    getSummary: (s) => `${s.trackName} (${formatTime(Math.max(0, s.trimEnd - s.trimStart))})`,
  });

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [statusNote, setStatusNote] = useState('Ready · Drag region handles to trim');

  const { trackName, trimStart, trimEnd, volume, playbackRate, loopRegion } = audioState;

  const patchAudio = useCallback(
    (partial: Partial<AudioProjectState>) => {
      setAudioState((prev) => ({ ...prev, ...partial }));
    },
    [setAudioState],
  );

  useEffect(() => {
    loopRef.current = loopRegion;
  }, [loopRegion]);

  const loadAudioBlob = useCallback(
    (blob: Blob, label: string, markProject = false) => {
      const ws = wsRef.current;
      if (!ws) return;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      if (markProject) {
        patchAudio({ trackName: label });
      }
      setIsReady(false);
      setIsPlaying(false);
      setStatusNote(`Decoding ${label}…`);
      void ws.load(url);
    },
    [patchAudio],
  );

  useEffect(() => {
    const container = waveformRef.current;
    if (!container) return;

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const ws = WaveSurfer.create({
      container,
      waveColor: '#94a3b8',
      progressColor: '#2563eb',
      cursorColor: '#0f172a',
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      height: 128,
      normalize: true,
      plugins: [regions],
    });
    wsRef.current = ws;

    ws.on('ready', (dur) => {
      setDuration(dur);
      setIsReady(true);
      setCurrentTime(0);
      regions.clearRegions();
      const start = Number((dur * 0.14).toFixed(2));
      const end = Number((dur * 0.72).toFixed(2));
      const reg = regions.addRegion({
        start,
        end,
        color: 'rgba(37, 99, 235, 0.14)',
        drag: true,
        resize: true,
      });
      activeRegionRef.current = reg;
      setStatusNote(`Loaded (${formatTime(dur)}) · Drag blue region to trim`);
    });

    ws.on('timeupdate', (t) => {
      setCurrentTime(t);
      const reg = activeRegionRef.current;
      if (loopRef.current && reg && ws.isPlaying() && t >= reg.end) {
        ws.setTime(reg.start);
      }
    });

    ws.on('play', () => setIsPlaying(true));
    ws.on('pause', () => setIsPlaying(false));
    ws.on('finish', () => setIsPlaying(false));

    regions.on('region-updated', (reg) => {
      activeRegionRef.current = reg;
      patchAudio({
        trimStart: Number(reg.start.toFixed(2)),
        trimEnd: Number(reg.end.toFixed(2)),
      });
    });

    const demoBlob = createDemoAudioBlob();
    loadAudioBlob(demoBlob, 'studio-demo-synth.wav', false);

    return () => {
      ws.destroy();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, [loadAudioBlob, patchAudio]);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.setVolume(volume);
    }
  }, [volume]);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.setPlaybackRate(playbackRate);
    }
  }, [playbackRate]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    loadAudioBlob(file, file.name, true);
  };

  const handlePlayPause = () => {
    wsRef.current?.playPause();
  };

  const handlePlayTrimRegion = () => {
    const ws = wsRef.current;
    const reg = activeRegionRef.current;
    if (!ws || !reg) return;
    ws.setTime(reg.start);
    void ws.play();
  };

  const handleTrimInput = (which: 'start' | 'end', value: number) => {
    const reg = activeRegionRef.current;
    if (!reg || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, value));
    if (which === 'start') {
      const nextStart = Math.min(clamped, Math.max(0, trimEnd - 0.1));
      patchAudio({ trimStart: nextStart });
      reg.setOptions({ start: nextStart, end: trimEnd });
    } else {
      const nextEnd = Math.max(clamped, Math.min(duration, trimStart + 0.1));
      patchAudio({ trimEnd: nextEnd });
      reg.setOptions({ start: trimStart, end: nextEnd });
    }
  };

  const handleExportTrimWav = () => {
    const ws = wsRef.current;
    if (!ws) return;
    const decoded = ws.getDecodedData();
    if (!decoded) {
      setStatusNote('Audio buffer is not ready yet.');
      return;
    }
    const wavBlob = encodeWavSlice(decoded, trimStart, trimEnd);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    const slug = (projectName.trim() || trackName.replace(/\.[^.]+$/, ''))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `${slug}-trimmed.wav`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote(
      `Exported ${formatTime(trimEnd - trimStart)} trimmed WAV locally.`,
    );
  };

  const handleRegenerateDemo = () => {
    const demoBlob = createDemoAudioBlob();
    loadAudioBlob(demoBlob, 'studio-demo-synth.wav', true);
  };

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="audio"
        toolLabel="Audio"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <input
              ref={fileInputRef}
              id="audio-file-input"
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <button
              id="audio-upload-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} /> Load Audio
            </button>
            <button
              id="audio-demo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleRegenerateDemo}
            >
              <Sparkles size={14} /> Synth Demo
            </button>
          </>
        }
        exportId="audio-export-wav-btn"
        exportLabel="Export WAV"
        onExport={handleExportTrimWav}
        exportDisabled={!isReady}
      />

      <div className="workspace-body-padded">
        <div className="glass-panel audio-stage">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{trackName}</div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {statusNote}
              </div>
            </div>
            <div className="chip mono">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
          </div>

          <div className="waveform-box">
            <div ref={waveformRef} aria-label="Audio waveform visualizer" />
          </div>

          <div className="audio-transport">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                id="audio-play-pause-btn"
                type="button"
                className="btn btn-primary"
                onClick={handlePlayPause}
                disabled={!isReady}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                id="audio-play-region-btn"
                type="button"
                className="btn"
                onClick={handlePlayTrimRegion}
                disabled={!isReady}
              >
                <Scissors size={15} /> Play Selection
              </button>

              <button
                id="audio-loop-btn"
                type="button"
                className={`btn ${loopRegion ? 'btn-active' : ''}`}
                onClick={() => patchAudio({ loopRegion: !loopRegion })}
                disabled={!isReady}
              >
                <Repeat size={15} /> Loop Trim
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => wsRef.current?.setTime(0)}
                disabled={!isReady}
              >
                <RotateCcw size={15} /> Rewind
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: '0.78rem',
                  color: '#475569',
                }}
              >
                <Volume2 size={15} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => patchAudio({ volume: Number(e.target.value) })}
                  className="range-input"
                  style={{ width: 92 }}
                />
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: '0.78rem',
                  color: '#475569',
                }}
              >
                <span>Speed</span>
                <select
                  className="select-input mono"
                  style={{ width: 78, padding: '5px 8px' }}
                  value={playbackRate}
                  onChange={(e) =>
                    patchAudio({ playbackRate: Number(e.target.value) })
                  }
                >
                  <option value={0.5}>0.5x</option>
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2.0x</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        <div className="audio-trim-grid">
          <div className="glass-panel audio-card">
            <span className="metric-label">Trim In (Start)</span>
            <div className="metric-value mono">{formatTime(trimStart)}</div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={trimStart}
              onChange={(e) => handleTrimInput('start', Number(e.target.value))}
              className="range-input"
              disabled={!isReady}
            />
          </div>

          <div className="glass-panel audio-card">
            <span className="metric-label">Trim Out (End)</span>
            <div className="metric-value mono">{formatTime(trimEnd)}</div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={trimEnd}
              onChange={(e) => handleTrimInput('end', Number(e.target.value))}
              className="range-input"
              disabled={!isReady}
            />
          </div>

          <div className="glass-panel audio-card">
            <span className="metric-label">Selection Duration</span>
            <div className="metric-value mono">
              {formatTime(Math.max(0, trimEnd - trimStart))}
            </div>
            <span className="metric-sub">
              16-bit PCM WAV export runs 100% in your browser via Web Audio API.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
