import React, { useMemo } from 'react';
import type { MediaAsset, TextClip, VideoClip } from '../../../cut/types';
import { hasActiveColorGrade } from '../../../lib/cut/colorPipeline';

export interface ColorClipStripProps {
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  t1Clips: TextClip[];
  mediaBinById: Map<string, MediaAsset>;
  selectedClipId: string | null;
  playhead: number;
  fmtTimecode: (sec: number) => string;
  onSelectClip: (item: { kind: 'video' | 'title'; track: string; id: string; start: number; duration: number }) => void;
}

interface StripCardItem {
  id: string;
  kind: 'video' | 'title';
  trackLabel: string;
  storageTrack: string;
  start: number;
  duration: number;
  name: string;
  thumbUrl: string | null;
  codecCaption: string;
  hasGrade: boolean;
  isTitle?: boolean;
}

export const ColorClipStrip: React.FC<ColorClipStripProps> = ({
  v1Clips,
  v2Clips,
  t1Clips,
  mediaBinById,
  selectedClipId,
  fmtTimecode,
  onSelectClip,
}) => {
  const items = useMemo<StripCardItem[]>(() => {
    const out: StripCardItem[] = [];

    for (const clip of v1Clips) {
      const asset = mediaBinById.get(clip.mediaId);
      const thumbUrl =
        clip.kind === 'image'
          ? asset?.url ?? null
          : asset?.thumbnails?.[0] ?? null;
      const codecCaption = asset?.codec
        ? asset.codec
        : asset
          ? `${asset.width}×${asset.height}`
          : 'H.264 High L5.1';
      out.push({
        id: clip.id,
        kind: 'video',
        trackLabel: clip.lane || 'V1',
        storageTrack: 'V1',
        start: clip.start,
        duration: clip.duration,
        name: clip.name,
        thumbUrl,
        codecCaption,
        hasGrade: hasActiveColorGrade(clip.color),
      });
    }

    for (const clip of v2Clips) {
      const asset = mediaBinById.get(clip.mediaId);
      const thumbUrl =
        clip.kind === 'image'
          ? asset?.url ?? null
          : asset?.thumbnails?.[0] ?? null;
      const codecCaption = asset?.codec
        ? asset.codec
        : asset
          ? `${asset.width}×${asset.height}`
          : 'H.264 High L5.1';
      out.push({
        id: clip.id,
        kind: 'video',
        trackLabel: clip.lane || 'V2',
        storageTrack: 'V2',
        start: clip.start,
        duration: clip.duration,
        name: clip.name,
        thumbUrl,
        codecCaption,
        hasGrade: hasActiveColorGrade(clip.color),
      });
    }

    for (const tClip of t1Clips) {
      out.push({
        id: tClip.id,
        kind: 'title',
        trackLabel: tClip.lane || 'V3',
        storageTrack: 'T1',
        start: tClip.start,
        duration: tClip.duration,
        name: tClip.text.split('\n')[0] || 'Title',
        thumbUrl: null,
        codecCaption: 'Title',
        hasGrade: false,
        isTitle: true,
      });
    }

    out.sort((a, b) => a.start - b.start || a.trackLabel.localeCompare(b.trackLabel));
    return out;
  }, [v1Clips, v2Clips, t1Clips, mediaBinById]);

  return (
    <div
      className="r21-clip-strip"
      data-testid="color-clip-strip"
      role="listbox"
      aria-label="Timeline Clips"
    >
      {items.length === 0 ? (
        <div className="r21-clip-strip-empty">
          Add video or image clips to the timeline to grade them here
        </div>
      ) : (
        items.map((item, idx) => {
          const isSelected = item.id === selectedClipId;
          const numStr = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={`${item.storageTrack}-${item.id}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              data-testid={`color-clip-card-${idx + 1}`}
              data-clip-id={item.id}
              className={`r21-clip-card ${isSelected ? 'selected' : ''}`}
              title={`${item.name} · ${fmtTimecode(item.start)} (${item.trackLabel})`}
              onClick={() =>
                onSelectClip({
                  kind: item.kind,
                  track: item.storageTrack,
                  id: item.id,
                  start: item.start,
                  duration: item.duration,
                })
              }
            >
              {/* Top Meta Row: Index Pill (rainbow ring if graded) + SMPTE TC + Track Badge */}
              <div className="r21-clip-card-meta">
                <span
                  className={`r21-clip-idx-pill ${item.hasGrade ? 'is-graded' : ''}`}
                  title={item.hasGrade ? 'Active color grade' : 'Ungraded'}
                >
                  {numStr}
                </span>
                <span className="r21-clip-tc">{fmtTimecode(item.start)}</span>
                <span className="r21-clip-track">{item.trackLabel}</span>
              </div>

              {/* Middle: Crisp 16:9 Thumbnail Frame */}
              <div className={`r21-clip-thumb ${isSelected ? 'selected' : ''}`}>
                {item.thumbUrl ? (
                  <img src={item.thumbUrl} alt={item.name} draggable={false} />
                ) : item.isTitle ? (
                  <div className="r21-clip-thumb-title">{item.name}</div>
                ) : (
                  <div className="r21-clip-thumb-blank">{item.name}</div>
                )}
              </div>

              {/* Bottom: Codec / Format Caption */}
              <div className="r21-clip-codec" title={item.codecCaption}>
                {item.codecCaption}
              </div>
            </button>
          );
        })
      )}
    </div>
  );
};
