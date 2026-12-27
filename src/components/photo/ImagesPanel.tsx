import { useMemo, useState } from 'react';
import {
  ImagePlus,
  Layers,
  Search,
  Star,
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
import type { FilmstripPhotoItem } from './types';

export type ImagesCategoryFilter = 'All' | 'Imported' | PhotoLibraryCategory;
export type ImagesOrientationFilter = 'all' | PhotoOrientation;

interface ImagesPanelProps {
  importedPhotos: FilmstripPhotoItem[];
  favoriteIds: Set<string>;
  activePhotoId: string | null;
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
  const [favoritesOnly, setFavoritesOnly] = useState(false);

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

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (favoritesOnly && !favoriteIds.has(item.id)) return false;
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
  }, [allItems, category, orientation, favoritesOnly, favoriteIds, search]);

  const favoriteCount = useMemo(
    () => allItems.filter((i) => favoriteIds.has(i.id)).length,
    [allItems, favoriteIds],
  );

  const categories: ImagesCategoryFilter[] = useMemo(() => {
    const base: ImagesCategoryFilter[] = ['All', ...PHOTO_LIBRARY_CATEGORIES];
    if (importedPhotos.length > 0) {
      return ['All', 'Imported', ...PHOTO_LIBRARY_CATEGORIES];
    }
    return base;
  }, [importedPhotos.length]);

  return (
    <div className="photo-images-panel" data-testid="photo-images-panel">
      {/* Top Upload + Favorites row */}
      <div className="photo-images-top-actions">
        <button
          id="photo-images-upload-btn"
          type="button"
          className="photo-prop-btn primary"
          onClick={onUploadClick}
        >
          <Upload size={13} />
          <span>Upload Your Image</span>
        </button>
        <button
          id="photo-images-favorites-toggle"
          type="button"
          className={`photo-prop-btn photo-images-fav-btn ${favoritesOnly ? 'active' : ''}`}
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly((v) => !v)}
          title="Filter favorite photos"
        >
          <Star size={13} fill={favoritesOnly ? 'currentColor' : 'none'} />
          <span>{favoriteCount}</span>
        </button>
      </div>

      {/* Search bar */}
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
            { id: 'landscape', label: 'Landscape' },
            { id: 'portrait', label: 'Portrait' },
            { id: 'square', label: 'Square' },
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
          Showing <strong>{filteredItems.length}</strong> of {allItems.length} photos
        </span>
        {(search || category !== 'All' || orientation !== 'all' || favoritesOnly) && (
          <button
            type="button"
            className="photo-link-btn"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setOrientation('all');
              setFavoritesOnly(false);
            }}
          >
            Reset
          </button>
        )}
      </div>

      {/* Photo Grid */}
      {filteredItems.length === 0 ? (
        <div className="photo-images-empty">
          <p>No photos match your current filter.</p>
          <button
            type="button"
            className="photo-prop-btn"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setOrientation('all');
              setFavoritesOnly(false);
            }}
          >
            Show all photos
          </button>
        </div>
      ) : (
        <div className="photo-images-grid" data-testid="photo-images-grid">
          {filteredItems.map((item) => {
            const isFav = favoriteIds.has(item.id);
            const isActive = activePhotoId === item.id;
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
                    <Star size={12} fill={isFav ? 'currentColor' : 'none'} />
                  </button>

                  {item.kind === 'imported' && (
                    <span className="photo-images-badge">Imported</span>
                  )}

                  <div className="photo-images-card-overlay">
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
                      <span>Open as Base Photo</span>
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
                      <span>Add as Layer</span>
                    </button>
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
