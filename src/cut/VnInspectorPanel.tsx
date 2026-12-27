import {
  Palette,
  Gauge,
  Volume2,
  AudioWaveform,
  Crop,
  Droplets,
  Type,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Link2,
  Unlink2,
  Move,
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  Snowflake,
  Ban,
  Baby,
  User,
  Sparkles,
  Bot,
  Orbit,
  Ghost,
  Phone,
  Megaphone,
  Fan,
  Radio,
  Bird,
  Zap,
  Mountain,
  Waves,
  Disc3,
  Upload,
  BookmarkPlus,
  Trash2,
  Stamp,
  Diamond,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  type AnimatableProp,
  type AudioClip,
  type ClipColorGrade,
  type ClipTransform,
  type InspectorTabId,
  type KeyframeEasing,
  type OverlayClip,
  type SpeedRampPresetId,
  type TextClip,
  type TitleAnimationId,
  type VideoBlendMode,
  type VideoClip,
  type VideoEffectId,
  type VideoMaskShape,
  type VoiceEffectId,
} from './types';
import { VOICE_EFFECT_PRESETS, getVoiceEffectPreset } from './voiceEffects';
import { RESOLVE_EFFECT_CATALOG } from './libraryCatalog';
import type { TitlePresetItem } from './VnMediaLibrary';
import type { SharedColorPreset } from '../lib/colorPresets';
import type { BrandKit } from '../utils/brainStore';
import { FontPicker } from '../components/FontPicker';
import {
  ANIMATABLE_PROP_META,
  SPEED_RAMP_PRESETS,
  hasKeyframeNear,
  toggleKeyframeAt,
} from './keyframeEngine';

export interface ColorLookPreset {
  name: string;
  desc: string;
  patch: Partial<ClipColorGrade>;
}

interface VnInspectorPanelProps {
  width: number;
  collapsed: boolean;
  activeTab: InspectorTabId;
  onChangeTab: (tab: InspectorTabId) => void;
  onToggleCollapse: () => void;
  playhead?: number;
  selectedV1: VideoClip | null;
  targetV1: VideoClip | null;
  selectedAudio: { track: 'A1' | 'A2'; clip: AudioClip } | null;
  targetVoiceAudio: { track: 'A1' | 'A2'; clip: AudioClip } | null;
  selectedT1: TextClip | null;
  selectedO1: OverlayClip | null;
  linkToggleState: 'unlink' | 'link' | 'disabled';
  transformMode: boolean;
  sharedColorPresets: SharedColorPreset[];
  activeBrandKit: BrandKit;
  titlePresets: TitlePresetItem[];
  onToggleLinkSelected: () => void;
  onToggleTransformMode: () => void;
  onPatchV1: (id: string, patch: Partial<VideoClip>, record?: boolean) => void;
  onPatchV1Color: (id: string, colorPatch: Partial<ClipColorGrade>) => void;
  onPatchV1Transform: (id: string, trPatch: Partial<ClipTransform>) => void;
  onPatchAudio: (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>) => void;
  onPatchT1: (id: string, patch: Partial<TextClip>) => void;
  onPatchO1: (id: string, patch: Partial<OverlayClip>) => void;
  onApplyVoiceEffect: (effectId: VoiceEffectId) => void;
  onApplySharedColorPreset: (preset: SharedColorPreset, intensityPct?: number) => void;
  onChangePresetIntensity: (intensityPct: number) => void;
  onToggleEffect?: (effectId: VideoEffectId) => void;
  onUpdateEffectIntensity?: (effectId: VideoEffectId, intensity: number) => void;
  onImportCubeFile: (file: File) => void;
  onSaveCurrentColorPreset: (name: string) => void;
  onDeleteCustomColorPreset: (id: string) => void;
  onDropBrandLogo: () => void;
  onAddBrandIntroCard: () => void;
  onFreezeFrame: () => void;
  onOpenColorPage: () => void;
  onOpenAudioMixer?: () => void;
  onStatus: (msg: string) => void;
}

const CUT_FILTER_THUMB_PRESETS: {
  id: string;
  label: string;
  swatch: string;
  patch: Partial<ClipColorGrade>;
}[] = [
  { id: 'none', label: 'None', swatch: 'linear-gradient(135deg,#334155,#1e293b)', patch: { ...DEFAULT_COLOR_GRADE } },
  { id: 'vivid', label: 'Vivid', swatch: 'linear-gradient(135deg,#f43f5e,#f59e0b)', patch: { contrast: 116, saturation: 135, vibrance: 24, exposure: 6 } },
  { id: 'charm', label: 'Charm', swatch: 'linear-gradient(135deg,#ec4899,#a855f7)', patch: { tint: 18, temperature: 12, saturation: 112, contrast: 106 } },
  { id: 'sky', label: 'Sky', swatch: 'linear-gradient(135deg,#38bdf8,#2563eb)', patch: { temperature: -22, tint: -6, contrast: 108, saturation: 118 } },
  { id: 'beauty', label: 'Beauty', swatch: 'linear-gradient(135deg,#fda4af,#fcd34d)', patch: { exposure: 0.2, highlights: 18, contrast: 96, saturation: 108, temperature: 8 } },
  { id: 'art', label: 'Art', swatch: 'linear-gradient(135deg,#7c5cff,#06b6d4)', patch: { vibrance: 32, contrast: 120, saturation: 124, sharpen: 20 } },
  { id: 'blue', label: 'Blue', swatch: 'linear-gradient(135deg,#1d4ed8,#0f172a)', patch: { temperature: -36, contrast: 114, saturation: 92, shadows: -10 } },
  { id: 'food', label: 'Food', swatch: 'linear-gradient(135deg,#fb923c,#ea580c)', patch: { temperature: 22, saturation: 128, contrast: 110, sharpen: 15 } },
  { id: 'warn', label: 'Warn', swatch: 'linear-gradient(135deg,#f59e0b,#b91c1c)', patch: { temperature: 32, tint: 10, contrast: 118, saturation: 115 } },
];

const RAIL_ITEMS: { id: InspectorTabId; label: string; Icon: typeof Palette }[] = [
  { id: 'filters', label: 'Filters', Icon: Palette },
  { id: 'mask', label: 'Effects', Icon: Sparkles },
  { id: 'text', label: 'Captions', Icon: Type },
  { id: 'speed', label: 'Speed', Icon: Gauge },
  { id: 'opacity', label: 'Fade', Icon: Droplets },
  { id: 'volume', label: 'Audio', Icon: Volume2 },
  { id: 'voice', label: 'Voice', Icon: AudioWaveform },
  { id: 'crop', label: 'Adjust', Icon: Crop },
];

function VoiceGlyph({ id }: { id: VoiceEffectId }) {
  switch (id) {
    case 'none':
      return <Ban size={15} />;
    case 'child':
      return <Baby size={15} />;
    case 'man':
      return <User size={15} />;
    case 'woman':
      return <Sparkles size={15} />;
    case 'robot':
      return <Bot size={15} />;
    case 'alien':
      return <Orbit size={15} />;
    case 'ghost':
      return <Ghost size={15} />;
    case 'telephone':
      return <Phone size={15} />;
    case 'megaphone':
      return <Megaphone size={15} />;
    case 'fan':
      return <Fan size={15} />;
    case 'deep':
      return <Radio size={15} />;
    case 'duck':
      return <Bird size={15} />;
    case 'chipmunk':
      return <Zap size={15} />;
    case 'cave':
      return <Mountain size={15} />;
    case 'echo':
      return <Waves size={15} />;
    case 'scratch':
      return <Disc3 size={15} />;
  }
}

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

export function VnInspectorPanel({
  width,
  collapsed,
  activeTab,
  onChangeTab,
  onToggleCollapse,
  playhead = 0,
  selectedV1,
  targetV1,
  selectedAudio,
  targetVoiceAudio,
  selectedT1,
  selectedO1,
  linkToggleState,
  transformMode,
  sharedColorPresets,
  activeBrandKit,
  titlePresets,
  onToggleLinkSelected,
  onToggleTransformMode,
  onPatchV1,
  onPatchV1Color,
  onPatchV1Transform,
  onPatchAudio,
  onPatchT1,
  onPatchO1,
  onApplyVoiceEffect,
  onApplySharedColorPreset,
  onChangePresetIntensity,
  onToggleEffect,
  onUpdateEffectIntensity,
  onImportCubeFile,
  onSaveCurrentColorPreset,
  onDeleteCustomColorPreset,
  onDropBrandLogo,
  onAddBrandIntroCard,
  onFreezeFrame,
  onOpenColorPage,
  onOpenAudioMixer,
  onStatus,
}: VnInspectorPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const speedSvgRef = useRef<SVGSVGElement | null>(null);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetDraftName, setPresetDraftName] = useState('');
  const [kfGraphOpen, setKfGraphOpen] = useState(true);
  const [kfGraphProp, setKfGraphProp] = useState<AnimatableProp>('scale');
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('bezier');
  const [draggingRampIdx, setDraggingRampIdx] = useState<number | null>(null);

  const activeV1 = selectedV1 ?? targetV1;
  const activeLocalTime = activeV1
    ? Math.max(0, Math.min(activeV1.duration, playhead - activeV1.start))
    : 0;

  const handleTogglePropKeyframe = (prop: AnimatableProp, currentVal: number) => {
    if (!activeV1) return;
    const prevMap = activeV1.keyframes ?? {};
    const nextList = toggleKeyframeAt(prevMap[prop], activeLocalTime, currentVal, kfEasing);
    onPatchV1(
      activeV1.id,
      { keyframes: { ...prevMap, [prop]: nextList } },
      true,
    );
    setKfGraphProp(prop);
    onStatus(
      nextList.length > (prevMap[prop]?.length ?? 0)
        ? `Added ${ANIMATABLE_PROP_META[prop].label} keyframe at ${activeLocalTime.toFixed(2)}s.`
        : `Removed ${ANIMATABLE_PROP_META[prop].label} keyframe.`,
    );
  };

  const activeVoiceEffect: VoiceEffectId =
    targetVoiceAudio?.clip.voiceEffect ?? activeV1?.voiceEffect ?? 'none';
  const activeVoiceMeta = getVoiceEffectPreset(activeVoiceEffect);
  const tabTitle =
    RAIL_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Inspector';

  const handleConfirmSavePreset = () => {
    const trimmed = presetDraftName.trim();
    if (!trimmed) return;
    onSaveCurrentColorPreset(trimmed);
    setPresetDraftName('');
    setSavingPreset(false);
  };

  const [openGroups, setOpenGroups] = useState({ wb: true, tone: true, creative: false, filters: true });
  const [activeQuickFilter, setActiveQuickFilter] = useState<string>('none');
  const liveColor = activeV1?.color ?? DEFAULT_COLOR_GRADE;

  const toggleGroup = (k: keyof typeof openGroups) =>
    setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="vn-inspector-shell cut-v2-inspector-shell">
      {!collapsed && (
        <aside
          className="vn-inspector-drawer cut-v2-inspector-drawer"
          style={{ width }}
          aria-label="Adjust Colors and Clip Inspector"
        >
          {/* Adjust Colors Header + Collapsible Slider Groups + 3x3 Filters Grid */}
          <div id="cut-adjust-colors-panel" className="cut-v2-adjust-panel">
            <div className="cut-v2-adjust-head">
              <strong>Adjust Colors</strong>
              <button
                type="button"
                className="cut-v2-reset-link"
                onClick={() => {
                  setActiveQuickFilter('none');
                  if (activeV1) {
                    onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE });
                    onPatchV1(activeV1.id, { opacity: 1 }, true);
                  }
                }}
              >
                Reset all
              </button>
            </div>

            {/* White Balance Group */}
            <div className="cut-v2-acc">
              <button type="button" className="cut-v2-acc-btn" onClick={() => toggleGroup('wb')}>
                <span>White Balance</span>
                <span>{openGroups.wb ? '▾' : '▸'}</span>
              </button>
              {openGroups.wb && (
                <div className="cut-v2-acc-body">
                  <label className="cut-v2-slider-row">
                    <span>Color</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={Math.round(liveColor.vibrance ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vibrance: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.vibrance ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Temperature</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={Math.round(liveColor.temperature ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { temperature: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.temperature ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Tint</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={Math.round(liveColor.tint ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { tint: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.tint ?? 0)}</span>
                  </label>
                </div>
              )}
            </div>

            {/* Tone Group */}
            <div className="cut-v2-acc">
              <button type="button" className="cut-v2-acc-btn" onClick={() => toggleGroup('tone')}>
                <span>Tone</span>
                <span>{openGroups.tone ? '▾' : '▸'}</span>
              </button>
              {openGroups.tone && (
                <div className="cut-v2-acc-body">
                  <label className="cut-v2-slider-row">
                    <span>Brightness</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={Math.round(liveColor.highlights ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { highlights: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.highlights ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Contrast</span>
                    <input
                      type="range"
                      min={50}
                      max={160}
                      value={Math.round(liveColor.contrast ?? 100)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { contrast: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.contrast ?? 100)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Saturation</span>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={Math.round(liveColor.saturation ?? 100)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { saturation: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.saturation ?? 100)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Exposure</span>
                    <input
                      type="range"
                      min={-2}
                      max={2}
                      step={0.05}
                      value={Number((liveColor.exposure ?? 0).toFixed(2))}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { exposure: Number(e.target.value) })}
                    />
                    <span className="mono">{(liveColor.exposure ?? 0).toFixed(1)}</span>
                  </label>
                </div>
              )}
            </div>

            {/* Creative Group */}
            <div className="cut-v2-acc">
              <button type="button" className="cut-v2-acc-btn" onClick={() => toggleGroup('creative')}>
                <span>Creative</span>
                <span>{openGroups.creative ? '▾' : '▸'}</span>
              </button>
              {openGroups.creative && (
                <div className="cut-v2-acc-body">
                  <label className="cut-v2-slider-row">
                    <span>Hue</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={Math.round(liveColor.clarity ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { clarity: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.clarity ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Sharpness</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(liveColor.sharpen ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { sharpen: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.sharpen ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Blur</span>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      value={Math.round(liveColor.vignette ?? 0)}
                      onChange={(e) => activeV1 && onPatchV1Color(activeV1.id, { vignette: Number(e.target.value) })}
                    />
                    <span className="mono">{Math.round(liveColor.vignette ?? 0)}</span>
                  </label>
                  <label className="cut-v2-slider-row">
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((activeV1?.opacity ?? 1) * 100)}
                      onChange={(e) => activeV1 && onPatchV1(activeV1.id, { opacity: Number(e.target.value) / 100 })}
                    />
                    <span className="mono">{Math.round((activeV1?.opacity ?? 1) * 100)}%</span>
                  </label>
                </div>
              )}
            </div>

            {/* 3x3 Filters Thumbnail Grid */}
            <div className="cut-v2-acc">
              <button type="button" className="cut-v2-acc-btn" onClick={() => toggleGroup('filters')}>
                <span>Filters</span>
                <span>{openGroups.filters ? '▾' : '▸'}</span>
              </button>
              {openGroups.filters && (
                <div className="cut-v2-filter-grid" role="listbox" aria-label="Color Filters">
                  {CUT_FILTER_THUMB_PRESETS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`cut-v2-filter-thumb ${activeQuickFilter === f.id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveQuickFilter(f.id);
                        if (activeV1) {
                          onPatchV1Color(activeV1.id, { ...DEFAULT_COLOR_GRADE, ...f.patch });
                          onStatus(`Applied ${f.label} filter.`);
                        }
                      }}
                    >
                      <span className="cut-v2-filter-swatch" style={{ background: f.swatch }} />
                      <span className="cut-v2-filter-name">{f.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="vn-inspector-head">
            <span className="vn-inspector-heading">{tabTitle}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {linkToggleState !== 'disabled' && (
                <button
                  id="insp-unlink-btn"
                  type="button"
                  className="cut-micro-btn"
                  title="Link / Unlink V1 video & A1 audio (Cmd/Ctrl+L)"
                  onClick={onToggleLinkSelected}
                >
                  {linkToggleState === 'link' ? (
                    <>
                      <Link2 size={10} /> Link
                    </>
                  ) : (
                    <>
                      <Unlink2 size={10} /> Unlink
                    </>
                  )}
                </button>
              )}
              {activeV1 && (
                <button
                  type="button"
                  className="cut-micro-btn"
                  title="Reset clip adjustments"
                  onClick={() =>
                    onPatchV1(
                      activeV1.id,
                      {
                        speed: 1,
                        reverse: false,
                        opacity: 1,
                        volume: 1,
                        fadeIn: 0,
                        fadeOut: 0,
                        flipH: false,
                        flipV: false,
                        maskShape: 'none',
                        blendMode: 'normal',
                        keyframeZoom: false,
                        colorPresetId: null,
                        colorPresetIntensity: 100,
                        transform: { ...DEFAULT_TRANSFORM },
                        color: structuredClone(DEFAULT_COLOR_GRADE),
                      },
                      true,
                    )
                  }
                >
                  <RotateCcw size={10} />
                </button>
              )}
            </div>
          </div>

          <div className="vn-inspector-body">
            {/* 1. VOICE EFFECTS: 4-column grid of 16 rounded-square cards with yellow active border */}
            {activeTab === 'voice' && (
              <section className="inspector-section">
                <div className="vn-voice-header-bar">
                  <span className="vn-voice-target">
                    {targetVoiceAudio
                      ? `${targetVoiceAudio.track} · ${targetVoiceAudio.clip.name}`
                      : activeV1
                        ? `V1 · ${activeV1.name}`
                        : 'Add a clip to preview DSP'}
                  </span>
                  <span className="vn-voice-chip mono">Web Audio DSP</span>
                </div>

                <div
                  id="vn-voice-effect-grid"
                  className="vn-voice-grid-4"
                  role="radiogroup"
                  aria-label="Voice Effect Presets"
                >
                  {VOICE_EFFECT_PRESETS.map((preset) => {
                    const isActive = activeVoiceEffect === preset.id;
                    return (
                      <button
                        key={preset.id}
                        id={`vn-voice-${preset.id}`}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        className={`vn-voice-card ${isActive ? 'active' : ''}`}
                        title={`${preset.label} — ${preset.shortDesc}`}
                        onClick={() => onApplyVoiceEffect(preset.id)}
                      >
                        <span className="vn-voice-icon">
                          <VoiceGlyph id={preset.id} />
                        </span>
                        <span className="vn-voice-label">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="vn-voice-readout">
                  <strong>{activeVoiceMeta.label}:</strong> {activeVoiceMeta.shortDesc}
                  {activeVoiceMeta.id !== 'none' && (
                    <span className="mono" style={{ display: 'block', marginTop: 3, opacity: 0.72 }}>
                      Pitch {activeVoiceMeta.playbackRate.toFixed(2)}x · HPF{' '}
                      {activeVoiceMeta.highpassHz}Hz · LPF {activeVoiceMeta.lowpassHz}Hz
                    </span>
                  )}
                </div>
              </section>
            )}

            {/* 2. SHARED LUTs & PRESETS + FILTERS / COLOR + BRAND KIT QUICK ACTIONS */}
            {activeTab === 'filters' && (
              <section className="inspector-section">
                {/* Active Brand Kit Quick Drop */}
                <div className="vn-brand-quick-card">
                  <div className="vn-brand-quick-head">
                    <span className="vn-brand-dots">
                      <i style={{ background: activeBrandKit.primaryColor }} />
                      <i style={{ background: activeBrandKit.accentColor }} />
                      <strong id="cut-inspector-brand-name">{activeBrandKit.name}</strong>
                    </span>
                    <Stamp size={11} style={{ opacity: 0.7 }} />
                  </div>
                  <div className="vn-brand-quick-btns">
                    <button
                      id="cut-insp-drop-brand-logo"
                      type="button"
                      className="cut-micro-btn"
                      onClick={onDropBrandLogo}
                      title="Drop active Brand Kit logo watermark onto O1"
                    >
                      + Brand Logo
                    </button>
                    <button
                      id="cut-insp-add-brand-intro"
                      type="button"
                      className="cut-micro-btn"
                      onClick={onAddBrandIntroCard}
                      title="Drop brand-colored Intro Title Card onto T1"
                    >
                      + Intro Colors
                    </button>
                  </div>
                </div>

                {/* Shared LUTs & Presets Toolbar */}
                <div className="vn-lut-toolbar">
                  <input
                    ref={cubeInputRef}
                    id="cut-import-cube-input"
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
                  <button
                    id="cut-import-cube-btn"
                    type="button"
                    className="cut-micro-btn"
                    onClick={() => cubeInputRef.current?.click()}
                    title="Import 3D .cube LUT (shared with Photo)"
                  >
                    <Upload size={10} /> .cube LUT
                  </button>
                  <button
                    id="cut-save-preset-btn"
                    type="button"
                    className="cut-micro-btn"
                    disabled={!activeV1}
                    onClick={() => setSavingPreset((v) => !v)}
                    title="Save current grade as shared Photo + Cut preset"
                  >
                    <BookmarkPlus size={10} /> Save Look
                  </button>
                </div>

                {savingPreset && (
                  <div className="vn-save-look-row">
                    <input
                      id="cut-save-preset-name"
                      type="text"
                      className="cut-nle-input"
                      placeholder="Look name…"
                      value={presetDraftName}
                      onChange={(e) => setPresetDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmSavePreset();
                      }}
                    />
                    <button
                      id="cut-save-preset-confirm"
                      type="button"
                      className="cut-micro-btn active"
                      onClick={handleConfirmSavePreset}
                    >
                      Save
                    </button>
                  </div>
                )}

                <div id="cut-shared-preset-grid" className="vn-look-grid">
                  {sharedColorPresets.map((preset) => {
                    const isActive = activeV1?.colorPresetId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`vn-look-card-wrap ${isActive ? 'active' : ''}`}
                      >
                        <button
                          id={`cut-preset-${preset.id}`}
                          type="button"
                          className={`vn-look-card ${isActive ? 'active' : ''}`}
                          disabled={!activeV1}
                          title={preset.description}
                          onClick={() => onApplySharedColorPreset(preset)}
                        >
                          <span
                            className="vn-look-swatch"
                            style={{
                              background: `linear-gradient(135deg, ${preset.swatch[0]} 0%, ${preset.swatch[1]} 52%, ${preset.swatch[2]} 100%)`,
                            }}
                          />
                          <span className="vn-look-name">
                            {preset.cubeLut ? `LUT · ${preset.name}` : preset.name}
                          </span>
                        </button>
                        {!preset.isBuiltIn && (
                          <button
                            type="button"
                            className="vn-look-del"
                            aria-label={`Delete ${preset.name}`}
                            onClick={() => onDeleteCustomColorPreset(preset.id)}
                          >
                            <Trash2 size={9} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {activeV1 ? (
                  <>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span>LUT / Preset Intensity</span>
                        <span className="mono">
                          {activeV1.colorPresetIntensity ?? 100}%
                        </span>
                      </span>
                      <input
                        id="cut-preset-intensity-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        disabled={!activeV1.colorPresetId}
                        value={activeV1.colorPresetIntensity ?? 100}
                        onChange={(e) =>
                          onChangePresetIntensity(Number(e.target.value))
                        }
                        className="range-input"
                      />
                    </label>

                    {(
                      [
                        ['exposure', 'Exposure', -2, 2, 0.05, 'EV'],
                        ['contrast', 'Contrast', 50, 160, 1, '%'],
                        ['saturation', 'Saturation', 0, 200, 1, '%'],
                        ['temperature', 'Temperature', -100, 100, 1, ''],
                        ['vignette', 'Vignette', 0, 100, 1, '%'],
                      ] as const
                    ).map(([field, label, min, max, step, unit]) => {
                      const val = activeV1.color[field] ?? DEFAULT_COLOR_GRADE[field];
                      return (
                        <label key={field} className="control-row">
                          <span className="control-label-row">
                            <span>{label}</span>
                            <span className="mono">
                              {field === 'exposure' ? val.toFixed(2) : val}
                              {unit}
                            </span>
                          </span>
                          <input
                            type="range"
                            min={min}
                            max={max}
                            step={step}
                            value={val}
                            onChange={(e) =>
                              onPatchV1Color(activeV1.id, {
                                [field]: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      );
                    })}

                    {/* Applied Video Effects Stack (adjustable intensity 0-100%) */}
                    {(activeV1.effects ?? []).length > 0 && (
                      <div className="resolve-insp-fx-stack" id="insp-applied-effects-stack">
                        <div className="vn-subcaption" style={{ marginTop: 4 }}>
                          Active Effects ({(activeV1.effects ?? []).length})
                        </div>
                        {(activeV1.effects ?? []).map((fx) => {
                          const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === fx.id);
                          return (
                            <div key={fx.id} className="resolve-insp-fx-row">
                              <div className="resolve-insp-fx-top">
                                <span>{meta?.label ?? fx.id}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <span className="mono">{fx.intensity}%</span>
                                  {onToggleEffect && (
                                    <button
                                      type="button"
                                      className="cut-micro-btn"
                                      title="Remove effect"
                                      onClick={() => onToggleEffect(fx.id)}
                                    >
                                      <Trash2 size={9} />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {onUpdateEffectIntensity && (
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={fx.intensity}
                                  onChange={(e) =>
                                    onUpdateEffectIntensity(fx.id, Number(e.target.value))
                                  }
                                  className="range-input"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      className="cut-nle-btn"
                      style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                      onClick={onOpenColorPage}
                    >
                      <Palette size={12} /> Open Full Color Wheels &amp; Scopes
                    </button>
                  </>
                ) : (
                  <div className="cut-bin-empty">
                    Add a V1 video clip to apply shared LUTs &amp; color looks.
                  </div>
                )}
              </section>
            )}

            {/* 3. SPEED */}
            {activeTab === 'speed' && (
              <section className="inspector-section">
                {selectedAudio ? (
                  <>
                    <div className="vn-subcaption">
                      {selectedAudio.track} · {selectedAudio.clip.name}
                    </div>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span>Audio Speed</span>
                        <span className="mono">{selectedAudio.clip.speed.toFixed(2)}x</span>
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.05}
                        value={selectedAudio.clip.speed}
                        onChange={(e) =>
                          onPatchAudio(selectedAudio.track, selectedAudio.clip.id, {
                            speed: Number(e.target.value),
                          })
                        }
                        className="range-input"
                      />
                    </label>
                  </>
                ) : activeV1 ? (
                  <>
                    <div className="vn-subcaption">V1 · {activeV1.name}</div>
                    <div className="vn-chip-row">
                      {[0.25, 0.5, 1, 2, 4, 8].map((spd) => (
                        <button
                          key={spd}
                          id={`insp-speed-chip-${spd}`}
                          type="button"
                          className={`vn-pill-chip mono ${Math.abs(activeV1.speed - spd) < 0.02 ? 'active' : ''}`}
                          onClick={() =>
                            onPatchV1(
                              activeV1.id,
                              {
                                speed: spd,
                                speedRampPreset: 'constant',
                                speedRampPoints: [
                                  { t: 0, speed: spd },
                                  { t: 1, speed: spd },
                                ],
                              },
                              true,
                            )
                          }
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>

                    <label className="control-row">
                      <span className="control-label-row">
                        <span>Base Speed</span>
                        <span className="mono">{activeV1.speed.toFixed(2)}x</span>
                      </span>
                      <input
                        id="insp-speed"
                        type="range"
                        min={0.25}
                        max={8}
                        step={0.05}
                        value={activeV1.speed}
                        onChange={(e) =>
                          onPatchV1(activeV1.id, { speed: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>

                    {/* Speed Ramp Curves (Resolve / VN-style Bezier presets) */}
                    <div className="cut-speed-ramp-box" id="cut-speed-ramp-panel">
                      <div className="cut-speed-ramp-head">
                        <span>Speed Ramp Curve</span>
                        <span className="mono" style={{ fontSize: '0.64rem', opacity: 0.72 }}>
                          {(activeV1.speedRampPreset ?? 'constant').toUpperCase()}
                        </span>
                      </div>
                      <div className="cut-speed-ramp-presets">
                        {(
                          [
                            'constant',
                            'hero',
                            'bullet',
                            'montage',
                            'flash-in',
                            'flash-out',
                            'custom',
                          ] as SpeedRampPresetId[]
                        ).map((pid) => {
                          const meta = SPEED_RAMP_PRESETS[pid];
                          const active = (activeV1.speedRampPreset ?? 'constant') === pid;
                          return (
                            <button
                              key={pid}
                              id={`insp-speed-ramp-${pid}`}
                              type="button"
                              title={meta.desc}
                              className={`cut-micro-btn ${active ? 'active' : ''}`}
                              onClick={() => {
                                onPatchV1(
                                  activeV1.id,
                                  {
                                    speedRampPreset: pid,
                                    speedRampPoints: meta.points.map((p) => ({ ...p })),
                                  },
                                  true,
                                );
                                onStatus(`Applied "${meta.label}" speed ramp curve.`);
                              }}
                            >
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>

                      {(() => {
                        const rampPts =
                          activeV1.speedRampPoints && activeV1.speedRampPoints.length >= 2
                            ? activeV1.speedRampPoints
                            : SPEED_RAMP_PRESETS.constant.points;
                        const speedToY = (s: number) =>
                          82 - (Math.max(0.25, Math.min(8, s)) / 8) * 72;
                        const yToSpeed = (yPx: number) =>
                          Number(
                            Math.max(0.25, Math.min(8, ((82 - yPx) / 72) * 8)).toFixed(2),
                          );
                        const d = rampPts
                          .map(
                            (p, idx) =>
                              `${idx === 0 ? 'M' : 'L'} ${(p.t * 210 + 8).toFixed(1)} ${speedToY(p.speed).toFixed(1)}`,
                          )
                          .join(' ');
                        const normPlayhead =
                          activeV1.duration > 0
                            ? Math.max(0, Math.min(1, activeLocalTime / activeV1.duration))
                            : 0;
                        return (
                          <svg
                            ref={speedSvgRef}
                            viewBox="0 0 226 90"
                            className="cut-speed-ramp-svg"
                            onPointerMove={(e) => {
                              if (draggingRampIdx === null || !speedSvgRef.current) return;
                              const r = speedSvgRef.current.getBoundingClientRect();
                              const yNorm = ((e.clientY - r.top) / r.height) * 90;
                              const nextSpeed = yToSpeed(yNorm);
                              const nextPts = rampPts.map((pt, idx) =>
                                idx === draggingRampIdx ? { ...pt, speed: nextSpeed } : pt,
                              );
                              onPatchV1(activeV1.id, {
                                speedRampPreset: 'custom',
                                speedRampPoints: nextPts,
                              });
                            }}
                            onPointerUp={() => setDraggingRampIdx(null)}
                            onPointerLeave={() => setDraggingRampIdx(null)}
                          >
                            {/* 1x Baseline */}
                            <line
                              x1="8"
                              y1={speedToY(1)}
                              x2="218"
                              y2={speedToY(1)}
                              stroke="rgba(148,163,184,0.3)"
                              strokeDasharray="3 3"
                            />
                            {/* Playhead marker */}
                            <line
                              x1={normPlayhead * 210 + 8}
                              y1="6"
                              x2={normPlayhead * 210 + 8}
                              y2="84"
                              stroke="rgba(250,204,21,0.75)"
                              strokeWidth="1.2"
                            />
                            <path d={d} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
                            {rampPts.map((pt, idx) => (
                              <circle
                                key={idx}
                                cx={pt.t * 210 + 8}
                                cy={speedToY(pt.speed)}
                                r={5}
                                fill="#0f172a"
                                stroke="#38bdf8"
                                strokeWidth="2"
                                style={{ cursor: 'ns-resize' }}
                                onPointerDown={(e) => {
                                  e.currentTarget.setPointerCapture(e.pointerId);
                                  setDraggingRampIdx(idx);
                                }}
                              >
                                <title>{`${Math.round(pt.t * 100)}% · ${pt.speed.toFixed(2)}x`}</title>
                              </circle>
                            ))}
                          </svg>
                        );
                      })()}
                    </div>

                    {activeV1.kind === 'video' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <label className="vn-check-row">
                          <input
                            id="insp-reverse"
                            type="checkbox"
                            checked={activeV1.reverse}
                            onChange={(e) =>
                              onPatchV1(
                                activeV1.id,
                                { reverse: e.target.checked },
                                true,
                              )
                            }
                          />
                          <span>Reverse Playback</span>
                        </label>
                        <button
                          type="button"
                          className="cut-nle-btn"
                          style={{ justifyContent: 'center' }}
                          onClick={onFreezeFrame}
                        >
                          <Snowflake size={12} /> Insert 2s Freeze Frame
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="cut-bin-empty">
                    Select a V1, A1, or A2 clip to adjust playback speed.
                  </div>
                )}
              </section>
            )}

            {/* 4. VOLUME / AUDIO */}
            {activeTab === 'volume' && (
              <section className="inspector-section">
                {selectedAudio || targetVoiceAudio ? (
                  (() => {
                    const pair = (selectedAudio ?? targetVoiceAudio)!;
                    const { track, clip } = pair;
                    return (
                      <>
                        <div className="vn-subcaption">
                          {track} · {clip.name}
                        </div>
                        {clip.linkedGroupId && (
                          <div className="cut-link-banner">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Link2 size={11} color="#2dd4bf" /> Linked to V1 Video
                            </span>
                            <button
                              type="button"
                              className="cut-micro-btn"
                              onClick={onToggleLinkSelected}
                            >
                              Unlink
                            </button>
                          </div>
                        )}
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Volume</span>
                            <span className="mono">{Math.round(clip.volume * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={clip.volume}
                            onChange={(e) =>
                              onPatchAudio(track, clip.id, {
                                volume: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <div className="segmented-grid">
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Fade In</span>
                              <span className="mono">{clip.fadeIn.toFixed(1)}s</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.1}
                              value={clip.fadeIn}
                              onChange={(e) =>
                                onPatchAudio(track, clip.id, {
                                  fadeIn: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Fade Out</span>
                              <span className="mono">{clip.fadeOut.toFixed(1)}s</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.1}
                              value={clip.fadeOut}
                              onChange={(e) =>
                                onPatchAudio(track, clip.id, {
                                  fadeOut: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                        </div>
                      </>
                    );
                  })()
                ) : activeV1 ? (
                  <>
                    <div className="vn-subcaption">V1 Audio · {activeV1.name}</div>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span>Clip Volume</span>
                        <span className="mono">{Math.round(activeV1.volume * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.05}
                        value={activeV1.volume}
                        onChange={(e) =>
                          onPatchV1(activeV1.id, { volume: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>
                  </>
                ) : (
                  <div className="cut-bin-empty">
                    Select an audio or video clip to adjust gain and fade envelopes.
                  </div>
                )}
                {onOpenAudioMixer && (
                  <button
                    id="insp-open-audio-mixer-btn"
                    type="button"
                    className="cut-nle-btn"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                    onClick={onOpenAudioMixer}
                  >
                    <AudioWaveform size={12} /> Open Fairlight Mixer, EQ &amp; Beats
                  </button>
                )}
              </section>
            )}

            {/* 5. MASK / BLEND */}
            {activeTab === 'mask' && (
              <section className="inspector-section">
                {!activeV1 ? (
                  <div className="cut-bin-empty">
                    Select a V1 clip to apply Masks &amp; Blend modes.
                  </div>
                ) : (
                  <>
                    <div className="vn-subcaption">Mask Shape</div>
                    <div className="vn-chip-row wrap">
                      {MASK_OPTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`vn-pill-chip ${(activeV1.maskShape ?? 'none') === m.id ? 'active' : ''}`}
                          onClick={() => onPatchV1(activeV1.id, { maskShape: m.id }, true)}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="vn-subcaption" style={{ marginTop: 6 }}>
                      Blend Mode
                    </div>
                    <div className="vn-chip-row wrap">
                      {BLEND_OPTIONS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`vn-pill-chip ${(activeV1.blendMode ?? 'normal') === b.id ? 'active' : ''}`}
                          onClick={() => onPatchV1(activeV1.id, { blendMode: b.id }, true)}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* 6. CROP / TRANSFORM */}
            {activeTab === 'crop' && (
              <section className="inspector-section">
                {!activeV1 ? (
                  <div className="cut-bin-empty">
                    Select a V1 clip to transform, rotate, flip, or crop.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        id="insp-transform-box-btn"
                        type="button"
                        className={`cut-nle-btn ${transformMode ? 'active' : ''}`}
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={onToggleTransformMode}
                      >
                        <Move size={11} /> On-Canvas Box
                      </button>
                      <button
                        type="button"
                        className={`cut-nle-btn icon ${activeV1.flipH ? 'active' : ''}`}
                        title="Flip Horizontal"
                        onClick={() =>
                          onPatchV1(activeV1.id, { flipH: !activeV1.flipH }, true)
                        }
                      >
                        <FlipHorizontal2 size={12} />
                      </button>
                      <button
                        type="button"
                        className={`cut-nle-btn icon ${activeV1.flipV ? 'active' : ''}`}
                        title="Flip Vertical"
                        onClick={() =>
                          onPatchV1(activeV1.id, { flipV: !activeV1.flipV }, true)
                        }
                      >
                        <FlipVertical2 size={12} />
                      </button>
                      <button
                        type="button"
                        className="cut-nle-btn icon"
                        title="Rotate +90°"
                        onClick={() => {
                          const nextRot = ((activeV1.transform.rotation + 90 + 180) % 360) - 180;
                          onPatchV1Transform(activeV1.id, { rotation: nextRot });
                        }}
                      >
                        <RotateCw size={12} />
                      </button>
                    </div>

                    <label className="control-row">
                      <span className="control-label-row">
                        <span className="cut-kf-lbl">
                          Scale
                          <button
                            id="insp-kf-scale"
                            type="button"
                            className={`cut-kf-diamond ${hasKeyframeNear(activeV1.keyframes?.scale, activeLocalTime) ? 'lit' : ''}`}
                            title="Toggle Scale keyframe at playhead (◆)"
                            onClick={(e) => {
                              e.preventDefault();
                              handleTogglePropKeyframe('scale', activeV1.transform.scale);
                            }}
                          >
                            <Diamond size={10} />
                          </button>
                        </span>
                        <span className="mono">
                          {Math.round(activeV1.transform.scale * 100)}%
                        </span>
                      </span>
                      <input
                        id="insp-scale"
                        type="range"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={activeV1.transform.scale}
                        onChange={(e) =>
                          onPatchV1Transform(activeV1.id, { scale: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>

                    <div className="segmented-grid">
                      <label className="control-row">
                        <span className="control-label-row">
                          <span className="cut-kf-lbl">
                            Pos X
                            <button
                              id="insp-kf-posX"
                              type="button"
                              className={`cut-kf-diamond ${hasKeyframeNear(activeV1.keyframes?.posX, activeLocalTime) ? 'lit' : ''}`}
                              title="Toggle Pos X keyframe (◆)"
                              onClick={(e) => {
                                e.preventDefault();
                                handleTogglePropKeyframe('posX', activeV1.transform.posX);
                              }}
                            >
                              <Diamond size={10} />
                            </button>
                          </span>
                          <span className="mono">{activeV1.transform.posX}%</span>
                        </span>
                        <input
                          type="range"
                          min={-50}
                          max={50}
                          value={activeV1.transform.posX}
                          onChange={(e) =>
                            onPatchV1Transform(activeV1.id, { posX: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                      <label className="control-row">
                        <span className="control-label-row">
                          <span className="cut-kf-lbl">
                            Pos Y
                            <button
                              id="insp-kf-posY"
                              type="button"
                              className={`cut-kf-diamond ${hasKeyframeNear(activeV1.keyframes?.posY, activeLocalTime) ? 'lit' : ''}`}
                              title="Toggle Pos Y keyframe (◆)"
                              onClick={(e) => {
                                e.preventDefault();
                                handleTogglePropKeyframe('posY', activeV1.transform.posY);
                              }}
                            >
                              <Diamond size={10} />
                            </button>
                          </span>
                          <span className="mono">{activeV1.transform.posY}%</span>
                        </span>
                        <input
                          type="range"
                          min={-50}
                          max={50}
                          value={activeV1.transform.posY}
                          onChange={(e) =>
                            onPatchV1Transform(activeV1.id, { posY: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>

                    <label className="control-row">
                      <span className="control-label-row">
                        <span className="cut-kf-lbl">
                          Rotation
                          <button
                            id="insp-kf-rotation"
                            type="button"
                            className={`cut-kf-diamond ${hasKeyframeNear(activeV1.keyframes?.rotation, activeLocalTime) ? 'lit' : ''}`}
                            title="Toggle Rotation keyframe (◆)"
                            onClick={(e) => {
                              e.preventDefault();
                              handleTogglePropKeyframe('rotation', activeV1.transform.rotation);
                            }}
                          >
                            <Diamond size={10} />
                          </button>
                        </span>
                        <span className="mono">{activeV1.transform.rotation}°</span>
                      </span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={activeV1.transform.rotation}
                        onChange={(e) =>
                          onPatchV1Transform(activeV1.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        className="range-input"
                      />
                    </label>

                    <div className="vn-subcaption" style={{ marginTop: 4 }}>
                      Edge Crop
                    </div>
                    <div className="segmented-grid">
                      {(
                        [
                          ['cropLeft', 'Left'],
                          ['cropRight', 'Right'],
                          ['cropTop', 'Top'],
                          ['cropBottom', 'Bottom'],
                        ] as const
                      ).map(([field, label]) => (
                        <label key={field} className="control-row">
                          <span className="control-label-row">
                            <span>{label}</span>
                            <span className="mono">{activeV1.transform[field]}%</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={45}
                            value={activeV1.transform[field]}
                            onChange={(e) =>
                              onPatchV1Transform(activeV1.id, {
                                [field]: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      ))}
                    </div>

                    {/* Expandable Keyframe Graph / Curve Editor */}
                    <div className="cut-kf-graph-box" id="cut-kf-graph-editor">
                      <button
                        type="button"
                        className="cut-kf-graph-head"
                        onClick={() => setKfGraphOpen((v) => !v)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Diamond size={11} color="#facc15" />
                          Keyframe Graph Editor
                        </span>
                        <span className="mono" style={{ opacity: 0.7 }}>
                          {kfGraphOpen ? 'Hide' : 'Show'}
                        </span>
                      </button>

                      {kfGraphOpen && (
                        <div className="cut-kf-graph-body">
                          <div className="cut-kf-prop-pills">
                            {(
                              ['scale', 'posX', 'posY', 'rotation', 'opacity'] as AnimatableProp[]
                            ).map((prop) => {
                              const count = activeV1.keyframes?.[prop]?.length ?? 0;
                              return (
                                <button
                                  key={prop}
                                  type="button"
                                  className={`cut-micro-btn ${kfGraphProp === prop ? 'active' : ''}`}
                                  onClick={() => setKfGraphProp(prop)}
                                >
                                  {ANIMATABLE_PROP_META[prop].label}
                                  {count > 0 ? ` (${count})` : ''}
                                </button>
                              );
                            })}
                          </div>

                          <div className="cut-kf-easing-row">
                            <span style={{ fontSize: '0.66rem', opacity: 0.72 }}>Curve</span>
                            {(
                              [
                                ['linear', 'Linear'],
                                ['ease-in', 'Ease In'],
                                ['ease-out', 'Ease Out'],
                                ['bezier', 'Bezier'],
                              ] as [KeyframeEasing, string][]
                            ).map(([ease, label]) => (
                              <button
                                key={ease}
                                type="button"
                                className={`cut-micro-btn ${kfEasing === ease ? 'active' : ''}`}
                                onClick={() => setKfEasing(ease)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          {(() => {
                            const meta = ANIMATABLE_PROP_META[kfGraphProp];
                            const pts = activeV1.keyframes?.[kfGraphProp] ?? [];
                            const normX = (t: number) =>
                              8 +
                              (Math.max(0, Math.min(activeV1.duration, t)) /
                                Math.max(0.1, activeV1.duration)) *
                                208;
                            const normY = (v: number) =>
                              74 -
                              ((Math.max(meta.min, Math.min(meta.max, v)) - meta.min) /
                                Math.max(0.01, meta.max - meta.min)) *
                                62;
                            const pathD =
                              pts.length >= 2
                                ? pts
                                    .map(
                                      (pt, idx) =>
                                        `${idx === 0 ? 'M' : 'L'} ${normX(pt.time).toFixed(1)} ${normY(pt.value).toFixed(1)}`,
                                    )
                                    .join(' ')
                                : '';
                            return (
                              <svg viewBox="0 0 224 84" className="cut-speed-ramp-svg">
                                <line
                                  x1="8"
                                  y1="42"
                                  x2="216"
                                  y2="42"
                                  stroke="rgba(148,163,184,0.22)"
                                  strokeDasharray="3 3"
                                />
                                <line
                                  x1={normX(activeLocalTime)}
                                  y1="6"
                                  x2={normX(activeLocalTime)}
                                  y2="78"
                                  stroke="rgba(250,204,21,0.75)"
                                  strokeWidth="1.2"
                                />
                                {pathD && (
                                  <path
                                    d={pathD}
                                    fill="none"
                                    stroke={meta.color}
                                    strokeWidth="2"
                                  />
                                )}
                                {pts.map((pt) => (
                                  <polygon
                                    key={pt.id}
                                    points={`${normX(pt.time)},${normY(pt.value) - 5} ${normX(pt.time) + 5},${normY(pt.value)} ${normX(pt.time)},${normY(pt.value) + 5} ${normX(pt.time) - 5},${normY(pt.value)}`}
                                    fill={meta.color}
                                    stroke="#0f172a"
                                    strokeWidth="1.2"
                                  />
                                ))}
                              </svg>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* 7. OPACITY & KEYFRAME GRAPH EDITOR */}
            {activeTab === 'opacity' && (
              <section className="inspector-section">
                {selectedO1 ? (
                  <>
                    <div className="vn-subcaption">O1 · {selectedO1.label}</div>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span>Opacity</span>
                        <span className="mono">{Math.round(selectedO1.opacity * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={selectedO1.opacity}
                        onChange={(e) =>
                          onPatchO1(selectedO1.id, { opacity: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span>Scale</span>
                        <span className="mono">{Math.round(selectedO1.scale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.05}
                        value={selectedO1.scale}
                        onChange={(e) =>
                          onPatchO1(selectedO1.id, { scale: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>
                  </>
                ) : activeV1 ? (
                  <>
                    <div className="vn-subcaption">V1 · {activeV1.name}</div>
                    <label className="control-row">
                      <span className="control-label-row">
                        <span className="cut-kf-lbl">
                          Opacity
                          <button
                            id="insp-kf-opacity"
                            type="button"
                            className={`cut-kf-diamond ${hasKeyframeNear(activeV1.keyframes?.opacity, activeLocalTime) ? 'lit' : ''}`}
                            title="Toggle Opacity keyframe at playhead (◆)"
                            onClick={(e) => {
                              e.preventDefault();
                              handleTogglePropKeyframe('opacity', activeV1.opacity);
                            }}
                          >
                            <Diamond size={10} />
                          </button>
                        </span>
                        <span className="mono">{Math.round(activeV1.opacity * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={activeV1.opacity}
                        onChange={(e) =>
                          onPatchV1(activeV1.id, { opacity: Number(e.target.value) })
                        }
                        className="range-input"
                      />
                    </label>
                    <div className="segmented-grid">
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Fade In</span>
                          <span className="mono">{activeV1.fadeIn.toFixed(1)}s</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(3, activeV1.duration / 2)}
                          step={0.1}
                          value={activeV1.fadeIn}
                          onChange={(e) =>
                            onPatchV1(activeV1.id, { fadeIn: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Fade Out</span>
                          <span className="mono">{activeV1.fadeOut.toFixed(1)}s</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(3, activeV1.duration / 2)}
                          step={0.1}
                          value={activeV1.fadeOut}
                          onChange={(e) =>
                            onPatchV1(activeV1.id, { fadeOut: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>

                    {/* Expandable Keyframe Graph / Curve Editor */}
                    <div className="cut-kf-graph-box" id="cut-kf-graph-editor">
                      <button
                        type="button"
                        className="cut-kf-graph-head"
                        onClick={() => setKfGraphOpen((v) => !v)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Diamond size={11} color="#facc15" />
                          Keyframe Graph Editor
                        </span>
                        <span className="mono" style={{ opacity: 0.7 }}>
                          {kfGraphOpen ? 'Hide' : 'Show'}
                        </span>
                      </button>

                      {kfGraphOpen && (
                        <div className="cut-kf-graph-body">
                          <div className="cut-kf-prop-pills">
                            {(
                              ['scale', 'posX', 'posY', 'rotation', 'opacity'] as AnimatableProp[]
                            ).map((prop) => {
                              const count = activeV1.keyframes?.[prop]?.length ?? 0;
                              return (
                                <button
                                  key={prop}
                                  type="button"
                                  className={`cut-micro-btn ${kfGraphProp === prop ? 'active' : ''}`}
                                  onClick={() => setKfGraphProp(prop)}
                                >
                                  {ANIMATABLE_PROP_META[prop].label}
                                  {count > 0 ? ` (${count})` : ''}
                                </button>
                              );
                            })}
                          </div>

                          <div className="cut-kf-easing-row">
                            <span style={{ fontSize: '0.66rem', opacity: 0.72 }}>Curve</span>
                            {(
                              [
                                ['linear', 'Linear'],
                                ['ease-in', 'Ease In'],
                                ['ease-out', 'Ease Out'],
                                ['bezier', 'Bezier'],
                              ] as [KeyframeEasing, string][]
                            ).map(([ease, label]) => (
                              <button
                                key={ease}
                                type="button"
                                className={`cut-micro-btn ${kfEasing === ease ? 'active' : ''}`}
                                onClick={() => setKfEasing(ease)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          {(() => {
                            const meta = ANIMATABLE_PROP_META[kfGraphProp];
                            const pts = activeV1.keyframes?.[kfGraphProp] ?? [];
                            const normX = (t: number) =>
                              8 +
                              (Math.max(0, Math.min(activeV1.duration, t)) /
                                Math.max(0.1, activeV1.duration)) *
                                208;
                            const normY = (v: number) =>
                              74 -
                              ((Math.max(meta.min, Math.min(meta.max, v)) - meta.min) /
                                Math.max(0.01, meta.max - meta.min)) *
                                62;
                            const pathD =
                              pts.length >= 2
                                ? pts
                                    .map(
                                      (pt, idx) =>
                                        `${idx === 0 ? 'M' : 'L'} ${normX(pt.time).toFixed(1)} ${normY(pt.value).toFixed(1)}`,
                                    )
                                    .join(' ')
                                : '';
                            return (
                              <svg viewBox="0 0 224 84" className="cut-speed-ramp-svg">
                                <line
                                  x1="8"
                                  y1="42"
                                  x2="216"
                                  y2="42"
                                  stroke="rgba(148,163,184,0.22)"
                                  strokeDasharray="3 3"
                                />
                                <line
                                  x1={normX(activeLocalTime)}
                                  y1="6"
                                  x2={normX(activeLocalTime)}
                                  y2="78"
                                  stroke="rgba(250,204,21,0.75)"
                                  strokeWidth="1.2"
                                />
                                {pathD && (
                                  <path
                                    d={pathD}
                                    fill="none"
                                    stroke={meta.color}
                                    strokeWidth="2"
                                  />
                                )}
                                {pts.map((pt) => (
                                  <polygon
                                    key={pt.id}
                                    points={`${normX(pt.time)},${normY(pt.value) - 5} ${normX(pt.time) + 5},${normY(pt.value)} ${normX(pt.time)},${normY(pt.value) + 5} ${normX(pt.time) - 5},${normY(pt.value)}`}
                                    fill={meta.color}
                                    stroke="#0f172a"
                                    strokeWidth="1.2"
                                  />
                                ))}
                              </svg>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                    <label className="vn-check-row">
                      <input
                        type="checkbox"
                        checked={Boolean(activeV1.keyframeZoom)}
                        onChange={(e) =>
                          onPatchV1(
                            activeV1.id,
                            { keyframeZoom: e.target.checked },
                            true,
                          )
                        }
                      />
                      <span>Ken Burns Smooth Zoom Keyframe</span>
                    </label>
                  </>
                ) : (
                  <div className="cut-bin-empty">
                    Select a V1 or O1 clip to edit opacity and fades.
                  </div>
                )}
              </section>
            )}

            {/* 8. TITLE / TEXT & OVERLAY */}
            {activeTab === 'text' && (
              <section className="inspector-section">
                {selectedT1 ? (
                  <>
                    <label className="control-row">
                      <span className="control-label-row">Headline</span>
                      <input
                        id="cut-t1-text-input"
                        type="text"
                        dir={selectedT1.textDirection ?? 'auto'}
                        className="cut-nle-input"
                        value={selectedT1.text}
                        onChange={(e) =>
                          onPatchT1(selectedT1.id, { text: e.target.value })
                        }
                      />
                    </label>
                    <label className="control-row">
                      <span className="control-label-row">Subtitle</span>
                      <input
                        type="text"
                        dir={selectedT1.textDirection ?? 'auto'}
                        className="cut-nle-input"
                        value={selectedT1.subtitle ?? ''}
                        onChange={(e) =>
                          onPatchT1(selectedT1.id, { subtitle: e.target.value })
                        }
                      />
                    </label>
                    <div className="control-row">
                      <span className="control-label-row">Font Family</span>
                      <FontPicker
                        id="cut-t1-font-picker"
                        compact
                        align="right"
                        value={
                          selectedT1.fontFamily ||
                          'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
                        }
                        brandFonts={activeBrandKit.fonts}
                        ariaLabel="Title font family"
                        onChange={(cssFamily, displayName, meta) => {
                          onPatchT1(selectedT1.id, {
                            fontFamily: cssFamily,
                            ...(meta?.rtl ? { textDirection: 'rtl' } : {}),
                          });
                          onStatus(`Applied font "${displayName}".`);
                        }}
                      />
                    </div>

                    <div className="cut-title-style-grid">
                      {titlePresets.map((preset) => (
                        <button
                          key={preset.id}
                          id={`insp-t1-preset-${preset.id}`}
                          type="button"
                          className="cut-title-style-chip"
                          title={preset.desc}
                          onClick={() => {
                            onPatchT1(selectedT1.id, {
                              color: preset.clip.color,
                              bgColor: preset.clip.bgColor,
                              pillBg: preset.clip.pillBg,
                              textShadow: preset.clip.textShadow,
                              fontSize: preset.clip.fontSize,
                              position: preset.clip.position,
                              posX: preset.clip.posX,
                              posY: preset.clip.posY,
                              opacity: preset.clip.opacity,
                            });
                            onStatus(`Applied "${preset.label}" style.`);
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 10, fontSize: '0.72rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <label className="vn-check-row">
                        <input
                          id="insp-t1-pill-bg"
                          type="checkbox"
                          checked={selectedT1.pillBg !== false}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { pillBg: e.target.checked })
                          }
                        />
                        <span>Bg Pill</span>
                      </label>
                      <label className="vn-check-row">
                        <input
                          id="insp-t1-shadow"
                          type="checkbox"
                          checked={selectedT1.textShadow !== false}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { textShadow: e.target.checked })
                          }
                        />
                        <span>Shadow</span>
                      </label>
                      <button
                        id="insp-t1-rtl"
                        type="button"
                        className={`rtl-dir-toggle-btn ${selectedT1.textDirection === 'rtl' ? 'active' : ''}`}
                        aria-pressed={selectedT1.textDirection === 'rtl'}
                        title={
                          selectedT1.textDirection === 'rtl'
                            ? 'Right-to-Left active (click for Auto)'
                            : 'Text direction: Auto (click for RTL / Arabic)'
                        }
                        onClick={() =>
                          onPatchT1(selectedT1.id, {
                            textDirection:
                              selectedT1.textDirection === 'rtl' ? 'auto' : 'rtl',
                          })
                        }
                      >
                        RTL
                      </button>
                    </div>

                    {/* Pinned Brand Kit Colors */}
                    <div className="cut-brand-swatches-bar">
                      <span style={{ fontSize: '0.66rem', opacity: 0.72 }}>Brand</span>
                      {[
                        activeBrandKit.primaryColor,
                        activeBrandKit.accentColor,
                        activeBrandKit.secondaryColor,
                        '#ffffff',
                        '#facc15',
                      ].map((hex, i) => (
                        <button
                          key={`${hex}-${i}`}
                          type="button"
                          title={`Apply ${hex}`}
                          onClick={() => onPatchT1(selectedT1.id, { color: hex })}
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 5,
                            background: hex,
                            border:
                              selectedT1.color.toLowerCase() === hex.toLowerCase()
                                ? '2px solid #38bdf8'
                                : '1px solid rgba(148,163,184,0.4)',
                            cursor: 'pointer',
                          }}
                        />
                      ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem' }}>
                        <span>Ink</span>
                        <input
                          type="color"
                          value={selectedT1.color}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { color: e.target.value })
                          }
                        />
                      </label>
                      <label className="control-row" style={{ flex: 1 }}>
                        <span className="control-label-row">
                          <span>Size</span>
                          <span className="mono">{selectedT1.fontSize}px</span>
                        </span>
                        <input
                          type="range"
                          min={14}
                          max={72}
                          value={selectedT1.fontSize}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { fontSize: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>

                    {/* Stroke, Letter Spacing & Line Height */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem' }}>
                        <span>Stroke</span>
                        <input
                          type="color"
                          value={selectedT1.strokeColor ?? '#020617'}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { strokeColor: e.target.value })
                          }
                        />
                      </label>
                      <label className="control-row" style={{ flex: 1 }}>
                        <span className="control-label-row">
                          <span>Width</span>
                          <span className="mono">{selectedT1.strokeWidth ?? 0}px</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={6}
                          step={0.5}
                          value={selectedT1.strokeWidth ?? 0}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { strokeWidth: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>

                    <div className="segmented-grid">
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Tracking</span>
                          <span className="mono">{selectedT1.letterSpacing ?? 0}px</span>
                        </span>
                        <input
                          type="range"
                          min={-2}
                          max={10}
                          step={0.5}
                          value={selectedT1.letterSpacing ?? 0}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { letterSpacing: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Line H</span>
                          <span className="mono">{(selectedT1.lineHeight ?? 1.2).toFixed(1)}</span>
                        </span>
                        <input
                          type="range"
                          min={0.9}
                          max={1.9}
                          step={0.1}
                          value={selectedT1.lineHeight ?? 1.2}
                          onChange={(e) =>
                            onPatchT1(selectedT1.id, { lineHeight: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>

                    {/* Title Intro / Outro Animations */}
                    <div className="control-row">
                      <span className="control-label-row">Animation</span>
                      <div className="cut-speed-ramp-presets">
                        {(
                          [
                            ['none', 'None'],
                            ['fade', 'Fade'],
                            ['pop', 'Pop'],
                            ['slide', 'Slide'],
                            ['typewriter', 'Typewriter'],
                            ['glitch', 'Glitch'],
                          ] as [TitleAnimationId, string][]
                        ).map(([animId, label]) => (
                          <button
                            key={animId}
                            id={`insp-t1-anim-${animId}`}
                            type="button"
                            className={`cut-micro-btn ${(selectedT1.animation ?? 'none') === animId ? 'active' : ''}`}
                            onClick={() =>
                              onPatchT1(selectedT1.id, { animation: animId })
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : selectedO1 ? (
                  <>
                    <div className="vn-subcaption">Overlay Element · O1</div>
                    <label className="control-row">
                      <span className="control-label-row">Label</span>
                      <input
                        type="text"
                        className="cut-nle-input"
                        value={selectedO1.label}
                        onChange={(e) =>
                          onPatchO1(selectedO1.id, { label: e.target.value })
                        }
                      />
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem' }}>
                        <span>Accent</span>
                        <input
                          type="color"
                          value={selectedO1.accentColor}
                          onChange={(e) =>
                            onPatchO1(selectedO1.id, { accentColor: e.target.value })
                          }
                        />
                      </label>
                      <label className="control-row" style={{ flex: 1 }}>
                        <span className="control-label-row">
                          <span>Scale</span>
                          <span className="mono">{Math.round(selectedO1.scale * 100)}%</span>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={2}
                          step={0.05}
                          value={selectedO1.scale}
                          onChange={(e) =>
                            onPatchO1(selectedO1.id, { scale: Number(e.target.value) })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="cut-bin-empty">
                    Select a T1 Title or O1 Overlay clip to edit text, presets, and styling.
                  </div>
                )}
              </section>
            )}
          </div>
        </aside>
      )}

      {/* Far-Right Slim Vertical Icon Rail (Always visible to switch or expand Inspector!) */}
      <nav className="vn-inspector-rail" aria-label="Inspector Tools">
        <button
          id="vn-rail-collapse-btn"
          type="button"
          className="vn-rail-btn collapse"
          title={collapsed ? 'Expand Inspector drawer' : 'Collapse Inspector drawer'}
          onClick={onToggleCollapse}
        >
          {collapsed ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
        </button>

        <div className="vn-rail-divider" />

        {RAIL_ITEMS.map(({ id, label, Icon }) => {
          const active = !collapsed && activeTab === id;
          return (
            <button
              key={id}
              id={`vn-rail-${id}`}
              type="button"
              className={`vn-rail-btn ${active ? 'active' : ''}`}
              title={label}
              aria-label={label}
              onClick={() => {
                if (collapsed) {
                  onChangeTab(id);
                  onToggleCollapse();
                } else {
                  onChangeTab(id);
                }
              }}
            >
              <Icon size={15} />
            </button>
          );
        })}
      </nav>
    </div>
  );
}
