import {
  Film,
  Type,
  Captions,
  Sparkles,
  Volume2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Upload,
  Plus,
  Wand2,
  Layers,
  Droplets,
  Palette,
} from 'lucide-react';
import type { EffectLayerPreset, TimelineState, TrackId } from '../core/schema.ts';
import { TITLE_PRESETS } from '../graphics/titleTemplates.ts';
import type { TitlePresetId } from '../graphics/titleTemplates.ts';

export type LeftRailTab = 'media' | 'titles' | 'captions' | 'effects' | 'audio' | 'settings';

export interface ProjectSettings {
  resolution: '1920x1080' | '1280x720' | '3840x2160' | '1080x1920';
  fps: 24 | 30 | 60;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5';
}

interface LeftToolRailProps {
  activeTab: LeftRailTab;
  collapsed: boolean;
  onSelectTab: (tab: LeftRailTab) => void;
  onToggleCollapse: () => void;
  mediaName: string;
  timelineState: TimelineState;
  selectedClip: { trackId: TrackId; clipId: string } | null;
  onSelectClip: (trackId: TrackId, clipId: string) => void;
  onLoadMedia: () => void;
  onAddEffectLayer: (preset: EffectLayerPreset) => void;
  lutPresetId: string;
  onSelectLutPreset: (id: string) => void;
  builtinLuts: Record<string, { label: string; cube: string | null }>;
  onUploadLut: () => void;
  titlePreset: TitlePresetId;
  onSelectTitlePreset: (preset: TitlePresetId) => void;
  titleText: string;
  onChangeTitleText: (val: string) => void;
  captionCueCount: number;
  autoCaptionRunning: boolean;
  onRunAutoCaptions: () => void;
  onOpenGraphicsInspector: () => void;
  loudnessLufs: number;
  audioMuted: boolean;
  onToggleAudioMute: () => void;
  onAutoNormalizeAudio: () => void;
  onOpenAudioInspector: () => void;
  settings: ProjectSettings;
  onChangeSettings: (patch: Partial<ProjectSettings>) => void;
}

const RAIL_ITEMS: ReadonlyArray<{ id: LeftRailTab; label: string; Icon: typeof Film }> = [
  { id: 'media', label: 'Media', Icon: Film },
  { id: 'titles', label: 'Text / Titles', Icon: Type },
  { id: 'captions', label: 'Captions', Icon: Captions },
  { id: 'effects', label: 'Effects / LUTs', Icon: Sparkles },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export function LeftToolRail({
  activeTab,
  collapsed,
  onSelectTab,
  onToggleCollapse,
  mediaName,
  timelineState,
  selectedClip,
  onSelectClip,
  onLoadMedia,
  onAddEffectLayer,
  lutPresetId,
  onSelectLutPreset,
  builtinLuts,
  onUploadLut,
  titlePreset,
  onSelectTitlePreset,
  titleText,
  onChangeTitleText,
  captionCueCount,
  autoCaptionRunning,
  onRunAutoCaptions,
  onOpenGraphicsInspector,
  loudnessLufs,
  audioMuted,
  onToggleAudioMute,
  onAutoNormalizeAudio,
  onOpenAudioInspector,
  settings,
  onChangeSettings,
}: LeftToolRailProps) {
  const allClips = timelineState.tracks.flatMap((t) =>
    t.clips.map((c) => ({ trackId: t.id, trackKind: t.kind, clip: c }))
  );

  return (
    <aside className="cutv2-rail-shell" aria-label="Cut Tool Rail">
      {/* Vertical Icon Rail (matches /photo charcoal rail) */}
      <nav className="cutv2-icon-rail" role="tablist" aria-label="Tool Panels">
        {RAIL_ITEMS.map(({ id, label, Icon }) => {
          const isActive = !collapsed && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={label}
              data-rail-tab={id}
              title={label}
              onClick={() => {
                if (activeTab === id && !collapsed) {
                  onToggleCollapse();
                } else {
                  onSelectTab(id);
                }
              }}
              className={`cutv2-rail-btn ${isActive ? 'active' : ''}`}
            >
              <Icon size={16} />
              <span className="cutv2-rail-btn-label">{label.split(' ')[0]}</span>
            </button>
          );
        })}

        <div style={{ flex: 1 }} />

        <button
          type="button"
          className="cutv2-rail-btn"
          data-testid="toggle-left-rail"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand Tool Panel' : 'Collapse Tool Panel'}
          aria-label={collapsed ? 'Expand Tool Panel' : 'Collapse Tool Panel'}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </nav>

      {/* Collapsible Drawer Panel */}
      {!collapsed && (
        <div className="cutv2-rail-panel" data-testid="left-rail-panel" data-active-tab={activeTab}>
          <div className="cutv2-rail-panel-header">
            <span className="cutv2-rail-panel-title">
              {RAIL_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Tools'}
            </span>
            <button
              type="button"
              className="cutv2-icon-btn"
              onClick={onToggleCollapse}
              title="Collapse panel"
              aria-label="Collapse panel"
              style={{ height: 22, minWidth: 22, padding: 0 }}
            >
              <ChevronLeft size={12} />
            </button>
          </div>

          <div className="cutv2-rail-panel-body">
            {activeTab === 'media' && (
              <>
                <button
                  type="button"
                  onClick={onLoadMedia}
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    height: 30,
                    borderRadius: 5,
                    border: '1px solid #2563eb',
                    background: 'rgba(37, 99, 235, 0.18)',
                    color: '#93c5fd',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Upload size={13} /> Load Media
                </button>

                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: '#71717a',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginTop: 4,
                  }}
                >
                  Project Clips ({allClips.length})
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {allClips.map(({ trackId, trackKind, clip }) => {
                    const isSel =
                      selectedClip?.trackId === trackId && selectedClip?.clipId === clip.id;
                    const pillColor =
                      trackKind === 'fx'
                        ? '#c084fc'
                        : trackKind === 'video'
                          ? '#93c5fd'
                          : '#6ee7b7';
                    return (
                      <button
                        key={`${trackId}-${clip.id}`}
                        type="button"
                        onClick={() => onSelectClip(trackId, clip.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          padding: '7px 8px',
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: isSel ? '#3b82f6' : '#27272a',
                          background: isSel ? 'rgba(37, 99, 235, 0.14)' : '#171717',
                          color: '#e4e4e7',
                          fontSize: 11,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flex: 1,
                          }}
                        >
                          {trackId === 'V1' && clip.id === 'v1-main-1' ? mediaName : clip.name}
                        </span>
                        <span
                          className="cutv2-mono"
                          style={{
                            fontSize: 9.5,
                            fontWeight: 600,
                            color: pillColor,
                            padding: '1px 5px',
                            borderRadius: 3,
                            background: '#09090b',
                            border: '1px solid #27272a',
                            flexShrink: 0,
                          }}
                        >
                          {trackId}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeTab === 'titles' && (
              <>
                <div style={{ fontSize: 11, color: '#a1a1aa', lineHeight: 1.4 }}>
                  Select a motion title template to display over your sequence.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                  {(Object.keys(TITLE_PRESETS) as TitlePresetId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onSelectTitlePreset(id);
                        onOpenGraphicsInspector();
                      }}
                      style={{
                        padding: '8px 9px',
                        borderRadius: 5,
                        border: '1px solid',
                        borderColor: titlePreset === id ? '#2563eb' : '#27272a',
                        background: titlePreset === id ? 'rgba(37, 99, 235, 0.18)' : '#171717',
                        color: titlePreset === id ? '#fafafa' : '#d4d4d8',
                        fontSize: 11.5,
                        fontWeight: 500,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      {TITLE_PRESETS[id].label}
                    </button>
                  ))}
                </div>

                <label style={{ fontSize: 10.5, color: '#a1a1aa', marginTop: 4 }}>
                  Quick Headline
                </label>
                <input
                  type="text"
                  value={titleText}
                  onChange={(e) => onChangeTitleText(e.target.value)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 5,
                    border: '1px solid #27272a',
                    background: '#09090b',
                    color: '#f8fafc',
                    fontSize: 11.5,
                  }}
                />
              </>
            )}

            {activeTab === 'captions' && (
              <>
                <div
                  style={{
                    padding: 9,
                    borderRadius: 6,
                    border: '1px solid #27272a',
                    background: '#171717',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: '#f4f4f5' }}>
                    Whisper Auto-Captions
                  </div>
                  <div style={{ fontSize: 11, color: '#a1a1aa', lineHeight: 1.4 }}>
                    Lazy-loads the browser Whisper worker on demand. Active cues:{' '}
                    <strong style={{ color: '#e4e4e7' }}>{captionCueCount}</strong>
                  </div>
                  <button
                    type="button"
                    disabled={autoCaptionRunning}
                    onClick={onRunAutoCaptions}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      height: 28,
                      borderRadius: 5,
                      border: '1px solid #2563eb',
                      background: '#2563eb',
                      color: '#ffffff',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: autoCaptionRunning ? 'wait' : 'pointer',
                    }}
                  >
                    <Sparkles size={12} />
                    {autoCaptionRunning ? 'Transcribing…' : 'Generate Auto-Captions'}
                  </button>
                </div>

                <button
                  type="button"
                  className="cutv2-icon-btn"
                  onClick={onOpenGraphicsInspector}
                  style={{ width: '100%', height: 28 }}
                >
                  Edit SRT / VTT in Inspector
                </button>
              </>
            )}

            {activeTab === 'effects' && (
              <>
                <button
                  type="button"
                  data-testid="left-add-fx-layer"
                  onClick={() => onAddEffectLayer('colorGrade')}
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    height: 30,
                    borderRadius: 5,
                    border: '1px solid rgba(168, 85, 247, 0.55)',
                    background: 'rgba(147, 51, 234, 0.22)',
                    color: '#e9d5ff',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={13} /> Add Effect Layer
                </button>

                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: '#71717a',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginTop: 4,
                  }}
                >
                  Non-Destructive FX Presets
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {(
                    [
                      ['empty', 'Add Empty Effect Layer', Plus],
                      ['colorGrade', 'Color Grade & Vignette', Palette],
                      ['chromaKey', 'VFX Chroma Key Layer', Layers],
                      ['blur', 'Blur / Filter Layer', Droplets],
                      ['lut', 'Film .cube LUT Layer', Wand2],
                    ] as const
                  ).map(([preset, label, Icon]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onAddEffectLayer(preset)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '7px 9px',
                        borderRadius: 5,
                        border: '1px solid #27272a',
                        background: '#171717',
                        color: '#e4e4e7',
                        fontSize: 11,
                        fontWeight: 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <Icon size={13} style={{ color: '#c084fc', flexShrink: 0 }} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: '#71717a',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginTop: 6,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>.cube LUTs</span>
                  <button
                    type="button"
                    onClick={onUploadLut}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#93c5fd',
                      fontSize: 10.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    + Upload
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {Object.entries(builtinLuts).map(([id, entry]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectLutPreset(id)}
                      style={{
                        padding: '6px 8px',
                        borderRadius: 5,
                        border: '1px solid',
                        borderColor: lutPresetId === id ? '#2563eb' : '#27272a',
                        background: lutPresetId === id ? 'rgba(37, 99, 235, 0.16)' : '#171717',
                        color: lutPresetId === id ? '#fafafa' : '#d4d4d8',
                        fontSize: 11,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {activeTab === 'audio' && (
              <>
                <div
                  style={{
                    padding: 9,
                    borderRadius: 6,
                    border: '1px solid #27272a',
                    background: '#171717',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 10.5, color: '#71717a', textTransform: 'uppercase' }}>
                    Integrated Loudness
                  </div>
                  <div className="cutv2-mono" style={{ fontSize: 16, fontWeight: 700, color: '#6ee7b7' }}>
                    {loudnessLufs.toFixed(1)} LUFS
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="cutv2-icon-btn"
                      onClick={onAutoNormalizeAudio}
                      style={{ flex: 1, height: 26, fontSize: 11 }}
                    >
                      Target -14
                    </button>
                    <button
                      type="button"
                      className="cutv2-icon-btn"
                      onClick={onToggleAudioMute}
                      style={{
                        flex: 1,
                        height: 26,
                        fontSize: 11,
                        borderColor: audioMuted ? '#ef4444' : '#27272a',
                        color: audioMuted ? '#fca5a5' : '#d4d4d8',
                      }}
                    >
                      {audioMuted ? 'Unmute' : 'Mute'}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  onClick={onOpenAudioInspector}
                  style={{ width: '100%', height: 28 }}
                >
                  Open Channel Strip in Inspector
                </button>
              </>
            )}

            {activeTab === 'settings' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <label htmlFor="cutv2-res-select" style={{ fontSize: 11, color: '#a1a1aa' }}>
                    Sequence Resolution
                  </label>
                  <select
                    id="cutv2-res-select"
                    value={settings.resolution}
                    onChange={(e) =>
                      onChangeSettings({
                        resolution: e.target.value as ProjectSettings['resolution'],
                      })
                    }
                    style={{
                      padding: '6px 8px',
                      borderRadius: 5,
                      border: '1px solid #27272a',
                      background: '#09090b',
                      color: '#f8fafc',
                      fontSize: 11.5,
                    }}
                  >
                    <option value="1920x1080">1920 × 1080 (Full HD)</option>
                    <option value="1280x720">1280 × 720 (HD)</option>
                    <option value="3840x2160">3840 × 2160 (4K UHD)</option>
                    <option value="1080x1920">1080 × 1920 (Vertical)</option>
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span style={{ fontSize: 11, color: '#a1a1aa' }}>Frame Rate (FPS)</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                    {([24, 30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onChangeSettings({ fps })}
                        style={{
                          height: 26,
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: settings.fps === fps ? '#2563eb' : '#27272a',
                          background: settings.fps === fps ? 'rgba(37, 99, 235, 0.2)' : '#171717',
                          color: settings.fps === fps ? '#fafafa' : '#a1a1aa',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {fps} fps
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span style={{ fontSize: 11, color: '#a1a1aa' }}>Aspect Ratio</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 5 }}>
                    {(['16:9', '9:16', '1:1', '4:5'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => onChangeSettings({ aspectRatio: ratio })}
                        style={{
                          height: 26,
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: settings.aspectRatio === ratio ? '#2563eb' : '#27272a',
                          background:
                            settings.aspectRatio === ratio ? 'rgba(37, 99, 235, 0.2)' : '#171717',
                          color: settings.aspectRatio === ratio ? '#fafafa' : '#a1a1aa',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
