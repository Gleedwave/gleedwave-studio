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
  ALargeSmall,
  Layers,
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
import {
  ALL_GOOGLE_FONTS,
  TOTAL_GOOGLE_FONTS_COUNT,
  loadGoogleFontCoepSafe,
  recordRecentFont,
  searchGoogleFonts,
  type GoogleFontCategory,
  type GoogleFontItem,
} from '../lib/googleFonts';
import type { BrandKit } from '../utils/brainStore';
import { CaptionsPanel } from './CaptionsPanel';

export type VnLibraryTab =
  | 'titles'
  | 'fonts'
  | 'effects'
  | 'filters'
  | 'transitions'
  | 'sfx'
  | 'elements'
  | 'captions';

type PoolBinId = 'samples' | 'all' | 'video' | 'audio' | 'stills' | 'fav';
type FontFilterCat = 'all' | GoogleFontCategory | 'myanmar';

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
  activeTargetV1: VideoClip | null;
  selectedT1: TextClip | null;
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
  onAddTextWithFont: (fontItem: GoogleFontItem) => void;
  onApplyFontToSelectedTitle: (fontItem: GoogleFontItem) => void;
  onToggleEffect: (effectId: VideoEffectId) => void;
  onApplyFilterPreset: (preset: ResolveFilterPreset) => void;
  onHoverGradePreview: (grade: ClipColorGrade | null, label?: string | null) => void;
  onHoverEffectPreview: (effectId: VideoEffectId | null, label?: string | null) => void;
  onDropBrandLogo: () => void;
  onAddBrandIntroCard: () => void;
  onApplyTransition: (kind: TransitionKind, duration: number, label: string) => void;
}

const MYANMAR_FONT_REGEX = /myanmar|padauk|tharlon|pyidaungsu/i;
const EFFECT_GROUPS: VideoEffectCategory[] = [
  'Blur & Glow',
  'Stylize',
  'Transform / Lens',
  'Overlays',
];

function OverlayGlyph({ kind, color }: { kind: OverlayClip['kind']; color: string }) {
  if (kind === 'rec-dot') return <Radio size={16} color={color} />;
  if (kind === 'subscribe-pill') return <Bell size={16} color={color} />;
  if (kind === 'cinema-bars') return <RectangleHorizontal size={16} color="#cbd5e1" />;
  if (kind === 'sparkle-badge') return <Sparkles size={16} color={color} />;
  return <ArrowUpRight size={16} color={color} />;
}

function makeFullGrade(patch: Partial<ClipColorGrade>): ClipColorGrade {
  return {
    ...structuredClone(DEFAULT_COLOR_GRADE),
    ...patch,
    lift: { ...DEFAULT_COLOR_GRADE.lift, ...(patch.lift ?? {}) },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(patch.gamma ?? {}) },
    gain: { ...DEFAULT_COLOR_GRADE.gain, ...(patch.gain ?? {}) },
    offset: { ...(DEFAULT_COLOR_GRADE.offset ?? { r: 0, g: 0, b: 0, y: 0 }), ...(patch.offset ?? {}) },
  };
}

export function VnMediaLibrary({
  width,
  activeTab,
  onChangeTab,
  mediaBin = [],
  importingMedia,
  generatingSampleId,
  generatingSfxId = null,
  activeTargetV1,
  selectedT1,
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
  onOpenStockPhotos,
  onTriggerImport,
  onGenerateSample,
  onGenerateSfx,
  onAddAssetToTimeline,
  onPreviewSourceAsset,
  onAddOverlayPreset,
  onAddTitlePreset,
  onAddTextWithFont,
  onApplyFontToSelectedTitle,
  onToggleEffect,
  onApplyFilterPreset,
  onHoverGradePreview,
  onHoverEffectPreview,
  onDropBrandLogo,
  onAddBrandIntroCard,
  onApplyTransition,
}: VnMediaLibraryProps) {
  const [poolBin, setPoolBin] = useState<PoolBinId>(
    (mediaBin ?? []).length > 0 ? 'all' : 'samples',
  );
  const [toolboxSearch, setToolboxSearch] = useState('');
  const [fontCategory, setFontCategory] = useState<FontFilterCat>('all');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([
    'stock:warm-sunset',
    'stock:dark-studio-grid',
  ]);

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

  // Top-half Media Pool assets
  const filteredPoolAssets = useMemo(() => {
    let list = [...(mediaBin ?? [])];
    if (poolBin === 'video') list = list.filter((a) => a.kind === 'video');
    else if (poolBin === 'audio') list = list.filter((a) => a.kind === 'audio');
    else if (poolBin === 'stills') list = list.filter((a) => a.kind === 'image');
    else if (poolBin === 'fav') list = list.filter((a) => favoriteIds.includes(a.id));
    return list;
  }, [mediaBin, poolBin, favoriteIds]);

  const filteredPoolSamples = useMemo(() => {
    let list = [...SAMPLE_CLIP_CATALOG];
    if (poolBin === 'video') list = list.filter((s) => s.kind === 'video');
    else if (poolBin === 'audio') list = list.filter((s) => s.kind === 'audio');
    else if (poolBin === 'stills') list = [];
    else if (poolBin === 'fav') {
      list = list.filter((s) => favoriteIds.includes(`stock:${s.id}`));
    }
    return list;
  }, [poolBin, favoriteIds]);

  // Bottom-half Toolbox search results
  const q = toolboxSearch.trim().toLowerCase();

  const filteredTitles = useMemo(() => {
    if (!q) return RESOLVE_TITLE_PRESETS;
    return RESOLVE_TITLE_PRESETS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.fontFamily.toLowerCase().includes(q),
    );
  }, [q]);

  const fontResults = useMemo(() => {
    if (fontCategory === 'myanmar') {
      const matches = ALL_GOOGLE_FONTS.filter(
        (f) =>
          MYANMAR_FONT_REGEX.test(f.family) &&
          (!q || f.family.toLowerCase().includes(q)),
      );
      return { items: matches.slice(0, 60), totalMatches: matches.length };
    }
    return searchGoogleFonts({
      query: toolboxSearch,
      category: fontCategory === 'all' ? 'all' : fontCategory,
      limit: 60,
    });
  }, [toolboxSearch, fontCategory]);

  // Preload visible Google Fonts gently when Fonts tab is open
  useEffect(() => {
    if (activeTab !== 'fonts') return;
    const batch = fontResults.items.slice(0, 14);
    for (const f of batch) {
      void loadGoogleFontCoepSafe(f.family);
    }
  }, [activeTab, fontResults.items]);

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

  const filteredSfx = useMemo(() => {
    if (!q) return BUILTIN_SFX_PRESETS;
    return BUILTIN_SFX_PRESETS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q),
    );
  }, [q]);

  const activeEffectsIds = useMemo(
    () =>
      new Set(
        (activeTargetV1?.effects ?? [])
          .filter((e) => e.enabled)
          .map((e) => e.id),
      ),
    [activeTargetV1?.effects],
  );

  // Reference scenic thumbnail for live Filter cards
  const filterPreviewSrc = useMemo(() => {
    const firstV1Thumb = (mediaBin ?? []).find(
      (m) => (m.thumbnails ?? []).length > 0,
    )?.thumbnails?.[0];
    return firstV1Thumb || sampleThumbMap['warm-sunset'] || '';
  }, [mediaBin, sampleThumbMap]);

  return (
    <aside
      className="vn-library-panel resolve-edit-left"
      style={{ width }}
      aria-label="Media Pool and Edit Toolbox"
    >
      {/* ====================================================================
          TOP-LEFT: COMPACT MEDIA POOL & BINS
          ==================================================================== */}
      <div className="resolve-pool-half" id="edit-media-pool-section">
        <div className="resolve-half-header">
          <span className="resolve-half-title">
            <FolderOpen size={12} color="#38bdf8" />
            <span>Media Pool</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              id="cut-import-btn"
              type="button"
              className="vn-import-btn compact"
              onClick={onTriggerImport}
              disabled={importingMedia}
              title="Import local video, audio, or still images"
            >
              {importingMedia ? <Loader2 size={11} className="spin" /> : <Plus size={11} />}
              <span>Import</span>
            </button>
            <button
              id="cut-record-btn"
              type="button"
              className="vn-record-btn compact"
              onClick={onOpenRecorder}
              title="Record Screen or Webcam directly into Media Pool"
            >
              <Video size={11} />
              <span>Rec</span>
            </button>
            {onOpenStockPhotos && (
              <button
                id="cut-stock-photos-btn"
                type="button"
                className="vn-record-btn compact"
                onClick={onOpenStockPhotos}
                title="Browse open-source Stock Photos (Starter Pack & Openverse)"
              >
                <ImageIcon size={11} />
                <span>Stock</span>
              </button>
            )}
          </div>
        </div>

        {/* Bin Filter Pills */}
        <div className="vn-lib-substrip smart-bins" role="tablist" aria-label="Media Pool Bins">
          {(
            [
              ['samples', 'Samples'],
              ['all', 'Project'],
              ['video', 'Video'],
              ['audio', 'Audio'],
              ['stills', 'Stills'],
              ['fav', 'Fav'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`edit-pool-bin-${id}`}
              type="button"
              role="tab"
              aria-selected={poolBin === id}
              className={`vn-subpill ${poolBin === id ? 'active' : ''}`}
              onClick={() => setPoolBin(id)}
            >
              {id === 'fav' && <Star size={8} />}
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Pool Tiles */}
        <div className="resolve-pool-scroll">
          {poolBin !== 'samples' && filteredPoolAssets.length > 0 && (
            <div className="vn-media-grid-3" style={{ marginBottom: 6 }}>
              {filteredPoolAssets.map((asset) => {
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
                    title={`${asset.name} — Click to add to timeline or drag`}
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
                        title={isFav ? 'Unstar clip' : 'Star clip'}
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
          )}

          {(poolBin === 'samples' ||
            (poolBin !== 'stills' &&
              (filteredPoolAssets.length === 0 || poolBin === 'all' || poolBin === 'fav'))) && (
            <>
              <div className="vn-lib-section-label" style={{ marginBottom: 4 }}>
                <span>Sample Media · Procedural</span>
                <span className="mono">{filteredPoolSamples.length}</span>
              </div>
              <div className="vn-media-grid-3">
                {filteredPoolSamples.map((sample) => {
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
                      title={`${sample.label} · ${sample.tagline} (Click to add to timeline)`}
                    >
                      <div className="vn-media-thumb">
                        {thumb ? (
                          <img src={thumb} alt={sample.label} draggable={false} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', background: sample.swatch }} />
                        )}
                        {isBusy && (
                          <div className="vn-stock-center-icon busy-bg">
                            <Loader2 size={14} className="spin" color="#ffffff" />
                          </div>
                        )}
                        <button
                          type="button"
                          className={`vn-tile-fav ${isFav ? 'active' : ''}`}
                          title={isFav ? 'Unstar sample' : 'Star sample'}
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
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
          BOTTOM-LEFT: TOOLBOX & LIBRARY BROWSER
          ==================================================================== */}
      <div className="resolve-toolbox-half" id="edit-toolbox-section">
        <div className="resolve-half-header toolbox">
          <span className="resolve-half-title">
            <Sparkles size={12} color="#facc15" />
            <span>Toolbox</span>
          </span>
          <div className="resolve-toolbox-search">
            <Search size={10} />
            <input
              id="edit-toolbox-search-input"
              type="text"
              placeholder={
                activeTab === 'fonts'
                  ? `Search ${TOTAL_GOOGLE_FONTS_COUNT.toLocaleString()} fonts…`
                  : `Search ${activeTab}…`
              }
              value={toolboxSearch}
              onChange={(e) => setToolboxSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Toolbox Category Tabs */}
        <div className="resolve-toolbox-tabs" role="tablist" aria-label="Edit Toolbox Categories">
          {(
            [
              ['titles', 'Titles', Type],
              ['fonts', 'Fonts', ALargeSmall],
              ['effects', 'Effects', Sparkles],
              ['filters', 'Filters', SlidersHorizontal],
              ['transitions', 'Trans', Wand2],
              ['sfx', 'SFX', Music],
              ['elements', 'Elem', Shapes],
              ['captions', 'SRT', Subtitles],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              id={`edit-toolbox-${id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`resolve-tb-tab ${activeTab === id ? 'active' : ''}`}
              onClick={() => onChangeTab(id)}
              title={label}
            >
              <Icon size={11} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Toolbox Scrollable Content */}
        <div className="resolve-toolbox-scroll">
          {/* 1. TITLES (12+ Styled Cards wired to Google Fonts & Brand Kit) */}
          {activeTab === 'titles' && (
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
                    title={`${tpl.label} (${tpl.fontFamily}) — Click to add to T1 at playhead`}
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
                      <span className="resolve-title-card-font mono">{tpl.fontFamily}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. DEDICATED FONTS BROWSER (1,960+ Google Fonts + Myanmar + 1-Click Add to T1) */}
          {activeTab === 'fonts' && (
            <div className="vn-lib-section" id="edit-fonts-browser">
              <div className="resolve-font-cats" role="tablist" aria-label="Font Categories">
                {(
                  [
                    ['all', 'All'],
                    ['sans-serif', 'Sans'],
                    ['serif', 'Serif'],
                    ['display', 'Display'],
                    ['monospace', 'Mono'],
                    ['handwriting', 'Script'],
                    ['myanmar', 'Myanmar'],
                  ] as const
                ).map(([catId, label]) => (
                  <button
                    key={catId}
                    id={`edit-font-cat-${catId}`}
                    type="button"
                    role="tab"
                    aria-selected={fontCategory === catId}
                    className={`vn-subpill ${fontCategory === catId ? 'active' : ''}`}
                    onClick={() => setFontCategory(catId)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="vn-lib-section-label">
                <span>Google Fonts Catalog</span>
                <span className="mono">
                  {fontResults.totalMatches.toLocaleString()} matches
                </span>
              </div>

              <div className="resolve-fonts-list">
                {fontResults.items.map((font) => {
                  const isApplied =
                    selectedT1?.fontFamily?.toLowerCase().includes(font.family.toLowerCase()) ??
                    false;
                  return (
                    <div
                      key={font.family}
                      id={`edit-font-card-${font.family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      className={`resolve-font-card ${isApplied ? 'active' : ''}`}
                      onMouseEnter={() => {
                        void loadGoogleFontCoepSafe(font.family);
                      }}
                      onClick={() => {
                        void loadGoogleFontCoepSafe(font.family);
                        recordRecentFont(font.family);
                        if (selectedT1) {
                          onApplyFontToSelectedTitle(font);
                        } else {
                          onAddTextWithFont(font);
                        }
                      }}
                      title={
                        selectedT1
                          ? `Click to apply ${font.family} to selected title, or press + T1 to insert new text`
                          : `Click to add a new title in ${font.family} at the playhead`
                      }
                    >
                      <div className="resolve-font-card-top">
                        <span className="resolve-font-name">{font.family}</span>
                        <div className="resolve-font-actions">
                          {selectedT1 && (
                            <button
                              type="button"
                              className="resolve-font-btn apply"
                              title={`Apply ${font.family} to selected title`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void loadGoogleFontCoepSafe(font.family);
                                recordRecentFont(font.family);
                                onApplyFontToSelectedTitle(font);
                              }}
                            >
                              {isApplied ? <Check size={9} /> : null} Apply
                            </button>
                          )}
                          <button
                            type="button"
                            className="resolve-font-btn add"
                            title={`Add new T1 text clip using ${font.family}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void loadGoogleFontCoepSafe(font.family);
                              recordRecentFont(font.family);
                              onAddTextWithFont(font);
                            }}
                          >
                            <Plus size={9} /> T1
                          </button>
                        </div>
                      </div>
                      <div
                        className="resolve-font-preview"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {fontCategory === 'myanmar'
                          ? 'မြန်မာစာ · The quick brown fox'
                          : 'The quick brown fox jumps'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. EFFECTS (16 Real Working WebGL2/Canvas Effects grouped in 4 categories + Hover Preview) */}
          {activeTab === 'effects' && (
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
                            title={`${fx.label} — ${fx.desc}. Click to ${applied ? 'remove' : 'apply'}.`}
                          >
                            <span
                              className="resolve-fx-swatch"
                              style={{ background: fx.swatch }}
                            >
                              {applied && <Check size={11} color="#ffffff" />}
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

          {/* 4. FILTERS (12 1-Click Visual Filter Presets with Live Preview Cards + Hover Preview) */}
          {activeTab === 'filters' && (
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
                      title={`${flt.label} — ${flt.desc}. Hover to preview, click to apply.`}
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

          {/* 5. TRANSITIONS (11 Working Video Transitions with Animated Hover Preview) */}
          {activeTab === 'transitions' && (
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

          {/* 6. AUDIO FX / SFX (8 Procedural Web Audio SFX onto A2) */}
          {activeTab === 'sfx' && (
            <div className="vn-lib-section" id="edit-sfx-browser">
              <div className="vn-lib-section-label">
                <span>Procedural SFX (Drop onto A2)</span>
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

          {/* 7. OVERLAY ELEMENTS (O1) */}
          {activeTab === 'elements' && (
            <div className="vn-lib-section" id="edit-elements-browser">
              <div className="vn-lib-section-label">
                <span>Graphic Overlays (O1)</span>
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
                <button
                  id="vn-element-brand-logo"
                  type="button"
                  className="vn-element-card"
                  onClick={onDropBrandLogo}
                  title="Drop active Brand Kit watermark onto O1"
                >
                  <span className="vn-element-icon">
                    <Layers size={16} color={activeBrandKit.accentColor} />
                  </span>
                  <span className="vn-element-title">Brand Watermark</span>
                  <span className="vn-element-sub">Active Kit · O1</span>
                </button>
              </div>
            </div>
          )}

          {/* 8. SRT CAPTIONS */}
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
        </div>
      </div>
    </aside>
  );
}
