import { useState } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  X,
  Shapes,
  Workflow,
  Bookmark,
} from 'lucide-react';
import type { BoardLibraryBlock } from './boardTypes';

interface BoardLibraryDrawerProps {
  open: boolean;
  builtinBlocks: BoardLibraryBlock[];
  customBlocks: BoardLibraryBlock[];
  selectedCount: number;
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
  onInsertBlock,
  onSaveSelectionToLibrary,
  onDeleteCustomBlock,
  onClose,
}: BoardLibraryDrawerProps) {
  const [tab, setTab] = useState<'all' | 'blocks' | 'diagrams' | 'custom'>('all');
  const [savingName, setSavingName] = useState('');
  const [saveFormOpen, setSaveFormOpen] = useState(false);

  if (!open) return null;

  const allBlocks = [...customBlocks, ...builtinBlocks];
  const filtered =
    tab === 'all'
      ? allBlocks
      : allBlocks.filter((b) => b.category === tab);

  return (
    <aside
      id="board-library-drawer"
      className="ex-library-drawer"
      aria-label="Shape and Diagram Library"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ex-library-head">
        <div className="ex-library-title">
          <BookOpen size={15} />
          <span>Library</span>
        </div>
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

      {/* Save Current Selection to Library */}
      <div className="ex-library-save-bar">
        {saveFormOpen ? (
          <form
            className="ex-library-save-form"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = savingName.trim() || `Saved Block ${customBlocks.length + 1}`;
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

      {/* Category Filter Pills */}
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
            aria-selected={tab === id}
            className={`ex-lib-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Library Grid */}
      <div className="ex-library-list">
        {filtered.length === 0 ? (
          <div className="ex-library-empty">
            <Bookmark size={20} />
            <p>No saved blocks yet. Select shapes on the canvas and click &ldquo;Add selection&rdquo;.</p>
          </div>
        ) : (
          filtered.map((block) => (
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
    </aside>
  );
}
