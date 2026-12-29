import { useMemo, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Circle,
  Cone,
  Copy,
  Cylinder,
  Eye,
  EyeOff,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Lightbulb,
  Lock,
  Plus,
  Search,
  Sparkles,
  Square,
  Sun,
  Torus,
  Trash2,
  Type,
  Unlock,
  Upload,
} from 'lucide-react';
import type { LightKind, PrimitiveKind, StageNode } from './types';

interface OutlinerPanelProps {
  nodes: StageNode[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onGroupSelected: () => void;
  onSetParent: (childId: string, parentId: string | null) => void;
  onAddPrimitive: (kind: PrimitiveKind) => void;
  onAddLight: (kind: LightKind) => void;
  onAddCamera: () => void;
  onTriggerImport: () => void;
}

function getNodeIcon(node: StageNode) {
  if (node.kind === 'group') return <Folder size={13} />;
  if (node.kind === 'light') {
    return node.light?.lightKind === 'directional' ? <Sun size={13} /> : <Lightbulb size={13} />;
  }
  if (node.kind === 'camera') return <Camera size={13} />;
  if (node.kind === 'imported') return <Sparkles size={13} />;

  switch (node.primitive) {
    case 'sphere':
      return <Circle size={13} />;
    case 'cylinder':
      return <Cylinder size={13} />;
    case 'cone':
      return <Cone size={13} />;
    case 'torus':
    case 'torusKnot':
      return <Torus size={13} />;
    case 'plane':
    case 'cyclorama':
      return <Square size={13} />;
    case 'text3d':
      return <Type size={13} />;
    case 'imagePlane':
      return <ImageIcon size={13} />;
    default:
      return <Box size={13} />;
  }
}

export function OutlinerPanel({
  nodes,
  selectedIds,
  onSelect,
  onToggleVisible,
  onToggleLock,
  onRename,
  onDuplicateSelected,
  onDeleteSelected,
  onGroupSelected,
  onSetParent,
  onAddPrimitive,
  onAddLight,
  onAddCamera,
  onTriggerImport,
}: OutlinerPanelProps) {
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, StageNode[]>();
    const validIds = new Set(nodes.map((n) => n.id));
    for (const node of nodes) {
      const pid = node.parentId && validIds.has(node.parentId) && node.parentId !== node.id
        ? node.parentId
        : null;
      const list = map.get(pid) ?? [];
      list.push(node);
      map.set(pid, list);
    }
    return map;
  }, [nodes]);

  const filteredFlat = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return nodes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.kind.toLowerCase().includes(q) ||
        (n.primitive && n.primitive.toLowerCase().includes(q)),
    );
  }, [nodes, query]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNodeRow = (node: StageNode, depth: number) => {
    const isSelected = selectedIds.includes(node.id);
    const children = childrenMap.get(node.id) ?? [];
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(node.id);

    return (
      <div key={node.id}>
        <div
          className={`stage-outliner-row ${isSelected ? 'selected' : ''} ${!node.visible ? 'hidden-node' : ''}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={(e) => {
            if (e.shiftKey) {
              const next = isSelected
                ? selectedIds.filter((id) => id !== node.id)
                : [...selectedIds, node.id];
              onSelect(next);
            } else {
              onSelect([node.id]);
            }
          }}
          onDoubleClick={() => {
            setEditingId(node.id);
            setDraftName(node.name);
          }}
        >
          <button
            type="button"
            className="stage-tree-caret"
            style={{ visibility: hasChildren && !filteredFlat ? 'visible' : 'hidden' }}
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapse(node.id);
            }}
            aria-label={isCollapsed ? 'Expand group' : 'Collapse group'}
          >
            {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          </button>

          <span className={`stage-node-icon kind-${node.kind}`}>
            {getNodeIcon(node)}
          </span>

          {editingId === node.id ? (
            <input
              type="text"
              className="stage-inline-rename"
              value={draftName}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                if (draftName.trim()) onRename(node.id, draftName.trim());
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (draftName.trim()) onRename(node.id, draftName.trim());
                  setEditingId(null);
                } else if (e.key === 'Escape') {
                  setEditingId(null);
                }
              }}
            />
          ) : (
            <span className="stage-node-name" title={node.name}>
              {node.name}
            </span>
          )}

          <div className="stage-node-actions">
            {node.parentId && (
              <button
                type="button"
                className="stage-mini-icon-btn"
                title="Unparent to scene root"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetParent(node.id, null);
                }}
              >
                ↖
              </button>
            )}
            <button
              type="button"
              className={`stage-mini-icon-btn ${node.locked ? 'active-warn' : ''}`}
              title={node.locked ? 'Unlock object' : 'Lock object'}
              aria-label={node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleLock(node.id);
              }}
            >
              {node.locked ? <Lock size={11} /> : <Unlock size={11} />}
            </button>
            <button
              type="button"
              className={`stage-mini-icon-btn ${!node.visible ? 'muted' : ''}`}
              title={node.visible ? 'Hide object' : 'Show object'}
              aria-label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleVisible(node.id);
              }}
            >
              {node.visible ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
          </div>
        </div>

        {!filteredFlat &&
          hasChildren &&
          !isCollapsed &&
          children.map((child) => renderNodeRow(child, depth + 1))}
      </div>
    );
  };

  return (
    <aside className="stage-outliner-panel" aria-label="Scene Outliner">
      <div className="stage-panel-head">
        <span className="stage-panel-title">Scene Outliner</span>
        <div className="stage-outliner-head-actions">
          <button
            id="stage-outliner-import-3d-btn"
            type="button"
            className="btn btn-sm stage-outliner-import-btn"
            onClick={onTriggerImport}
            title="Import .GLB / .GLTF 3D Model"
          >
            <Upload size={12} /> <span>Import 3D</span>
          </button>
          <div className="stage-outliner-add-wrap">
            <button
              id="stage-add-menu-btn"
              type="button"
              className="btn btn-sm btn-accent stage-add-btn"
              onClick={() => setAddOpen((v) => !v)}
              aria-expanded={addOpen}
            >
              <Plus size={13} /> Add
            </button>

          {addOpen && (
            <div className="stage-add-popover" role="menu">
              <div className="stage-add-group-label">Primitives</div>
              <div className="stage-add-grid">
                {(
                  [
                    ['box', 'Box'],
                    ['sphere', 'Sphere'],
                    ['cylinder', 'Cylinder'],
                    ['cone', 'Cone'],
                    ['torus', 'Torus'],
                    ['plane', 'Plane'],
                    ['text3d', 'Text 3D'],
                    ['cyclorama', 'Cyclorama'],
                  ] as [PrimitiveKind, string][]
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    id={`stage-add-${kind}`}
                    type="button"
                    className="stage-add-item"
                    onClick={() => {
                      onAddPrimitive(kind);
                      setAddOpen(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="stage-add-group-label">Lights</div>
              <div className="stage-add-grid">
                {(
                  [
                    ['area', 'Key / Area'],
                    ['point', 'Point Light'],
                    ['spot', 'Spot Light'],
                    ['directional', 'Directional'],
                  ] as [LightKind, string][]
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    id={`stage-add-light-${kind}`}
                    type="button"
                    className="stage-add-item"
                    onClick={() => {
                      onAddLight(kind);
                      setAddOpen(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="stage-add-group-label">Stage &amp; Import</div>
              <div className="stage-add-grid">
                <button
                  id="stage-add-camera"
                  type="button"
                  className="stage-add-item"
                  onClick={() => {
                    onAddCamera();
                    setAddOpen(false);
                  }}
                >
                  Camera
                </button>
                <button
                  id="stage-add-import-3d"
                  type="button"
                  className="stage-add-item"
                  onClick={() => {
                    onTriggerImport();
                    setAddOpen(false);
                  }}
                >
                  <Upload size={11} /> Import 3D
                </button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      <div className="stage-outliner-search">
        <Search size={12} className="stage-search-icon" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search objects, lights…"
          aria-label="Search scene outliner"
        />
      </div>

      <div className="stage-outliner-tree" role="tree">
        {filteredFlat
          ? filteredFlat.map((node) => renderNodeRow(node, 0))
          : (childrenMap.get(null) ?? []).map((node) => renderNodeRow(node, 0))}
        {nodes.length === 0 && (
          <div className="stage-empty-hint">Scene is empty. Click + Add to place objects.</div>
        )}
      </div>

      <div className="stage-outliner-footer">
        <button
          id="stage-outliner-duplicate-btn"
          type="button"
          className="stage-foot-btn"
          disabled={selectedIds.length === 0}
          onClick={onDuplicateSelected}
          title="Duplicate Selected (Shift+D)"
        >
          <Copy size={12} /> Dup
        </button>
        <button
          id="stage-outliner-group-btn"
          type="button"
          className="stage-foot-btn"
          disabled={selectedIds.length === 0}
          onClick={onGroupSelected}
          title="Group / Nest Selected"
        >
          <FolderPlus size={12} /> Group
        </button>
        <button
          id="stage-outliner-delete-btn"
          type="button"
          className="stage-foot-btn danger"
          disabled={selectedIds.length === 0}
          onClick={onDeleteSelected}
          title="Delete Selected (X)"
        >
          <Trash2 size={12} /> Del
        </button>
      </div>
    </aside>
  );
}
