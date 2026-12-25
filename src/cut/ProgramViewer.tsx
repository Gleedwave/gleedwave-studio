import {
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
} from 'lucide-react';
import {
  DEFAULT_CAPTION_STYLE,
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  type AspectRatioPreset,
  type CaptionCue,
  type CaptionStyle,
  type ClipTransform,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type TextClip,
  type VideoClip,
  type ViewerZoomMode,
  computeFadeMultiplier,
  fmtMonitorTime,
  fmtTimecode,
} from './types';
import { buildLiveGradeCss } from './colorUtils';

interface ProgramViewerProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  activeV1Clip: VideoClip | null;
  activeV1Asset: MediaAsset | null;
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
  onEditTextOverlay?: (clipId: string, text: string) => void;
  onSelectTextOverlay: (clipId: string) => void;
  onSelectOverlayElement?: (clipId: string) => void;
  onDragOverlayElement?: (clipId: string, posX: number, posY: number) => void;
}

type CanvasInteraction =
  | { kind: 'title-move'; clipId: string }
  | { kind: 'overlay-move'; clipId: string }
  | {
      kind: 'title-resize';
      clipId: string;
      startClientX: number;
      startClientY: number;
      origFontSize: number;
    }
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
  return 'ratio-16x9';
}

export function ProgramViewer({
  videoRef,
  imageRef,
  activeV1Clip,
  activeV1Asset,
  outgoingV1Clip = null,
  outgoingV1Asset = null,
  activeT1Clips = [],
  activeO1Clips = [],
  activeCaptions = [],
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reframePopoverOpen, setReframePopoverOpen] = useState(false);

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

  // Compute live visual style: Transform + Flip + Keyframe Zoom + Mask + Blend + Crop + Color Grade + Fades + Transitions
  let mediaStyle: React.CSSProperties | undefined;
  let outgoingStyle: React.CSSProperties | undefined;
  let outgoingSrc: string | null = null;
  let tintOverlay = 'transparent';
  let vignetteOpacity = 0;
  let dipBlackOpacity = 0;
  let activeTransitionLabel: string | null = null;

  if (activeV1Clip) {
    const localTime = Math.max(0, playhead - activeV1Clip.start);
    const fade = computeFadeMultiplier(
      localTime,
      activeV1Clip.duration,
      activeV1Clip.fadeIn,
      activeV1Clip.fadeOut,
    );
    const gradeCss = buildLiveGradeCss(activeV1Clip.color ?? DEFAULT_COLOR_GRADE);
    tintOverlay = gradeCss.tintOverlay;
    vignetteOpacity = gradeCss.vignetteOpacity;

    // Live Transition In envelope (Cross Dissolve / Dip to Black / Slide Push)
    let transOpacity = 1;
    let transSlideX = 0;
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
          const outGrade = buildLiveGradeCss(
            outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE,
          );
          outgoingStyle = {
            opacity: Math.max(0, 1 - p),
            filter: outGrade.filter,
          };
        }
      } else if (activeV1Clip.transitionIn === 'dip-to-black') {
        activeTransitionLabel = `Dip to Black · ${pct}%`;
        if (p < 0.5) {
          const outP = 1 - p * 2;
          transOpacity = 0;
          dipBlackOpacity = 1 - outP;
          if (outgoingSrc && outgoingV1Clip) {
            const outGrade = buildLiveGradeCss(
              outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE,
            );
            outgoingStyle = {
              opacity: Math.max(0, outP),
              filter: outGrade.filter,
            };
          }
        } else {
          const inP = (p - 0.5) * 2;
          transOpacity = inP;
          dipBlackOpacity = 1 - inP;
        }
      } else if (activeV1Clip.transitionIn === 'slide-left') {
        activeTransitionLabel = `Slide Push · ${pct}%`;
        transSlideX = (1 - p) * 100;
        if (outgoingSrc && outgoingV1Clip) {
          const outGrade = buildLiveGradeCss(
            outgoingV1Clip.color ?? DEFAULT_COLOR_GRADE,
          );
          outgoingStyle = {
            opacity: Math.max(0.15, 1 - p * 0.4),
            filter: outGrade.filter,
            transform: `translateX(${(-p * 35).toFixed(2)}%)`,
          };
        }
      }
    }

    const tr = activeV1Clip.transform ?? DEFAULT_TRANSFORM;
    const kfScale = activeV1Clip.keyframeZoom
      ? 1 + 0.14 * Math.min(1, localTime / Math.max(0.1, activeV1Clip.duration))
      : 1;
    const sx = (activeV1Clip.flipH ? -1 : 1) * tr.scale * kfScale;
    const sy = (activeV1Clip.flipV ? -1 : 1) * tr.scale * kfScale;

    let clipPath = `inset(${tr.cropTop}% ${tr.cropRight}% ${tr.cropBottom}% ${tr.cropLeft}%)`;
    if (activeV1Clip.maskShape === 'circle') {
      clipPath = 'circle(42% at 50% 50%)';
    } else if (activeV1Clip.maskShape === 'oval') {
      clipPath = 'ellipse(44% 36% at 50% 50%)';
    } else if (activeV1Clip.maskShape === 'rounded') {
      clipPath = `inset(${Math.max(4, tr.cropTop)}% ${Math.max(4, tr.cropRight)}% ${Math.max(4, tr.cropBottom)}% ${Math.max(4, tr.cropLeft)}% round 20px)`;
    } else if (activeV1Clip.maskShape === 'split-left') {
      clipPath = 'inset(0% 50% 0% 0%)';
    }

    mediaStyle = {
      opacity: Math.max(0, Math.min(1, activeV1Clip.opacity * fade * transOpacity)),
      filter: gradeCss.filter,
      transform: `translate(${tr.posX + transSlideX}%, ${tr.posY}%) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${tr.rotation}deg)`,
      clipPath,
      objectFit: reframeMode === 'fill' ? 'cover' : 'contain',
      objectPosition: `${reframeFocusX}% ${reframeFocusY}%`,
      mixBlendMode:
        activeV1Clip.blendMode && activeV1Clip.blendMode !== 'normal'
          ? activeV1Clip.blendMode
          : undefined,
    };
  }

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const inter = interactionRef.current;
    const box = stageBoxRef.current;
    if (!inter || !box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (inter.kind === 'title-move') {
      const posX = Math.round(
        Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100)),
      );
      const posY = Math.round(
        Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)),
      );
      onDragTextOverlay(inter.clipId, posX, posY);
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
      const dx = e.clientX - inter.startClientX;
      const dy = e.clientY - inter.startClientY;
      const delta = (dx + dy) * 0.22;
      const nextSize = Math.round(
        Math.max(14, Math.min(72, inter.origFontSize + delta)),
      );
      onResizeTextOverlay(inter.clipId, nextSize);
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
  };

  const commitInlineEdit = () => {
    if (editingTitleId && onEditTextOverlay) {
      const trimmed = editingDraft.trim();
      if (trimmed) onEditTextOverlay(editingTitleId, trimmed);
    }
    setEditingTitleId(null);
  };

  const activeTransform = activeV1Clip?.transform ?? DEFAULT_TRANSFORM;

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
            className={`cut-preview-box-16x9 ${aspectClassName(aspectRatio)} zoom-${viewerZoom}`}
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
                    Click any clip in <strong>My Stocks</strong> or import media to
                    begin editing in real time.
                  </div>
                </div>
              </>
            )}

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
                }}
              />
            )}

            {/* Live Dip-to-Black Transition Veil */}
            {dipBlackOpacity > 0.01 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 4,
                  background: `rgba(0, 0, 0, ${dipBlackOpacity})`,
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* Active Transition Live Badge */}
            {activeTransitionLabel && (
              <div className="cut-live-trans-badge mono" aria-live="polite">
                {activeTransitionLabel}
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

            {/* Live O1 Overlay / Graphic Elements (z-index: 11) */}
            {(activeO1Clips ?? []).map((oClip) => {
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
            })}

            {/* Draggable + Resizable + Inline-Editable Live T1 Titles (z-index: 12) */}
            {(activeT1Clips ?? []).map((tClip) => {
              const localT = Math.max(0, playhead - tClip.start);
              const fade = computeFadeMultiplier(
                localT,
                tClip.duration,
                tClip.fadeIn,
                tClip.fadeOut,
              );
              const isSelected = selectedT1Id === tClip.id;
              const isEditing = editingTitleId === tClip.id;
              const usePill = tClip.pillBg !== false;
              const useShadow = tClip.textShadow !== false;

              return (
                <div
                  key={tClip.id}
                  id={`cut-viewer-title-${tClip.id}`}
                  className={`cut-draggable-title ${isSelected ? 'selected' : ''}`}
                  title="Drag to move · Drag corner to scale · Double-click to edit text"
                  onPointerDown={(e) => {
                    if (isEditing) return;
                    e.stopPropagation();
                    onSelectTextOverlay(tClip.id);
                    interactionRef.current = { kind: 'title-move', clipId: tClip.id };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectTextOverlay(tClip.id);
                    setEditingTitleId(tClip.id);
                    setEditingDraft(tClip.text);
                  }}
                  style={{
                    left: `${tClip.posX}%`,
                    top: `${tClip.posY}%`,
                    color: tClip.color,
                    background: usePill ? tClip.bgColor : 'transparent',
                    textShadow: useShadow
                      ? '0 2px 10px rgba(0, 0, 0, 0.72)'
                      : 'none',
                    fontFamily: tClip.fontFamily || undefined,
                    fontSize: `${tClip.fontSize}px`,
                    opacity: Math.max(0, Math.min(1, tClip.opacity * fade)),
                  }}
                >
                  {isEditing ? (
                    <input
                      id="cut-inline-title-input"
                      type="text"
                      autoFocus
                      value={editingDraft}
                      onChange={(e) => setEditingDraft(e.target.value)}
                      onBlur={commitInlineEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitInlineEdit();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingTitleId(null);
                        }
                      }}
                      className="cut-inline-title-input"
                      style={{
                        color: tClip.color,
                        fontFamily: tClip.fontFamily || undefined,
                        fontSize: `${tClip.fontSize}px`,
                      }}
                    />
                  ) : (
                    <div>{tClip.text}</div>
                  )}
                  {tClip.subtitle && (
                    <div
                      style={{
                        fontSize: `${Math.max(12, Math.round(tClip.fontSize * 0.56))}px`,
                        fontWeight: 500,
                        opacity: 0.88,
                        marginTop: 2,
                      }}
                    >
                      {tClip.subtitle}
                    </div>
                  )}

                  {isSelected && onResizeTextOverlay && !isEditing && (
                    <span
                      className="cut-title-resize-handle"
                      title="Drag to scale title size"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        interactionRef.current = {
                          kind: 'title-resize',
                          clipId: tClip.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origFontSize: tClip.fontSize,
                        };
                      }}
                    />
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
                    className={`cut-live-caption-pill ${captionStyle.pillBg ? 'has-pill' : ''} ${captionStyle.outline ? 'has-outline' : ''}`}
                    style={{
                      fontFamily: captionStyle.fontFamily || undefined,
                      fontSize: `${captionStyle.fontSize}px`,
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

      {/* VN-Style Slim Info Strip Directly Beneath Preview Frame */}
      <div className="vn-monitor-info-strip" aria-label="Monitor Info Strip">
        <div className="vn-monitor-time mono" id="vn-monitor-timecode">
          <span className="current">{fmtMonitorTime(playhead)}</span>
          <span className="sep">/</span>
          <span className="total">{fmtMonitorTime(totalDuration)}</span>
          {shuttleRate !== 0 && (
            <span className="cut-shuttle-badge mono" style={{ marginLeft: 6 }}>
              {shuttleRate > 0 ? `+${shuttleRate}x` : `${shuttleRate}x`}
            </span>
          )}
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
            >
              <option value="16:9">16:9 · Landscape</option>
              <option value="9:16">9:16 · Shorts/Reels</option>
              <option value="1:1">1:1 · Square</option>
              <option value="4:5">4:5 · Portrait</option>
            </select>
          )}

          {onChangeReframeMode && (
            <button
              id="cut-reframe-mode-btn"
              type="button"
              className={`vn-reframe-pill ${reframeMode === 'fill' ? 'active' : ''}`}
              title="Toggle Reframe scaling: Fit (letterbox) vs Fill (crop to frame)"
              onClick={() =>
                onChangeReframeMode(reframeMode === 'fill' ? 'fit' : 'fill')
              }
            >
              {reframeMode === 'fill' ? 'Fill' : 'Fit'}
            </button>
          )}

          {onChangeReframeFocus && (
            <div className="vn-reframe-anchor">
              <button
                id="cut-reframe-focal-btn"
                type="button"
                className={`vn-strip-btn ${reframePopoverOpen ? 'active' : ''}`}
                title={`Reframe Focal Point (X ${reframeFocusX}%, Y ${reframeFocusY}%)`}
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
                    <span>Auto-Reframe Focus</span>
                    <button
                      id="cut-reframe-reset-btn"
                      type="button"
                      className="cut-micro-btn"
                      title="Center focal point"
                      onClick={() => onChangeReframeFocus(50, 50)}
                    >
                      <RotateCcw size={10} /> Center
                    </button>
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

          {onChangeViewerZoom && (
            <div className="cut-zoom-segmented" role="group" aria-label="Viewer zoom">
              {(
                [
                  ['fit', 'Fit'],
                  ['50', '50%'],
                  ['100', '100%'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  id={`cut-viewer-zoom-${mode}`}
                  type="button"
                  className={`cut-zoom-seg-btn ${viewerZoom === mode ? 'active' : ''}`}
                  onClick={() => onChangeViewerZoom(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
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

      {/* Optional Transport Bar (shown on Color page; Edit page uses the Resolve Middle Action Toolbar) */}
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
