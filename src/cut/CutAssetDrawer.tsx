import { useEffect, useMemo, useState, type RefObject } from 'react';
import {
  Search,
  Upload,
  Sparkles,
  Loader2,
  Music,
  Mic,
  Radio,
  Bell,
  RectangleHorizontal,
  ArrowUpRight,
  Stamp,
  Film,
  Image as ImageIcon,
  Wand2,
  Plus,
  Check,
  Video,
  Layers,
  Clock,
} from 'lucide-react';
import {
  ASPECT_RATIO_DIMENSIONS,
  OVERLAY_ELEMENT_PRESETS,
  type AspectRatioPreset,
  type CaptionCue,
  type CaptionStyle,
  type MediaAsset,
  type OverlayClip,
  type SplitScreenLayoutState,
  type TextClip,
  type TransitionKind,
  type VideoClip,
  type VideoEffectId,
  fmtBadgeDuration,
  fmtShortTime,
} from './types';
import { STOCK_4K_CLIPS, stock4kBadge, type Stock4kClip } from './stock4kCatalog';
import { BUILTIN_SFX_PRESETS, type BuiltinSfxId } from './sfxGenerator';
import { RESOLVE_TRANSITION_CATALOG } from './libraryCatalog';
import { captureBaseFrameCanvas, renderEffectThumbDataUrl } from './liveEffectThumbs';
import { SplitScreenTemplatesPanel } from './SplitScreenTemplatesPanel';
import type { SplitScreenTemplate } from './splitScreenTemplates';
import type { BrandKit } from '../utils/brainStore';
import type { StockPhoto } from '../lib/stockPhotos';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetGallery } from './TextPresetGallery';
import { CaptionsPanel } from './CaptionsPanel';

export type CutRailTabId =
  | 'videos'
  | 'photos'
  | 'audio'
  | 'text'
  | 'captions'
  | 'transcript'
  | 'effects'
  | 'stickers'
  | 'format';

interface EffectCardItem {
  id: string;
  effectId: VideoEffectId;
  label: string;
  section: 'TRENDING' | 'FOR YOU';
  tags: string[];
  thumbFilter: string;
  swatch: string;
  stockIdx: number;
}

const EFFECT_CARDS: EffectCardItem[] = [
  {
    id: 'fx-sharpen-edge',
    effectId: 'sharpen',
    label: 'Sharpen Ed...',
    section: 'TRENDING',
    tags: ['retro'],
    thumbFilter: 'contrast(1.28) saturate(1.12)',
    swatch: 'linear-gradient(135deg, #3f3a36, #1f1b18)',
    stockIdx: 0,
  },
  {
    id: 'fx-spooky-night',
    effectId: 'vignette',
    label: 'Spooky Night',
    section: 'TRENDING',
    tags: ['retro'],
    thumbFilter: 'contrast(1.4) brightness(0.75) hue-rotate(-25deg)',
    swatch: 'radial-gradient(circle, #ef4444 0%, #111827 75%)',
    stockIdx: 1,
  },
  {
    id: 'fx-retro-shake',
    effectId: 'camera-shake',
    label: 'Retro Shake',
    section: 'TRENDING',
    tags: ['shake', 'retro'],
    thumbFilter: 'sepia(0.35) contrast(1.15) saturate(1.2)',
    swatch: 'linear-gradient(135deg, #b45309, #1f2937)',
    stockIdx: 2,
  },
  {
    id: 'fx-auto-style',
    effectId: 'adjustment-clip',
    label: 'Auto Style',
    section: 'TRENDING',
    tags: ['rainbow'],
    thumbFilter: 'contrast(1.22) saturate(1.38)',
    swatch: 'linear-gradient(135deg, #27272a, #0f172a)',
    stockIdx: 3,
  },
  {
    id: 'fx-dark-night',
    effectId: 'old-movie',
    label: 'Dark Night',
    section: 'TRENDING',
    tags: ['retro'],
    thumbFilter: 'brightness(0.72) contrast(1.32) saturate(0.8)',
    swatch: 'linear-gradient(135deg, #0f172a, #1e293b)',
    stockIdx: 4,
  },
  {
    id: 'fx-diamond',
    effectId: 'glow-halation',
    label: 'Diamond',
    section: 'TRENDING',
    tags: ['rainbow', 'blur'],
    thumbFilter: 'brightness(1.18) contrast(1.15) saturate(1.3)',
    swatch: 'radial-gradient(circle, #fde68a, #7c2d12)',
    stockIdx: 5,
  },
  {
    id: 'fx-multi-pass',
    effectId: 'split-rgb',
    label: 'Multi Pass',
    section: 'TRENDING',
    tags: ['rainbow', 'shake'],
    thumbFilter: 'hue-rotate(40deg) saturate(1.65) contrast(1.15)',
    swatch: 'linear-gradient(135deg, #ec4899, #3b82f6)',
    stockIdx: 6,
  },
  {
    id: 'fx-bright-camera',
    effectId: 'ken-burns',
    label: 'Bright Camera',
    section: 'TRENDING',
    tags: ['zoom'],
    thumbFilter: 'brightness(1.2) saturate(1.25) hue-rotate(-12deg)',
    swatch: 'linear-gradient(135deg, #10b981, #064e3b)',
    stockIdx: 7,
  },
  {
    id: 'fx-motion-blur',
    effectId: 'directional-blur',
    label: 'Motion Blur',
    section: 'TRENDING',
    tags: ['blur'],
    thumbFilter: 'blur(1.5px) contrast(1.1)',
    swatch: 'linear-gradient(90deg, #38bdf8, #1e3a8a)',
    stockIdx: 8,
  },
  {
    id: 'fx-play-day',
    effectId: 'zoom-pulse',
    label: 'Play Day',
    section: 'TRENDING',
    tags: ['zoom', 'rainbow'],
    thumbFilter: 'saturate(1.45) brightness(1.1) hue-rotate(-18deg)',
    swatch: 'linear-gradient(135deg, #f472b6, #fb923c)',
    stockIdx: 9,
  },
  {
    id: 'fx-halftone-pop',
    effectId: 'halftone',
    label: 'Cartoon Style',
    section: 'TRENDING',
    tags: ['retro', 'rainbow'],
    thumbFilter: 'contrast(1.45) saturate(1.55)',
    swatch: 'linear-gradient(135deg, #ef4444, #f59e0b)',
    stockIdx: 10,
  },
  {
    id: 'fx-soft-blur',
    effectId: 'gaussian-blur',
    label: 'Second Water',
    section: 'TRENDING',
    tags: ['blur'],
    thumbFilter: 'blur(1.8px) brightness(1.06)',
    swatch: 'linear-gradient(135deg, #60a5fa, #1e293b)',
    stockIdx: 11,
  },
  // FOR YOU
  {
    id: 'fx-betamax',
    effectId: 'vhs-scanlines',
    label: 'Betamax',
    section: 'FOR YOU',
    tags: ['retro'],
    thumbFilter: 'sepia(0.25) contrast(1.2) saturate(0.85)',
    swatch: 'repeating-linear-gradient(0deg, #312e81 0 3px, #111827 3px 6px)',
    stockIdx: 12,
  },
  {
    id: 'fx-low-quality',
    effectId: 'pixelate-mosaic',
    label: 'Low Quality',
    section: 'FOR YOU',
    tags: ['retro', 'blur'],
    thumbFilter: 'contrast(1.18) saturate(1.22)',
    swatch: 'linear-gradient(135deg, #d97706, #451a03)',
    stockIdx: 13,
  },
  {
    id: 'fx-retro-shake-2',
    effectId: 'camera-shake',
    label: 'Retro Shake 2',
    section: 'FOR YOU',
    tags: ['shake', 'retro'],
    thumbFilter: 'contrast(1.3) saturate(0.95) hue-rotate(10deg)',
    swatch: 'linear-gradient(135deg, #64748b, #0f172a)',
    stockIdx: 14,
  },
  {
    id: 'fx-dizzy',
    effectId: 'radial-zoom-blur',
    label: 'Dizzy',
    section: 'FOR YOU',
    tags: ['blur', 'zoom'],
    thumbFilter: 'blur(1.2px) hue-rotate(15deg) saturate(1.3)',
    swatch: 'radial-gradient(circle, #38bdf8, #0f172a)',
    stockIdx: 15,
  },
  {
    id: 'fx-retro-shake-3',
    effectId: 'glitch',
    label: 'Retro Shake 3',
    section: 'FOR YOU',
    tags: ['shake', 'rainbow'],
    thumbFilter: 'contrast(1.35) saturate(1.5) hue-rotate(-30deg)',
    swatch: 'linear-gradient(135deg, #06b6d4, #ec4899)',
    stockIdx: 16,
  },
  {
    id: 'fx-chromatic',
    effectId: 'chromatic-aberration',
    label: 'Red Head',
    section: 'FOR YOU',
    tags: ['rainbow'],
    thumbFilter: 'saturate(1.6) contrast(1.2) hue-rotate(-14deg)',
    swatch: 'linear-gradient(135deg, #f43f5e, #7c2d12)',
    stockIdx: 17,
  },
];

const TAB_SEARCH_PLACEHOLDER: Record<CutRailTabId, string> = {
  videos: 'Search videos',
  photos: 'Search photos',
  audio: 'Search audio',
  text: 'Search text',
  captions: 'Search captions',
  transcript: 'Search transcript',
  effects: 'Search effects',
  stickers: 'Search stickers',
  format: 'Search formats',
};

const TAB_CHIPS: Record<CutRailTabId, string[]> = {
  effects: ['blur', 'zoom', 'retro', 'shake', 'rainbow'],
  videos: ['all', 'nature', 'city', 'lifestyle', 'uploads'],
  photos: ['all', 'cinematic', 'portrait', 'nature', 'urban'],
  audio: ['all', 'sfx', 'uploads', 'voice'],
  text: ['all', 'titles', 'captions', 'cinema'],
  captions: ['all', 'auto', 'srt'],
  transcript: ['all', 'speakers', 'edit'],
  stickers: ['all', 'overlays', 'transitions', 'brand'],
  format: ['ratio', 'split-screen'],
};

interface CutAssetDrawerProps {
  activeTab: CutRailTabId;
  mediaBin: MediaAsset[];
  importingMedia: boolean;
  loadingStockId?: string | null;
  generatingSfxId?: BuiltinSfxId | null;
  activeTargetV1: VideoClip | null;
  activeBrandKit: BrandKit;
  playhead: number;
  aspectRatio: AspectRatioPreset;
  autoReframe: boolean;
  splitScreenLayout?: SplitScreenLayoutState | null;
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  captionsVisible: boolean;
  stockPhotoTarget?: 'pool' | 'V1' | 'V2';
  isRecordingVoiceover: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  imageRef?: RefObject<HTMLImageElement | null>;
  onChangeAspectRatio: (ratio: AspectRatioPreset) => void;
  onToggleAutoReframe: () => void;
  onSelectSplitTemplate?: (template: SplitScreenTemplate) => void;
  onUpdateSplitLayout?: (patch: Partial<SplitScreenLayoutState>) => void;
  onClearSplitLayout?: () => void;
  onAssignSplitSlotAsset?: (slotIndex: number, asset: MediaAsset) => void;
  onAssignSplitSlotStock?: (slotIndex: number, stock: Stock4kClip) => void;
  onClearSplitSlot?: (slotIndex: number) => void;
  onSwapSplitSlots?: (slotA: number, slotB: number) => void;
  onOpenPhotosForSplitSlot?: (slotIndex: number) => void;
  onChangeStockPhotoTarget?: (target: 'pool' | 'V1' | 'V2') => void;
  onSelectStockPhoto?: (photo: StockPhoto) => void | Promise<void>;
  onToggleCaptionsVisible: () => void;
  onReplaceCaptionCues: (cues: CaptionCue[]) => void;
  onAddCaptionCue: () => void;
  onUpdateCaptionCue: (id: string, patch: Partial<CaptionCue>) => void;
  onDeleteCaptionCue: (id: string) => void;
  onUpdateCaptionStyle: (patch: Partial<CaptionStyle>) => void;
  onAutoGenerateCaptions?: () => Promise<number>;
  onSeekTo: (time: number) => void;
  onExportSrt: () => void;
  onExportVtt?: () => void;
  onStatus: (msg: string) => void;
  onTriggerImport: () => void;
  onAddStockClip?: (clip: Stock4kClip) => void;
  onGenerateSfx: (sfxId: BuiltinSfxId) => void;
  onToggleVoiceover: () => void;
  onAddAssetToTimeline: (
    asset: MediaAsset,
    explicitTrack?: 'V1' | 'V2' | 'A1' | 'A2',
  ) => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => void;
  onAddTitlePreset: (preset: Omit<TextClip, 'id' | 'track' | 'start'>, label?: string) => void;
  onApplyEffectClip: (effectId: VideoEffectId, label: string) => void;
  onHoverEffectPreview: (effectId: VideoEffectId | null, label?: string | null) => void;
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

export function CutAssetDrawer({
  activeTab,
  mediaBin = [],
  importingMedia,
  loadingStockId,
  generatingSfxId = null,
  activeTargetV1,
  activeBrandKit,
  playhead,
  aspectRatio,
  autoReframe,
  splitScreenLayout = null,
  captionCues = [],
  captionStyle,
  captionsVisible,
  stockPhotoTarget = 'V1',
  isRecordingVoiceover,
  videoRef,
  imageRef,
  onChangeAspectRatio,
  onToggleAutoReframe,
  onSelectSplitTemplate,
  onUpdateSplitLayout,
  onClearSplitLayout,
  onAssignSplitSlotAsset,
  onAssignSplitSlotStock,
  onClearSplitSlot,
  onSwapSplitSlots,
  onOpenPhotosForSplitSlot,
  onChangeStockPhotoTarget,
  onSelectStockPhoto,
  onToggleCaptionsVisible,
  onReplaceCaptionCues,
  onAddCaptionCue,
  onUpdateCaptionCue,
  onDeleteCaptionCue,
  onUpdateCaptionStyle,
  onAutoGenerateCaptions,
  onSeekTo,
  onExportSrt,
  onExportVtt,
  onStatus,
  onTriggerImport,
  onAddStockClip,
  onGenerateSfx,
  onToggleVoiceover,
  onAddAssetToTimeline,
  onAddOverlayPreset,
  onAddTitlePreset,
  onApplyEffectClip,
  onHoverEffectPreview,
  onDropBrandLogo,
  onAddBrandIntroCard,
  onApplyTransition,
}: CutAssetDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [effectThumbMap, setEffectThumbMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (activeTab !== 'effects') return;
    let alive = true;
    const render = () => {
      if (!alive) return;
      const base = captureBaseFrameCanvas(videoRef?.current, imageRef?.current, null);
      const next: Record<string, string> = {};
      for (const fx of EFFECT_CARDS) {
        if (!next[fx.effectId]) {
          next[fx.effectId] = renderEffectThumbDataUrl(base, fx.effectId);
        }
      }
      if (alive) setEffectThumbMap(next);
    };
    const timer = window.setTimeout(render, 40);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [activeTab, activeTargetV1?.id, videoRef, imageRef]);

  const q = searchQuery.trim().toLowerCase();
  const chips = TAB_CHIPS[activeTab] ?? [];

  const handleChipClick = (chip: string) => {
    setActiveChip((prev) => (prev === chip ? null : chip));
  };

  const filteredEffects = useMemo(() => {
    return EFFECT_CARDS.filter((fx) => {
      const matchesChip = !activeChip || activeChip === 'all' || fx.tags.includes(activeChip);
      const matchesQuery =
        !q ||
        fx.label.toLowerCase().includes(q) ||
        fx.effectId.toLowerCase().includes(q) ||
        fx.tags.some((t) => t.includes(q));
      return matchesChip && matchesQuery;
    });
  }, [activeChip, q]);

  const trendingEffects = useMemo(
    () => filteredEffects.filter((e) => e.section === 'TRENDING'),
    [filteredEffects],
  );
  const forYouEffects = useMemo(
    () => filteredEffects.filter((e) => e.section === 'FOR YOU'),
    [filteredEffects],
  );

  const filteredStockVideos = useMemo(() => {
    return STOCK_4K_CLIPS.filter((clip) => {
      if (activeChip === 'uploads') return false;
      const matchesChip =
        !activeChip ||
        activeChip === 'all' ||
        clip.category.toLowerCase().includes(activeChip);
      const matchesQuery =
        !q ||
        clip.title.toLowerCase().includes(q) ||
        clip.category.toLowerCase().includes(q);
      return matchesChip && matchesQuery;
    });
  }, [activeChip, q]);

  const uploadedVideos = useMemo(
    () =>
      mediaBin.filter(
        (m) =>
          (m.kind === 'video' || m.kind === 'image') &&
          (!q || m.name.toLowerCase().includes(q)),
      ),
    [mediaBin, q],
  );

  const uploadedAudio = useMemo(
    () =>
      mediaBin.filter(
        (m) => m.kind === 'audio' && (!q || m.name.toLowerCase().includes(q)),
      ),
    [mediaBin, q],
  );

  const filteredSfx = useMemo(
    () =>
      BUILTIN_SFX_PRESETS.filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.desc.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredCaptions = useMemo(
    () =>
      captionCues.filter(
        (c) => !q || c.text.toLowerCase().includes(q),
      ),
    [captionCues, q],
  );

  const renderEffectCard = (fx: EffectCardItem) => {
    const thumbSrc = effectThumbMap[fx.effectId];
    const isApplied = Boolean(
      activeTargetV1?.effects?.some((e) => e.id === fx.effectId && e.enabled),
    );
    return (
      <button
        key={fx.id}
        id={`cut-effect-card-${fx.id}`}
        type="button"
        draggable
        className={`cut-clean-grid-card ${isApplied ? 'active' : ''}`}
        title={`Click or drag "${fx.label}" onto the timeline`}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData('text/gleedwave-effect-id', fx.effectId);
          e.dataTransfer.setData('text/gleedwave-effect-label', fx.label);
        }}
        onMouseEnter={() => onHoverEffectPreview(fx.effectId, fx.label)}
        onMouseLeave={() => onHoverEffectPreview(null, null)}
        onClick={() => onApplyEffectClip(fx.effectId, fx.label)}
      >
        <div
          className="cut-clean-thumb-box"
          style={{ background: fx.swatch }}
        >
          {thumbSrc && (
            <img
              src={thumbSrc}
              alt={fx.label}
              draggable={false}
              style={{ filter: fx.thumbFilter }}
            />
          )}
        </div>
        <span className="cut-clean-thumb-label">{fx.label}</span>
      </button>
    );
  };

  return (
    <aside
      id="cut-asset-drawer"
      className="cut-clean-drawer"
      aria-label={`${activeTab} asset drawer`}
    >
      {/* Top Search Bar */}
      <div className="cut-clean-search-wrap">
        <Search size={14} className="cut-clean-search-ico" aria-hidden="true" />
        <input
          id="cut-drawer-search-input"
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={TAB_SEARCH_PLACEHOLDER[activeTab]}
          aria-label={TAB_SEARCH_PLACEHOLDER[activeTab]}
        />
      </div>

      {/* Horizontal Scrollable Filter Chips */}
      {chips.length > 0 && (
        <div className="cut-clean-chips-row" role="tablist" aria-label="Filter chips">
          {chips.map((chip) => {
            const isActive = activeChip === chip;
            return (
              <button
                key={chip}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`cut-clean-chip ${isActive ? 'active' : ''}`}
                onClick={() => handleChipClick(chip)}
              >
                {chip}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Rounded Card Container */}
      <div className="cut-clean-drawer-card">
        {/* 1. EFFECTS TAB (Default — exact 3-col TRENDING / FOR YOU layout) */}
        {activeTab === 'effects' && (
          <div className="cut-clean-drawer-scroll">
            {trendingEffects.length > 0 && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">TRENDING</div>
                <div className="cut-clean-grid-3">
                  {trendingEffects.map(renderEffectCard)}
                </div>
              </div>
            )}

            {forYouEffects.length > 0 && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">FOR YOU</div>
                <div className="cut-clean-grid-3">
                  {forYouEffects.map(renderEffectCard)}
                </div>
              </div>
            )}

            {trendingEffects.length === 0 && forYouEffects.length === 0 && (
              <div className="cut-clean-empty">
                <Wand2 size={18} />
                <span>No matching effects</span>
              </div>
            )}
          </div>
        )}

        {/* 2. VIDEOS TAB */}
        {activeTab === 'videos' && (
          <div className="cut-clean-drawer-scroll">
            <button
              id="cut-drawer-import-btn"
              type="button"
              className="cut-clean-action-btn"
              onClick={onTriggerImport}
              disabled={importingMedia}
            >
              {importingMedia ? <Loader2 size={13} className="spin" /> : <Upload size={13} />}
              <span>{importingMedia ? 'Importing…' : 'Import Video / Media'}</span>
            </button>

            {uploadedVideos.length > 0 && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">MY MEDIA ({uploadedVideos.length})</div>
                <div className="cut-clean-grid-3">
                  {uploadedVideos.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      draggable
                      className="cut-clean-grid-card"
                      title={`Add "${asset.name}" to timeline`}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'copy';
                        e.dataTransfer.setData('text/gleedwave-asset-id', asset.id);
                      }}
                      onClick={() => onAddAssetToTimeline(asset, 'V1')}
                    >
                      <div className="cut-clean-thumb-box">
                        {asset.thumbnails[0] ? (
                          <img src={asset.thumbnails[0]} alt={asset.name} draggable={false} />
                        ) : (
                          <Film size={18} />
                        )}
                        <span className="cut-clean-thumb-dur">
                          {fmtBadgeDuration(asset.duration)}
                        </span>
                      </div>
                      <span className="cut-clean-thumb-label">{asset.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredStockVideos.length > 0 && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">TRENDING CLIPS</div>
                <div className="cut-clean-grid-3">
                  {filteredStockVideos.map((clip) => {
                    const isLoading = loadingStockId === clip.id;
                    return (
                      <button
                        key={clip.id}
                        id={`cut-stock4k-${clip.id}`}
                        type="button"
                        draggable
                        className="cut-clean-grid-card"
                        disabled={isLoading}
                        title={`Add "${clip.title}" (${stock4kBadge(clip)}) to timeline`}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'copy';
                          e.dataTransfer.setData('text/gleedwave-stock4k-id', clip.id);
                        }}
                        onClick={() => onAddStockClip?.(clip)}
                      >
                        <div className="cut-clean-thumb-box">
                          <img
                            src={clip.posterUrl}
                            alt={clip.title}
                            loading="lazy"
                            draggable={false}
                          />
                          <span className="cut-clean-thumb-badge">
                            {isLoading ? '…' : stock4kBadge(clip)}
                          </span>
                        </div>
                        <span className="cut-clean-thumb-label">{clip.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. PHOTOS TAB */}
        {activeTab === 'photos' && (
          <div className="cut-clean-drawer-scroll">
            <button
              type="button"
              className="cut-clean-action-btn"
              onClick={onTriggerImport}
            >
              <ImageIcon size={13} />
              <span>Import Local Photo</span>
            </button>
            {onSelectStockPhoto && (
              <LazyStockPhotoPicker
                variant="embedded"
                onSelectPhoto={onSelectStockPhoto}
                headerExtra={
                  onChangeStockPhotoTarget ? (
                    <div className="cut-clean-mini-seg">
                      {(['V1', 'V2', 'pool'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={stockPhotoTarget === t ? 'active' : ''}
                          onClick={() => onChangeStockPhotoTarget(t)}
                        >
                          {t === 'pool' ? 'Pool' : `+${t}`}
                        </button>
                      ))}
                    </div>
                  ) : undefined
                }
              />
            )}
          </div>
        )}

        {/* 4. AUDIO TAB */}
        {activeTab === 'audio' && (
          <div className="cut-clean-drawer-scroll">
            <div className="cut-clean-btn-row">
              <button
                type="button"
                className="cut-clean-action-btn"
                onClick={onTriggerImport}
              >
                <Upload size={13} />
                <span>Import Audio</span>
              </button>
              <button
                type="button"
                className={`cut-clean-action-btn ${isRecordingVoiceover ? 'recording' : ''}`}
                onClick={onToggleVoiceover}
              >
                <Mic size={13} />
                <span>{isRecordingVoiceover ? 'Stop Rec' : 'Voiceover'}</span>
              </button>
            </div>

            {uploadedAudio.length > 0 && activeChip !== 'sfx' && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">MY AUDIO</div>
                <div className="cut-clean-list">
                  {uploadedAudio.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      draggable
                      className="cut-clean-list-row"
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'copy';
                        e.dataTransfer.setData('text/gleedwave-asset-id', asset.id);
                      }}
                      onClick={() => onAddAssetToTimeline(asset, 'A1')}
                    >
                      <Music size={13} />
                      <span className="cut-clean-list-name">{asset.name}</span>
                      <span className="cut-clean-list-meta">{fmtBadgeDuration(asset.duration)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeChip !== 'uploads' && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">SOUND EFFECTS</div>
                <div className="cut-clean-list">
                  {filteredSfx.map((sfx) => {
                    const busy = generatingSfxId === sfx.id;
                    return (
                      <button
                        key={sfx.id}
                        type="button"
                        className="cut-clean-list-row"
                        disabled={busy}
                        onClick={() => onGenerateSfx(sfx.id)}
                      >
                        {busy ? <Loader2 size={13} className="spin" /> : <Music size={13} />}
                        <span className="cut-clean-list-name">{sfx.name}</span>
                        <Plus size={12} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. TEXT TAB */}
        {activeTab === 'text' && (
          <div className="cut-clean-drawer-scroll">
            <TextPresetGallery
              onAddTitlePreset={(clip, label) => onAddTitlePreset(clip, label)}
            />
          </div>
        )}

        {/* 6. CAPTIONS TAB */}
        {activeTab === 'captions' && (
          <div className="cut-clean-drawer-scroll">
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
              onExportVtt={onExportVtt}
              onAutoGenerateCaptions={onAutoGenerateCaptions}
              onStatus={onStatus}
            />
          </div>
        )}

        {/* 7. TRANSCRIPT TAB */}
        {activeTab === 'transcript' && (
          <div className="cut-clean-drawer-scroll">
            <div className="cut-clean-btn-row">
              <button
                type="button"
                className="cut-clean-action-btn"
                onClick={() => {
                  if (onAutoGenerateCaptions) {
                    void onAutoGenerateCaptions();
                  } else {
                    onAddCaptionCue();
                  }
                }}
              >
                <Sparkles size={13} />
                <span>Auto Transcribe</span>
              </button>
              <button
                type="button"
                className="cut-clean-action-btn"
                onClick={onAddCaptionCue}
              >
                <Plus size={13} />
                <span>Add Line</span>
              </button>
            </div>

            <div className="cut-clean-section">
              <div className="cut-clean-section-title">
                TIMELINE TRANSCRIPT ({filteredCaptions.length})
              </div>
              {filteredCaptions.length === 0 ? (
                <div className="cut-clean-empty">
                  <Clock size={16} />
                  <span>No transcript lines yet. Click Auto Transcribe or Add Line.</span>
                </div>
              ) : (
                <div className="cut-clean-transcript-list">
                  {filteredCaptions.map((cue) => (
                    <div
                      key={cue.id}
                      className={`cut-clean-transcript-item ${
                        playhead >= cue.start && playhead <= cue.end ? 'active' : ''
                      }`}
                      onClick={() => onSeekTo(cue.start)}
                    >
                      <span className="cut-clean-transcript-time mono">
                        {fmtShortTime(cue.start)}
                      </span>
                      <textarea
                        rows={2}
                        value={cue.text}
                        aria-label={`Transcript at ${fmtShortTime(cue.start)}`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateCaptionCue(cue.id, { text: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 8. STICKERS TAB (Overlays, Transitions & Brand Kit) */}
        {activeTab === 'stickers' && (
          <div className="cut-clean-drawer-scroll">
            {(!activeChip || activeChip === 'all' || activeChip === 'overlays') && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">STICKERS &amp; OVERLAYS</div>
                <div className="cut-clean-grid-3">
                  {OVERLAY_ELEMENT_PRESETS.filter(
                    (p) => !q || p.label.toLowerCase().includes(q),
                  ).map((preset) => (
                    <button
                      key={preset.kind}
                      type="button"
                      className="cut-clean-grid-card"
                      onClick={() => onAddOverlayPreset(preset)}
                    >
                      <div className="cut-clean-thumb-box sticker-box">
                        <OverlayGlyph kind={preset.kind} color={preset.accentColor} />
                      </div>
                      <span className="cut-clean-thumb-label">{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(!activeChip || activeChip === 'all' || activeChip === 'transitions') && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">TRANSITIONS</div>
                <div className="cut-clean-grid-3">
                  {RESOLVE_TRANSITION_CATALOG.filter(
                    (t) => !q || t.label.toLowerCase().includes(q),
                  ).map((tr) => (
                    <button
                      key={tr.kind}
                      type="button"
                      className="cut-clean-grid-card"
                      onClick={() => onApplyTransition(tr.kind, tr.duration, tr.label)}
                    >
                      <div className="cut-clean-thumb-box sticker-box">
                        <Layers size={17} color="#a8d8ea" />
                      </div>
                      <span className="cut-clean-thumb-label">{tr.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(!activeChip || activeChip === 'all' || activeChip === 'brand') && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">BRAND KIT</div>
                <div className="cut-clean-btn-row">
                  <button
                    type="button"
                    className="cut-clean-action-btn"
                    onClick={onDropBrandLogo}
                  >
                    <Stamp size={13} />
                    <span>Drop Logo</span>
                  </button>
                  <button
                    type="button"
                    className="cut-clean-action-btn"
                    onClick={onAddBrandIntroCard}
                  >
                    <Video size={13} />
                    <span>Intro Card</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 9. FORMAT TAB (Aspect Ratio, Auto-Reframe & Split-Screen Templates) */}
        {activeTab === 'format' && (
          <div className="cut-clean-drawer-scroll">
            {(!activeChip || activeChip === 'ratio') && (
              <div className="cut-clean-section">
                <div className="cut-clean-section-title">ASPECT RATIO</div>
                <div className="cut-clean-format-grid">
                  {(Object.keys(ASPECT_RATIO_DIMENSIONS) as AspectRatioPreset[]).map((ratio) => {
                    const active = aspectRatio === ratio;
                    const info = ASPECT_RATIO_DIMENSIONS[ratio];
                    return (
                      <button
                        key={ratio}
                        id={`cut-format-ratio-${ratio.replace(':', 'x')}`}
                        type="button"
                        className={`cut-clean-format-card ${active ? 'active' : ''}`}
                        onClick={() => onChangeAspectRatio(ratio)}
                      >
                        <span className="cut-clean-format-ratio">{ratio}</span>
                        <span className="cut-clean-format-sub">
                          {info.width}×{info.height}
                        </span>
                        {active && <Check size={12} className="cut-clean-format-check" />}
                      </button>
                    );
                  })}
                </div>
                <button
                  id="cut-format-autoreframe-btn"
                  type="button"
                  className={`cut-clean-action-btn ${autoReframe ? 'active' : ''}`}
                  onClick={onToggleAutoReframe}
                >
                  <Sparkles size={13} />
                  <span>Auto-Reframe: {autoReframe ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            )}

            {(!activeChip || activeChip === 'split-screen') &&
              onSelectSplitTemplate &&
              onUpdateSplitLayout &&
              onClearSplitLayout &&
              onAssignSplitSlotAsset &&
              onAssignSplitSlotStock &&
              onClearSplitSlot &&
              onSwapSplitSlots && (
                <div className="cut-clean-section">
                  <div className="cut-clean-section-title">SPLIT-SCREEN LAYOUTS</div>
                  <SplitScreenTemplatesPanel
                    activeLayout={splitScreenLayout}
                    mediaBin={mediaBin}
                    onSelectTemplate={onSelectSplitTemplate}
                    onUpdateLayout={onUpdateSplitLayout}
                    onClearLayout={onClearSplitLayout}
                    onAssignSlotAsset={onAssignSplitSlotAsset}
                    onAssignSlotStock={onAssignSplitSlotStock}
                    onClearSlot={onClearSplitSlot}
                    onSwapSlots={onSwapSplitSlots}
                    onOpenPhotosForSlot={onOpenPhotosForSplitSlot}
                  />
                </div>
              )}
          </div>
        )}
      </div>
    </aside>
  );
}
