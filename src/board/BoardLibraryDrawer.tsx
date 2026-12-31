import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  X,
  Shapes,
  Workflow,
  Bookmark,
  Search,
  Check,
  Loader2,
  Layers,
  AlertCircle,
  LayoutGrid,
  Network,
  Boxes,
  Code2,
  TextCursorInput,
  BarChart3,
  Cloud,
  User,
  Coffee,
  Smartphone,
  PenTool,
  ChevronDown,
  ChevronRight,
  Pin,
  GripVertical,
} from 'lucide-react';
import type { BoardLibraryBlock } from './boardTypes';
import {
  EXCALIDRAW_LIBRARY_CATEGORIES,
  fetchExcalidrawLibraryCatalog,
  fetchExcalidrawLibraryPack,
  formatPackSize,
  getCachedExcalidrawPack,
  type ExcalidrawLibraryPackMeta,
  type NormalizedExcalidrawLibraryItem,
} from './excalidrawLibraryClient';
import {
  PRACTICE_CATEGORIES,
  fetchPracticeCatalog,
  type PracticeSheetMeta,
} from './boardPracticeClient';
import { ExcalidrawElementsThumbnail } from './boardThumbnails';

export type BoardLibraryDrawerMode = 'catalog' | 'practice' | 'blocks';

export type BoardDragPayload =
  | { kind: 'block'; block: BoardLibraryBlock }
  | { kind: 'library-item'; packName: string; item: NormalizedExcalidrawLibraryItem };

export const BOARD_DRAG_MIME = 'application/x-gleedwave-board-item';

let activeBoardDragPayload: BoardDragPayload | null = null;

export function setBoardDragPayload(payload: BoardDragPayload | null): void {
  activeBoardDragPayload = payload;
}

export function getBoardDragPayload(): BoardDragPayload | null {
  return activeBoardDragPayload;
}

interface BoardLibraryDrawerProps {
  open: boolean;
  mode: BoardLibraryDrawerMode;
  onModeChange: (mode: BoardLibraryDrawerMode) => void;
  builtinBlocks: BoardLibraryBlock[];
  customBlocks: BoardLibraryBlock[];
  selectedCount: number;
  addedPackIds: Set<string>;
  addingPackId: string | null;
  activePracticeId: string | null;
  insertingPracticeId: string | null;
  onAddExcalidrawPack: (
    pack: ExcalidrawLibraryPackMeta,
  ) => Promise<NormalizedExcalidrawLibraryItem[]>;
  onRemoveExcalidrawPack: (packId: string, packName: string) => void;
  onInsertLibraryItem: (
    item: NormalizedExcalidrawLibraryItem,
    packName: string,
    dropScenePoint?: { x: number; y: number },
  ) => void;
  onInsertPracticeSheet: (sheet: PracticeSheetMeta) => Promise<void>;
  onInsertBlock: (
    block: BoardLibraryBlock,
    dropScenePoint?: { x: number; y: number },
  ) => void;
  onSaveSelectionToLibrary: (name: string) => void;
  onDeleteCustomBlock: (id: string) => void;
  onClose: () => void;
}

export function BoardLibraryDrawer({
  open,
  mode,
  onModeChange,
  builtinBlocks,
  customBlocks,
  selectedCount,
  addedPackIds,
  addingPackId,
  activePracticeId,
  insertingPracticeId,
  onAddExcalidrawPack,
  onRemoveExcalidrawPack,
  onInsertLibraryItem,
  onInsertPracticeSheet,
  onInsertBlock,
  onSaveSelectionToLibrary,
  onDeleteCustomBlock,
  onClose,
}: BoardLibraryDrawerProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogPacks, setCatalogPacks] = useState<ExcalidrawLibraryPackMeta[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [packErrors, setPackErrors] = useState<Record<string, string>>({});
  const [failedPreviewIds, setFailedPreviewIds] = useState<Set<string>>(() => new Set());

  // Expanded installed packs & their loaded Excalidraw library items
  const [expandedPackIds, setExpandedPackIds] = useState<Set<string>>(() => new Set());
  const [loadedPackItems, setLoadedPackItems] = useState<
    Record<string, NormalizedExcalidrawLibraryItem[]>
  >({});
  const [loadingPackItemsId, setLoadingPackItemsId] = useState<string | null>(null);

  // Practice / Trace tab state
  const [practiceSheets, setPracticeSheets] = useState<PracticeSheetMeta[]>([]);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceCategory, setPracticeCategory] = useState<string>('All');
  const [practiceQuery, setPracticeQuery] = useState('');
  const [sheetErrors, setSheetErrors] = useState<Record<string, string>>({});

  // Built-in / Saved blocks tab state
  const [blockTab, setBlockTab] = useState<'all' | 'blocks' | 'diagrams' | 'custom'>('all');
  const [savingName, setSavingName] = useState('');
  const [saveFormOpen, setSaveFormOpen] = useState(false);

  // Lazy-load Excalidraw libraries catalog metadata when the drawer opens
  useEffect(() => {
    if (!open || catalogPacks.length > 0) return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);
    fetchExcalidrawLibraryCatalog()
      .then((catalog) => {
        if (cancelled) return;
        setCatalogPacks(catalog.libraries);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCatalogError(
          err instanceof Error ? err.message : 'Unable to load Excalidraw libraries catalog.',
        );
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, catalogPacks.length]);

  // Lazy-load Practice sheets catalog when the Practice tab is opened
  useEffect(() => {
    if (!open || mode !== 'practice' || practiceSheets.length > 0) return;
    let cancelled = false;
    setPracticeLoading(true);
    setPracticeError(null);
    fetchPracticeCatalog()
      .then((catalog) => {
        if (cancelled) return;
        setPracticeSheets(catalog.sheets);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPracticeError(
          err instanceof Error ? err.message : 'Unable to load practice sheets catalog.',
        );
      })
      .finally(() => {
        if (!cancelled) setPracticeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, practiceSheets.length]);

  const installedPacks = useMemo(
    () => catalogPacks.filter((pack) => addedPackIds.has(pack.id)),
    [catalogPacks, addedPackIds],
  );

  // Build ordered category list: All + Installed + 6 target categories + any extra categories
  const categoryPills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cat of EXCALIDRAW_LIBRARY_CATEGORIES) {
      counts.set(cat, 0);
    }
    const extraCategories: string[] = [];
    for (const pack of catalogPacks) {
      const cat = pack.category || 'Misc';
      if (!counts.has(cat)) {
        counts.set(cat, 0);
        extraCategories.push(cat);
      }
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }

    const pills: Array<{ id: string; label: string; count: number }> = [
      { id: 'All', label: 'All', count: catalogPacks.length },
      { id: 'Installed', label: 'Installed', count: installedPacks.length },
      ...EXCALIDRAW_LIBRARY_CATEGORIES.map((cat) => ({
        id: cat,
        label: cat,
        count: counts.get(cat) ?? 0,
      })),
      ...extraCategories.map((cat) => ({
        id: cat,
        label: cat,
        count: counts.get(cat) ?? 0,
      })),
    ];
    return pills;
  }, [catalogPacks, installedPacks.length]);

  // Practice category pills
  const practiceCategoryPills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cat of PRACTICE_CATEGORIES) {
      counts.set(cat, 0);
    }
    for (const sheet of practiceSheets) {
      counts.set(sheet.category, (counts.get(sheet.category) ?? 0) + 1);
    }
    return [
      { id: 'All', label: 'All', count: practiceSheets.length },
      ...PRACTICE_CATEGORIES.map((cat) => ({
        id: cat,
        label: cat,
        count: counts.get(cat) ?? 0,
      })),
    ];
  }, [practiceSheets]);

  // Instant search across name, author, category, description, and tags
  const filteredPacks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogPacks.filter((pack) => {
      if (selectedCategory === 'Installed') {
        if (!addedPackIds.has(pack.id)) return false;
      } else if (selectedCategory !== 'All' && pack.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hay = [
        pack.name,
        pack.author,
        pack.category,
        pack.description,
        ...(pack.tags ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [catalogPacks, selectedCategory, searchQuery, addedPackIds]);

  // Pinned installed packs shown at the top of "All" view (when no search query)
  const pinnedInstalledPacks = useMemo(() => {
    if (selectedCategory !== 'All' || searchQuery.trim().length > 0) return [];
    return installedPacks;
  }, [installedPacks, searchQuery, selectedCategory]);

  // Instant search across practice sheet title and category
  const filteredPracticeSheets = useMemo(() => {
    const q = practiceQuery.trim().toLowerCase();
    return practiceSheets.filter((sheet) => {
      if (practiceCategory !== 'All' && sheet.category !== practiceCategory) {
        return false;
      }
      if (!q) return true;
      return `${sheet.title} ${sheet.category}`.toLowerCase().includes(q);
    });
  }, [practiceSheets, practiceCategory, practiceQuery]);

  const ensurePackItemsLoaded = useCallback(
    async (pack: ExcalidrawLibraryPackMeta) => {
      const existing = loadedPackItems[pack.id] ?? getCachedExcalidrawPack(pack.id);
      if (existing && existing.length > 0) {
        if (!loadedPackItems[pack.id]) {
          setLoadedPackItems((prev) => ({ ...prev, [pack.id]: existing }));
        }
        return existing;
      }
      setLoadingPackItemsId(pack.id);
      try {
        const items = await fetchExcalidrawLibraryPack(pack);
        setLoadedPackItems((prev) => ({ ...prev, [pack.id]: items }));
        return items;
      } catch (err: unknown) {
        setPackErrors((prev) => ({
          ...prev,
          [pack.id]: err instanceof Error ? err.message : 'Failed to load pack items.',
        }));
        return [];
      } finally {
        setLoadingPackItemsId((cur) => (cur === pack.id ? null : cur));
      }
    },
    [loadedPackItems],
  );

  const toggleExpandPack = useCallback(
    async (pack: ExcalidrawLibraryPackMeta) => {
      const isExpanded = expandedPackIds.has(pack.id);
      if (isExpanded) {
        setExpandedPackIds((prev) => {
          const next = new Set(prev);
          next.delete(pack.id);
          return next;
        });
        return;
      }
      setExpandedPackIds((prev) => {
        const next = new Set(prev);
        next.add(pack.id);
        return next;
      });
      await ensurePackItemsLoaded(pack);
    },
    [ensurePackItemsLoaded, expandedPackIds],
  );

  if (!open) return null;

  const allBlocks = [...customBlocks, ...builtinBlocks];
  const filteredBlocks =
    blockTab === 'all' ? allBlocks : allBlocks.filter((b) => b.category === blockTab);

  const handleAddClick = async (pack: ExcalidrawLibraryPackMeta) => {
    if (addingPackId === pack.id) return;
    if (addedPackIds.has(pack.id)) {
      await toggleExpandPack(pack);
      return;
    }
    setPackErrors((prev) => {
      if (!prev[pack.id]) return prev;
      const next = { ...prev };
      delete next[pack.id];
      return next;
    });
    try {
      const items = await onAddExcalidrawPack(pack);
      setLoadedPackItems((prev) => ({ ...prev, [pack.id]: items }));
      setExpandedPackIds((prev) => {
        const next = new Set(prev);
        next.add(pack.id);
        return next;
      });
    } catch (err: unknown) {
      setPackErrors((prev) => ({
        ...prev,
        [pack.id]: err instanceof Error ? err.message : 'Failed to load library pack.',
      }));
    }
  };

  const handleInsertPracticeClick = async (sheet: PracticeSheetMeta) => {
    if (insertingPracticeId) return;
    setSheetErrors((prev) => {
      if (!prev[sheet.id]) return prev;
      const next = { ...prev };
      delete next[sheet.id];
      return next;
    });
    try {
      await onInsertPracticeSheet(sheet);
    } catch (err: unknown) {
      setSheetErrors((prev) => ({
        ...prev,
        [sheet.id]: err instanceof Error ? err.message : 'Failed to insert practice sheet.',
      }));
    }
  };

  const renderPackItemsGrid = (pack: ExcalidrawLibraryPackMeta) => {
    const items = loadedPackItems[pack.id] ?? getCachedExcalidrawPack(pack.id) ?? [];
    const isLoadingItems = loadingPackItemsId === pack.id && items.length === 0;

    return (
      <div className="ex-pack-items-drawer" data-pack-items-for={pack.id}>
        <div className="ex-pack-items-hint">
          <span>Click any item to place at center, or drag onto canvas</span>
          <span className="ex-pack-items-count">{items.length} items</span>
        </div>
        {isLoadingItems ? (
          <div className="ex-pack-items-loading">
            <Loader2 size={15} className="ex-spin" />
            <span>Loading items…</span>
          </div>
        ) : items.length === 0 ? (
          <div className="ex-pack-items-loading">No items found in this pack.</div>
        ) : (
          <div className="ex-pack-items-grid">
            {items.map((item, idx) => {
              const label = item.name || `${pack.name} #${idx + 1}`;
              return (
                <button
                  key={`${pack.id}-${item.id}-${idx}`}
                  type="button"
                  draggable
                  className="ex-pack-item-tile"
                  data-pack-item-id={item.id}
                  title={`Click or drag "${label}" onto canvas`}
                  onClick={() => onInsertLibraryItem(item, pack.name)}
                  onDragStart={(e) => {
                    const payload: BoardDragPayload = {
                      kind: 'library-item',
                      packName: pack.name,
                      item,
                    };
                    setBoardDragPayload(payload);
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('text/plain', label);
                    try {
                      e.dataTransfer.setData(BOARD_DRAG_MIME, '1');
                    } catch {
                      // Ignore custom MIME restriction
                    }
                  }}
                  onDragEnd={() => {
                    window.setTimeout(() => setBoardDragPayload(null), 80);
                  }}
                >
                  <div className="ex-pack-item-thumb">
                    <ExcalidrawElementsThumbnail elements={item.elements} />
                  </div>
                  <span className="ex-pack-item-label">{item.name || `#${idx + 1}`}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPackCard = (pack: ExcalidrawLibraryPackMeta, pinned = false) => {
    const isAdded = addedPackIds.has(pack.id);
    const isAdding = addingPackId === pack.id;
    const isExpanded = expandedPackIds.has(pack.id);
    const errText = packErrors[pack.id];
    const showPreviewImg = Boolean(pack.preview) && !failedPreviewIds.has(pack.id);

    return (
      <article
        key={pinned ? `pinned-${pack.id}` : pack.id}
        className={`ex-pack-card ${isAdded ? 'is-added' : ''} ${isExpanded ? 'is-expanded' : ''}`}
        data-pack-id={pack.id}
        data-pack-category={pack.category}
        data-pack-pinned={pinned ? 'true' : undefined}
      >
        {!pinned && (
          <div className="ex-pack-preview-wrap">
            {showPreviewImg ? (
              <img
                src={pack.preview!}
                alt={`${pack.name} preview`}
                className="ex-pack-preview-img"
                loading="lazy"
                crossOrigin="anonymous"
                onError={() => {
                  setFailedPreviewIds((prev) => {
                    if (prev.has(pack.id)) return prev;
                    const next = new Set(prev);
                    next.add(pack.id);
                    return next;
                  });
                }}
              />
            ) : (
              <div className="ex-pack-preview-fallback" aria-hidden="true">
                <Shapes size={22} />
                <span>{pack.itemCount} vector items</span>
              </div>
            )}
          </div>
        )}
        <div className="ex-pack-body">
          <div className="ex-pack-head-row">
            <strong className="ex-pack-name">{pack.name}</strong>
            <span className="ex-pack-cat-badge">{pack.category}</span>
          </div>
          {!pinned && pack.description && (
            <p className="ex-pack-desc">{pack.description}</p>
          )}
          <div className="ex-pack-meta">
            <span>by {pack.author}</span>
            <span>·</span>
            <span>{pack.itemCount} items</span>
            <span>·</span>
            <span>{formatPackSize(pack.fileBytes)}</span>
            {!pinned && (
              <>
                <span>·</span>
                <span>{pack.license}</span>
              </>
            )}
          </div>
          {errText && (
            <div className="ex-pack-error" role="alert">
              {errText}
            </div>
          )}
          <div className="ex-pack-actions">
            {isAdded ? (
              <>
                <button
                  type="button"
                  className="ex-pack-expand-btn"
                  data-pack-status="added"
                  aria-expanded={isExpanded}
                  onClick={() => void toggleExpandPack(pack)}
                >
                  {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Check size={12} />
                  <span>{isExpanded ? 'Hide Items' : `Browse ${pack.itemCount} Items`}</span>
                </button>
                <button
                  type="button"
                  className="ex-pack-remove-btn"
                  title={`Remove ${pack.name} from Installed`}
                  aria-label={`Remove ${pack.name}`}
                  onClick={() => {
                    onRemoveExcalidrawPack(pack.id, pack.name);
                    setExpandedPackIds((prev) => {
                      const next = new Set(prev);
                      next.delete(pack.id);
                      return next;
                    });
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="ex-pack-add-btn"
                disabled={isAdding || Boolean(addingPackId)}
                onClick={() => void handleAddClick(pack)}
              >
                {isAdding ? (
                  <>
                    <Loader2 size={13} className="ex-spin" />
                    <span>Adding…</span>
                  </>
                ) : (
                  <>
                    <Plus size={13} />
                    <span>Add to Board</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        {isAdded && isExpanded && renderPackItemsGrid(pack)}
      </article>
    );
  };

  const headerTitle =
    mode === 'practice'
      ? 'Practice & Trace'
      : mode === 'blocks'
        ? 'Quick Blocks'
        : 'Libraries';
  const headerCount =
    mode === 'practice'
      ? practiceSheets.length
      : mode === 'blocks'
        ? allBlocks.length
        : catalogPacks.length;

  return (
    <aside
      id="board-library-drawer"
      className="ex-library-drawer"
      aria-label="Board Libraries and Quick Blocks Browser"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Mobile bottom-sheet handle */}
      <div className="ex-library-sheet-handle" aria-hidden="true">
        <span />
      </div>

      {/* Header */}
      <div className="ex-library-head">
        <div className="ex-library-title">
          {mode === 'practice' ? (
            <PenTool size={15} />
          ) : mode === 'blocks' ? (
            <Shapes size={15} />
          ) : (
            <BookOpen size={15} />
          )}
          <span>{headerTitle}</span>
          {headerCount > 0 && (
            <span className="ex-library-count-chip">{headerCount}</span>
          )}
        </div>
        <div className="ex-library-head-actions">
          <button
            type="button"
            className="ex-icon-sm"
            onClick={onClose}
            aria-label="Close library"
            title="Close Library"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Primary Mode Tabs: Libraries | Practice | Quick Blocks */}
      <div className="ex-library-mode-bar">
        <div className="ex-library-mode-switch full" role="tablist" aria-label="Library view">
          <button
            id="board-lib-mode-catalog"
            type="button"
            role="tab"
            aria-selected={mode === 'catalog'}
            className={`ex-library-mode-btn ${mode === 'catalog' ? 'active' : ''}`}
            onClick={() => onModeChange('catalog')}
          >
            Libraries
          </button>
          <button
            id="board-lib-mode-practice"
            type="button"
            role="tab"
            aria-selected={mode === 'practice'}
            className={`ex-library-mode-btn ${mode === 'practice' ? 'active' : ''}`}
            onClick={() => onModeChange('practice')}
          >
            Practice
          </button>
          <button
            id="board-lib-mode-blocks"
            type="button"
            role="tab"
            aria-selected={mode === 'blocks'}
            className={`ex-library-mode-btn ${mode === 'blocks' ? 'active' : ''}`}
            onClick={() => onModeChange('blocks')}
          >
            Quick Blocks
          </button>
        </div>
      </div>

      {mode === 'catalog' ? (
        <>
          {/* Instant Search Bar */}
          <div className="ex-library-search-wrap">
            <Search size={14} className="ex-library-search-icon" aria-hidden="true" />
            <input
              id="board-library-search"
              type="search"
              className="ex-library-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search packs, authors, tags (AWS, C4, charts…)"
              aria-label="Search Excalidraw libraries"
            />
            {searchQuery && (
              <button
                type="button"
                className="ex-library-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Category Filter Pills with Icons and Count Badges */}
          <div
            id="board-library-category-pills"
            className="ex-library-pills"
            role="tablist"
            aria-label="Library categories"
          >
            {categoryPills.map((pill) => {
              const active = selectedCategory === pill.id;
              const Icon =
                pill.id === 'All'
                  ? LayoutGrid
                  : pill.id === 'Installed'
                    ? Pin
                    : pill.id === 'Software Architecture'
                      ? Network
                      : pill.id === 'Architecture Components'
                        ? Boxes
                        : pill.id === 'Software Logos'
                          ? Code2
                          : pill.id === 'Forms'
                            ? TextCursorInput
                            : pill.id === 'Data Viz'
                              ? BarChart3
                              : pill.id === 'Cloud'
                                ? Cloud
                                : Layers;
              return (
                <button
                  key={pill.id}
                  id={`board-lib-cat-${pill.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-category={pill.id}
                  className={`ex-library-pill ${active ? 'active' : ''}`}
                  onClick={() => setSelectedCategory(pill.id)}
                >
                  <Icon size={13} className="ex-library-pill-icon" aria-hidden="true" />
                  <span className="ex-library-pill-label">{pill.label}</span>
                  <span className="ex-library-pill-count">({pill.count})</span>
                </button>
              );
            })}
          </div>

          {/* Pack Cards List */}
          <div className="ex-library-list ex-library-catalog-list">
            {catalogLoading ? (
              <div className="ex-library-empty">
                <Loader2 size={18} className="ex-spin" />
                <p>Loading Excalidraw libraries…</p>
              </div>
            ) : catalogError ? (
              <div className="ex-library-empty">
                <AlertCircle size={18} />
                <p>{catalogError}</p>
              </div>
            ) : filteredPacks.length === 0 ? (
              <div className="ex-library-empty">
                <Layers size={18} />
                <p>
                  {selectedCategory === 'Installed'
                    ? 'No packs added yet. Click "+ Add to Board" on any pack to install and browse its elements.'
                    : 'No library packs match your filter.'}
                </p>
              </div>
            ) : (
              <>
                {/* Pinned Installed Packs section at top of All tab */}
                {pinnedInstalledPacks.length > 0 && (
                  <section
                    id="board-installed-packs-pinned"
                    className="ex-installed-pinned-section"
                    aria-label="Installed library packs"
                  >
                    <div className="ex-installed-pinned-head">
                      <Pin size={12} />
                      <span>Added to Board ({pinnedInstalledPacks.length})</span>
                    </div>
                    <div className="ex-installed-pinned-list">
                      {pinnedInstalledPacks.map((pack) => renderPackCard(pack, true))}
                    </div>
                  </section>
                )}

                {filteredPacks
                  .filter((p) =>
                    pinnedInstalledPacks.length > 0 ? !addedPackIds.has(p.id) : true,
                  )
                  .map((pack) => renderPackCard(pack, false))}
              </>
            )}
          </div>
        </>
      ) : mode === 'practice' ? (
        <>
          {/* Practice Search Bar */}
          <div className="ex-library-search-wrap">
            <Search size={14} className="ex-library-search-icon" aria-hidden="true" />
            <input
              id="board-practice-search"
              type="search"
              className="ex-library-search-input"
              value={practiceQuery}
              onChange={(e) => setPracticeQuery(e.target.value)}
              placeholder="Search practice sheets (perspective, head, mug…)"
              aria-label="Search practice sheets"
            />
            {practiceQuery && (
              <button
                type="button"
                className="ex-library-search-clear"
                onClick={() => setPracticeQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Practice Category Filter Pills */}
          <div
            id="board-practice-category-pills"
            className="ex-library-pills"
            role="tablist"
            aria-label="Practice categories"
          >
            {practiceCategoryPills.map((pill) => {
              const active = practiceCategory === pill.id;
              const Icon =
                pill.id === 'All'
                  ? LayoutGrid
                  : pill.id === 'Basics'
                    ? Shapes
                    : pill.id === 'Faces & Poses'
                      ? User
                      : pill.id === 'Objects'
                        ? Coffee
                        : pill.id === 'UI Frames'
                          ? Smartphone
                          : Layers;
              return (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-practice-category={pill.id}
                  className={`ex-library-pill ${active ? 'active' : ''}`}
                  onClick={() => setPracticeCategory(pill.id)}
                >
                  <Icon size={13} className="ex-library-pill-icon" aria-hidden="true" />
                  <span className="ex-library-pill-label">{pill.label}</span>
                  <span className="ex-library-pill-count">({pill.count})</span>
                </button>
              );
            })}
          </div>

          {/* Practice Sheets Grid */}
          <div className="ex-library-list ex-practice-list">
            {practiceLoading ? (
              <div className="ex-library-empty">
                <Loader2 size={18} className="ex-spin" />
                <p>Loading practice sheets…</p>
              </div>
            ) : practiceError ? (
              <div className="ex-library-empty">
                <AlertCircle size={18} />
                <p>{practiceError}</p>
              </div>
            ) : filteredPracticeSheets.length === 0 ? (
              <div className="ex-library-empty">
                <PenTool size={18} />
                <p>No practice sheets match your filter.</p>
              </div>
            ) : (
              <div className="ex-practice-grid">
                {filteredPracticeSheets.map((sheet) => {
                  const isActive = activePracticeId === sheet.id;
                  const isInserting = insertingPracticeId === sheet.id;
                  const errText = sheetErrors[sheet.id];

                  return (
                    <button
                      key={sheet.id}
                      id={`board-practice-sheet-${sheet.id}`}
                      type="button"
                      className={`ex-practice-card ${isActive ? 'is-active' : ''}`}
                      data-practice-id={sheet.id}
                      data-practice-category={sheet.category}
                      disabled={Boolean(insertingPracticeId)}
                      onClick={() => void handleInsertPracticeClick(sheet)}
                      title={`Insert "${sheet.title}" locked at 35% opacity for tracing`}
                    >
                      <div className="ex-practice-thumb-wrap">
                        <img
                          src={sheet.preview}
                          alt={sheet.title}
                          className="ex-practice-thumb-img"
                          loading="lazy"
                          crossOrigin="anonymous"
                        />
                        {isInserting && (
                          <span className="ex-practice-thumb-overlay">
                            <Loader2 size={16} className="ex-spin" />
                          </span>
                        )}
                        {isActive && !isInserting && (
                          <span className="ex-practice-active-chip">
                            <Check size={11} />
                            <span>On Board</span>
                          </span>
                        )}
                      </div>
                      <div className="ex-practice-card-body">
                        <strong className="ex-practice-card-title">{sheet.title}</strong>
                        <span className="ex-practice-card-cat">{sheet.category}</span>
                        {errText && (
                          <span className="ex-pack-error" role="alert">
                            {errText}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Save Current Selection to Library */}
          <div className="ex-library-save-bar">
            {saveFormOpen ? (
              <form
                className="ex-library-save-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed =
                    savingName.trim() || `Saved Block ${customBlocks.length + 1}`;
                  onSaveSelectionToLibrary(trimmed);
                  setSavingName('');
                  setSaveFormOpen(false);
                }}
              >
                <input
                  type="text"
                  value={savingName}
                  onChange={(e) => setSavingName(e.target.value)}
                  placeholder="Block name…"
                  autoFocus
                  maxLength={32}
                />
                <button type="submit" className="ex-btn-accent-sm">
                  Save
                </button>
                <button
                  type="button"
                  className="ex-icon-sm"
                  onClick={() => setSaveFormOpen(false)}
                  aria-label="Cancel"
                >
                  <X size={13} />
                </button>
              </form>
            ) : (
              <button
                id="board-library-save-selection-btn"
                type="button"
                className="ex-library-add-btn"
                disabled={selectedCount === 0}
                onClick={() => setSaveFormOpen(true)}
                title={
                  selectedCount > 0
                    ? 'Save selected elements as a reusable library block'
                    : 'Select one or more shapes on the canvas to save to Quick Blocks'
                }
              >
                <Plus size={14} />
                <span>
                  {selectedCount > 0
                    ? `Add selection (${selectedCount}) to Quick Blocks`
                    : 'Select shapes to save block'}
                </span>
              </button>
            )}
          </div>

          {/* Quick Blocks Sub-Tabs */}
          <div className="ex-library-tabs" role="tablist">
            {(
              [
                ['all', 'All'],
                ['blocks', 'Blocks'],
                ['diagrams', 'Diagrams'],
                ['custom', `Saved (${customBlocks.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={blockTab === id}
                className={`ex-lib-tab ${blockTab === id ? 'active' : ''}`}
                onClick={() => setBlockTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Quick Blocks Grid with Visual Shape Previews + Drag & Drop */}
          <div className="ex-library-list ex-quick-blocks-list">
            {filteredBlocks.length === 0 ? (
              <div className="ex-library-empty">
                <Bookmark size={20} />
                <p>
                  No saved blocks yet. Select shapes on the canvas and click
                  &ldquo;Add selection&rdquo;.
                </p>
              </div>
            ) : (
              filteredBlocks.map((block) => (
                <div
                  key={block.id}
                  id={`board-lib-item-${block.id}`}
                  className="ex-library-card ex-quick-block-card"
                  role="button"
                  tabIndex={0}
                  draggable
                  title={`Click to insert or drag "${block.name}" onto canvas`}
                  onClick={() => onInsertBlock(block)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInsertBlock(block);
                    }
                  }}
                  onDragStart={(e) => {
                    const payload: BoardDragPayload = { kind: 'block', block };
                    setBoardDragPayload(payload);
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('text/plain', block.name);
                    try {
                      e.dataTransfer.setData(BOARD_DRAG_MIME, '1');
                    } catch {
                      // Ignore custom MIME restriction
                    }
                  }}
                  onDragEnd={() => {
                    window.setTimeout(() => setBoardDragPayload(null), 80);
                  }}
                >
                  <div className="ex-quick-block-preview" aria-hidden="true">
                    <ExcalidrawElementsThumbnail elements={block.items} />
                  </div>
                  <div className="ex-quick-block-info">
                    <div className="ex-library-card-top">
                      <span className="ex-library-card-icon">
                        {block.category === 'diagrams' ? (
                          <Workflow size={13} />
                        ) : block.category === 'custom' ? (
                          <Bookmark size={13} />
                        ) : (
                          <Shapes size={13} />
                        )}
                      </span>
                      <strong>{block.name}</strong>
                      <span className="ex-quick-block-drag-grip" aria-hidden="true">
                        <GripVertical size={12} />
                      </span>
                      {block.category === 'custom' && (
                        <button
                          type="button"
                          className="ex-library-del-btn"
                          title={`Delete ${block.name}`}
                          aria-label={`Delete ${block.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomBlock(block.id);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                    <p className="ex-library-card-desc">{block.description}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
