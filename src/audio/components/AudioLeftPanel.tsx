import { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Download,
  FolderOpen,
  Gauge,
  Image as ImageIcon,
  Layers,
  Mic,
  Music,
  Play,
  Plus,
  Send,
  Sliders,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { FREE_SOUND_CATALOG, type ProceduralSoundMeta } from '../synthAndSounds';
import {
  FX_PRESET_MAP,
  type FxPresetId,
  type LibraryTrackItem,
  type TrackKind,
} from '../types';
import { LazyStockPhotoPicker } from '../../components/LazyStockPhotoPicker';
import type { StockPhoto } from '../../lib/stockPhotos';
import type { LoudnessTargetId } from './SoundCraftProEnginePanel';

export type AudioRailToolId =
  | 'tracks'
  | 'voice-clean'
  | 'effects'
  | 'mastering'
  | 'cover-art'
  | 'ai'
  | 'export';

interface AudioLeftPanelProps {
  activeTool: AudioRailToolId;
  onChangeTool: (tool: AudioRailToolId) => void;
  libraryItems: LibraryTrackItem[];
  coverArtUrl: string | null;
  coverArtTitle: string | null;
  loudnessTarget: LoudnessTargetId;
  aiBusy: boolean;
  onUploadFiles: (files: FileList) => void;
  onAuditionSound: (assetId: string) => void;
  onAddProceduralToTimeline: (sound: ProceduralSoundMeta) => void;
  onAddLibraryItemToTimeline: (item: LibraryTrackItem) => void;
  onAddTrack: (kind: TrackKind) => void;
  onApplyPresetToSelected: (preset: FxPresetId) => void;
  onChangeLoudnessTarget: (target: LoudnessTargetId) => void;
  onSelectCoverArtPhoto: (photo: StockPhoto) => void | Promise<void>;
  onOpenCoverArtDrawer: () => void;
  onGenerateAiPrompt: (prompt: string) => void;
  onOpenExportModal: () => void;
  onSendToCut: () => void;
  onSaveToDrive: () => void;
}

const RAIL_ITEMS: { id: AudioRailToolId; label: string; Icon: typeof Layers }[] = [
  { id: 'tracks', label: 'Tracks', Icon: Layers },
  { id: 'voice-clean', label: 'Voice Clean', Icon: Mic },
  { id: 'effects', label: 'Effects', Icon: Wand2 },
  { id: 'mastering', label: 'Mastering', Icon: Gauge },
  { id: 'cover-art', label: 'Cover Art', Icon: ImageIcon },
  { id: 'ai', label: 'AI', Icon: Sparkles },
  { id: 'export', label: 'Export', Icon: Download },
];

/**
 * Clean Left Vertical Icon Rail + Audio Library / Presets / Cover Art (<StockPhotoPicker />)
 * matching /cut's exact simplicity & structure.
 */
export function AudioLeftPanel({
  activeTool,
  onChangeTool,
  libraryItems,
  coverArtUrl,
  coverArtTitle,
  loudnessTarget,
  aiBusy,
  onUploadFiles,
  onAuditionSound,
  onAddProceduralToTimeline,
  onAddLibraryItemToTimeline,
  onAddTrack,
  onApplyPresetToSelected,
  onChangeLoudnessTarget,
  onSelectCoverArtPhoto,
  onOpenCoverArtDrawer,
  onGenerateAiPrompt,
  onOpenExportModal,
  onSendToCut,
  onSaveToDrive,
}: AudioLeftPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [aiPrompt, setAiPrompt] = useState(
    'Warm modern podcast intro bed with mellow Rhodes chords and subtle vinyl crackle',
  );
  const [foldersOpen, setFoldersOpen] = useState({
    uploads: true,
    music: true,
    presets: true,
  });

  const toggleFolder = (key: keyof typeof foldersOpen) =>
    setFoldersOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <>
      <input
        ref={fileInputRef}
        id="audio-left-file-input"
        type="file"
        accept="audio/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Vertical 7-Tool Icon Rail (Identical geometry to /cut) */}
      <nav
        id="audio-left-icon-rail"
        className="gw-pro-rail"
        aria-label="Audio Tool Rail"
      >
        {RAIL_ITEMS.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`audio-rail-${id}`}
            type="button"
            className={`gw-rail-btn ${activeTool === id ? 'active' : ''}`}
            title={label}
            onClick={() => onChangeTool(id)}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Clean Media / Presets / Cover Art Side Panel */}
      <aside
        id="audio-left-library-panel"
        className="gw-audio-left-panel"
        aria-label="Audio Library and Presets"
      >
        <div className="gw-left-panel-head">
          <span>
            {RAIL_ITEMS.find((r) => r.id === activeTool)?.label ?? 'Audio Library'}
          </span>
          <button
            id="audio-import-btn"
            type="button"
            className="gw-mini-pill-btn primary"
            onClick={() => fileInputRef.current?.click()}
            title="Import local WAV, MP3, OGG, or M4A audio files"
          >
            <Upload size={10} />
            <span>Import</span>
          </button>
        </div>

        <div className="gw-left-panel-body">
          {/* 1. TRACKS / AUDIO LIBRARY + PRESETS */}
          {activeTool === 'tracks' && (
            <>
              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  type="button"
                  className="gw-mini-pill-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onAddTrack('vocal')}
                >
                  <Plus size={10} /> Vocals
                </button>
                <button
                  type="button"
                  className="gw-mini-pill-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onAddTrack('audio')}
                >
                  <Plus size={10} /> Music
                </button>
                <button
                  type="button"
                  className="gw-mini-pill-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onAddTrack('drums')}
                >
                  <Plus size={10} /> SFX
                </button>
              </div>

              {/* Project Audio Clips Folder */}
              <div className="gw-folder-card">
                <button
                  type="button"
                  className="gw-folder-trigger"
                  onClick={() => toggleFolder('uploads')}
                >
                  <span className="gw-folder-left">
                    {foldersOpen.uploads ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <FolderOpen size={12} color="#14b8a6" />
                    <span>Audio Library</span>
                  </span>
                  <span className="gw-folder-count">{libraryItems.length}</span>
                </button>
                {foldersOpen.uploads && (
                  <div className="gw-folder-body">
                    {libraryItems.length === 0 ? (
                      <div className="gw-lib-item-sub" style={{ padding: '4px 2px' }}>
                        Import WAV/MP3 files or add built-in loops below.
                      </div>
                    ) : (
                      libraryItems.slice(0, 8).map((item) => (
                        <div key={item.id} className="gw-lib-item-row">
                          <div className="gw-lib-item-meta">
                            <span className="gw-lib-item-name">{item.name}</span>
                            <span className="gw-lib-item-sub">
                              {item.durationSec.toFixed(1)}s · {item.category}
                            </span>
                          </div>
                          <div className="gw-lib-item-actions">
                            <button
                              type="button"
                              className="gw-mini-pill-btn"
                              title="Audition"
                              onClick={() => onAuditionSound(item.assetId)}
                            >
                              <Play size={10} />
                            </button>
                            <button
                              type="button"
                              className="gw-mini-pill-btn primary"
                              onClick={() => onAddLibraryItemToTimeline(item)}
                            >
                              + Add
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Built-in Royalty-Free Loops & SFX */}
              <div className="gw-folder-card">
                <button
                  type="button"
                  className="gw-folder-trigger"
                  onClick={() => toggleFolder('music')}
                >
                  <span className="gw-folder-left">
                    {foldersOpen.music ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Music size={12} color="#3b82f6" />
                    <span>Studio Loops &amp; SFX</span>
                  </span>
                  <span className="gw-folder-count">{FREE_SOUND_CATALOG.length}</span>
                </button>
                {foldersOpen.music && (
                  <div className="gw-folder-body">
                    {FREE_SOUND_CATALOG.slice(0, 6).map((sound) => (
                      <div
                        key={sound.id}
                        className="gw-lib-item-row"
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData('text/gleedwave-sound-id', sound.id)
                        }
                      >
                        <div className="gw-lib-item-meta">
                          <span className="gw-lib-item-name">{sound.name}</span>
                          <span className="gw-lib-item-sub">
                            {sound.category} · {sound.durationSec}s
                          </span>
                        </div>
                        <div className="gw-lib-item-actions">
                          <button
                            type="button"
                            className="gw-mini-pill-btn"
                            title="Preview"
                            onClick={() => onAuditionSound(sound.id)}
                          >
                            <Play size={10} />
                          </button>
                          <button
                            type="button"
                            className="gw-mini-pill-btn primary"
                            onClick={() => onAddProceduralToTimeline(sound)}
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Presets Folder */}
              <div className="gw-folder-card">
                <button
                  type="button"
                  className="gw-folder-trigger"
                  onClick={() => toggleFolder('presets')}
                >
                  <span className="gw-folder-left">
                    {foldersOpen.presets ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Sliders size={12} color="#a78bfa" />
                    <span>Quick Mix Presets</span>
                  </span>
                  <span className="gw-folder-count">6</span>
                </button>
                {foldersOpen.presets && (
                  <div className="gw-folder-body">
                    {(Object.keys(FX_PRESET_MAP) as FxPresetId[]).map((presetId) => (
                      <div key={presetId} className="gw-lib-item-row">
                        <span className="gw-lib-item-name">
                          {FX_PRESET_MAP[presetId].label}
                        </span>
                        <button
                          type="button"
                          className="gw-mini-pill-btn"
                          onClick={() => onApplyPresetToSelected(presetId)}
                        >
                          Apply
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cover Art Preview Card */}
              <div className="gw-engine-card" style={{ padding: 8 }}>
                <div className="gw-engine-card-head">
                  <span className="gw-engine-card-title" style={{ fontSize: '0.7rem' }}>
                    <ImageIcon size={12} color="#38bdf8" />
                    <span>Cover Art</span>
                  </span>
                  <button
                    id="audio-quick-cover-art-btn"
                    type="button"
                    className="gw-mini-pill-btn"
                    onClick={() => onChangeTool('cover-art')}
                  >
                    Stock Picker
                  </button>
                </div>
                {coverArtUrl ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <img
                      src={coverArtUrl}
                      alt={coverArtTitle || 'Track cover art'}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 7,
                        objectFit: 'cover',
                        border: '1px solid var(--gwp-border)',
                      }}
                    />
                    <span className="gw-lib-item-name">{coverArtTitle || 'Cover Artwork'}</span>
                  </div>
                ) : (
                  <span className="gw-lib-item-sub">
                    Pick cover art via StockPhotoPicker for releases &amp; podcasts.
                  </span>
                )}
              </div>
            </>
          )}

          {/* 2. VOICE CLEAN */}
          {activeTool === 'voice-clean' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <p className="gw-lib-item-sub" style={{ margin: 0 }}>
                One-click voice cleanup chains powered by SoundCraft WASM DSP:
              </p>
              {(
                [
                  ['clean-vocal', 'Studio Podcast Voice', 'De-noise + presence + 4:1 comp'],
                  ['radio', 'Broadcast Radio', 'Tight midrange focus + saturation'],
                  ['warm-lofi', 'Warm Narrator', 'Smooth low shelf + gentle air roll-off'],
                  ['flat', 'Raw Unprocessed', 'Bypass all track DSP'],
                ] as const
              ).map(([presetId, title, desc]) => (
                <div key={presetId} className="gw-engine-card" style={{ padding: 9 }}>
                  <div className="gw-engine-card-head">
                    <span className="gw-lib-item-name">{title}</span>
                    <button
                      type="button"
                      className="gw-mini-pill-btn primary"
                      onClick={() => onApplyPresetToSelected(presetId)}
                    >
                      Apply
                    </button>
                  </div>
                  <span className="gw-lib-item-sub">{desc}</span>
                </div>
              ))}
            </div>
          )}

          {/* 3. EFFECTS */}
          {activeTool === 'effects' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <p className="gw-lib-item-sub" style={{ margin: 0 }}>
                Apply instant FX racks to the selected waveform lane:
              </p>
              {(Object.keys(FX_PRESET_MAP) as FxPresetId[]).map((presetId) => (
                <div key={presetId} className="gw-lib-item-row">
                  <div className="gw-lib-item-meta">
                    <span className="gw-lib-item-name">{FX_PRESET_MAP[presetId].label}</span>
                    <span className="gw-lib-item-sub">
                      EQ · Comp · Reverb · Space
                    </span>
                  </div>
                  <button
                    type="button"
                    className="gw-mini-pill-btn primary"
                    onClick={() => onApplyPresetToSelected(presetId)}
                  >
                    Load
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 4. MASTERING */}
          {activeTool === 'mastering' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p className="gw-lib-item-sub" style={{ margin: 0 }}>
                Select loudness compliance target for SoundCraft Master Bus:
              </p>
              {(
                [
                  [-14, '-14 LUFS Streaming', 'Spotify, YouTube, Apple Music standard'],
                  [-16, '-16 LUFS Podcast', 'Apple Podcasts & Spoken Word broadcast'],
                  [-9, '-9 LUFS Club / Loud', 'High-energy master limiter target'],
                ] as const
              ).map(([lufs, title, desc]) => (
                <button
                  key={lufs}
                  type="button"
                  className={`gw-engine-card ${loudnessTarget === lufs ? 'enabled' : ''}`}
                  style={{ textAlign: 'left', cursor: 'pointer', padding: 9 }}
                  onClick={() => onChangeLoudnessTarget(lufs)}
                >
                  <div className="gw-engine-card-head">
                    <span className="gw-lib-item-name">{title}</span>
                    <span className="gw-folder-count">{lufs} LUFS</span>
                  </div>
                  <span className="gw-lib-item-sub">{desc}</span>
                </button>
              ))}
            </div>
          )}

          {/* 5. COVER ART (<StockPhotoPicker /> embedded cleanly) */}
          {activeTool === 'cover-art' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
              <div className="gw-engine-card-head">
                <span className="gw-lib-item-sub">Select Release Cover Art</span>
                <button
                  type="button"
                  className="gw-mini-pill-btn"
                  onClick={onOpenCoverArtDrawer}
                >
                  Expand
                </button>
              </div>
              {coverArtUrl && (
                <img
                  src={coverArtUrl}
                  alt={coverArtTitle || 'Selected cover art'}
                  style={{
                    width: '100%',
                    aspectRatio: '16 / 9',
                    objectFit: 'cover',
                    borderRadius: 9,
                    border: '1px solid var(--gwp-border)',
                  }}
                />
              )}
              <div style={{ flex: 1, minHeight: 260 }}>
                <LazyStockPhotoPicker
                  variant="embedded"
                  open
                  onSelectPhoto={onSelectCoverArtPhoto}
                  title="Cover Art Stock Photos"
                  subtitle="Click any photo to apply as Track Cover Art"
                />
              </div>
            </div>
          )}

          {/* 6. AI GENERATE */}
          {activeTool === 'ai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p className="gw-lib-item-sub" style={{ margin: 0 }}>
                Generate a backing bed, stem, or soundtrack cue straight onto the timeline:
              </p>
              <textarea
                id="audio-ai-prompt-textarea"
                rows={4}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                style={{
                  width: '100%',
                  borderRadius: 8,
                  padding: 8,
                  border: '1px solid var(--gwp-border-strong)',
                  background: 'var(--gwp-input-bg)',
                  color: 'var(--gwp-ink)',
                  fontSize: '0.73rem',
                  resize: 'vertical',
                }}
              />
              <button
                id="audio-ai-run-btn"
                type="button"
                className="gw-hdr-action-btn primary"
                style={{ justifyContent: 'center' }}
                disabled={aiBusy || !aiPrompt.trim()}
                onClick={() => onGenerateAiPrompt(aiPrompt)}
              >
                <Sparkles size={13} />
                <span>{aiBusy ? 'Generating…' : 'Generate Audio Stem'}</span>
              </button>
            </div>
          )}

          {/* 7. EXPORT */}
          {activeTool === 'export' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="gw-hdr-action-btn primary"
                style={{ justifyContent: 'center' }}
                onClick={onOpenExportModal}
              >
                <Download size={13} />
                <span>Export Master WAV / MP3</span>
              </button>
              <button
                type="button"
                className="gw-hdr-action-btn"
                style={{ justifyContent: 'center' }}
                onClick={onSendToCut}
              >
                <Send size={13} />
                <span>Send Mix to Gleedwave Cut</span>
              </button>
              <button
                type="button"
                className="gw-hdr-action-btn"
                style={{ justifyContent: 'center' }}
                onClick={onSaveToDrive}
              >
                <CloudUpload size={13} />
                <span>Save Mix to R2 Drive</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
