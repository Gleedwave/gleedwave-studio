import { useRef, useState } from 'react';
import {
  Disc3,
  FileAudio,
  Mic,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { FREE_SOUND_CATALOG, type ProceduralSoundMeta } from '../synthAndSounds';
import {
  formatShortTime,
  type DawTrack,
  type LibraryAssetItem,
  type TrackFxConfig,
} from '../types';
import { TrackKindIcon } from './TimelineWorkspace';

interface LibraryDrawerProps {
  library: LibraryAssetItem[];
  onImportFiles: (files: FileList) => void;
  onAuditionAsset: (assetId: string) => void;
  onAddProceduralToTimeline: (sound: ProceduralSoundMeta) => void;
  onAddLibraryItemToTimeline: (item: LibraryAssetItem) => void;
  onClose: () => void;
}

export function LibraryDrawer({
  library,
  onImportFiles,
  onAuditionAsset,
  onAddProceduralToTimeline,
  onAddLibraryItemToTimeline,
  onClose,
}: LibraryDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<'all' | 'imports' | 'loops'>('all');

  return (
    <aside id="audio-library-drawer" className="audio-side-drawer" aria-label="Audio Library">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <FileAudio size={15} />
          <span>Library</span>
        </div>
        <button type="button" className="audio-mini-close-btn" onClick={onClose} aria-label="Close Library">
          <X size={14} />
        </button>
      </div>

      <div className="audio-drawer-body">
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onImportFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <button
          id="audio-import-files-btn"
          type="button"
          className="audio-primary-soft-btn full"
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={14} />
          <span>Import Audio Files</span>
        </button>

        <div className="audio-seg-tabs" role="tablist">
          {(['all', 'imports', 'loops'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`audio-seg-tab ${filter === t ? 'active' : ''}`}
              onClick={() => setFilter(t)}
            >
              {t === 'all' ? 'All' : t === 'imports' ? `Project (${library.length})` : 'Loops'}
            </button>
          ))}
        </div>

        {(filter === 'all' || filter === 'imports') && library.length > 0 && (
          <div className="audio-drawer-group">
            <div className="audio-drawer-group-label">Project Imports &amp; Recordings</div>
            <div className="audio-sample-list">
              {library.map((item) => (
                <div key={item.id} className="audio-sample-card">
                  <button
                    type="button"
                    className="audio-sample-play"
                    onClick={() => onAuditionAsset(item.assetId)}
                    title="Preview"
                    aria-label={`Preview ${item.name}`}
                  >
                    <Play size={12} fill="currentColor" />
                  </button>
                  <div className="audio-sample-info">
                    <div className="audio-sample-name">{item.name}</div>
                    <div className="audio-sample-meta mono">
                      {item.category} · {formatShortTime(item.durationSec)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="audio-sample-add"
                    onClick={() => onAddLibraryItemToTimeline(item)}
                    title="Add to timeline"
                    aria-label={`Add ${item.name} to timeline`}
                  >
                    <Plus size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {(filter === 'all' || filter === 'loops') && (
          <div className="audio-drawer-group">
            <div className="audio-drawer-group-label">Built-in Samples &amp; Loops</div>
            <div className="audio-sample-list">
              {FREE_SOUND_CATALOG.map((sound) => (
                <div key={sound.id} className="audio-sample-card">
                  <button
                    type="button"
                    className="audio-sample-play"
                    onClick={() => onAuditionAsset(sound.id)}
                    title="Preview"
                    aria-label={`Preview ${sound.name}`}
                  >
                    <Play size={12} fill="currentColor" />
                  </button>
                  <div className="audio-sample-info">
                    <div className="audio-sample-name">{sound.name}</div>
                    <div className="audio-sample-meta mono">
                      {sound.category} · {sound.durationSec}s · {sound.bpm} BPM
                    </div>
                  </div>
                  <button
                    type="button"
                    className="audio-sample-add"
                    onClick={() => onAddProceduralToTimeline(sound)}
                    title="Add to timeline"
                    aria-label={`Add ${sound.name} to timeline`}
                  >
                    <Plus size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

interface RecordDrawerProps {
  isRecording: boolean;
  recordingSec: number;
  micLevel: number;
  recordError: string | null;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onClose: () => void;
}

export function RecordDrawer({
  isRecording,
  recordingSec,
  micLevel,
  recordError,
  onStartRecord,
  onStopRecord,
  onClose,
}: RecordDrawerProps) {
  const meterPct = Math.round(Math.min(100, micLevel * 100));

  return (
    <aside id="audio-record-drawer" className="audio-side-drawer" aria-label="Mic Recording">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <Mic size={15} />
          <span>Record Voiceover</span>
        </div>
        <button type="button" className="audio-mini-close-btn" onClick={onClose} aria-label="Close Record">
          <X size={14} />
        </button>
      </div>

      <div className="audio-drawer-body">
        <div className="audio-record-card">
          <div className={`audio-record-status ${isRecording ? 'live' : ''}`}>
            <span className="audio-record-dot" />
            <span>{isRecording ? 'Recording to new Vocal track…' : 'Ready to record mic input'}</span>
          </div>

          <div className="audio-record-timer mono">{formatShortTime(recordingSec)}</div>

          <div className="audio-record-meter-wrap" aria-label="Microphone input level">
            <div className="audio-record-meter-fill" style={{ width: `${meterPct}%` }} />
          </div>

          {recordError && <div className="audio-error-banner">{recordError}</div>}

          <button
            id="audio-record-action-btn"
            type="button"
            className={`audio-record-big-btn ${isRecording ? 'stop' : 'start'}`}
            onClick={isRecording ? onStopRecord : onStartRecord}
          >
            {isRecording ? (
              <>
                <Square size={15} fill="currentColor" />
                <span>Stop &amp; Add Track</span>
              </>
            ) : (
              <>
                <Mic size={16} />
                <span>Start Recording</span>
              </>
            )}
          </button>

          <p className="audio-record-hint">
            Captures directly from your microphone and creates a color-coded Vocal track with waveform at the playhead.
          </p>
        </div>
      </div>
    </aside>
  );
}

interface EffectsDrawerProps {
  track: DawTrack | null;
  onChangeFx: (patch: Partial<TrackFxConfig>) => void;
  onResetFx: () => void;
  onClose: () => void;
}

export function EffectsDrawer({
  track,
  onChangeFx,
  onResetFx,
  onClose,
}: EffectsDrawerProps) {
  return (
    <aside id="audio-effects-drawer" className="audio-side-drawer" aria-label="Track Effects">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <Sparkles size={15} />
          <span>Effects · {track?.name ?? 'No Track'}</span>
        </div>
        <button type="button" className="audio-mini-close-btn" onClick={onClose} aria-label="Close Effects">
          <X size={14} />
        </button>
      </div>

      {track && (
        <div className="audio-drawer-body">
          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-title">Reverb</div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Wet Mix</span>
                <span className="mono">{Math.round(track.fx.reverbMix * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(track.fx.reverbMix * 100)}
                onChange={(e) => onChangeFx({ reverbMix: Number(e.target.value) / 100 })}
                className="audio-range"
              />
            </div>
          </div>

          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-title">Delay</div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Mix</span>
                <span className="mono">{Math.round(track.fx.delayMix * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(track.fx.delayMix * 100)}
                onChange={(e) => onChangeFx({ delayMix: Number(e.target.value) / 100 })}
                className="audio-range"
              />
            </div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Time</span>
                <span className="mono">{Math.round(track.fx.delayTime * 1000)} ms</span>
              </div>
              <input
                type="range"
                min={50}
                max={850}
                step={10}
                value={Math.round(track.fx.delayTime * 1000)}
                onChange={(e) => onChangeFx({ delayTime: Number(e.target.value) / 1000 })}
                className="audio-range"
              />
            </div>
          </div>

          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-title">Compressor</div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Amount</span>
                <span className="mono">{Math.round(track.fx.compAmount * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(track.fx.compAmount * 100)}
                onChange={(e) => onChangeFx({ compAmount: Number(e.target.value) / 100 })}
                className="audio-range"
              />
            </div>
          </div>

          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-title">Chorus</div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Depth / Mix</span>
                <span className="mono">{Math.round(track.fx.chorusMix * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(track.fx.chorusMix * 100)}
                onChange={(e) => onChangeFx({ chorusMix: Number(e.target.value) / 100 })}
                className="audio-range"
              />
            </div>
          </div>

          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-head">
              <span className="audio-fx-rack-title">Limiter</span>
              <button
                type="button"
                className={`audio-mini-pill ${track.fx.limiterEnabled ? 'active' : ''}`}
                onClick={() => onChangeFx({ limiterEnabled: !track.fx.limiterEnabled })}
              >
                {track.fx.limiterEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Ceiling</span>
                <span className="mono">{track.fx.limiterCeiling.toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={0}
                step={0.5}
                value={track.fx.limiterCeiling}
                onChange={(e) => onChangeFx({ limiterCeiling: Number(e.target.value) })}
                className="audio-range"
              />
            </div>
          </div>

          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-head">
              <span className="audio-fx-rack-title">Noise Gate</span>
              <button
                type="button"
                className={`audio-mini-pill ${track.fx.noiseGateEnabled ? 'active' : ''}`}
                onClick={() => onChangeFx({ noiseGateEnabled: !track.fx.noiseGateEnabled })}
              >
                {track.fx.noiseGateEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="audio-slider-row">
              <div className="audio-slider-head">
                <span>Threshold</span>
                <span className="mono">{track.fx.noiseGateThreshold} dB</span>
              </div>
              <input
                type="range"
                min={-80}
                max={-10}
                step={1}
                value={track.fx.noiseGateThreshold}
                onChange={(e) => onChangeFx({ noiseGateThreshold: Number(e.target.value) })}
                className="audio-range"
              />
            </div>
          </div>

          <button type="button" className="audio-secondary-btn full" onClick={onResetFx}>
            Reset Track Effects
          </button>
        </div>
      )}
    </aside>
  );
}

interface MixerOverlayProps {
  tracks: DawTrack[];
  selectedTrackId: string | null;
  trackLevels: Record<string, number>;
  masterVolumeDb: number;
  masterLevel: number;
  onSelectTrack: (trackId: string) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onChangeTrackPan: (trackId: string, pan: number) => void;
  onChangeMasterVolume: (db: number) => void;
  onClose: () => void;
}

export function MixerView({
  tracks,
  selectedTrackId,
  trackLevels,
  masterVolumeDb,
  masterLevel,
  onSelectTrack,
  onToggleMute,
  onToggleSolo,
  onChangeTrackVolume,
  onChangeTrackPan,
  onChangeMasterVolume,
  onClose,
}: MixerOverlayProps) {
  return (
    <section id="audio-mixer-view" className="audio-mixer-shell" aria-label="Channel Strip Mixer">
      <div className="audio-mixer-head">
        <div className="audio-drawer-title">
          <SlidersHorizontal size={15} />
          <span>Mixer Console</span>
        </div>
        <button type="button" className="audio-mini-close-btn" onClick={onClose} aria-label="Close Mixer">
          <X size={15} />
        </button>
      </div>

      <div className="audio-mixer-strips">
        {tracks.map((track) => {
          const selected = track.id === selectedTrackId;
          const lvl = Math.round(Math.min(100, (trackLevels[track.id] ?? 0) * 100));
          return (
            <div
              key={track.id}
              className={`audio-mixer-strip ${selected ? 'selected' : ''}`}
              onClick={() => onSelectTrack(track.id)}
            >
              <div className="audio-mixer-strip-top">
                <span className="audio-mixer-dot" style={{ backgroundColor: track.color }} />
                <TrackKindIcon kind={track.kind} size={13} />
                <span className="audio-mixer-name">{track.name}</span>
              </div>

              <div className="audio-mixer-pan">
                <span className="mono">
                  {track.pan === 0
                    ? 'C'
                    : track.pan < 0
                      ? `L${Math.round(Math.abs(track.pan) * 100)}`
                      : `R${Math.round(track.pan * 100)}`}
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={track.pan}
                  onChange={(e) => onChangeTrackPan(track.id, Number(e.target.value))}
                  className="audio-range compact"
                  aria-label={`${track.name} pan`}
                />
              </div>

              <div className="audio-mixer-fader-area">
                <div className="audio-mixer-meter">
                  <div
                    className="audio-mixer-meter-fill"
                    style={{ height: `${lvl}%`, backgroundColor: track.color }}
                  />
                </div>
                <input
                  type="range"
                  min={-48}
                  max={6}
                  step={0.5}
                  value={track.volumeDb}
                  onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                  className="audio-mixer-vslider"
                  aria-label={`${track.name} volume`}
                />
              </div>

              <div className="mono audio-mixer-db">{track.volumeDb.toFixed(1)} dB</div>

              <div className="audio-mixer-ms">
                <button
                  type="button"
                  className={`audio-ms-btn mute ${track.muted ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMute(track.id);
                  }}
                >
                  M
                </button>
                <button
                  type="button"
                  className={`audio-ms-btn solo ${track.solo ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSolo(track.id);
                  }}
                >
                  S
                </button>
              </div>
            </div>
          );
        })}

        {/* Master Channel Strip */}
        <div className="audio-mixer-strip master">
          <div className="audio-mixer-strip-top">
            <Disc3 size={13} />
            <span className="audio-mixer-name">Master</span>
          </div>
          <div className="audio-mixer-pan">
            <span className="mono">STEREO</span>
          </div>
          <div className="audio-mixer-fader-area">
            <div className="audio-mixer-meter">
              <div
                className="audio-mixer-meter-fill master"
                style={{ height: `${Math.round(Math.min(100, masterLevel * 100))}%` }}
              />
            </div>
            <input
              type="range"
              min={-36}
              max={6}
              step={0.5}
              value={masterVolumeDb}
              onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
              className="audio-mixer-vslider"
              aria-label="Master volume"
            />
          </div>
          <div className="mono audio-mixer-db">{masterVolumeDb.toFixed(1)} dB</div>
          <div className="audio-mixer-ms">
            <span className="audio-master-tag">OUT</span>
          </div>
        </div>
      </div>
    </section>
  );
}
