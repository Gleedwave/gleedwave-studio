import { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Flag,
  Folder,
  FolderPlus,
  Grid2x2,
  ImagePlus,
  Images,
  Layers,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PHOTO_LIBRARY_CATEGORIES,
  PHOTO_STARTER_LIBRARY,
  type PhotoLibraryCategory,
  type PhotoLibraryItem,
  type PhotoOrientation,
} from '../../photo/photoLibrary';
import type {
  FilmstripPhotoItem,
  LibraryCollection,
  LibraryViewMode,
  PhotoAlbum,
  PhotoMeta,
} from './types';

export type ImagesCategoryFilter = 'All' | 'Imported' | PhotoLibraryCategory;
export type ImagesOrientationFilter = 'all' | PhotoOrientation;

interface ImagesPanelProps {
  importedPhotos: FilmstripPhotoItem[];
  favoriteIds: Set<string>;
  activePhotoId: string | null;
  photoMetaMap: Record<string, PhotoMeta>;
  albums: PhotoAlbum[];
  activeCollection: LibraryCollection;
  libraryViewMode: LibraryViewMode;
  onChangeCollection: (col: LibraryCollection) => void;
  onChangeLibraryViewMode: (mode: LibraryViewMode) => void;
  onCreateAlbum: (name: string) => void;
  onAddPhotoToAlbum: (albumId: string, photoId: string) => void;
  onRestoreDeletedPhoto: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onUploadClick: () => void;
  onOpenStockAsBase: (item: PhotoLibraryItem) => void;
  onAddStockAsLayer: (item: PhotoLibraryItem) => void;
  onOpenImportedAsBase: (item: FilmstripPhotoItem) => void;
  onAddImportedAsLayer: (item: FilmstripPhotoItem) => void;
}

interface UnifiedGalleryItem {
  id: string;
  kind: 'imported' | 'stock';
  title: string;
  category: string;
  orientation: PhotoOrientation;
  width: number;
  height: number;
  thumbUrl: string;
  fullUrl: string;
  tags: string[];
  author?: string;
  license?: string;
  stockItem?: PhotoLibraryItem;
  importedItem?: FilmstripPhotoItem;
}

function inferOrientation(w: number, h: number): PhotoOrientation {
  const ratio = w / Math.max(1, h);
  if (ratio > 1.08) return 'landscape';
  if (ratio < 0.92) return 'portrait';
  return 'square';
}

export function ImagesPanel({
  importedPhotos,
  favoriteIds,
  activePhotoId,
  photoMetaMap,
  albums,
  activeCollection,
  libraryViewMode,
  onChangeCollection,
  onChangeLibraryViewMode,
  onCreateAlbum,
  onAddPhotoToAlbum,
  onRestoreDeletedPhoto,
  onToggleFavorite,
  onUploadClick,
  onOpenStockAsBase,
  onAddStockAsLayer,
  onOpenImportedAsBase,
  onAddImportedAsLayer,
}: ImagesPanelProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ImagesCategoryFilter>('All');
  const [orientation, setOrientation] = useState<ImagesOrientationFilter>('all');
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [albumDraft, setAlbumDraft] = useState('');

  const allItems = useMemo<UnifiedGalleryItem[]>(() => {
    const importedEntries: UnifiedGalleryItem[] = importedPhotos.map((p) => ({
      id: p.id,
      kind: 'imported',
      title: p.title,
      category: 'Imported',
      orientation: inferOrientation(p.width, p.height),
      width: p.width,
      height: p.height,
      thumbUrl: p.thumbUrl,
      fullUrl: p.fullUrl,
      tags: ['imported', 'local', p.title.toLowerCase()],
      importedItem: p,
    }));

    const stockEntries: UnifiedGalleryItem[] = PHOTO_STARTER_LIBRARY.map((s) => ({
      id: s.id,
      kind: 'stock',
      title: s.title,
      category: s.category,
      orientation: s.orientation,
      width: s.width,
      height: s.height,
      thumbUrl: s.thumbUrl,
      fullUrl: s.fullUrl,
      tags: s.tags,
      author: s.author,
      license: s.license,
      stockItem: s,
    }));

    return [...importedEntries, ...stockEntries];
  }, [importedPhotos]);

  const counts = useMemo(() => {
    let all = 0;
    let picks = 0;
    let deleted = 0;
    for (const item of allItems) {
      const meta = photoMetaMap[item.id];
      if (meta?.deleted) {
        deleted++;
        continue;
      }
      all++;
      if (meta?.flag === 'pick') picks++;
    }
    return { all, picks, deleted, recent: Math.min(all, importedPhotos.length + 12) };
  }, [allItems, photoMetaMap, importedPhotos.length]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      const meta = photoMetaMap[item.id];
      const isDeleted = Boolean(meta?.deleted);

      if (activeCollection === 'deleted') {
        if (!isDeleted) return false;
      } else {
        if (isDeleted) return false;
      }

      if (activeCollection === 'picks' && meta?.flag !== 'pick') return false;
      if (activeCollection === 'recent') {
        const isRecentImported = item.kind === 'imported';
        const isFirstStock =
          item.kind === 'stock' &&
          PHOTO_STARTER_LIBRARY.findIndex((s) => s.id === item.id) < 12;
        if (!isRecentImported && !isFirstStock) return false;
      }
      if (activeCollection.startsWith('album:')) {
        const albumId = activeCollection.slice(6);
        const album = albums.find((a) => a.id === albumId);
        if (!album || !album.photoIds.includes(item.id)) return false;
      }

      if (category === 'Imported' && item.kind !== 'imported') return false;
      if (category !== 'All' && category !== 'Imported' && item.category !== category) {
        return false;
      }
      if (orientation !== 'all' && item.orientation !== orientation) return false;
      if (q) {
        const hay = `${item.title} ${item.category} ${item.tags.join(' ')} ${item.author ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, photoMetaMap, activeCollection, albums, category, orientation, search]);

  const categories: ImagesCategoryFilter[] = useMemo(() => {
    if (importedPhotos.length > 0) {
      return ['All', 'Imported', ...PHOTO_LIBRARY_CATEGORIES];
    }
    return ['All', ...PHOTO_LIBRARY_CATEGORIES];
  }, [importedPhotos.length]);

  const submitNewAlbum = () => {
    const trimmed = albumDraft.trim();
    if (trimmed) {
      onCreateAlbum(trimmed);
    }
    setAlbumDraft('');
    setCreatingAlbum(false);
  };

  return (
    <div className="photo-images-panel" data-testid="photo-images-panel">
      {/* My Photos Tree Navigation (Lightroom / Screenshot 3 style) */}
      <div className="lr-library-tree" data-testid="photo-my-photos-tree">
        <div className="lr-library-section-head">
          <span>My Photos</span>
          <div className="lr-view-switcher" role="group" aria-label="Library view mode">
            <button
              id="photo-lib-view-grid"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'grid' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('grid')}
              title="Square Grid View"
              aria-label="Grid View"
            >
              <Grid2x2 size={12} />
            </button>
            <button
              id="photo-lib-view-masonry"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'masonry' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('masonry')}
              title="Justified Masonry View"
              aria-label="Masonry View"
            >
              <LayoutGrid size={12} />
            </button>
            <button
              id="photo-lib-view-filmstrip"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'filmstrip' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('filmstrip')}
              title="Single-Photo Filmstrip View"
              aria-label="Single-Photo View"
            >
              <Square size={12} />
            </button>
          </div>
        </div>

        <button
          id="photo-col-all"
          type="button"
          className={`lr-tree-row ${activeCollection === 'all' ? 'active' : ''}`}
          onClick={() => onChangeCollection('all')}
        >
          <Images size={13} />
          <span className="lr-tree-label">All Photos</span>
          <span className="lr-tree-count mono">{counts.all}</span>
        </button>

        <button
          id="photo-col-recent"
          type="button"
          className={`lr-tree-row ${activeCollection === 'recent' ? 'active' : ''}`}
          onClick={() => onChangeCollection('recent')}
        >
          <Clock size={13} />
          <span className="lr-tree-label">Recently Added</span>
          <span className="lr-tree-count mono">{counts.recent}</span>
        </button>

        <button
          id="photo-col-picks"
          type="button"
          className={`lr-tree-row ${activeCollection === 'picks' ? 'active' : ''}`}
          onClick={() => onChangeCollection('picks')}
        >
          <Flag size={13} />
          <span className="lr-tree-label">Picks</span>
          <span className="lr-tree-count mono">{counts.picks}</span>
        </button>

        {/* Albums */}
        <div className="lr-library-section-head" style={{ marginTop: 6 }}>
          <span>Albums</span>
          <button
            id="photo-create-album-btn"
            type="button"
            className="lr-tree-add-btn"
            onClick={() => setCreatingAlbum((v) => !v)}
            title="Create new album"
            aria-label="Create new album"
          >
            <Plus size={12} />
          </button>
        </div>

        {creatingAlbum && (
          <div className="lr-album-create-row">
            <input
              id="photo-create-album-input"
              type="text"
              className="photo-images-search-input"
              style={{ paddingLeft: 8, height: 26 }}
              placeholder="Album name…"
              value={albumDraft}
              autoFocus
              onChange={(e) => setAlbumDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitNewAlbum();
                else if (e.key === 'Escape') setCreatingAlbum(false);
              }}
            />
            <button
              id="photo-create-album-confirm"
              type="button"
              className="lr-pill-btn active"
              onClick={submitNewAlbum}
            >
              Add
            </button>
          </div>
        )}

        {albums.map((album) => {
          const colKey: LibraryCollection = `album:${album.id}`;
          return (
            <div key={album.id} className="lr-tree-row-wrap">
              <button
                id={`photo-album-${album.id}`}
                type="button"
                className={`lr-tree-row ${activeCollection === colKey ? 'active' : ''}`}
                onClick={() => onChangeCollection(colKey)}
              >
                <Folder size={13} />
                <span className="lr-tree-label">{album.name}</span>
                <span className="lr-tree-count mono">{album.photoIds.length}</span>
              </button>
              {activePhotoId && !album.photoIds.includes(activePhotoId) && (
                <button
                  type="button"
                  className="lr-tree-quick-add"
                  title={`Add active photo to "${album.name}"`}
                  onClick={() => onAddPhotoToAlbum(album.id, activePhotoId)}
                >
                  <FolderPlus size={11} />
                </button>
              )}
            </div>
          );
        })}

        {/* By Date & Recently Deleted */}
        <div className="lr-library-section-head" style={{ marginTop: 6 }}>
          <span>By Date</span>
        </div>
        <button
          id="photo-col-by-date"
          type="button"
          className={`lr-tree-row ${activeCollection === 'by-date' ? 'active' : ''}`}
          onClick={() => onChangeCollection('by-date')}
        >
          <Calendar size={13} />
          <span className="lr-tree-label">2026</span>
          <span className="lr-tree-count mono">{counts.all}</span>
        </button>

        <button
          id="photo-col-deleted"
          type="button"
          className={`lr-tree-row ${activeCollection === 'deleted' ? 'active' : ''}`}
          onClick={() => onChangeCollection('deleted')}
        >
          <Trash2 size={13} />
          <span className="lr-tree-label">Recently Deleted</span>
          <span className="lr-tree-count mono">{counts.deleted}</span>
        </button>
      </div>

      {/* Upload + Search */}
      <div className="photo-images-top-actions">
        <button
          id="photo-images-upload-btn"
          type="button"
          className="photo-prop-btn primary"
          onClick={onUploadClick}
        >
          <Upload size={13} />
          <span>Import Photo</span>
        </button>
      </div>

      <div className="photo-images-search-wrap">
        <Search size={13} className="photo-images-search-icon" />
        <input
          id="photo-images-search-input"
          type="search"
          className="photo-images-search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search 100 stock & imported photos…"
          aria-label="Search images"
        />
        {search && (
          <button
            type="button"
            className="photo-images-search-clear"
            onClick={() => setSearch('')}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* Orientation filter */}
      <div className="photo-images-orient-row" role="group" aria-label="Orientation filter">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'landscape', label: 'Land' },
            { id: 'portrait', label: 'Port' },
            { id: 'square', label: 'Sq' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`photo-chip-btn ${orientation === opt.id ? 'active' : ''}`}
            onClick={() => setOrientation(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Category filter chips */}
      <div className="photo-images-cat-chips" role="tablist" aria-label="Image categories">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            className={`photo-images-cat-chip ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Result summary */}
      <div className="photo-images-count-bar">
        <span>
          Showing <strong>{filteredItems.length}</strong> photos
        </span>
        {(search || category !== 'All' || orientation !== 'all' || activeCollection !== 'all') && (
          <button
            type="button"
            className="photo-link-btn"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setOrientation('all');
              onChangeCollection('all');
            }}
          >
            Reset
          </button>
        )}
      </div>

      {/* Photo Grid inside Drawer */}
      {filteredItems.length === 0 ? (
        <div className="photo-images-empty">
          <p>No photos in this view.</p>
          <button
            type="button"
            className="photo-prop-btn"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setOrientation('all');
              onChangeCollection('all');
            }}
          >
            Show All Photos
          </button>
        </div>
      ) : (
        <div className="photo-images-grid" data-testid="photo-images-grid">
          {filteredItems.map((item) => {
            const isFav = favoriteIds.has(item.id);
            const isActive = activePhotoId === item.id;
            const meta = photoMetaMap[item.id];
            return (
              <div
                key={item.id}
                className={`photo-images-card ${isActive ? 'is-active' : ''}`}
                data-photo-id={item.id}
              >
                <div className="photo-images-thumb-wrap">
                  <img
                    src={item.thumbUrl}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    crossOrigin="anonymous"
                    className="photo-images-thumb-img"
                  />

                  <button
                    type="button"
                    className={`photo-images-star-btn ${isFav ? 'is-fav' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(item.id);
                    }}
                    title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                    aria-label={isFav ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
                  >
                    <Star size={11} fill={isFav ? 'currentColor' : 'none'} />
                  </button>

                  {meta?.flag === 'pick' && (
                    <span className="lr-card-flag pick" title="Picked">
                      <Flag size={9} fill="currentColor" />
                    </span>
                  )}
                  {meta?.flag === 'reject' && (
                    <span className="lr-card-flag reject" title="Rejected">
                      <X size={9} />
                    </span>
                  )}

                  {(meta?.rating ?? 0) > 0 && (
                    <span className="lr-card-stars" aria-label={`${meta?.rating} stars`}>
                      {'★'.repeat(meta?.rating ?? 0)}
                    </span>
                  )}

                  <div className="photo-images-card-overlay">
                    {activeCollection === 'deleted' ? (
                      <button
                        type="button"
                        className="photo-images-action-btn primary"
                        onClick={() => onRestoreDeletedPhoto(item.id)}
                      >
                        <RotateCcw size={12} />
                        <span>Restore</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="photo-images-action-btn primary"
                          onClick={() => {
                            if (item.kind === 'stock' && item.stockItem) {
                              onOpenStockAsBase(item.stockItem);
                            } else if (item.kind === 'imported' && item.importedItem) {
                              onOpenImportedAsBase(item.importedItem);
                            }
                          }}
                          title="Open as Base Photo on stage & filmstrip"
                        >
                          <ImagePlus size={12} />
                          <span>Open Photo</span>
                        </button>
                        <button
                          type="button"
                          className="photo-images-action-btn"
                          onClick={() => {
                            if (item.kind === 'stock' && item.stockItem) {
                              onAddStockAsLayer(item.stockItem);
                            } else if (item.kind === 'imported' && item.importedItem) {
                              onAddImportedAsLayer(item.importedItem);
                            }
                          }}
                          title="Place on top of current canvas as a layer"
                        >
                          <Layers size={12} />
                          <span>Add Layer</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="photo-images-card-meta">
                  <span className="photo-images-card-title" title={item.title}>
                    {item.title}
                  </span>
                  <span className="photo-images-card-sub">
                    {item.width}×{item.height}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
