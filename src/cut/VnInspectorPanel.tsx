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
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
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
import { RESOLVE_EFFECT_CATALOG } from './libraryCatalog';
import { SPEED_RAMP_PRESETS } from './keyframeEngine';
import { STOCK_4K_CLIPS } from './stock4kCatalog';
import { CaptionsPanel } from './CaptionsPanel';
import type { SharedColorPreset } from '../lib/colorPresets';
import type { BrandKit } from '../utils/brainStore';

export type RightRailTabId = 'filters' | 'adjust' | 'effects' | 'captions' | 'speed' | 'fade';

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
  onPatchAudio: (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>) => void;
  onPatchT1: (id: string, patch: Partial<TextClip>) => void;
  onApplySharedColorPreset: (preset: SharedColorPreset, intensityPct?: number) => void;
  onChangePresetIntensity: (intensityPct: number) => void;
  onToggleEffect?: (effectId: VideoEffectId) => void;
  onUpdateEffectIntensity?: (effectId: VideoEffectId, intensity: number) => void;
  onImportCubeFile: (file: File) => void;
  onSaveCurrentColorPreset: (name: string) => void;
  onDeleteCustomColorPreset: (id: string) => void;
  onStatus: (msg: string) => void;
}

const CUT_FILTER_THUMB_PRESETS: {
  id: string;
  label: string;
  patch: Partial<ClipColorGrade>;
}[] = [
  { id: 'none', label: 'None', patch: {} },
  { id: 'vivid', label: 'Vivid', patch: { contrast: 116, saturation: 135, vibrance: 24, exposure: 0.15 } },
  { id: 'charm', label: 'Charm', patch: { tint: 18, temperature: 12, saturation: 112, contrast: 106 } },
  { id: 'sky', label: 'Sky', patch: { temperature: -24, tint: -6, contrast: 108, saturation: 118 } },
  { id: 'beauty', label: 'Beauty', patch: { exposure: 0.2, highlights: 18, contrast: 96, saturation: 108, temperature: 8 } },
  { id: 'art', label: 'Art', patch: { vibrance: 32, contrast: 122, saturation: 124, sharpen: 20 } },
  { id: 'blue', label: 'Blue', patch: { temperature: -38, contrast: 114, saturation: 90, shadows: -10 } },
  { id: 'food', label: 'Food', patch: { temperature: 22, saturation: 128, contrast: 110, sharpen: 15 } },
  { id: 'warm', label: 'Warm', patch: { temperature: 34, tint: 10, contrast: 116, saturation: 115 } },
];

const RIGHT_RAIL_ITEMS: { id: RightRailTabId; label: string; Icon: typeof Palette }[] = [
  { id: 'filters', label: 'Filters', Icon: Palette },
  { id: 'adjust', label: 'Adjust', Icon: SlidersHorizontal },
  { id: 'effects', label: 'Effects', Icon: Sparkles },
  { id: 'captions', label: 'Captions', Icon: Subtitles },
  { id: 'speed', label: 'Speed', Icon: Gauge },
  { id: 'fade', label: 'Fade', Icon: Droplets },
];

const RAMP_PRESET_IDS: SpeedRampPresetId[] = ['constant', 'hero', 'bullet', 'montage', 'jump-cut'];

const MASK_OPTIONS: { id: VideoMaskShape; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
  { id: 'split-left', label: 'Split' },
];

const BLEND_OPTIONS: { id: VideoBlendMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'lighten', label: 'Lighten' },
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
    lift: { ...DEFAULT_COLOR_GRADE.lift },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma },
    gain: { ...DEFAULT_COLOR_GRADE.gain },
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
  onPatchAudio,
  onPatchT1,
  onApplySharedColorPreset,
  onChangePresetIntensity,
  onToggleEffect,
  onUpdateEffectIntensity,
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
  const [activeQuickFilter, setActiveQuickFilter] = useState<string>('none');
  const [liveFrameUrl, setLiveFrameUrl] = useState<string | null>(null);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('waveform');
  const [openGroups, setOpenGroups] = useState({
    wb: true,
    tone: true,
    creative: true,
    proColor: false,
    scopes: false,
    wheels: false,
    filters: true,
  });

  const rightTab = normalizeRightTab(activeTab);
  const activeV1 = selectedV1 ?? targetV1;
  const liveColor = activeV1?.color ?? DEFAULT_COLOR_GRADE;

  // Capture a real mini frame from the active video/image element for live 3×3 filter thumbnails.
  useEffect(() => {
    let alive = true;
    const captureFrame = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const vid = videoRef?.current;
        const img = imageRef?.current;
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
          ctx.drawImage(vid, 0, 0, 160, 90);
          const url = canvas.toDataURL('image/jpeg', 0.72);
          if (alive) setLiveFrameUrl(url);
          return;
        }
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, 0, 0, 160, 90);
          const url = canvas.toDataURL('image/jpeg', 0.72);
          if (alive) setLiveFrameUrl(url);
        }
      } catch {
        // Cross-origin fallback handled gracefully by posterUrl below
      }
    };

    const timer = window.setTimeout(captureFrame, 120);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [playhead, activeV1?.id, activeV1?.mediaId, videoRef, imageRef]);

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

  const filterCssMap = useMemo(
    () =>
      Object.fromEntries(
        CUT_FILTER_THUMB_PRESETS.map((f) => [
          f.id,
          buildLiveGradeCss(buildGradeForPreset(f.patch)),
        ]),
      ),
    [],
  );

  const toggleGroup = (k: keyof typeof openGroups) =>
    setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));

  const handleConfirmSavePreset = () => {
    const trimmed = presetDraftName.trim();
    if (!trimmed) return;
    onSaveCurrentColorPreset(trimmed);
    setPresetDraftName('');
    setSavingPreset(false);
  };

  const renderLiveFilterGrid = () => (
    <div className="cut-v2-filter-grid" role="listbox" aria-label="Live Color Filters">
      {CUT_FILTER_THUMB_PRESETS.map((f) => {
        const css = filterCssMap[f.id];
        return (
          <button
            key={f.id}
            id={`cut-filter-thumb-${f.id}`}
            type="button"
            role="option"
            aria-selected={activeQuickFilter === f.id}
            className={`cut-v2-filter-thumb ${activeQuickFilter === f.id ? 'active' : ''}`}
            onClick={() => {
              setActiveQuickFilter(f.id);
              if (activeV1) {
                onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE, ...f.patch });
                onStatus(`Applied ${f.label} filter.`);
              }
            }}
          >
            <span className="cut-v2-filter-frame">
              {filterThumbSrc ? (
                <img
                  src={filterThumbSrc}
                  alt={f.label}
                  crossOrigin="anonymous"
                  draggable={false}
                  style={{ filter: css?.filter }}
                />
              ) : (
                <span className="cut-v2-filter-fallback" />
              )}
              {css && css.tintOverlay !== 'transparent' && (
                <span
                  className="cut-v2-filter-tint"
                  style={{ background: css.tintOverlay }}
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="cut-v2-filter-name">{f.label}</span>
          </button>
        );
      })}
    </div>
  );

  const activeEffects = activeV1?.effects ?? [];

  return (
    <div className="vn-inspector-shell cut-v2-inspector-shell">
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
          className="vn-inspector-drawer cut-v2-inspector-drawer"
          style={{ width }}
          aria-label="Right Inspector Panel"
        >
          {/* ================= 1. ADJUST COLORS (DEFAULT) ================= */}
          {rightTab === 'adjust' && (
            <div id="cut-adjust-colors-panel" className="cut-v2-adjust-panel full-height">
              <div className="cut-v2-adjust-head">
                <strong>Adjust Colors</strong>
                <button
                  type="button"
                  className="cut-v2-reset-link"
                  onClick={() => {
                    setActiveQuickFilter('none');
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

              <div className="cut-v2-adjust-scroll">
                {/* White Balance */}
                <section className="cut-v2-sec">
                  <div className="cut-v2-sec-head">
                    <button type="button" className="cut-v2-sec-title" onClick={() => toggleGroup('wb')}>
                      <span>White Balance</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
                        onClick={() => activeV1 && onPatchV1Color(activeV1.id, { temperature: 0, tint: 0 })}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-v2-sec-chev"
                        aria-label="Toggle White Balance"
                        onClick={() => toggleGroup('wb')}
                      >
                        {openGroups.wb ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.wb && (
                    <div className="cut-v2-sec-body">
                      <label className="cut-v2-slider-row">
                        <span>Temperature</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-temp"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.temperature ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { temperature: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.temperature ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Tint</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-tint"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.tint ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { tint: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.tint ?? 0)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Tone */}
                <section className="cut-v2-sec">
                  <div className="cut-v2-sec-head">
                    <button type="button" className="cut-v2-sec-title" onClick={() => toggleGroup('tone')}>
                      <span>Tone</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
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
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Tone"
                        onClick={() => toggleGroup('tone')}
                      >
                        {openGroups.tone ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.tone && (
                    <div className="cut-v2-sec-body">
                      <label className="cut-v2-slider-row">
                        <span>Brightness</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.brightness ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { brightness: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.brightness ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Contrast</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={50}
                          max={160}
                          value={Math.round(liveColor.contrast ?? 100)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { contrast: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round((liveColor.contrast ?? 100) - 100)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Saturation</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={0}
                          max={200}
                          value={Math.round(liveColor.saturation ?? 100)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { saturation: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round((liveColor.saturation ?? 100) - 100)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Exposure</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-2}
                          max={2}
                          step={0.05}
                          value={Number((liveColor.exposure ?? 0).toFixed(2))}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { exposure: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round((liveColor.exposure ?? 0) * 50)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Creative */}
                <section className="cut-v2-sec">
                  <div className="cut-v2-sec-head">
                    <button type="button" className="cut-v2-sec-title" onClick={() => toggleGroup('creative')}>
                      <span>Creative</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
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
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Creative"
                        onClick={() => toggleGroup('creative')}
                      >
                        {openGroups.creative ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.creative && (
                    <div className="cut-v2-sec-body">
                      <label className="cut-v2-slider-row">
                        <span>Hue</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-hue"
                          min={-180}
                          max={180}
                          value={Math.round(liveColor.hue ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { hue: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.hue ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Sharpness</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-sharp"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.sharpen ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { sharpen: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.sharpen ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Blur</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-accent"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.blur ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { blur: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.blur ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Opacity</span>
                        <input
                          type="range"
                          className="cut-v2-range cut-v2-range-accent"
                          min={0}
                          max={100}
                          value={Math.round((activeV1?.opacity ?? 1) * 100)}
                          onChange={(e) => activeV1 && onPatchV1(activeV1.id, { opacity: Number(e.target.value) / 100 })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round((activeV1?.opacity ?? 1) * 100)}</span>
                      </label>
                    </div>
                  )}
                </section>

                {/* Pro Color (Expandable + .cube LUT Importer) */}
                <section className="cut-v2-sec" id="cut-pro-color-section">
                  <div className="cut-v2-sec-head">
                    <button
                      id="cut-pro-color-toggle"
                      type="button"
                      className="cut-v2-sec-title"
                      onClick={() => toggleGroup('proColor')}
                    >
                      <span>Pro Color</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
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
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Pro Color"
                        onClick={() => toggleGroup('proColor')}
                      >
                        {openGroups.proColor ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.proColor && (
                    <div className="cut-v2-sec-body">
                      <label className="cut-v2-slider-row">
                        <span>Highlights</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.highlights ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { highlights: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.highlights ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Shadows</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.shadows ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { shadows: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.shadows ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Whites</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.whites ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { whites: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.whites ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Blacks</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.blacks ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { blacks: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.blacks ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Vibrance</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={-100}
                          max={100}
                          value={Math.round(liveColor.vibrance ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vibrance: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.vibrance ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Vignette</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.vignette ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vignette: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.vignette ?? 0)}</span>
                      </label>
                      <label className="cut-v2-slider-row">
                        <span>Film Grain</span>
                        <input
                          type="range"
                          className="cut-v2-range"
                          min={0}
                          max={100}
                          value={Math.round(liveColor.grain ?? 0)}
                          onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { grain: Number(e.target.value) })}
                        />
                        <span className="cut-v2-num-box mono">{Math.round(liveColor.grain ?? 0)}</span>
                      </label>
                      <button
                        id="cut-load-cube-lut-btn"
                        type="button"
                        className="cut-v2-cube-btn"
                        onClick={() => cubeInputRef.current?.click()}
                      >
                        <Upload size={11} />
                        <span>Load .cube 3D LUT</span>
                      </button>
                    </div>
                  )}
                </section>

                {/* Live Video Scopes (Waveform / RGB Parade / Vectorscope) */}
                <section className="cut-v2-sec" id="cut-scopes-section">
                  <div className="cut-v2-sec-head">
                    <button
                      id="cut-scopes-toggle"
                      type="button"
                      className="cut-v2-sec-title"
                      onClick={() => toggleGroup('scopes')}
                    >
                      <span>Live Video Scopes</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Video Scopes"
                        onClick={() => toggleGroup('scopes')}
                      >
                        {openGroups.scopes ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.scopes && (
                    <div className="cut-v2-sec-body">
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
                <section className="cut-v2-sec" id="cut-color-wheels-section">
                  <div className="cut-v2-sec-head">
                    <button
                      id="cut-color-wheels-toggle"
                      type="button"
                      className="cut-v2-sec-title"
                      onClick={() => toggleGroup('wheels')}
                    >
                      <span>Color Wheels (Lift / Gamma / Gain)</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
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
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Color Wheels"
                        onClick={() => toggleGroup('wheels')}
                      >
                        {openGroups.wheels ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.wheels && (
                    <div className="cut-v2-sec-body cut-inspector-wheels-stack">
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

                {/* Live 3x3 Filters Section */}
                <section className="cut-v2-sec cut-v2-sec-last">
                  <div className="cut-v2-sec-head">
                    <button type="button" className="cut-v2-sec-title" onClick={() => toggleGroup('filters')}>
                      <span>Filters</span>
                    </button>
                    <div className="cut-v2-sec-actions">
                      <button
                        type="button"
                        className="cut-v2-sec-reset-txt"
                        onClick={() => {
                          setActiveQuickFilter('none');
                          if (activeV1) onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE });
                        }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="cut-v2-sec-chev"
                        aria-label="Toggle Filters"
                        onClick={() => toggleGroup('filters')}
                      >
                        {openGroups.filters ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {openGroups.filters && renderLiveFilterGrid()}
                </section>
              </div>
            </div>
          )}

          {/* ================= 2. FILTERS TAB ================= */}
          {rightTab === 'filters' && (
            <div id="cut-filters-panel" className="cut-v2-right-pane">
              <div className="cut-v2-adjust-head">
                <strong>Filters &amp; LUTs</strong>
                <button
                  type="button"
                  className="cut-v2-reset-link"
                  onClick={() => cubeInputRef.current?.click()}
                >
                  Load .cube
                </button>
              </div>
              <div className="cut-v2-adjust-scroll">
                <div className="cut-v2-acc">
                  <div className="cut-v2-acc-btn" style={{ cursor: 'default' }}>
                    <span>Live Frame Filters</span>
                  </div>
                  {renderLiveFilterGrid()}
                </div>

                {activeV1?.colorPresetId && (
                  <div className="cut-v2-card-section" style={{ marginTop: 8 }}>
                    <label className="cut-v2-slider-row">
                      <span>Intensity</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(activeV1.colorPresetIntensity ?? 100)}
                        onChange={(e) => onChangePresetIntensity(Number(e.target.value))}
                      />
                      <span className="mono">{Math.round(activeV1.colorPresetIntensity ?? 100)}%</span>
                    </label>
                  </div>
                )}

                <div className="cut-v2-card-section" style={{ marginTop: 8 }}>
                  <div className="cut-v2-card-head">
                    <span>Shared Presets</span>
                    <button
                      type="button"
                      className="cut-micro-btn"
                      onClick={() => setSavingPreset((v) => !v)}
                    >
                      <BookmarkPlus size={10} /> Save
                    </button>
                  </div>
                  {savingPreset && (
                    <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
                      <input
                        type="text"
                        className="cut-nle-input"
                        placeholder="Preset name…"
                        value={presetDraftName}
                        onChange={(e) => setPresetDraftName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cut-micro-btn active"
                        onClick={handleConfirmSavePreset}
                      >
                        OK
                      </button>
                    </div>
                  )}
                  <div className="cut-v2-preset-list">
                    {sharedColorPresets.map((p) => (
                      <div key={p.id} className="cut-v2-preset-row">
                        <button
                          type="button"
                          className={`cut-v2-preset-btn ${activeV1?.colorPresetId === p.id ? 'active' : ''}`}
                          onClick={() => onApplySharedColorPreset(p, 100)}
                        >
                          <span
                            className="cut-v2-preset-dot"
                            style={{
                              background: p.swatch
                                ? `linear-gradient(135deg, ${p.swatch[0]}, ${p.swatch[2]})`
                                : '#7C5CFF',
                            }}
                          />
                          <span>{p.name}</span>
                        </button>
                        {!p.isBuiltIn && (
                          <button
                            type="button"
                            className="cut-micro-btn"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => onDeleteCustomColorPreset(p.id)}
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 3. EFFECTS TAB ================= */}
          {rightTab === 'effects' && (
            <div id="cut-effects-panel" className="cut-v2-right-pane">
              <div className="cut-v2-adjust-head">
                <strong>Effects &amp; Mask</strong>
                <button
                  type="button"
                  className="cut-v2-reset-link"
                  onClick={() =>
                    activeV1 &&
                    onPatchV1(activeV1.id, { effects: [], maskShape: 'none', blendMode: 'normal' }, true)
                  }
                >
                  Clear
                </button>
              </div>
              <div className="cut-v2-adjust-scroll">
                <div className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Blend Mode</span>
                  </div>
                  <div className="cut-v2-pill-row">
                    {BLEND_OPTIONS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`cut-micro-btn ${(activeV1?.blendMode ?? 'normal') === b.id ? 'active' : ''}`}
                        onClick={() => activeV1 && onPatchV1(activeV1.id, { blendMode: b.id }, true)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Mask Shape</span>
                  </div>
                  <div className="cut-v2-pill-row">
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

                <div className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Video FX</span>
                  </div>
                  <div className="cut-v2-fx-list">
                    {RESOLVE_EFFECT_CATALOG.slice(0, 12).map((fx) => {
                      const applied = activeEffects.find((e) => e.id === fx.id && e.enabled);
                      return (
                        <div key={fx.id} className="cut-v2-fx-item">
                          <button
                            type="button"
                            className={`cut-v2-fx-toggle ${applied ? 'active' : ''}`}
                            onClick={() => onToggleEffect?.(fx.id)}
                          >
                            <span>{fx.label}</span>
                            <span className="mono">{applied ? 'ON' : 'OFF'}</span>
                          </button>
                          {applied && onUpdateEffectIntensity && (
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(applied.intensity)}
                              onChange={(e) => onUpdateEffectIntensity(fx.id, Number(e.target.value))}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 4. CAPTIONS & SUBTITLES TAB ================= */}
          {rightTab === 'captions' && (
            <div id="cut-captions-panel" className="cut-v2-right-pane">
              <div className="cut-v2-adjust-head">
                <strong>Captions &amp; Subtitles</strong>
              </div>
              <div className="cut-v2-adjust-scroll">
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

          {/* ================= 5. SPEED CURVE & RAMP PRESETS TAB ================= */}
          {rightTab === 'speed' && (
            <div id="cut-speed-panel" className="cut-v2-right-pane">
              <div className="cut-v2-adjust-head">
                <strong>Speed &amp; Ramps</strong>
                <button
                  type="button"
                  className="cut-v2-reset-link"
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
              <div className="cut-v2-adjust-scroll">
                <div className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Constant Speed</span>
                    <button
                      type="button"
                      className={`cut-micro-btn ${activeV1?.reverse ? 'active' : ''}`}
                      disabled={!activeV1}
                      onClick={() =>
                        activeV1 && onPatchV1(activeV1.id, { reverse: !activeV1.reverse }, true)
                      }
                    >
                      Reverse
                    </button>
                  </div>
                  <label className="cut-v2-slider-row">
                    <span>Rate</span>
                    <input
                      type="range"
                      min={0.25}
                      max={4}
                      step={0.05}
                      disabled={!activeV1}
                      value={Number((activeV1?.speed ?? 1).toFixed(2))}
                      onChange={(e) =>
                        activeV1 && onPatchV1(activeV1.id, { speed: Number(e.target.value) })
                      }
                    />
                    <span className="mono">{(activeV1?.speed ?? 1).toFixed(2)}×</span>
                  </label>
                </div>

                <div className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Speed Curve Presets</span>
                  </div>
                  <div className="cut-v2-ramp-grid" role="radiogroup" aria-label="Speed ramp presets">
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
                          className={`cut-v2-ramp-card ${active ? 'active' : ''}`}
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
                          <svg viewBox="0 0 80 36" className="cut-v2-ramp-svg" aria-hidden="true">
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
            <div id="cut-fade-panel" className="cut-v2-right-pane">
              <div className="cut-v2-adjust-head">
                <strong>Audio &amp; Video Fade</strong>
                <button
                  type="button"
                  className="cut-v2-reset-link"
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
              <div className="cut-v2-adjust-scroll">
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
                    <div className="cut-v2-card-section">
                      <div className="cut-v2-card-head">
                        <span>{targetLabel}</span>
                      </div>
                      <label className="cut-v2-slider-row">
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
                      <label className="cut-v2-slider-row">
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
        className="vn-inspector-rail cut-v2-right-rail"
        aria-label="Right Tool Rail"
      >
        {RIGHT_RAIL_ITEMS.map(({ id, label, Icon }) => {
          const isActive = !collapsed && rightTab === id;
          return (
            <button
              key={id}
              id={`cut-right-rail-${id}`}
              type="button"
              className={`vn-rail-btn cut-v2-right-rail-btn ${isActive ? 'active' : ''}`}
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
