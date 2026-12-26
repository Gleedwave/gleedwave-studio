import { useState } from 'react';
import {
  Layers,
  FileStack,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Plus,
  Type,
  Shapes,
  Image as ImageIcon,
  Film,
  X,
  Folder,
} from 'lucide-react';
import { PageThumbnail } from './LayerContent';
import type { CanvasLayer, CanvasPageData } from './types';

interface RightDrawerProps {
  open: boolean;
  onClose: () => void;
  pages: CanvasPageData[];
  activePage: CanvasPageData;
  selectedIds: string[];
  onSelectLayer: (id: string, additive: boolean) => void;
  onToggleLayerVisible: (id: string) => void;
  onToggleLayerLock: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onMoveLayerOrder: (id: string, dir: 'up' | 'down') => void;
  onDeleteLayer: (id: string) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (pageId: string) => void;
  onMovePage: (pageId: string, dir: -1 | 1) => void;
  onDeletePage: (pageId: string) => void;
}

export function RightDrawer({
  open,
  onClose,
  pages,
  activePage,
  selectedIds,
  onSelectLayer,
  onToggleLayerVisible,
  onToggleLayerLock,
  onRenameLayer,
  onMoveLayerOrder,
  onDeleteLayer,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onMovePage,
  onDeletePage,
}: RightDrawerProps) {
  const [tab, setTab] = useState<'layers' | 'pages'>('layers');
  const [renamingId, setRenamingId] = useState<string | null>(null);

  if (!open) return null;

  const reversedLayers = [...activePage.layers].reverse();

  const renderLayerIcon = (layer: CanvasLayer) => {
    if (layer.kind === 'text') return <Type size={13} />;
    if (layer.kind === 'image') return <ImageIcon size={13} />;
    if (layer.kind === 'video') return <Film size={13} />;
    return <Shapes size={13} />;
  };

  return (
    <aside className="cnv-right-drawer" aria-label="Layers and Pages">
      <div className="cnv-right-tabs">
        <button
          id="canvas-drawer-tab-layers"
          type="button"
          className={`cnv-right-tab ${tab === 'layers' ? 'active' : ''}`}
          onClick={() => setTab('layers')}
        >
          <Layers size={13} />
          <span>Layers</span>
          <span className="cnv-count-pill">{activePage.layers.length}</span>
        </button>
        <button
          id="canvas-drawer-tab-pages"
          type="button"
          className={`cnv-right-tab ${tab === 'pages' ? 'active' : ''}`}
          onClick={() => setTab('pages')}
        >
          <FileStack size={13} />
          <span>Pages</span>
          <span className="cnv-count-pill">{pages.length}</span>
        </button>
        <button
          type="button"
          className="cnv-icon-btn"
          onClick={onClose}
          title="Hide panel"
          aria-label="Close layers and pages drawer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="cnv-drawer-scroll">
        {tab === 'layers' && (
          <div className="cnv-layer-stack">
            {reversedLayers.length === 0 ? (
              <div className="cnv-empty-hint">
                No layers on this page yet. Add text, elements, or uploads from the left rail.
              </div>
            ) : (
              reversedLayers.map((layer) => {
                const isSelected = selectedIds.includes(layer.id);
                return (
                  <div
                    key={layer.id}
                    className={`cnv-layer-item ${isSelected ? 'active' : ''} ${!layer.visible ? 'dimmed' : ''}`}
                    onClick={(e) => onSelectLayer(layer.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                  >
                    <span className="cnv-layer-ico">{renderLayerIcon(layer)}</span>

                    {renamingId === layer.id ? (
                      <input
                        className="cnv-layer-rename-input"
                        autoFocus
                        value={layer.name}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onRenameLayer(layer.id, e.target.value)}
                        onBlur={() => setRenamingId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            setRenamingId(null);
                          }
                        }}
                      />
                    ) : (
                      <span
                        className="cnv-layer-name"
                        title="Double-click to rename"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(layer.id);
                        }}
                      >
                        {layer.name}
                        {layer.groupId && (
                          <span className="cnv-group-tag" title="Grouped">
                            <Folder size={9} />
                          </span>
                        )}
                      </span>
                    )}

                    <div className="cnv-layer-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        title="Move up"
                        onClick={() => onMoveLayerOrder(layer.id, 'up')}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        title="Move down"
                        onClick={() => onMoveLayerOrder(layer.id, 'down')}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        title={layer.visible ? 'Hide' : 'Show'}
                        onClick={() => onToggleLayerVisible(layer.id)}
                      >
                        {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        title={layer.locked ? 'Unlock' : 'Lock'}
                        onClick={() => onToggleLayerLock(layer.id)}
                      >
                        {layer.locked ? <Lock size={11} /> : <Unlock size={11} />}
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm danger"
                        title="Delete"
                        onClick={() => onDeleteLayer(layer.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'pages' && (
          <div className="cnv-pages-list">
            {pages.map((p, idx) => {
              const isCurrent = p.id === activePage.id;
              return (
                <div
                  key={p.id}
                  className={`cnv-page-card ${isCurrent ? 'active' : ''}`}
                  onClick={() => onSelectPage(p.id)}
                >
                  <div className="cnv-page-card-thumb">
                    <PageThumbnail page={p} maxWidth={184} maxHeight={108} />
                  </div>
                  <div className="cnv-page-card-foot">
                    <div className="cnv-page-card-meta">
                      <strong>
                        {idx + 1}. {p.name}
                      </strong>
                      <span className="mono">
                        {p.width}×{p.height} · {p.layers.length} layers
                      </span>
                    </div>
                    <div className="cnv-page-card-btns" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        disabled={idx === 0}
                        title="Move page up"
                        onClick={() => onMovePage(p.id, -1)}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        disabled={idx === pages.length - 1}
                        title="Move page down"
                        onClick={() => onMovePage(p.id, 1)}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm"
                        title="Duplicate page"
                        onClick={() => onDuplicatePage(p.id)}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        className="cnv-icon-btn sm danger"
                        disabled={pages.length <= 1}
                        title="Delete page"
                        onClick={() => onDeletePage(p.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="cnv-add-page-full-btn"
              onClick={onAddPage}
            >
              <Plus size={14} /> Add New Page
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
