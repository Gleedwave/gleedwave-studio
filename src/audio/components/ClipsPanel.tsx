import { useMemo, useState } from 'react';
import { Film, GripVertical, Search, X } from 'lucide-react';
import { formatShortTime, type AudioClip, type DawTrack } from '../types';

interface ClipsPanelProps {
  open: boolean;
  clips: AudioClip[];
  tracks: DawTrack[];
  selectedClipId: string | null;
  onSelectAndJump: (clip: AudioClip) => void;
  onPlaceClipOnSelectedTrack: (clip: AudioClip) => void;
  onClose: () => void;
}

export function ClipsPanel({
  open,
  clips,
  tracks,
  selectedClipId,
  onSelectAndJump,
  onPlaceClipOnSelectedTrack,
  onClose,
}: ClipsPanelProps) {
  const [query, setQuery] = useState('');

  const trackById = useMemo(() => {
    const map = new Map<string, DawTrack>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clips;
    return clips.filter((c) => {
      const tName = trackById.get(c.trackId)?.name.toLowerCase() ?? '';
      return c.name.toLowerCase().includes(q) || tName.includes(q);
    });
  }, [clips, query, trackById]);

  if (!open) return null;

  return (
    <aside
      id="audio-clips-panel"
      className="audio-clips-panel"
      aria-label="Project Clips Panel"
    >
      <div className="audio-clips-head">
        <div className="audio-clips-title">
          <Film size={13} />
          <span>CLIPS</span>
          <em className="audio-clips-count mono">{clips.length}</em>
        </div>
        <button
          id="audio-clips-close-btn"
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Clips Panel"
        >
          <X size={13} />
        </button>
      </div>

      <div className="audio-clips-search">
        <Search size={12} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter clips…"
          aria-label="Filter project clips"
        />
      </div>

      <div className="audio-clips-list" role="list">
        {filtered.map((clip) => {
          const track = trackById.get(clip.trackId);
          const color = track?.color ?? clip.color;
          const isSelected = clip.id === selectedClipId;
          return (
            <div
              key={clip.id}
              id={`audio-clips-item-${clip.id}`}
              role="listitem"
              draggable
              className={`audio-clips-item ${isSelected ? 'selected' : ''}`}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-gleedwave-project-clip', clip.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => onSelectAndJump(clip)}
              onDoubleClick={() => onPlaceClipOnSelectedTrack(clip)}
              title={`Click to jump to ${formatShortTime(clip.startSec)} · Drag onto any track to place`}
            >
              <GripVertical size={11} className="audio-clips-grip" aria-hidden="true" />
              <span className="audio-clips-swatch" style={{ backgroundColor: color }} />
              <div className="audio-clips-meta">
                <span className="audio-clips-name">{clip.name}</span>
                <span className="audio-clips-sub mono">
                  {track?.name ?? 'Track'} · {formatShortTime(clip.startSec)}
                </span>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="audio-clips-empty">No matching clips</div>
        )}
      </div>
    </aside>
  );
}
