import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Palette,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Gauge,
  Droplets,
  ChevronUp,
  ChevronDown,
  Upload,
  BookmarkPlus,
  Trash2,
  Check,
  Snowflake,
  Pipette,
} from 'lucide-react';
import {
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
  VIDEO_BLEND_MODES,
  type AudioClip,
  type CaptionCue,
  type CaptionStyle,
  type ClipColorGrade,
  type InspectorTabId,
  type ScopeMode,
  type SpeedRampPresetId,
  type TextClip,
  type VideoBlendMode,
  type VideoClip,
  type VideoEffectId,
  type VideoMaskShape,
} from './types';
import { buildLiveGradeCss, renderVideoScope } from './colorUtils';
import { ColorWheel } from './ColorWheel';
import {
  RESOLVE_EFFECT_CATALOG,
  RESOLVE_FILTER_PRESETS,
  RESOLVE_LUT_CATALOG,
} from './libraryCatalog';
import { captureBaseFrameCanvas, renderEffectThumbDataUrl } from './liveEffectThumbs';
import { SPEED_RAMP_PRESETS } from './keyframeEngine';
import { STOCK_4K_CLIPS } from './stock4kCatalog';
import { CaptionsPanel } from './CaptionsPanel';
import type { TitlePresetItem } from './VnMediaLibrary';
import { scaleCutGrade, type SharedColorPreset } from '../lib/colorPresets';
import type { BrandKit } from '../utils/brainStore';

export type RightRailTabId = 'filters' | 'adjust' | 'effects' | 'captions' | 'speed' | 'fade';

type FilterCategoryTab =
  | 'all'
  | 'live'
  | 'cinematic'
  | 'film'
  | 'bw'
  | 'food-travel'
  | 'custom-luts';

interface UnifiedFilterItem {
  id: string;
  label: string;
  category: Exclude<FilterCategoryTab, 'all'>;
  patch: Partial<ClipColorGrade>;
  sharedPreset?: SharedColorPreset;
  isCustom?: boolean;
}

interface VnInspectorPanelProps {
  width: number;
  collapsed: boolean;
  activeTab: InspectorTabId;
  onChangeTab: (tab: InspectorTabId) => void;
  onToggleCollapse: () => void;
  playhead?: number;
  videoRef?: RefObject<HTMLVideoElement | null>;
  imageRef?: RefObject<HTMLImageElement | null>;
  fallbackPosterUrl?: string;
  selectedV1: VideoClip | null;
  targetV1: VideoClip | null;
  selectedAudio: { track: 'A1' | 'A2'; clip: AudioClip } | null;
  selectedT1: TextClip | null;
  titlePresets?: TitlePresetItem[];
  sharedColorPresets: SharedColorPreset[];
  activeBrandKit: BrandKit;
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
  onExportVtt?: () => void;
  onAutoGenerateCaptions?: () => Promise<number>;
  onPatchV1: (id: string, patch: Partial<VideoClip>, record?: boolean) => void;
  onPatchV1Color: (id: string, colorPatch: Partial<ClipColorGrade>) => void;
  onApplyFilterToAllClips?: (colorPatch: Partial<ClipColorGrade>, presetId: string | null, intensityPct: number) => void;
  onPatchAudio: (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>) => void;
  onPatchT1: (id: string, patch: Partial<TextClip>) => void;
  onApplySharedColorPreset: (preset: SharedColorPreset, intensityPct?: number) => void;
  onChangePresetIntensity: (intensityPct: number) => void;
  onToggleEffect?: (effectId: VideoEffectId) => void;
  onUpdateEffectIntensity?: (effectId: VideoEffectId, intensity: number) => void;
  onUpdateEffectSpeed?: (effectId: VideoEffectId, speed: number) => void;
  onFreezeFrame?: () => void;
  onImportCubeFile: (file: File) => void;
  onSaveCurrentColorPreset: (name: string) => void;
  onDeleteCustomColorPreset: (id: string) => void;
  onStatus: (msg: string) => void;
}

const CUT_FILTER_THUMB_PRESETS: {
  id: string;
  label: string;
  category: Exclude<FilterCategoryTab, 'all'>;
  patch: Partial<ClipColorGrade>;
}[] = [
  { id: 'none', label: 'None', category: 'live', patch: {} },
  { id: 'vivid', label: 'Vivid', category: 'live', patch: { contrast: 116, saturation: 135, vibrance: 24, exposure: 0.15 } },
  { id: 'charm', label: 'Charm', category: 'live', patch: { tint: 18, temperature: 12, saturation: 112, contrast: 106 } },
  { id: 'sky', label: 'Sky', category: 'live', patch: { temperature: -24, tint: -6, contrast: 108, saturation: 118 } },
  { id: 'beauty', label: 'Beauty', category: 'live', patch: { exposure: 0.2, highlights: 18, contrast: 96, saturation: 108, temperature: 8 } },
  { id: 'art', label: 'Art', category: 'live', patch: { vibrance: 32, contrast: 122, saturation: 124, sharpen: 20 } },
  { id: 'blue', label: 'Blue', category: 'live', patch: { temperature: -38, contrast: 114, saturation: 90, shadows: -10 } },
  { id: 'food', label: 'Food', category: 'food-travel', patch: { temperature: 22, saturation: 128, contrast: 110, sharpen: 15 } },
  { id: 'warn', label: 'Warn', category: 'food-travel', patch: { temperature: 34, tint: 10, contrast: 116, saturation: 115 } },
];

const RIGHT_RAIL_ITEMS: { id: RightRailTabId; label: string; Icon: typeof Palette }[] = [
  { id: 'filters', label: 'Filters', Icon: Palette },
  { id: 'adjust', label: 'Adjust', Icon: SlidersHorizontal },
  { id: 'effects', label: 'Effects', Icon: Sparkles },
  { id: 'captions', label: 'Captions', Icon: Subtitles },
  { id: 'speed', label: 'Speed', Icon: Gauge },
  { id: 'fade', label: 'Fade', Icon: Droplets },
];

const RAMP_PRESET_IDS: SpeedRampPresetId[] = [
  'constant',
  'montage',
  'hero',
  'bullet',
  'flash-in',
  'flash-out',
  'jump-cut',
];

const FILTER_CATEGORY_TABS: { id: FilterCategoryTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live Frame' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'film', label: 'Film / Vintage' },
  { id: 'bw', label: 'B&W' },
  { id: 'food-travel', label: 'Food & Travel' },
  { id: 'custom-luts', label: 'Custom LUTs (.cube)' },
];

const MASK_OPTIONS: { id: VideoMaskShape; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
  { id: 'split-left', label: 'Split' },
];

function normalizeRightTab(tab: InspectorTabId): RightRailTabId {
  if (tab === 'filters') return 'filters';
  if (tab === 'effects' || tab === 'mask') return 'effects';
  if (tab === 'captions' || tab === 'text') return 'captions';
  if (tab === 'speed') return 'speed';
  if (tab === 'fade' || tab === 'opacity') return 'fade';
  return 'adjust';
}

function buildGradeForPreset(patch: Partial<ClipColorGrade>): ClipColorGrade {
  return {
    ...DEFAULT_COLOR_GRADE,
    ...patch,
    lift: { ...DEFAULT_COLOR_GRADE.lift, ...(patch.lift ?? {}) },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(patch.gamma ?? {}) },
    gain: { ...DEFAULT_COLOR_GRADE.gain, ...(patch.gain ?? {}) },
  };
}

export function VnInspectorPanel({
  width,
  collapsed,
  activeTab,
  onChangeTab,
  onToggleCollapse,
  playhead = 0,
  videoRef,
  imageRef,
  fallbackPosterUrl,
  selectedV1,
  targetV1,
  selectedAudio,
  selectedT1,
  titlePresets: _titlePresets = [],
  sharedColorPresets,
  activeBrandKit,
  captionCues,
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
  onExportVtt,
  onAutoGenerateCaptions,
  onPatchV1,
  onPatchV1Color,
  onApplyFilterToAllClips,
  onPatchAudio,
  onPatchT1,
  onApplySharedColorPreset,
  onChangePresetIntensity,
  onToggleEffect,
  onUpdateEffectIntensity,
  onUpdateEffectSpeed,
  onFreezeFrame,
  onImportCubeFile,
  onSaveCurrentColorPreset,
  onDeleteCustomColorPreset,
  onStatus,
}: VnInspectorPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const liveScopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopePosterImgRef = useRef<HTMLImageElement | null>(null);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetDraftName, setPresetDraftName] = useState('');
  const [activeFilterId, setActiveFilterId] = useState<string>('none');
  const [filterCategory, setFilterCategory] = useState<FilterCategoryTab>('all');
  const [filterIntensity, setFilterIntensity] = useState<number>(100);
  const [applyToAll, setApplyToAll] = useState<boolean>(false);
  const [liveFrameUrl, setLiveFrameUrl] = useState<string | null>(null);
  const [liveFxThumbs, setLiveFxThumbs] = useState<Record<string, string>>({});
  const [scopeMode, setScopeMode] = useState<ScopeMode>('waveform');
  const [wbSwatchHex, setWbSwatchHex] = useState<string>('#ffffff');
  const [openGroups, setOpenGroups] = useState({
    wb: true,
    tone: true,
    creative: true,
    filters: true,
    proColor: false,
    scopes: false,
    wheels: false,
  });

  const rightTab = normalizeRightTab(activeTab);
  const activeV1 = selectedV1 ?? targetV1;
  const liveColor = activeV1?.color ?? DEFAULT_COLOR_GRADE;

  // Capture a real mini frame from the active video/image element for live filter & effect thumbnails.
  useEffect(() => {
    let alive = true;
    const captureFrame = () => {
      try {
        const baseCanvas = captureBaseFrameCanvas(
          videoRef?.current,
          imageRef?.current,
          scopePosterImgRef.current,
        );
        const url = baseCanvas.toDataURL('image/jpeg', 0.78);
        if (alive) setLiveFrameUrl(url);

        if (rightTab === 'effects') {
          const fxMap: Record<string, string> = {};
          for (const fx of RESOLVE_EFFECT_CATALOG) {
            fxMap[fx.id] = renderEffectThumbDataUrl(baseCanvas, fx.id);
          }
          if (alive) setLiveFxThumbs(fxMap);
        }
      } catch {
        // Fallback handled gracefully
      }
    };

    const timer = window.setTimeout(captureFrame, 100);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [playhead, activeV1?.id, activeV1?.mediaId, rightTab, videoRef, imageRef]);

  const filterThumbSrc =
    liveFrameUrl || fallbackPosterUrl || STOCK_4K_CLIPS[0]?.posterUrl || '';

  // Real-time Canvas 2D Video Scopes (Waveform / RGB Parade / Vectorscope) sampled from active preview frame
  useEffect(() => {
    if (collapsed || rightTab !== 'adjust' || !openGroups.scopes) return;

    const drawScope = () => {
      const canvas = liveScopeCanvasRef.current;
      if (!canvas) return;
      const vid = videoRef?.current;
      const img = imageRef?.current;
      const source: HTMLVideoElement | HTMLImageElement | null =
        vid && vid.readyState >= 2 && vid.videoWidth > 0
          ? vid
          : img && img.complete && img.naturalWidth > 0
            ? img
            : scopePosterImgRef.current &&
                scopePosterImgRef.current.complete &&
                scopePosterImgRef.current.naturalWidth > 0
              ? scopePosterImgRef.current
              : null;
      renderVideoScope(canvas, source, scopeMode, liveColor);
    };

    if (filterThumbSrc && (!scopePosterImgRef.current || scopePosterImgRef.current.src !== filterThumbSrc)) {
      const poster = new Image();
      poster.crossOrigin = 'anonymous';
      poster.onload = () => {
        scopePosterImgRef.current = poster;
        drawScope();
      };
      poster.src = filterThumbSrc;
    }

    drawScope();
    const timer = window.setInterval(drawScope, 180);
    return () => window.clearInterval(timer);
  }, [
    collapsed,
    rightTab,
    openGroups.scopes,
    scopeMode,
    playhead,
    liveColor,
    filterThumbSrc,
    videoRef,
    imageRef,
  ]);

  const unifiedFilters = useMemo<UnifiedFilterItem[]>(() => {
    const items: UnifiedFilterItem[] = [];
    const seen = new Set<string>();

    // 1. Live Frame quick looks
    for (const f of CUT_FILTER_THUMB_PRESETS) {
      seen.add(f.id);
      items.push({
        id: f.id,
        label: f.label,
        category: f.category,
        patch: f.patch,
      });
    }

    // 2. Shared Presets (including built-ins, user-saved presets, and imported .cube LUTs)
    for (const p of sharedColorPresets) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const cat: Exclude<FilterCategoryTab, 'all'> =
        !p.isBuiltIn || p.category === 'lut' || p.category === 'custom'
          ? 'custom-luts'
          : p.category === 'cinematic'
            ? 'cinematic'
            : p.category === 'film'
              ? 'film'
              : p.category === 'bw'
                ? 'bw'
                : 'food-travel';
      items.push({
        id: p.id,
        label: p.name,
        category: cat,
        patch: p.cutGrade,
        sharedPreset: p,
        isCustom: !p.isBuiltIn,
      });
    }

    // 3. Visual Filter Presets (from libraryCatalog)
    for (const flt of RESOLVE_FILTER_PRESETS) {
      if (seen.has(flt.id)) continue;
      seen.add(flt.id);
      const cat: Exclude<FilterCategoryTab, 'all'> =
        flt.id.includes('bw')
          ? 'bw'
          : flt.id.includes('film') || flt.id.includes('vintage')
            ? 'film'
            : flt.id.includes('moody') || flt.id.includes('night') || flt.id.includes('teal') || flt.id.includes('high-contrast')
              ? 'cinematic'
              : 'food-travel';
      items.push({
        id: flt.id,
        label: flt.label,
        category: cat,
        patch: flt.grade,
      });
    }

    // 4. Procedural 3D LUT Looks
    for (const lut of RESOLVE_LUT_CATALOG) {
      if (seen.has(lut.id)) continue;
      seen.add(lut.id);
      const cat: Exclude<FilterCategoryTab, 'all'> =
        lut.category === 'B&W'
          ? 'bw'
          : lut.category === 'Film Looks' || lut.category === 'Vintage'
            ? 'film'
            : lut.category === 'Cinema' || lut.category === 'Log to Rec.709'
              ? 'cinematic'
              : 'food-travel';
      items.push({
        id: lut.id,
        label: lut.name,
        category: cat,
        patch: lut.grade,
      });
    }

    return items;
  }, [sharedColorPresets]);

  const filterCssMap = useMemo(
    () =>
      Object.fromEntries(
        unifiedFilters.map((f) => [
          f.id,
          buildLiveGradeCss(buildGradeForPreset(f.patch)),
        ]),
      ),
    [unifiedFilters],
  );

  const visibleFilters = useMemo(() => {
    if (filterCategory === 'all') return unifiedFilters;
    return unifiedFilters.filter((f) => f.category === filterCategory);
  }, [unifiedFilters, filterCategory]);

  const toggleGroup = (k: keyof typeof openGroups) =>
    setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));

  const handleConfirmSavePreset = () => {
    const trimmed = presetDraftName.trim();
    if (!trimmed) return;
    onSaveCurrentColorPreset(trimmed);
    setPresetDraftName('');
    setSavingPreset(false);
  };

  const applyUnifiedFilter = (item: UnifiedFilterItem, intensity = filterIntensity) => {
    setActiveFilterId(item.id);
    if (item.id === 'none') {
      if (applyToAll && onApplyFilterToAllClips) {
        onApplyFilterToAllClips({ ...DEFAULT_COLOR_GRADE }, null, 100);
      } else if (activeV1) {
        onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE });
        onPatchV1(activeV1.id, { colorPresetId: null, colorPresetIntensity: 100 }, true);
      }
      onStatus('Cleared filter.');
      return;
    }

    const scaled = scaleCutGrade(item.patch, intensity / 100);
    if (applyToAll && onApplyFilterToAllClips) {
      onApplyFilterToAllClips(scaled, item.id, intensity);
      onStatus(`Applied ${item.label} (${intensity}%) to all clips.`);
      return;
    }

    if (item.sharedPreset) {
      onApplySharedColorPreset(item.sharedPreset, intensity);
    } else if (activeV1) {
      onPatchV1Color(activeV1.id, scaled);
      onPatchV1(activeV1.id, { colorPresetId: item.id, colorPresetIntensity: intensity }, true);
      onStatus(`Applied ${item.label} filter (${intensity}%).`);
    }
  };

  const handleFilterIntensityChange = (nextPct: number) => {
    setFilterIntensity(nextPct);
    const currentItem = unifiedFilters.find((f) => f.id === activeFilterId);
    if (currentItem && currentItem.id !== 'none') {
      const scaled = scaleCutGrade(currentItem.patch, nextPct / 100);
      if (applyToAll && onApplyFilterToAllClips) {
        onApplyFilterToAllClips(scaled, currentItem.id, nextPct);
      } else if (currentItem.sharedPreset) {
        onChangePresetIntensity(nextPct);
      } else if (activeV1) {
        onPatchV1Color(activeV1.id, scaled);
        onPatchV1(activeV1.id, { colorPresetIntensity: nextPct });
      }
    } else {
      onChangePresetIntensity(nextPct);
    }
  };

  const activeEffects = activeV1?.effects ?? [];

  return (
    <div className="vn-inspector-shell cut-shell-inspector-shell">
      <input
        ref={cubeInputRef}
        id="cut-cube-lut-input"
        type="file"
        accept=".cube"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onImportCubeFile(f);
            e.target.value = '';
          }
        }}
      />

      {!collapsed && (
        <aside
          id="cut-right-inspector"
          className="vn-inspector-drawer cut-shell-inspector-drawer"
          style={{ width }}
          aria-label="Right Inspector Panel"
        >
          {/* ================= 1. ADJUST COLORS (DEFAULT) ================= */}
          {rightTab === 'adjust' && (
            <div id="cut-adjust-colors-panel" className="cut-shell-adjust-panel full-height">
              <div className="cut-shell-adjust-head">
                <strong>Adjust Colors</strong>
                <button
                  type="button"
                  className="cut-shell-reset-link"
                  onClick={() => {
                    setActiveFilterId('none');
                    if (activeV1) {
                      onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE });
                      onPatchV1(activeV1.id, { opacity: 1, colorPresetId: null }, true);
                      onStatus('Reset all color adjustments.');
                    }
                  }}
                >
                  Reset all
                </button>
              </div>

              <div className="cut-shell-adjust-scroll">
                {/* White Balance */}
                <section className="cut-shell-sec">
                  <div className="cut-shell-sec-head">
                    <button type="button" className="cut-shell-sec-title" onClick={() => toggleGroup('wb')}>
                      <span>White Balance</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() => activeV1 && onPatchV1Color(activeV1.id, { temperature: 0, tint: 0 })}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle White Balance"
                        onClick={() => toggleGroup('wb')}
                      >
                        {openGroups.wb ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.wb && (
                    <div className="cut-shell-sec-body">
                      <div className="cut-shell-slider-row cut-shell-wb-color-row">
                        <span>Color</span>
                        <label className="cut-shell-wb-picker" title="Pick white balance target color">
                          <Pipette size={13} />
                          <span
                            className="cut-shell-wb-swatch"
                            style={{ backgroundColor: wbSwatchHex }}
                            aria-hidden="true"
                          />
                          <input
                            id="cut-wb-color-input"
                            type="color"
                            value={wbSwatchHex}
                            aria-label="White balance color"
                            onChange={(e) => {
                              const hex = e.target.value;
                              setWbSwatchHex(hex);
                              if (!activeV1) return;
                              const r = parseInt(hex.slice(1, 3), 16);
                              const g = parseInt(hex.slice(3, 5), 16);
                              const b = parseInt(hex.slice(5, 7), 16);
                              const temp = Math.max(-100, Math.min(100, Math.round(((r - b) / 255) * 100)));
                              const tint = Math.max(
                                -100,
                                Math.min(100, Math.round((((r + b) / 2 - g) / 255) * 100)),
                              );
                              onPatchV1Color(activeV1.id, { temperature: temp, tint });
                            }}
                          />
                        </label>
                      </div>
                      <label className="cut-shell-slider-row">
                        <span>Temperature</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-temp"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.temperature ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { temperature: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.temperature ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Tint</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-tint"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.tint ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { tint: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.tint ?? 0)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Tone */}
                <section className="cut-shell-sec">
                  <div className="cut-shell-sec-head">
                    <button type="button" className="cut-shell-sec-title" onClick={() => toggleGroup('tone')}>
                      <span>Tone</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() =>
                          activeV1 &&
                          onPatchV1Color(activeV1.id, {
                            brightness: 0,
                            contrast: 100,
                            saturation: 100,
                            exposure: 0,
                          })
                        }
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Tone"
                        onClick={() => toggleGroup('tone')}
                      >
                        {openGroups.tone ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.tone && (
                    <div className="cut-shell-sec-body">
                      <label className="cut-shell-slider-row">
                        <span>Brightness</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.brightness ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { brightness: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.brightness ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Contrast</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={50}
                          max={160}
                          value={Math.round(liveColor.contrast ?? 100)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { contrast: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round((liveColor.contrast ?? 100) - 100)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Saturation</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={0}
                          max={200}
                          value={Math.round(liveColor.saturation ?? 100)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { saturation: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round((liveColor.saturation ?? 100) - 100)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Exposure</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-2}
                          max={2}
                          step={0.05}
                          value={Number((liveColor.exposure ?? 0).toFixed(2))}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { exposure: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round((liveColor.exposure ?? 0) * 50)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Creative */}
                <section className="cut-shell-sec">
                  <div className="cut-shell-sec-head">
                    <button type="button" className="cut-shell-sec-title" onClick={() => toggleGroup('creative')}>
                      <span>Creative</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() => {
                          if (!activeV1) return;
                          onPatchV1Color(activeV1.id, { hue: 0, sharpen: 0, blur: 0 });
                          onPatchV1(activeV1.id, { opacity: 1 });
                        }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Creative"
                        onClick={() => toggleGroup('creative')}
                      >
                        {openGroups.creative ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.creative && (
                    <div className="cut-shell-sec-body">
                      <label className="cut-shell-slider-row">
                        <span>Hue</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-hue"
                          min={-180}
                          max={180}
                          value={Math.round(liveColor.hue ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { hue: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.hue ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Sharpness</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-sharp"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.sharpen ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { sharpen: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.sharpen ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Blur</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-accent"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.blur ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { blur: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.blur ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Opacity</span>
                        <input
                          type="range"
                          className="cut-shell-range cut-shell-range-accent"
                          min={0}
                          max={100}
                          value={Math.round((activeV1?.opacity ?? 1) * 100)}
                          onChange={(e) => activeV1 && onPatchV1(activeV1.id, { opacity: Number(e.target.value) / 100 })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round((activeV1?.opacity ?? 1) * 100)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Filters (3x3 live thumbnail preview grid) */}
                <section className="cut-shell-sec" id="cut-adjust-filters-section">
                  <div className="cut-shell-sec-head">
                    <button
                      type="button"
                      className="cut-shell-sec-title"
                      onClick={() => toggleGroup('filters')}
                    >
                      <span>Filters</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() => {
                          setActiveFilterId('none');
                          if (activeV1) {
                            onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE });
                            onPatchV1(activeV1.id, { colorPresetId: null, colorPresetIntensity: 100 }, true);
                          }
                        }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Filters"
                        onClick={() => toggleGroup('filters')}
                      >
                        {openGroups.filters ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.filters && (
                    <div className="cut-shell-sec-body">
                      <div
                        className="cut-shell-filter-grid"
                        role="listbox"
                        aria-label="Quick Color Filters"
                      >
                        {CUT_FILTER_THUMB_PRESETS.map((preset) => {
                          const css = filterCssMap[preset.id];
                          const isActive =
                            activeFilterId === preset.id ||
                            (preset.id === 'none' && !activeV1?.colorPresetId && activeFilterId === 'none') ||
                            activeV1?.colorPresetId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              id={`cut-adjust-filter-${preset.id}`}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              className={`cut-shell-filter-thumb ${isActive ? 'active' : ''}`}
                              onClick={() =>
                                applyUnifiedFilter({
                                  id: preset.id,
                                  label: preset.label,
                                  category: preset.category,
                                  patch: preset.patch,
                                })
                              }
                            >
                              <span className="cut-shell-filter-frame">
                                {filterThumbSrc ? (
                                  <img
                                    src={filterThumbSrc}
                                    alt={preset.label}
                                    crossOrigin="anonymous"
                                    draggable={false}
                                    style={{ filter: css?.filter }}
                                  />
                                ) : (
                                  <span
                                    className="cut-shell-filter-swatch"
                                    style={{ filter: css?.filter }}
                                  />
                                )}
                              </span>
                              <span className="cut-shell-filter-lbl">{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Pro Color (Expandable + .cube LUT Importer) */}
                <section className="cut-shell-sec" id="cut-pro-color-section">
                  <div className="cut-shell-sec-head">
                    <button
                      id="cut-pro-color-toggle"
                      type="button"
                      className="cut-shell-sec-title"
                      onClick={() => toggleGroup('proColor')}
                    >
                      <span>Pro Color</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() =>
                          activeV1 &&
                          onPatchV1Color(activeV1.id, {
                            highlights: 0,
                            shadows: 0,
                            whites: 0,
                            blacks: 0,
                            vibrance: 0,
                            vignette: 0,
                            grain: 0,
                          })
                        }
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Pro Color"
                        onClick={() => toggleGroup('proColor')}
                      >
                        {openGroups.proColor ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.proColor && (
                    <div className="cut-shell-sec-body">
                      <label className="cut-shell-slider-row">
                        <span>Highlights</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.highlights ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { highlights: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.highlights ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Shadows</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.shadows ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { shadows: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.shadows ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Whites</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.whites ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { whites: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.whites ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Blacks</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.blacks ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { blacks: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.blacks ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Vibrance</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.vibrance ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vibrance: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.vibrance ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Vignette</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.vignette ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vignette: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.vignette ?? 0)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Film Grain</span>
                        <input
                          type="range"
                          className="cut-shell-range"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.grain ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { grain: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(liveColor.grain ?? 0)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Live Video Scopes (Waveform / RGB Parade / Vectorscope) */}
                <section className="cut-shell-sec" id="cut-scopes-section">
                  <div className="cut-shell-sec-head">
                    <button
                      id="cut-scopes-toggle"
                      type="button"
                      className="cut-shell-sec-title"
                      onClick={() => toggleGroup('scopes')}
                    >
                      <span>Live Video Scopes</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Video Scopes"
                        onClick={() => toggleGroup('scopes')}
                      >
                        {openGroups.scopes ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.scopes && (
                    <div className="cut-shell-sec-body">
                      <div className="cut-scope-tabs" role="tablist" aria-label="Video Scope Mode">
                        {(
                          [
                            ['waveform', 'Waveform'],
                            ['parade', 'RGB Parade'],
                            ['vectorscope', 'Vectorscope'],
                          ] as [ScopeMode, string][]
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            id={`cut-scope-tab-${id}`}
                            type="button"
                            role="tab"
                            aria-selected={scopeMode === id}
                            className={`cut-micro-btn ${scopeMode === id ? 'active' : ''}`}
                            onClick={() => setScopeMode(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <canvas
                        ref={liveScopeCanvasRef}
                        id="cut-live-scope-canvas"
                        className="cut-live-scope-canvas"
                        width={256}
                        height={116}
                        aria-label={`Live ${scopeMode} video scope`}
                      />
                    </div>
                  )}
                </section>

                {/* 3-Way Color Wheels (Lift / Gamma / Gain) */}
                <section className="cut-shell-sec cut-shell-sec-last" id="cut-color-wheels-section">
                  <div className="cut-shell-sec-head">
                    <button
                      id="cut-color-wheels-toggle"
                      type="button"
                      className="cut-shell-sec-title"
                      onClick={() => toggleGroup('wheels')}
                    >
                      <span>Color Wheels (Lift / Gamma / Gain)</span>
                    </button>
                    <div className="cut-shell-sec-actions">
                      <button
                        type="button"
                        className="cut-shell-sec-reset-txt"
                        onClick={() =>
                          activeV1 &&
                          onPatchV1Color(activeV1.id, {
                            lift: { ...DEFAULT_COLOR_WHEEL },
                            gamma: { ...DEFAULT_COLOR_WHEEL },
                            gain: { ...DEFAULT_COLOR_WHEEL },
                          })
                        }
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-shell-sec-chev"
                        aria-label="Toggle Color Wheels"
                        onClick={() => toggleGroup('wheels')}
                      >
                        {openGroups.wheels ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.wheels && (
                    <div className="cut-shell-sec-body cut-inspector-wheels-stack">
                      <ColorWheel
                        id="cut-inspector-wheel-lift"
                        label="Lift (Shadows)"
                        value={liveColor.lift ?? DEFAULT_COLOR_WHEEL}
                        onChange={(next) => activeV1 && onPatchV1Color(activeV1.id, { lift: next })}
                      />
                      <ColorWheel
                        id="cut-inspector-wheel-gamma"
                        label="Gamma (Midtones)"
                        value={liveColor.gamma ?? DEFAULT_COLOR_WHEEL}
                        onChange={(next) => activeV1 && onPatchV1Color(activeV1.id, { gamma: next })}
                      />
                      <ColorWheel
                        id="cut-inspector-wheel-gain"
                        label="Gain (Highlights)"
                        value={liveColor.gain ?? DEFAULT_COLOR_WHEEL}
                        onChange={(next) => activeV1 && onPatchV1Color(activeV1.id, { gain: next })}
                      />
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ================= 2. UNIFIED FILTERS & LUTS TAB ================= */}
          {rightTab === 'filters' && (
            <div id="cut-filters-panel" className="cut-shell-right-pane">
              <div className="cut-shell-adjust-head">
                <strong>Filters &amp; LUTs</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    id="cut-save-preset-toggle-btn"
                    type="button"
                    className="cut-micro-btn"
                    onClick={() => setSavingPreset((v) => !v)}
                    title="Save current look as a Shared Preset"
                  >
                    <BookmarkPlus size={10} /> Save Preset
                  </button>
                  <button
                    id="cut-load-cube-lut-btn"
                    type="button"
                    className="cut-shell-reset-link"
                    onClick={() => cubeInputRef.current?.click()}
                  >
                    <Upload size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                    .cube
                  </button>
                </div>
              </div>

              {/* Save Preset inline form */}
              {savingPreset && (
                <div style={{ display: 'flex', gap: 4, padding: '8px 0 4px' }}>
                  <input
                    id="cut-save-preset-name-input"
                    type="text"
                    className="cut-nle-input"
                    placeholder="Preset name…"
                    value={presetDraftName}
                    onChange={(e) => setPresetDraftName(e.target.value)}
                  />
                  <button
                    id="cut-save-preset-confirm-btn"
                    type="button"
                    className="cut-micro-btn active"
                    onClick={handleConfirmSavePreset}
                  >
                    Save
                  </button>
                </div>
              )}

              {/* Filter Categories */}
              <div className="cut-filter-cat-bar" role="tablist" aria-label="Filter Categories">
                {FILTER_CATEGORY_TABS.map((cat) => (
                  <button
                    key={cat.id}
                    id={`cut-filter-cat-${cat.id}`}
                    type="button"
                    role="tab"
                    aria-selected={filterCategory === cat.id}
                    className={`cut-filter-cat-pill ${filterCategory === cat.id ? 'active' : ''}`}
                    onClick={() => setFilterCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Intensity + Apply to All Controls */}
              <div className="cut-filter-controls-bar">
                <label className="cut-shell-slider-row">
                  <span>Intensity</span>
                  <input
                    id="cut-filter-intensity-slider"
                    type="range"
                    className="cut-shell-range cut-shell-range-accent"
                    min={0}
                    max={100}
                    value={Math.round(filterIntensity)}
                    onChange={(e) => handleFilterIntensityChange(Number(e.target.value))}
                  />
                  <span className="cut-shell-num-box mono">{Math.round(filterIntensity)}%</span>
                </label>
                <label className="cut-apply-all-row">
                  <input
                    id="cut-filter-apply-all"
                    type="checkbox"
                    checked={applyToAll}
                    onChange={(e) => setApplyToAll(e.target.checked)}
                  />
                  <span>Apply to All Clips</span>
                </label>
              </div>

              <div className="cut-shell-adjust-scroll">
                {filterCategory === 'custom-luts' && (
                  <button
                    type="button"
                    className="cut-shell-cube-btn"
                    style={{ marginBottom: 8 }}
                    onClick={() => cubeInputRef.current?.click()}
                  >
                    <Upload size={11} />
                    <span>Import Custom .cube 3D LUT</span>
                  </button>
                )}

                <div className="cut-shell-filter-grid" role="listbox" aria-label="Unified Filters and LUTs">
                  {visibleFilters.map((item) => {
                    const css = filterCssMap[item.id];
                    const isActive =
                      activeFilterId === item.id || activeV1?.colorPresetId === item.id;
                    return (
                      <div key={item.id} className="cut-filter-card-wrap">
                        <button
                          id={`cut-filter-thumb-${item.id}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cut-shell-filter-thumb ${isActive ? 'active' : ''}`}
                          onClick={() => applyUnifiedFilter(item)}
                        >
                          <span className="cut-shell-filter-frame">
                            {filterThumbSrc ? (
                              <img
                                src={filterThumbSrc}
                                alt={item.label}
                                crossOrigin="anonymous"
                                draggable={false}
                                style={{ filter: css?.filter }}
                              />
                            ) : (
                              <span className="cut-shell-filter-fallback" />
                            )}
                            {css && css.tintOverlay !== 'transparent' && (
                              <span
                                className="cut-shell-filter-tint"
                                style={{ background: css.tintOverlay }}
                                aria-hidden="true"
                              />
                            )}
                            {isActive && (
                              <span className="cut-live-fx-check">
                                <Check size={9} />
                              </span>
                            )}
                          </span>
                          <span className="cut-shell-filter-name">{item.label}</span>
                        </button>
                        {item.isCustom && (
                          <button
                            type="button"
                            className="cut-filter-del-btn"
                            aria-label={`Delete ${item.label}`}
                            onClick={() => onDeleteCustomColorPreset(item.id)}
                          >
                            <Trash2 size={9} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {visibleFilters.length === 0 && (
                  <div className="nle-empty-bin" style={{ padding: '18px 8px' }}>
                    <span>No custom LUTs yet. Click &ldquo;Import Custom .cube 3D LUT&rdquo; or &ldquo;Save Preset&rdquo;.</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= 3. LIVE EFFECTS + CHROMA KEY TAB ================= */}
          {rightTab === 'effects' && (
            <div id="cut-effects-panel" className="cut-shell-right-pane">
              <div className="cut-shell-adjust-head">
                <strong>Live Effects &amp; Keying</strong>
                <button
                  type="button"
                  className="cut-shell-reset-link"
                  onClick={() => {
                    if (!activeV1) return;
                    onPatchV1(activeV1.id, { effects: [], maskShape: 'none', blendMode: 'normal' }, true);
                    onPatchV1Color(activeV1.id, { chromaKey: { ...DEFAULT_CHROMA_KEY, enabled: false } });
                  }}
                >
                  Clear
                </button>
              </div>
              <div className="cut-shell-adjust-scroll">
                {/* Live Frame Effects Thumbnail Grid */}
                <div className="cut-shell-card-section">
                  <div className="cut-shell-card-head">
                    <span>Live Frame Effects</span>
                    <span className="mono" style={{ fontSize: '0.64rem', opacity: 0.7 }}>
                      {activeEffects.filter((e) => e.enabled).length} active
                    </span>
                  </div>
                  <div className="cut-live-thumb-grid-3" id="cut-live-effects-grid">
                    {RESOLVE_EFFECT_CATALOG.map((fx) => {
                      const applied = activeEffects.find((e) => e.id === fx.id && e.enabled);
                      const thumbUrl = liveFxThumbs[fx.id];
                      return (
                        <button
                          key={fx.id}
                          id={`cut-effect-thumb-${fx.id}`}
                          type="button"
                          className={`cut-live-fx-card ${applied ? 'active' : ''}`}
                          onClick={() => onToggleEffect?.(fx.id)}
                          title={`${fx.label} — ${fx.desc}`}
                        >
                          <span className="cut-live-fx-frame">
                            {thumbUrl ? (
                              <img src={thumbUrl} alt={fx.label} draggable={false} />
                            ) : (
                              <span
                                style={{
                                  background: fx.swatch,
                                  width: '100%',
                                  height: '100%',
                                  display: 'block',
                                }}
                              />
                            )}
                            {applied && (
                              <span className="cut-live-fx-check">
                                <Check size={9} />
                              </span>
                            )}
                          </span>
                          <span className="cut-live-fx-name">{fx.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Effects Intensity & Speed Sliders */}
                {activeEffects.filter((e) => e.enabled).length > 0 && (
                  <div className="cut-shell-card-section" id="cut-active-effects-controls">
                    <div className="cut-shell-card-head">
                      <span>Effect Intensity &amp; Speed</span>
                    </div>
                    {activeEffects
                      .filter((e) => e.enabled)
                      .map((fx) => {
                        const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === fx.id);
                        return (
                          <div key={fx.id} className="cut-active-fx-row">
                            <div className="cut-active-fx-title">
                              <span>{meta?.label ?? fx.id}</span>
                              <button
                                type="button"
                                className="cut-micro-btn"
                                onClick={() => onToggleEffect?.(fx.id)}
                              >
                                Off
                              </button>
                            </div>
                            {onUpdateEffectIntensity && (
                              <label className="cut-shell-slider-row">
                                <span>Intensity</span>
                                <input
                                  id={`cut-effect-intensity-${fx.id}`}
                                  type="range"
                                  className="cut-shell-range cut-shell-range-accent"
                                  min={0}
                                  max={100}
                                  value={Math.round(fx.intensity)}
                                  onChange={(e) =>
                                    onUpdateEffectIntensity(fx.id, Number(e.target.value))
                                  }
                                />
                                <span className="cut-shell-num-box mono">{Math.round(fx.intensity)}%</span>
                              </label>
                            )}
                            {onUpdateEffectSpeed && (
                              <label className="cut-shell-slider-row">
                                <span>Speed</span>
                                <input
                                  id={`cut-effect-speed-${fx.id}`}
                                  type="range"
                                  className="cut-shell-range"
                                  min={0.25}
                                  max={3}
                                  step={0.05}
                                  value={Number((fx.speed ?? 1).toFixed(2))}
                                  onChange={(e) =>
                                    onUpdateEffectSpeed(fx.id, Number(e.target.value))
                                  }
                                />
                                <span className="cut-shell-num-box mono">{(fx.speed ?? 1).toFixed(2)}×</span>
                              </label>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Chroma Key (Green Screen) */}
                {(() => {
                  const ck = liveColor.chromaKey ?? DEFAULT_CHROMA_KEY;
                  const patchCk = (p: Partial<typeof ck>) => {
                    if (!activeV1) return;
                    onPatchV1Color(activeV1.id, { chromaKey: { ...ck, ...p } });
                  };
                  return (
                    <div className="cut-shell-card-section" id="cut-chroma-key-section">
                      <div className="cut-shell-card-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Pipette size={11} color="#22c55e" />
                          <span>Chroma Key (Green Screen)</span>
                        </span>
                        <input
                          id="cut-chroma-key-toggle"
                          type="checkbox"
                          aria-label="Enable Chroma Key"
                          checked={Boolean(ck.enabled)}
                          onChange={(e) => patchCk({ enabled: e.target.checked })}
                        />
                      </div>
                      <div className="cut-chroma-color-row">
                        <label className="cut-chroma-picker-label">
                          <span>Key Color</span>
                          <input
                            id="cut-chroma-key-color"
                            type="color"
                            value={ck.color || '#00b140'}
                            onChange={(e) => patchCk({ color: e.target.value, enabled: true })}
                          />
                        </label>
                        <button
                          type="button"
                          className="cut-micro-btn"
                          onClick={() => patchCk({ color: '#00b140', enabled: true })}
                        >
                          Green
                        </button>
                        <button
                          type="button"
                          className="cut-micro-btn"
                          onClick={() => patchCk({ color: '#0047bb', enabled: true })}
                        >
                          Blue
                        </button>
                      </div>
                      <label className="cut-shell-slider-row">
                        <span>Similarity</span>
                        <input
                          id="cut-chroma-similarity"
                          type="range"
                          className="cut-shell-range cut-shell-range-accent"
                          min={0}
                          max={100}
                          value={Math.round(ck.threshold)}
                          onChange={(e) => patchCk({ threshold: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(ck.threshold)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Smoothness</span>
                        <input
                          id="cut-chroma-smoothness"
                          type="range"
                          className="cut-shell-range"
                          min={0}
                          max={100}
                          value={Math.round(ck.feather)}
                          onChange={(e) => patchCk({ feather: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(ck.feather)}</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Spill</span>
                        <input
                          id="cut-chroma-spill"
                          type="range"
                          className="cut-shell-range"
                          min={0}
                          max={100}
                          value={Math.round(ck.spill ?? 25)}
                          onChange={(e) => patchCk({ spill: Number(e.target.value) })}
                        />
                        <span className="cut-shell-num-box mono">{Math.round(ck.spill ?? 25)}</span>
                      </label>
                    </div>
                  );
                })()}

                <div className="cut-shell-card-section" id="cut-blend-mode-section">
                  <div className="cut-shell-card-head">
                    <span>Blend Mode</span>
                    {(activeV1?.blendMode ?? 'normal') !== 'normal' && (
                      <button
                        type="button"
                        className="cut-shell-reset-link"
                        onClick={() => activeV1 && onPatchV1(activeV1.id, { blendMode: 'normal' }, true)}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <select
                    id="cut-blend-mode-select"
                    className="cut-shell-modern-select"
                    aria-label="Clip Blend Mode"
                    disabled={!activeV1}
                    value={activeV1?.blendMode ?? 'normal'}
                    onChange={(e) => {
                      if (!activeV1) return;
                      const nextMode = e.target.value as VideoBlendMode;
                      onPatchV1(activeV1.id, { blendMode: nextMode }, true);
                      const meta = VIDEO_BLEND_MODES.find((m) => m.id === nextMode);
                      onStatus(`Set blend mode to ${meta?.label ?? nextMode}.`);
                    }}
                  >
                    {(
                      ['Normal', 'Darken', 'Lighten', 'Contrast', 'Inversion', 'Component'] as const
                    ).map((group) => (
                      <optgroup key={group} label={group}>
                        {VIDEO_BLEND_MODES.filter((b) => b.group === group).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="cut-shell-card-section">
                  <div className="cut-shell-card-head">
                    <span>Mask Shape</span>
                  </div>
                  <div className="cut-shell-pill-row">
                    {MASK_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`cut-micro-btn ${(activeV1?.maskShape ?? 'none') === m.id ? 'active' : ''}`}
                        onClick={() => activeV1 && onPatchV1(activeV1.id, { maskShape: m.id }, true)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 4. CAPTIONS & SUBTITLES TAB ================= */}
          {rightTab === 'captions' && (
            <div id="cut-captions-panel" className="cut-shell-right-pane">
              <div className="cut-shell-adjust-head">
                <strong>Captions &amp; Subtitles (.SRT)</strong>
              </div>
              <div className="cut-shell-adjust-scroll">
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
            </div>
          )}

          {/* ================= 5. SPEED RAMP, REVERSE & FREEZE FRAME TAB ================= */}
          {rightTab === 'speed' && (
            <div id="cut-speed-panel" className="cut-shell-right-pane">
              <div className="cut-shell-adjust-head">
                <strong>Speed, Ramp &amp; Freeze</strong>
                <button
                  type="button"
                  className="cut-shell-reset-link"
                  onClick={() =>
                    activeV1 &&
                    onPatchV1(
                      activeV1.id,
                      {
                        speed: 1,
                        reverse: false,
                        speedRampPreset: 'constant',
                        speedRampPoints: SPEED_RAMP_PRESETS.constant.points,
                      },
                      true,
                    )
                  }
                >
                  Reset
                </button>
              </div>
              <div className="cut-shell-adjust-scroll">
                <div className="cut-shell-card-section">
                  <div className="cut-shell-card-head">
                    <span>Clip Speed &amp; Actions</span>
                  </div>
                  <label className="cut-shell-slider-row">
                    <span>Rate</span>
                    <input
                      id="cut-speed-rate-slider"
                      type="range"
                      className="cut-shell-range cut-shell-range-accent"
                      min={0.25}
                      max={4}
                      step={0.05}
                      disabled={!activeV1}
                      value={Number((activeV1?.speed ?? 1).toFixed(2))}
                      onChange={(e) =>
                        activeV1 && onPatchV1(activeV1.id, { speed: Number(e.target.value) })
                      }
                    />
                    <span className="cut-shell-num-box mono">{(activeV1?.speed ?? 1).toFixed(2)}×</span>
                  </label>
                  <div className="cut-shell-pill-row" style={{ marginBottom: 8 }}>
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={!activeV1}
                        className={`cut-micro-btn mono ${Math.abs((activeV1?.speed ?? 1) - r) < 0.03 ? 'active' : ''}`}
                        onClick={() => activeV1 && onPatchV1(activeV1.id, { speed: r }, true)}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                  <div className="cut-speed-action-row">
                    <button
                      id="cut-speed-reverse-btn"
                      type="button"
                      className={`cut-shell-action-btn ${activeV1?.reverse ? 'active' : ''}`}
                      disabled={!activeV1}
                      onClick={() => {
                        if (!activeV1) return;
                        onPatchV1(activeV1.id, { reverse: !activeV1.reverse }, true);
                        onStatus(
                          activeV1.reverse
                            ? 'Disabled Reverse playback.'
                            : 'Enabled Reverse playback.',
                        );
                      }}
                    >
                      <span>Reverse Clip</span>
                    </button>
                    {onFreezeFrame && (
                      <button
                        id="cut-speed-freeze-btn"
                        type="button"
                        className="cut-shell-action-btn"
                        disabled={!activeV1}
                        onClick={onFreezeFrame}
                      >
                        <Snowflake size={12} />
                        <span>Freeze Frame</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="cut-shell-card-section">
                  <div className="cut-shell-card-head">
                    <span>Speed Ramp Presets</span>
                  </div>
                  <div className="cut-shell-ramp-grid" role="radiogroup" aria-label="Speed ramp presets">
                    {RAMP_PRESET_IDS.map((id) => {
                      const meta = SPEED_RAMP_PRESETS[id];
                      const active = (activeV1?.speedRampPreset ?? 'constant') === id;
                      const polyline = meta.points
                        .map((pt) => {
                          const x = 6 + pt.t * 68;
                          const y = 32 - Math.min(28, (pt.speed / 4) * 26);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      return (
                        <button
                          key={id}
                          id={`cut-speed-ramp-${id}`}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`cut-shell-ramp-card ${active ? 'active' : ''}`}
                          title={meta.desc}
                          onClick={() => {
                            if (!activeV1) return;
                            onPatchV1(
                              activeV1.id,
                              {
                                speedRampPreset: id,
                                speedRampPoints: meta.points.map((p) => ({ ...p })),
                              },
                              true,
                            );
                            onStatus(`Applied ${meta.label} speed ramp.`);
                          }}
                        >
                          <svg viewBox="0 0 80 36" className="cut-shell-ramp-svg" aria-hidden="true">
                            <polyline
                              points={polyline}
                              fill="none"
                              stroke={active ? '#7C5CFF' : '#94a3b8'}
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 6. AUDIO & VIDEO FADE CONTROLS TAB ================= */}
          {rightTab === 'fade' && (
            <div id="cut-fade-panel" className="cut-shell-right-pane">
              <div className="cut-shell-adjust-head">
                <strong>Audio &amp; Video Fade</strong>
                <button
                  type="button"
                  className="cut-shell-reset-link"
                  onClick={() => {
                    if (selectedAudio) {
                      onPatchAudio(selectedAudio.track, selectedAudio.clip.id, { fadeIn: 0, fadeOut: 0 });
                    } else if (selectedT1) {
                      onPatchT1(selectedT1.id, { fadeIn: 0, fadeOut: 0 });
                    } else if (activeV1) {
                      onPatchV1(activeV1.id, { fadeIn: 0, fadeOut: 0 }, true);
                    }
                    onStatus('Reset fade durations.');
                  }}
                >
                  Reset
                </button>
              </div>
              <div className="cut-shell-adjust-scroll">
                {(() => {
                  const targetLabel = selectedAudio
                    ? `${selectedAudio.track} · ${selectedAudio.clip.name}`
                    : selectedT1
                      ? `T1 · ${selectedT1.text.slice(0, 20)}`
                      : activeV1
                        ? `${activeV1.track} · ${activeV1.name}`
                        : 'Select a clip';
                  const maxDur = selectedAudio
                    ? Math.min(5, selectedAudio.clip.duration / 2)
                    : selectedT1
                      ? Math.min(5, selectedT1.duration / 2)
                      : activeV1
                        ? Math.min(5, activeV1.duration / 2)
                        : 5;
                  const fadeInVal = selectedAudio
                    ? selectedAudio.clip.fadeIn
                    : selectedT1
                      ? selectedT1.fadeIn
                      : activeV1?.fadeIn ?? 0;
                  const fadeOutVal = selectedAudio
                    ? selectedAudio.clip.fadeOut
                    : selectedT1
                      ? selectedT1.fadeOut
                      : activeV1?.fadeOut ?? 0;
                  const disabled = !selectedAudio && !selectedT1 && !activeV1;

                  const setFade = (patch: { fadeIn?: number; fadeOut?: number }) => {
                    if (selectedAudio) {
                      onPatchAudio(selectedAudio.track, selectedAudio.clip.id, patch);
                    } else if (selectedT1) {
                      onPatchT1(selectedT1.id, patch);
                    } else if (activeV1) {
                      onPatchV1(activeV1.id, patch);
                    }
                  };

                  return (
                    <div className="cut-shell-card-section">
                      <div className="cut-shell-card-head">
                        <span>{targetLabel}</span>
                      </div>
                      <label className="cut-shell-slider-row">
                        <span>Fade In</span>
                        <input
                          id="cut-fade-in-slider"
                          type="range"
                          min={0}
                          max={Math.max(0.5, maxDur)}
                          step={0.1}
                          disabled={disabled}
                          value={Number(fadeInVal.toFixed(1))}
                          onChange={(e) => setFade({ fadeIn: Number(e.target.value) })}
                        />
                        <span className="mono">{fadeInVal.toFixed(1)}s</span>
                      </label>
                      <label className="cut-shell-slider-row">
                        <span>Fade Out</span>
                        <input
                          id="cut-fade-out-slider"
                          type="range"
                          min={0}
                          max={Math.max(0.5, maxDur)}
                          step={0.1}
                          disabled={disabled}
                          value={Number(fadeOutVal.toFixed(1))}
                          onChange={(e) => setFade({ fadeOut: Number(e.target.value) })}
                        />
                        <span className="mono">{fadeOutVal.toFixed(1)}s</span>
                      </label>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Far-Right Vertical Icon Rail — Strictly 6 Items */}
      <nav
        id="cut-right-rail"
        className="vn-inspector-rail cut-shell-right-rail"
        aria-label="Right Tool Rail"
      >
        {RIGHT_RAIL_ITEMS.map(({ id, label, Icon }) => {
          const isActive = !collapsed && rightTab === id;
          return (
            <button
              key={id}
              id={`cut-right-rail-${id}`}
              type="button"
              className={`vn-rail-btn cut-shell-right-rail-btn ${isActive ? 'active' : ''}`}
              aria-pressed={isActive}
              title={label}
              onClick={() => {
                if (isActive) {
                  onToggleCollapse();
                } else {
                  if (collapsed) onToggleCollapse();
                  onChangeTab(id);
                }
              }}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
