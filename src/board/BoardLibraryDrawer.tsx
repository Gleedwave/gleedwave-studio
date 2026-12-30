import { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import type { BoardLibraryBlock } from './boardTypes';
import {
  EXCALIDRAW_LIBRARY_CATEGORIES,
  fetchExcalidrawLibraryCatalog,
  formatPackSize,
  type ExcalidrawLibraryPackMeta,
} from './excalidrawLibraryClient';
import {
  PRACTICE_CATEGORIES,
  fetchPracticeCatalog,
  type PracticeSheetMeta,
} from './boardPracticeClient';

interface BoardLibraryDrawerProps {
  open: boolean;
  builtinBlocks: BoardLibraryBlock[];
  customBlocks: BoardLibraryBlock[];
  selectedCount: number;
  addedPackIds: Set<string>;
  addingPackId: string | null;
  activePracticeId: string | null;
  insertingPracticeId: string | null;
  onAddExcalidrawPack: (pack: ExcalidrawLibraryPackMeta) => Promise<void>;
  onInsertPracticeSheet: (sheet: PracticeSheetMeta) => Promise<void>;
  onInsertBlock: (block: BoardLibraryBlock) => void;
  onSaveSelectionToLibrary: (name: string) => void;
  onDeleteCustomBlock: (id: string) => void;
  onClose: () => void;
}

export function BoardLibraryDrawer({
  open,
  builtinBlocks,
  customBlocks,
  selectedCount,
  addedPackIds,
  addingPackId,
  activePracticeId,
  insertingPracticeId,
  onAddExcalidrawPack,
  onInsertPracticeSheet,
  onInsertBlock,
  onSaveSelectionToLibrary,
  onDeleteCustomBlock,
  onClose,
}: BoardLibraryDrawerProps) {
  const [drawerMode, setDrawerMode] = useState<'catalog' | 'practice' | 'blocks'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogPacks, setCatalogPacks] = useState<ExcalidrawLibraryPackMeta[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [packErrors, setPackErrors] = useState<Record<string, string>>({});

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
    if (!open || drawerMode !== 'practice' || practiceSheets.length > 0) return;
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
  }, [open, drawerMode, practiceSheets.length]);

  // Build ordered category list: All + 6 target categories + any existing extra categories (e.g. Misc)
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
  }, [catalogPacks]);

  // Practice category pills: All (20), Basics (5), Faces & Poses (5), Objects (5), UI Frames (5)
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
      if (selectedCategory !== 'All' && pack.category !== selectedCategory) {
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
  }, [catalogPacks, selectedCategory, searchQuery]);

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

  if (!open) return null;

  const allBlocks = [...customBlocks, ...builtinBlocks];
  const filteredBlocks =
    blockTab === 'all' ? allBlocks : allBlocks.filter((b) => b.category === blockTab);

  const handleAddClick = async (pack: ExcalidrawLibraryPackMeta) => {
    if (addedPackIds.has(pack.id) || addingPackId === pack.id) return;
    setPackErrors((prev) => {
      if (!prev[pack.id]) return prev;
      const next = { ...prev };
      delete next[pack.id];
      return next;
    });
    try {
      await onAddExcalidrawPack(pack);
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

  const headerTitle =
    drawerMode === 'practice'
      ? 'Practice & Trace'
      : drawerMode === 'blocks'
        ? 'Quick Blocks'
        : 'Libraries';
  const headerCount =
    drawerMode === 'practice'
      ? practiceSheets.length
      : drawerMode === 'blocks'
        ? allBlocks.length
        : catalogPacks.length;

  return (
    <aside
      id="board-library-drawer"
      className="ex-library-drawer"
      aria-label="Board Libraries and Practice Browser"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Mobile bottom-sheet handle */}
      <div className="ex-library-sheet-handle" aria-hidden="true">
        <span />
      </div>

      {/* Header */}
      <div className="ex-library-head">
        <div className="ex-library-title">
          {drawerMode === 'practice' ? <PenTool size={15} /> : <BookOpen size={15} />}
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
            aria-selected={drawerMode === 'catalog'}
            className={`ex-library-mode-btn ${drawerMode === 'catalog' ? 'active' : ''}`}
            onClick={() => setDrawerMode('catalog')}
          >
            Libraries
          </button>
          <button
            id="board-lib-mode-practice"
            type="button"
            role="tab"
            aria-selected={drawerMode === 'practice'}
            className={`ex-library-mode-btn ${drawerMode === 'practice' ? 'active' : ''}`}
            onClick={() => setDrawerMode('practice')}
          >
            Practice
          </button>
          <button
            id="board-lib-mode-blocks"
            type="button"
            role="tab"
            aria-selected={drawerMode === 'blocks'}
            className={`ex-library-mode-btn ${drawerMode === 'blocks' ? 'active' : ''}`}
            onClick={() => setDrawerMode('blocks')}
          >
            Quick Blocks
          </button>
        </div>
      </div>

      {drawerMode === 'catalog' ? (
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
                <p>No library packs match your filter.</p>
              </div>
            ) : (
              filteredPacks.map((pack) => {
                const isAdded = addedPackIds.has(pack.id);
                const isAdding = addingPackId === pack.id;
                const errText = packErrors[pack.id];

                return (
                  <article
                    key={pack.id}
                    className={`ex-pack-card ${isAdded ? 'is-added' : ''}`}
                    data-pack-id={pack.id}
                    data-pack-category={pack.category}
                  >
                    {pack.preview && (
                      <div className="ex-pack-preview-wrap">
                        <img
                          src={pack.preview}
                          alt={`${pack.name} preview`}
                          className="ex-pack-preview-img"
                          loading="lazy"
                          crossOrigin="anonymous"
                        />
                      </div>
                    )}
                    <div className="ex-pack-body">
                      <div className="ex-pack-head-row">
                        <strong className="ex-pack-name">{pack.name}</strong>
                        <span className="ex-pack-cat-badge">{pack.category}</span>
                      </div>
                      {pack.description && (
                        <p className="ex-pack-desc">{pack.description}</p>
                      )}
                      <div className="ex-pack-meta">
                        <span>by {pack.author}</span>
                        <span>·</span>
                        <span>{pack.itemCount} items</span>
                        <span>·</span>
                        <span>{formatPackSize(pack.fileBytes)}</span>
                        <span>·</span>
                        <span>{pack.license}</span>
                      </div>
                      {errText && (
                        <div className="ex-pack-error" role="alert">
                          {errText}
                        </div>
                      )}
                      <div className="ex-pack-actions">
                        {isAdded ? (
                          <span
                            className="ex-pack-added-badge"
                            data-pack-status="added"
                          >
                            <Check size={13} />
                            <span>Added</span>
                          </span>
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
                  </article>
                );
              })
            )}
          </div>
        </>
      ) : drawerMode === 'practice' ? (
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
                    : 'Select one or more shapes on the canvas to save to Library'
                }
              >
                <Plus size={14} />
                <span>
                  {selectedCount > 0
                    ? `Add selection (${selectedCount}) to Library`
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

          {/* Quick Blocks Grid */}
          <div className="ex-library-list">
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
                  className="ex-library-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onInsertBlock(block)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInsertBlock(block);
                    }
                  }}
                >
                  <div className="ex-library-card-top">
                    <span className="ex-library-card-icon">
                      {block.category === 'diagrams' ? (
                        <Workflow size={14} />
                      ) : block.category === 'custom' ? (
                        <Bookmark size={14} />
                      ) : (
                        <Shapes size={14} />
                      )}
                    </span>
                    <strong>{block.name}</strong>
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
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
