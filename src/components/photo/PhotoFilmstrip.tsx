import { useMemo, useRef, type WheelEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  Images,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { PHOTO_STARTER_LIBRARY, type PhotoLibraryItem } from '../../photo/photoLibrary';
import type { CopiedPhotoEdits, FilmstripFilter, FilmstripPhotoItem } from './types';

interface PhotoFilmstripProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  filter: FilmstripFilter;
  onChangeFilter: (filter: FilmstripFilter) => void;
  projectPhotos: FilmstripPhotoItem[];
  activePhotoId: string | null;
  favoriteIds: Set<string>;
  copiedEdits: CopiedPhotoEdits | null;
  onSelectProjectPhoto: (id: string) => void;
  onSelectStockPhoto: (item: PhotoLibraryItem) => void;
  onImportPhotosClick: () => void;
  onToggleFavorite: (id: string) => void;
  onCopyEdits: (photoId?: string) => void;
  onPasteEdits: (photoId?: string) => void;
  onSyncAllEdits: () => void;
  onRemovePhoto: (id: string) => void;
}

interface StripCardEntry {
  id: string;
  title: string;
  thumbUrl: string;
  source: 'project' | 'imported' | 'stock';
  edited: boolean;
  removable: boolean;
  projectItem?: FilmstripPhotoItem;
  stockItem?: PhotoLibraryItem;
}

export function PhotoFilmstrip({
  collapsed,
  onToggleCollapsed,
  filter,
  onChangeFilter,
  projectPhotos,
  activePhotoId,
  favoriteIds,
  copiedEdits,
  onSelectProjectPhoto,
  onSelectStockPhoto,
  onImportPhotosClick,
  onToggleFavorite,
  onCopyEdits,
  onPasteEdits,
  onSyncAllEdits,
  onRemovePhoto,
}: PhotoFilmstripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const projectById = useMemo(() => {
    const map = new Map<string, FilmstripPhotoItem>();
    for (const p of projectPhotos) map.set(p.id, p);
    return map;
  }, [projectPhotos]);

  const entries = useMemo<StripCardEntry[]>(() => {
    const projectEntries: StripCardEntry[] = projectPhotos.map((p) => ({
      id: p.id,
      title: p.title,
      thumbUrl: p.thumbUrl,
      source: p.source,
      edited: Boolean(p.edited),
      removable: projectPhotos.length > 1 || p.source !== 'project',
      projectItem: p,
    }));

    const stockEntries: StripCardEntry[] = PHOTO_STARTER_LIBRARY.map((s) => {
      const existing = projectById.get(s.id);
      return {
        id: s.id,
        title: s.title,
        thumbUrl: s.thumbUrl,
        source: 'stock',
        edited: Boolean(existing?.edited),
        removable: false,
        projectItem: existing,
        stockItem: s,
      };
    });

    if (filter === 'project') {
      return projectEntries;
    }
    if (filter === 'imported') {
      return projectEntries.filter((e) => e.source === 'imported');
    }
    if (filter === 'stock') {
      return stockEntries;
    }
    if (filter === 'favorites') {
      const combined = [
        ...projectEntries,
        ...stockEntries.filter((s) => !projectById.has(s.id)),
      ];
      return combined.filter((e) => favoriteIds.has(e.id));
    }

    // 'all': active project & imported photos first, followed by remaining stock 100
    return [
      ...projectEntries,
      ...stockEntries.filter((s) => !projectById.has(s.id)),
    ];
  }, [filter, projectPhotos, projectById, favoriteIds]);

  const scrollByAmount = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const favCount = favoriteIds.size;
  const importedCount = projectPhotos.filter((p) => p.source === 'imported').length;

  return (
    <section
      id="photo-filmstrip"
      className={`photo-filmstrip ${collapsed ? 'is-collapsed' : ''}`}
      aria-label="Photos Filmstrip"
      data-testid="photo-filmstrip"
    >
      {/* Filmstrip slim header bar */}
      <div className="photo-filmstrip-header">
        <div className="photo-filmstrip-left">
          <button
            id="photo-filmstrip-toggle"
            type="button"
            className="photo-filmstrip-collapse-btn"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand Photos Filmstrip' : 'Collapse Photos Filmstrip'}
          >
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <Images size={13} />
            <span className="photo-filmstrip-heading">Photos</span>
            <span className="photo-filmstrip-count">{entries.length}</span>
          </button>

          <div className="photo-filmstrip-filters" role="tablist" aria-label="Filmstrip filter">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'project', label: `Project (${projectPhotos.length})` },
                { id: 'imported', label: `Imported${importedCount > 0 ? ` (${importedCount})` : ''}` },
                { id: 'favorites', label: `★ Favorites${favCount > 0 ? ` (${favCount})` : ''}` },
                { id: 'stock', label: 'Stock 100' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                id={`photo-filmstrip-filter-${chip.id}`}
                type="button"
                role="tab"
                aria-selected={filter === chip.id}
                className={`photo-filmstrip-chip ${filter === chip.id ? 'active' : ''}`}
                onClick={() => {
                  onChangeFilter(chip.id);
                  if (collapsed) onToggleCollapsed();
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="photo-filmstrip-right">
          <button
            id="photo-filmstrip-import-btn"
            type="button"
            className="photo-filmstrip-btn primary"
            onClick={onImportPhotosClick}
            title="Import one or more photos into the filmstrip"
          >
            <Plus size={12} />
            <span>Import Photos</span>
          </button>
          <button
            id="photo-filmstrip-copy-edits-btn"
            type="button"
            className="photo-filmstrip-btn"
            onClick={() => onCopyEdits()}
            title="Copy non-destructive adjustments & LUT from active photo"
          >
            <ClipboardCopy size={12} />
            <span>Copy Edits</span>
          </button>
          <button
            id="photo-filmstrip-paste-edits-btn"
            type="button"
            className="photo-filmstrip-btn"
            disabled={!copiedEdits}
            onClick={() => onPasteEdits()}
            title={
              copiedEdits
                ? `Paste edits copied from "${copiedEdits.sourceTitle}"`
                : 'Copy edits from a photo first'
            }
          >
            <ClipboardPaste size={12} />
            <span>Paste Edits</span>
          </button>
          <button
            id="photo-filmstrip-sync-all-btn"
            type="button"
            className="photo-filmstrip-btn"
            disabled={projectPhotos.length < 2}
            onClick={onSyncAllEdits}
            title="Sync active photo's adjustments & LUT across all project photos"
          >
            <RefreshCw size={12} />
            <span>Sync All</span>
          </button>
        </div>
      </div>

      {/* Collapsible Thumbnail Strip Body */}
      {!collapsed && (
        <div className="photo-filmstrip-body">
          <button
            type="button"
            className="photo-filmstrip-scroll-arrow left"
            onClick={() => scrollByAmount(-360)}
            aria-label="Scroll filmstrip left"
          >
            <ChevronLeft size={15} />
          </button>

          <div
            ref={scrollerRef}
            className="photo-filmstrip-track"
            onWheel={handleWheel}
            role="listbox"
            aria-label="Photos"
          >
            {entries.length === 0 ? (
              <div className="photo-filmstrip-empty">
                {filter === 'favorites'
                  ? 'No favorite photos yet — click ★ on any photo to bookmark it.'
                  : filter === 'imported'
                    ? 'No imported photos yet — click "+ Import Photos" to add files.'
                    : 'No photos in this view.'}
              </div>
            ) : (
              entries.map((entry) => {
                const isActive = activePhotoId === entry.id;
                const isFav = favoriteIds.has(entry.id);
                return (
                  <div
                    key={entry.id}
                    role="option"
                    aria-selected={isActive}
                    tabIndex={0}
                    data-filmstrip-id={entry.id}
                    className={`photo-filmstrip-item ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      if (entry.projectItem) {
                        onSelectProjectPhoto(entry.id);
                      } else if (entry.stockItem) {
                        onSelectStockPhoto(entry.stockItem);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (entry.projectItem) {
                          onSelectProjectPhoto(entry.id);
                        } else if (entry.stockItem) {
                          onSelectStockPhoto(entry.stockItem);
                        }
                      }
                    }}
                    title={entry.title}
                  >
                    <img
                      src={entry.thumbUrl}
                      alt={entry.title}
                      loading="lazy"
                      decoding="async"
                      crossOrigin="anonymous"
                      className="photo-filmstrip-thumb"
                    />

                    {/* Edited indicator badge */}
                    {entry.edited && (
                      <span
                        className="photo-filmstrip-edited-badge"
                        title="Edited (non-destructive adjustments)"
                      >
                        <SlidersHorizontal size={9} />
                      </span>
                    )}

                    {/* Favorite indicator when starred */}
                    {isFav && (
                      <span className="photo-filmstrip-fav-dot" aria-hidden="true">
                        <Star size={9} fill="currentColor" />
                      </span>
                    )}

                    {/* Quick hover actions */}
                    <div className="photo-filmstrip-item-actions">
                      <button
                        type="button"
                        className={`photo-filmstrip-mini-btn ${isFav ? 'is-fav' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(entry.id);
                        }}
                        title={isFav ? 'Unfavorite' : 'Favorite'}
                        aria-label={isFav ? `Unfavorite ${entry.title}` : `Favorite ${entry.title}`}
                      >
                        <Star size={10} fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className="photo-filmstrip-mini-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyEdits(entry.id);
                        }}
                        title="Copy edits from this photo"
                        aria-label={`Copy edits from ${entry.title}`}
                      >
                        <ClipboardCopy size={10} />
                      </button>
                      <button
                        type="button"
                        className="photo-filmstrip-mini-btn"
                        disabled={!copiedEdits}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPasteEdits(entry.id);
                        }}
                        title="Paste copied edits to this photo"
                        aria-label={`Paste edits to ${entry.title}`}
                      >
                        <ClipboardPaste size={10} />
                      </button>
                      {entry.removable && (
                        <button
                          type="button"
                          className="photo-filmstrip-mini-btn danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemovePhoto(entry.id);
                          }}
                          title="Remove from filmstrip"
                          aria-label={`Remove ${entry.title}`}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>

                    <div className="photo-filmstrip-item-label">{entry.title}</div>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            className="photo-filmstrip-scroll-arrow right"
            onClick={() => scrollByAmount(360)}
            aria-label="Scroll filmstrip right"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
