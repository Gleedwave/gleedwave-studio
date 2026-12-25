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
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  type ClipTransform,
  type MediaAsset,
  type TextClip,
  type VideoClip,
  type ViewerZoomMode,
  computeFadeMultiplier,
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
  selectedT1Id?: string | null;
  v1ClipsCount: number;
  v1Muted: boolean;
  playhead: number;
  totalDuration: number;
  shuttleRate: number; // 0 = paused, +1/+2/+4 forward, -1/-2/-4 reverse
  safeGuides: boolean;
  aspect9x16?: boolean;
  viewerZoom?: ViewerZoomMode;
  onChangeViewerZoom?: (zoom: ViewerZoomMode) => void;
  transformMode?: boolean;
  onToggleTransformMode?: () => void;
  onUpdateV1Transform?: (clipId: string, patch: Partial<ClipTransform>) => void;
  showPanelToggles?: boolean;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  onToggleLeftPanel?: () => void;
  onToggleRightPanel?: () => void;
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
}

type CanvasInteraction =
  | { kind: 'title-move'; clipId: string }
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

export function ProgramViewer({
  videoRef,
  imageRef,
  activeV1Clip,
  activeV1Asset,
  outgoingV1Clip = null,
  outgoingV1Asset = null,
  activeT1Clips = [],
  selectedT1Id = null,
  v1ClipsCount,
  v1Muted,
  playhead,
  totalDuration,
  shuttleRate,
  safeGuides,
  aspect9x16 = false,
  viewerZoom = 'fit',
  onChangeViewerZoom,
  transformMode = false,
  onToggleTransformMode,
  onUpdateV1Transform,
  showPanelToggles = false,
  leftCollapsed = false,
  rightCollapsed = false,
  onToggleLeftPanel,
  onToggleRightPanel,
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
}: ProgramViewerProps) {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef<CanvasInteraction | null>(null);

  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const isPlaying = shuttleRate !== 0;

  // Compute live visual style: Transform + Crop + Color Grade + Fades + Live Transitions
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

      // Prepare outgoing clip still frame (last extracted frame or image URL)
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
    mediaStyle = {
      opacity: Math.max(0, Math.min(1, activeV1Clip.opacity * fade * transOpacity)),
      filter: gradeCss.filter,
      transform: `translate(${tr.posX + transSlideX}%, ${tr.posY}%) scale(${tr.scale}) rotate(${tr.rotation}deg)`,
      clipPath: `inset(${tr.cropTop}% ${tr.cropRight}% ${tr.cropBottom}% ${tr.cropLeft}%)`,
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
    <section className="cut-center-stage" aria-label="Program Viewer">
      <div
        className={`cut-stage-canvas-area ${viewerZoom === '100' ? 'zoom-100' : ''}`}
      >
        <div className={`cut-preview-frame zoom-${viewerZoom}`}>
          <div
            ref={stageBoxRef}
            className={`cut-preview-box-16x9 ${aspect9x16 ? 'vertical-9x16' : ''} zoom-${viewerZoom}`}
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
                  <div style={{ fontSize: '0.9rem', fontWeight: 650, color: '#f8fafc' }}>
                    {v1ClipsCount === 0
                      ? 'Program Monitor · Offline'
                      : 'Playhead over empty gap'}
                  </div>
                  <div style={{ fontSize: '0.75rem', maxWidth: 320 }}>
                    Click any Built-In Sample Clip in the Media bin or import a
                    video to start editing, grading, and delivering.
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

            {/* Action & Title Safe-Area Guides */}
            {safeGuides && (
              <div className="cut-safe-guides" aria-hidden="true">
                <div className="cut-safe-action" />
                <div className="cut-safe-title" />
                <div className="cut-safe-cross-h" />
                <div className="cut-safe-cross-v" />
              </div>
            )}

            {/* On-Canvas V1 Transform Bounding Box (drag to move, corner handles to scale) */}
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

            {/* Draggable + Resizable + Inline-Editable Live T1 Titles & Lower-Thirds */}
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
          </div>
        </div>
      </div>

      {/* Pro Transport, J/K/L Shuttle, Transform & Viewer Zoom Bar */}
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
          {shuttleRate !== 0 && (
            <span className="cut-shuttle-badge mono">
              {shuttleRate > 0 ? `+${shuttleRate}x` : `${shuttleRate}x`}
            </span>
          )}
        </div>

        <div
          className="mono"
          style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.02em' }}
        >
          {fmtTimecode(playhead)}{' '}
          <span style={{ opacity: 0.45 }}>/ {fmtTimecode(totalDuration)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {showPanelToggles && onToggleLeftPanel && (
            <button
              id="cut-toggle-left-panel-btn"
              type="button"
              className={`cut-dark-btn ${leftCollapsed ? 'primary' : ''}`}
              title={leftCollapsed ? 'Show Media/Effects panel' : 'Collapse Media/Effects panel'}
              onClick={onToggleLeftPanel}
            >
              {leftCollapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
            </button>
          )}

          {onToggleTransformMode && (
            <button
              id="cut-transform-box-btn"
              type="button"
              className={`cut-dark-btn ${transformMode ? 'primary' : ''}`}
              title="Toggle On-Canvas V1 Transform Box (move & corner scale)"
              onClick={onToggleTransformMode}
              disabled={!activeV1Clip}
            >
              <Move size={12} /> Transform
            </button>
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

          <button
            id="cut-safe-guides-btn"
            type="button"
            className={`cut-dark-btn ${safeGuides ? 'primary' : ''}`}
            title="Toggle Action/Title Safe Guides"
            onClick={onToggleSafeGuides}
          >
            <Frame size={12} /> Safe
          </button>
          <span
            className="mono"
            style={{ fontSize: '0.68rem', color: '#94a3b8', padding: '0 2px' }}
          >
            {aspect9x16 ? '9:16' : '16:9'}
          </span>

          {showPanelToggles && onToggleRightPanel && (
            <button
              id="cut-toggle-right-panel-btn"
              type="button"
              className={`cut-dark-btn ${rightCollapsed ? 'primary' : ''}`}
              title={rightCollapsed ? 'Show Inspector panel' : 'Collapse Inspector panel'}
              onClick={onToggleRightPanel}
            >
              {rightCollapsed ? <PanelRightOpen size={13} /> : <PanelRightClose size={13} />}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
