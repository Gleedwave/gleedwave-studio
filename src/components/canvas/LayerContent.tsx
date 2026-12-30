import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Play, Pause, Square, Volume2, VolumeX, Film } from 'lucide-react';
import {
  buildBackgroundCss,
  buildShapeFillDef,
  buildShapeInnerSvg,
  buildTextureOverlayCss,
  getImageClipPathCss,
} from './shapeSvg';
import type { CanvasLayer, CanvasPageData } from './types';
import {
  buildCircularSealBadgeSvg,
  buildInterlockingMonogramSvg,
  fetchLogoMarkSvg,
  getCachedLogoMarkSvg,
  renderEditableLetterMarkSvg,
} from '../../utils/logoMarksLibrary';

export interface VideoPlaybackHandle {
  play: () => void;
  pause: () => void;
  togglePlayPause: () => void;
  stop: () => void;
}

export function formatMediaTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface VideoLayerVisualProps {
  layer: CanvasLayer;
  scale: number;
  shadowCss?: string;
  interactive?: boolean;
  selected?: boolean;
  onToggleMute?: (muted: boolean) => void;
  registerVideoHandle?: (layerId: string, handle: VideoPlaybackHandle | null) => void;
}

function VideoLayerVisual({
  layer,
  scale,
  shadowCss,
  interactive = false,
  selected = false,
  onToggleMute,
  registerVideoHandle,
}: VideoLayerVisualProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(layer.durationSec ?? 0);
  const [localMuted, setLocalMuted] = useState<boolean>(Boolean(layer.muted));

  const isMuted = onToggleMute ? Boolean(layer.muted) : localMuted;

  useEffect(() => {
    setLocalMuted(Boolean(layer.muted));
  }, [layer.muted]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (typeof layer.durationSec === 'number' && layer.durationSec > 0 && duration <= 0) {
      setDuration(layer.durationSec);
    }
  }, [layer.durationSec, duration]);

  const setMutedState = useCallback(
    (nextMuted: boolean) => {
      if (videoRef.current) {
        videoRef.current.muted = nextMuted;
      }
      setLocalMuted(nextMuted);
      onToggleMute?.(nextMuted);
    },
    [onToggleMute],
  );

  const play = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.ended) {
      vid.currentTime = 0;
      setCurrentTime(0);
    }
    const promise = vid.play();
    if (promise && typeof promise.catch === 'function') {
      void promise.catch(() => {
        // Fallback: if browser blocks unmuted playback, mute and retry cleanly
        vid.muted = true;
        setLocalMuted(true);
        onToggleMute?.(true);
        void vid.play().catch(() => {});
      });
    }
  }, [onToggleMute]);

  const pause = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.pause();
    setIsPlaying(false);
    setCurrentTime(vid.currentTime || 0);
  }, []);

  const stop = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.pause();
    vid.currentTime = 0;
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const togglePlayPause = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused || vid.ended) {
      play();
    } else {
      pause();
    }
  }, [play, pause]);

  useEffect(() => {
    if (!interactive || !registerVideoHandle) return;
    registerVideoHandle(layer.id, { play, pause, togglePlayPause, stop });
    return () => {
      registerVideoHandle(layer.id, null);
    };
  }, [interactive, registerVideoHandle, layer.id, play, pause, togglePlayPause, stop]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (vid) {
        setCurrentTime(vid.currentTime || 0);
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          setDuration(vid.duration);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const f = layer.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
  const filterParts = [
    f.brightness !== 100 ? `brightness(${f.brightness}%)` : '',
    f.contrast !== 100 ? `contrast(${f.contrast}%)` : '',
    f.saturation !== 100 ? `saturate(${f.saturation}%)` : '',
    f.blur > 0 ? `blur(${f.blur * scale}px)` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const flipTransform =
    layer.flipH || layer.flipV
      ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})`
      : undefined;

  const displayDuration =
    Number.isFinite(duration) && duration > 0 ? duration : (layer.durationSec ?? 0);

  return (
    <div
      className="cnv-video-layer-wrap"
      style={{
        width: '100%',
        height: '100%',
        borderRadius: (layer.radius ?? 0) * scale,
        overflow: 'hidden',
        boxShadow: shadowCss,
        background: '#0f172a',
        position: 'relative',
      }}
    >
      {layer.src ? (
        <video
          ref={videoRef}
          data-layer-video-id={interactive ? layer.id : undefined}
          src={layer.src}
          poster={layer.poster}
          crossOrigin="anonymous"
          playsInline
          loop={layer.loop !== false}
          muted={isMuted}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            if (Number.isFinite(vid.duration) && vid.duration > 0) {
              setDuration(vid.duration);
            }
          }}
          onDurationChange={(e) => {
            const vid = e.currentTarget;
            if (Number.isFinite(vid.duration) && vid.duration > 0) {
              setDuration(vid.duration);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime || 0);
          }}
          onSeeked={(e) => {
            setCurrentTime(e.currentTarget.currentTime || 0);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={(e) => {
            if (!e.currentTarget.loop) {
              setIsPlaying(false);
            }
          }}
          style={{
            width: '100%',
            height: '100%',
            objectFit: layer.fit ?? 'cover',
            display: 'block',
            transform: flipTransform,
            filter: filterParts || undefined,
            pointerEvents: 'none',
          }}
        />
      ) : (
        <div className="cnv-video-empty-placeholder">
          <Film size={24} />
        </div>
      )}

      {interactive && (
        <div
          className={`cnv-video-transport ${selected ? 'visible' : ''}`}
          role="group"
          aria-label="Video playback controls"
          data-video-transport={layer.id}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`cnv-video-ctrl-btn ${isPlaying ? 'active' : ''}`}
            data-video-control="play-pause"
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            onClick={togglePlayPause}
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>

          <button
            type="button"
            className="cnv-video-ctrl-btn"
            data-video-control="stop"
            aria-label="Stop video"
            title="Stop (reset to 0:00)"
            onClick={stop}
          >
            <Square size={11} />
          </button>

          <span className="cnv-video-time mono" data-video-control="time">
            {formatMediaTime(currentTime)} / {formatMediaTime(displayDuration)}
          </span>

          <button
            type="button"
            className={`cnv-video-ctrl-btn ${isMuted ? 'muted' : ''}`}
            data-video-control="mute"
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            title={isMuted ? 'Unmute' : 'Mute'}
            onClick={() => setMutedState(!isMuted)}
          >
            {isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
        </div>
      )}
    </div>
  );
}

interface LayerVisualProps {
  layer: CanvasLayer;
  scale?: number;
  editing?: boolean;
  interactive?: boolean;
  selected?: boolean;
  onChangeText?: (next: string) => void;
  onFinishEdit?: () => void;
  onToggleMute?: (muted: boolean) => void;
  registerVideoHandle?: (layerId: string, handle: VideoPlaybackHandle | null) => void;
}

export function LayerVisual({
  layer,
  scale = 1,
  editing = false,
  interactive = false,
  selected = false,
  onChangeText,
  onFinishEdit,
  onToggleMute,
  registerVideoHandle,
}: LayerVisualProps) {
  const uid = useId().replace(/:/g, '');
  const [loadedLogoSvg, setLoadedLogoSvg] = useState<{ url: string; svg: string } | null>(() => {
    if (layer.logoMarkUrl && !layer.customSvg) {
      const cached = getCachedLogoMarkSvg(layer.logoMarkUrl);
      if (cached) return { url: layer.logoMarkUrl, svg: cached };
    }
    return null;
  });

  useEffect(() => {
    if (layer.kind !== 'shape' || layer.shapeType !== 'custom-svg') return;
    if (!layer.logoMarkUrl || layer.customSvg) return;
    const cached = getCachedLogoMarkSvg(layer.logoMarkUrl);
    if (cached) {
      setLoadedLogoSvg({ url: layer.logoMarkUrl, svg: cached });
      return;
    }
    let cancelled = false;
    void fetchLogoMarkSvg(layer.logoMarkUrl).then((svg) => {
      if (!cancelled && svg && layer.logoMarkUrl) {
        setLoadedLogoSvg({ url: layer.logoMarkUrl, svg });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [layer.kind, layer.shapeType, layer.logoMarkUrl, layer.customSvg]);

  const shadowCss =
    layer.shadow?.enabled
      ? `${layer.shadow.offsetX * scale}px ${layer.shadow.offsetY * scale}px ${layer.shadow.blur * scale}px ${layer.shadow.color}`
      : undefined;

  if (layer.kind === 'shape') {
    const gradId = `shg-${uid}`;
    const { def, fillRef } = buildShapeFillDef(layer, gradId);
    const resolvedCustomSvg = layer.editableLetterMark
      ? renderEditableLetterMarkSvg(layer.editableLetterMark, uid)
      : layer.interlockingMonogram
        ? buildInterlockingMonogramSvg(
            layer.interlockingMonogram,
            uid,
            layer.interlockingMonogram.cutoutColor === 'transparent',
          )
        : layer.circularBadge
          ? buildCircularSealBadgeSvg(layer.circularBadge, uid)
          : layer.customSvg ??
            (layer.logoMarkUrl && loadedLogoSvg?.url === layer.logoMarkUrl
              ? loadedLogoSvg.svg
              : layer.logoMarkUrl
                ? getCachedLogoMarkSvg(layer.logoMarkUrl) ?? undefined
                : undefined);
    const inner = buildShapeInnerSvg(
      layer.shapeType ?? 'rect',
      layer.w,
      layer.h,
      fillRef,
      layer.stroke ?? 'transparent',
      layer.strokeWidth ?? 0,
      layer.radius ?? 0,
      layer.pathData,
      resolvedCustomSvg,
    );
    const filterParts = [
      shadowCss ? `drop-shadow(${shadowCss})` : '',
      layer.layerBlur && layer.layerBlur > 0 ? `blur(${layer.layerBlur * scale}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const flipTransform =
      layer.flipH || layer.flipV
        ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})`
        : undefined;
    return (
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${layer.w} ${layer.h}`}
        preserveAspectRatio="none"
        style={{
          display: 'block',
          overflow: 'visible',
          filter: filterParts || undefined,
          transform: flipTransform,
        }}
        dangerouslySetInnerHTML={{
          __html: `${def ? `<defs>${def}</defs>` : ''}${inner}`,
        }}
      />
    );
  }

  if (layer.kind === 'image') {
    const f = layer.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    const filterParts = [
      f.brightness !== 100 ? `brightness(${f.brightness}%)` : '',
      f.contrast !== 100 ? `contrast(${f.contrast}%)` : '',
      f.saturation !== 100 ? `saturate(${f.saturation}%)` : '',
      f.blur > 0 ? `blur(${f.blur * scale}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const flipTransform =
      layer.flipH || layer.flipV
        ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})`
        : undefined;

    const clipPathCss = getImageClipPathCss(layer.clipMask);
    const hasClipMask = Boolean(clipPathCss);
    const featherPct =
      typeof layer.featherBottom === 'number' && layer.featherBottom > 0
        ? Math.min(60, Math.max(0, layer.featherBottom))
        : 0;
    const featherMaskCss =
      featherPct > 0
        ? `linear-gradient(to bottom, #000 0%, #000 ${100 - featherPct}%, transparent 100%)`
        : undefined;

    const cr = layer.cropRect;
    const hasCrop = Boolean(cr && cr.w > 0.01 && cr.h > 0.01 && (cr.w < 0.999 || cr.h < 0.999 || cr.x > 0.001 || cr.y > 0.001));
    const grainOp =
      typeof layer.grainOpacity === 'number' && layer.grainOpacity > 0
        ? Math.min(0.4, layer.grainOpacity)
        : 0;

    // For clipped masks (e.g. torn-paper), apply shadow on an outer wrapper using drop-shadow
    // so the shadow follows the exact torn/polygon edge instead of the rectangular box.
    const innerContent = (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: hasClipMask ? 0 : (layer.radius ?? 0) * scale,
          overflow: 'hidden',
          boxShadow: hasClipMask ? undefined : shadowCss,
          clipPath: clipPathCss,
          WebkitClipPath: clipPathCss,
          maskImage: featherMaskCss,
          WebkitMaskImage: featherMaskCss,
          background: layer.src ? 'transparent' : 'rgba(148,163,184,0.2)',
        }}
      >
        {layer.src ? (
          <img
            src={layer.src}
            alt={layer.name}
            draggable={false}
            crossOrigin="anonymous"
            style={
              hasCrop && cr
                ? {
                    position: 'absolute',
                    width: `${(1 / cr.w) * 100}%`,
                    height: `${(1 / cr.h) * 100}%`,
                    left: `${-(cr.x / cr.w) * 100}%`,
                    top: `${-(cr.y / cr.h) * 100}%`,
                    objectFit: 'cover',
                    display: 'block',
                    transform: flipTransform,
                    filter: filterParts || undefined,
                    pointerEvents: 'none',
                  }
                : {
                    width: '100%',
                    height: '100%',
                    objectFit: layer.fit ?? 'cover',
                    display: 'block',
                    transform: flipTransform,
                    filter: filterParts || undefined,
                    pointerEvents: 'none',
                  }
            }
          />
        ) : null}
        {grainOp > 0 && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              opacity: grainOp,
              mixBlendMode: 'overlay',
              backgroundImage:
                'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27140%27 height=%27140%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence type=%27fractalNoise%27 baseFrequency=%270.85%27 numOctaves=%273%27 stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect width=%27100%25%27 height=%27100%25%27 filter=%27url(%23n)%27 opacity=%270.9%27/%3E%3C/svg%3E")',
              backgroundSize: '140px 140px',
            }}
          />
        )}
      </div>
    );

    if (hasClipMask && shadowCss) {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            filter: `drop-shadow(${shadowCss})`,
          }}
        >
          {innerContent}
        </div>
      );
    }

    return innerContent;
  }

  if (layer.kind === 'video') {
    return (
      <VideoLayerVisual
        layer={layer}
        scale={scale}
        shadowCss={shadowCss}
        interactive={interactive}
        selected={selected}
        onToggleMute={onToggleMute}
        registerVideoHandle={registerVideoHandle}
      />
    );
  }

  // Text layer
  const fontSize = (layer.fontSize ?? 48) * scale;
  const letterSpacing = (layer.letterSpacing ?? 0) * scale;
  const padX = layer.textBgEnabled ? (layer.textBgPaddingX ?? 20) * scale : 0;
  const padY = layer.textBgEnabled ? (layer.textBgPaddingY ?? 10) * scale : 0;
  const bgRadius = layer.textBgEnabled ? (layer.textBgRadius ?? 16) * scale : 0;
  const outlineW = (layer.textOutlineWidth ?? 0) * scale;

  const textDir = layer.textDirection ?? 'auto';
  const textStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    fontFamily: layer.fontFamily,
    fontSize,
    fontWeight: layer.fontWeight ?? 700,
    fontStyle: layer.fontStyle ?? 'normal',
    textDecoration: layer.textDecoration ?? 'none',
    textAlign: layer.textAlign ?? 'left',
    direction: textDir === 'auto' ? undefined : textDir,
    unicodeBidi: textDir === 'auto' ? 'plaintext' : 'embed',
    lineHeight: layer.lineHeight ?? 1.18,
    letterSpacing,
    color: layer.color ?? '#0f172a',
    backgroundColor: layer.textBgEnabled ? (layer.textBgColor ?? '#2563eb') : 'transparent',
    borderRadius: bgRadius,
    padding: `${padY}px ${padX}px`,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    overflow: 'visible',
    boxSizing: 'border-box',
    textShadow: shadowCss,
    WebkitTextStroke:
      outlineW > 0 ? `${outlineW}px ${layer.textOutlineColor ?? '#0f172a'}` : undefined,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: layer.textBgEnabled ? 'center' : 'flex-start',
  };

  if (editing && onChangeText) {
    return (
      <textarea
        className="cnv-inline-textarea"
        dir={textDir}
        autoFocus
        value={layer.text ?? ''}
        onChange={(e) => onChangeText(e.target.value)}
        onBlur={() => onFinishEdit?.()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            onFinishEdit?.();
          }
        }}
        style={{
          ...textStyle,
          border: 'none',
          outline: 'none',
          resize: 'none',
          margin: 0,
        }}
      />
    );
  }

  return (
    <div dir={textDir} style={textStyle}>
      {layer.text ?? ''}
    </div>
  );
}

interface PageThumbnailProps {
  page: Omit<CanvasPageData, 'id'>;
  maxWidth: number;
  maxHeight: number;
}

export function PageThumbnail({ page, maxWidth, maxHeight }: PageThumbnailProps) {
  const scale = Math.min(maxWidth / page.width, maxHeight / page.height);
  const w = Math.max(24, Math.round(page.width * scale));
  const h = Math.max(18, Math.round(page.height * scale));
  const textureCss = buildTextureOverlayCss(page.background);

  return (
    <div
      className={`cnv-thumb-artboard ${page.background.mode === 'transparent' ? 'cnv-checkerboard' : ''}`}
      style={{
        width: w,
        height: h,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: page.width,
          height: page.height,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background:
            page.background.mode === 'transparent'
              ? undefined
              : buildBackgroundCss(page.background),
          pointerEvents: 'none',
        }}
      >
        {textureCss.opacity > 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              backgroundImage: textureCss.backgroundImage,
              backgroundSize: textureCss.backgroundSize,
              opacity: textureCss.opacity,
            }}
          />
        )}
        {page.layers
          .filter((l) => l.visible)
          .map((layer) => (
            <div
              key={layer.id}
              style={{
                position: 'absolute',
                left: layer.x,
                top: layer.y,
                width: layer.w,
                height: layer.h,
                opacity: layer.opacity,
                transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                pointerEvents: 'none',
              }}
            >
              <LayerVisual layer={layer} scale={1} />
            </div>
          ))}
      </div>
    </div>
  );
}
