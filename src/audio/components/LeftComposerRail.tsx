import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Crown,
  ExternalLink,
  Film,
  FolderOpen,
  HardDrive,
  Library,
  Lock,
  Music,
  Play,
  Plus,
  Sparkles,
  Star,
  Upload,
  Wand2,
} from 'lucide-react';
import type { StudioProjectSummary } from '../../utils/projectStore';
import {
  isAiAudioBackendConfigured,
  type AiActionResult,
} from '../aiAudioAdapter';
import type { AudioEntitlementConfig } from '../audioEntitlements';
import { FREE_SOUND_CATALOG, type ProceduralSoundMeta } from '../synthAndSounds';
import {
  DEFAULT_STYLE_PRESETS,
  SECTION_TAGS,
  type LeftRailTab,
  type LibraryTrackItem,
  type MusicalKey,
  type StyleConsistencyPreset,
} from '../types';

interface LeftComposerRailProps {
  activeTab: LeftRailTab;
  onTabChange: (tab: LeftRailTab) => void;
  entitlements: AudioEntitlementConfig;
  onUnlockPreviewPaid: () => void;
  onStartFreeStudio: () => void;
  bpm: number;
  musicalKey: MusicalKey;
  libraryItems: LibraryTrackItem[];
  savedAudioProjects: StudioProjectSummary[];
  customStylePresets: StyleConsistencyPreset[];
  onSaveStylePreset: (preset: StyleConsistencyPreset) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onAuditionSound: (assetId: string) => void;
  onAddProceduralToTimeline: (sound: ProceduralSoundMeta) => void;
  onAddLibraryItemToTimeline: (item: LibraryTrackItem) => void;
  onToggleStarItem: (itemId: string) => void;
  onSendLibraryItemToCut: (item: LibraryTrackItem) => void;
  onOpenProject: (projectId: string) => void;
  onGenerateAiSong: (payload: {
    mode: 'vibe' | 'lyrics';
    prompt: string;
    lyrics: string;
    instrumentalOnly: boolean;
    durationSec: number;
    stylePreset: StyleConsistencyPreset;
  }) => Promise<AiActionResult>;
  lastAiResult: AiActionResult | null;
  aiBusy: boolean;
}

const SOUND_CATEGORIES = ['All', 'Drums', 'Chords', 'Melody', 'Risers', 'SFX'] as const;

export function LeftComposerRail({
  activeTab,
  onTabChange,
  entitlements,
  onUnlockPreviewPaid,
  onStartFreeStudio,
  bpm,
  musicalKey,
  libraryItems,
  savedAudioProjects,
  customStylePresets,
  onSaveStylePreset,
  onUploadFiles,
  onAuditionSound,
  onAddProceduralToTimeline,
  onAddLibraryItemToTimeline,
  onToggleStarItem,
  onSendLibraryItemToCut,
  onOpenProject,
  onGenerateAiSong,
  lastAiResult,
  aiBusy,
}: LeftComposerRailProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [soundCategory, setSoundCategory] = useState<(typeof SOUND_CATEGORIES)[number]>('All');
  const [dragOver, setDragOver] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);

  // AI Composer state
  const [aiMode, setAiMode] = useState<'vibe' | 'lyrics'>('vibe');
  const [vibePrompt, setVibePrompt] = useState(
    'Warm sunset neo-soul groove with dusty Rhodes chords, crisp pocket drums, and airy vocal harmonies',
  );
  const [customLyrics, setCustomLyrics] = useState(
    '[Intro]\nSoft neon glow on studio glass\n[Verse]\nCounting down the tempo while the midnight passes\n[Chorus]\nTurn the signal up and let the melody breathe',
  );
  const [instrumentalOnly, setInstrumentalOnly] = useState(false);
  const [durationSec, setDurationSec] = useState(60);

  const allStylePresets = [...DEFAULT_STYLE_PRESETS, ...customStylePresets];
  const [selectedStyleId, setSelectedStyleId] = useState(allStylePresets[0].id);
  const selectedStyle =
    allStylePresets.find((p) => p.id === selectedStyleId) ?? allStylePresets[0];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const insertLyricsTag = (tag: string) => {
    setCustomLyrics((prev) => `${prev.trimEnd()}\n${tag}\n`);
  };

  const handleSaveCurrentStyle = () => {
    const label = vibePrompt.trim().split(' ').slice(0, 3).join(' ') || 'Custom Vibe';
    const next: StyleConsistencyPreset = {
      id: `custom-${Date.now().toString(36)}`,
      label,
      tags: vibePrompt.trim().slice(0, 80) || selectedStyle.tags,
      vocalStyle: instrumentalOnly ? 'Instrumental' : selectedStyle.vocalStyle,
    };
    onSaveStylePreset(next);
    setSelectedStyleId(next.id);
  };

  const filteredSounds =
    soundCategory === 'All'
      ? FREE_SOUND_CATALOG
      : FREE_SOUND_CATALOG.filter((s) => s.category === soundCategory);

  const visibleTracks = starredOnly
    ? libraryItems.filter((i) => i.starred)
    : libraryItems;

  return (
    <aside className="as-left-rail" aria-label="Composer and Library Rail">
      <div className="as-rail-tabs" role="tablist">
        <button
          id="audio-rail-tab-library"
          type="button"
          role="tab"
          aria-selected={activeTab === 'library'}
          className={`as-rail-tab ${activeTab === 'library' ? 'active' : ''}`}
          onClick={() => onTabChange('library')}
        >
          <Library size={13} />
          <span>Library</span>
        </button>
        <button
          id="audio-rail-tab-ai"
          type="button"
          role="tab"
          aria-selected={activeTab === 'ai'}
          className={`as-rail-tab ${activeTab === 'ai' ? 'active' : ''}`}
          onClick={() => onTabChange('ai')}
        >
          <Sparkles size={13} />
          <span>AI Composer</span>
          {!entitlements.isPaid && <Lock size={10} className="as-tab-lock" />}
        </button>
        <button
          id="audio-rail-tab-tracks"
          type="button"
          role="tab"
          aria-selected={activeTab === 'tracks'}
          className={`as-rail-tab ${activeTab === 'tracks' ? 'active' : ''}`}
          onClick={() => onTabChange('tracks')}
        >
          <Music size={13} />
          <span>Tracks</span>
          {libraryItems.length > 0 && (
            <span className="as-count-pill">{libraryItems.length}</span>
          )}
        </button>
      </div>

      <div className="as-rail-body">
        {/* TAB 1: LIBRARY / FREE SOUNDS */}
        {activeTab === 'library' && (
          <div className="as-rail-section-stack">
            <input
              ref={fileInputRef}
              id="audio-library-file-input"
              type="file"
              multiple
              accept=".mp3,.wav,.flac,.ogg,.m4a,audio/*"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <div
              id="audio-dropzone"
              className={`as-dropzone ${dragOver ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
            >
              <Upload size={16} />
              <div>
                <strong>Import Audio Files</strong>
                <span>Drop .mp3, .wav, .flac, .ogg, .m4a</span>
              </div>
            </div>

            <div className="as-subhead-row">
              <span className="as-subhead">Free Procedural Sounds</span>
              <span className="as-free-pill">Always Unlocked</span>
            </div>

            <div className="as-chip-row">
              {SOUND_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`as-chip-btn ${soundCategory === cat ? 'active' : ''}`}
                  onClick={() => setSoundCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="as-sound-list">
              {filteredSounds.map((sound) => (
                <div
                  key={sound.id}
                  className="as-sound-card"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-gleedwave-sound', sound.id);
                  }}
                >
                  <button
                    type="button"
                    className="as-sound-play"
                    style={{ borderColor: sound.color, color: sound.color }}
                    onClick={() => onAuditionSound(sound.id)}
                    title={`Audition ${sound.name}`}
                    aria-label={`Audition ${sound.name}`}
                  >
                    <Play size={11} />
                  </button>
                  <div className="as-sound-meta">
                    <div className="as-sound-name">{sound.name}</div>
                    <div className="as-sound-sub">
                      {sound.category} · {sound.durationSec}s · {sound.bpm} BPM
                    </div>
                  </div>
                  <button
                    type="button"
                    className="as-mini-add"
                    onClick={() => onAddProceduralToTimeline(sound)}
                    title="Add to Timeline"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              ))}
            </div>

            {/* Gleedwave Drive Pull */}
            <div className="as-drive-box">
              <div className="as-drive-box-top">
                <HardDrive size={14} />
                <strong>Gleedwave Drive</strong>
              </div>
              <p>Pull stems, vocals &amp; audio assets directly from drive.gleedwave.ai.</p>
              <a
                href="https://drive.gleedwave.ai"
                target="_blank"
                rel="noopener noreferrer"
                className="as-btn as-btn-subtle as-btn-full"
              >
                <span>Open drive.gleedwave.ai</span>
                <ExternalLink size={12} />
              </a>
            </div>

            {/* Saved Audio Projects */}
            {savedAudioProjects.length > 0 && (
              <div className="as-saved-block">
                <div className="as-subhead-row">
                  <span className="as-subhead">Saved Audio Projects</span>
                  <FolderOpen size={12} />
                </div>
                <div className="as-saved-list">
                  {savedAudioProjects.slice(0, 5).map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      className="as-saved-item"
                      onClick={() => onOpenProject(proj.id)}
                    >
                      <span>{proj.name}</span>
                      <small>{proj.summary ?? 'Audio Studio'}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AI COMPOSER (PAID TIER GATED — AISONGS + ELEVENLABS STYLE) */}
        {activeTab === 'ai' && (
          <div className="as-rail-section-stack">
            {!entitlements.isPaid ? (
              <div className="as-gate-banner" role="region" aria-label="Paid tier AI gate">
                <div className="as-gate-top">
                  <Crown size={15} />
                  <strong>AI Composer · Paid Tier</strong>
                </div>
                <p>
                  Preview mode active. Upgrade to Starter or Pro to unlock AI song generation, 2-variation output, stem separation, and section inpainting.
                </p>
                <div className="as-gate-actions">
                  <button
                    id="audio-ai-upgrade-cta"
                    type="button"
                    className="as-btn as-btn-primary as-btn-full"
                    onClick={onUnlockPreviewPaid}
                  >
                    <Sparkles size={13} />
                    <span>Upgrade to unlock AI generation</span>
                  </button>
                  <button
                    id="audio-ai-start-free-btn"
                    type="button"
                    className="as-btn as-btn-subtle as-btn-full"
                    onClick={onStartFreeStudio}
                  >
                    <span>Start playing in Free Studio</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="as-paid-status-pill">
                <Crown size={13} />
                <span>
                  {entitlements.tierLabel} ·{' '}
                  {isAiAudioBackendConfigured() ? 'Backend Connected' : 'Local Adapter Ready'}
                </span>
              </div>
            )}

            {/* Mode Switch: Describe a Vibe vs Custom Lyrics */}
            <div className="as-segmented">
              <button
                id="audio-ai-mode-vibe"
                type="button"
                className={`as-seg-btn ${aiMode === 'vibe' ? 'active' : ''}`}
                onClick={() => setAiMode('vibe')}
              >
                Describe a Vibe
              </button>
              <button
                id="audio-ai-mode-lyrics"
                type="button"
                className={`as-seg-btn ${aiMode === 'lyrics' ? 'active' : ''}`}
                onClick={() => setAiMode('lyrics')}
              >
                Custom Lyrics
              </button>
            </div>

            {aiMode === 'vibe' ? (
              <label className="as-field">
                <span className="as-field-label">Song Vibe &amp; Instrumentation</span>
                <textarea
                  id="audio-ai-vibe-input"
                  rows={4}
                  className="as-textarea"
                  value={vibePrompt}
                  onChange={(e) => setVibePrompt(e.target.value)}
                  placeholder="Describe genre, instruments, mood, vocal timbre, tempo…"
                />
              </label>
            ) : (
              <div className="as-field">
                <span className="as-field-label">Custom Lyrics &amp; Structure Tags</span>
                <div className="as-tag-bar">
                  {SECTION_TAGS.map((s) => (
                    <button
                      key={s.type}
                      type="button"
                      className="as-tag-pill"
                      onClick={() => insertLyricsTag(s.tag)}
                    >
                      {s.tag}
                    </button>
                  ))}
                </div>
                <textarea
                  id="audio-ai-lyrics-input"
                  rows={6}
                  className="as-textarea mono"
                  value={customLyrics}
                  onChange={(e) => setCustomLyrics(e.target.value)}
                  placeholder="[Verse]&#10;Write your lyrics here…"
                />
              </div>
            )}

            {/* Instrumental Toggle + Duration */}
            <div className="as-inline-row">
              <label className="as-toggle-label">
                <input
                  id="audio-ai-instrumental-toggle"
                  type="checkbox"
                  checked={instrumentalOnly}
                  onChange={(e) => setInstrumentalOnly(e.target.checked)}
                />
                <span>Instrumental Only</span>
              </label>
              <select
                id="audio-ai-duration-select"
                className="as-compact-select mono"
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                aria-label="Generation duration"
              >
                <option value={30}>30s</option>
                <option value={60}>60s</option>
                <option value={90}>90s</option>
                <option value={120}>2m</option>
                <option value={180}>3m</option>
              </select>
            </div>

            {/* Vocal / Style Consistency Chip Bar */}
            <div className="as-field">
              <div className="as-subhead-row">
                <span className="as-field-label">Vocal &amp; Style Consistency</span>
                <button
                  type="button"
                  className="as-link-btn"
                  onClick={handleSaveCurrentStyle}
                  disabled={!entitlements.isPaid}
                >
                  + Save Chip
                </button>
              </div>
              <div className="as-chip-row">
                {allStylePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`as-chip-btn ${selectedStyle.id === preset.id ? 'active' : ''}`}
                    onClick={() => setSelectedStyleId(preset.id)}
                    title={`${preset.vocalStyle}: ${preset.tags}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="as-style-hint">
                Vocal: <strong>{instrumentalOnly ? 'None (Instrumental)' : selectedStyle.vocalStyle}</strong> · {bpm} BPM · {musicalKey}
              </div>
            </div>

            {/* Generate 2 Variations CTA */}
            <button
              id="audio-ai-generate-btn"
              type="button"
              className={`as-btn as-btn-full ${entitlements.isPaid ? 'as-btn-primary' : 'as-btn-locked'}`}
              disabled={aiBusy}
              onClick={() =>
                void onGenerateAiSong({
                  mode: aiMode,
                  prompt: vibePrompt,
                  lyrics: customLyrics,
                  instrumentalOnly,
                  durationSec,
                  stylePreset: selectedStyle,
                })
              }
            >
              {entitlements.isPaid ? <Wand2 size={14} /> : <Lock size={13} />}
              <span>
                {aiBusy
                  ? 'Contacting AI Adapter…'
                  : entitlements.isPaid
                    ? 'Generate 2 Variations'
                    : 'Generate 2 Variations (Paid Tier)'}
              </span>
            </button>

            {/* Side-by-Side 2-Variation Preview / Honest Adapter Feedback */}
            <div className="as-variations-grid">
              <div className="as-var-card">
                <span className="as-var-tag">Take A</span>
                <small>
                  {entitlements.isPaid
                    ? isAiAudioBackendConfigured()
                      ? 'Ready for AI generation'
                      : 'Awaiting VITE_AUDIO_AI_API_URL'
                    : 'Locked on Free tier'}
                </small>
              </div>
              <div className="as-var-card">
                <span className="as-var-tag">Take B</span>
                <small>
                  {entitlements.isPaid
                    ? isAiAudioBackendConfigured()
                      ? 'Side-by-side alt mix'
                      : 'Awaiting VITE_AUDIO_AI_API_URL'
                    : 'Locked on Free tier'}
                </small>
              </div>
            </div>

            {lastAiResult && (
              <div
                id="audio-ai-adapter-status"
                className={`as-adapter-alert ${lastAiResult.ok ? 'ok' : 'info'}`}
                role="status"
              >
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>{lastAiResult.actionLabel}</strong>
                  <p>{lastAiResult.message}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MY TRACKS / STEMS */}
        {activeTab === 'tracks' && (
          <div className="as-rail-section-stack">
            <div className="as-subhead-row">
              <span className="as-subhead">My Tracks &amp; Stems</span>
              <button
                type="button"
                className={`as-chip-btn ${starredOnly ? 'active' : ''}`}
                onClick={() => setStarredOnly((p) => !p)}
              >
                <Star size={11} /> Favorites
              </button>
            </div>

            {visibleTracks.length === 0 ? (
              <div className="as-empty-card">
                <Music size={20} />
                <strong>No custom tracks yet</strong>
                <p>
                  Upload audio, record your microphone, or bounce a synth/drum loop to collect tracks &amp; stems here.
                </p>
                <button
                  type="button"
                  className="as-btn as-btn-subtle"
                  onClick={() => onTabChange('library')}
                >
                  Browse Free Sounds
                </button>
              </div>
            ) : (
              <div className="as-track-items">
                {visibleTracks.map((item) => (
                  <div key={item.id} className="as-mytrack-card">
                    <div className="as-mytrack-head">
                      <button
                        type="button"
                        className="as-sound-play"
                        onClick={() => onAuditionSound(item.assetId)}
                        title={`Play ${item.name}`}
                      >
                        <Play size={11} />
                      </button>
                      <div className="as-sound-meta">
                        <div className="as-sound-name">{item.name}</div>
                        <div className="as-sound-sub">
                          {item.durationSec.toFixed(1)}s · {item.bpm} BPM · {item.source}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`as-star-btn ${item.starred ? 'starred' : ''}`}
                        onClick={() => onToggleStarItem(item.id)}
                        aria-label={item.starred ? 'Unstar track' : 'Star track'}
                      >
                        <Star size={13} fill={item.starred ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    <div className="as-mini-wave" aria-hidden="true">
                      {(item.peaks.length > 0 ? item.peaks.slice(0, 28) : [0.4, 0.7, 0.5, 0.8, 0.6, 0.3, 0.75, 0.5]).map(
                        (p, idx) => (
                          <span
                            key={idx}
                            style={{ height: `${Math.max(16, Math.round(p * 100))}%` }}
                          />
                        ),
                      )}
                    </div>

                    <div className="as-mytrack-actions">
                      <button
                        type="button"
                        className="as-btn as-btn-xs"
                        onClick={() => onAddLibraryItemToTimeline(item)}
                      >
                        <Plus size={12} /> Timeline
                      </button>
                      <button
                        type="button"
                        className="as-btn as-btn-xs"
                        onClick={() => onSendLibraryItemToCut(item)}
                      >
                        <Film size={12} /> Send to /cut
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
