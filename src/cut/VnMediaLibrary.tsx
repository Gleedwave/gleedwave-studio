import { useMemo, useState } from 'react';
import {
  FolderOpen,
  Shapes,
  Type,
  Music,
  Wand2,
  Plus,
  Search,
  ArrowUpDown,
  Filter,
  Star,
  Film,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Radio,
  Bell,
  RectangleHorizontal,
  ArrowUpRight,
  Stamp,
  Palette,
  Video,
  Subtitles,
} from 'lucide-react';
import {
  OVERLAY_ELEMENT_PRESETS,
  type CaptionCue,
  type CaptionStyle,
  type MediaAsset,
  type OverlayClip,
  type SampleClipId,
  type TextClip,
  type TransitionKind,
  type VideoClip,
  fmtBadgeDuration,
} from './types';
import { SAMPLE_CLIP_CATALOG } from './mediaUtils';
import { BUILTIN_SFX_PRESETS, type BuiltinSfxId } from './sfxGenerator';
import type { BrandKit } from '../utils/brainStore';
import { CaptionsPanel } from './CaptionsPanel';

export type VnLibraryTab =
  | 'media'
  | 'elements'
  | 'text'
  | 'captions'
  | 'audio'
  | 'transitions';
type MediaSubFilter = 'default' | 'video' | 'audio' | 'stills' | 'favorites' | 'stocks';
type SortMode = 'newest' | 'name' | 'duration';
type KindFilter = 'all' | 'video' | 'audio' | 'image';

export interface TitlePresetItem {
  id: string;
  label: string;
  desc: string;
  clip: Omit<TextClip, 'id' | 'track' | 'start'>;
}

export interface TransitionPresetItem {
  kind: TransitionKind;
  label: string;
  desc: string;
  duration: number;
}

interface VnMediaLibraryProps {
  width: number;
  activeTab: VnLibraryTab;
  onChangeTab: (tab: VnLibraryTab) => void;
  mediaBin: MediaAsset[];
  importingMedia: boolean;
  generatingSampleId: SampleClipId | null;
  generatingSfxId?: BuiltinSfxId | null;
  titlePresets: TitlePresetItem[];
  transitionPresets: TransitionPresetItem[];
  activeTargetV1: VideoClip | null;
  activeBrandKit: BrandKit;
  playhead: number;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  captionsVisible: boolean;
  onToggleCaptionsVisible: () => void;
  onReplaceCaptionCues: (cues: CaptionCue[]) => void;
  onAddCaptionCue: () => void;
  onUpdateCaptionCue: (id: string, patch: Partial<CaptionCue>) => void;
  onDeleteCaptionCue: (id: string) => void;
  onUpdateCaptionStyle: (patch: Partial<CaptionStyle>) => void;
  onSeekTo: (time: number) => void;
  onExportSrt: () => void;
  onStatus: (msg: string) => void;
  onOpenRecorder: () => void;
  onTriggerImport: () => void;
  onGenerateSample: (sampleId: SampleClipId) => void;
  onGenerateSfx?: (sfxId: BuiltinSfxId) => void;
  onAddAssetToTimeline: (asset: MediaAsset, explicitTrack?: 'V1' | 'V2' | 'A1' | 'A2') => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => void;
  onAddTitlePreset: (preset: Omit<TextClip, 'id' | 'track' | 'start'>) => void;
  onDropBrandLogo: () => void;
  onAddBrandIntroCard: () => void;
  onApplyTransition: (kind: TransitionKind, duration: number, label: string) => void;
}

function OverlayGlyph({ kind, color }: { kind: OverlayClip['kind']; color: string }) {
  if (kind === 'rec-dot') return <Radio size={18} color={color} />;
  if (kind === 'subscribe-pill') return <Bell size={18} color={color} />;
  if (kind === 'cinema-bars') return <RectangleHorizontal size={18} color="#cbd5e1" />;
  if (kind === 'sparkle-badge') return <Sparkles size={18} color={color} />;
  return <ArrowUpRight size={18} color={color} />;
}

export function VnMediaLibrary({
  width,
  activeTab,
  onChangeTab,
  mediaBin = [],
  importingMedia,
  generatingSampleId,
  generatingSfxId = null,
  titlePresets,
  transitionPresets,
  activeTargetV1,
  activeBrandKit,
  playhead,
  captionCues = [],
  captionStyle,
  captionsVisible,
  onToggleCaptionsVisible,
  onReplaceCaptionCues,
  onAddCaptionCue,
  onUpdateCaptionCue,
  onDeleteCaptionCue,
  onUpdateCaptionStyle,
  onSeekTo,
  onExportSrt,
  onStatus,
  onOpenRecorder,
  onTriggerImport,
  onGenerateSample,
  onGenerateSfx,
  onAddAssetToTimeline,
  onAddOverlayPreset,
  onAddTitlePreset,
  onDropBrandLogo,
  onAddBrandIntroCard,
  onApplyTransition,
}: VnMediaLibraryProps) {
  const [subFilter, setSubFilter] = useState<MediaSubFilter>('default');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([
    'stock:windy-horizon',
    'stock:neon-city-grid',
  ]);

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'newest' ? 'name' : prev === 'name' ? 'duration' : 'newest',
    );
  };

  const cycleKind = () => {
    setKindFilter((prev) =>
      prev === 'all'
        ? 'video'
        : prev === 'video'
          ? 'audio'
          : prev === 'audio'
            ? 'image'
            : 'all',
    );
  };

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...(mediaBin ?? [])];
    if (activeTab === 'audio') {
      list = list.filter((a) => a.kind === 'audio');
    } else if (subFilter === 'video') {
      list = list.filter((a) => a.kind === 'video');
    } else if (subFilter === 'audio') {
      list = list.filter((a) => a.kind === 'audio');
    } else if (subFilter === 'stills') {
      list = list.filter((a) => a.kind === 'image');
    } else if (kindFilter !== 'all') {
      list = list.filter((a) => a.kind === kindFilter);
    }
    if (subFilter === 'favorites' && activeTab === 'media') {
      list = list.filter((a) => favoriteIds.includes(a.id));
    }
    if (q) {
      list = list.filter((a) => a.name.toLowerCase().includes(q));
    }
    if (sortMode === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === 'duration') {
      list.sort((a, b) => b.duration - a.duration);
    }
    return list;
  }, [mediaBin, activeTab, kindFilter, subFilter, favoriteIds, searchQuery, sortMode]);

  const filteredStocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...SAMPLE_CLIP_CATALOG];
    if (activeTab === 'audio' || subFilter === 'audio') {
      list = list.filter((s) => s.kind === 'audio');
    } else if (subFilter === 'video') {
      list = list.filter((s) => s.kind === 'video');
    } else if (subFilter === 'stills' || kindFilter === 'image') {
      list = [];
    } else if (kindFilter === 'video' || kindFilter === 'audio') {
      list = list.filter((s) => s.kind === kindFilter);
    }
    if (subFilter === 'favorites' && activeTab === 'media') {
      list = list.filter((s) => favoriteIds.includes(`stock:${s.id}`));
    }
    if (q) {
      list = list.filter(
        (s) =>
          s.label.toLowerCase().includes(q) || s.tagline.toLowerCase().includes(q),
      );
    }
    if (sortMode === 'name') {
      list.sort((a, b) => a.label.localeCompare(b.label));
    } else if (sortMode === 'duration') {
      list.sort((a, b) => b.duration - a.duration);
    }
    return list;
  }, [activeTab, kindFilter, subFilter, favoriteIds, searchQuery, sortMode]);

  const showUserGrid =
    activeTab === 'media' && subFilter !== 'stocks' && filteredAssets.length > 0;
  const showStockGrid = activeTab === 'media' && subFilter !== 'stills';

  return (
    <aside
      className="vn-library-panel"
      style={{ width }}
      aria-label="Media and Asset Library"
    >
      {/* Top Horizontal Icon Tabs: Media | Elements | Text | Captions | Audio | Trans */}
      <div className="vn-lib-tabs six-tabs" role="tablist">
        {(
          [
            ['media', 'Media', FolderOpen],
            ['elements', 'Elem', Shapes],
            ['text', 'Text', Type],
            ['captions', 'SRT', Subtitles],
            ['audio', 'Audio', Music],
            ['transitions', 'Trans', Wand2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`edit-bin-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`vn-lib-tab ${activeTab === id ? 'active' : ''}`}
            onClick={() => onChangeTab(id)}
            title={id === 'captions' ? 'Captions / SRT Subtitles' : label}
          >
            <Icon size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Smart Bins Sub-filter strip for Media: All | Video | Audio | Stills | Favorites | Stocks */}
      {activeTab === 'media' && (
        <div className="vn-lib-substrip smart-bins" role="tablist" aria-label="Smart Bins">
          {(
            [
              ['default', 'All'],
              ['video', 'Video'],
              ['audio', 'Audio'],
              ['stills', 'Stills'],
              ['favorites', 'Fav'],
              ['stocks', 'Stocks'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`vn-subfilter-${id}`}
              type="button"
              role="tab"
              aria-selected={subFilter === id}
              className={`vn-subpill ${subFilter === id ? 'active' : ''}`}
              onClick={() => setSubFilter(id)}
            >
              {id === 'favorites' && <Star size={9} />}
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Action row: + Import | Record | Search | Sort | Filter */}
      {(activeTab === 'media' || activeTab === 'audio') && (
        <div className="vn-lib-action-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <button
              id="cut-import-btn"
              type="button"
              className="vn-import-btn"
              onClick={onTriggerImport}
              disabled={importingMedia}
            >
              {importingMedia ? (
                <Loader2 size={12} className="spin" />
              ) : (
                <Plus size={13} />
              )}
              <span>Import</span>
            </button>

            {activeTab === 'media' && (
              <button
                id="cut-record-btn"
                type="button"
                className="vn-record-btn"
                onClick={onOpenRecorder}
                title="Record Screen or Webcam directly into Media Library"
              >
                <Video size={12} />
                <span>Record</span>
              </button>
            )}
          </div>

          <div className="vn-lib-action-icons">
            <button
              id="vn-lib-search-btn"
              type="button"
              className={`vn-icon-chip ${searchOpen ? 'active' : ''}`}
              title="Search media assets"
              onClick={() => setSearchOpen((v) => !v)}
            >
              <Search size={12} />
            </button>
            <button
              id="vn-lib-sort-btn"
              type="button"
              className={`vn-icon-chip ${sortMode !== 'newest' ? 'active' : ''}`}
              title={`Sort: ${sortMode} (click to cycle)`}
              onClick={cycleSort}
            >
              <ArrowUpDown size={12} />
            </button>
            {activeTab === 'media' && (
              <button
                id="vn-lib-filter-btn"
                type="button"
                className={`vn-icon-chip ${kindFilter !== 'all' ? 'active' : ''}`}
                title={`Filter type: ${kindFilter} (click to cycle)`}
                onClick={cycleKind}
              >
                <Filter size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {searchOpen && (activeTab === 'media' || activeTab === 'audio') && (
        <div className="vn-lib-search-wrap">
          <input
            id="vn-lib-search-input"
            type="text"
            className="cut-nle-input"
            placeholder="Filter clips…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
        </div>
      )}

      {/* Scrollable Library Body */}
      <div className="vn-lib-body">
        {activeTab === 'media' && (
          <>
            {showUserGrid && (
              <div className="vn-lib-section">
                <div className="vn-lib-section-label">
                  <span>Project Media</span>
                  <span className="mono">{filteredAssets.length}</span>
                </div>
                <div className="vn-media-grid-3">
                  {filteredAssets.map((asset) => {
                    const isFav = favoriteIds.includes(asset.id);
                    return (
                      <div
                        key={asset.id}
                        className="vn-media-tile"
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData('text/gleedwave-asset-id', asset.id)
                        }
                        onClick={() => onAddAssetToTimeline(asset)}
                        title={`${asset.name} — Click or drag onto timeline`}
                      >
                        <div className="vn-media-thumb">
                          {asset.kind === 'audio' ? (
                            <div className="vn-tile-wave">
                              {(asset.waveform ?? []).slice(0, 18).map((pk, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    height: `${Math.max(18, Math.round(pk * 100))}%`,
                                  }}
                                />
                              ))}
                            </div>
                          ) : (asset.thumbnails ?? [])[0] ? (
                            <img
                              src={(asset.thumbnails ?? [])[0]}
                              alt={asset.name}
                              draggable={false}
                            />
                          ) : (
                            <Film size={16} color="#64748b" />
                          )}

                          <button
                            type="button"
                            className={`vn-tile-fav ${isFav ? 'active' : ''}`}
                            title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(asset.id);
                            }}
                          >
                            <Star size={9} fill={isFav ? 'currentColor' : 'none'} />
                          </button>

                          <span className="vn-tile-dur mono">
                            {fmtBadgeDuration(asset.duration)}
                          </span>

                          <span className="vn-tile-add-badge">
                            <Plus size={10} />
                          </span>
                        </div>
                        <div className="vn-tile-name">
                          {asset.kind === 'image' ? (
                            <ImageIcon size={9} color="#38bdf8" />
                          ) : asset.kind === 'audio' ? (
                            <Music size={9} color="#2dd4bf" />
                          ) : null}
                          <span>{asset.name}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {showStockGrid && (
              <div className="vn-lib-section">
                <div className="vn-lib-section-label">
                  <span>My Stocks · CC0 Local</span>
                  <span className="mono">{filteredStocks.length}</span>
                </div>
                {filteredStocks.length === 0 ? (
                  <div className="cut-bin-empty">
                    No matching clips in this filter.
                  </div>
                ) : (
                  <div className="vn-media-grid-3">
                    {filteredStocks.map((sample) => {
                      const favKey = `stock:${sample.id}`;
                      const isFav = favoriteIds.includes(favKey);
                      const isBusy = generatingSampleId === sample.id;
                      return (
                        <div
                          key={sample.id}
                          id={`cut-sample-${sample.id}`}
                          className={`vn-media-tile stock ${isBusy ? 'busy' : ''}`}
                          onClick={() => {
                            if (generatingSampleId === null) {
                              onGenerateSample(sample.id);
                            }
                          }}
                          title={`${sample.label} · ${sample.tagline} (Click to add)`}
                        >
                          <div
                            className="vn-media-thumb"
                            style={{ background: sample.swatch }}
                          >
                            <div className="vn-stock-center-icon">
                              {isBusy ? (
                                <Loader2 size={15} className="spin" color="#ffffff" />
                              ) : sample.kind === 'audio' ? (
                                <Music size={14} color="#ffffff" />
                              ) : (
                                <Sparkles size={14} color="#ffffff" />
                              )}
                            </div>

                            <button
                              type="button"
                              className={`vn-tile-fav ${isFav ? 'active' : ''}`}
                              title={isFav ? 'Unstar stock' : 'Star stock'}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(favKey);
                              }}
                            >
                              <Star size={9} fill={isFav ? 'currentColor' : 'none'} />
                            </button>

                            <span className="vn-tile-dur mono">
                              {fmtBadgeDuration(sample.duration)}
                            </span>

                            <span className="vn-tile-add-badge">
                              <Plus size={10} />
                            </span>
                          </div>
                          <div className="vn-tile-name">
                            <span>{sample.label}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'elements' && (
          <div className="vn-lib-section">
            <div className="vn-brand-quick-card" id="cut-lib-brand-card">
              <div className="vn-brand-quick-head">
                <span className="vn-brand-quick-title">
                  <Palette size={12} />
                  <span>{activeBrandKit.name}</span>
                </span>
                <span className="vn-brand-dots">
                  <i style={{ background: activeBrandKit.primaryColor }} />
                  <i style={{ background: activeBrandKit.secondaryColor }} />
                  <i style={{ background: activeBrandKit.accentColor }} />
                </span>
              </div>
              <div className="vn-brand-quick-actions">
                <button
                  id="cut-lib-drop-brand-logo"
                  type="button"
                  className="vn-brand-quick-btn"
                  onClick={onDropBrandLogo}
                  title="Drop active Brand Kit logo watermark onto O1"
                >
                  <Stamp size={12} />
                  <span>+ Brand Logo</span>
                </button>
                <button
                  id="cut-lib-add-brand-intro"
                  type="button"
                  className="vn-brand-quick-btn accent"
                  onClick={onAddBrandIntroCard}
                  title="Insert brand-colored intro title card onto T1"
                >
                  <Sparkles size={12} />
                  <span>+ Intro Colors</span>
                </button>
              </div>
            </div>

            <div className="vn-lib-section-label">
              <span>Overlay Elements (O1)</span>
              <span className="mono">{OVERLAY_ELEMENT_PRESETS.length}</span>
            </div>
            <div className="vn-elements-grid">
              {OVERLAY_ELEMENT_PRESETS.map((preset) => (
                <button
                  key={preset.kind}
                  id={`vn-element-${preset.kind}`}
                  type="button"
                  className="vn-element-card"
                  onClick={() => onAddOverlayPreset(preset)}
                  title={preset.desc}
                >
                  <span className="vn-element-icon">
                    <OverlayGlyph kind={preset.kind} color={preset.accentColor} />
                  </span>
                  <span className="vn-element-title">{preset.label}</span>
                  <span className="vn-element-sub">{preset.duration}s · O1</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'text' && (
          <div className="vn-lib-section">
            <div className="vn-lib-section-label">
              <span>Titles &amp; Captions (T1)</span>
              <span className="mono">{titlePresets.length}</span>
            </div>
            <div className="vn-stack-list">
              {titlePresets.map((tpl) => (
                <button
                  key={tpl.id}
                  id={`vn-title-preset-${tpl.id}`}
                  type="button"
                  className="cut-text-preset"
                  onClick={() => onAddTitlePreset(tpl.clip)}
                >
                  <div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 650 }}>
                      {tpl.label}
                    </div>
                    <div style={{ fontSize: '0.65rem', opacity: 0.68 }}>
                      {tpl.desc}
                    </div>
                  </div>
                  <Plus size={13} color="#3b82f6" />
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'captions' && (
          <CaptionsPanel
            cues={captionCues}
            style={captionStyle}
            visible={captionsVisible}
            playhead={playhead}
            activeBrandKit={activeBrandKit}
            onToggleVisible={onToggleCaptionsVisible}
            onReplaceCues={onReplaceCaptionCues}
            onAddCue={onAddCaptionCue}
            onUpdateCue={onUpdateCaptionCue}
            onDeleteCue={onDeleteCaptionCue}
            onUpdateStyle={onUpdateCaptionStyle}
            onSeekTo={onSeekTo}
            onExportSrt={onExportSrt}
            onStatus={onStatus}
          />
        )}

        {activeTab === 'audio' && (
          <div className="vn-lib-section">
            {onGenerateSfx && (
              <>
                <div className="vn-lib-section-label">
                  <span>Built-in Royalty-Free SFX (A2)</span>
                  <span className="mono">{BUILTIN_SFX_PRESETS.length}</span>
                </div>
                <div className="vn-sfx-grid">
                  {BUILTIN_SFX_PRESETS.map((sfx) => {
                    const busy = generatingSfxId === sfx.id;
                    const dotColor =
                      sfx.category === 'UI'
                        ? '#38bdf8'
                        : sfx.category === 'Transition'
                          ? '#a78bfa'
                          : sfx.category === 'Impact'
                            ? '#f43f5e'
                            : '#34d399';
                    return (
                      <button
                        key={sfx.id}
                        id={`cut-sfx-${sfx.id}`}
                        type="button"
                        className="vn-sfx-card"
                        disabled={generatingSfxId !== null}
                        onClick={() => onGenerateSfx(sfx.id)}
                        title={`${sfx.name} (${sfx.duration}s) — ${sfx.desc}`}
                      >
                        <span
                          className="vn-sfx-dot"
                          style={{ background: dotColor }}
                        />
                        <div className="vn-sfx-meta">
                          <span className="vn-sfx-name">{sfx.name}</span>
                          <span className="vn-sfx-sub mono">
                            {sfx.category} · {sfx.duration.toFixed(1)}s
                          </span>
                        </div>
                        {busy ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Plus size={12} color="#3b82f6" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="vn-lib-section-label" style={{ marginTop: 8 }}>
              <span>Audio &amp; Music Tracks</span>
              <span className="mono">{filteredAssets.length + filteredStocks.length}</span>
            </div>
            <div className="vn-media-grid-3">
              {filteredAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="vn-media-tile"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData('text/gleedwave-asset-id', asset.id)
                  }
                  onClick={() => onAddAssetToTimeline(asset, 'A1')}
                  title={`Add ${asset.name} to A1`}
                >
                  <div className="vn-media-thumb">
                    <div className="vn-tile-wave">
                      {(asset.waveform ?? []).slice(0, 18).map((pk, idx) => (
                        <span
                          key={idx}
                          style={{ height: `${Math.max(18, Math.round(pk * 100))}%` }}
                        />
                      ))}
                    </div>
                    <span className="vn-tile-dur mono">
                      {fmtBadgeDuration(asset.duration)}
                    </span>
                  </div>
                  <div className="vn-tile-name">
                    <Music size={9} color="#2dd4bf" />
                    <span>{asset.name}</span>
                  </div>
                </div>
              ))}

              {filteredStocks.map((sample) => (
                <div
                  key={sample.id}
                  className="vn-media-tile stock"
                  onClick={() => {
                    if (generatingSampleId === null) onGenerateSample(sample.id);
                  }}
                  title={sample.tagline}
                >
                  <div className="vn-media-thumb" style={{ background: sample.swatch }}>
                    <div className="vn-stock-center-icon">
                      {generatingSampleId === sample.id ? (
                        <Loader2 size={14} className="spin" color="#fff" />
                      ) : (
                        <Music size={14} color="#fff" />
                      )}
                    </div>
                    <span className="vn-tile-dur mono">
                      {fmtBadgeDuration(sample.duration)}
                    </span>
                  </div>
                  <div className="vn-tile-name">
                    <span>{sample.label}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'transitions' && (
          <div className="vn-lib-section">
            <div className="vn-lib-section-label">
              <span>Cut Transitions</span>
              <span className="mono">{transitionPresets.length}</span>
            </div>
            <div style={{ fontSize: '0.67rem', opacity: 0.68, marginBottom: 4 }}>
              Select a V1 clip (or click any <strong>+</strong> between clips on the timeline):
            </div>
            <div className="vn-stack-list">
              {transitionPresets.map((tr) => (
                <button
                  key={tr.kind}
                  id={`cut-trans-${tr.kind}`}
                  type="button"
                  className={`cut-text-preset ${activeTargetV1?.transitionIn === tr.kind ? 'active-preset' : ''}`}
                  disabled={!activeTargetV1}
                  onClick={() => onApplyTransition(tr.kind, tr.duration, tr.label)}
                >
                  <div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 650 }}>{tr.label}</div>
                    <div style={{ fontSize: '0.65rem', opacity: 0.68 }}>{tr.desc}</div>
                  </div>
                  <Wand2 size={13} color="#3b82f6" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
