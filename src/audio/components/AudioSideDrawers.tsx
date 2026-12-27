import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Disc3,
  FileAudio,
  GitBranch,
  Mic,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  R2_SOUND_LIBRARY,
  SOUND_LIBRARY_CATEGORIES,
  type R2SoundClipMeta,
  type SoundLibraryCategory,
} from '../soundLibraryClient';
import {
  formatShortTime,
  type AudioBus,
  type DawTrack,
  type FxInsertId,
  type LibraryAssetItem,
  type ReverbIrPresetId,
  type TrackFxConfig,
} from '../types';
import { TrackKindIcon } from './TimelineWorkspace';

interface LibraryDrawerProps {
  library: LibraryAssetItem[];
  auditioningId: string | null;
  onImportFiles: (files: FileList) => void;
  onAuditionAsset: (assetId: string) => void;
  onAddR2SoundToTimeline: (sound: R2SoundClipMeta) => void;
  onAddLibraryItemToTimeline: (item: LibraryAssetItem) => void;
  onClose: () => void;
}

export function LibraryDrawer({
  library,
  auditioningId,
  onImportFiles,
  onAuditionAsset,
  onAddR2SoundToTimeline,
  onAddLibraryItemToTimeline,
  onClose,
}: LibraryDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [category, setCategory] = useState<'All' | 'Project' | SoundLibraryCategory>('All');
  const [query, setQuery] = useState('');

  const filteredR2 = useMemo(() => {
    const q = query.trim().toLowerCase();
    return R2_SOUND_LIBRARY.filter((clip) => {
      if (category !== 'All' && category !== 'Project' && clip.category !== category) {
        return false;
      }
      if (q && !clip.title.toLowerCase().includes(q) && !clip.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [category, query]);

  return (
    <aside id="audio-library-drawer" className="audio-side-drawer" aria-label="Audio Library">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <FileAudio size={15} />
          <span>Sound Library ({R2_SOUND_LIBRARY.length})</span>
        </div>
        <button
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Library"
        >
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

        {/* Search */}
        <div className="audio-lib-search">
          <Search size={13} />
          <input
            id="audio-lib-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search CC0 loops, drums, SFX…"
            aria-label="Search sound library"
          />
        </div>

        {/* Category filter chips */}
        <div className="audio-lib-chips" role="tablist" aria-label="Sound categories">
          {(['All', ...SOUND_LIBRARY_CATEGORIES, 'Project'] as const).map((cat) => (
            <button
              key={cat}
              id={`audio-lib-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              type="button"
              className={`audio-lib-chip ${category === cat ? 'active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat === 'Project' ? `Project (${library.length})` : cat}
            </button>
          ))}
        </div>

        {(category === 'All' || category === 'Project') && library.length > 0 && (
          <div className="audio-drawer-group">
            <div className="audio-drawer-group-label">Project Imports &amp; Recordings</div>
            <div className="audio-sample-list">
              {library.map((item) => {
                const isAudition = auditioningId === item.assetId;
                return (
                  <div key={item.id} className="audio-sample-card">
                    <button
                      type="button"
                      className={`audio-sample-play ${isAudition ? 'playing' : ''}`}
                      onClick={() => onAuditionAsset(item.assetId)}
                      title={isAudition ? 'Stop preview' : 'Preview'}
                      aria-label={`Preview ${item.name}`}
                    >
                      {isAudition ? (
                        <Square size={11} fill="currentColor" />
                      ) : (
                        <Play size={12} fill="currentColor" />
                      )}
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
                );
              })}
            </div>
          </div>
        )}

        {category !== 'Project' && (
          <div className="audio-drawer-group">
            <div className="audio-drawer-group-label">
              Open-Source CC0 Library ({filteredR2.length})
            </div>
            <div className="audio-sample-list">
              {filteredR2.map((sound) => {
                const isAudition = auditioningId === sound.id;
                return (
                  <div
                    key={sound.id}
                    id={`audio-r2-clip-${sound.slug}`}
                    className="audio-sample-card"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-gleedwave-r2-clip', sound.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                  >
                    <button
                      id={`audio-r2-play-${sound.slug}`}
                      type="button"
                      className={`audio-sample-play ${isAudition ? 'playing' : ''}`}
                      onClick={() => onAuditionAsset(sound.id)}
                      title={isAudition ? 'Stop preview' : 'Preview'}
                      aria-label={`Preview ${sound.title}`}
                    >
                      {isAudition ? (
                        <Square size={11} fill="currentColor" />
                      ) : (
                        <Play size={12} fill="currentColor" />
                      )}
                    </button>
                    <div className="audio-sample-info">
                      <div className="audio-sample-name">{sound.title}</div>
                      <div className="audio-sample-tags mono">
                        {sound.bpm > 0 && <span className="audio-tag">{sound.bpm} BPM</span>}
                        {sound.key !== '-' && <span className="audio-tag key">{sound.key}</span>}
                        <span className="audio-tag dur">{sound.durationSec.toFixed(1)}s</span>
                        <span className="audio-tag cc0">CC0</span>
                      </div>
                    </div>
                    <button
                      id={`audio-r2-add-${sound.slug}`}
                      type="button"
                      className="audio-sample-add"
                      onClick={() => onAddR2SoundToTimeline(sound)}
                      title="Add to timeline (or drag onto track)"
                      aria-label={`Add ${sound.title} to timeline`}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

interface RecordDrawerProps {
  tracks: DawTrack[];
  isRecording: boolean;
  recordingSec: number;
  micLevel: number;
  recordError: string | null;
  punchInEnabled: boolean;
  punchInSec: number;
  punchOutSec: number;
  onToggleTrackArm: (trackId: string) => void;
  onChangePunch: (patch: {
    punchInEnabled?: boolean;
    punchInSec?: number;
    punchOutSec?: number;
  }) => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onAddTakeToArmedTrack: () => void;
  onClose: () => void;
}

export function RecordDrawer({
  tracks,
  isRecording,
  recordingSec,
  micLevel,
  recordError,
  punchInEnabled,
  punchInSec,
  punchOutSec,
  onToggleTrackArm,
  onChangePunch,
  onStartRecord,
  onStopRecord,
  onAddTakeToArmedTrack,
  onClose,
}: RecordDrawerProps) {
  const meterPct = Math.round(Math.min(100, micLevel * 100));
  const armedTrack = tracks.find((t) => t.armed) ?? tracks[0];

  return (
    <aside id="audio-record-drawer" className="audio-side-drawer" aria-label="Mic Recording">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <Mic size={15} />
          <span>Record &amp; Punch-In</span>
        </div>
        <button
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Record"
        >
          <X size={14} />
        </button>
      </div>

      <div className="audio-drawer-body">
        <div className="audio-record-card">
          <div className={`audio-record-status ${isRecording ? 'live' : ''}`}>
            <span className="audio-record-dot" />
            <span>
              {isRecording
                ? `Recording onto ${armedTrack?.name ?? 'Vocal'}…`
                : `Armed: ${armedTrack?.name ?? 'New Vocal Track'}`}
            </span>
          </div>

          <div className="audio-record-timer mono">{formatShortTime(recordingSec)}</div>

          <div className="audio-record-meter-wrap" aria-label="Microphone input level">
            <div className="audio-record-meter-fill" style={{ width: `${meterPct}%` }} />
          </div>

          {/* Armed Target Track */}
          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-head">
              <span className="audio-fx-rack-title">Armed Track</span>
            </div>
            <select
              id="audio-record-armed-select"
              className="audio-sub-select full"
              value={armedTrack?.id ?? ''}
              onChange={(e) => onToggleTrackArm(e.target.value)}
              aria-label="Select armed track"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.armed ? '● ' : ''}
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Punch-In / Punch-Out Range */}
          <div className="audio-fx-rack-card">
            <div className="audio-fx-rack-head">
              <span className="audio-fx-rack-title">Punch-In / Out</span>
              <button
                id="audio-punch-toggle"
                type="button"
                className={`audio-mini-pill ${punchInEnabled ? 'active' : ''}`}
                onClick={() => onChangePunch({ punchInEnabled: !punchInEnabled })}
              >
                {punchInEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="audio-punch-inputs">
              <label>
                <span>In (s)</span>
                <input
                  id="audio-punch-in"
                  type="number"
                  min={0}
                  max={240}
                  step={0.5}
                  value={punchInSec}
                  onChange={(e) =>
                    onChangePunch({ punchInSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
              <label>
                <span>Out (s)</span>
                <input
                  id="audio-punch-out"
                  type="number"
                  min={1}
                  max={300}
                  step={0.5}
                  value={punchOutSec}
                  onChange={(e) =>
                    onChangePunch({
                      punchOutSec: Math.max(punchInSec + 1, Number(e.target.value) || 8),
                    })
                  }
                />
              </label>
            </div>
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
                <span>Stop &amp; Save Take</span>
              </>
            ) : (
              <>
                <Mic size={16} />
                <span>{punchInEnabled ? 'Start Punch Recording' : 'Start Recording'}</span>
              </>
            )}
          </button>

          <button
            id="audio-record-add-take-btn"
            type="button"
            className="audio-secondary-btn full"
            onClick={onAddTakeToArmedTrack}
          >
            <Plus size={14} />
            <span>Add New Take Lane to Armed Track</span>
          </button>

          <p className="audio-record-hint">
            Records via MediaRecorder / AudioWorklet onto the armed track and appends a new Take
            Lane for seamless swipe-comping.
          </p>
        </div>
      </div>
    </aside>
  );
}

interface EffectsDrawerProps {
  track: DawTrack | null;
  allTracks: DawTrack[];
  customIrs: { id: string; name: string }[];
  customWorklets: { id: string; name: string; processorName: string }[];
  pluginStatus: string | null;
  onChangeFx: (patch: Partial<TrackFxConfig>) => void;
  onMoveInsert: (insertId: FxInsertId, dir: -1 | 1) => void;
  onLoadPluginOrIr: (file: File) => void;
  onResetFx: () => void;
  onClose: () => void;
}

const INSERT_LABELS: Record<FxInsertId, string> = {
  noiseGate: 'Noise Gate',
  deEsser: 'De-Esser',
  compressor: 'Compressor + Sidechain',
  saturation: 'Tube Saturation',
  stereoWidener: 'Stereo Widener',
  convolutionReverb: 'Convolution Reverb',
  delay: 'Delay',
  chorus: 'Chorus',
  limiter: 'Limiter',
};

export function EffectsDrawer({
  track,
  allTracks,
  customIrs,
  customWorklets,
  pluginStatus,
  onChangeFx,
  onMoveInsert,
  onLoadPluginOrIr,
  onResetFx,
  onClose,
}: EffectsDrawerProps) {
  const pluginFileRef = useRef<HTMLInputElement | null>(null);

  return (
    <aside id="audio-effects-drawer" className="audio-side-drawer" aria-label="Track Effects">
      <div className="audio-drawer-head">
        <div className="audio-drawer-title">
          <Sparkles size={15} />
          <span>FX Chain · {track?.name ?? 'No Track'}</span>
        </div>
        <button
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Effects"
        >
          <X size={14} />
        </button>
      </div>

      {track && (
        <div className="audio-drawer-body">
          {/* Custom AudioWorklet JS / IR (.wav) Loader */}
          <input
            ref={pluginFileRef}
            type="file"
            accept=".js,.wav,audio/wav,application/javascript"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onLoadPluginOrIr(f);
                e.target.value = '';
              }
            }}
          />
          <button
            id="audio-load-plugin-btn"
            type="button"
            className="audio-primary-soft-btn full"
            onClick={() => pluginFileRef.current?.click()}
          >
            <Cpu size={14} />
            <span>Load AudioWorklet JS / IR (.wav)</span>
          </button>
          {pluginStatus && <div className="audio-plugin-status">{pluginStatus}</div>}
          {customWorklets.length > 0 && (
            <div className="audio-plugin-badges">
              {customWorklets.map((w) => (
                <span key={w.id} className="audio-tag">
                  Worklet: {w.processorName}
                </span>
              ))}
            </div>
          )}

          {/* Reorderable Modular FX Inserts */}
          {track.fx.insertOrder.map((insertId, idx) => (
            <div key={insertId} className="audio-fx-rack-card">
              <div className="audio-fx-rack-head">
                <span className="audio-fx-rack-title">{INSERT_LABELS[insertId]}</span>
                <div className="audio-fx-order-btns">
                  <button
                    type="button"
                    className="audio-th-mini-btn"
                    disabled={idx === 0}
                    onClick={() => onMoveInsert(insertId, -1)}
                    title="Move insert up"
                    aria-label={`Move ${INSERT_LABELS[insertId]} up`}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    className="audio-th-mini-btn"
                    disabled={idx === track.fx.insertOrder.length - 1}
                    onClick={() => onMoveInsert(insertId, 1)}
                    title="Move insert down"
                    aria-label={`Move ${INSERT_LABELS[insertId]} down`}
                  >
                    <ArrowDown size={11} />
                  </button>
                </div>
              </div>

              {insertId === 'noiseGate' && (
                <>
                  <div className="audio-fx-rack-head">
                    <span className="audio-spec-label">Gate Active</span>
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
                </>
              )}

              {insertId === 'deEsser' && (
                <>
                  <div className="audio-fx-rack-head">
                    <span className="audio-spec-label">Sibilance Tamer</span>
                    <button
                      type="button"
                      className={`audio-mini-pill ${track.fx.deEsserEnabled ? 'active' : ''}`}
                      onClick={() => onChangeFx({ deEsserEnabled: !track.fx.deEsserEnabled })}
                    >
                      {track.fx.deEsserEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Freq</span>
                      <span className="mono">{track.fx.deEsserFreq} Hz</span>
                    </div>
                    <input
                      type="range"
                      min={4000}
                      max={10000}
                      step={100}
                      value={track.fx.deEsserFreq}
                      onChange={(e) => onChangeFx({ deEsserFreq: Number(e.target.value) })}
                      className="audio-range"
                    />
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Reduction</span>
                      <span className="mono">{Math.round(track.fx.deEsserAmount * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(track.fx.deEsserAmount * 100)}
                      onChange={(e) => onChangeFx({ deEsserAmount: Number(e.target.value) / 100 })}
                      className="audio-range"
                    />
                  </div>
                </>
              )}

              {insertId === 'compressor' && (
                <>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Sidechain Input</span>
                    </div>
                    <select
                      id="audio-fx-sidechain-select"
                      className="audio-sub-select full"
                      value={track.fx.sidechainSourceTrackId ?? ''}
                      onChange={(e) =>
                        onChangeFx({ sidechainSourceTrackId: e.target.value || null })
                      }
                      aria-label="Sidechain input track"
                    >
                      <option value="">None (Internal)</option>
                      {allTracks
                        .filter((t) => t.id !== track.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            Duck from: {t.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Threshold</span>
                      <span className="mono">{track.fx.compThreshold} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-48}
                      max={0}
                      step={1}
                      value={track.fx.compThreshold}
                      onChange={(e) =>
                        onChangeFx({
                          compThreshold: Number(e.target.value),
                          compAmount: Math.max(track.fx.compAmount, 0.25),
                        })
                      }
                      className="audio-range"
                    />
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Ratio</span>
                      <span className="mono">{track.fx.compRatio.toFixed(1)}:1</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={0.5}
                      value={track.fx.compRatio}
                      onChange={(e) => onChangeFx({ compRatio: Number(e.target.value) })}
                      className="audio-range"
                    />
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Attack / Release</span>
                      <span className="mono">
                        {Math.round(track.fx.compAttack * 1000)}ms /{' '}
                        {Math.round(track.fx.compRelease * 1000)}ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={800}
                      step={10}
                      value={Math.round(track.fx.compRelease * 1000)}
                      onChange={(e) => onChangeFx({ compRelease: Number(e.target.value) / 1000 })}
                      className="audio-range"
                    />
                  </div>
                </>
              )}

              {insertId === 'saturation' && (
                <>
                  <div className="audio-fx-rack-head">
                    <span className="audio-spec-label">Tube Warmth</span>
                    <button
                      type="button"
                      className={`audio-mini-pill ${track.fx.saturationEnabled ? 'active' : ''}`}
                      onClick={() =>
                        onChangeFx({ saturationEnabled: !track.fx.saturationEnabled })
                      }
                    >
                      {track.fx.saturationEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Drive</span>
                      <span className="mono">{Math.round(track.fx.saturationDrive * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(track.fx.saturationDrive * 100)}
                      onChange={(e) =>
                        onChangeFx({ saturationDrive: Number(e.target.value) / 100 })
                      }
                      className="audio-range"
                    />
                  </div>
                </>
              )}

              {insertId === 'stereoWidener' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Stereo Width</span>
                    <span className="mono">{Math.round(track.fx.stereoWidth)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    value={track.fx.stereoWidth}
                    onChange={(e) => onChangeFx({ stereoWidth: Number(e.target.value) })}
                    className="audio-range"
                  />
                </div>
              )}

              {insertId === 'convolutionReverb' && (
                <>
                  <select
                    className="audio-sub-select full"
                    value={
                      track.fx.reverbIr === 'custom' && track.fx.customIrId
                        ? `custom:${track.fx.customIrId}`
                        : track.fx.reverbIr
                    }
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith('custom:')) {
                        onChangeFx({ reverbIr: 'custom', customIrId: v.slice(7) });
                      } else {
                        onChangeFx({ reverbIr: v as ReverbIrPresetId, customIrId: null });
                      }
                    }}
                    aria-label="Convolution Reverb Impulse Response"
                  >
                    <option value="studio-hall">IR: Studio Hall</option>
                    <option value="warm-plate">IR: Warm Plate</option>
                    <option value="tight-room">IR: Tight Room</option>
                    {customIrs.map((ir) => (
                      <option key={ir.id} value={`custom:${ir.id}`}>
                        Custom IR: {ir.name}
                      </option>
                    ))}
                  </select>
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
                </>
              )}

              {insertId === 'delay' && (
                <>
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
                </>
              )}

              {insertId === 'chorus' && (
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
              )}

              {insertId === 'limiter' && (
                <>
                  <div className="audio-fx-rack-head">
                    <span className="audio-spec-label">Brickwall Limiter</span>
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
                </>
              )}
            </div>
          ))}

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
  buses: AudioBus[];
  selectedTrackId: string | null;
  trackLevels: Record<string, number>;
  masterVolumeDb: number;
  masterLevel: number;
  masterLoudness: { lufs: number; truePeakDb: number };
  onSelectTrack: (trackId: string) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onChangeTrackPan: (trackId: string, pan: number) => void;
  onUpdateBus: (busId: string, patch: Partial<AudioBus>) => void;
  onChangeMasterVolume: (db: number) => void;
  onClose: () => void;
}

export function MixerView({
  tracks,
  buses,
  selectedTrackId,
  trackLevels,
  masterVolumeDb,
  masterLevel,
  masterLoudness,
  onSelectTrack,
  onToggleMute,
  onToggleSolo,
  onChangeTrackVolume,
  onChangeTrackPan,
  onUpdateBus,
  onChangeMasterVolume,
  onClose,
}: MixerOverlayProps) {
  return (
    <section id="audio-mixer-view" className="audio-mixer-shell" aria-label="Channel Strip Mixer">
      <div className="audio-mixer-head">
        <div className="audio-drawer-title">
          <SlidersHorizontal size={15} />
          <span>Mixer Console · Tracks, Buses &amp; Master</span>
        </div>
        <div className="audio-mixer-lufs-badge mono">
          <span>
            {masterLoudness.lufs <= -58 ? '--.-' : masterLoudness.lufs.toFixed(1)} LUFS
          </span>
          <span>·</span>
          <span>
            {masterLoudness.truePeakDb <= -58 ? '--.-' : masterLoudness.truePeakDb.toFixed(1)} dBTP
          </span>
        </div>
        <button
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Mixer"
        >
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

        {/* Bus / Return Channels */}
        {buses.map((bus) => (
          <div key={bus.id} id={`audio-mixer-bus-${bus.id}`} className="audio-mixer-strip bus">
            <div className="audio-mixer-strip-top">
              <GitBranch size={12} style={{ color: bus.color }} />
              <span className="audio-mixer-name">{bus.name}</span>
            </div>
            <div className="audio-mixer-pan">
              <span className="mono">RETURN</span>
            </div>
            <div className="audio-mixer-fader-area">
              <div className="audio-mixer-meter">
                <div
                  className="audio-mixer-meter-fill"
                  style={{ height: bus.muted ? '0%' : '26%', backgroundColor: bus.color }}
                />
              </div>
              <input
                type="range"
                min={-36}
                max={6}
                step={0.5}
                value={bus.volumeDb}
                onChange={(e) => onUpdateBus(bus.id, { volumeDb: Number(e.target.value) })}
                className="audio-mixer-vslider"
                aria-label={`${bus.name} volume`}
              />
            </div>
            <div className="mono audio-mixer-db">{bus.volumeDb.toFixed(1)} dB</div>
            <div className="audio-mixer-ms">
              <button
                type="button"
                className={`audio-ms-btn mute ${bus.muted ? 'active' : ''}`}
                onClick={() => onUpdateBus(bus.id, { muted: !bus.muted })}
              >
                M
              </button>
              <span className="audio-bus-tag">BUS</span>
            </div>
          </div>
        ))}

        {/* Master Channel Strip */}
        <div className="audio-mixer-strip master">
          <div className="audio-mixer-strip-top">
            <Disc3 size={13} />
            <span className="audio-mixer-name">Master</span>
          </div>
          <div className="audio-mixer-pan">
            <span className="mono">
              {masterLoudness.lufs <= -58 ? 'STEREO' : `${masterLoudness.lufs.toFixed(1)} LUFS`}
            </span>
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
