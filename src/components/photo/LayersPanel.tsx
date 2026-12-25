import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Type,
  Shapes,
  Copy,
  Layers,
  Merge,
  Trash2,
  GripVertical,
} from 'lucide-react';
import {
  BLEND_MODES,
  type LayerBlendMode,
  type PhotoLayer,
} from './types';
import { drawShapePath, type RasterImageCache } from './compositor';

interface LayersPanelProps {
  layers: PhotoLayer[]; // bottom-to-top
  selectedLayerId: string | null;
  imageCache: RasterImageCache;
  renderVersion: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectLayer: (id: string) => void;
  onAddRasterLayer: () => void;
  onAddTextLayer: () => void;
  onAddShapeLayer: () => void;
  onDuplicateLayer: (id: string) => void;
  onMergeDown: (id: string) => void;
  onFlattenAll: () => void;
  onDeleteLayer: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<PhotoLayer>, recordHistory?: boolean) => void;
  onBeginLayerEdit: () => void;
  onReorderLayers: (fromIndexBottomUp: number, toIndexBottomUp: number) => void;
}

function LayerThumbnail({
  layer,
  imageCache,
  renderVersion,
}: {
  layer: PhotoLayer;
  imageCache: RasterImageCache;
  renderVersion: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const tw = c.width;
    const th = c.height;
    ctx.clearRect(0, 0, tw, th);

    if (layer.kind === 'raster') {
      const img = imageCache.get(layer.dataUrl);
      if (img) {
        const scale = Math.min(tw / Math.max(1, img.naturalWidth), th / Math.max(1, img.naturalHeight));
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (tw - dw) / 2, (th - dh) / 2, dw, dh);
      }
    } else if (layer.kind === 'shape') {
      ctx.save();
      ctx.translate(tw / 2, th / 2);
      const scale = Math.min((tw - 6) / Math.max(1, layer.width), (th - 6) / Math.max(1, layer.height));
      const sw = Math.max(6, layer.width * scale);
      const sh = Math.max(6, layer.height * scale);
      drawShapePath(ctx, layer, sw, sh);
      if (layer.fillEnabled && layer.shapeKind !== 'line') {
        ctx.fillStyle = layer.fillColor;
        ctx.fill();
      }
      if (layer.strokeWidth > 0) {
        ctx.strokeStyle = layer.strokeColor;
        ctx.lineWidth = Math.max(1.5, layer.strokeWidth * scale);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = layer.color;
      ctx.font = '700 18px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('T', tw / 2, th / 2 + 1);
    }
  }, [layer, imageCache, renderVersion]);

  return <canvas ref={ref} width={40} height={30} className="photo-layer-thumb" />;
}

export function LayersPanel({
  layers,
  selectedLayerId,
  imageCache,
  renderVersion,
  collapsed,
  onToggleCollapse,
  onSelectLayer,
  onAddRasterLayer,
  onAddTextLayer,
  onAddShapeLayer,
  onDuplicateLayer,
  onMergeDown,
  onFlattenAll,
  onDeleteLayer,
  onUpdateLayer,
  onBeginLayerEdit,
  onReorderLayers,
}: LayersPanelProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);

  const selectedIndex = layers.findIndex((l) => l.id === selectedLayerId);
  const selectedLayer = selectedIndex >= 0 ? layers[selectedIndex] : null;
  const canMergeDown = selectedIndex > 0;

  // Photoshop convention: topmost layer displayed first
  const displayLayers = [...layers].reverse();

  return (
    <section className="photo-panel-section photo-layers-section" aria-label="Layers panel">
      <div className="photo-panel-header">
        <button
          type="button"
          className="photo-panel-toggle"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          <span>Layers</span>
          <span className="photo-count-pill mono">{layers.length}</span>
        </button>

        <div className="photo-layer-quick-adds">
          <button
            id="photo-add-raster-layer"
            type="button"
            className="photo-icon-mini"
            onClick={onAddRasterLayer}
            title="New Raster Layer"
            aria-label="New raster layer"
          >
            <Plus size={13} />
          </button>
          <button
            id="photo-add-text-layer"
            type="button"
            className="photo-icon-mini"
            onClick={onAddTextLayer}
            title="Add Text Layer"
            aria-label="Add text layer"
          >
            <Type size={12} />
          </button>
          <button
            id="photo-add-shape-layer"
            type="button"
            className="photo-icon-mini"
            onClick={onAddShapeLayer}
            title="Add Shape Layer"
            aria-label="Add shape layer"
          >
            <Shapes size={12} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="photo-panel-body photo-layers-body">
          {/* Blend Mode & Opacity Row for Selected Layer */}
          <div className="photo-blend-row">
            <select
              id="photo-blend-mode-select"
              className="photo-blend-select"
              value={selectedLayer?.blendMode ?? 'normal'}
              disabled={!selectedLayer}
              onChange={(e) => {
                if (!selectedLayer) return;
                onUpdateLayer(selectedLayer.id, {
                  blendMode: e.target.value as LayerBlendMode,
                });
              }}
              aria-label="Layer blend mode"
            >
              {BLEND_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <div className="photo-opacity-ctrl">
              <span className="photo-opacity-lbl">Opacity</span>
              <input
                id="photo-layer-opacity-slider"
                type="range"
                className="photo-range"
                min={0}
                max={100}
                value={selectedLayer?.opacity ?? 100}
                disabled={!selectedLayer}
                onPointerDown={onBeginLayerEdit}
                onChange={(e) => {
                  if (!selectedLayer) return;
                  onUpdateLayer(selectedLayer.id, { opacity: Number(e.target.value) }, false);
                }}
                aria-label="Layer opacity"
              />
              <span className="mono photo-opacity-val">
                {selectedLayer ? `${selectedLayer.opacity}%` : '—'}
              </span>
            </div>
          </div>

          {/* Drag-to-reorder Layer Stack */}
          <div className="photo-layer-list" role="listbox" aria-label="Layer stack">
            {displayLayers.map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              const isDragTarget = dragOverId === layer.id && draggedId !== layer.id;

              return (
                <div
                  key={layer.id}
                  id={`photo-layer-row-${layer.id}`}
                  role="option"
                  aria-selected={isSelected}
                  draggable
                  className={`photo-layer-row ${isSelected ? 'selected' : ''} ${
                    isDragTarget ? 'drag-over' : ''
                  } ${!layer.visible ? 'dimmed' : ''}`}
                  onClick={() => onSelectLayer(layer.id)}
                  onDragStart={(e) => {
                    setDraggedId(layer.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', layer.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== layer.id) setDragOverId(layer.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === layer.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
                    setDraggedId(null);
                    setDragOverId(null);
                    if (!sourceId || sourceId === layer.id) return;
                    const fromIdx = layers.findIndex((l) => l.id === sourceId);
                    const toIdx = layers.findIndex((l) => l.id === layer.id);
                    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
                      onReorderLayers(fromIdx, toIdx);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                >
                  <span className="photo-drag-grip" aria-hidden="true">
                    <GripVertical size={12} />
                  </span>

                  <button
                    type="button"
                    className={`photo-layer-icon-btn ${layer.visible ? 'on' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateLayer(layer.id, { visible: !layer.visible });
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  >
                    {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>

                  <LayerThumbnail
                    layer={layer}
                    imageCache={imageCache}
                    renderVersion={renderVersion}
                  />

                  <div className="photo-layer-meta">
                    {editingNameId === layer.id ? (
                      <input
                        type="text"
                        className="photo-layer-rename-input"
                        value={layer.name}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value }, false)}
                        onBlur={() => setEditingNameId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingNameId(null);
                        }}
                      />
                    ) : (
                      <span
                        className="photo-layer-name"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingNameId(layer.id);
                        }}
                        title="Double-click to rename"
                      >
                        {layer.name}
                      </span>
                    )}
                    <span className="photo-layer-sub">
                      {layer.kind} · {layer.blendMode} · {layer.opacity}%
                    </span>
                  </div>

                  <button
                    type="button"
                    className={`photo-layer-icon-btn ${layer.locked ? 'locked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateLayer(layer.id, { locked: !layer.locked });
                    }}
                    title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                    aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                  >
                    {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Layer Action Footer */}
          <div className="photo-layer-footer">
            <button
              id="photo-layer-duplicate-btn"
              type="button"
              className="photo-mini-btn"
              disabled={!selectedLayer}
              onClick={() => selectedLayer && onDuplicateLayer(selectedLayer.id)}
              title="Duplicate selected layer"
            >
              <Copy size={12} /> Duplicate
            </button>
            <button
              id="photo-layer-merge-btn"
              type="button"
              className="photo-mini-btn"
              disabled={!canMergeDown}
              onClick={() => selectedLayer && onMergeDown(selectedLayer.id)}
              title="Merge down into layer below"
            >
              <Merge size={12} /> Merge
            </button>
            <button
              id="photo-layer-flatten-btn"
              type="button"
              className="photo-mini-btn"
              disabled={layers.length <= 1}
              onClick={onFlattenAll}
              title="Flatten all visible layers"
            >
              <Layers size={12} /> Flatten
            </button>
            <button
              id="photo-layer-delete-btn"
              type="button"
              className="photo-mini-btn danger"
              disabled={!selectedLayer || layers.length <= 1}
              onClick={() => selectedLayer && onDeleteLayer(selectedLayer.id)}
              title="Delete selected layer"
              aria-label="Delete selected layer"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
