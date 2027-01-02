import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Film,
  Flame,
  Gauge,
  Grid,
  Layers,
  Mic,
  PanelLeft,
  Search,
  Sliders,
  Sparkles,
  Star,
  Type,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  RESOLVE_EFFECT_CATALOG,
  RESOLVE_FILTER_PRESETS,
  RESOLVE_TITLE_PRESETS,
  RESOLVE_TRANSITION_CATALOG,
} from './libraryCatalog';
import {
  AUDIO_FX_CATALOG,
  setActiveCutDragPayload,
  writeCutDragPayload,
  type AudioFxPresetMeta,
  type CutDragPayload,
} from './cutDragDrop';
import type {
  AudioClip,
  ClipColorGrade,
  OverlayClip,
  TextClip,
  TransitionKind,
  VideoClip,
  VideoEffectId,
} from './types';

export type EffectsTreeCategory =
  | 'toolbox-video-transitions'
  | 'toolbox-audio-transitions'
  | 'toolbox-titles'
  | 'toolbox-generators'
  | 'toolbox-effects'
  | 'visual-fx-filters'
  | 'visual-fx-transitions'
  | 'audio-fx-all'
  | 'audio-fx-dynamics'
  | 'audio-fx-voice'
  | 'user-presets'
  | 'favorites';

export interface AudioTransitionItem {
  id: string;
  name: string;
  desc: string;
  patch: { fadeIn?: number; fadeOut?: number };
}

export interface SpeedPresetItem {
  id: string;
  name: string;
  speed: number;
  tag: string;
}

export interface EffectsLibraryPanelProps {
  gradingTargetV1: VideoClip | null;
  selectedAudioClip: AudioClip | null;
  audioTransitions: AudioTransitionItem[];
  speedPresets: SpeedPresetItem[];
  requestedCategory?: { category: EffectsTreeCategory; nonce: number } | null;
  onCollapsePanel: () => void;
  onToggleEffect: (effectId: VideoEffectId) => void;
  onApplyTransition: (kind: TransitionKind, duration: number) => void;
  onApplyAudioTransition: (patch: { fadeIn?: number; fadeOut?: number }, label: string) => void;
  onApplyAudioFx: (preset: AudioFxPresetMeta) => void;
  onApplyFilter: (grade: Partial<ClipColorGrade>, label: string) => void;
  onApplySpeedPreset: (speed: number, label: string) => void;
  onAddTitlePreset?: (clip: Omit<TextClip, 'id' | 'track' | 'start'>, label?: string) => void;
  onAddOverlayPreset?: (preset: Partial<Omit<OverlayClip, 'id' | 'track' | 'start'>>) => void;
}

interface EffectCardEntry {
  uid: string;
  label: string;
  subtitle?: string;
  section: string;
  swatch?: string;
  iconKind:
    | 'effect'
    | 'blur'
    | 'glitch'
    | 'lens'
    | 'overlay'
    | 'transition'
    | 'audio-tr'
    | 'audio-fx'
    | 'voice'
    | 'title'
    | 'generator'
    | 'filter'
    | 'speed';
  isActive?: boolean;
  dragPayload?: CutDragPayload;
  onClick: () => void;
}

const FAVORITES_STORAGE_KEY = 'gleedwave.cut.effects.favorites.v1';

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return ['effect:glow-halation', 'effect:glitch', 'audio-fx:audio-noise-cleanup'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return ['effect:glow-halation', 'effect:glitch', 'audio-fx:audio-noise-cleanup'];
  }
}

function renderCardThumbIcon(kind: EffectCardEntry['iconKind']) {
  switch (kind) {
    case 'blur':
      return <Sparkles size={14} />;
    case 'glitch':
      return <Zap size={14} />;
    case 'lens':
      return <Film size={14} />;
    case 'overlay':
      return <Layers size={14} />;
    case 'transition':
      return <Wand2 size={14} />;
    case 'audio-tr':
      return <Volume2 size={14} />;
    case 'audio-fx':
      return <AudioWaveform size={14} />;
    case 'voice':
      return <Mic size={14} />;
    case 'title':
      return <Type size={14} />;
    case 'generator':
      return <Grid size={14} />;
    case 'filter':
      return <Flame size={14} />;
    case 'speed':
      return <Gauge size={14} />;
    default:
      return <Sliders size={14} />;
  }
}

const GENERATOR_PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  swatch: string;
  effectId?: VideoEffectId;
  overlay?: Partial<Omit<OverlayClip, 'id' | 'track' | 'start'>>;
}> = [
  {
    id: 'gen-adjustment-clip',
    label: 'Adjustment Clip',
    desc: 'Master editorial contrast & polish pass',
    swatch: 'linear-gradient(135deg, #3b82f6 0%, #1e293b 100%)',
    effectId: 'adjustment-clip',
  },
  {
    id: 'gen-letterbox',
    label: 'Cinema Letterbox 2.39:1',
    desc: 'Anamorphic widescreen cinema bars',
    swatch: 'linear-gradient(180deg, #09090b 24%, #3f3f46 24% 76%, #09090b 76%)',
    effectId: 'letterbox-239',
  },
  {
    id: 'gen-rec-badge',
    label: 'REC Camera Overlay',
    desc: 'Live viewfinder REC indicator badge',
    swatch: 'linear-gradient(135deg, #991b1b, #18181b)',
    overlay: {
      duration: 4,
      label: '● REC',
      scale: 1,
    },
  },
  {
    id: 'gen-chapter-pill',
    label: 'Chapter Marker Pill',
    desc: 'Minimal broadcast chapter tag',
    swatch: 'linear-gradient(135deg, #0284c7, #18181b)',
    overlay: {
      duration: 4,
      label: 'CHAPTER 01',
      scale: 1,
    },
  },
];

const STANDARD_RESOLVE_TITLES: Array<{
  id: string;
  label: string;
  thumbLabel: string;
  desc: string;
  clip: Omit<TextClip, 'id' | 'track' | 'start'>;
}> = [
  {
    id: 'std-left-lower-third',
    label: 'Left Lower Third',
    thumbLabel: 'Sample',
    desc: 'Clean left-aligned lower third callout',
    clip: {
      text: 'Left Lower Third',
      duration: 5,
      fontFamily: 'Inter, sans-serif',
      fontSize: 40,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      position: 'bottom',
      posX: 24,
      posY: 82,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      align: 'left',
      animation: 'slide',
    },
  },
  {
    id: 'std-middle-lower-third',
    label: 'Middle Lower Third',
    thumbLabel: 'Sample',
    desc: 'Centered lower third speaker title',
    clip: {
      text: 'Middle Lower Third',
      duration: 5,
      fontFamily: 'Inter, sans-serif',
      fontSize: 40,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      position: 'bottom',
      posX: 50,
      posY: 84,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      align: 'center',
      animation: 'fade',
    },
  },
  {
    id: 'std-multitext',
    label: 'MultiText',
    thumbLabel: 'Text 1\nText 2',
    desc: 'Stacked multi-line editorial title block',
    clip: {
      text: 'Text 1\nText 2',
      duration: 5,
      fontFamily: 'Space Grotesk, sans-serif',
      fontSize: 48,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: 'transparent',
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.2,
      fadeOut: 0.2,
      align: 'center',
      animation: 'pop',
    },
  },
  {
    id: 'std-right-lower-third',
    label: 'Right Lower Third',
    thumbLabel: 'Sample',
    desc: 'Right-aligned lower third name strap',
    clip: {
      text: 'Right Lower Third',
      duration: 5,
      fontFamily: 'Inter, sans-serif',
      fontSize: 40,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      position: 'bottom',
      posX: 76,
      posY: 82,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      align: 'right',
      animation: 'slide',
    },
  },
  {
    id: 'std-scroll',
    label: 'Scroll',
    thumbLabel: 'Scroll',
    desc: 'Rolling end-credits scroll title',
    clip: {
      text: 'Directed by Gleedwave\nEdited in Gleedwave Cut\nColor Graded in 16-bit',
      duration: 8,
      fontFamily: 'Inter, sans-serif',
      fontSize: 34,
      fontWeight: 600,
      color: '#f4f4f5',
      bgColor: 'transparent',
      position: 'center',
      posX: 50,
      posY: 55,
      opacity: 1,
      fadeIn: 0.3,
      fadeOut: 0.3,
      align: 'center',
      animation: 'slide',
    },
  },
  {
    id: 'std-basic-text',
    label: 'Text',
    thumbLabel: 'Basic Title',
    desc: 'Basic Title overlay',
    clip: {
      text: 'Basic Title',
      duration: 5,
      fontFamily: 'Inter, sans-serif',
      fontSize: 56,
      fontWeight: 700,
      color: '#ffffff',
      bgColor: 'transparent',
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.2,
      fadeOut: 0.2,
      align: 'center',
      animation: 'fade',
    },
  },
  {
    id: 'std-text-plus',
    label: 'Text+',
    thumbLabel: 'Custom Title',
    desc: 'Custom Fusion-style Text+ title',
    clip: {
      text: 'SAMPLE',
      duration: 5,
      fontFamily: 'Space Grotesk, sans-serif',
      fontSize: 64,
      fontWeight: 800,
      color: '#ffffff',
      bgColor: 'transparent',
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.2,
      fadeOut: 0.2,
      align: 'center',
      animation: 'pop',
    },
  },
];

export const EffectsLibraryPanel: React.FC<EffectsLibraryPanelProps> = ({
  gradingTargetV1,
  selectedAudioClip,
  audioTransitions,
  speedPresets,
  requestedCategory = null,
  onCollapsePanel,
  onToggleEffect,
  onApplyTransition,
  onApplyAudioTransition,
  onApplyAudioFx,
  onApplyFilter,
  onApplySpeedPreset,
  onAddTitlePreset,
  onAddOverlayPreset,
}) => {
  const [activeCategory, setActiveCategory] = useState<EffectsTreeCategory>(
    requestedCategory?.category ?? 'toolbox-effects',
  );
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    toolbox: true,
    visualFx: true,
    audioFx: true,
  });
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());

  useEffect(() => {
    if (requestedCategory) {
      setActiveCategory(requestedCategory.category);
      setQuery('');
    }
  }, [requestedCategory]);

  const toggleFavorite = (uid: string) => {
    setFavorites((prev) => {
      const next = prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const normalizedQuery = query.trim().toLowerCase();

  // Build full catalog of cards across all categories
  const allEntries = useMemo(() => {
    const activeVideoFxIds = new Set(
      (gradingTargetV1?.effects ?? []).filter((e) => e.enabled).map((e) => e.id),
    );
    const activeAudioFxIds = new Set(
      (selectedAudioClip?.audioEffects ?? []).filter((e) => e.enabled).map((e) => e.id),
    );

    const videoEffects: EffectCardEntry[] = RESOLVE_EFFECT_CATALOG.map((fx) => {
      const section =
        fx.id === 'adjustment-clip'
          ? 'Effects'
          : fx.category === 'Blur & Glow'
            ? 'Blur & Glow FX'
            : fx.category === 'Stylize'
              ? 'Motion & Glitch FX'
              : fx.category === 'Transform / Lens'
                ? 'Lens & Motion FX'
                : 'Overlays & Matte FX';
      const iconKind: EffectCardEntry['iconKind'] =
        fx.category === 'Blur & Glow'
          ? 'blur'
          : fx.category === 'Stylize'
            ? 'glitch'
            : fx.category === 'Transform / Lens'
              ? 'lens'
              : 'overlay';
      return {
        uid: `effect:${fx.id}`,
        label: fx.label,
        subtitle: fx.desc,
        section,
        swatch: fx.swatch,
        iconKind,
        isActive: activeVideoFxIds.has(fx.id),
        dragPayload: {
          kind: 'effect',
          id: fx.id,
          label: fx.label,
          category: fx.category,
          defaultParams: { intensity: fx.defaultIntensity },
        },
        onClick: () => onToggleEffect(fx.id),
      };
    });

    const videoTransitions: EffectCardEntry[] = RESOLVE_TRANSITION_CATALOG.map((tr) => {
      const isDissolve = tr.kind.includes('dissolve') || tr.kind.includes('dip');
      const section = isDissolve ? 'Dissolve Transitions' : 'Motion & Stylized Transitions';
      return {
        uid: `transition:${tr.kind}`,
        label: tr.label,
        subtitle: `${tr.duration}s · ${tr.desc}`,
        section,
        swatch: isDissolve
          ? 'linear-gradient(135deg, #334155, #0f172a)'
          : 'linear-gradient(135deg, #1d4ed8, #0f172a)',
        iconKind: 'transition',
        isActive: gradingTargetV1?.transitionIn === tr.kind,
        dragPayload: {
          kind: 'transition',
          id: tr.kind,
          label: tr.label,
          category: section,
          defaultParams: { duration: tr.duration },
        },
        onClick: () => onApplyTransition(tr.kind, tr.duration),
      };
    });

    const audioTransitionCards: EffectCardEntry[] = audioTransitions.map((at) => ({
      uid: `audio-tr:${at.id}`,
      label: at.name,
      subtitle: at.desc,
      section: 'Audio Transitions',
      swatch: 'linear-gradient(135deg, #166534, #0f172a)',
      iconKind: 'audio-tr',
      dragPayload: {
        kind: 'audio-transition',
        id: at.id,
        label: at.name,
        category: 'Audio Transitions',
        defaultParams: at.patch,
      },
      onClick: () => onApplyAudioTransition(at.patch, at.name),
    }));

    const audioFxCards: EffectCardEntry[] = AUDIO_FX_CATALOG.map((afx) => ({
      uid: `audio-fx:${afx.id}`,
      label: afx.label,
      subtitle: afx.desc,
      section: afx.category,
      swatch:
        afx.category === 'Dynamics & EQ'
          ? 'linear-gradient(135deg, #15803d, #052e16)'
          : 'linear-gradient(135deg, #0f766e, #042f2e)',
      iconKind: afx.category === 'Voice & Cleanup' ? 'voice' : 'audio-fx',
      isActive:
        activeAudioFxIds.has(afx.id) ||
        (afx.id === 'audio-compressor' && Boolean(selectedAudioClip?.compressor)) ||
        (afx.id === 'audio-noise-cleanup' && Boolean(selectedAudioClip?.noiseReduction)) ||
        (afx.voiceEffect !== undefined && selectedAudioClip?.voiceEffect === afx.voiceEffect),
      dragPayload: {
        kind: 'audio-effect',
        id: afx.id,
        label: afx.label,
        category: afx.category,
        defaultParams: {
          clipPatch: afx.clipPatch,
          channelPatch: afx.channelPatch,
        },
      },
      onClick: () => onApplyAudioFx(afx),
    }));

    const filterCards: EffectCardEntry[] = RESOLVE_FILTER_PRESETS.map((flt) => ({
      uid: `filter:${flt.id}`,
      label: flt.label,
      subtitle: flt.desc,
      section: 'Color FX Filters',
      swatch: `linear-gradient(135deg, ${flt.swatch[0]}, ${flt.swatch[1]}, ${flt.swatch[2]})`,
      iconKind: 'filter',
      dragPayload: {
        kind: 'filter',
        id: flt.id,
        label: flt.label,
        category: 'Color FX',
        defaultParams: { grade: flt.grade },
      },
      onClick: () => onApplyFilter(flt.grade, flt.label),
    }));

    const standardTitleCards: EffectCardEntry[] = STANDARD_RESOLVE_TITLES.map((t) => ({
      uid: `title:${t.id}`,
      label: t.label,
      subtitle: t.desc,
      section: 'Titles',
      swatch: 'linear-gradient(180deg, #0b0b0d, #111114)',
      iconKind: 'title',
      dragPayload: {
        kind: 'title',
        id: t.id,
        label: t.label,
        category: 'Titles',
        clip: t.clip,
      },
      onClick: () => onAddTitlePreset?.(t.clip, t.label),
    }));

    const fusionTitleCards: EffectCardEntry[] = RESOLVE_TITLE_PRESETS.map((t) => ({
      uid: `title:${t.id}`,
      label: t.label,
      subtitle: `${t.category} · ${t.desc}`,
      section: 'Fusion Titles',
      swatch: 'linear-gradient(135deg, #18181b, #09090b)',
      iconKind: 'title',
      dragPayload: {
        kind: 'title',
        id: t.id,
        label: t.label,
        category: 'Fusion Titles',
        clip: t.clip,
      },
      onClick: () => onAddTitlePreset?.(t.clip, t.label),
    }));

    const titleCards: EffectCardEntry[] = [...standardTitleCards, ...fusionTitleCards];

    const generatorCards: EffectCardEntry[] = GENERATOR_PRESETS.map((g) => ({
      uid: `generator:${g.id}`,
      label: g.label,
      subtitle: g.desc,
      section: 'Generators',
      swatch: g.swatch,
      iconKind: 'generator',
      isActive: g.effectId ? activeVideoFxIds.has(g.effectId) : false,
      dragPayload: g.effectId
        ? {
            kind: 'effect',
            id: g.effectId,
            label: g.label,
            category: 'Generators',
            defaultParams: { intensity: 100 },
          }
        : undefined,
      onClick: () => {
        if (g.effectId) onToggleEffect(g.effectId);
        else if (g.overlay) onAddOverlayPreset?.(g.overlay);
      },
    }));

    const presetCards: EffectCardEntry[] = speedPresets.map((sp) => {
      const isConstant =
        !gradingTargetV1?.speedRampPreset || gradingTargetV1.speedRampPreset === 'constant';
      const isActive = Boolean(
        gradingTargetV1 && isConstant && Math.abs(gradingTargetV1.speed - sp.speed) < 0.01,
      );
      return {
        uid: `speed:${sp.id}`,
        label: sp.name,
        subtitle: `Retime ${sp.tag}`,
        section: 'Speed / Retime Presets',
        swatch: 'linear-gradient(135deg, #3f3f46, #18181b)',
        iconKind: 'speed',
        isActive,
        onClick: () => onApplySpeedPreset(sp.speed, sp.name),
      };
    });

    return {
      videoEffects,
      videoTransitions,
      audioTransitionCards,
      audioFxCards,
      filterCards,
      titleCards,
      generatorCards,
      presetCards,
      flat: [
        ...videoEffects,
        ...videoTransitions,
        ...audioTransitionCards,
        ...audioFxCards,
        ...filterCards,
        ...titleCards,
        ...generatorCards,
        ...presetCards,
      ],
    };
  }, [
    gradingTargetV1,
    selectedAudioClip,
    audioTransitions,
    speedPresets,
    onToggleEffect,
    onApplyTransition,
    onApplyAudioTransition,
    onApplyAudioFx,
    onApplyFilter,
    onApplySpeedPreset,
    onAddTitlePreset,
    onAddOverlayPreset,
  ]);

  const visibleEntries = useMemo(() => {
    let base: EffectCardEntry[];
    if (normalizedQuery) {
      // Search across all categories in real time
      base = allEntries.flat.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.section.toLowerCase().includes(normalizedQuery) ||
          (item.subtitle?.toLowerCase().includes(normalizedQuery) ?? false),
      );
    } else {
      switch (activeCategory) {
        case 'toolbox-video-transitions':
        case 'visual-fx-transitions':
          base = allEntries.videoTransitions;
          break;
        case 'toolbox-audio-transitions':
          base = allEntries.audioTransitionCards;
          break;
        case 'toolbox-titles':
          base = allEntries.titleCards;
          break;
        case 'toolbox-generators':
          base = allEntries.generatorCards;
          break;
        case 'visual-fx-filters':
          base = allEntries.filterCards;
          break;
        case 'audio-fx-all':
          base = allEntries.audioFxCards;
          break;
        case 'audio-fx-dynamics':
          base = allEntries.audioFxCards.filter((c) => c.section === 'Dynamics & EQ');
          break;
        case 'audio-fx-voice':
          base = allEntries.audioFxCards.filter((c) => c.section === 'Voice & Cleanup');
          break;
        case 'user-presets':
          base = allEntries.presetCards;
          break;
        case 'favorites':
          base = allEntries.flat.filter((c) => favorites.includes(c.uid));
          break;
        case 'toolbox-effects':
        default:
          base = allEntries.videoEffects;
          break;
      }
    }

    // Group into ordered sections
    const map = new Map<string, EffectCardEntry[]>();
    for (const item of base) {
      const list = map.get(item.section);
      if (list) list.push(item);
      else map.set(item.section, [item]);
    }
    return Array.from(map.entries());
  }, [activeCategory, allEntries, favorites, normalizedQuery]);

  const categoryMatchesQuery = (label: string) =>
    !normalizedQuery || label.toLowerCase().includes(normalizedQuery);

  return (
    <div className="cut-fx-library" data-testid="effects-library-panel">
      {/* Top Header Bar */}
      <div className="cut-fx-topbar">
        <div className="cut-fx-topbar-left">
          <button
            type="button"
            className={`cut-fx-icon-btn ${!treeCollapsed ? 'active' : ''}`}
            title={treeCollapsed ? 'Show Categories' : 'Hide Categories'}
            aria-label="Toggle Effects Category Tree"
            onClick={() => setTreeCollapsed((v) => !v)}
          >
            <PanelLeft size={13} />
          </button>
          <span className="cut-fx-topbar-title">Effects</span>
        </div>

        <div className="cut-fx-topbar-right">
          {searchOpen && (
            <div className="cut-fx-search-box">
              <Search size={11} className="cut-fx-search-ico" />
              <input
                type="text"
                data-testid="effects-search-input"
                className="cut-fx-search-input"
                placeholder="Search effects, audio FX…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="cut-fx-search-clear"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            className={`cut-fx-icon-btn ${searchOpen ? 'active' : ''}`}
            title="Toggle Search"
            aria-label="Toggle Effects Search"
            onClick={() => setSearchOpen((v) => !v)}
          >
            <Search size={12} />
          </button>
          <button
            type="button"
            className="cut-fx-icon-btn"
            title="Collapse Panel"
            aria-label="Collapse Effects Panel"
            onClick={onCollapsePanel}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Two-Pane Body */}
      <div className="cut-fx-body">
        {/* Left Category Tree (~170px) */}
        {!treeCollapsed && (
          <aside className="cut-fx-tree" data-testid="effects-category-tree">
            <div className="cut-fx-tree-scroll">
              {/* Toolbox */}
              <div className="cut-fx-tree-group">
                <button
                  type="button"
                  className="cut-fx-tree-parent"
                  onClick={() => toggleGroup('toolbox')}
                >
                  {expandedGroups.toolbox ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  <span>Toolbox</span>
                </button>
                {expandedGroups.toolbox && (
                  <div className="cut-fx-tree-children">
                    {(
                      [
                        ['toolbox-video-transitions', 'Video Transitions'],
                        ['toolbox-audio-transitions', 'Audio Transitions'],
                        ['toolbox-titles', 'Titles'],
                        ['toolbox-generators', 'Generators'],
                        ['toolbox-effects', 'Effects'],
                      ] as const
                    )
                      .filter(([, label]) => categoryMatchesQuery(label))
                      .map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          data-testid={`fx-cat-${id}`}
                          className={`cut-fx-tree-item ${activeCategory === id && !normalizedQuery ? 'active' : ''}`}
                          onClick={() => {
                            setQuery('');
                            setActiveCategory(id);
                          }}
                        >
                          <ChevronRight size={10} className="cut-fx-tree-item-chev" />
                          <span>{label}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Visual FX */}
              <div className="cut-fx-tree-group">
                <button
                  type="button"
                  className="cut-fx-tree-parent"
                  onClick={() => toggleGroup('visualFx')}
                >
                  {expandedGroups.visualFx ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  <span>Visual FX</span>
                </button>
                {expandedGroups.visualFx && (
                  <div className="cut-fx-tree-children">
                    {(
                      [
                        ['visual-fx-filters', 'Filters'],
                        ['visual-fx-transitions', 'Transitions'],
                      ] as const
                    )
                      .filter(([, label]) => categoryMatchesQuery(label))
                      .map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          data-testid={`fx-cat-${id}`}
                          className={`cut-fx-tree-item ${activeCategory === id && !normalizedQuery ? 'active' : ''}`}
                          onClick={() => {
                            setQuery('');
                            setActiveCategory(id);
                          }}
                        >
                          <span className="cut-fx-tree-indent" />
                          <span>{label}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Audio FX */}
              <div className="cut-fx-tree-group">
                <button
                  type="button"
                  className="cut-fx-tree-parent"
                  onClick={() => toggleGroup('audioFx')}
                >
                  {expandedGroups.audioFx ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  <span>Audio FX</span>
                </button>
                {expandedGroups.audioFx && (
                  <div className="cut-fx-tree-children">
                    {(
                      [
                        ['audio-fx-all', 'All Audio FX'],
                        ['audio-fx-dynamics', 'Dynamics & EQ'],
                        ['audio-fx-voice', 'Voice & Cleanup'],
                      ] as const
                    )
                      .filter(([, label]) => categoryMatchesQuery(label))
                      .map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          data-testid={`fx-cat-${id}`}
                          className={`cut-fx-tree-item ${activeCategory === id && !normalizedQuery ? 'active' : ''}`}
                          onClick={() => {
                            setQuery('');
                            setActiveCategory(id);
                          }}
                        >
                          <span className="cut-fx-tree-indent" />
                          <span>{label}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* User Presets */}
              {categoryMatchesQuery('User Presets') && (
                <button
                  type="button"
                  data-testid="fx-cat-user-presets"
                  className={`cut-fx-tree-item root-level ${activeCategory === 'user-presets' && !normalizedQuery ? 'active' : ''}`}
                  onClick={() => {
                    setQuery('');
                    setActiveCategory('user-presets');
                  }}
                >
                  <span>User Presets</span>
                </button>
              )}
            </div>

            {/* Favorites pinned at bottom with separator */}
            <div className="cut-fx-tree-footer">
              <button
                type="button"
                data-testid="fx-cat-favorites"
                className={`cut-fx-tree-item root-level ${activeCategory === 'favorites' && !normalizedQuery ? 'active' : ''}`}
                onClick={() => {
                  setQuery('');
                  setActiveCategory('favorites');
                }}
              >
                <Star size={11} style={{ color: favorites.length > 0 ? '#f59e0b' : undefined }} />
                <span>Favorites</span>
                {favorites.length > 0 && (
                  <span className="cut-fx-tree-count">{favorites.length}</span>
                )}
              </button>
            </div>
          </aside>
        )}

        {/* Right Scrollable 2-Column Content Area */}
        <div className="cut-fx-content" data-testid="effects-card-grid">
          {visibleEntries.length === 0 ? (
            <div className="cut-fx-empty">
              <Activity size={18} style={{ opacity: 0.4 }} />
              <span>
                {normalizedQuery
                  ? `No effects match "${query}"`
                  : activeCategory === 'favorites'
                    ? 'Star any effect card to pin it to Favorites.'
                    : 'No items in this category.'}
              </span>
            </div>
          ) : (
            visibleEntries.map(([sectionName, cards]) => {
              const isCollapsed = Boolean(collapsedSections[sectionName]);
              return (
                <div key={sectionName} className="cut-fx-section">
                  <button
                    type="button"
                    className="cut-fx-section-head"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleSection(sectionName)}
                  >
                    <span>{sectionName}</span>
                    {isCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                  </button>

                  {!isCollapsed && (
                    <div className="cut-fx-grid">
                      {cards.map((card) => {
                        const isFav = favorites.includes(card.uid);
                        return (
                          <div
                            key={card.uid}
                            role="button"
                            tabIndex={0}
                            data-testid={`fx-card-${card.uid}`}
                            data-fx-draggable={card.dragPayload ? 'true' : 'false'}
                            draggable={Boolean(card.dragPayload)}
                            title={
                              card.dragPayload
                                ? `${card.label} — Drag onto a timeline clip or click to apply${card.subtitle ? ` (${card.subtitle})` : ''}`
                                : `${card.label}${card.subtitle ? ` — ${card.subtitle}` : ''}`
                            }
                            className={`cut-fx-card ${card.isActive ? 'active' : ''}`}
                            onDragStart={(e) => {
                              if (!card.dragPayload) return;
                              writeCutDragPayload(e.dataTransfer, card.dragPayload);
                              e.currentTarget.classList.add('dragging');
                            }}
                            onDragEnd={(e) => {
                              e.currentTarget.classList.remove('dragging');
                              setActiveCutDragPayload(null);
                            }}
                            onClick={card.onClick}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                card.onClick();
                              }
                            }}
                          >
                            <div
                              className="cut-fx-card-thumb"
                              style={
                                card.swatch
                                  ? { backgroundImage: card.swatch }
                                  : undefined
                              }
                            >
                              <span className="cut-fx-card-thumb-icon">
                                {renderCardThumbIcon(card.iconKind)}
                              </span>
                            </div>
                            <span className="cut-fx-card-name">{card.label}</span>
                            <button
                              type="button"
                              className={`cut-fx-card-fav ${isFav ? 'fav' : ''}`}
                              title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                              aria-label={isFav ? `Unfavorite ${card.label}` : `Favorite ${card.label}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(card.uid);
                              }}
                            >
                              <Star size={10} fill={isFav ? 'currentColor' : 'none'} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
