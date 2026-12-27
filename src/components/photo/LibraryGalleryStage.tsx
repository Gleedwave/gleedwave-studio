import { useMemo } from 'react';
import { Flag, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { PHOTO_STARTER_LIBRARY, type PhotoLibraryItem } from '../../photo/photoLibrary';
import type {
  FilmstripPhotoItem,
  LibraryCollection,
  LibraryViewMode,
  PhotoAlbum,
  PhotoMeta,
} from './types';

interface LibraryGalleryStageProps {
  viewMode: Exclude<LibraryViewMode, 'filmstrip'>;
  activeCollection: LibraryCollection;
  projectPhotos: FilmstripPhotoItem[];
  activePhotoId: string | null;
  photoMetaMap: Record<string, PhotoMeta>;
  albums: PhotoAlbum[];
  onSelectPhoto: (entry: {
    id: string;
    projectItem?: FilmstripPhotoItem;
    stockItem?: PhotoLibraryItem;
  }) => void;
  onEditPhoto: (entry: {
    id: string;
    projectItem?: FilmstripPhotoItem;
    stockItem?: PhotoLibraryItem;
  }) => void;
  onRestoreDeletedPhoto: (id: string) => void;
}

interface GalleryCard {
  id: string;
  title: string;
  thumbUrl: string;
  width: number;
  height: number;
  edited: boolean;
  projectItem?: FilmstripPhotoItem;
  stockItem?: PhotoLibraryItem;
}

export function LibraryGalleryStage({
  viewMode,
  activeCollection,
  projectPhotos,
  activePhotoId,
  photoMetaMap,
  albums,
  onSelectPhoto,
  onEditPhoto,
  onRestoreDeletedPhoto,
}: LibraryGalleryStageProps) {
  const heading = useMemo(() => {
    if (activeCollection === 'all') return 'All Photos';
    if (activeCollection === 'recent') return 'Recently Added';
    if (activeCollection === 'picks') return 'Picks';
    if (activeCollection === 'by-date') return '2026';
    if (activeCollection === 'deleted') return 'Recently Deleted';
    if (activeCollection.startsWith('album:')) {
      const id = activeCollection.slice(6);
      return albums.find((a) => a.id === id)?.name ?? 'Album';
    }
    return 'All Photos';
  }, [activeCollection, albums]);

  const cards = useMemo<GalleryCard[]>(() => {
    const projectById = new Map<string, FilmstripPhotoItem>();
    for (const p of projectPhotos) projectById.set(p.id, p);

    const combined: GalleryCard[] = [
      ...projectPhotos.map((p) => ({
        id: p.id,
        title: p.title,
        thumbUrl: p.thumbUrl,
        width: p.width,
        height: p.height,
        edited: Boolean(p.edited),
        projectItem: p,
      })),
      ...PHOTO_STARTER_LIBRARY.filter((s) => !projectById.has(s.id)).map((s) => ({
        id: s.id,
        title: s.title,
        thumbUrl: s.thumbUrl,
        width: s.width,
        height: s.height,
        edited: false,
        stockItem: s,
      })),
    ];

    return combined.filter((item, idx) => {
      const meta = photoMetaMap[item.id];
      const isDeleted = Boolean(meta?.deleted);
      if (activeCollection === 'deleted') return isDeleted;
      if (isDeleted) return false;
      if (activeCollection === 'picks') return meta?.flag === 'pick';
      if (activeCollection === 'recent') return idx < 16;
      if (activeCollection.startsWith('album:')) {
        const albumId = activeCollection.slice(6);
        const album = albums.find((a) => a.id === albumId);
        return Boolean(album && album.photoIds.includes(item.id));
      }
      return true;
    });
  }, [projectPhotos, photoMetaMap, activeCollection, albums]);

  return (
    <div
      className="lr-gallery-stage"
      data-testid="photo-library-gallery-stage"
      data-view-mode={viewMode}
    >
      <div className="lr-gallery-header">
        <h2 className="lr-gallery-title">{heading}</h2>
        <span className="lr-gallery-count mono">{cards.length} photos</span>
      </div>

      {cards.length === 0 ? (
        <div className="lr-gallery-empty">
          No photos in {heading}. Flag photos with P (Pick) or add them to this album.
        </div>
      ) : (
        <div className={`lr-gallery-grid mode-${viewMode}`}>
          {cards.map((card) => {
            const isActive = activePhotoId === card.id;
            const meta = photoMetaMap[card.id];
            const ratio = Math.max(0.65, Math.min(1.85, card.width / Math.max(1, card.height)));
            return (
              <div
                key={card.id}
                role="button"
                tabIndex={0}
                data-gallery-id={card.id}
                className={`lr-gallery-tile ${isActive ? 'active' : ''}`}
                style={
                  viewMode === 'masonry'
                    ? { flexGrow: ratio, flexBasis: `${Math.round(ratio * 185)}px` }
                    : undefined
                }
                onClick={() => onSelectPhoto(card)}
                onDoubleClick={() => onEditPhoto(card)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onEditPhoto(card);
                }}
              >
                <img
                  src={card.thumbUrl}
                  alt={card.title}
                  loading="lazy"
                  decoding="async"
                  crossOrigin="anonymous"
                />

                <div className="lr-gallery-tile-footer">
                  <span className="lr-gallery-stars">
                    {(meta?.rating ?? 0) > 0 ? '★'.repeat(meta?.rating ?? 0) : ''}
                  </span>
                  <div className="lr-gallery-badges">
                    {meta?.flag === 'pick' && (
                      <span className="lr-tile-badge pick" title="Picked">
                        <Flag size={10} fill="currentColor" />
                      </span>
                    )}
                    {meta?.flag === 'reject' && (
                      <span className="lr-tile-badge reject" title="Rejected">
                        <X size={10} />
                      </span>
                    )}
                    {card.edited && (
                      <span className="lr-tile-badge edited" title="Edited">
                        <SlidersHorizontal size={10} />
                      </span>
                    )}
                    {activeCollection === 'deleted' && (
                      <button
                        type="button"
                        className="lr-pill-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRestoreDeletedPhoto(card.id);
                        }}
                      >
                        <RotateCcw size={10} /> Restore
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
