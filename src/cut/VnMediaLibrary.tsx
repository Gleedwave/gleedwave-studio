import { useEffect, useMemo, useState } from 'react';
import {
  FolderOpen,
  Shapes,
  Type,
  Music,
  Wand2,
  Plus,
  Search,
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
  SlidersHorizontal,
  Check,
  Layers,
  ArrowUpDown,
  HardDrive,
  Maximize2,
  Filter,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADE,
  OVERLAY_ELEMENT_PRESETS,
  type CaptionCue,
  type CaptionStyle,
  type ClipColorGrade,
  type MediaAsset,
  type OverlayClip,
  type SampleClipId,
  type TextClip,
  type TransitionKind,
  type VideoClip,
  type VideoEffectId,
  fmtBadgeDuration,
} from './types';
import { SAMPLE_CLIP_CATALOG, renderSamplePreviewDataUrl } from './mediaUtils';
import { BUILTIN_SFX_PRESETS, type BuiltinSfxId } from './sfxGenerator';
import {
  RESOLVE_EFFECT_CATALOG,
  RESOLVE_FILTER_PRESETS,
  RESOLVE_TITLE_PRESETS,
  RESOLVE_TRANSITION_CATALOG,
  buildFilterCardCss,
  type ResolveFilterPreset,
  type VideoEffectCategory,
} from './libraryCatalog';
import { loadGoogleFontCoepSafe } from '../lib/googleFonts';
import type { BrandKit } from '../utils/brainStore';
import type { StockPhoto } from '../lib/stockPhotos';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetsPanel } from '../components/TextPresetsPanel';
import type { TextStylePreset } from '../lib/textPresets';
import { CaptionsPanel } from './CaptionsPanel';

export type VnLibraryTab = 'media' | 'photos' | 'elements' | 'text' | 'audio';

type MediaSidebarId = 'favorites' | 'default' | 'uploads';
type MediaKindFilter = 'all' | 'video' | 'image' | 'audio';
type MediaSortMode = 'default' | 'name' | 'duration';
type ElementsSidebarId = 'overlays' | 'effects' | 'filters' | 'transitions';
type TextSidebarId = 'all' | 'Cinematic' | 'Lower Third' | 'Social' | 'srt';
type AudioSidebarId = 'all' | 'sfx' | 'uploads' | 'favorites';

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
  requestedSubTab?: string | null;
  onChangeTab: (tab: VnLibraryTab) => void;
  mediaBin: MediaAsset[];
  importingMedia: boolean;
  generatingSampleId: SampleClipId | null;
  generatingSfxId?: BuiltinSfxId | null;
  activeTargetV1: VideoClip | null;
  activeBrandKit: BrandKit;
  playhead: number;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  captionsVisible: boolean;
  stockPhotoTarget?: 'pool' | 'V1' | 'V2';
  onChangeStockPhotoTarget?: (target: 'pool' | 'V1' | 'V2') => void;
  onSelectStockPhoto?: (photo: StockPhoto) => void | Promise<void>;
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
  onOpenStockPhotos?: () => void;
  onTriggerImport: () => void;
  onGenerateSample: (sampleId: SampleClipId, targetTrack?: 'V1' | 'V2') => void;
  onGenerateSfx: (sfxId: BuiltinSfxId) => void;
  onAddAssetToTimeline: (
    asset: MediaAsset,
    explicitTrack?: 'V1' | 'V2' | 'A1' | 'A2',
  ) => void;
  onPreviewSourceAsset?: (asset: MediaAsset) => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => void;
  onAddTitlePreset: (preset: Omit<TextClip, 'id' | 'track' | 'start'>, label?: string) => void;
  onToggleEffect: (effectId: VideoEffectId) => void;
  onApplyFilterPreset: (preset: ResolveFilterPreset) => void;
  onHoverGradePreview: (grade: ClipColorGrade | null, label?: string | null) => void;
  onHoverEffectPreview: (effectId: VideoEffectId | null, label?: string | null) => void;
  onDropBrandLogo: () => void;
  onAddBrandIntroCard: () => void;
  onApplyTransition: (kind: TransitionKind, duration: number, label: string) => void;
}

const EFFECT_GROUPS: VideoEffectCategory[] = [
  'Blur & Glow',
  'Stylize',
  'Transform / Lens',
  'Overlays',
];

function OverlayGlyph({ kind, color }: { kind: OverlayClip['kind']; color: string }) {
  if (kind === 'rec-dot') return <Radio size={15} color={color} />;
  if (kind === 'subscribe-pill') return <Bell size={15} color={color} />;
  if (kind === 'cinema-bars') return <RectangleHorizontal size={15} color="#cbd5e1" />;
  if (kind === 'sparkle-badge') return <Sparkles size={15} color={color} />;
  return <ArrowUpRight size={15} color={color} />;
}

function makeFullGrade(patch: Partial<ClipColorGrade>): ClipColorGrade {
  return {
    ...structuredClone(DEFAULT_COLOR_GRADE),
    ...patch,
    lift: { ...DEFAULT_COLOR_GRADE.lift, ...(patch.lift ?? {}) },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(patch.gamma ?? {}) },
    gain: { ...DEFAULT_COLOR_GRADE.gain, ...(patch.gain ?? {}) },
    offset: {
      ...(DEFAULT_COLOR_GRADE.offset ?? { r: 0, g: 0, b: 0, y: 0 }),
      ...(patch.offset ?? {}),
    },
  };
}

export function VnMediaLibrary({
  width,
  activeTab,
  requestedSubTab = null,
  onChangeTab,
  mediaBin = [],
  importingMedia,
  generatingSampleId,
  generatingSfxId = null,
  activeTargetV1,
  activeBrandKit,
  playhead,
  captionCues = [],
  captionStyle,
  captionsVisible,
  stockPhotoTarget = 'V1',
  onChangeStockPhotoTarget,
  onSelectStockPhoto,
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
  onOpenStockPhotos,
  onTriggerImport,
  onGenerateSample,
  onGenerateSfx,
  onAddAssetToTimeline,
  onPreviewSourceAsset,
  onAddOverlayPreset,
  onAddTitlePreset,
  onToggleEffect,
  onApplyFilterPreset,
  onHoverGradePreview,
  onHoverEffectPreview,
  onDropBrandLogo,
  onAddBrandIntroCard,
  onApplyTransition,
}: VnMediaLibraryProps) {
  const [mediaSection, setMediaSection] = useState<MediaSidebarId>('default');
  const [mediaKindFilter, setMediaKindFilter] = useState<MediaKindFilter>('all');
  const [mediaSort, setMediaSort] = useState<MediaSortMode>('default');
  const [elementsSection, setElementsSection] = useState<ElementsSidebarId>('overlays');
  const [textSection, setTextSection] = useState<TextSidebarId>('all');
  const [audioSection, setAudioSection] = useState<AudioSidebarId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([
    'stock:warm-sunset',
    'stock:dark-studio-grid',
  ]);
  const [openFolders, setOpenFolders] = useState<{
    footage: boolean;
    broll: boolean;
    audio: boolean;
  }>({
    footage: true,
    broll: true,
    audio: true,
  });
  const toggleFolder = (key: 'footage' | 'broll' | 'audio') =>
    setOpenFolders((prev) => ({ ...prev, [key]: !prev[key] }));

  // Sync sub-section when parent requests a specific sub-tab (e.g. SRT captions or Transitions)
  useEffect(() => {
    if (!requestedSubTab) return;
    if (
      activeTab === 'elements' &&
      (requestedSubTab === 'overlays' ||
        requestedSubTab === 'effects' ||
        requestedSubTab === 'filters' ||
        requestedSubTab === 'transitions')
    ) {
      setElementsSection(requestedSubTab);
    } else if (
      activeTab === 'text' &&
      (requestedSubTab === 'all' ||
        requestedSubTab === 'Cinematic' ||
        requestedSubTab === 'Lower Third' ||
        requestedSubTab === 'Social' ||
        requestedSubTab === 'srt')
    ) {
      setTextSection(requestedSubTab);
    } else if (
      activeTab === 'audio' &&
      (requestedSubTab === 'all' ||
        requestedSubTab === 'sfx' ||
        requestedSubTab === 'uploads' ||
        requestedSubTab === 'favorites')
    ) {
      setAudioSection(requestedSubTab);
    }
  }, [activeTab, requestedSubTab]);

  const sampleThumbMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of SAMPLE_CLIP_CATALOG) {
      map[s.id] = renderSamplePreviewDataUrl(s.id);
    }
    return map;
  }, []);

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const q = searchQuery.trim().toLowerCase();

  // Filtered & sorted user uploads / media bin assets
  const filteredUserAssets = useMemo(() => {
    let list = [...(mediaBin ?? [])];
    if (mediaSection === 'favorites') {
      list = list.filter((a) => favoriteIds.includes(a.id));
    }
    if (mediaKindFilter !== 'all') {
      list = list.filter((a) => a.kind === mediaKindFilter);
    }
    if (q) {
      list = list.filter((a) => a.name.toLowerCase().includes(q));
    }
    if (mediaSort === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (mediaSort === 'duration') {
      list.sort((a, b) => b.duration - a.duration);
    }
    return list;
  }, [mediaBin, mediaSection, mediaKindFilter, mediaSort, favoriteIds, q]);

  // Filtered & sorted default procedural sample clips
  const filteredSampleClips = useMemo(() => {
    if (mediaSection === 'uploads') return [];
    let list = [...SAMPLE_CLIP_CATALOG];
    if (mediaSection === 'favorites') {
      list = list.filter((s) => favoriteIds.includes(`stock:${s.id}`));
    }
    if (mediaKindFilter === 'image') {
      return [];
    } else if (mediaKindFilter !== 'all') {
      list = list.filter((s) => s.kind === mediaKindFilter);
    }
    if (q) {
      list = list.filter(
        (s) =>
          s.label.toLowerCase().includes(q) || s.tagline.toLowerCase().includes(q),
      );
    }
    if (mediaSort === 'name') {
      list.sort((a, b) => a.label.localeCompare(b.label));
    } else if (mediaSort === 'duration') {
      list.sort((a, b) => b.duration - a.duration);
    }
    return list;
  }, [mediaSection, mediaKindFilter, mediaSort, favoriteIds, q]);

  // Elements sub-sections
  const filteredEffects = useMemo(() => {
    if (!q) return RESOLVE_EFFECT_CATALOG;
    return RESOLVE_EFFECT_CATALOG.filter(
      (fx) =>
        fx.label.toLowerCase().includes(q) ||
        fx.category.toLowerCase().includes(q) ||
        fx.desc.toLowerCase().includes(q),
    );
  }, [q]);

  const filteredFilters = useMemo(() => {
    if (!q) return RESOLVE_FILTER_PRESETS;
    return RESOLVE_FILTER_PRESETS.filter(
      (f) => f.label.toLowerCase().includes(q) || f.desc.toLowerCase().includes(q),
    );
  }, [q]);

  const filteredTransitions = useMemo(() => {
    if (!q) return RESOLVE_TRANSITION_CATALOG;
    return RESOLVE_TRANSITION_CATALOG.filter(
      (t) => t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q),
    );
  }, [q]);

  // Text presets (no Font browser section here — FontPicker stays in Inspector)
  const filteredTitles = useMemo(() => {
    let list = RESOLVE_TITLE_PRESETS;
    if (textSection !== 'all' && textSection !== 'srt') {
      list = list.filter((t) =>
        t.category.toLowerCase().includes(textSection.toLowerCase()),
      );
    }
    if (q) {
      list = list.filter(
        (t) =>
          t.label.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.desc.toLowerCase().includes(q),
      );
    }
    return list;
  }, [textSection, q]);

  // Audio sub-sections
  const filteredAudioAssets = useMemo(() => {
    let list = (mediaBin ?? []).filter((a) => a.kind === 'audio');
    if (audioSection === 'favorites') {
      list = list.filter((a) => favoriteIds.includes(a.id));
    }
    if (q) {
      list = list.filter((a) => a.name.toLowerCase().includes(q));
    }
    return list;
  }, [mediaBin, audioSection, favoriteIds, q]);

  const filteredSfx = useMemo(() => {
    if (audioSection === 'uploads') return [];
    let list = [...BUILTIN_SFX_PRESETS];
    if (audioSection === 'favorites') {
      list = list.filter((s) => favoriteIds.includes(`sfx:${s.id}`));
    }
    if (q) {
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.desc.toLowerCase().includes(q),
      );
    }
    return list;
  }, [audioSection, favoriteIds, q]);

  const activeEffectsIds = useMemo(
    () =>
      new Set(
        (activeTargetV1?.effects ?? [])
          .filter((e) => e.enabled)
          .map((e) => e.id),
      ),
    [activeTargetV1?.effects],
  );

  const filterPreviewSrc = useMemo(() => {
    const firstV1Thumb = (mediaBin ?? []).find(
      (m) => (m.thumbnails ?? []).length > 0,
    )?.thumbnails?.[0];
    return firstV1Thumb || sampleThumbMap['warm-sunset'] || '';
  }, [mediaBin, sampleThumbMap]);

  const cycleSort = () => {
    const next: Record<MediaSortMode, MediaSortMode> = {
      default: 'name',
      name: 'duration',
      duration: 'default',
    };
    setMediaSort(next[mediaSort]);
  };

  const cycleKindFilter = () => {
    const next: Record<MediaKindFilter, MediaKindFilter> = {
      all: 'video',
      video: 'image',
      image: 'audio',
      audio: 'all',
    };
    setMediaKindFilter(next[mediaKindFilter]);
  };

  return (
    <aside
      id="cut-media-panel"
      className="vn-library-panel nle-media-browser"
      style={{ width }}
      aria-label="Media and Asset Browser"
    >
      {/* Top Compact Icon Tabs (Media | Photos | Elements | Text | Audio) */}
      <div className="vn-lib-tabs nle-top-icon-tabs" role="tablist" aria-label="Media Library Categories">
        {(
          [
            ['media', 'Media', Film],
            ['photos', 'Photos', ImageIcon],
            ['elements', 'Elements', Shapes],
            ['text', 'Text', Type],
            ['audio', 'Audio', Music],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`cut-lib-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`vn-lib-tab ${activeTab === id ? 'active' : ''}`}
            onClick={() => onChangeTab(id)}
            title={label}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ====================================================================
          1. MEDIA TAB — Sub-Sidebar (Favorites / Default / My Stocks) + 3-Col Grid
          ==================================================================== */}
      {activeTab === 'media' && (
        <div className="nle-browser-body" id="edit-media-pool-section">
          {/* Compact Action, Search, Sort & Filter Strip */}
          <div className="nle-media-controls-bar">
            <button
              id="cut-import-btn"
              type="button"
              className="vn-import-btn compact"
              onClick={onTriggerImport}
              disabled={importingMedia}
              title="Import local video, audio, or still images"
            >
              {importingMedia ? <Loader2 size={11} className="spin" /> : <Plus size={12} />}
              <span>Import</span>
            </button>
            <button
              id="cut-record-btn"
              type="button"
              className="vn-icon-chip"
              onClick={onOpenRecorder}
              title="Record Screen or Webcam into Media Pool"
              aria-label="Record Screen or Webcam"
            >
              <Video size={13} />
            </button>
            <div className="nle-search-pill">
              <Search size={11} />
              <input
                id="cut-media-search-input"
                type="text"
                placeholder="Search…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search media clips"
              />
            </div>
            <button
              id="cut-media-filter-btn"
              type="button"
              className={`vn-icon-chip ${mediaKindFilter !== 'all' ? 'active' : ''}`}
              onClick={cycleKindFilter}
              title={`Filter: ${mediaKindFilter.toUpperCase()} (click to cycle All / Video / Image / Audio)`}
              aria-label="Filter media type"
            >
              <Filter size={12} />
            </button>
            <button
              id="cut-media-sort-btn"
              type="button"
              className={`vn-icon-chip ${mediaSort !== 'default' ? 'active' : ''}`}
              onClick={cycleSort}
              title={`Sort: ${mediaSort} (click to cycle Default / Name / Duration)`}
              aria-label="Sort media clips"
            >
              <ArrowUpDown size={12} />
            </button>
          </div>

          <div className="nle-split-browser">
            {/* Narrow Sub-Sidebar */}
            <nav className="nle-sub-sidebar" aria-label="Media Collections">
              {(
                [
                  ['favorites', 'Favorites', Star],
                  ['default', 'Default', FolderOpen],
                  ['uploads', 'My Stocks', HardDrive],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  id={`cut-media-sub-${id}`}
                  type="button"
                  className={`nle-sub-nav-btn ${mediaSection === id ? 'active' : ''}`}
                  onClick={() => setMediaSection(id)}
                  title={id === 'uploads' ? 'My Stocks & Local Uploads' : label}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                </button>
              ))}
              {mediaKindFilter !== 'all' && (
                <button
                  type="button"
                  className="nle-sub-filter-tag"
                  onClick={() => setMediaKindFilter('all')}
                  title="Clear media type filter"
                >
                  {mediaKindFilter} ×
                </button>
              )}
            </nav>

            {/* 3-Column Crisp Thumbnail Grid + Collapsible Project Folders */}
            <div className="nle-grid-pane">
              {/* Collapsible Media Folders: Footage, B-Roll, Audio */}
              <div className="gw-folder-list" id="cut-media-folders">
                {/* Footage Folder */}
                <div className="gw-folder-card">
                  <button
                    id="cut-folder-footage-btn"
                    type="button"
                    className="gw-folder-trigger"
                    aria-expanded={openFolders.footage}
                    onClick={() => toggleFolder('footage')}
                  >
                    <span className="gw-folder-left">
                      {openFolders.footage ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <Film size={12} color="#3b82f6" />
                      <span>Footage</span>
                    </span>
                    <span className="gw-folder-count">
                      {mediaBin.filter((m) => m.kind === 'video').length + SAMPLE_CLIP_CATALOG.length}
                    </span>
                  </button>
                  {openFolders.footage && (
                    <div className="gw-folder-body">
                      {mediaBin
                        .filter((m) => m.kind === 'video')
                        .slice(0, 4)
                        .map((asset) => (
                          <div key={asset.id} className="gw-lib-item-row">
                            <span className="gw-lib-item-name">{asset.name}</span>
                            <button
                              type="button"
                              className="gw-mini-pill-btn primary"
                              onClick={() => onAddAssetToTimeline(asset, 'V1')}
                            >
                              + V1
                            </button>
                          </div>
                        ))}
                      {mediaBin.filter((m) => m.kind === 'video').length === 0 && (
                        <div className="gw-lib-item-row">
                          <span className="gw-lib-item-sub">Import footage or add a studio clip</span>
                          <button
                            type="button"
                            className="gw-mini-pill-btn primary"
                            onClick={() => onGenerateSample('warm-sunset', 'V1')}
                          >
                            + Clip
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* B-Roll Folder (with StockPhotoPicker shortcut) */}
                <div className="gw-folder-card">
                  <button
                    id="cut-folder-broll-btn"
                    type="button"
                    className="gw-folder-trigger"
                    aria-expanded={openFolders.broll}
                    onClick={() => toggleFolder('broll')}
                  >
                    <span className="gw-folder-left">
                      {openFolders.broll ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <Layers size={12} color="#8b5cf6" />
                      <span>B-Roll</span>
                    </span>
                    <span className="gw-folder-count">
                      {mediaBin.filter((m) => m.kind === 'image').length}
                    </span>
                  </button>
                  {openFolders.broll && (
                    <div className="gw-folder-body">
                      {mediaBin
                        .filter((m) => m.kind === 'image')
                        .slice(0, 3)
                        .map((asset) => (
                          <div key={asset.id} className="gw-lib-item-row">
                            <span className="gw-lib-item-name">{asset.name}</span>
                            <button
                              type="button"
                              className="gw-mini-pill-btn primary"
                              onClick={() => onAddAssetToTimeline(asset, 'V2')}
                            >
                              + V2
                            </button>
                          </div>
                        ))}
                      <div className="gw-lib-item-row">
                        <span className="gw-lib-item-sub">Stock B-Roll &amp; Stills</span>
                        <button
                          id="cut-folder-stock-picker-btn"
                          type="button"
                          className="gw-mini-pill-btn"
                          onClick={() =>
                            onOpenStockPhotos ? onOpenStockPhotos() : onChangeTab('photos')
                          }
                        >
                          <ImageIcon size={10} />
                          <span>Stock Photos</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Audio Folder */}
                <div className="gw-folder-card">
                  <button
                    id="cut-folder-audio-btn"
                    type="button"
                    className="gw-folder-trigger"
                    aria-expanded={openFolders.audio}
                    onClick={() => toggleFolder('audio')}
                  >
                    <span className="gw-folder-left">
                      {openFolders.audio ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <Music size={12} color="#10b981" />
                      <span>Audio</span>
                    </span>
                    <span className="gw-folder-count">
                      {mediaBin.filter((m) => m.kind === 'audio').length + BUILTIN_SFX_PRESETS.length}
                    </span>
                  </button>
                  {openFolders.audio && (
                    <div className="gw-folder-body">
                      {mediaBin
                        .filter((m) => m.kind === 'audio')
                        .slice(0, 3)
                        .map((asset) => (
                          <div key={asset.id} className="gw-lib-item-row">
                            <span className="gw-lib-item-name">{asset.name}</span>
                            <button
                              type="button"
                              className="gw-mini-pill-btn primary"
                              onClick={() => onAddAssetToTimeline(asset, 'A1')}
                            >
                              + A1
                            </button>
                          </div>
                        ))}
                      {mediaBin.filter((m) => m.kind === 'audio').length === 0 && (
                        <div className="gw-lib-item-row">
                          <span className="gw-lib-item-sub">Dialogue, Music &amp; Built-in SFX</span>
                          <button
                            type="button"
                            className="gw-mini-pill-btn"
                            onClick={() => onChangeTab('audio')}
                          >
                            Browse SFX
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {filteredUserAssets.length > 0 && (
                <div className="vn-lib-section">
                  <div className="vn-lib-section-label">
                    <span>{mediaSection === 'uploads' ? 'Uploads & Stocks' : 'Project Media'}</span>
                    <span className="mono">{filteredUserAssets.length}</span>
                  </div>
                  <div className="vn-media-grid-3">
                    {filteredUserAssets.map((asset) => {
                      const isFav = favoriteIds.includes(asset.id);
                      return (
                        <div
                          key={asset.id}
                          className="vn-media-tile"
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData('text/gleedwave-asset-id', asset.id)
                          }
                          onClick={() => {
                            onPreviewSourceAsset?.(asset);
                            onAddAssetToTimeline(asset);
                          }}
                          title={`${asset.name} — Click to insert or drag to timeline`}
                        >
                          <div className="vn-media-thumb">
                            {asset.kind === 'audio' ? (
                              <div className="vn-tile-wave">
                                {(asset.waveform ?? []).slice(0, 14).map((pk, idx) => (
                                  <span
                                    key={idx}
                                    style={{ height: `${Math.max(18, Math.round(pk * 100))}%` }}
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
                              <Film size={14} color="#64748b" />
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
                              <Star size={8} fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                            <span className="vn-tile-dur mono">
                              {fmtBadgeDuration(asset.duration)}
                            </span>
                            <span className="vn-tile-add-badge">
                              <Plus size={9} />
                            </span>
                          </div>
                          <div className="vn-tile-name">
                            {asset.kind === 'image' ? (
                              <ImageIcon size={8} color="#38bdf8" />
                            ) : asset.kind === 'audio' ? (
                              <Music size={8} color="#2dd4bf" />
                            ) : null}
                            <span>{asset.name}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredSampleClips.length > 0 && (
                <div className="vn-lib-section">
                  <div className="vn-lib-section-label">
                    <span>Starter Clips</span>
                    <span className="mono">{filteredSampleClips.length}</span>
                  </div>
                  <div className="vn-media-grid-3">
                    {filteredSampleClips.map((sample) => {
                      const favKey = `stock:${sample.id}`;
                      const isFav = favoriteIds.includes(favKey);
                      const isBusy = generatingSampleId === sample.id;
                      const thumb = sampleThumbMap[sample.id];
                      return (
                        <div
                          key={sample.id}
                          id={`cut-sample-${sample.id}`}
                          className={`vn-media-tile stock ${isBusy ? 'busy' : ''}`}
                          onClick={() => {
                            if (generatingSampleId === null) {
                              onGenerateSample(sample.id, 'V1');
                            }
                          }}
                          title={`${sample.label} · ${sample.tagline} (Click to insert onto V1)`}
                        >
                          <div className="vn-media-thumb">
                            {thumb ? (
                              <img src={thumb} alt={sample.label} draggable={false} />
                            ) : (
                              <div
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  background: sample.swatch,
                                }}
                              />
                            )}
                            {isBusy && (
                              <div className="vn-stock-center-icon busy-bg">
                                <Loader2 size={14} className="spin" color="#ffffff" />
                              </div>
                            )}
                            <button
                              type="button"
                              className={`vn-tile-fav ${isFav ? 'active' : ''}`}
                              title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(favKey);
                              }}
                            >
                              <Star size={8} fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                            <span className="vn-tile-dur mono">
                              {fmtBadgeDuration(sample.duration)}
                            </span>
                            <span className="vn-tile-add-badge">
                              <Plus size={9} />
                            </span>
                          </div>
                          <div className="vn-tile-name">
                            <span>{sample.label}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredUserAssets.length === 0 && filteredSampleClips.length === 0 && (
                <div className="nle-empty-bin">
                  <FolderOpen size={20} />
                  <span>
                    {mediaSection === 'uploads'
                      ? 'No local uploads or imported stocks yet.'
                      : 'No matching clips found.'}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="vn-import-btn compact"
                      onClick={onTriggerImport}
                    >
                      <Plus size={11} /> Import Media
                    </button>
                    {onOpenStockPhotos && (
                      <button
                        type="button"
                        className="vn-record-btn compact"
                        onClick={() => onChangeTab('photos')}
                      >
                        <ImageIcon size={11} /> Browse Photos
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          2. PHOTOS TAB — Embedded <StockPhotoPicker /> + Target Switcher
          ==================================================================== */}
      {activeTab === 'photos' && (
        <div className="nle-browser-body nle-photos-pane" id="cut-photos-browser">
          <div className="nle-media-controls-bar photos-head">
            <div className="spp-target-seg compact" role="group" aria-label="Insert photo target">
              {(
                [
                  ['pool', 'Pool'],
                  ['V1', '+ V1'],
                  ['V2', '+ V2'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`cut-inline-stock-target-${id}`}
                  type="button"
                  className={`spp-target-btn ${stockPhotoTarget === id ? 'active' : ''}`}
                  onClick={() => onChangeStockPhotoTarget?.(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {onOpenStockPhotos && (
              <button
                id="cut-stock-photos-btn"
                type="button"
                className="vn-icon-chip"
                onClick={onOpenStockPhotos}
                title="Expand Stock Photo Picker modal"
                aria-label="Expand stock photos"
              >
                <Maximize2 size={12} />
              </button>
            )}
          </div>
          <div className="nle-embedded-stock-wrap">
            {onSelectStockPhoto ? (
              <LazyStockPhotoPicker
                variant="embedded"
                open
                onSelectPhoto={onSelectStockPhoto}
                title="Stock Photos"
                subtitle="CC0 Starter Pack & Openverse"
                closeOnSelect={false}
              />
            ) : (
              <div className="nle-empty-bin">
                <ImageIcon size={20} />
                <span>Stock Photo library ready.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          3. ELEMENTS TAB — Overlays, Effects, Filters, Transitions
          ==================================================================== */}
      {activeTab === 'elements' && (
        <div className="nle-browser-body" id="edit-elements-browser">
          <div className="nle-media-controls-bar">
            <div className="nle-search-pill full">
              <Search size={11} />
              <input
                id="edit-toolbox-search-input"
                type="text"
                placeholder={`Search ${elementsSection}…`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search elements"
              />
            </div>
          </div>

          <div className="nle-split-browser">
            <nav className="nle-sub-sidebar" aria-label="Elements Categories">
              {(
                [
                  ['overlays', 'Overlays', Shapes],
                  ['effects', 'Effects', Sparkles],
                  ['filters', 'Filters', SlidersHorizontal],
                  ['transitions', 'Trans', Wand2],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  id={`edit-toolbox-${id}`}
                  type="button"
                  className={`nle-sub-nav-btn ${elementsSection === id ? 'active' : ''}`}
                  onClick={() => setElementsSection(id)}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="nle-grid-pane">
              {elementsSection === 'overlays' && (
                <div className="vn-lib-section">
                  <div className="vn-lib-section-label">
                    <span>Graphic Overlays (O1)</span>
                    <span className="mono">{OVERLAY_ELEMENT_PRESETS.length + 1}</span>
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
                    <button
                      id="vn-element-brand-logo"
                      type="button"
                      className="vn-element-card"
                      onClick={onDropBrandLogo}
                      title="Drop active Brand Kit watermark onto O1"
                    >
                      <span className="vn-element-icon">
                        <Layers size={15} color={activeBrandKit.accentColor} />
                      </span>
                      <span className="vn-element-title">Brand Mark</span>
                      <span className="vn-element-sub">Kit · O1</span>
                    </button>
                  </div>
                </div>
              )}

              {elementsSection === 'effects' && (
                <div
                  className="vn-lib-section"
                  id="edit-effects-browser"
                  onMouseLeave={() => onHoverEffectPreview(null, null)}
                >
                  {EFFECT_GROUPS.map((group) => {
                    const items = filteredEffects.filter((fx) => fx.category === group);
                    if (items.length === 0) return null;
                    return (
                      <div key={group} className="resolve-fx-group">
                        <div className="vn-lib-section-label">
                          <span>{group}</span>
                          <span className="mono">{items.length}</span>
                        </div>
                        <div className="resolve-fx-grid">
                          {items.map((fx) => {
                            const applied = activeEffectsIds.has(fx.id);
                            return (
                              <button
                                key={fx.id}
                                id={`edit-effect-${fx.id}`}
                                type="button"
                                className={`resolve-fx-card ${applied ? 'active' : ''}`}
                                onMouseEnter={() => onHoverEffectPreview(fx.id, fx.label)}
                                onMouseLeave={() => onHoverEffectPreview(null, null)}
                                onClick={() => onToggleEffect(fx.id)}
                                title={`${fx.label} — ${fx.desc}`}
                              >
                                <span
                                  className="resolve-fx-swatch"
                                  style={{ background: fx.swatch }}
                                >
                                  {applied && <Check size={10} color="#ffffff" />}
                                </span>
                                <span className="resolve-fx-info">
                                  <span className="resolve-fx-name">{fx.label}</span>
                                  <span className="resolve-fx-desc">{fx.desc}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {elementsSection === 'filters' && (
                <div
                  className="vn-lib-section"
                  id="edit-filters-browser"
                  onMouseLeave={() => onHoverGradePreview(null, null)}
                >
                  <div className="vn-lib-section-label">
                    <span>1-Click Visual Filters</span>
                    <span className="mono">{filteredFilters.length}</span>
                  </div>
                  <div className="resolve-filter-grid">
                    {filteredFilters.map((flt) => {
                      const isActive = activeTargetV1?.colorPresetId === flt.id;
                      const cssFilter = buildFilterCardCss(flt.grade);
                      return (
                        <button
                          key={flt.id}
                          id={`edit-filter-${flt.id}`}
                          type="button"
                          className={`resolve-filter-card ${isActive ? 'active' : ''}`}
                          onMouseEnter={() =>
                            onHoverGradePreview(makeFullGrade(flt.grade), flt.label)
                          }
                          onMouseLeave={() => onHoverGradePreview(null, null)}
                          onClick={() => onApplyFilterPreset(flt)}
                          title={`${flt.label} — ${flt.desc}`}
                        >
                          <div className="resolve-filter-thumb">
                            {filterPreviewSrc ? (
                              <img
                                src={filterPreviewSrc}
                                alt={flt.label}
                                style={{ filter: cssFilter }}
                                draggable={false}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  background: `linear-gradient(135deg, ${flt.swatch[0]}, ${flt.swatch[1]}, ${flt.swatch[2]})`,
                                }}
                              />
                            )}
                            {isActive && (
                              <span className="resolve-filter-check">
                                <Check size={9} />
                              </span>
                            )}
                          </div>
                          <span className="resolve-filter-name">{flt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {elementsSection === 'transitions' && (
                <div className="vn-lib-section" id="edit-transitions-browser">
                  <div className="vn-lib-section-label">
                    <span>Video Transitions</span>
                    <span className="mono">{filteredTransitions.length}</span>
                  </div>
                  <div className="resolve-trans-grid">
                    {filteredTransitions.map((tr) => {
                      const isActive = activeTargetV1?.transitionIn === tr.kind;
                      return (
                        <button
                          key={tr.kind}
                          id={`cut-trans-${tr.kind}`}
                          type="button"
                          className={`resolve-trans-card ${isActive ? 'active' : ''}`}
                          onClick={() => onApplyTransition(tr.kind, tr.duration, tr.label)}
                          title={`${tr.label} (${tr.duration}s) — ${tr.desc}`}
                        >
                          <div className={`resolve-trans-anim-box ${tr.previewClass}`}>
                            <span className="tr-frame-a">A</span>
                            <span className="tr-frame-b">B</span>
                          </div>
                          <div className="resolve-trans-meta">
                            <span className="resolve-trans-name">{tr.label}</span>
                            <span className="resolve-trans-dur mono">{tr.duration}s</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          4. TEXT TAB — Title Presets & SRT Captions (NO Font section in toolbox)
          ==================================================================== */}
      {activeTab === 'text' && (
        <div className="nle-browser-body" id="edit-text-browser">
          <div className="nle-media-controls-bar">
            <div className="nle-search-pill full">
              <Search size={11} />
              <input
                id="edit-text-search-input"
                type="text"
                placeholder="Search titles…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search title presets"
              />
            </div>
          </div>

          <div className="nle-split-browser">
            <nav className="nle-sub-sidebar" aria-label="Text Categories">
              {(
                [
                  ['all', 'All', Type],
                  ['Cinematic', 'Cinema', Film],
                  ['Lower Third', 'Lower 3rd', RectangleHorizontal],
                  ['Social', 'Social', Sparkles],
                  ['srt', 'Captions', Subtitles],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  id={`edit-text-sub-${id.toLowerCase().replace(/\s+/g, '-')}`}
                  type="button"
                  className={`nle-sub-nav-btn ${textSection === id ? 'active' : ''}`}
                  onClick={() => setTextSection(id)}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="nle-grid-pane">
              {textSection === 'srt' ? (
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
              ) : (
                <div className="vn-lib-section">
                  <div className="vn-brand-quick-card compact" id="cut-lib-brand-card">
                    <div className="vn-brand-quick-head">
                      <span className="vn-brand-quick-title">
                        <Palette size={11} />
                        <span>{activeBrandKit.name}</span>
                      </span>
                      <span className="vn-brand-dots">
                        <i style={{ background: activeBrandKit.primaryColor }} />
                        <i style={{ background: activeBrandKit.accentColor }} />
                      </span>
                    </div>
                    <div className="vn-brand-quick-actions">
                      <button
                        id="cut-lib-add-brand-intro"
                        type="button"
                        className="vn-brand-quick-btn accent"
                        onClick={onAddBrandIntroCard}
                        title="Insert brand-colored intro title onto T1"
                      >
                        <Sparkles size={10} /> Brand Intro
                      </button>
                      <button
                        id="cut-lib-drop-brand-logo"
                        type="button"
                        className="vn-brand-quick-btn"
                        onClick={onDropBrandLogo}
                        title="Drop active Brand Kit watermark onto O1"
                      >
                        <Stamp size={10} /> Brand Logo
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: '4px 0 8px' }}>
                    <TextPresetsPanel
                      idPrefix="cut"
                      onAddTextBox={() =>
                        onAddTitlePreset(
                          {
                            text: 'Add Title Text',
                            duration: 3.2,
                            color: '#ffffff',
                            bgColor: 'rgba(15, 23, 42, 0.72)',
                            pillBg: true,
                            textShadow: true,
                            fontSize: 28,
                            position: 'center',
                            posX: 50,
                            posY: 78,
                            opacity: 1,
                            fadeIn: 0.15,
                            fadeOut: 0.15,
                            animation: 'fade',
                          },
                          'Text Box',
                        )
                      }
                      onSelectPreset={(preset: TextStylePreset) => {
                        onAddTitlePreset(
                          {
                            text:
                              preset.textTransform === 'uppercase'
                                ? preset.title.toUpperCase()
                                : preset.title,
                            subtitle: preset.subtitle,
                            duration: 3.4,
                            color: preset.color,
                            bgColor: preset.pillBg
                              ? preset.pillColor || 'rgba(15, 23, 42, 0.82)'
                              : 'rgba(15, 23, 42, 0.45)',
                            pillBg: Boolean(preset.pillBg),
                            textShadow: Boolean(preset.shadowCss) || true,
                            strokeColor: preset.strokeColor,
                            strokeWidth: preset.strokeWidth,
                            fontFamily: preset.fontFamily,
                            fontSize: Math.max(20, Math.min(40, Math.round(preset.fontSize * 0.6))),
                            position: 'center',
                            posX: 50,
                            posY: 74,
                            opacity: 1,
                            fadeIn: 0.15,
                            fadeOut: 0.15,
                            animation: 'pop',
                          },
                          preset.name,
                        );
                      }}
                    />
                  </div>

                  <div className="resolve-title-cards-grid">
                    {filteredTitles.map((tpl) => (
                      <button
                        key={tpl.id}
                        id={`vn-title-preset-${tpl.id}`}
                        type="button"
                        className="resolve-title-card"
                        onClick={() => {
                          void loadGoogleFontCoepSafe(tpl.fontFamily);
                          onAddTitlePreset(tpl.clip, tpl.label);
                        }}
                        title={`${tpl.label} — Click to add to T1 at playhead (customize font in Inspector)`}
                      >
                        <div
                          className="resolve-title-card-preview"
                          style={{ background: tpl.previewBg }}
                        >
                          <span
                            className="resolve-title-card-sample"
                            style={{
                              fontFamily: tpl.clip.fontFamily,
                              color: tpl.clip.color,
                              letterSpacing:
                                tpl.clip.letterSpacing && tpl.clip.letterSpacing > 2
                                  ? '0.12em'
                                  : undefined,
                            }}
                          >
                            {tpl.clip.text.length > 18
                              ? `${tpl.clip.text.slice(0, 18)}…`
                              : tpl.clip.text}
                          </span>
                          <span className="resolve-title-cat-pill">{tpl.category}</span>
                        </div>
                        <div className="resolve-title-card-meta">
                          <span className="resolve-title-card-name">{tpl.label}</span>
                          <span className="resolve-title-card-font mono">{tpl.category}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          5. AUDIO TAB — Procedural SFX & Imported Audio Clips
          ==================================================================== */}
      {activeTab === 'audio' && (
        <div className="nle-browser-body" id="edit-sfx-browser">
          <div className="nle-media-controls-bar">
            <button
              type="button"
              className="vn-import-btn compact"
              onClick={onTriggerImport}
              disabled={importingMedia}
              title="Import local audio files (MP3, WAV, OGG)"
            >
              <Plus size={11} />
              <span>Import</span>
            </button>
            <div className="nle-search-pill">
              <Search size={11} />
              <input
                id="edit-audio-search-input"
                type="text"
                placeholder="Search audio…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search audio and SFX"
              />
            </div>
          </div>

          <div className="nle-split-browser">
            <nav className="nle-sub-sidebar" aria-label="Audio Collections">
              {(
                [
                  ['all', 'Default', Music],
                  ['sfx', 'SFX', Sparkles],
                  ['uploads', 'Uploads', HardDrive],
                  ['favorites', 'Favorites', Star],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  id={`edit-audio-sub-${id}`}
                  type="button"
                  className={`nle-sub-nav-btn ${audioSection === id ? 'active' : ''}`}
                  onClick={() => setAudioSection(id)}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="nle-grid-pane">
              {filteredAudioAssets.length > 0 && (
                <div className="vn-lib-section">
                  <div className="vn-lib-section-label">
                    <span>Project Audio</span>
                    <span className="mono">{filteredAudioAssets.length}</span>
                  </div>
                  <div className="vn-media-grid-3">
                    {filteredAudioAssets.map((asset) => {
                      const isFav = favoriteIds.includes(asset.id);
                      return (
                        <div
                          key={asset.id}
                          className="vn-media-tile"
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData('text/gleedwave-asset-id', asset.id)
                          }
                          onClick={() => onAddAssetToTimeline(asset, 'A1')}
                          title={`${asset.name} — Click to insert onto A1 or drag`}
                        >
                          <div className="vn-media-thumb">
                            <div className="vn-tile-wave">
                              {(asset.waveform ?? []).slice(0, 14).map((pk, idx) => (
                                <span
                                  key={idx}
                                  style={{ height: `${Math.max(18, Math.round(pk * 100))}%` }}
                                />
                              ))}
                            </div>
                            <button
                              type="button"
                              className={`vn-tile-fav ${isFav ? 'active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(asset.id);
                              }}
                            >
                              <Star size={8} fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                            <span className="vn-tile-dur mono">
                              {fmtBadgeDuration(asset.duration)}
                            </span>
                          </div>
                          <div className="vn-tile-name">
                            <Music size={8} color="#2dd4bf" />
                            <span>{asset.name}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredSfx.length > 0 && (
                <div className="vn-lib-section">
                  <div className="vn-lib-section-label">
                    <span>Procedural SFX (A2)</span>
                    <span className="mono">{filteredSfx.length}</span>
                  </div>
                  <div className="vn-sfx-grid">
                    {filteredSfx.map((sfx) => {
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
                          <span className="vn-sfx-dot" style={{ background: dotColor }} />
                          <div className="vn-sfx-meta">
                            <span className="vn-sfx-name">{sfx.name}</span>
                            <span className="vn-sfx-sub mono">
                              {sfx.category} · {sfx.duration.toFixed(1)}s
                            </span>
                          </div>
                          {busy ? (
                            <Loader2 size={11} className="spin" />
                          ) : (
                            <Plus size={11} color="#3b82f6" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
