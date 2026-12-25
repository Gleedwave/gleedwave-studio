import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  Download,
  Moon,
  Sun,
  Layers,
  Maximize2,
  Check,
  Loader2,
  CloudUpload,
} from 'lucide-react';
import { useStudioProject } from '../utils/projectStore';
import {
  DEFAULT_BRAND_KIT,
  DEFAULT_FILTERS,
  FONT_OPTIONS,
  createId,
  normalizeCanvasDocument,
  type BrandKit,
  type BrandTypographyPair,
  type CanvasDocument,
  type CanvasLayer,
  type CanvasPageData,
  type PageBackground,
  type StarterTemplate,
  type UploadedAsset,
} from '../components/canvas/types';
import {
  createDocumentFromTemplate,
  createInitialCanvasDocument,
  type ElementCatalogItem,
  type FontPairingPreset,
} from '../components/canvas/templates';
import {
  deleteCanvasAsset,
  ingestImageFile,
  loadBrandKit,
  loadCanvasAssets,
  saveBrandKit,
} from '../components/canvas/canvasStorage';
import { LeftAssetRail, type LeftRailTab } from '../components/canvas/LeftAssetRail';
import { TopPropertyBar, type AlignEdge } from '../components/canvas/TopPropertyBar';
import { ArtboardStage } from '../components/canvas/ArtboardStage';
import { RightDrawer } from '../components/canvas/RightDrawer';
import { ExportModal } from '../components/canvas/ExportModal';
import { SizePresetModal } from '../components/canvas/SizePresetModal';
import '../components/canvas/canvas.css';

const MAX_HISTORY = 50;
const DRIVE_API_URL = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() ?? '';

export default function CanvasPage() {
  const initialDoc = useMemo(() => createInitialCanvasDocument(), []);

  const normalize = useCallback(
    (raw: unknown) => normalizeCanvasDocument(raw, createInitialCanvasDocument()),
    [],
  );

  const {
    projectName,
    setProjectName,
    data: doc,
    setData: setDoc,
    saveStatus,
  } = useStudioProject<CanvasDocument>({
    toolId: 'canvas',
    defaultName: 'Bold Product Launch',
    initialData: initialDoc,
    schemaVersion: 2,
    normalize,
    getSummary: (d) => {
      const p = d.pages[0];
      return p
        ? `${p.width}×${p.height} · ${d.pages.length} ${d.pages.length === 1 ? 'page' : 'pages'}`
        : 'Canvas Design';
    },
  });

  const [leftTab, setLeftTab] = useState<LeftRailTab | null>('templates');
  const [rightOpen, setRightOpen] = useState(true);
  const [darkSurround, setDarkSurround] = useState(false);
  const [showCheckerboard, setShowCheckerboard] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [sizeModalOpen, setSizeModalOpen] = useState(false);

  // IndexedDB assets + Brand Kit
  const [uploads, setUploads] = useState<UploadedAsset[]>([]);
  const [brandKit, setBrandKit] = useState<BrandKit>(DEFAULT_BRAND_KIT);

  // History (Undo / Redo) + Clipboard
  const [past, setPast] = useState<CanvasDocument[]>([]);
  const [future, setFuture] = useState<CanvasDocument[]>([]);
  const clipboardRef = useRef<CanvasLayer[]>([]);
  const liveSnapshotBeforeDragRef = useRef<CanvasDocument | null>(null);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  useEffect(() => {
    let mounted = true;
    void Promise.all([loadCanvasAssets(), loadBrandKit()]).then(([assets, kit]) => {
      if (!mounted) return;
      setUploads(assets);
      setBrandKit(kit);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const activePage: CanvasPageData =
    doc.pages.find((p) => p.id === doc.activePageId) ?? doc.pages[0];

  const selectedLayers = useMemo(
    () => activePage.layers.filter((l) => selectedIds.includes(l.id)),
    [activePage.layers, selectedIds],
  );

  // Commit a discrete document mutation onto the undo stack
  const commitDocChange = useCallback(
    (updater: (prev: CanvasDocument) => CanvasDocument) => {
      setDoc((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), structuredClone(prev)]);
        setFuture([]);
        return next;
      });
    },
    [setDoc],
  );

  // Live drag/resize/typing updates without flooding undo history
  const updateActivePageLayersLive = useCallback(
    (updater: (layers: CanvasLayer[]) => CanvasLayer[]) => {
      if (!liveSnapshotBeforeDragRef.current) {
        liveSnapshotBeforeDragRef.current = structuredClone(docRef.current);
      }
      setDoc((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === prev.activePageId ? { ...p, layers: updater(p.layers) } : p,
        ),
      }));
    },
    [setDoc],
  );

  const finalizeLiveLayersChange = useCallback(() => {
    const snap = liveSnapshotBeforeDragRef.current;
    liveSnapshotBeforeDragRef.current = null;
    if (snap) {
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), snap]);
      setFuture([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [structuredClone(docRef.current), ...f.slice(0, MAX_HISTORY - 1)]);
      setDoc(previous);
      setSelectedIds([]);
      return prevPast.slice(0, -1);
    });
  }, [setDoc]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const [next, ...rest] = prevFuture;
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), structuredClone(docRef.current)]);
      setDoc(next);
      setSelectedIds([]);
      return rest;
    });
  }, [setDoc]);

  // Helper to update active page
  const updateActivePage = useCallback(
    (updater: (page: CanvasPageData) => CanvasPageData) => {
      commitDocChange((prev) => ({
        ...prev,
        pages: prev.pages.map((p) => (p.id === prev.activePageId ? updater(p) : p)),
      }));
    },
    [commitDocChange],
  );

  // ---- Templates & Elements ----

  const handleApplyTemplate = (tpl: StarterTemplate) => {
    const nextDoc = createDocumentFromTemplate(tpl);
    commitDocChange(() => nextDoc);
    setProjectName(tpl.name);
    setSelectedIds([]);
  };

  const handleAddElement = (item: ElementCatalogItem) => {
    const id = createId('shape');
    const w = Math.min(item.defaultW, Math.round(activePage.width * 0.72));
    const h = Math.min(item.defaultH, Math.round(activePage.height * 0.72));
    const newLayer: CanvasLayer = {
      id,
      kind: 'shape',
      shapeType: item.shapeType,
      name: item.label,
      x: Math.round((activePage.width - w) / 2),
      y: Math.round((activePage.height - h) / 2),
      w,
      h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: item.fill,
      stroke: item.stroke ?? 'transparent',
      strokeWidth: item.strokeWidth ?? 0,
      radius: item.radius ?? 0,
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  const handleAddTextPreset = (variant: 'heading' | 'subheading' | 'body') => {
    const id = createId('txt');
    const isDarkBg =
      activePage.background.mode !== 'transparent' &&
      activePage.background.colorA.startsWith('#0');
    const color = isDarkBg ? '#ffffff' : '#0f172a';
    const spec =
      variant === 'heading'
        ? { text: 'Add a bold heading', size: 84, weight: 800, w: 680, h: 120, name: 'Heading' }
        : variant === 'subheading'
          ? { text: 'Add a crisp subheading', size: 46, weight: 700, w: 560, h: 74, name: 'Subheading' }
          : {
              text: 'Add a short paragraph of body copy to highlight your message.',
              size: 28,
              weight: 500,
              w: 540,
              h: 96,
              name: 'Body Text',
            };

    const newLayer: CanvasLayer = {
      id,
      kind: 'text',
      name: spec.name,
      x: Math.round((activePage.width - spec.w) / 2),
      y: Math.round((activePage.height - spec.h) / 2),
      w: Math.min(spec.w, activePage.width - 80),
      h: spec.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.text,
      fontFamily: FONT_OPTIONS[0].family,
      fontSize: spec.size,
      fontWeight: spec.weight,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.18,
      letterSpacing: variant === 'heading' ? -1.8 : 0,
      color,
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  const handleAddFontPairing = (preset: FontPairingPreset) => {
    const created = preset.buildLayers(activePage.width, activePage.height);
    updateActivePage((p) => ({ ...p, layers: [...p.layers, ...created] }));
    setSelectedIds(created.map((l) => l.id));
  };

  // ---- Uploads & Brand Kit ----

  const handleUploadFiles = async (files: FileList | File[], kind: 'upload' | 'logo') => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || f.name.endsWith('.svg'));
    if (list.length === 0) return;
    const ingested: UploadedAsset[] = [];
    for (const file of list) {
      const asset = await ingestImageFile(file, kind);
      ingested.push(asset);
    }
    setUploads((prev) => [...ingested, ...prev]);
  };

  const handleInsertAsset = (asset: UploadedAsset) => {
    const id = createId('img');
    const maxDim = Math.round(Math.min(activePage.width, activePage.height) * 0.48);
    const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;
    const w = ratio >= 1 ? maxDim : Math.round(maxDim * ratio);
    const h = ratio >= 1 ? Math.round(maxDim / ratio) : maxDim;
    const newLayer: CanvasLayer = {
      id,
      kind: 'image',
      name: asset.name.replace(/\.[^.]+$/, ''),
      x: Math.round((activePage.width - w) / 2),
      y: Math.round((activePage.height - h) / 2),
      w: Math.max(60, w),
      h: Math.max(60, h),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: asset.dataUrl,
      assetId: asset.id,
      fit: asset.kind === 'logo' ? 'contain' : 'cover',
      radius: asset.kind === 'logo' ? 0 : 12,
      flipH: false,
      flipV: false,
      filters: { ...DEFAULT_FILTERS },
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  const handleDeleteAsset = async (id: string) => {
    await deleteCanvasAsset(id);
    setUploads((prev) => prev.filter((a) => a.id !== id));
  };

  const handleUpdateBrandKit = (next: BrandKit) => {
    setBrandKit(next);
    void saveBrandKit(next);
  };

  const handleApplyBrandColor = (color: string) => {
    if (selectedIds.length === 0) {
      updateActivePage((p) => ({
        ...p,
        background: { ...p.background, mode: 'solid', colorA: color },
      }));
      return;
    }
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!selectedIds.includes(l.id)) return l;
        if (l.kind === 'text') return { ...l, color };
        if (l.kind === 'shape') return { ...l, fill: color, fillEnd: undefined };
        return l;
      }),
    }));
  };

  const handleApplyBrandTypography = (pair: BrandTypographyPair) => {
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (l.kind !== 'text') return l;
        const isHeading = (l.fontSize ?? 32) >= 44;
        return {
          ...l,
          fontFamily: isHeading ? pair.headingFont : pair.bodyFont,
          fontWeight: isHeading ? pair.headingWeight : pair.bodyWeight,
        };
      }),
    }));
  };

  // ---- Selection & Layer Operations ----

  const handleUpdateSelected = (patch: Partial<CanvasLayer>) => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => (selectedIds.includes(l.id) ? { ...l, ...patch } : l)),
    }));
  };

  const handleAlign = (edge: AlignEdge) => {
    if (selectedLayers.length === 0) return;
    const minX = Math.min(...selectedLayers.map((l) => l.x));
    const maxX = Math.max(...selectedLayers.map((l) => l.x + l.w));
    const minY = Math.min(...selectedLayers.map((l) => l.y));
    const maxY = Math.max(...selectedLayers.map((l) => l.y + l.h));
    const useArtboard = selectedLayers.length === 1;

    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!selectedIds.includes(l.id) || l.locked) return l;
        if (edge === 'left') return { ...l, x: useArtboard ? 0 : minX };
        if (edge === 'right')
          return { ...l, x: Math.round((useArtboard ? p.width : maxX) - l.w) };
        if (edge === 'centerX')
          return {
            ...l,
            x: Math.round(
              (useArtboard ? p.width / 2 : (minX + maxX) / 2) - l.w / 2,
            ),
          };
        if (edge === 'top') return { ...l, y: useArtboard ? 0 : minY };
        if (edge === 'bottom')
          return { ...l, y: Math.round((useArtboard ? p.height : maxY) - l.h) };
        return {
          ...l,
          y: Math.round(
            (useArtboard ? p.height / 2 : (minY + maxY) / 2) - l.h / 2,
          ),
        };
      }),
    }));
  };

  const handleReorderLayer = (layerId: string, dir: 'up' | 'down') => {
    updateActivePage((p) => {
      const idx = p.layers.findIndex((l) => l.id === layerId);
      if (idx === -1) return p;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= p.layers.length) return p;
      const next = [...p.layers];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...p, layers: next };
    });
  };

  const handleReorderSelected = (dir: 'up' | 'down') => {
    if (selectedIds.length === 0) return;
    handleReorderLayer(selectedIds[selectedIds.length - 1], dir);
  };

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toCopy = activePage.layers.filter((l) => selectedIds.includes(l.id));
    if (toCopy.length === 0) return;
    const groupMap = new Map<string, string>();
    const clones = toCopy.map((l) => {
      let nextGroup = l.groupId ?? null;
      if (nextGroup) {
        if (!groupMap.has(nextGroup)) groupMap.set(nextGroup, createId('grp'));
        nextGroup = groupMap.get(nextGroup)!;
      }
      return {
        ...structuredClone(l),
        id: createId(l.kind),
        name: `${l.name} Copy`,
        x: l.x + 28,
        y: l.y + 28,
        locked: false,
        groupId: nextGroup,
      };
    });
    updateActivePage((p) => ({ ...p, layers: [...p.layers, ...clones] }));
    setSelectedIds(clones.map((c) => c.id));
  }, [activePage.layers, selectedIds, updateActivePage]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.filter((l) => !selectedIds.includes(l.id)),
    }));
    setSelectedIds([]);
  }, [selectedIds, updateActivePage]);

  const handleGroupSelected = useCallback(() => {
    if (selectedIds.length < 2) return;
    const grpId = createId('grp');
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        selectedIds.includes(l.id) ? { ...l, groupId: grpId } : l,
      ),
    }));
  }, [selectedIds, updateActivePage]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        selectedIds.includes(l.id) ? { ...l, groupId: null } : l,
      ),
    }));
  }, [selectedIds, updateActivePage]);

  const handleToggleLockSelected = () => {
    const anyLocked = selectedLayers.some((l) => l.locked);
    handleUpdateSelected({ locked: !anyLocked });
  };

  // ---- Page Operations ----

  const handleAddPage = () => {
    const newPage: CanvasPageData = {
      id: createId('page'),
      name: `Page ${doc.pages.length + 1}`,
      width: activePage.width,
      height: activePage.height,
      background: structuredClone(activePage.background),
      layers: [],
    };
    commitDocChange((prev) => ({
      ...prev,
      activePageId: newPage.id,
      pages: [...prev.pages, newPage],
    }));
    setSelectedIds([]);
  };

  const handleDuplicatePage = (pageId: string) => {
    const src = doc.pages.find((p) => p.id === pageId);
    if (!src) return;
    const cloned: CanvasPageData = {
      ...structuredClone(src),
      id: createId('page'),
      name: `${src.name} Copy`,
      layers: src.layers.map((l) => ({ ...structuredClone(l), id: createId(l.kind) })),
    };
    const idx = doc.pages.findIndex((p) => p.id === pageId);
    commitDocChange((prev) => {
      const nextPages = [...prev.pages];
      nextPages.splice(idx + 1, 0, cloned);
      return { ...prev, activePageId: cloned.id, pages: nextPages };
    });
    setSelectedIds([]);
  };

  const handleMovePage = (pageId: string, dir: -1 | 1) => {
    const idx = doc.pages.findIndex((p) => p.id === pageId);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= doc.pages.length) return;
    commitDocChange((prev) => {
      const nextPages = [...prev.pages];
      const [moved] = nextPages.splice(idx, 1);
      nextPages.splice(target, 0, moved);
      return { ...prev, pages: nextPages };
    });
  };

  const handleDeletePage = (pageId: string) => {
    if (doc.pages.length <= 1) return;
    commitDocChange((prev) => {
      const remaining = prev.pages.filter((p) => p.id !== pageId);
      const nextActive =
        prev.activePageId === pageId ? remaining[0].id : prev.activePageId;
      return { ...prev, activePageId: nextActive, pages: remaining };
    });
    setSelectedIds([]);
  };

  const handleSelectPage = (pageId: string) => {
    setDoc((prev) => ({ ...prev, activePageId: pageId }));
    setSelectedIds([]);
  };

  const handleApplyPageSize = (width: number, height: number, scaleLayers: boolean) => {
    updateActivePage((p) => {
      if (!scaleLayers || p.layers.length === 0) {
        return { ...p, width, height };
      }
      const scale = Math.min(width / p.width, height / p.height);
      const offsetX = (width - p.width * scale) / 2;
      const offsetY = (height - p.height * scale) / 2;
      return {
        ...p,
        width,
        height,
        layers: p.layers.map((l) => ({
          ...l,
          x: Math.round(l.x * scale + offsetX),
          y: Math.round(l.y * scale + offsetY),
          w: Math.max(20, Math.round(l.w * scale)),
          h: Math.max(20, Math.round(l.h * scale)),
          fontSize: l.fontSize ? Math.max(10, Math.round(l.fontSize * scale)) : l.fontSize,
        })),
      };
    });
  };

  const handleUpdateBackground = (patch: Partial<PageBackground>) => {
    updateActivePage((p) => ({
      ...p,
      background: { ...p.background, ...patch },
    }));
  };

  // ---- Keyboard Shortcuts ----

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditingInput) return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedIds(
          activePage.layers.filter((l) => l.visible && !l.locked).map((l) => l.id),
        );
        return;
      }
      if (mod && key === 'c') {
        if (selectedLayers.length > 0) {
          e.preventDefault();
          clipboardRef.current = structuredClone(selectedLayers);
        }
        return;
      }
      if (mod && key === 'v') {
        if (clipboardRef.current.length > 0) {
          e.preventDefault();
          const pasted = clipboardRef.current.map((l) => ({
            ...structuredClone(l),
            id: createId(l.kind),
            x: l.x + 24,
            y: l.y + 24,
            locked: false,
          }));
          clipboardRef.current = pasted;
          updateActivePage((p) => ({ ...p, layers: [...p.layers, ...pasted] }));
          setSelectedIds(pasted.map((l) => l.id));
        }
        return;
      }
      if (mod && key === 'd') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDuplicateSelected();
        }
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        setSelectedIds([]);
        return;
      }

      // Arrow nudging (1px, Shift+Arrow = 10px)
      if (
        selectedIds.length > 0 &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateActivePage((p) => ({
          ...p,
          layers: p.layers.map((l) =>
            selectedIds.includes(l.id) && !l.locked
              ? { ...l, x: l.x + dx, y: l.y + dy }
              : l,
          ),
        }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePage.layers,
    selectedIds,
    selectedLayers,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleGroupSelected,
    handleUngroupSelected,
    updateActivePage,
  ]);

  return (
    <div className={`cnv-root ${darkSurround ? 'dark-surround' : ''}`}>
      {/* Studio Top Bar */}
      <header className="cnv-topbar">
        <div className="cnv-topbar-left">
          <input
            id="project-name-canvas"
            type="text"
            className="cnv-title-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Design title"
            placeholder="Untitled Design"
          />

          {saveStatus === 'saving' && (
            <span className="cnv-save-badge">
              <Loader2 size={11} className="spin" /> Saving…
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="cnv-save-badge saved">
              <Check size={11} /> Saved
            </span>
          )}

          <span className="cnv-prop-sep" />

          <button
            id="canvas-undo-btn"
            type="button"
            className="cnv-top-icon-btn"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="Undo (Cmd/Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            id="canvas-redo-btn"
            type="button"
            className="cnv-top-icon-btn"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Redo (Cmd/Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>

          <button
            id="canvas-resize-btn"
            type="button"
            className="cnv-top-btn"
            onClick={() => setSizeModalOpen(true)}
            title="Resize canvas & presets"
          >
            <Maximize2 size={13} />
            <span className="mono">
              {activePage.width}×{activePage.height}
            </span>
          </button>
        </div>

        <div className="cnv-topbar-right">
          <button
            id="canvas-theme-toggle-btn"
            type="button"
            className="cnv-top-icon-btn"
            onClick={() => setDarkSurround((v) => !v)}
            title={darkSurround ? 'Switch to light canvas surround' : 'Switch to dark canvas surround'}
            aria-label="Toggle dark canvas surround"
          >
            {darkSurround ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            id="canvas-right-drawer-toggle"
            type="button"
            className={`cnv-top-btn ${rightOpen ? 'active' : ''}`}
            onClick={() => setRightOpen((v) => !v)}
            title="Toggle Layers & Pages drawer"
          >
            <Layers size={13} />
            <span>Layers</span>
          </button>

          <button
            id="canvas-topbar-drive-btn"
            type="button"
            className="cnv-top-btn"
            onClick={() => setExportOpen(true)}
            title={DRIVE_API_URL ? 'Send design to Gleedwave Drive' : 'Connect Drive R2'}
          >
            <CloudUpload size={13} />
            <span>{DRIVE_API_URL ? 'Send to Drive' : 'Connect Drive R2'}</span>
          </button>

          <button
            id="canvas-export-open-btn"
            type="button"
            className="cnv-top-btn accent"
            onClick={() => setExportOpen(true)}
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Contextual Property Bar */}
      <TopPropertyBar
        selectedLayers={selectedLayers}
        background={activePage.background}
        pageWidth={activePage.width}
        pageHeight={activePage.height}
        showCheckerboard={showCheckerboard}
        snapEnabled={snapEnabled}
        onToggleCheckerboard={() => setShowCheckerboard((v) => !v)}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        onOpenBackgroundTab={() => setLeftTab('background')}
        onOpenResizePopover={() => setSizeModalOpen(true)}
        onUpdateSelected={handleUpdateSelected}
        onAlign={handleAlign}
        onReorder={handleReorderSelected}
        onToggleLock={handleToggleLockSelected}
        onDuplicate={handleDuplicateSelected}
        onDelete={handleDeleteSelected}
        onGroup={handleGroupSelected}
        onUngroup={handleUngroupSelected}
      />

      {/* Main 3-Column Studio Body */}
      <div className="cnv-workspace-body">
        <LeftAssetRail
          activeTab={leftTab}
          onSelectTab={setLeftTab}
          activeTemplateId={doc.templateId}
          onApplyTemplate={handleApplyTemplate}
          onAddElement={handleAddElement}
          onAddTextPreset={handleAddTextPreset}
          onAddFontPairing={handleAddFontPairing}
          uploads={uploads}
          onUploadFiles={(files, kind) => {
            void handleUploadFiles(files, kind);
          }}
          onInsertAsset={handleInsertAsset}
          onDeleteAsset={(id) => {
            void handleDeleteAsset(id);
          }}
          background={activePage.background}
          onUpdateBackground={handleUpdateBackground}
          brandKit={brandKit}
          onUpdateBrandKit={handleUpdateBrandKit}
          onApplyBrandColor={handleApplyBrandColor}
          onApplyBrandTypography={handleApplyBrandTypography}
        />

        <ArtboardStage
          pages={doc.pages}
          activePage={activePage}
          selectedIds={selectedIds}
          showCheckerboard={showCheckerboard}
          snapEnabled={snapEnabled}
          onSelectIds={setSelectedIds}
          onLiveUpdateLayers={updateActivePageLayersLive}
          onCommitLayersChange={finalizeLiveLayersChange}
          onSelectPage={handleSelectPage}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onMovePage={handleMovePage}
          onDeletePage={handleDeletePage}
        />

        <RightDrawer
          open={rightOpen}
          onClose={() => setRightOpen(false)}
          pages={doc.pages}
          activePage={activePage}
          selectedIds={selectedIds}
          onSelectLayer={(id, additive) => {
            if (additive) {
              setSelectedIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
              );
            } else {
              setSelectedIds([id]);
            }
          }}
          onToggleLayerVisible={(id) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
            }))
          }
          onToggleLayerLock={(id) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)),
            }))
          }
          onRenameLayer={(id, name) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, name } : l)),
            }))
          }
          onMoveLayerOrder={handleReorderLayer}
          onDeleteLayer={(id) => {
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.filter((l) => l.id !== id),
            }));
            setSelectedIds((prev) => prev.filter((x) => x !== id));
          }}
          onSelectPage={handleSelectPage}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onMovePage={handleMovePage}
          onDeletePage={handleDeletePage}
        />
      </div>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        projectName={projectName}
        pages={doc.pages}
        activePage={activePage}
      />

      <SizePresetModal
        open={sizeModalOpen}
        onClose={() => setSizeModalOpen(false)}
        currentWidth={activePage.width}
        currentHeight={activePage.height}
        onApplySize={handleApplyPageSize}
      />
    </div>
  );
}
