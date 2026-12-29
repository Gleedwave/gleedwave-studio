import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Frame,
  Film,
  Move,
  Repeat,
  Maximize2,
  Minimize2,
  Bell,
  Sparkles,
  ArrowUpRight,
  Crosshair,
  RotateCcw,
  Grid3x3,
  SplitSquareHorizontal,
} from 'lucide-react';
import {
  DEFAULT_CAPTION_STYLE,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  type AppliedVideoEffect,
  type AspectRatioPreset,
  type CaptionCue,
  type CaptionStyle,
  type ClipColorGrade,
  type ClipTransform,
  type MediaAsset,
  type OverlayClip,
  type ProxyQuality,
  type ReframeMode,
  type SplitScreenLayoutState,
  type TextClip,
  type VideoClip,
  type VideoEffectId,
  type ViewerZoomMode,
  computeFadeMultiplier,
  fmtMonitorTime,
  fmtTimecode,
} from './types';
import {
  SPLIT_SCREEN_TEMPLATE_BY_ID,
  polygonToCssClipPath,
  polygonToSvgPoints,
} from './splitScreenTemplates';
import { STOCK_4K_CLIPS } from './stock4kCatalog';
import type { CompositeLayer } from './compositing';
import { buildLiveGradeCss } from './colorUtils';
import { drawTextClip, ensureClipFontLoaded, measureTextClip, textScaleForWidth } from './textEngine';
import { evaluateClipMotionAtTime } from './keyframeEngine';

interface ProgramViewerProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  activeV1Clip: VideoClip | null;
  activeV1Asset: MediaAsset | null;
  /** Bottom→top non-V1 layers (video/text/overlay lanes) active at the playhead. */
  layers?: CompositeLayer[];
  mediaBinById?: Map<string, MediaAsset>;
  activeV2Clip?: VideoClip | null;
  activeV2Asset?: MediaAsset | null;
  v2Visible?: boolean;
  outgoingV1Clip?: VideoClip | null;
  outgoingV1Asset?: MediaAsset | null;
  activeT1Clips: TextClip[];
  activeO1Clips?: OverlayClip[];
  activeCaptions?: CaptionCue[];
  captionStyle?: CaptionStyle;
  brandAccentColor?: string;
  selectedT1Id?: string | null;
  selectedO1Id?: string | null;
  v1ClipsCount: number;
  v1Muted: boolean;
  playhead: number;
  totalDuration: number;
  shuttleRate: number; // 0 = paused, +1/+2/+4 forward, -1/-2/-4 reverse
  safeGuides: boolean;
  ruleOfThirds?: boolean;
  onToggleRuleOfThirds?: () => void;
  splitWipeEnabled?: boolean;
  splitWipePos?: number;
  onToggleSplitWipe?: () => void;
  onChangeSplitWipePos?: (pct: number) => void;
  splitScreenLayout?: SplitScreenLayoutState | null;
  onDropMediaIntoSplitSlot?: (slotIndex: number, payload: { assetId?: string; stockId?: string }) => void;
  onClickSplitSlot?: (slotIndex: number) => void;
  proxyQuality?: ProxyQuality;
  aspectRatio?: AspectRatioPreset;
  onChangeAspectRatio?: (ratio: AspectRatioPreset) => void;
  reframeMode?: ReframeMode;
  reframeFocusX?: number;
  reframeFocusY?: number;
  onChangeReframeMode?: (mode: ReframeMode) => void;
  onChangeReframeFocus?: (x: number, y: number) => void;
  loopPlayback?: boolean;
  onToggleLoop?: () => void;
  hideTransport?: boolean;
  viewerZoom?: ViewerZoomMode;
  onChangeViewerZoom?: (zoom: ViewerZoomMode) => void;
  viewerMode?: 'timeline' | 'source';
  onChangeViewerMode?: (mode: 'timeline' | 'source') => void;
  sourcePreviewAsset?: MediaAsset | null;
  onInsertSourceAsset?: (asset: MediaAsset) => void;
  hoverPreviewGrade?: ClipColorGrade | null;
  hoverPreviewEffect?: VideoEffectId | null;
  hoverPreviewLabel?: string | null;
  transformMode?: boolean;
  onToggleTransformMode?: () => void;
  onUpdateV1Transform?: (clipId: string, patch: Partial<ClipTransform>) => void;
  onMediaFrameReady?: () => void;
  onTogglePlay: () => void;
  onShuttle: (dir: -1 | 0 | 1) => void;
  onStepFrame: (deltaFrames: number) => void;
  onJump: (time: number) => void;
  onToggleSafeGuides: () => void;
  onDragTextOverlay: (clipId: string, posX: number, posY: number) => void;
  onResizeTextOverlay?: (clipId: string, fontSize: number) => void;
  onResizeTextBoxWidth?: (clipId: string, maxWidthPct: number) => void;
  onRotateTextOverlay?: (clipId: string, rotation: number) => void;
  onEditTextOverlay?: (clipId: string, text: string) => void;
  onSelectTextOverlay: (clipId: string) => void;
  onSelectOverlayElement?: (clipId: string) => void;
  onDragOverlayElement?: (clipId: string, posX: number, posY: number) => void;
  hdrEnabled?: boolean;
}

type CanvasInteraction =
  | {
      kind: 'title-move';
      clipId: string;
      startClientX: number;
      startClientY: number;
      origPosX: number;
      origPosY: number;
      moved: boolean;
    }
  | { kind: 'overlay-move'; clipId: string }
  | { kind: 'split-wipe' }
  | {
      kind: 'title-resize';
      clipId: string;
      centerX: number;
      centerY: number;
      startDist: number;
      origFontSize: number;
    }
  | {
      kind: 'title-edge-w';
      clipId: string;
      centerX: number;
      stageWidth: number;
    }
  | {
      kind: 'title-edge-h';
      clipId: string;
      centerY: number;
      startDy: number;
      origFontSize: number;
    }
  | { kind: 'title-rotate'; clipId: string; centerX: number; centerY: number }
  | {
      kind: 'v1-move';
      clipId: string;
      startClientX: number;
      startClientY: number;
      origPosX: number;
      origPosY: number;
    }
  | {
      kind: 'v1-scale';
      clipId: string;
      centerX: number;
      centerY: number;
      startDist: number;
      origScale: number;
    };

function aspectClassName(ratio: AspectRatioPreset): string {
  if (ratio === '9:16') return 'ratio-9x16';
  if (ratio === '1:1') return 'ratio-1x1';
  if (ratio === '4:5') return 'ratio-4x5';
  if (ratio === '21:9') return 'ratio-21x9';
  return 'ratio-16x9';
}

export function ProgramViewer({
  videoRef,
  imageRef,
  activeV1Clip,
  activeV1Asset,
  layers = [],
  mediaBinById,
  outgoingV1Clip = null,
  outgoingV1Asset = null,
  activeT1Clips = [],
  activeO1Clips = [],
  activeCaptions = [],
  hdrEnabled = false,
  captionStyle = DEFAULT_CAPTION_STYLE,
  brandAccentColor = '#38bdf8',
  selectedT1Id = null,
  selectedO1Id = null,
  v1ClipsCount,
  v1Muted,
  playhead,
  totalDuration,
  shuttleRate,
  safeGuides,
  ruleOfThirds = false,
  onToggleRuleOfThirds,
  splitWipeEnabled = false,
  splitWipePos = 50,
  onToggleSplitWipe,
  onChangeSplitWipePos,
  splitScreenLayout = null,
  onDropMediaIntoSplitSlot,
  onClickSplitSlot,
  proxyQuality = 'full',
  aspectRatio = '16:9',
  onChangeAspectRatio,
  reframeMode = 'fit',
  reframeFocusX = 50,
  reframeFocusY = 50,
  onChangeReframeMode,
  onChangeReframeFocus,
  loopPlayback = false,
  onToggleLoop,
  hideTransport = false,
  viewerZoom = 'fit',
  onChangeViewerZoom,
  viewerMode = 'timeline',
  onChangeViewerMode,
  sourcePreviewAsset = null,
  onInsertSourceAsset,
  hoverPreviewGrade = null,
  hoverPreviewEffect = null,
  hoverPreviewLabel = null,
  transformMode = false,
  onToggleTransformMode,
  onUpdateV1Transform,
  onMediaFrameReady,
  onTogglePlay,
  onShuttle,
  onStepFrame,
  onJump,
  onToggleSafeGuides,
  onDragTextOverlay,
  onResizeTextOverlay,
  onResizeTextBoxWidth,
  onRotateTextOverlay,
  onEditTextOverlay,
  onSelectTextOverlay,
  onSelectOverlayElement,
  onDragOverlayElement,
}: ProgramViewerProps) {
  const stageSectionRef = useRef<HTMLElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef<CanvasInteraction | null>(null);

  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reframePopoverOpen, setReframePopoverOpen] = useState(false);

  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [fontTick, setFontTick] = useState(0);
  const fontKey = activeT1Clips
    .map((c) => `${c.id}|${c.fontFamily ?? ''}|${c.fontWeight ?? 700}|${c.italic ? 1 : 0}|${c.text}`)
    .join('~');
  const t1ClipsRef = useRef(activeT1Clips);
  useEffect(() => {
    t1ClipsRef.current = activeT1Clips;
  });

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const update = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.all(t1ClipsRef.current.map((c) => ensureClipFontLoaded(c))).then(
      () => {
        if (alive) setFontTick((t) => t + 1);
      },
    );
    const onFonts = () => setFontTick((t) => t + 1);
    document.fonts?.addEventListener?.('loadingdone', onFonts);
    return () => {
      alive = false;
      document.fonts?.removeEventListener?.('loadingdone', onFonts);
    };
  }, [fontKey]);

  const isPlaying = shuttleRate !== 0;

  const handleToggleFullscreen = () => {
    const el = stageSectionRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    } else if (el.requestFullscreen) {
      void el
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen(false));
    }
  };

  // Compute live visual style: Keyframes + Transform + 16 Video Effects + HSL Qualifier + Color Grade + Hover Preview + 11 Transitions
  let mediaStyle: React.CSSProperties | undefined;
  let ungradedMediaStyle: React.CSSProperties | undefined;
  let outgoingStyle: React.CSSProperties | undefined;
  let outgoingSrc: string | null = null;
  let tintOverlay = 'transparent';
  let vignetteOpacity = 0;
  let grainOpacity = 0;
  let dipVeilColor = 'rgba(0, 0, 0, 0)';
  let activeTransitionLabel: string | null = null;
  let liveTransform: ClipTransform = activeV1Clip?.transform ?? DEFAULT_TRANSFORM;

  // Effect overlay flags
  let fxVhsOpacity = 0;
  let fxChromaticOpacity = 0;
  let fxRadialBlurOpacity = 0;
  let fxGlowOpacity = 0;
  let fxHalftoneOpacity = 0;
  let fxGlitchOpacity = 0;
  let fxLetterboxActive = false;
  let fxPixelateActive = false;
  let fxCameraShakeActive = false;
  let hslMaskActive = false;

  if (activeV1Clip) {
    const localTime = Math.max(0, playhead - activeV1Clip.start);
    const fade = computeFadeMultiplier(
      localTime,
      activeV1Clip.duration,
      activeV1Clip.fadeIn,
      activeV1Clip.fadeOut,
    );
    const evaluated = evaluateClipMotionAtTime(activeV1Clip, localTime);
    liveTransform = evaluated.transform;

    // Respect serial Color Nodes if present (Node 01 = Primaries, Node 02 = LUT/Look, Node 03 = Qualifier/FX)
    const nodes = activeV1Clip.colorNodes ?? [];
    const primariesEnabled = nodes.find((n) => n.kind === 'primaries')?.enabled ?? true;
    const fxNodeEnabled = nodes.find((n) => n.kind === 'fx')?.enabled ?? true;

    const baseGrade = hoverPreviewGrade
      ? hoverPreviewGrade
      : primariesEnabled
        ? activeV1Clip.color ?? DEFAULT_COLOR_GRADE
        : DEFAULT_COLOR_GRADE;

    const gradeCss = buildLiveGradeCss(baseGrade);
    tintOverlay = gradeCss.tintOverlay;
    vignetteOpacity = gradeCss.vignetteOpacity;
    grainOpacity = gradeCss.grainOpacity;

    // Combine clip's applied effects with active timeline effect clips and hover preview
    const combinedEffects: AppliedVideoEffect[] = (activeV1Clip.effects ?? []).filter(
      (e) => e.enabled && fxNodeEnabled,
    );
    for (const oClip of activeO1Clips) {
      if (oClip.kind === 'effect' && oClip.effectId) {
        if (!combinedEffects.some((e) => e.id === oClip.effectId)) {
          combinedEffects.push({ id: oClip.effectId, enabled: true, intensity: 60, speed: 1 });
        }
      }
    }
    if (hoverPreviewEffect && !combinedEffects.some((e) => e.id === hoverPreviewEffect)) {
      combinedEffects.push({ id: hoverPreviewEffect, enabled: true, intensity: 60, speed: 1 });
    }

    const fxFilters: string[] = [];
    if (hdrEnabled) {
      fxFilters.push('contrast(1.1) saturate(1.16) brightness(1.04)');
    }
    let fxMirrorX = 1;
    let fxKenBurnsScale = 1;
    let fxDropShadowScale = 1;

    for (const fx of combinedEffects) {
      const amt = Math.max(0, Math.min(1, fx.intensity / 100));
      const spd = Math.max(0.25, Math.min(3, fx.speed ?? 1));
      switch (fx.id) {
        case 'gaussian-blur':
          fxFilters.push(`blur(${(amt * 12).toFixed(1)}px)`);
          break;
        case 'directional-blur':
          fxFilters.push(`blur(${(amt * 7).toFixed(1)}px)`);
          break;
        case 'radial-zoom-blur':
          fxRadialBlurOpacity = Math.max(fxRadialBlurOpacity, amt);
          break;
        case 'glow-halation':
          fxGlowOpacity = Math.max(fxGlowOpacity, amt);
          fxFilters.push(`brightness(${(1 + amt * 0.14).toFixed(2)})`);
          break;
        case 'glitch':
          fxGlitchOpacity = Math.max(fxGlitchOpacity, amt);
          fxChromaticOpacity = Math.max(fxChromaticOpacity, amt * 0.85);
          fxFilters.push(`contrast(${(1 + amt * 0.24).toFixed(2)}) saturate(${(1 + amt * 0.22).toFixed(2)})`);
          break;
        case 'film-grain':
          grainOpacity = Math.max(grainOpacity, amt * 0.65);
          break;
        case 'chromatic-aberration':
          fxChromaticOpacity = Math.max(fxChromaticOpacity, amt);
          break;
        case 'split-rgb':
          fxChromaticOpacity = Math.max(fxChromaticOpacity, Math.min(1, amt * 1.25));
          fxFilters.push(`saturate(${(1 + amt * 0.35).toFixed(2)})`);
          break;
        case 'vhs-scanlines':
          fxVhsOpacity = Math.max(fxVhsOpacity, amt);
          fxFilters.push(`contrast(${(1 + amt * 0.16).toFixed(2)}) saturate(${(1 - amt * 0.12).toFixed(2)})`);
          break;
        case 'zoom-pulse': {
          const pulse = 0.5 + 0.5 * Math.sin(localTime * Math.PI * 2 * spd);
          fxKenBurnsScale *= 1 + pulse * amt * 0.18;
          break;
        }
        case 'halftone':
          fxHalftoneOpacity = Math.max(fxHalftoneOpacity, amt);
          fxFilters.push(`contrast(${(1 + amt * 0.38).toFixed(2)})`);
          break;
        case 'pixelate-mosaic':
          fxPixelateActive = true;
          fxFilters.push(`contrast(${(1 + amt * 0.25).toFixed(2)})`);
          break;
        case 'old-movie':
          grainOpacity = Math.max(grainOpacity, amt * 0.72);
          vignetteOpacity = Math.max(vignetteOpacity, amt * 0.75);
          fxFilters.push(`sepia(${(amt * 0.88).toFixed(2)}) contrast(${(1 + amt * 0.16).toFixed(2)}) brightness(${(1 - amt * 0.06).toFixed(2)})`);
          break;
        case 'sharpen':
          fxFilters.push(`contrast(${(1 + amt * 0.28).toFixed(2)}) saturate(${(1 + amt * 0.08).toFixed(2)})`);
          break;
        case 'drop-shadow':
          fxDropShadowScale = Math.min(fxDropShadowScale, 1 - amt * 0.08);
          fxFilters.push(`drop-shadow(0 ${(amt * 16).toFixed(0)}px ${(amt * 28).toFixed(0)}px rgba(0, 0, 0, 0.85))`);
          break;
        case 'camera-shake':
          fxCameraShakeActive = true;
          break;
        case 'ken-burns': {
          const prog = Math.min(1, localTime / Math.max(0.2, activeV1Clip.duration));
          fxKenBurnsScale *= 1 + prog * amt * 0.22 * spd;
          break;
        }
        case 'mirror-flip':
          fxMirrorX = -1;
          break;
        case 'vignette':
          vignetteOpacity = Math.max(vignetteOpacity, amt * 0.85);
          break;
        case 'letterbox-239':
          fxLetterboxActive = true;
          break;
        case 'adjustment-clip':
          fxFilters.push(`contrast(${(1 + amt * 0.14).toFixed(2)}) saturate(${(1 + amt * 0.15).toFixed(2)})`);
          break;
      }
    }

    // HSL Qualifier live adjustments
    const qual = activeV1Clip.hslQualifier;
    if (qual?.enabled && fxNodeEnabled) {
      if (qual.highlightMask) {
        hslMaskActive = true;
        fxFilters.push('grayscale(0.65) contrast(1.45)');
      } else {
        if (Math.abs(qual.hueShift) > 0.5) {
          fxFilters.push(`hue-rotate(${qual.hueShift.toFixed(1)}deg)`);
        }
        if (Math.abs(qual.satBoost) > 1) {
          fxFilters.push(`saturate(${Math.max(0, 1 + qual.satBoost / 100).toFixed(2)})`);
        }
        if (Math.abs(qual.lumShift) > 1) {
          fxFilters.push(`brightness(${Math.max(0.3, 1 + qual.lumShift / 140).toFixed(2)})`);
        }
      }
    }

    // Live Transition In envelope (11 working transitions)
    let transOpacity = 1;
    let transSlideX = 0;
    let transScaleExtra = 1;
    let transRotExtra = 0;
    let transBlurPx = 0;
    let transWipeClip: string | null = null;
    const inTransition =
      activeV1Clip.transitionIn !== 'none' &&
      activeV1Clip.transitionDuration > 0.05 &&
      localTime < activeV1Clip.transitionDuration;

    if (inTransition) {
      const p = Math.max(0, Math.min(1, localTime / activeV1Clip.transitionDuration));
      const pct = Math.round(p * 100);

      if (outgoingV1Clip && outgoingV1Asset) {
        const outThumbs = outgoingV1Asset.thumbnails ?? [];
        outgoingSrc =
          outgoingV1Clip.kind === 'image'
            ? outgoingV1Asset.url
            : outThumbs[outThumbs.length - 1] ?? outThumbs[0] ?? null;
      }

      if (activeV1Clip.transitionIn === 'cross-dissolve') {
        activeTransitionLabel = `Cross Dissolve · ${pct}%`;
        transOpacity = p;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
          outgoingStyle = { opacity: Math.max(0, 1 - p), filter: outGrade.filter };
        }
      } else if (
        activeV1Clip.transitionIn === 'dip-to-black' ||
        activeV1Clip.transitionIn === 'dip-to-white'
      ) {
        const isWhite = activeV1Clip.transitionIn === 'dip-to-white';
        activeTransitionLabel = `${isWhite ? 'Dip to White' : 'Dip to Black'} · ${pct}%`;
        const rgb = isWhite ? '255, 255, 255' : '0, 0, 0';
        if (p < 0.5) {
          const outP = 1 - p * 2;
          transOpacity = 0;
          dipVeilColor = `rgba(${rgb}, ${(1 - outP).toFixed(3)})`;
          if (outgoingSrc && outgoingV1Clip) {
            const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
            outgoingStyle = { opacity: Math.max(0, outP), filter: outGrade.filter };
          }
        } else {
          const inP = (p - 0.5) * 2;
          transOpacity = inP;
          dipVeilColor = `rgba(${rgb}, ${(1 - inP).toFixed(3)})`;
        }
      } else if (activeV1Clip.transitionIn === 'slide-left') {
        activeTransitionLabel = `Slide Left · ${pct}%`;
        transSlideX = (1 - p) * 100;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
          outgoingStyle = {
            opacity: Math.max(0.15, 1 - p * 0.4),
            filter: outGrade.filter,
            transform: `translateX(${(-p * 35).toFixed(2)}%)`,
          };
        }
      } else if (activeV1Clip.transitionIn === 'slide-right') {
        activeTransitionLabel = `Slide Right · ${pct}%`;
        transSlideX = -(1 - p) * 100;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
          outgoingStyle = {
            opacity: Math.max(0.15, 1 - p * 0.4),
            filter: outGrade.filter,
            transform: `translateX(${(p * 35).toFixed(2)}%)`,
          };
        }
      } else if (activeV1Clip.transitionIn === 'wipe') {
        activeTransitionLabel = `Linear Wipe · ${pct}%`;
        transWipeClip = `inset(0% ${(100 - p * 100).toFixed(1)}% 0% 0%)`;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
          outgoingStyle = { opacity: 1, filter: outGrade.filter };
        }
      } else if (activeV1Clip.transitionIn === 'zoom-in') {
        activeTransitionLabel = `Zoom In · ${pct}%`;
        transScaleExtra = 0.72 + p * 0.28;
        transOpacity = Math.min(1, p * 1.4);
      } else if (activeV1Clip.transitionIn === 'zoom-out') {
        activeTransitionLabel = `Zoom Out · ${pct}%`;
        transScaleExtra = 1.38 - p * 0.38;
        transOpacity = Math.min(1, p * 1.4);
      } else if (activeV1Clip.transitionIn === 'whip-pan') {
        activeTransitionLabel = `Whip Pan · ${pct}%`;
        transSlideX = (1 - p) * 120;
        transBlurPx = Math.round((1 - p) * 10);
      } else if (activeV1Clip.transitionIn === 'zoom-blur') {
        activeTransitionLabel = `Zoom Blur · ${pct}%`;
        transScaleExtra = 1 + (1 - p) * 0.48;
        transBlurPx = Math.round((1 - p) * 9);
        transOpacity = Math.min(1, p * 1.4);
      } else if (activeV1Clip.transitionIn === 'blur-dissolve') {
        activeTransitionLabel = `Blur Dissolve · ${pct}%`;
        transBlurPx = Math.round((1 - p) * 14);
        transOpacity = p;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE);
          outgoingStyle = {
            opacity: Math.max(0, 1 - p),
            filter: `${outGrade.filter} blur(${Math.round(p * 10)}px)`,
          };
        }
      } else if (activeV1Clip.transitionIn === 'spin') {
        activeTransitionLabel = `Spin · ${pct}%`;
        transRotExtra = (1 - p) * -90;
        transScaleExtra = 0.72 + p * 0.28;
        transOpacity = p;
      } else if (activeV1Clip.transitionIn === 'glitch') {
        activeTransitionLabel = `Glitch Flash · ${pct}%`;
        transSlideX = Math.sin(p * 34) * (1 - p) * 8;
        transOpacity = p > 0.15 ? 1 : 0.65;
      }
    }

    const tr = liveTransform;
    const kfScale = activeV1Clip.keyframeZoom
      ? 1 + 0.14 * Math.min(1, localTime / Math.max(0.1, activeV1Clip.duration))
      : 1;
    const sx =
      (activeV1Clip.flipH ? -1 : 1) *
      fxMirrorX *
      tr.scale *
      kfScale *
      fxKenBurnsScale *
      fxDropShadowScale *
      transScaleExtra;
    const sy =
      (activeV1Clip.flipV ? -1 : 1) *
      tr.scale *
      kfScale *
      fxKenBurnsScale *
      fxDropShadowScale *
      transScaleExtra;

    let clipPath =
      transWipeClip ??
      `inset(${tr.cropTop}% ${tr.cropRight}% ${tr.cropBottom}% ${tr.cropLeft}%)`;
    let maskImage: string | undefined;
    const feather = Math.max(0, Math.min(100, activeV1Clip.maskFeather ?? 12));
    const inv = Boolean(activeV1Clip.maskInvert);

    if (!transWipeClip) {
      if (activeV1Clip.maskShape === 'circle') {
        clipPath = 'circle(42% at 50% 50%)';
      } else if (activeV1Clip.maskShape === 'oval') {
        clipPath = 'ellipse(44% 36% at 50% 50%)';
      } else if (activeV1Clip.maskShape === 'rectangle') {
        clipPath = 'inset(10% 10% 10% 10%)';
      } else if (activeV1Clip.maskShape === 'rounded') {
        clipPath = `inset(${Math.max(4, tr.cropTop)}% ${Math.max(4, tr.cropRight)}% ${Math.max(4, tr.cropBottom)}% ${Math.max(4, tr.cropLeft)}% round 20px)`;
      } else if (activeV1Clip.maskShape === 'split-left') {
        clipPath = inv ? 'inset(0% 0% 0% 50%)' : 'inset(0% 50% 0% 0%)';
      } else if (activeV1Clip.maskShape === 'linear') {
        const stopA = Math.max(5, 50 - feather * 0.45);
        const stopB = Math.min(95, 50 + feather * 0.45);
        maskImage = inv
          ? `linear-gradient(to bottom, transparent ${stopA}%, black ${stopB}%)`
          : `linear-gradient(to bottom, black ${stopA}%, transparent ${stopB}%)`;
      } else if (activeV1Clip.maskShape === 'radial') {
        const inner = Math.max(10, 56 - feather * 0.45);
        const outer = Math.min(98, 56 + feather * 0.4);
        maskImage = inv
          ? `radial-gradient(circle, transparent ${inner}%, black ${outer}%)`
          : `radial-gradient(circle, black ${inner}%, transparent ${outer}%)`;
      }
    }

    const filterStr = [
      gradeCss.filter,
      ...fxFilters,
      transBlurPx > 0 ? `blur(${transBlurPx}px)` : '',
      proxyQuality === 'quarter' ? 'blur(0.4px)' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const transformStr = `translate(${tr.posX + transSlideX}%, ${tr.posY}%) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${(tr.rotation + transRotExtra).toFixed(1)}deg)`;

    mediaStyle = {
      opacity: Math.max(0, Math.min(1, evaluated.opacity * fade * transOpacity)),
      filter: filterStr,
      transform: transformStr,
      clipPath,
      WebkitMaskImage: maskImage,
      maskImage,
      objectFit: reframeMode === 'fill' ? 'cover' : 'contain',
      objectPosition: `${reframeFocusX}% ${reframeFocusY}%`,
      imageRendering: fxPixelateActive ? 'pixelated' : undefined,
      mixBlendMode:
        activeV1Clip.blendMode && activeV1Clip.blendMode !== 'normal'
          ? activeV1Clip.blendMode
          : undefined,
    };

    ungradedMediaStyle = {
      opacity: Math.max(0, Math.min(1, evaluated.opacity * fade * transOpacity)),
      transform: transformStr,
      objectFit: reframeMode === 'fill' ? 'cover' : 'contain',
      objectPosition: `${reframeFocusX}% ${reframeFocusY}%`,
    };
  }

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const inter = interactionRef.current;
    const box = stageBoxRef.current;
    if (!inter || !box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (inter.kind === 'title-move') {
      const dxPx = e.clientX - inter.startClientX;
      const dyPx = e.clientY - inter.startClientY;
      if (!inter.moved && Math.hypot(dxPx, dyPx) < 3) return;
      inter.moved = true;

      let posX = inter.origPosX + (dxPx / rect.width) * 100;
      let posY = inter.origPosY + (dyPx / rect.height) * 100;
      posX = Math.max(5, Math.min(95, posX));
      posY = Math.max(6, Math.min(94, posY));

      // Magnetic center (50%) and safe-zone (10%, 90%) snapping guides
      const snapTargets = [10, 50, 90];
      let snapX: number | null = null;
      let snapY: number | null = null;
      for (const t of snapTargets) {
        if (Math.abs(posX - t) <= 1.8) {
          posX = t;
          snapX = t;
          break;
        }
      }
      for (const t of snapTargets) {
        if (Math.abs(posY - t) <= 1.8) {
          posY = t;
          snapY = t;
          break;
        }
      }
      setSnapGuides({ x: snapX, y: snapY });
      onDragTextOverlay(inter.clipId, Math.round(posX), Math.round(posY));
      return;
    }

    if (inter.kind === 'overlay-move' && onDragOverlayElement) {
      const posX = Math.round(
        Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100)),
      );
      const posY = Math.round(
        Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)),
      );
      onDragOverlayElement(inter.clipId, posX, posY);
      return;
    }

    if (inter.kind === 'title-resize' && onResizeTextOverlay) {
      const dist = Math.hypot(e.clientX - inter.centerX, e.clientY - inter.centerY);
      const nextSize = Math.round(
        Math.max(12, Math.min(96, inter.origFontSize * (dist / Math.max(12, inter.startDist)))),
      );
      onResizeTextOverlay(inter.clipId, nextSize);
      return;
    }

    if (inter.kind === 'title-edge-w' && onResizeTextBoxWidth) {
      const halfW = Math.abs(e.clientX - inter.centerX);
      const nextWidthPct = Math.round(
        Math.max(20, Math.min(92, ((halfW * 2) / Math.max(80, inter.stageWidth)) * 100)),
      );
      onResizeTextBoxWidth(inter.clipId, nextWidthPct);
      return;
    }

    if (inter.kind === 'title-edge-h' && onResizeTextOverlay) {
      const dy = Math.max(10, Math.abs(e.clientY - inter.centerY));
      const nextSize = Math.round(
        Math.max(12, Math.min(96, inter.origFontSize * (dy / Math.max(10, inter.startDy)))),
      );
      onResizeTextOverlay(inter.clipId, nextSize);
      return;
    }

    if (inter.kind === 'title-rotate' && onRotateTextOverlay) {
      let deg =
        (Math.atan2(e.clientY - inter.centerY, e.clientX - inter.centerX) * 180) /
          Math.PI +
        90;
      deg = ((deg + 540) % 360) - 180;
      if (Math.abs(deg) < 4) deg = 0;
      onRotateTextOverlay(inter.clipId, Math.round(deg));
      return;
    }

    if (inter.kind === 'v1-move' && onUpdateV1Transform) {
      const dxPct = ((e.clientX - inter.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - inter.startClientY) / rect.height) * 100;
      onUpdateV1Transform(inter.clipId, {
        posX: Math.round(Math.max(-50, Math.min(50, inter.origPosX + dxPct))),
        posY: Math.round(Math.max(-50, Math.min(50, inter.origPosY + dyPct))),
      });
      return;
    }

    if (inter.kind === 'split-wipe' && onChangeSplitWipePos) {
      const pct = Math.round(
        Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100)),
      );
      onChangeSplitWipePos(pct);
      return;
    }

    if (inter.kind === 'v1-scale' && onUpdateV1Transform) {
      const dist = Math.hypot(
        e.clientX - inter.centerX,
        e.clientY - inter.centerY,
      );
      const ratio = dist / Math.max(18, inter.startDist);
      const nextScale = Number(
        Math.max(0.25, Math.min(2.5, inter.origScale * ratio)).toFixed(2),
      );
      onUpdateV1Transform(inter.clipId, { scale: nextScale });
    }
  };

  const handleStagePointerUp = () => {
    interactionRef.current = null;
    setSnapGuides({ x: null, y: null });
  };

  const commitInlineEdit = () => {
    if (editingTitleId && onEditTextOverlay) {
      const trimmed = editingDraft.trim();
      if (trimmed) onEditTextOverlay(editingTitleId, trimmed);
    }
    setEditingTitleId(null);
  };

  const activeTransform = liveTransform;

  // Before/After ungraded image source (either still URL or nearest video thumbnail)
  const splitBeforeSrc =
    splitWipeEnabled && activeV1Clip && activeV1Asset
      ? activeV1Clip.kind === 'image'
        ? activeV1Asset.url
        : activeV1Asset.thumbnails?.[
            Math.min(
              Math.max(0, (activeV1Asset.thumbnails?.length ?? 1) - 1),
              Math.floor(
                ((playhead - activeV1Clip.start) /
                  Math.max(0.1, activeV1Clip.duration)) *
                  (activeV1Asset.thumbnails?.length ?? 1),
              ),
            )
          ] ?? activeV1Asset.thumbnails?.[0] ?? null
      : null;

  const renderOverlayClip = (oClip: OverlayClip) => {
              if (oClip.kind === 'effect') return null;
              const isSel = selectedO1Id === oClip.id;
              if (oClip.kind === 'cinema-bars') {
                return (
                  <div
                    key={oClip.id}
                    className={`vn-cinema-bars-overlay ${isSel ? 'selected' : ''}`}
                    style={{ opacity: oClip.opacity }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectOverlayElement?.(oClip.id);
                    }}
                  >
                    <div className="vn-cinema-bar top" />
                    <div className="vn-cinema-bar bottom" />
                  </div>
                );
              }

              return (
                <div
                  key={oClip.id}
                  id={`cut-viewer-overlay-${oClip.id}`}
                  className={`vn-draggable-overlay ${isSel ? 'selected' : ''}`}
                  style={{
                    left: `${oClip.posX}%`,
                    top: `${oClip.posY}%`,
                    opacity: oClip.opacity,
                    transform: `translate(-50%, -50%) scale(${oClip.scale})`,
                    borderColor: isSel ? '#facc15' : undefined,
                  }}
                  title="Drag overlay element to reposition"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlayElement?.(oClip.id);
                    interactionRef.current = { kind: 'overlay-move', clipId: oClip.id };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                >
                  {oClip.kind === 'rec-dot' && (
                    <span className="vn-ov-rec mono">
                      <span
                        className="vn-ov-dot"
                        style={{ background: oClip.accentColor }}
                      />
                      REC · {fmtMonitorTime(playhead)}
                    </span>
                  )}
                  {oClip.kind === 'subscribe-pill' && (
                    <span
                      className="vn-ov-cta"
                      style={{ background: oClip.accentColor, color: '#0f172a' }}
                    >
                      <Bell size={12} /> {oClip.label}
                    </span>
                  )}
                  {oClip.kind === 'sparkle-badge' && (
                    <span
                      className="vn-ov-sparkle"
                      style={{ borderColor: oClip.accentColor, color: '#f8fafc' }}
                    >
                      <Sparkles size={12} color={oClip.accentColor} /> {oClip.label}
                    </span>
                  )}
                  {oClip.kind === 'arrow-tag' && (
                    <span
                      className="vn-ov-arrow"
                      style={{ background: oClip.accentColor, color: '#0f172a' }}
                    >
                      <ArrowUpRight size={13} /> {oClip.label}
                    </span>
                  )}
                  {oClip.kind === 'brand-logo' &&
                    (oClip.imageUrl ? (
                      <img
                        src={oClip.imageUrl}
                        alt={oClip.label}
                        className="vn-ov-brand-logo"
                        draggable={false}
                      />
                    ) : (
                      <span
                        className="vn-ov-sparkle"
                        style={{ borderColor: oClip.accentColor, color: '#f8fafc' }}
                      >
                        {oClip.label}
                      </span>
                    ))}
                </div>
              );
            };

  const renderLayer = (layer: CompositeLayer, z: number) => {
    const id = layer.lane.id;
    if (layer.video) {
      return (
        <div
          key={id}
          className="cut-lane-layer"
          data-layer-lane={id}
          data-layer-kind="video"
          style={{ zIndex: z }}
        >
          {layer.video.map((clip) => {
            const asset = mediaBinById?.get(clip.mediaId) ?? null;
            if (!asset || playhead < clip.start || playhead >= clip.start + clip.duration)
              return null;
            return (
              <LaneVideoLayer
                key={clip.id}
                clip={clip}
                asset={asset}
                playhead={playhead}
                playing={isPlaying}
              />
            );
          })}
        </div>
      );
    }
    if (layer.overlay) {
      return (
        <div
          key={id}
          className="cut-lane-layer"
          data-layer-lane={id}
          data-layer-kind="overlay"
          style={{ zIndex: z }}
        >
          {layer.overlay.map((oClip) => renderOverlayClip(oClip))}
        </div>
      );
    }
    return (
      <TextLayerCanvas
        key={id}
        laneId={id}
        z={z}
        clips={(layer.text ?? []).filter((c) => c.id !== editingTitleId)}
        stageSize={stageSize}
        playhead={playhead}
        fontTick={fontTick}
      />
    );
  };

  return (
    <section
      ref={stageSectionRef}
      className="cut-center-stage"
      aria-label="Program Monitor"
    >
      <div
        className={`cut-stage-canvas-area ${viewerZoom === '100' ? 'zoom-100' : ''}`}
      >
        <div className={`cut-preview-frame zoom-${viewerZoom}`}>
          <div
            ref={stageBoxRef}
            className={`cut-preview-box-16x9 ${aspectClassName(aspectRatio)} zoom-${viewerZoom} ${fxCameraShakeActive ? 'cut-fx-camera-shake' : ''}`}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
          >
            {/* Outgoing transition frame underneath for Cross Dissolve / Dip / Slide */}
            {outgoingSrc && outgoingStyle && (
              <img
                src={outgoingSrc}
                alt=""
                aria-hidden="true"
                className="cut-preview-outgoing"
                style={outgoingStyle}
                draggable={false}
              />
            )}

            {activeV1Clip && activeV1Asset ? (
              activeV1Clip.kind === 'image' ? (
                <>
                  <video
                    ref={videoRef}
                    style={{ display: 'none' }}
                    preload="auto"
                    playsInline
                    muted={v1Muted}
                  />
                  <img
                    ref={imageRef}
                    src={activeV1Asset.url}
                    alt={activeV1Clip.name}
                    className="cut-preview-image"
                    style={mediaStyle}
                    onLoad={onMediaFrameReady}
                    draggable={false}
                  />
                </>
              ) : (
                <video
                  ref={videoRef}
                  src={activeV1Asset.url}
                  preload="auto"
                  className="cut-preview-video"
                  playsInline
                  muted={v1Muted}
                  style={mediaStyle}
                  onLoadedData={onMediaFrameReady}
                  onSeeked={onMediaFrameReady}
                />
              )
            ) : (
              <>
                <video
                  ref={videoRef}
                  style={{ display: 'none' }}
                  preload="auto"
                  playsInline
                  muted={v1Muted}
                />
                <div
                  style={{
                    padding: 20,
                    textAlign: 'center',
                    color: '#94a3b8',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Film size={28} color="#3b82f6" />
                  <div style={{ fontSize: '0.88rem', fontWeight: 650, color: '#f8fafc' }}>
                    {v1ClipsCount === 0
                      ? 'Program Monitor · Ready'
                      : 'Playhead over empty gap'}
                  </div>
                  <div style={{ fontSize: '0.73rem', maxWidth: 300 }}>
                    Click any clip in <strong>Library</strong> or import media to
                    begin editing in real time.
                  </div>
                </div>
              </>
            )}

            {/* Active Split-Screen Multi-Slot Container (CSS polygon masks matching Canvas 2D export 1:1) */}
            {splitScreenLayout && (() => {
              const tpl = SPLIT_SCREEN_TEMPLATE_BY_ID[splitScreenLayout.templateId];
              if (!tpl) return null;
              return (
                <div
                  id="cut-split-screen-stage"
                  className="cut-split-screen-stage"
                  style={{ background: splitScreenLayout.borderColor || '#0f172a' }}
                >
                  {tpl.slots.map((slotDef) => {
                    const slotMedia = splitScreenLayout.slots.find(
                      (s) => s.slotIndex === slotDef.index,
                    );
                    const asset = slotMedia?.mediaId
                      ? mediaBinById?.get(slotMedia.mediaId) ?? null
                      : null;
                    const stockClip =
                      !asset && slotMedia?.mediaId?.startsWith('stock:')
                        ? STOCK_4K_CLIPS.find(
                            (c) => c.id === slotMedia.mediaId!.slice('stock:'.length),
                          ) ?? null
                        : null;
                    const slotVideoUrl =
                      asset && asset.kind !== 'image'
                        ? asset.url
                        : stockClip?.videoUrl ?? null;
                    const slotPosterUrl =
                      asset?.thumbnails?.[0] ??
                      slotMedia?.posterUrl ??
                      stockClip?.posterUrl;
                    const isFilled = Boolean(asset || stockClip || slotMedia?.posterUrl);
                    const clipPath = polygonToCssClipPath(slotDef.polygon);
                    const isOver = dragOverSlot === slotDef.index;
                    return (
                      <div
                        key={slotDef.index}
                        id={`cut-split-canvas-slot-${slotDef.index}`}
                        className={`cut-split-canvas-slot ${isFilled ? 'filled' : 'empty'} ${isOver ? 'drag-over' : ''}`}
                        style={{ clipPath }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverSlot !== slotDef.index) setDragOverSlot(slotDef.index);
                        }}
                        onDragLeave={() => setDragOverSlot(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverSlot(null);
                          const assetId = e.dataTransfer.getData('text/gleedwave-asset-id');
                          const stockId = e.dataTransfer.getData('text/gleedwave-stock4k-id');
                          if ((assetId || stockId) && onDropMediaIntoSplitSlot) {
                            onDropMediaIntoSplitSlot(slotDef.index, {
                              assetId: assetId || undefined,
                              stockId: stockId || undefined,
                            });
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClickSplitSlot?.(slotDef.index);
                        }}
                        title={`Slot ${slotDef.index} — Drop video/photo or click to fill`}
                      >
                        <div
                          className="cut-split-slot-content"
                          style={{
                            left: `${slotDef.bounds.x}%`,
                            top: `${slotDef.bounds.y}%`,
                            width: `${slotDef.bounds.w}%`,
                            height: `${slotDef.bounds.h}%`,
                          }}
                        >
                          {slotVideoUrl ? (
                            <SplitScreenSlotVideo
                              src={slotVideoUrl}
                              posterUrl={slotPosterUrl}
                              crossOrigin={stockClip ? 'anonymous' : undefined}
                              playhead={playhead}
                              shuttleRate={shuttleRate}
                            />
                          ) : asset && asset.kind === 'image' ? (
                            <img
                              src={asset.url}
                              alt={asset.name}
                              className="cut-split-slot-media"
                              draggable={false}
                            />
                          ) : slotMedia?.posterUrl ? (
                            <img
                              src={slotMedia.posterUrl}
                              alt={slotMedia.name || `Slot ${slotDef.index}`}
                              className="cut-split-slot-media"
                              crossOrigin="anonymous"
                              draggable={false}
                            />
                          ) : (
                            <div className="cut-split-slot-placeholder">
                              <span className="cut-split-slot-badge mono">{slotDef.index}</span>
                              <span>Drop Video / Photo {slotDef.index}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {/* Crisp SVG border lines matching borderWidth & borderColor */}
                  {splitScreenLayout.borderWidth > 0 && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="cut-split-border-svg"
                      aria-hidden="true"
                    >
                      {tpl.slots.map((slotDef) => (
                        <polygon
                          key={slotDef.index}
                          points={polygonToSvgPoints(slotDef.polygon, 100, 100)}
                          fill="none"
                          stroke={splitScreenLayout.borderColor || '#0f172a'}
                          strokeWidth={(splitScreenLayout.borderWidth / 720) * 100 * 1.4}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </svg>
                  )}
                </div>
              );
            })()}

            {/* Multi-lane compositing: lanes below V1 (z 1) and above V1 (z 12), ordered by timeline track order */}
            {[true, false].map((below) => {
              const group = layers.filter((l) => l.belowV1 === below);
              if (group.length === 0) return null;
              return (
                <div
                  key={below ? 'lane-stack-below' : 'lane-stack-above'}
                  className={`cut-lane-stack ${below ? 'below' : 'above'}`}
                  data-lane-stack={below ? 'below' : 'above'}
                  style={{ zIndex: below ? 1 : 12 }}
                >
                  {group.map((layer) => renderLayer(layer, layers.indexOf(layer) + 1))}
                </div>
              );
            })}

            {/* Live Color Wheel Chromatic Tint Wash */}
            {tintOverlay !== 'transparent' && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 4,
                  background: tintOverlay,
                  mixBlendMode: 'soft-light',
                  pointerEvents: 'none',
                  clipPath: splitWipeEnabled
                    ? `inset(0 0 0 ${splitWipePos}%)`
                    : undefined,
                }}
              />
            )}

            {/* Live Vignette Overlay */}
            {vignetteOpacity > 0.01 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 4,
                  background: `radial-gradient(circle, transparent 42%, rgba(0, 0, 0, ${vignetteOpacity}) 100%)`,
                  pointerEvents: 'none',
                  clipPath: splitWipeEnabled
                    ? `inset(0 0 0 ${splitWipePos}%)`
                    : undefined,
                }}
              />
            )}

            {/* Live Film Grain Overlay */}
            {grainOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-film-grain-layer"
                style={{
                  opacity: grainOpacity,
                  clipPath: splitWipeEnabled
                    ? `inset(0 0 0 ${splitWipePos}%)`
                    : undefined,
                }}
              />
            )}

            {/* Before / After Color Grading Split Wipe (z-index: 6) */}
            {splitWipeEnabled && (
              <>
                {splitBeforeSrc && ungradedMediaStyle && (
                  <div
                    className="cut-split-before-clip"
                    style={{ clipPath: `inset(0 ${100 - splitWipePos}% 0 0)` }}
                  >
                    <img
                      src={splitBeforeSrc}
                      alt="Original ungraded frame"
                      className="cut-preview-image"
                      style={ungradedMediaStyle}
                      draggable={false}
                    />
                  </div>
                )}
                <div
                  id="cut-split-wipe-divider"
                  className="cut-split-wipe-line"
                  style={{ left: `${splitWipePos}%` }}
                  title="Drag to compare Original vs Graded"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    interactionRef.current = { kind: 'split-wipe' };
                  }}
                >
                  <span className="cut-split-wipe-tag before">ORIGINAL</span>
                  <span className="cut-split-wipe-knob">↔</span>
                  <span className="cut-split-wipe-tag after">GRADED</span>
                </div>
              </>
            )}

            {/* Live Dip-to-Black / Dip-to-White Transition Veil */}
            {dipVeilColor !== 'rgba(0, 0, 0, 0)' && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 5,
                  background: dipVeilColor,
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* Live Glow / Halation Bloom */}
            {fxGlowOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-glow-layer"
                style={{ opacity: fxGlowOpacity * 0.75 }}
              />
            )}

            {/* Live Radial Zoom Blur Edge Vignette */}
            {fxRadialBlurOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-radial-blur-layer"
                style={{ opacity: fxRadialBlurOpacity * 0.85 }}
              />
            )}

            {/* Live Chromatic Aberration Edge Fringe */}
            {fxChromaticOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-chromatic-layer"
                style={{ opacity: fxChromaticOpacity * 0.85 }}
              />
            )}

            {/* Live VHS / Retro Scanlines */}
            {fxVhsOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-vhs-layer"
                style={{ opacity: fxVhsOpacity * 0.8 }}
              />
            )}

            {/* Live Halftone Dot-Matrix Overlay */}
            {fxHalftoneOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-halftone-layer"
                style={{ opacity: fxHalftoneOpacity * 0.65 }}
              />
            )}

            {/* Live Glitch Tear Overlay */}
            {fxGlitchOpacity > 0.01 && (
              <div
                aria-hidden="true"
                className="cut-fx-glitch-layer"
                style={{ opacity: fxGlitchOpacity * 0.72 }}
              />
            )}

            {/* Live 2.39:1 Anamorphic Cinema Letterbox Bars */}
            {fxLetterboxActive && (
              <div
                id="cut-fx-letterbox-overlay"
                aria-hidden="true"
                className="vn-cinema-bars-overlay"
                style={{ pointerEvents: 'none', zIndex: 5 }}
              >
                <div className="vn-cinema-bar top" />
                <div className="vn-cinema-bar bottom" />
              </div>
            )}

            {/* Source Monitor Overlay (when viewerMode === 'source') */}
            {viewerMode === 'source' && (
              <div id="cut-source-viewer-overlay" className="cut-source-monitor-overlay">
                {sourcePreviewAsset ? (
                  <>
                    {sourcePreviewAsset.kind === 'video' ? (
                      <video
                        src={sourcePreviewAsset.url}
                        controls
                        className="cut-preview-video"
                        style={{ zIndex: 1 }}
                      />
                    ) : sourcePreviewAsset.kind === 'image' ? (
                      <img
                        src={sourcePreviewAsset.url}
                        alt={sourcePreviewAsset.name}
                        className="cut-preview-image"
                        style={{ zIndex: 1 }}
                      />
                    ) : (
                      <div className="cut-source-audio-box">
                        <Film size={24} color="#2dd4bf" />
                        <strong>{sourcePreviewAsset.name}</strong>
                        <audio src={sourcePreviewAsset.url} controls />
                      </div>
                    )}
                    <div className="cut-source-monitor-bar">
                      <span className="mono">SOURCE · {sourcePreviewAsset.name}</span>
                      {onInsertSourceAsset && (
                        <button
                          type="button"
                          className="cut-micro-btn active"
                          onClick={() => onInsertSourceAsset(sourcePreviewAsset)}
                        >
                          Insert to Timeline
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="cut-source-audio-box">
                    <Film size={24} color="#38bdf8" />
                    <div style={{ fontWeight: 650, fontSize: '0.84rem', color: '#f8fafc' }}>
                      Source Monitor
                    </div>
                    <div style={{ fontSize: '0.72rem', opacity: 0.72 }}>
                      Click any clip in the Media Pool to inspect it here before inserting.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Hover Preview Pill (when hovering a Filter / LUT / Effect) */}
            {(hoverPreviewGrade || hoverPreviewEffect) && (
              <div id="cut-hover-preview-badge" className="cut-hover-preview-badge mono">
                LIVE PREVIEW · {hoverPreviewLabel || hoverPreviewEffect || 'Look'}
              </div>
            )}

            {/* Live HSL Qualifier Highlight Mask Pill */}
            {hslMaskActive && (
              <div className="cut-chroma-active-pill mono" style={{ top: 36 }}>
                HSL Qualifier · Highlight Matte
              </div>
            )}

            {/* Active Chroma Key indicator pill */}
            {activeV1Clip?.color?.chromaKey?.enabled && (
              <div className="cut-chroma-active-pill mono">
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 99,
                    background: activeV1Clip.color.chromaKey.color,
                    display: 'inline-block',
                  }}
                />
                Chroma Key · {activeV1Clip.color.chromaKey.threshold}%
              </div>
            )}

            {/* Active Transition Live Badge */}
            {activeTransitionLabel && (
              <div className="cut-live-trans-badge mono" aria-live="polite">
                {activeTransitionLabel}
              </div>
            )}

            {/* Rule of Thirds Grid Overlay (UI-only) */}
            {ruleOfThirds && (
              <div
                id="cut-thirds-grid-overlay"
                className="cut-thirds-grid"
                aria-hidden="true"
              >
                <div className="cut-thirds-v left" />
                <div className="cut-thirds-v right" />
                <div className="cut-thirds-h top" />
                <div className="cut-thirds-h bottom" />
              </div>
            )}

            {/* Action / Title Safe-Area Guides (UI-only, never exported) */}
            {safeGuides && (
              <div
                id="cut-safe-guides-overlay"
                className={`cut-safe-guides ${aspectRatio === '9:16' ? 'social-9x16' : ''}`}
                aria-hidden="true"
              >
                {aspectRatio === '9:16' ? (
                  <>
                    <div className="cut-safe-social-top">
                      <span>TOP UI / STATUS</span>
                    </div>
                    <div className="cut-safe-social-right">
                      <span>LIKE / SHARE</span>
                    </div>
                    <div className="cut-safe-social-bottom">
                      <span>REELS · SHORTS · TIKTOK CAPTIONS &amp; AUDIO</span>
                    </div>
                    <div className="cut-safe-social-inner">
                      <span>9:16 SAFE ZONE</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="cut-safe-action" />
                    <div className="cut-safe-title" />
                    <div className="cut-safe-cross-h" />
                    <div className="cut-safe-cross-v" />
                  </>
                )}
              </div>
            )}

            {/* On-Canvas V1 Transform Bounding Box */}
            {transformMode && activeV1Clip && onUpdateV1Transform && (
              <div
                id="cut-v1-transform-box"
                className="cut-transform-overlay"
                style={{
                  transform: `translate(${activeTransform.posX}%, ${activeTransform.posY}%) scale(${activeTransform.scale}) rotate(${activeTransform.rotation}deg)`,
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  interactionRef.current = {
                    kind: 'v1-move',
                    clipId: activeV1Clip.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origPosX: activeTransform.posX,
                    origPosY: activeTransform.posY,
                  };
                }}
              >
                <div className="cut-transform-hud mono">
                  {Math.round(activeTransform.scale * 100)}% · X {activeTransform.posX}% · Y{' '}
                  {activeTransform.posY}%
                </div>
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                  <span
                    key={corner}
                    className={`cut-transform-handle ${corner}`}
                    title="Drag corner to scale video"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const box = stageBoxRef.current;
                      if (!box) return;
                      const r = box.getBoundingClientRect();
                      const cx = r.left + r.width / 2 + (activeTransform.posX / 100) * r.width;
                      const cy = r.top + r.height / 2 + (activeTransform.posY / 100) * r.height;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      interactionRef.current = {
                        kind: 'v1-scale',
                        clipId: activeV1Clip.id,
                        centerX: cx,
                        centerY: cy,
                        startDist: Math.hypot(e.clientX - cx, e.clientY - cy),
                        origScale: activeTransform.scale,
                      };
                    }}
                  />
                ))}
              </div>
            )}

            {/* Magnetic Center / Safe-Zone Snapping Guides while dragging text */}
            {snapGuides.x !== null && (
              <div
                className="cut-snap-guide-v"
                style={{ left: `${snapGuides.x}%` }}
                aria-hidden="true"
              />
            )}
            {snapGuides.y !== null && (
              <div
                className="cut-snap-guide-h"
                style={{ top: `${snapGuides.y}%` }}
                aria-hidden="true"
              />
            )}

            {/* Live T1 titles: one Canvas 2D layer (shared textEngine) + /design-style interactive hit-boxes */}
            {stageSize.w > 0 &&
              (activeT1Clips ?? []).map((tClip) => {
                const isSelected = selectedT1Id === tClip.id;
                const isEditing = editingTitleId === tClip.id;
                const scale = textScaleForWidth(stageSize.w);
                const m = measureTextClip(tClip, {
                  width: stageSize.w,
                  height: stageSize.h,
                  scale,
                });
                const pad = 6;
                const startHandle = (
                  e: ReactPointerEvent<HTMLElement>,
                  kind: 'resize' | 'rotate' | 'edge-w' | 'edge-h',
                ) => {
                  e.stopPropagation();
                  const rect = stageBoxRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const centerX = rect.left + m.cx;
                  const centerY = rect.top + m.cy;
                  if (kind === 'resize') {
                    interactionRef.current = {
                      kind: 'title-resize',
                      clipId: tClip.id,
                      centerX,
                      centerY,
                      startDist: Math.hypot(e.clientX - centerX, e.clientY - centerY),
                      origFontSize: tClip.fontSize,
                    };
                  } else if (kind === 'edge-w') {
                    interactionRef.current = {
                      kind: 'title-edge-w',
                      clipId: tClip.id,
                      centerX,
                      stageWidth: rect.width,
                    };
                  } else if (kind === 'edge-h') {
                    interactionRef.current = {
                      kind: 'title-edge-h',
                      clipId: tClip.id,
                      centerY,
                      startDy: Math.max(10, Math.abs(e.clientY - centerY)),
                      origFontSize: tClip.fontSize,
                    };
                  } else {
                    interactionRef.current = {
                      kind: 'title-rotate',
                      clipId: tClip.id,
                      centerX,
                      centerY,
                    };
                  }
                };
                return (
                  <div
                    key={tClip.id}
                    id={`cut-viewer-title-${tClip.id}`}
                    className={`cut-text-hitbox ${isSelected ? 'selected' : ''} ${isEditing ? 'editing' : ''}`}
                    title="Click to select · Drag to move · Drag corners/edges to resize · Double-click to edit"
                    style={{
                      left: m.cx - m.w / 2 - pad,
                      top: m.cy - m.h / 2 - pad,
                      width: Math.max(48, m.w + pad * 2),
                      height: Math.max(28, m.h + pad * 2),
                      transform: m.rotation ? `rotate(${m.rotation}deg)` : undefined,
                    }}
                    onPointerDown={(e) => {
                      if (isEditing) return;
                      e.stopPropagation();
                      onSelectTextOverlay(tClip.id);
                      interactionRef.current = {
                        kind: 'title-move',
                        clipId: tClip.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origPosX: tClip.posX,
                        origPosY: tClip.posY,
                        moved: false,
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      interactionRef.current = null;
                      onSelectTextOverlay(tClip.id);
                      setEditingTitleId(tClip.id);
                      setEditingDraft(tClip.text);
                    }}
                  >
                    {isEditing && (
                      <textarea
                        id="cut-inline-title-input"
                        className="cut-inline-title-input cut-inline-title-textarea"
                        dir={tClip.textDirection ?? 'auto'}
                        autoFocus
                        value={editingDraft}
                        onChange={(e) => {
                          setEditingDraft(e.target.value);
                          onEditTextOverlay?.(tClip.id, e.target.value);
                        }}
                        onBlur={commitInlineEdit}
                        onPointerDown={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            e.preventDefault();
                            commitInlineEdit();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingTitleId(null);
                          }
                        }}
                        style={{
                          color: tClip.color,
                          fontFamily:
                            tClip.fontFamily
                              ? `${tClip.fontFamily}, "Noto Sans Myanmar", sans-serif`
                              : 'system-ui, "Noto Sans Myanmar", sans-serif',
                          fontWeight: tClip.fontWeight ?? 700,
                          fontStyle: tClip.italic ? 'italic' : undefined,
                          fontSize: `${tClip.fontSize * scale * (tClip.scale ?? 1)}px`,
                          lineHeight: tClip.lineHeight ?? 1.2,
                          letterSpacing: `${(tClip.letterSpacing ?? 0) * scale}px`,
                          textAlign: tClip.align ?? 'center',
                        }}
                      />
                    )}
                    {isSelected && !isEditing && (
                      <>
                        {/* 4 Corner Resize Handles */}
                        {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                          <span
                            key={corner}
                            className={`cut-text-handle cut-text-handle-${corner}`}
                            title="Drag corner to scale text"
                            onPointerDown={
                              onResizeTextOverlay
                                ? (e) => startHandle(e, 'resize')
                                : undefined
                            }
                          />
                        ))}
                        {/* 4 Edge Width / Height Handles */}
                        {(['ml', 'mr'] as const).map((edge) => (
                          <span
                            key={edge}
                            className={`cut-text-edge-handle cut-text-edge-${edge}`}
                            title="Drag edge to adjust text box width"
                            onPointerDown={
                              onResizeTextBoxWidth
                                ? (e) => startHandle(e, 'edge-w')
                                : undefined
                            }
                          />
                        ))}
                        {(['mt', 'mb'] as const).map((edge) => (
                          <span
                            key={edge}
                            className={`cut-text-edge-handle cut-text-edge-${edge}`}
                            title="Drag edge to adjust text height"
                            onPointerDown={
                              onResizeTextOverlay
                                ? (e) => startHandle(e, 'edge-h')
                                : undefined
                            }
                          />
                        ))}
                        {/* Rotation Handle */}
                        {onRotateTextOverlay && (
                          <>
                            <span className="cut-text-rotate-stem" />
                            <span
                              className="cut-text-handle cut-text-rotate-handle"
                              title={`Drag to rotate (${Math.round(tClip.rotation ?? 0)}°)`}
                              onPointerDown={(e) => startHandle(e, 'rotate')}
                            />
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              })}

            {/* Live Playhead-Synced SRT Caption Overlay */}
            {activeCaptions.length > 0 && (
              <div
                id="cut-live-caption-overlay"
                className={`cut-live-caption pos-${captionStyle.position}`}
                aria-live="polite"
              >
                {activeCaptions.map((cue) => (
                  <div
                    key={cue.id}
                    dir="auto"
                    className={`cut-live-caption-pill ${captionStyle.pillBg ? 'has-pill' : ''} ${captionStyle.outline ? 'has-outline' : ''}`}
                    style={{
                      fontFamily: captionStyle.fontFamily || undefined,
                      fontSize: `${captionStyle.fontSize}px`,
                      unicodeBidi: 'plaintext',
                      color: captionStyle.useBrandColor
                        ? brandAccentColor
                        : captionStyle.color,
                      background: captionStyle.pillBg
                        ? captionStyle.bgColor
                        : 'transparent',
                    }}
                  >
                    {cue.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Transport & Info Strip Directly Beneath Preview Frame */}
      {!hideTransport && (
      <div className="vn-monitor-info-strip" aria-label="Monitor Info Strip">
        <div className="vn-monitor-left-group">
          {onChangeViewerMode && (
            <div className="cut-zoom-segmented" role="group" aria-label="Viewer source mode">
              <button
                id="cut-viewer-mode-source"
                type="button"
                className={`cut-zoom-seg-btn ${viewerMode === 'source' ? 'active' : ''}`}
                onClick={() => onChangeViewerMode('source')}
                title="Inspect selected Media Pool clip"
              >
                Src
              </button>
              <button
                id="cut-viewer-mode-timeline"
                type="button"
                className={`cut-zoom-seg-btn ${viewerMode === 'timeline' ? 'active' : ''}`}
                onClick={() => onChangeViewerMode('timeline')}
                title="Program Timeline output"
              >
                Prog
              </button>
            </div>
          )}

          <div
            className="vn-monitor-time mono"
            id="vn-monitor-timecode"
            title={`SMPTE: ${fmtTimecode(playhead)} / ${fmtTimecode(totalDuration)}`}
          >
            <span className="current">{fmtMonitorTime(playhead)}</span>
            <span className="sep">/</span>
            <span className="total">{fmtMonitorTime(totalDuration)}</span>
            {shuttleRate !== 0 && (
              <span className="cut-shuttle-badge mono" style={{ marginLeft: 4 }}>
                {shuttleRate > 0 ? `+${shuttleRate}x` : `${shuttleRate}x`}
              </span>
            )}
          </div>
        </div>

        <div className="vn-monitor-controls">
          {onChangeAspectRatio && (
            <select
              id="vn-aspect-ratio-select"
              className="vn-aspect-select mono"
              aria-label="Monitor aspect ratio"
              value={aspectRatio}
              onChange={(e) =>
                onChangeAspectRatio(e.target.value as AspectRatioPreset)
              }
              title="Canvas Aspect Ratio"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
              <option value="4:5">4:5</option>
              <option value="21:9">21:9</option>
            </select>
          )}

          {onChangeViewerZoom && (
            <select
              id="cut-viewer-zoom-select"
              className="vn-aspect-select mono"
              aria-label="Preview zoom"
              value={viewerZoom}
              onChange={(e) => onChangeViewerZoom(e.target.value as ViewerZoomMode)}
              title="Preview Fit / Zoom"
            >
              <option value="fit">Fit</option>
              <option value="50">50%</option>
              <option value="100">100%</option>
            </select>
          )}

          {onChangeReframeFocus && (
            <div className="vn-reframe-anchor">
              <button
                id="cut-reframe-focal-btn"
                type="button"
                className={`vn-strip-btn ${reframePopoverOpen || reframeMode === 'fill' ? 'active' : ''}`}
                title={`Reframe (${reframeMode === 'fill' ? 'Fill' : 'Fit'} · Focus ${reframeFocusX}%, ${reframeFocusY}%)`}
                onClick={() => setReframePopoverOpen((v) => !v)}
              >
                <Crosshair size={12} />
              </button>
              {reframePopoverOpen && (
                <div
                  id="cut-reframe-popover"
                  className="vn-reframe-popover"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="vn-reframe-pop-head">
                    <span>Reframe &amp; Focus</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {onChangeReframeMode && (
                        <button
                          id="cut-reframe-mode-btn"
                          type="button"
                          className="cut-micro-btn"
                          onClick={() =>
                            onChangeReframeMode(reframeMode === 'fill' ? 'fit' : 'fill')
                          }
                        >
                          {reframeMode === 'fill' ? 'Fill' : 'Fit'}
                        </button>
                      )}
                      <button
                        id="cut-reframe-reset-btn"
                        type="button"
                        className="cut-micro-btn"
                        title="Center focal point"
                        onClick={() => onChangeReframeFocus(50, 50)}
                      >
                        <RotateCcw size={10} />
                      </button>
                    </div>
                  </div>
                  <label className="vn-reframe-slider-row">
                    <span>Focus X</span>
                    <input
                      id="cut-reframe-x"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={reframeFocusX}
                      onChange={(e) =>
                        onChangeReframeFocus(Number(e.target.value), reframeFocusY)
                      }
                      className="range-input"
                    />
                    <span className="mono">{reframeFocusX}%</span>
                  </label>
                  <label className="vn-reframe-slider-row">
                    <span>Focus Y</span>
                    <input
                      id="cut-reframe-y"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={reframeFocusY}
                      onChange={(e) =>
                        onChangeReframeFocus(reframeFocusX, Number(e.target.value))
                      }
                      className="range-input"
                    />
                    <span className="mono">{reframeFocusY}%</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {onToggleSplitWipe && (
            <button
              id="cut-split-wipe-toggle"
              type="button"
              className={`vn-strip-btn ${splitWipeEnabled ? 'active' : ''}`}
              title="Before / After Color Grading Split Wipe"
              onClick={onToggleSplitWipe}
            >
              <SplitSquareHorizontal size={12} />
            </button>
          )}

          {onToggleRuleOfThirds && (
            <button
              id="cut-thirds-toggle-btn"
              type="button"
              className={`vn-strip-btn ${ruleOfThirds ? 'active' : ''}`}
              title="Toggle Rule-of-Thirds Composition Grid"
              onClick={onToggleRuleOfThirds}
            >
              <Grid3x3 size={12} />
            </button>
          )}

          {onToggleTransformMode && (
            <button
              id="cut-transform-box-btn"
              type="button"
              className={`vn-strip-btn ${transformMode ? 'active' : ''}`}
              title="Toggle On-Canvas Transform Box"
              onClick={onToggleTransformMode}
              disabled={!activeV1Clip}
            >
              <Move size={12} />
            </button>
          )}

          <button
            id="cut-safe-guides-btn"
            type="button"
            className={`vn-strip-btn ${safeGuides ? 'active' : ''}`}
            title={
              aspectRatio === '9:16'
                ? 'Toggle TikTok / Reels / Shorts Safe-Zone Guides (UI-only)'
                : 'Toggle Action & Title Safe Guides (UI-only)'
            }
            onClick={onToggleSafeGuides}
          >
            <Frame size={12} />
          </button>

          {onToggleLoop && (
            <button
              id="vn-loop-toggle-btn"
              type="button"
              className={`vn-strip-btn ${loopPlayback ? 'active' : ''}`}
              title="Loop Playback"
              onClick={onToggleLoop}
            >
              <Repeat size={12} />
            </button>
          )}

          <button
            id="vn-fullscreen-btn"
            type="button"
            className={`vn-strip-btn ${isFullscreen ? 'active' : ''}`}
            title="Toggle Fullscreen Monitor"
            onClick={handleToggleFullscreen}
          >
            {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </div>
      )}

      {/* Optional Transport Bar (shown on Color page; Edit page uses the unified stage transport) */}
      {!hideTransport && (
        <div className="cut-stage-transport">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              id="cut-jump-start-btn"
              type="button"
              className="cut-dark-btn"
              title="Start of timeline"
              onClick={() => onJump(0)}
            >
              <SkipBack size={12} />
            </button>
            <button
              id="cut-step-back-btn"
              type="button"
              className="cut-dark-btn"
              title="Step back 1 frame (←)"
              onClick={() => onStepFrame(-1)}
            >
              <ChevronLeft size={13} />
            </button>
            <button
              id="cut-shuttle-j-btn"
              type="button"
              className={`cut-dark-btn mono ${shuttleRate < 0 ? 'primary' : ''}`}
              title="Reverse shuttle (J)"
              onClick={() => onShuttle(-1)}
            >
              J
            </button>
            <button
              id="cut-play-btn"
              type="button"
              className={`cut-dark-btn ${isPlaying ? 'primary' : ''}`}
              title="Play / Pause (Space / K)"
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              id="cut-shuttle-l-btn"
              type="button"
              className={`cut-dark-btn mono ${shuttleRate > 1 ? 'primary' : ''}`}
              title="Forward shuttle (L)"
              onClick={() => onShuttle(1)}
            >
              L
            </button>
            <button
              id="cut-step-fwd-btn"
              type="button"
              className="cut-dark-btn"
              title="Step forward 1 frame (→)"
              onClick={() => onStepFrame(1)}
            >
              <ChevronRight size={13} />
            </button>
            <button
              type="button"
              className="cut-dark-btn"
              title="End of timeline"
              onClick={() => onJump(totalDuration)}
            >
              <SkipForward size={12} />
            </button>
          </div>

          <div
            className="mono"
            style={{ fontSize: '0.74rem', fontWeight: 700, letterSpacing: '0.02em' }}
          >
            {fmtTimecode(playhead)}{' '}
            <span style={{ opacity: 0.45 }}>/ {fmtTimecode(totalDuration)}</span>
          </div>
        </div>
      )}
    </section>
  );
}


/**
 * Live <video> element for a Split-Screen template slot.
 * Calls play()/pause() on transport transitions instead of relying on the
 * static `autoPlay` attribute, and only corrects currentTime when paused,
 * scrubbing, or when playback drift exceeds 0.25s (avoiding per-frame
 * decode-thrashing).
 */
function SplitScreenSlotVideo({
  src,
  posterUrl,
  crossOrigin,
  playhead,
  shuttleRate,
}: {
  src: string;
  posterUrl?: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
  playhead: number;
  shuttleRate: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playPendingRef = useRef(false);
  const stateRef = useRef({ playhead, shuttleRate });
  useEffect(() => {
    stateRef.current = { playhead, shuttleRate };
  }, [playhead, shuttleRate]);

  const computeSync = (el: HTMLVideoElement, time: number) => {
    const dur = el.duration;
    const hasFiniteDur = Number.isFinite(dur) && dur > 0.05;
    const target = hasFiniteDur ? ((time % dur) + dur) % dur : Math.max(0, time);
    let drift = Math.abs(el.currentTime - target);
    if (hasFiniteDur && drift > dur / 2) {
      drift = dur - drift;
    }
    return { target, drift };
  };

  const startPlay = (el: HTMLVideoElement) => {
    if (!el.paused || playPendingRef.current) return;
    playPendingRef.current = true;
    const promise = el.play();
    if (promise && typeof promise.then === 'function') {
      void promise
        .catch(() => {})
        .finally(() => {
          playPendingRef.current = false;
        });
    } else {
      playPendingRef.current = false;
    }
  };

  // Attach metadata/readiness listeners once per src so remote or newly-dropped
  // videos sync and begin playing as soon as metadata arrives.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    playPendingRef.current = false;

    const handleReady = () => {
      const { playhead: curPlayhead, shuttleRate: curRate } = stateRef.current;
      const { target, drift } = computeSync(el, curPlayhead);
      if (el.readyState >= 1 && !el.seeking) {
        const threshold = curRate > 0 ? 0.25 : 0.03;
        if (drift > threshold) {
          try {
            el.currentTime = target;
          } catch {
            // metadata not seekable yet
          }
        }
      }
      if (curRate > 0) {
        const rate = Math.max(0.25, Math.min(4, curRate));
        if (el.playbackRate !== rate) el.playbackRate = rate;
        startPlay(el);
      } else if (!el.paused) {
        el.pause();
      }
    };

    el.addEventListener('loadedmetadata', handleReady);
    el.addEventListener('canplay', handleReady);
    return () => {
      el.removeEventListener('loadedmetadata', handleReady);
      el.removeEventListener('canplay', handleReady);
      if (!el.paused) el.pause();
      playPendingRef.current = false;
    };
  }, [src]);

  // Sync play/pause, playbackRate, and drift/scrub seeking to timeline state.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const { target, drift } = computeSync(el, playhead);

    if (shuttleRate > 0) {
      const rate = Math.max(0.25, Math.min(4, shuttleRate));
      if (el.playbackRate !== rate) el.playbackRate = rate;
      if (el.readyState >= 1 && !el.seeking && drift > 0.25) {
        try {
          el.currentTime = target;
        } catch {
          // ignore while loading
        }
      }
      startPlay(el);
    } else {
      if (!el.paused) {
        el.pause();
      }
      playPendingRef.current = false;
      if (el.readyState >= 1 && !el.seeking && drift > 0.03) {
        try {
          el.currentTime = target;
        } catch {
          // ignore while loading
        }
      }
    }
  }, [src, playhead, shuttleRate]);

  return (
    <video
      ref={videoRef}
      src={src}
      poster={posterUrl}
      crossOrigin={crossOrigin}
      className="cut-split-slot-media"
      muted
      loop
      playsInline
      preload="auto"
    />
  );
}


/** Real <video>/<img> layer for any non-V1 video lane, kept in sync with the playhead. */
function LaneVideoLayer({
  clip,
  asset,
  playhead,
  playing,
}: {
  clip: VideoClip;
  asset: MediaAsset;
  playhead: number;
  playing: boolean;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || clip.kind === 'image') return;
    const local = Math.max(0, playhead - clip.start);
    const target = clip.reverse
      ? Math.max(0, clip.sourceStart + (clip.duration - local) * clip.speed)
      : clip.sourceStart + local * clip.speed;
    const drift = Math.abs(el.currentTime - target);
    if (!playing || clip.reverse) {
      if (drift > 0.03) {
        try {
          el.currentTime = target;
        } catch {
          // metadata not ready yet
        }
      }
      if (!el.paused) el.pause();
    } else {
      if (drift > 0.35) {
        try {
          el.currentTime = target;
        } catch {
          // metadata not ready yet
        }
      }
      el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
      if (el.paused) void el.play().catch(() => {});
    }
  }, [clip, playhead, playing]);

  const t = clip.transform;
  const fade = computeFadeMultiplier(
    Math.max(0, playhead - clip.start),
    clip.duration,
    clip.fadeIn,
    clip.fadeOut,
  );
  return (
    <div
      id={`cut-viewer-lane-${clip.id}`}
      className="cut-v2-overlay-layer"
      data-lane-clip={clip.id}
      style={{
        zIndex: 'auto',
        opacity: clip.opacity * fade,
        transform: `translate(${t.posX}%, ${t.posY}%) scale(${t.scale}) rotate(${t.rotation}deg)`,
        filter: buildLiveGradeCss(clip.color ?? DEFAULT_COLOR_GRADE).filter,
        mixBlendMode:
          clip.blendMode && clip.blendMode !== 'normal' ? clip.blendMode : undefined,
      }}
    >
      {clip.kind === 'image' ? (
        <img src={asset.url} alt={clip.name} className="cut-v2-media" draggable={false} />
      ) : (
        <video
          ref={ref}
          src={asset.url}
          className="cut-v2-media"
          muted
          playsInline
          preload="auto"
          crossOrigin="anonymous"
        />
      )}
    </div>
  );
}

/** One Canvas 2D layer per text lane, drawn with the shared text engine. */
function TextLayerCanvas({
  laneId,
  z,
  clips,
  stageSize,
  playhead,
  fontTick,
}: {
  laneId: string;
  z: number;
  clips: TextClip[];
  stageSize: { w: number; h: number };
  playhead: number;
  fontTick: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || stageSize.w <= 0 || stageSize.h <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(stageSize.w * dpr);
    const bh = Math.round(stageSize.h * dpr);
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageSize.w, stageSize.h);
    for (const c of clips) {
      drawTextClip(ctx, c, {
        width: stageSize.w,
        height: stageSize.h,
        scale: textScaleForWidth(stageSize.w),
        time: playhead,
      });
    }
  }, [clips, playhead, stageSize, fontTick]);
  return (
    <canvas
      ref={ref}
      className="cut-text-canvas-layer"
      data-layer-lane={laneId}
      data-layer-kind="text"
      aria-hidden="true"
      style={{ width: stageSize.w, height: stageSize.h, zIndex: z }}
    />
  );
}
