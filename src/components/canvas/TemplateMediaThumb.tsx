import { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import type { TemplateCatalogEntry } from './templateCatalog';
import { getStarterLogoTemplateDocument } from './logoStarterTemplates';
import { PageThumbnail } from './LayerContent';

interface TemplateMediaThumbProps {
  entry: TemplateCatalogEntry;
  compact?: boolean;
}

/**
 * Renders a template's static WebP cover (`thumbs/{id}.webp`) with native lazy loading.
 * For starter logo templates (`source: "gleedwave-logo-starter"`), renders the actual
 * composed logo document (matte background + colored R2 mark + display typography + tagline)
 * via `PageThumbnail` so cards never show a giant zoomed-in black SVG icon.
 * For `type: "video"` templates, lazy-plays `<video loop muted playsInline>` only on
 * hover (desktop) or when intersecting viewport (touch/mobile), gracefully animating
 * the cover if the optional R2 background loop clip is not yet uploaded.
 */
export function TemplateMediaThumb({ entry, compact = false }: TemplateMediaThumbProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inViewMobile, setInViewMobile] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const starterLogoPage = useMemo(() => {
    if (entry.source !== 'gleedwave-logo-starter') return null;
    const doc = getStarterLogoTemplateDocument(entry.id);
    return doc?.pages[0] ?? null;
  }, [entry.id, entry.source]);

  const isVideo = entry.type === 'video';
  const shouldPlay = isVideo && (hovered || inViewMobile);

  useEffect(() => {
    if (!isVideo || typeof window === 'undefined') return;
    const isTouch = window.matchMedia?.('(hover: none)').matches ?? false;
    if (!isTouch || !wrapRef.current || typeof IntersectionObserver === 'undefined') return;

    const obs = new IntersectionObserver(
      (entries) => {
        setInViewMobile(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.6 },
    );
    obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, [isVideo]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (shouldPlay) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
      vid.currentTime = 0;
    }
  }, [shouldPlay]);

  const bgCss = entry.bgEnd
    ? `linear-gradient(135deg, ${entry.bg ?? '#ffffff'} 0%, ${entry.bgEnd} 100%)`
    : (entry.bg ?? '#f8fafc');
  const accent = entry.accent ?? '#2563eb';
  const ink = entry.ink ?? '#0f172a';
  const swatches = entry.swatches ?? [];

  return (
    <div
      ref={wrapRef}
      className={`tpl-media-thumb ${compact ? 'compact' : ''} ${shouldPlay ? 'playing' : ''}`}
      onMouseEnter={() => {
        if (isVideo) setHovered(true);
      }}
      onMouseLeave={() => {
        if (isVideo) setHovered(false);
      }}
    >
      {starterLogoPage ? (
        <div
          className="tpl-media-composed-logo"
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: starterLogoPage.background.colorA,
            overflow: 'hidden',
          }}
        >
          <PageThumbnail
            page={starterLogoPage}
            maxWidth={compact ? 116 : 164}
            maxHeight={compact ? 116 : 164}
          />
        </div>
      ) : !imgFailed && entry.thumb_url ? (
        <img
          src={entry.thumb_url}
          alt={entry.title}
          loading="lazy"
          decoding="async"
          crossOrigin={/^https?:\/\//i.test(entry.thumb_url) ? 'anonymous' : undefined}
          className={`tpl-media-img ${shouldPlay && (!entry.video_url || videoFailed) ? 'ken-burns-active' : ''}`}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <div
          className="tpl-media-fallback"
          style={{ background: bgCss, color: ink }}
        >
          <span className="tpl-media-fallback-bar" style={{ background: accent }} />
          <span className="tpl-media-fallback-title">{entry.headline || entry.title}</span>
          {swatches.length > 0 && (
            <span className="tpl-media-fallback-dots">
              {swatches.map((c, idx) => (
                <span key={`${c}-${idx}`} style={{ background: c }} />
              ))}
            </span>
          )}
        </div>
      )}

      {shouldPlay && entry.video_url && !videoFailed && (
        <video
          ref={videoRef}
          src={entry.video_url}
          className="tpl-media-video"
          loop
          muted
          playsInline
          preload="none"
          crossOrigin="anonymous"
          onError={() => setVideoFailed(true)}
        />
      )}

      {isVideo && (
        <span className="tpl-video-badge" title="Motion / Video Template">
          <Film size={10} />
          <span>{entry.duration_sec ? `${entry.duration_sec}s` : 'Motion'}</span>
        </span>
      )}
    </div>
  );
}
