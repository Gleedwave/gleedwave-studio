import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Frame,
  Film,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_TRANSFORM,
  type MediaAsset,
  type TextClip,
  type VideoClip,
  computeFadeMultiplier,
  fmtTimecode,
} from './types';
import { buildLiveGradeCss } from './colorUtils';

interface ProgramViewerProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  activeV1Clip: VideoClip | null;
  activeV1Asset: MediaAsset | null;
  activeT1Clips: TextClip[];
  v1ClipsCount: number;
  v1Muted: boolean;
  playhead: number;
  totalDuration: number;
  shuttleRate: number; // 0 = paused, +1/+2/+4 forward, -1/-2/-4 reverse
  safeGuides: boolean;
  aspect9x16?: boolean;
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
  onSelectTextOverlay: (clipId: string) => void;
}

export function ProgramViewer({
  videoRef,
  imageRef,
  activeV1Clip,
  activeV1Asset,
  activeT1Clips = [],
  v1ClipsCount,
  v1Muted,
  playhead,
  totalDuration,
  shuttleRate,
  safeGuides,
  aspect9x16 = false,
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
  onSelectTextOverlay,
}: ProgramViewerProps) {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingTitleIdRef = useRef<string | null>(null);

  const isPlaying = shuttleRate !== 0;

  // Compute live visual style: Transform + Crop + Color Grade + Fades + Transition
  let mediaStyle: React.CSSProperties | undefined;
  let tintOverlay = 'transparent';
  let vignetteOpacity = 0;
  let dipBlackOpacity = 0;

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

    // Live Transition In envelope
    let transOpacity = 1;
    let transSlideX = 0;
    if (
      activeV1Clip.transitionIn !== 'none' &&
      activeV1Clip.transitionDuration > 0.05 &&
      localTime < activeV1Clip.transitionDuration
    ) {
      const p = Math.max(0, Math.min(1, localTime / activeV1Clip.transitionDuration));
      if (activeV1Clip.transitionIn === 'cross-dissolve') {
        transOpacity = p;
      } else if (activeV1Clip.transitionIn === 'dip-to-black') {
        dipBlackOpacity = 1 - p;
      } else if (activeV1Clip.transitionIn === 'slide-left') {
        transSlideX = (1 - p) * 100;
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

  const updateTitlePos = (e: ReactPointerEvent<HTMLDivElement>) => {
    const id = draggingTitleIdRef.current;
    const box = stageBoxRef.current;
    if (!id || !box) return;
    const rect = box.getBoundingClientRect();
    const posX = Math.round(
      Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100)),
    );
    const posY = Math.round(
      Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100)),
    );
    onDragTextOverlay(id, posX, posY);
  };

  return (
    <section className="cut-center-stage" aria-label="Program Viewer">
      <div className="cut-stage-canvas-area">
        <div className="cut-preview-frame">
          <div
            ref={stageBoxRef}
            className={`cut-preview-box-16x9 ${aspect9x16 ? 'vertical-9x16' : ''}`}
            onPointerMove={updateTitlePos}
            onPointerUp={() => {
              draggingTitleIdRef.current = null;
            }}
          >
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
                    Import clips in the Media Pool or click Sample Video to start
                    editing, grading, and delivering.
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
                  background: `rgba(0, 0, 0, ${dipBlackOpacity})`,
                  pointerEvents: 'none',
                }}
              />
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

            {/* Draggable Live T1 Titles & Lower-Thirds */}
            {activeT1Clips.map((tClip) => {
              const localT = Math.max(0, playhead - tClip.start);
              const fade = computeFadeMultiplier(
                localT,
                tClip.duration,
                tClip.fadeIn,
                tClip.fadeOut,
              );
              return (
                <div
                  key={tClip.id}
                  className="cut-draggable-title"
                  title="Drag to reposition title overlay"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectTextOverlay(tClip.id);
                    draggingTitleIdRef.current = tClip.id;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  style={{
                    left: `${tClip.posX}%`,
                    top: `${tClip.posY}%`,
                    color: tClip.color,
                    background: tClip.bgColor,
                    fontSize: `${tClip.fontSize}px`,
                    opacity: Math.max(0, Math.min(1, tClip.opacity * fade)),
                  }}
                >
                  <div>{tClip.text}</div>
                  {tClip.subtitle && (
                    <div
                      style={{
                        fontSize: `${Math.max(12, Math.round(tClip.fontSize * 0.56))}px`,
                        fontWeight: 500,
                        opacity: 0.86,
                        marginTop: 2,
                      }}
                    >
                      {tClip.subtitle}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pro Transport & J/K/L Shuttle Bar */}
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

        <div className="mono" style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.02em' }}>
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
          <button
            id="cut-safe-guides-btn"
            type="button"
            className={`cut-dark-btn ${safeGuides ? 'primary' : ''}`}
            title="Toggle Action/Title Safe Guides"
            onClick={onToggleSafeGuides}
          >
            <Frame size={12} /> Safe
          </button>
          <span className="mono" style={{ fontSize: '0.68rem', color: '#94a3b8', padding: '0 2px' }}>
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
