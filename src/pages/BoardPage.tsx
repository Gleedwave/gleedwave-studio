import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Excalidraw,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  Menu,
  Lock,
  Unlock,
  Hand,
  MousePointer2,
  Square,
  Diamond,
  Circle,
  ArrowRight,
  Minus,
  Paintbrush,
  Type,
  Image as ImageIcon,
  Eraser,
  MoreHorizontal,
  Frame,
  StickyNote,
  Pencil,
  BookOpen,
  Share2,
  Undo2,
  Redo2,
  HelpCircle,
  Sun,
  Moon,
  FolderOpen,
  Save,
  Download,
  FileCode2,
  Trash2,
  Plus,
  Home,
  LayoutTemplate,
  Film,
  HardDrive,
  Upload,
  Check,
  Sparkles,
  Grid3X3,
  Magnet,
  X,
  Link2,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { updateStudioPrefs, useStudioPrefs } from '../utils/studioTheme';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetsPanel } from '../components/TextPresetsPanel';
import {
  getPresetPlainText,
  getPresetPrimaryLine,
  type TextPreset,
} from '../lib/textPresets';
import { fetchStockPhotoAsDataUrl, type StockPhoto } from '../lib/stockPhotos';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  DEFAULT_BRUSH_PRESETS,
  loadCustomBrushes,
  saveCustomBrushes,
} from '../board/brushPresets';
import type { BrushPreset, PaintToolMode } from '../board/brushTypes';
import { BrushLibraryPopover } from '../board/BrushLibraryPopover';
import { BoardSideSliders } from '../board/BoardSideSliders';
import {
  BoardBrushCanvas,
  type BoardBrushCanvasHandle,
} from '../board/BoardBrushCanvas';
import {
  DEFAULT_STYLE_STATE,
  type BoardBackgroundMode,
  type BoardLibraryBlock,
  type BoardStyleState,
  type BoardToolId,
} from '../board/boardTypes';
import {
  buildBuiltinLibraryBlocks,
  loadCustomLibraryBlocks,
  saveCustomLibraryBlocks,
} from '../board/boardLibrary';
import {
  fetchExcalidrawLibraryPack,
  loadAddedPackIds,
  saveAddedPackIds,
  type ExcalidrawLibraryPackMeta,
} from '../board/excalidrawLibraryClient';
import { BoardPropertiesPanel } from '../board/BoardPropertiesPanel';
import { BoardLibraryDrawer } from '../board/BoardLibraryDrawer';
import { BoardShortcutsModal } from '../board/BoardShortcutsModal';
import '../board/boardBrush.css';
import '../board/boardExcalidraw.css';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

if (typeof window !== 'undefined') {
  window.EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/';
}

interface BoardProjectState {
  elements: readonly Record<string, unknown>[];
  viewBackgroundColor: string;
  backgroundMode?: BoardBackgroundMode;
}

const DEFAULT_BOARD_STATE: BoardProjectState = {
  elements: [],
  viewBackgroundColor: 'transparent',
  backgroundMode: 'blank',
};

const BOARD_UI_OPTIONS = {
  canvasActions: {
    loadScene: false,
    export: false as const,
    saveAsImage: false,
    changeViewBackgroundColor: false,
    clearCanvas: false,
    toggleTheme: false,
  },
};

const DRAWING_TOOLS = new Set<BoardToolId>([
  'rectangle',
  'diamond',
  'ellipse',
  'arrow',
  'line',
  'freedraw',
  'text',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

export default function BoardPage() {
  const navigate = useNavigate();
  const { prefs } = useStudioPrefs();
  const { activeKit } = useBrainStore();

  const [excalidrawAPI, setExcalidrawAPI] =
    useState<ExcalidrawImperativeAPI | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const openFileInputRef = useRef<HTMLInputElement | null>(null);
  const brushCanvasRef = useRef<BoardBrushCanvasHandle | null>(null);

  const loadedProjectIdRef = useRef<string | null>(null);
  const lastSceneSigRef = useRef<string>('');
  const lastCountRef = useRef<number>(0);
  const saveTimerRef = useRef<number | null>(null);

  // Theme & Canvas Background
  const [boardDarkOverride, setBoardDarkOverride] = useState<boolean | null>(null);
  const isBoardDark = boardDarkOverride ?? prefs.theme === 'dark';
  const [backgroundMode, setBackgroundMode] = useState<BoardBackgroundMode>('blank');
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [smartGuides, setSmartGuides] = useState(true);

  // Active Tool & Selection
  const [activeTool, setActiveTool] = useState<BoardToolId>('selection');
  const [toolLocked, setToolLocked] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [elementCount, setElementCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hasSelectedText, setHasSelectedText] = useState(false);
  const [canGroup, setCanGroup] = useState(false);
  const [canUngroup, setCanUngroup] = useState(false);
  const [styleState, setStyleState] = useState<BoardStyleState>(DEFAULT_STYLE_STATE);

  // Menus, Drawers & Modals
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const [textPanelOpen, setTextPanelOpen] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Custom Library Blocks & Lazy-Loaded R2 Excalidraw Library Packs
  const [customBlocks, setCustomBlocks] = useState<BoardLibraryBlock[]>(() =>
    loadCustomLibraryBlocks(),
  );
  const [addedPackIds, setAddedPackIds] = useState<Set<string>>(() => loadAddedPackIds());
  const [addingPackId, setAddingPackId] = useState<string | null>(null);
  const builtinBlocks = useMemo(
    () =>
      buildBuiltinLibraryBlocks(
        activeKit.primaryColor,
        activeKit.accentColor,
        activeKit.secondaryColor,
        activeKit.name,
      ),
    [activeKit.accentColor, activeKit.name, activeKit.primaryColor, activeKit.secondaryColor],
  );

  // Procreate-Style Brush Engine State
  const [customBrushes, setCustomBrushes] = useState<BrushPreset[]>(() =>
    loadCustomBrushes(),
  );
  const allBrushes = useMemo(
    () => [...DEFAULT_BRUSH_PRESETS, ...customBrushes],
    [customBrushes],
  );
  const [paintModeActive, setPaintModeActive] = useState(false);
  const [paintToolMode, setPaintToolMode] = useState<PaintToolMode>('brush');
  const [lastNonEyedropperTool, setLastNonEyedropperTool] = useState<
    'brush' | 'smudge' | 'eraser'
  >('brush');
  const [brushLibraryOpen, setBrushLibraryOpen] = useState(false);
  const [brushIdByTool, setBrushIdByTool] = useState<
    Record<'brush' | 'smudge' | 'eraser', string>
  >({
    brush: 'sketch-6b',
    smudge: 'se-soft-blend',
    eraser: 'se-textured-eraser',
  });
  const [brushSize, setBrushSize] = useState(14);
  const [brushOpacity, setBrushOpacity] = useState(90);
  const [brushColor, setBrushColor] = useState('#1e1e1e');
  const [paintCanUndo, setPaintCanUndo] = useState(false);
  const [paintCanRedo, setPaintCanRedo] = useState(false);

  const effectiveBrushKey: 'brush' | 'smudge' | 'eraser' =
    paintToolMode === 'eyedropper' ? lastNonEyedropperTool : paintToolMode;
  const selectedBrushId = brushIdByTool[effectiveBrushKey];
  const activeBrush =
    allBrushes.find((b) => b.id === selectedBrushId) ?? DEFAULT_BRUSH_PRESETS[0];

  const closeAllMenus = useCallback(() => {
    setMainMenuOpen(false);
    setShareMenuOpen(false);
    setMoreToolsOpen(false);
    setImageMenuOpen(false);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  useEffect(() => {
    document.title = 'Board — Gleedwave Studio';
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const {
    projectId,
    projectName,
    setProjectName,
    data,
    setData,
    hydrated,
    saveStatus,
    createNewProject,
  } = useStudioProject<BoardProjectState>({
    toolId: 'board',
    defaultName: 'Untitled Board',
    initialData: DEFAULT_BOARD_STATE,
    getSummary: (d) => `${(d.elements ?? []).length} elements`,
  });

  const boardLocation = useLocation();
  const boardHandoffRef = useRef(false);
  useEffect(() => {
    if (boardHandoffRef.current) return;
    const handoff = boardLocation.state as StudioHandoffState | null;
    if (!handoff?.studioPrompt) return;
    boardHandoffRef.current = true;
    setProjectName(handoff.studioPrompt.trim().slice(0, 42));
  }, [boardLocation.state, setProjectName]);

  // Hydrate project scene once per project switch
  useEffect(() => {
    if (!excalidrawAPI || !hydrated) return;
    if (loadedProjectIdRef.current === projectId) return;
    loadedProjectIdRef.current = projectId;
    const safeElements = Array.isArray(data.elements) ? data.elements : [];
    const bgMode = data.backgroundMode ?? 'blank';
    setBackgroundMode(bgMode);
    lastCountRef.current = safeElements.length;
    lastSceneSigRef.current = `${safeElements.length}:transparent`;
    excalidrawAPI.updateScene({
      elements: safeElements as unknown as Parameters<
        ExcalidrawImperativeAPI['updateScene']
      >[0]['elements'],
      appState: {
        viewBackgroundColor: 'transparent',
        objectsSnapModeEnabled: true,
        gridModeEnabled: false,
      },
    });
  }, [excalidrawAPI, hydrated, projectId, data]);

  // Sync theme toggle with Excalidraw & Studio prefs
  const handleToggleTheme = useCallback(() => {
    const nextDark = !isBoardDark;
    setBoardDarkOverride(nextDark);
    updateStudioPrefs({ theme: nextDark ? 'dark' : 'light' });
    setBrushColor((prev) => {
      if (nextDark && prev.toLowerCase() === '#1e1e1e') return '#f8fafc';
      if (!nextDark && prev.toLowerCase() === '#f8fafc') return '#1e1e1e';
      return prev;
    });
  }, [isBoardDark]);

  // Sync background mode
  const handleChangeBackgroundMode = useCallback(
    (mode: BoardBackgroundMode) => {
      setBackgroundMode(mode);
      if (excalidrawAPI) {
        excalidrawAPI.updateScene({
          appState: {
            viewBackgroundColor: 'transparent',
            gridModeEnabled: mode === 'grid' && snapToGrid,
          },
        });
      }
      setData((prev) => ({ ...prev, backgroundMode: mode }));
    },
    [excalidrawAPI, setData, snapToGrid],
  );

  // Sync Snap-to-grid and Smart Guides
  const handleToggleSnapToGrid = useCallback(() => {
    const next = !snapToGrid;
    setSnapToGrid(next);
    if (next && backgroundMode === 'blank') {
      setBackgroundMode('grid');
    }
    excalidrawAPI?.updateScene({
      appState: {
        gridModeEnabled: next,
        gridSize: 20,
      },
    });
  }, [backgroundMode, excalidrawAPI, snapToGrid]);

  const handleToggleSmartGuides = useCallback(() => {
    const next = !smartGuides;
    setSmartGuides(next);
    excalidrawAPI?.updateScene({
      appState: {
        objectsSnapModeEnabled: next,
      },
    });
  }, [excalidrawAPI, smartGuides]);

  // Tool selection
  const selectBoardTool = useCallback(
    (tool: BoardToolId, options?: { toggleBrushLibrary?: boolean }) => {
      closeAllMenus();

      if (tool === 'image') {
        setImageMenuOpen((v) => !v);
        return;
      }

      if (tool === 'brush') {
        if (paintModeActive && paintToolMode === 'brush') {
          if (options?.toggleBrushLibrary !== false) {
            setBrushLibraryOpen((v) => !v);
          }
          return;
        }
        setPaintModeActive(true);
        setPaintToolMode('brush');
        setLastNonEyedropperTool('brush');
        setActiveTool('brush');
        setTextPanelOpen(false);
        const nextBrush =
          allBrushes.find((b) => b.id === brushIdByTool.brush) ??
          DEFAULT_BRUSH_PRESETS[0];
        setBrushSize(Math.round(nextBrush.defaultSize));
        setBrushOpacity(Math.round(nextBrush.defaultOpacity * 100));
        return;
      }

      // If Eraser is pressed while in Procreate paint mode and paint strokes exist, let user erase strokes or switch cleanly
      if (tool === 'eraser' && paintModeActive) {
        if (paintToolMode === 'eraser') {
          setPaintModeActive(false);
          setBrushLibraryOpen(false);
          setActiveTool('eraser');
          excalidrawAPI?.setActiveTool({ type: 'eraser', locked: toolLocked });
        } else {
          setPaintToolMode('eraser');
          setLastNonEyedropperTool('eraser');
          setActiveTool('eraser');
          setBrushLibraryOpen(false);
        }
        return;
      }

      setPaintModeActive(false);
      setBrushLibraryOpen(false);
      setActiveTool(tool);

      try {
        excalidrawAPI?.setActiveTool({
          type: tool,
          locked: toolLocked,
        } as Parameters<ExcalidrawImperativeAPI['setActiveTool']>[0]);
      } catch {
        // Ignore if Excalidraw not mounted yet
      }
    },
    [
      allBrushes,
      brushIdByTool.brush,
      closeAllMenus,
      excalidrawAPI,
      paintModeActive,
      paintToolMode,
      toolLocked,
    ],
  );

  const handleToggleLock = useCallback(() => {
    const next = !toolLocked;
    setToolLocked(next);
    if (!paintModeActive && activeTool !== 'brush' && activeTool !== 'image') {
      try {
        excalidrawAPI?.setActiveTool({
          type: activeTool,
          locked: next,
        } as Parameters<ExcalidrawImperativeAPI['setActiveTool']>[0]);
      } catch {
        // Ignore
      }
    }
  }, [activeTool, excalidrawAPI, paintModeActive, toolLocked]);

  // Procreate Brush handlers
  const handleSelectPaintSubtool = useCallback(
    (mode: 'brush' | 'smudge' | 'eraser') => {
      if (paintModeActive && paintToolMode === mode) {
        setBrushLibraryOpen((v) => !v);
        return;
      }
      setPaintModeActive(true);
      setPaintToolMode(mode);
      setLastNonEyedropperTool(mode);
      setActiveTool(mode === 'eraser' ? 'eraser' : 'brush');
      const nextBrush =
        allBrushes.find((b) => b.id === brushIdByTool[mode]) ??
        DEFAULT_BRUSH_PRESETS[0];
      setBrushSize(Math.round(nextBrush.defaultSize));
      setBrushOpacity(Math.round(nextBrush.defaultOpacity * 100));
    },
    [allBrushes, brushIdByTool, paintModeActive, paintToolMode],
  );

  const handleSelectBrushPreset = useCallback(
    (preset: BrushPreset) => {
      const targetKey: 'brush' | 'smudge' | 'eraser' =
        paintToolMode === 'eraser'
          ? 'eraser'
          : paintToolMode === 'smudge'
            ? 'smudge'
            : 'brush';
      setBrushIdByTool((prev) => ({ ...prev, [targetKey]: preset.id }));
      setBrushSize(Math.round(preset.defaultSize));
      setBrushOpacity(Math.round(preset.defaultOpacity * 100));
      setPaintModeActive(true);
      setPaintToolMode(targetKey);
      setLastNonEyedropperTool(targetKey);
      setActiveTool(targetKey === 'eraser' ? 'eraser' : 'brush');
    },
    [paintToolMode],
  );

  const handleCreateCustomBrush = useCallback(
    (preset: BrushPreset) => {
      setCustomBrushes((prev) => {
        const next = [...prev, preset];
        saveCustomBrushes(next);
        return next;
      });
      showToast(`Saved custom brush "${preset.name}".`);
    },
    [showToast],
  );

  const handleDeleteCustomBrush = useCallback((id: string) => {
    setCustomBrushes((prev) => {
      const next = prev.filter((b) => b.id !== id);
      saveCustomBrushes(next);
      return next;
    });
    setBrushIdByTool((prev) => ({
      brush: prev.brush === id ? 'sketch-6b' : prev.brush,
      smudge: prev.smudge === id ? 'se-soft-blend' : prev.smudge,
      eraser: prev.eraser === id ? 'se-textured-eraser' : prev.eraser,
    }));
  }, []);

  const handleToggleEyedropper = useCallback(() => {
    setBrushLibraryOpen(false);
    if (paintModeActive && paintToolMode === 'eyedropper') {
      setPaintToolMode(lastNonEyedropperTool);
      return;
    }
    setPaintModeActive(true);
    setPaintToolMode('eyedropper');
  }, [lastNonEyedropperTool, paintModeActive, paintToolMode]);

  const handleSampleColor = useCallback(
    (hex: string) => {
      setBrushColor(hex);
      setPaintToolMode(lastNonEyedropperTool);
      showToast(`Sampled color ${hex}`);
    },
    [lastNonEyedropperTool, showToast],
  );

  // Contextual Properties Panel -> Excalidraw update
  const handleUpdateStyle = useCallback(
    (patch: Partial<BoardStyleState>) => {
      setStyleState((prev) => ({ ...prev, ...patch }));
      if (!excalidrawAPI) return;

      const appStatePatch: Record<string, unknown> = {};
      if (patch.strokeColor !== undefined) {
        appStatePatch.currentItemStrokeColor = patch.strokeColor;
      }
      if (patch.backgroundColor !== undefined) {
        appStatePatch.currentItemBackgroundColor = patch.backgroundColor;
      }
      if (patch.fillStyle !== undefined) {
        appStatePatch.currentItemFillStyle = patch.fillStyle;
      }
      if (patch.strokeWidth !== undefined) {
        appStatePatch.currentItemStrokeWidth = patch.strokeWidth;
      }
      if (patch.strokeStyle !== undefined) {
        appStatePatch.currentItemStrokeStyle = patch.strokeStyle;
      }
      if (patch.roughness !== undefined) {
        appStatePatch.currentItemRoughness = patch.roughness;
      }
      if (patch.roundness !== undefined) {
        appStatePatch.currentItemRoundness = patch.roundness;
      }
      if (patch.opacity !== undefined) {
        appStatePatch.currentItemOpacity = patch.opacity;
      }
      if (patch.fontFamily !== undefined) {
        appStatePatch.currentItemFontFamily = patch.fontFamily;
      }
      if (patch.fontSize !== undefined) {
        appStatePatch.currentItemFontSize = patch.fontSize;
      }

      const currentAppState = excalidrawAPI.getAppState();
      const selMap = currentAppState.selectedElementIds ?? {};
      const hasSel = Object.keys(selMap).some((id) => selMap[id]);

      if (!hasSel) {
        excalidrawAPI.updateScene({
          appState: appStatePatch as never,
        });
        return;
      }

      const elements = excalidrawAPI.getSceneElements();
      const nextElements = elements.map((el) => {
        if (!selMap[el.id] || el.isDeleted) return el;
        const next: Record<string, unknown> = {
          ...el,
          version: (el.version ?? 1) + 1,
          versionNonce: Math.floor(Math.random() * 2147483647),
          updated: Date.now(),
        };
        if (patch.strokeColor !== undefined) next.strokeColor = patch.strokeColor;
        if (patch.backgroundColor !== undefined) next.backgroundColor = patch.backgroundColor;
        if (patch.fillStyle !== undefined) next.fillStyle = patch.fillStyle;
        if (patch.strokeWidth !== undefined) next.strokeWidth = patch.strokeWidth;
        if (patch.strokeStyle !== undefined) next.strokeStyle = patch.strokeStyle;
        if (patch.roughness !== undefined) next.roughness = patch.roughness;
        if (patch.opacity !== undefined) next.opacity = patch.opacity;
        if (patch.roundness !== undefined) {
          next.roundness =
            patch.roundness === 'round'
              ? { type: el.type === 'line' || el.type === 'arrow' ? 2 : 3 }
              : null;
        }
        if (el.type === 'text') {
          if (patch.fontFamily !== undefined) next.fontFamily = patch.fontFamily;
          if (patch.fontSize !== undefined) next.fontSize = patch.fontSize;
        }
        return next;
      });

      excalidrawAPI.updateScene({
        elements: nextElements as never,
        appState: appStatePatch as never,
      });
    },
    [excalidrawAPI],
  );

  // Layer Ordering, Duplicate, Delete, Group, Ungroup
  const handleLayerOrder = useCallback(
    (action: 'sendToBack' | 'sendBackward' | 'bringForward' | 'bringToFront') => {
      if (!excalidrawAPI) return;
      const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
      const elements = [...excalidrawAPI.getSceneElements()];
      const selected = elements.filter((el) => selMap[el.id]);
      if (selected.length === 0) return;

      let next = elements;
      if (action === 'sendToBack') {
        const rest = elements.filter((el) => !selMap[el.id]);
        next = [...selected, ...rest];
      } else if (action === 'bringToFront') {
        const rest = elements.filter((el) => !selMap[el.id]);
        next = [...rest, ...selected];
      } else if (action === 'sendBackward') {
        next = [...elements];
        for (let i = 1; i < next.length; i += 1) {
          if (selMap[next[i].id] && !selMap[next[i - 1].id]) {
            const tmp = next[i - 1];
            next[i - 1] = next[i];
            next[i] = tmp;
          }
        }
      } else if (action === 'bringForward') {
        next = [...elements];
        for (let i = next.length - 2; i >= 0; i -= 1) {
          if (selMap[next[i].id] && !selMap[next[i + 1].id]) {
            const tmp = next[i + 1];
            next[i + 1] = next[i];
            next[i] = tmp;
          }
        }
      }

      excalidrawAPI.updateScene({ elements: next as never });
    },
    [excalidrawAPI],
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!excalidrawAPI) return;
    const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
    const elements = excalidrawAPI.getSceneElements();
    const selected = elements.filter((el) => selMap[el.id] && !el.isDeleted);
    if (selected.length === 0) return;

    const now = Date.now();
    const newSelectedIds: Record<string, true> = {};
    const clones = selected.map((el, idx) => {
      const id = `dup-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      newSelectedIds[id] = true;
      return {
        ...el,
        id,
        x: el.x + 24,
        y: el.y + 24,
        seed: Math.floor(Math.random() * 2147483647),
        version: 1,
        versionNonce: Math.floor(Math.random() * 2147483647),
        boundElements: null,
        updated: now,
      };
    });

    excalidrawAPI.updateScene({
      elements: [...elements, ...clones] as never,
      appState: { selectedElementIds: newSelectedIds },
    });
  }, [excalidrawAPI]);

  const handleDeleteSelected = useCallback(() => {
    if (!excalidrawAPI) return;
    const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
    const elements = excalidrawAPI.getSceneElements();
    const nextElements = elements.map((el) =>
      selMap[el.id]
        ? {
            ...el,
            isDeleted: true,
            version: (el.version ?? 1) + 1,
            versionNonce: Math.floor(Math.random() * 2147483647),
          }
        : el,
    );
    excalidrawAPI.updateScene({
      elements: nextElements as never,
      appState: { selectedElementIds: {} },
    });
  }, [excalidrawAPI]);

  const handleGroupSelected = useCallback(() => {
    if (!excalidrawAPI) return;
    const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
    const elements = excalidrawAPI.getSceneElements();
    const groupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextElements = elements.map((el) =>
      selMap[el.id] && !el.isDeleted
        ? {
            ...el,
            groupIds: [...(el.groupIds ?? []), groupId],
            version: (el.version ?? 1) + 1,
            versionNonce: Math.floor(Math.random() * 2147483647),
          }
        : el,
    );
    excalidrawAPI.updateScene({ elements: nextElements as never });
    showToast('Grouped selection.');
  }, [excalidrawAPI, showToast]);

  const handleUngroupSelected = useCallback(() => {
    if (!excalidrawAPI) return;
    const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
    const elements = excalidrawAPI.getSceneElements();
    const nextElements = elements.map((el) =>
      selMap[el.id] && !el.isDeleted && (el.groupIds?.length ?? 0) > 0
        ? {
            ...el,
            groupIds: (el.groupIds ?? []).slice(0, -1),
            version: (el.version ?? 1) + 1,
            versionNonce: Math.floor(Math.random() * 2147483647),
          }
        : el,
    );
    excalidrawAPI.updateScene({ elements: nextElements as never });
    showToast('Ungrouped selection.');
  }, [excalidrawAPI, showToast]);

  // Unified Undo / Redo
  const handleUnifiedUndo = useCallback(() => {
    if (paintModeActive && brushCanvasRef.current?.undo()) return;
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    );
  }, [paintModeActive]);

  const handleUnifiedRedo = useCallback(() => {
    if (paintModeActive && brushCanvasRef.current?.redo()) return;
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );
  }, [paintModeActive]);

  // Zoom Controls
  const applyZoom = useCallback(
    (nextZoomRaw: number) => {
      if (!excalidrawAPI) return;
      const nextZoom = Math.max(0.1, Math.min(5, Number(nextZoomRaw.toFixed(2))));
      const appState = excalidrawAPI.getAppState();
      const curZoom = appState.zoom?.value ?? 1;
      const vpW = appState.width || window.innerWidth;
      const vpH = appState.height || window.innerHeight;
      const cx = vpW / 2;
      const cy = vpH / 2;
      const sceneX = cx / curZoom - (appState.scrollX ?? 0);
      const sceneY = cy / curZoom - (appState.scrollY ?? 0);
      const nextScrollX = cx / nextZoom - sceneX;
      const nextScrollY = cy / nextZoom - sceneY;

      excalidrawAPI.updateScene({
        appState: {
          zoom: { value: nextZoom as never },
          scrollX: nextScrollX,
          scrollY: nextScrollY,
        },
      });
      brushCanvasRef.current?.syncViewport(nextScrollX, nextScrollY, nextZoom);
      setZoomPercent(Math.round(nextZoom * 100));
    },
    [excalidrawAPI],
  );

  // Insert Sticky Note
  const handleInsertStickyNote = useCallback(() => {
    closeAllMenus();
    if (!excalidrawAPI) return;
    const appState = excalidrawAPI.getAppState();
    const zoom = appState.zoom?.value || 1;
    const cx = -(appState.scrollX ?? 0) + (appState.width || window.innerWidth) / (2 * zoom);
    const cy = -(appState.scrollY ?? 0) + (appState.height || window.innerHeight) / (2 * zoom);

    const created = convertToExcalidrawElements([
      {
        type: 'rectangle',
        x: Math.round(cx - 95),
        y: Math.round(cy - 80),
        width: 190,
        height: 160,
        strokeColor: '#e67700',
        backgroundColor: '#ffec99',
        fillStyle: 'solid',
        roughness: 1,
        roundness: { type: 3 },
        label: { text: 'Sticky note…', fontSize: 18, strokeColor: '#1e1e1e' },
      },
    ] as Parameters<typeof convertToExcalidrawElements>[0]);

    const existing = excalidrawAPI.getSceneElements();
    const primaryEl = created[0];
    excalidrawAPI.updateScene({
      elements: [...existing, ...created],
      appState: primaryEl ? { selectedElementIds: { [primaryEl.id]: true } } : undefined,
    });
    selectBoardTool('selection');
    showToast('Added sticky note.');
  }, [closeAllMenus, excalidrawAPI, selectBoardTool, showToast]);

  // Insert Library Block
  const handleInsertLibraryBlock = useCallback(
    (block: BoardLibraryBlock) => {
      if (!excalidrawAPI) return;
      const appState = excalidrawAPI.getAppState();
      const zoom = appState.zoom?.value || 1;
      const cx = -(appState.scrollX ?? 0) + (appState.width || window.innerWidth) / (2 * zoom);
      const cy = -(appState.scrollY ?? 0) + (appState.height || window.innerHeight) / (2 * zoom);

      let newElements: Record<string, unknown>[] = [];
      if (block.kind === 'skeleton') {
        newElements = convertToExcalidrawElements(
          block.items as Parameters<typeof convertToExcalidrawElements>[0],
        ) as unknown as Record<string, unknown>[];
      } else {
        const now = Date.now();
        newElements = block.items.map((el, idx) => ({
          ...el,
          id: `lib-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          seed: Math.floor(Math.random() * 2147483647),
          version: 1,
          versionNonce: Math.floor(Math.random() * 2147483647),
          updated: now,
        }));
      }

      if (newElements.length === 0) return;

      // Center inserted block in current viewport
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const el of newElements) {
        const x = Number(el.x ?? 0);
        const y = Number(el.y ?? 0);
        const w = Math.abs(Number(el.width ?? 100));
        const h = Math.abs(Number(el.height ?? 60));
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + w);
        maxY = Math.max(maxY, y + h);
      }
      const dx = Math.round(cx - (minX + maxX) / 2);
      const dy = Math.round(cy - (minY + maxY) / 2);
      const shifted: Record<string, unknown>[] = newElements.map((el) => ({
        ...el,
        x: Number(el.x ?? 0) + dx,
        y: Number(el.y ?? 0) + dy,
      }));

      const existing = excalidrawAPI.getSceneElements();
      const nextSel: Record<string, true> = {};
      for (const el of shifted) {
        if (typeof el.id === 'string') nextSel[el.id] = true;
      }

      excalidrawAPI.updateScene({
        elements: [...existing, ...shifted] as never,
        appState: { selectedElementIds: nextSel },
      });
      setPaintModeActive(false);
      setActiveTool('selection');
      showToast(`Inserted "${block.name}".`);
    },
    [excalidrawAPI, showToast],
  );

  const handleSaveSelectionToLibrary = useCallback(
    (name: string) => {
      if (!excalidrawAPI) return;
      const selMap = excalidrawAPI.getAppState().selectedElementIds ?? {};
      const selected = excalidrawAPI
        .getSceneElements()
        .filter((el) => selMap[el.id] && !el.isDeleted);
      if (selected.length === 0) return;

      const block: BoardLibraryBlock = {
        id: `custom-block-${Date.now()}`,
        name,
        category: 'custom',
        description: `${selected.length} saved element${selected.length === 1 ? '' : 's'}`,
        kind: 'elements',
        items: selected.map((el) => ({ ...el })),
      };
      setCustomBlocks((prev) => {
        const next = [block, ...prev];
        saveCustomLibraryBlocks(next);
        return next;
      });
      showToast(`Saved "${name}" to Library.`);
    },
    [excalidrawAPI, showToast],
  );

  const handleDeleteCustomBlock = useCallback((id: string) => {
    setCustomBlocks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      saveCustomLibraryBlocks(next);
      return next;
    });
  }, []);

  const handleAddExcalidrawPack = useCallback(
    async (pack: ExcalidrawLibraryPackMeta) => {
      if (!excalidrawAPI) return;
      if (addedPackIds.has(pack.id)) return;
      setAddingPackId(pack.id);
      try {
        const libraryItems = await fetchExcalidrawLibraryPack(pack);
        await excalidrawAPI.updateLibrary({
          libraryItems: libraryItems as never,
          merge: true,
          openLibraryMenu: false,
          prompt: false,
        });
        setAddedPackIds((prev) => {
          const next = new Set(prev);
          next.add(pack.id);
          saveAddedPackIds(next);
          return next;
        });
        showToast(`Added "${pack.name}" (${libraryItems.length} items) to Board.`);
      } finally {
        setAddingPackId(null);
      }
    },
    [addedPackIds, excalidrawAPI, showToast],
  );

  // Image Insertion (Local upload + Stock photos)
  const insertImageDataUrlToBoard = useCallback(
    (
      dataUrl: string,
      mimeType: string,
      naturalW: number,
      naturalH: number,
      label: string,
    ) => {
      if (!excalidrawAPI) return;
      const now = Date.now();
      const fileId = `img-${now}-${Math.random().toString(36).slice(2, 8)}`;
      const elementId = `el-${now}-${Math.random().toString(36).slice(2, 8)}`;
      const safeMime = (
        mimeType === 'image/png' ||
        mimeType === 'image/jpeg' ||
        mimeType === 'image/webp' ||
        mimeType === 'image/gif' ||
        mimeType === 'image/svg+xml'
          ? mimeType
          : 'image/jpeg'
      ) as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/svg+xml';

      excalidrawAPI.addFiles([
        {
          id: fileId as Parameters<ExcalidrawImperativeAPI['addFiles']>[0][number]['id'],
          dataURL: dataUrl as Parameters<
            ExcalidrawImperativeAPI['addFiles']
          >[0][number]['dataURL'],
          mimeType: safeMime,
          created: now,
          lastRetrieved: now,
        },
      ]);

      const appState = excalidrawAPI.getAppState();
      const zoom = appState.zoom?.value || 1;
      const vpW = appState.width || window.innerWidth;
      const vpH = appState.height || window.innerHeight;
      const centerX = -(appState.scrollX ?? 0) + vpW / (2 * zoom);
      const centerY = -(appState.scrollY ?? 0) + vpH / (2 * zoom);

      const maxW = Math.min(520, (vpW / zoom) * 0.56);
      const maxH = Math.min(400, (vpH / zoom) * 0.56);
      const ratio = Math.max(1, naturalW) / Math.max(1, naturalH);
      let drawW = maxW;
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }

      const newElement = {
        id: elementId,
        type: 'image',
        x: Math.round(centerX - drawW / 2),
        y: Math.round(centerY - drawH / 2),
        width: Math.round(Math.max(64, drawW)),
        height: Math.round(Math.max(64, drawH)),
        angle: 0,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: null,
        roundness: null,
        seed: Math.floor(Math.random() * 2147483647),
        version: 1,
        versionNonce: Math.floor(Math.random() * 2147483647),
        isDeleted: false,
        boundElements: null,
        updated: now,
        link: null,
        locked: false,
        status: 'saved',
        fileId,
        scale: [1, 1],
        crop: null,
      };

      const existing = excalidrawAPI.getSceneElements();
      excalidrawAPI.updateScene({
        elements: [...existing, newElement] as never,
        appState: { selectedElementIds: { [elementId]: true } },
      });
      setPaintModeActive(false);
      setActiveTool('selection');
      showToast(`Inserted "${label}".`);
    },
    [excalidrawAPI, showToast],
  );

  const handleSelectStockPhoto = useCallback(
    async (photo: StockPhoto) => {
      const { dataUrl, mimeType, width, height } = await fetchStockPhotoAsDataUrl(photo);
      insertImageDataUrlToBoard(dataUrl, mimeType, width, height, photo.title);
    },
    [insertImageDataUrlToBoard],
  );

  const handleUploadLocalImage = useCallback(
    async (file: File) => {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(new Error('Could not read file'));
          reader.readAsDataURL(file);
        });
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () =>
            resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
          img.onerror = () => resolve({ w: 800, h: 600 });
          img.src = dataUrl;
        });
        insertImageDataUrlToBoard(
          dataUrl,
          file.type || 'image/png',
          dims.w,
          dims.h,
          file.name,
        );
      } catch {
        showToast('Could not read uploaded image.');
      }
    },
    [insertImageDataUrlToBoard, showToast],
  );

  const handleInsertBoardTextPreset = useCallback(
    (preset?: TextPreset) => {
      if (!excalidrawAPI) return;
      const appState = excalidrawAPI.getAppState();
      const zoom = appState.zoom?.value || 1;
      const cx = -(appState.scrollX ?? 0) + (appState.width || 960) / (2 * zoom);
      const cy = -(appState.scrollY ?? 0) + (appState.height || 640) / (2 * zoom);

      const primary = preset ? getPresetPrimaryLine(preset) : null;
      const textContent = preset
        ? getPresetPlainText(preset)
        : 'Double-click to edit text';
      const fontSize = primary
        ? Math.max(20, Math.min(52, Math.round(primary.fontSize * 0.7)))
        : 28;
      const strokeColor = primary?.color || (isBoardDark ? '#f8fafc' : '#1e1e1e');

      const skeleton =
        preset && primary?.backgroundColor
          ? [
              {
                type: 'rectangle' as const,
                x: Math.round(cx - 170),
                y: Math.round(cy - 44),
                width: 340,
                height: 88,
                strokeColor: primary.strokeColor || primary.backgroundColor,
                backgroundColor: primary.backgroundColor,
                fillStyle: 'solid' as const,
                roundness: { type: 3 },
                label: {
                  text: textContent,
                  fontSize: Math.min(34, fontSize),
                  strokeColor,
                },
              },
            ]
          : [
              {
                type: 'text' as const,
                x: Math.round(cx - 140),
                y: Math.round(cy - 24),
                text: textContent,
                fontSize,
                strokeColor,
                textAlign: 'center' as const,
              },
            ];

      const created = convertToExcalidrawElements(
        skeleton as Parameters<typeof convertToExcalidrawElements>[0],
      );
      const existing = excalidrawAPI.getSceneElements();
      excalidrawAPI.updateScene({
        elements: [...existing, ...created],
      });
      showToast(preset ? `Added "${preset.name}" text preset.` : 'Added text box.');
    },
    [excalidrawAPI, isBoardDark, showToast],
  );

  // Open .excalidraw / .json file
  const handleOpenSceneFile = useCallback(
    async (file: File) => {
      if (!excalidrawAPI) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as {
          elements?: Record<string, unknown>[];
          appState?: Record<string, unknown>;
        };
        if (!Array.isArray(parsed.elements)) {
          showToast('Invalid .excalidraw file.');
          return;
        }
        excalidrawAPI.updateScene({
          elements: parsed.elements as never,
          appState: {
            viewBackgroundColor: 'transparent',
          },
        });
        excalidrawAPI.scrollToContent(parsed.elements as never, { fitToContent: true });
        setProjectName(file.name.replace(/\.(excalidraw|json)$/i, '') || 'Imported Board');
        showToast(`Opened "${file.name}".`);
      } catch {
        showToast('Could not parse scene file.');
      }
    },
    [excalidrawAPI, setProjectName, showToast],
  );

  // Export PNG (with optional Procreate brush compositing)
  const buildPngBlob = useCallback(async (): Promise<Blob | null> => {
    if (!excalidrawAPI) return null;
    const elements = excalidrawAPI
      .getSceneElements()
      .filter((el) => !el.isDeleted);
    const brushSnap = brushCanvasRef.current?.getWorldCanvas() ?? null;

    if (elements.length === 0 && !brushSnap) {
      showToast('Draw on the board before exporting PNG.');
      return null;
    }

    const bgHex = isBoardDark ? '#121212' : '#f8f9fa';

    if (elements.length === 0 && brushSnap) {
      const out = document.createElement('canvas');
      out.width = brushSnap.canvas.width;
      out.height = brushSnap.canvas.height;
      const ctx = out.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(brushSnap.canvas, 0, 0);
      return new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    }

    const appState = excalidrawAPI.getAppState();
    const files = excalidrawAPI.getFiles();
    return exportToBlob({
      elements,
      appState: {
        ...appState,
        viewBackgroundColor: '#ffffff',
        exportBackground: true,
        exportWithDarkMode: isBoardDark,
      },
      files,
      mimeType: 'image/png',
      exportPadding: 24,
    });
  }, [excalidrawAPI, isBoardDark, showToast]);

  const handleExportPng = useCallback(async () => {
    closeAllMenus();
    const blob = await buildPngBlob();
    if (!blob) return;
    const slug = (projectName.trim() || 'gleedwave-board')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exported ${slug}.png`);
  }, [buildPngBlob, closeAllMenus, projectName, showToast]);

  const handleExportSvg = useCallback(async () => {
    closeAllMenus();
    if (!excalidrawAPI) return;
    const elements = excalidrawAPI
      .getSceneElements()
      .filter((el) => !el.isDeleted);
    if (elements.length === 0) {
      showToast('Add shapes or text to the board before exporting SVG.');
      return;
    }
    const appState = excalidrawAPI.getAppState();
    const files = excalidrawAPI.getFiles();
    const svgEl = await exportToSvg({
      elements,
      appState: {
        ...appState,
        viewBackgroundColor: '#ffffff',
        exportBackground: true,
        exportWithDarkMode: isBoardDark,
      },
      files,
      exportPadding: 24,
    });
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgEl);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const slug = (projectName.trim() || 'gleedwave-board')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.svg`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exported ${slug}.svg`);
  }, [closeAllMenus, excalidrawAPI, isBoardDark, projectName, showToast]);

  const handleSaveBoardFile = useCallback(() => {
    closeAllMenus();
    if (!excalidrawAPI) return;
    const elements = excalidrawAPI.getSceneElements();
    const appState = excalidrawAPI.getAppState();
    const payload = {
      type: 'excalidraw',
      version: 2,
      source: 'https://studio.gleedwave.ai/board',
      elements,
      appState: {
        viewBackgroundColor: appState.viewBackgroundColor,
        gridSize: appState.gridSize,
      },
    };
    const slug = (projectName.trim() || 'gleedwave-board')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.excalidraw`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Saved ${slug}.excalidraw`);
  }, [closeAllMenus, excalidrawAPI, projectName, showToast]);

  const handleHandoff = useCallback(
    async (target: 'canvas' | 'photo' | 'cut' | 'drive') => {
      closeAllMenus();
      setHandoffBusy(true);
      try {
        const blob = await buildPngBlob();
        if (!blob) return;
        const slug = (projectName.trim() || 'gleedwave-board')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');

        if (target === 'drive') {
          const res = await saveBlobToGleedwaveDrive(blob, `${slug}.png`);
          showToast(res.message);
          return;
        }
        if (target === 'canvas') {
          const id = await createStudioHandoff({
            sourceTool: 'board',
            targetTool: 'canvas',
            mode: 'layer',
            name: `${slug}.png`,
            blob,
          });
          navigate(`/design/edit?handoff=${encodeURIComponent(id)}`);
          return;
        }
        if (target === 'photo') {
          const id = await createStudioHandoff({
            sourceTool: 'board',
            targetTool: 'photo',
            mode: 'replace',
            name: `${slug}.png`,
            blob,
          });
          navigate(`/photo?handoff=${encodeURIComponent(id)}`);
          return;
        }
        const id = await createStudioHandoff({
          sourceTool: 'board',
          targetTool: 'cut',
          mode: 'media',
          name: `${slug}.png`,
          blob,
        });
        navigate(`/cut?handoff=${encodeURIComponent(id)}`);
      } finally {
        setHandoffBusy(false);
      }
    },
    [buildPngBlob, closeAllMenus, navigate, projectName, showToast],
  );

  const handleCopyShareLink = useCallback(async () => {
    closeAllMenus();
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Copied board link to clipboard.');
    } catch {
      showToast('Board URL ready to share.');
    }
  }, [closeAllMenus, showToast]);

  const handleClearCanvas = useCallback(() => {
    closeAllMenus();
    if (!excalidrawAPI) return;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    excalidrawAPI.resetScene();
    excalidrawAPI.updateScene({
      appState: { viewBackgroundColor: 'transparent', objectsSnapModeEnabled: smartGuides },
    });
    brushCanvasRef.current?.clear();
    setElementCount(0);
    setSelectedIds([]);
    setData({ ...DEFAULT_BOARD_STATE, backgroundMode });
    showToast('Cleared canvas.');
  }, [backgroundMode, closeAllMenus, excalidrawAPI, setData, showToast, smartGuides]);

  const handleNewBoard = useCallback(() => {
    closeAllMenus();
    loadedProjectIdRef.current = null;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    createNewProject(DEFAULT_BOARD_STATE, 'Untitled Board');
    excalidrawAPI?.resetScene();
    excalidrawAPI?.updateScene({
      appState: { viewBackgroundColor: 'transparent', objectsSnapModeEnabled: smartGuides },
    });
    brushCanvasRef.current?.clear();
    setElementCount(0);
    setSelectedIds([]);
    showToast('Created new board.');
  }, [closeAllMenus, createNewProject, excalidrawAPI, showToast, smartGuides]);

  // Excalidraw onChange -> sync viewport, zoom, active tool, selection, style, and autosave
  const handleExcalidrawChange = useCallback(
    (
      elements: readonly Record<string, unknown>[],
      appState: Record<string, unknown>,
    ) => {
      const scrollX = Number(appState.scrollX ?? 0);
      const scrollY = Number(appState.scrollY ?? 0);
      const zoomObj = appState.zoom as { value?: number } | undefined;
      const zoomVal = Number(zoomObj?.value ?? 1);

      // Sync Procreate brush canvas & CSS background grid/dots smoothly (zero re-renders)
      brushCanvasRef.current?.syncViewport(scrollX, scrollY, zoomVal);
      if (canvasHostRef.current) {
        const step = Math.max(8, Math.round(24 * zoomVal));
        const ox = ((scrollX * zoomVal) % step + step) % step;
        const oy = ((scrollY * zoomVal) % step + step) % step;
        canvasHostRef.current.style.setProperty('--ex-bg-step', `${step}px`);
        canvasHostRef.current.style.setProperty('--ex-bg-x', `${ox.toFixed(1)}px`);
        canvasHostRef.current.style.setProperty('--ex-bg-y', `${oy.toFixed(1)}px`);
      }

      const nextZoomPct = Math.round(zoomVal * 100);
      setZoomPercent((prev) => (prev === nextZoomPct ? prev : nextZoomPct));

      // Sync active tool from Excalidraw (e.g., auto-return to selection after drawing a shape)
      const exTool = appState.activeTool as { type?: string; locked?: boolean } | undefined;
      if (!paintModeActive && exTool?.type) {
        const mapped = exTool.type as BoardToolId;
        setActiveTool((prev) => (prev === mapped ? prev : mapped));
        if (typeof exTool.locked === 'boolean') {
          setToolLocked((prev) => (prev === exTool.locked ? prev : Boolean(exTool.locked)));
        }
      }

      // Track selected elements & properties
      const selMap = (appState.selectedElementIds as Record<string, boolean> | undefined) ?? {};
      const selKeys = Object.keys(selMap).filter((id) => selMap[id]);
      setSelectedIds((prev) =>
        prev.length === selKeys.length && prev.every((v, i) => v === selKeys[i])
          ? prev
          : selKeys,
      );

      const visible = elements.filter((el) => !el.isDeleted);
      if (selKeys.length > 0) {
        const selectedEls = visible.filter((el) => selMap[String(el.id)]);
        const primary = selectedEls[0];
        if (primary) {
          setStyleState((prev) => ({
            strokeColor: String(primary.strokeColor ?? prev.strokeColor),
            backgroundColor: String(primary.backgroundColor ?? prev.backgroundColor),
            fillStyle: (primary.fillStyle as BoardStyleState['fillStyle']) ?? prev.fillStyle,
            strokeWidth: Number(primary.strokeWidth ?? prev.strokeWidth),
            strokeStyle:
              (primary.strokeStyle as BoardStyleState['strokeStyle']) ?? prev.strokeStyle,
            roughness: Number(primary.roughness ?? prev.roughness),
            roundness: primary.roundness ? 'round' : 'sharp',
            opacity: Number(primary.opacity ?? prev.opacity),
            fontFamily: Number(primary.fontFamily ?? prev.fontFamily),
            fontSize: Number(primary.fontSize ?? prev.fontSize),
          }));
        }
        setHasSelectedText(selectedEls.some((el) => el.type === 'text'));
        setCanGroup(selectedEls.length >= 2);
        setCanUngroup(
          selectedEls.some(
            (el) => Array.isArray(el.groupIds) && el.groupIds.length > 0,
          ),
        );
      } else {
        setHasSelectedText(false);
        setCanGroup(false);
        setCanUngroup(false);
      }

      if (visible.length !== lastCountRef.current) {
        lastCountRef.current = visible.length;
        setElementCount(visible.length);
      }

      if (loadedProjectIdRef.current !== projectId) return;
      const sig = visible
        .map((e) => `${String(e.id)}:${String(e.version)}:${String(e.versionNonce)}`)
        .join('|');
      if (sig === lastSceneSigRef.current) return;
      lastSceneSigRef.current = sig;

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const snapshot = visible.slice();
      saveTimerRef.current = window.setTimeout(() => {
        setData((prev) => ({
          ...prev,
          elements: snapshot,
          viewBackgroundColor: 'transparent',
        }));
      }, 300);
    },
    [paintModeActive, projectId, setData],
  );

  // Keyboard shortcuts (capture phase so Excalidraw+ exact 1..0 & E shortcuts always match)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (brushLibraryOpen) setBrushLibraryOpen(false);
        if (shortcutsOpen) setShortcutsOpen(false);
        closeAllMenus();
        return;
      }

      if (isEditableTarget(e.target)) return;

      // Brush undo/redo when paint mode active
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && paintModeActive) {
        if (e.shiftKey) {
          if (brushCanvasRef.current?.redo()) {
            e.preventDefault();
            e.stopPropagation();
          }
        } else if (brushCanvasRef.current?.undo()) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      // Reset zoom: Ctrl/Cmd + 0
      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        e.stopPropagation();
        applyZoom(1);
        return;
      }

      // Toggle Grid: Ctrl/Cmd + '
      if ((e.metaKey || e.ctrlKey) && e.key === "'") {
        e.preventDefault();
        e.stopPropagation();
        handleChangeBackgroundMode(backgroundMode === 'grid' ? 'blank' : 'grid');
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === '?') {
        e.preventDefault();
        e.stopPropagation();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (k === 'q') {
        e.preventDefault();
        e.stopPropagation();
        handleToggleLock();
        return;
      }

      const keyMap: Record<string, BoardToolId> = {
        '1': 'hand',
        '2': 'selection',
        v: 'selection',
        '3': 'rectangle',
        r: 'rectangle',
        '4': 'diamond',
        d: 'diamond',
        '5': 'ellipse',
        o: 'ellipse',
        '6': 'arrow',
        a: 'arrow',
        '7': 'line',
        l: 'line',
        '8': 'brush',
        p: 'brush',
        '9': 'text',
        t: 'text',
        '0': 'image',
        e: 'eraser',
        f: 'frame',
      };

      const targetTool = keyMap[k];
      if (targetTool) {
        e.preventDefault();
        e.stopPropagation();
        selectBoardTool(targetTool);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    applyZoom,
    backgroundMode,
    brushLibraryOpen,
    closeAllMenus,
    handleChangeBackgroundMode,
    handleToggleLock,
    paintModeActive,
    selectBoardTool,
    shortcutsOpen,
  ]);

  // Contextual Properties Panel visibility: hidden when idle, visible only when a drawing tool or element is selected
  const showPropertiesPanel =
    !paintModeActive &&
    (selectedIds.length > 0 || DRAWING_TOOLS.has(activeTool));

  const TOOLBAR_ITEMS: {
    id: BoardToolId;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'hand', label: 'Hand (panning tool)', shortcut: '1', icon: <Hand size={16} /> },
    { id: 'selection', label: 'Selection', shortcut: '2', icon: <MousePointer2 size={16} /> },
    { id: 'rectangle', label: 'Rectangle', shortcut: '3', icon: <Square size={16} /> },
    { id: 'diamond', label: 'Diamond', shortcut: '4', icon: <Diamond size={16} /> },
    { id: 'ellipse', label: 'Ellipse', shortcut: '5', icon: <Circle size={16} /> },
    { id: 'arrow', label: 'Arrow (magnetic binding)', shortcut: '6', icon: <ArrowRight size={16} /> },
    { id: 'line', label: 'Line', shortcut: '7', icon: <Minus size={16} /> },
    {
      id: 'brush',
      label: `Freehand Draw / Brush (${activeBrush.name} — click again for Brush Library)`,
      shortcut: '8',
      icon: <Paintbrush size={16} />,
    },
    { id: 'text', label: 'Text', shortcut: '9', icon: <Type size={16} /> },
    { id: 'image', label: 'Insert image', shortcut: '0', icon: <ImageIcon size={16} /> },
    { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser size={16} /> },
  ];

  return (
    <div
      className={`ex-board-shell ${isBoardDark ? 'ex-dark' : 'ex-light'}`}
      onPointerDown={() => {
        if (mainMenuOpen || shareMenuOpen || moreToolsOpen || imageMenuOpen) {
          closeAllMenus();
        }
      }}
    >
      {/* Hidden file inputs */}
      <input
        ref={imageUploadInputRef}
        id="board-upload-image-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleUploadLocalImage(f);
        }}
      />
      <input
        ref={openFileInputRef}
        id="board-open-scene-input"
        type="file"
        accept=".excalidraw,.json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleOpenSceneFile(f);
        }}
      />

      {/* Full-bleed Infinite Canvas Stage */}
      <div
        ref={canvasHostRef}
        className={`ex-canvas-stage bg-${backgroundMode}`}
      >
        <Excalidraw
          excalidrawAPI={setExcalidrawAPI}
          theme={isBoardDark ? 'dark' : 'light'}
          onChange={handleExcalidrawChange as never}
          UIOptions={BOARD_UI_OPTIONS}
          initialData={{
            appState: {
              viewBackgroundColor: 'transparent',
              objectsSnapModeEnabled: true,
              currentItemStrokeColor: DEFAULT_STYLE_STATE.strokeColor,
              currentItemBackgroundColor: DEFAULT_STYLE_STATE.backgroundColor,
              currentItemFillStyle: DEFAULT_STYLE_STATE.fillStyle,
              currentItemStrokeWidth: DEFAULT_STYLE_STATE.strokeWidth,
              currentItemStrokeStyle: DEFAULT_STYLE_STATE.strokeStyle,
              currentItemRoughness: DEFAULT_STYLE_STATE.roughness,
              currentItemOpacity: DEFAULT_STYLE_STATE.opacity,
            },
          }}
        />

        {/* Procreate-Style Brush Paint Canvas Overlay */}
        <BoardBrushCanvas
          ref={brushCanvasRef}
          active={paintModeActive}
          toolMode={paintToolMode}
          brush={activeBrush}
          color={brushColor}
          size={brushSize}
          opacity={brushOpacity / 100}
          excalidrawAPI={excalidrawAPI}
          onHistoryChange={(canUndo, canRedo) => {
            setPaintCanUndo(canUndo);
            setPaintCanRedo(canRedo);
          }}
          onStrokeCommitted={() => {
            if (brushLibraryOpen) setBrushLibraryOpen(false);
          }}
          onSampleColor={handleSampleColor}
        />
      </div>

      {/* ====================================================================
          TOP-LEFT: Hamburger Menu
          ==================================================================== */}
      <div className="ex-corner-top-left" onPointerDown={(e) => e.stopPropagation()}>
        <button
          id="board-hamburger-btn"
          type="button"
          className={`ex-surface-btn ${mainMenuOpen ? 'active' : ''}`}
          onClick={() => {
            setMainMenuOpen((v) => !v);
            setShareMenuOpen(false);
            setMoreToolsOpen(false);
            setImageMenuOpen(false);
          }}
          aria-label="Board menu"
          aria-expanded={mainMenuOpen}
          title="Menu"
        >
          <Menu size={17} />
        </button>

        {mainMenuOpen && (
          <div id="board-main-menu" className="ex-dropdown-card ex-menu-left" role="menu">
            <div className="ex-menu-title-block">
              <input
                type="text"
                className="ex-menu-board-title"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                aria-label="Board title"
                placeholder="Untitled Board"
              />
              <span className="ex-menu-save-meta">
                {elementCount} items · {saveStatus === 'saving' ? 'Saving…' : 'Saved'}
              </span>
            </div>

            <div className="ex-menu-sep" />

            <button
              id="board-menu-open-btn"
              type="button"
              className="ex-menu-item"
              onClick={() => {
                closeAllMenus();
                openFileInputRef.current?.click();
              }}
            >
              <FolderOpen size={15} />
              <span>Open file…</span>
            </button>
            <button
              id="board-menu-save-btn"
              type="button"
              className="ex-menu-item"
              onClick={handleSaveBoardFile}
            >
              <Save size={15} />
              <span>Save to board (.excalidraw)</span>
            </button>
            <button
              id="board-menu-export-png-btn"
              type="button"
              className="ex-menu-item"
              onClick={() => void handleExportPng()}
            >
              <Download size={15} />
              <span>Export PNG</span>
            </button>
            <button
              id="board-menu-export-svg-btn"
              type="button"
              className="ex-menu-item"
              onClick={() => void handleExportSvg()}
            >
              <FileCode2 size={15} />
              <span>Export SVG</span>
            </button>

            <div className="ex-menu-sep" />

            <button
              id="board-menu-new-btn"
              type="button"
              className="ex-menu-item"
              onClick={handleNewBoard}
            >
              <Plus size={15} />
              <span>New board</span>
            </button>
            <button
              id="board-menu-clear-btn"
              type="button"
              className="ex-menu-item danger"
              onClick={handleClearCanvas}
            >
              <Trash2 size={15} />
              <span>Clear canvas</span>
            </button>

            <div className="ex-menu-sep" />

            {/* Canvas Background Mode (Blank / Dots / Grid) */}
            <div className="ex-menu-section-label">Canvas background</div>
            <div className="ex-seg-group" role="group" aria-label="Canvas background mode">
              {(
                [
                  ['blank', 'Blank'],
                  ['dots', 'Dots'],
                  ['grid', 'Grid'],
                ] as [BoardBackgroundMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  id={`board-bg-mode-${mode}`}
                  type="button"
                  className={`ex-seg-btn ${backgroundMode === mode ? 'active' : ''}`}
                  onClick={() => handleChangeBackgroundMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Snap to Grid & Smart Guides */}
            <button
              type="button"
              className="ex-menu-item"
              onClick={handleToggleSnapToGrid}
            >
              <Grid3X3 size={15} />
              <span>Snap to grid</span>
              {snapToGrid && <Check size={14} className="ex-menu-check" />}
            </button>
            <button
              type="button"
              className="ex-menu-item"
              onClick={handleToggleSmartGuides}
            >
              <Magnet size={15} />
              <span>Smart guides</span>
              {smartGuides && <Check size={14} className="ex-menu-check" />}
            </button>

            <div className="ex-menu-sep" />

            {/* Theme Toggle */}
            <div className="ex-menu-theme-row">
              <span className="ex-menu-section-label" style={{ padding: 0 }}>
                Theme
              </span>
              <div className="ex-seg-group compact">
                <button
                  id="board-theme-light-btn"
                  type="button"
                  className={`ex-seg-btn ${!isBoardDark ? 'active' : ''}`}
                  onClick={() => {
                    if (isBoardDark) handleToggleTheme();
                  }}
                  title="Light mode"
                >
                  <Sun size={13} />
                  <span>Light</span>
                </button>
                <button
                  id="board-theme-dark-btn"
                  type="button"
                  className={`ex-seg-btn ${isBoardDark ? 'active' : ''}`}
                  onClick={() => {
                    if (!isBoardDark) handleToggleTheme();
                  }}
                  title="Dark mode"
                >
                  <Moon size={13} />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            <div className="ex-menu-sep" />

            <button
              type="button"
              className="ex-menu-item"
              onClick={() => navigate('/')}
            >
              <Home size={15} />
              <span>Back to Studio Home</span>
            </button>
          </div>
        )}
      </div>

      {/* ====================================================================
          TOP-CENTER: Floating Rounded Tool Pill
          ==================================================================== */}
      <nav
        id="board-top-tool-pill"
        className="ex-top-toolbar"
        aria-label="Drawing tools"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Lock tool toggle */}
        <button
          id="board-tool-lock"
          type="button"
          className={`ex-tool-btn ${toolLocked ? 'active' : ''}`}
          onClick={handleToggleLock}
          title={toolLocked ? 'Unlock active tool (Q)' : 'Keep selected tool active after drawing (Q)'}
          aria-pressed={toolLocked}
          aria-label="Lock active tool"
        >
          {toolLocked ? <Lock size={15} /> : <Unlock size={15} />}
        </button>

        <div className="ex-tool-sep" />

        {TOOLBAR_ITEMS.map((item) => {
          const isActive =
            item.id === 'brush'
              ? paintModeActive && paintToolMode !== 'eraser'
              : item.id === 'eraser'
                ? (paintModeActive && paintToolMode === 'eraser') ||
                  (!paintModeActive && activeTool === 'eraser')
                : item.id === 'image'
                  ? imageMenuOpen
                  : !paintModeActive && activeTool === item.id;

          return (
            <div key={item.id} className="ex-tool-slot">
              <button
                id={`board-tool-${item.id}`}
                type="button"
                className={`ex-tool-btn ${isActive ? 'active' : ''}`}
                onClick={() => selectBoardTool(item.id)}
                title={`${item.label} — ${item.shortcut}`}
                aria-label={item.label}
                aria-pressed={isActive}
              >
                {item.icon}
                <span className="ex-tool-key">{item.shortcut}</span>
              </button>

              {/* Insert Image Mini Popover */}
              {item.id === 'image' && imageMenuOpen && (
                <div className="ex-dropdown-card ex-tool-popover" role="menu">
                  <button
                    id="board-insert-local-img-btn"
                    type="button"
                    className="ex-menu-item"
                    onClick={() => {
                      setImageMenuOpen(false);
                      imageUploadInputRef.current?.click();
                    }}
                  >
                    <Upload size={14} />
                    <span>Upload image…</span>
                  </button>
                  <button
                    id="board-insert-stock-img-btn"
                    type="button"
                    className="ex-menu-item"
                    onClick={() => {
                      setImageMenuOpen(false);
                      setStockPickerOpen(true);
                    }}
                  >
                    <Sparkles size={14} />
                    <span>Stock photos…</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <div className="ex-tool-sep" />

        {/* More Tools (Frames, Sticky Notes, Vector Freedraw, Text Presets) */}
        <div className="ex-tool-slot">
          <button
            id="board-tool-more"
            type="button"
            className={`ex-tool-btn ${
              moreToolsOpen || activeTool === 'frame' || activeTool === 'freedraw'
                ? 'active'
                : ''
            }`}
            onClick={() => {
              setMoreToolsOpen((v) => !v);
              setImageMenuOpen(false);
              setMainMenuOpen(false);
              setShareMenuOpen(false);
            }}
            title="More tools (Frames, Sticky Notes, Text Presets)"
            aria-label="More tools"
            aria-expanded={moreToolsOpen}
          >
            <MoreHorizontal size={16} />
          </button>

          {moreToolsOpen && (
            <div id="board-more-tools-menu" className="ex-dropdown-card ex-tool-popover right" role="menu">
              <button
                id="board-tool-frame"
                type="button"
                className={`ex-menu-item ${activeTool === 'frame' ? 'active' : ''}`}
                onClick={() => selectBoardTool('frame')}
              >
                <Frame size={14} />
                <span>Frame (Slide)</span>
                <kbd className="ex-menu-kbd">F</kbd>
              </button>
              <button
                id="board-tool-sticky"
                type="button"
                className="ex-menu-item"
                onClick={handleInsertStickyNote}
              >
                <StickyNote size={14} />
                <span>Sticky note</span>
              </button>
              <button
                id="board-tool-vector-pencil"
                type="button"
                className={`ex-menu-item ${!paintModeActive && activeTool === 'freedraw' ? 'active' : ''}`}
                onClick={() => selectBoardTool('freedraw')}
              >
                <Pencil size={14} />
                <span>Vector pencil</span>
              </button>
              <div className="ex-menu-sep" />
              <button
                id="board-tool-text-presets"
                type="button"
                className="ex-menu-item"
                onClick={() => {
                  setMoreToolsOpen(false);
                  setTextPanelOpen((v) => !v);
                }}
              >
                <Type size={14} />
                <span>Text presets (105)</span>
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* Compact Floating Brush Bar (shown ONLY when Draw/Brush mode is active) */}
      {paintModeActive && (
        <div
          id="board-active-brush-bar"
          className="ex-brush-subbar"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            id="board-open-brush-library-btn"
            type="button"
            className={`ex-brush-lib-trigger ${brushLibraryOpen ? 'active' : ''}`}
            onClick={() => setBrushLibraryOpen((v) => !v)}
          >
            <Paintbrush size={13} />
            <span>{activeBrush.name}</span>
            <span className="ex-brush-lib-pill">Library</span>
          </button>
          <div className="ex-tool-sep" />
          <button
            type="button"
            className={`ex-brush-mode-btn ${paintToolMode === 'brush' ? 'active' : ''}`}
            onClick={() => handleSelectPaintSubtool('brush')}
            title="Paint Brush"
          >
            Brush
          </button>
          <button
            type="button"
            className={`ex-brush-mode-btn ${paintToolMode === 'smudge' ? 'active' : ''}`}
            onClick={() => handleSelectPaintSubtool('smudge')}
            title="Smudge Blend"
          >
            Smudge
          </button>
          <button
            type="button"
            className={`ex-brush-mode-btn ${paintToolMode === 'eraser' ? 'active' : ''}`}
            onClick={() => handleSelectPaintSubtool('eraser')}
            title="Brush Eraser"
          >
            Erase
          </button>
          <label className="ex-brush-color-chip" title={`Brush color ${brushColor}`}>
            <span style={{ backgroundColor: brushColor }} />
            <input
              type="color"
              value={brushColor}
              onChange={(e) => setBrushColor(e.target.value)}
              aria-label="Brush color"
            />
          </label>
        </div>
      )}

      {/* ====================================================================
          TOP-RIGHT: Share + Library Controls
          ==================================================================== */}
      <div className="ex-corner-top-right" onPointerDown={(e) => e.stopPropagation()}>
        <div className="ex-anchor">
          <button
            id="board-share-btn"
            type="button"
            className="ex-share-btn"
            disabled={!excalidrawAPI || handoffBusy}
            onClick={() => {
              setShareMenuOpen((v) => !v);
              setMainMenuOpen(false);
              setMoreToolsOpen(false);
              setImageMenuOpen(false);
            }}
            aria-expanded={shareMenuOpen}
          >
            <Share2 size={14} />
            <span>Share</span>
          </button>

          {shareMenuOpen && (
            <div id="board-share-menu" className="ex-dropdown-card ex-menu-right" role="menu">
              <div className="ex-menu-section-label">Share &amp; Export</div>
              <button
                type="button"
                className="ex-menu-item"
                onClick={() => void handleCopyShareLink()}
              >
                <Link2 size={14} />
                <span>Copy board link</span>
              </button>
              <button
                id="board-share-export-png"
                type="button"
                className="ex-menu-item"
                onClick={() => void handleExportPng()}
              >
                <Download size={14} />
                <span>Export PNG image</span>
              </button>
              <button
                id="board-share-export-svg"
                type="button"
                className="ex-menu-item"
                onClick={() => void handleExportSvg()}
              >
                <FileCode2 size={14} />
                <span>Export SVG vector</span>
              </button>
              <button
                type="button"
                className="ex-menu-item"
                onClick={handleSaveBoardFile}
              >
                <Save size={14} />
                <span>Save .excalidraw file</span>
              </button>
              <div className="ex-menu-sep" />
              <div className="ex-menu-section-label">Send to Studio</div>
              <button
                type="button"
                className="ex-menu-item"
                onClick={() => void handleHandoff('canvas')}
              >
                <LayoutTemplate size={14} />
                <span>Open in Design</span>
              </button>
              <button
                type="button"
                className="ex-menu-item"
                onClick={() => void handleHandoff('photo')}
              >
                <ImageIcon size={14} />
                <span>Touch up in Photo</span>
              </button>
              <button
                type="button"
                className="ex-menu-item"
                onClick={() => void handleHandoff('cut')}
              >
                <Film size={14} />
                <span>Send to Cut</span>
              </button>
              <button
                type="button"
                className="ex-menu-item"
                onClick={() => void handleHandoff('drive')}
              >
                <HardDrive size={14} />
                <span>Save to Drive</span>
              </button>
            </div>
          )}
        </div>

        <button
          id="board-library-toggle-btn"
          type="button"
          className={`ex-library-toggle-btn ${libraryOpen ? 'active' : ''}`}
          onClick={() => {
            setLibraryOpen((v) => !v);
            closeAllMenus();
          }}
          aria-expanded={libraryOpen}
          title="Toggle shape & diagram library"
        >
          <BookOpen size={15} />
          <span>Library</span>
        </button>
      </div>

      {/* ====================================================================
          LEFT CONTEXTUAL PANEL (Hidden when idle; Brush Sliders when Drawing)
          ==================================================================== */}
      {paintModeActive ? (
        <BoardSideSliders
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          brushColor={brushColor}
          eyedropperActive={paintToolMode === 'eyedropper'}
          canUndo={paintCanUndo || elementCount > 0}
          canRedo={paintCanRedo || elementCount > 0}
          onChangeSize={setBrushSize}
          onChangeOpacity={setBrushOpacity}
          onChangeColor={(hex) => {
            setBrushColor(hex);
            if (paintToolMode === 'eyedropper') {
              setPaintToolMode(lastNonEyedropperTool);
            }
          }}
          onToggleEyedropper={handleToggleEyedropper}
          onUndo={handleUnifiedUndo}
          onRedo={handleUnifiedRedo}
        />
      ) : (
        <BoardPropertiesPanel
          visible={showPropertiesPanel}
          activeTool={activeTool}
          selectedCount={selectedIds.length}
          hasSelectedText={hasSelectedText}
          canGroup={canGroup}
          canUngroup={canUngroup}
          styleState={styleState}
          onUpdateStyle={handleUpdateStyle}
          onLayerOrder={handleLayerOrder}
          onDuplicate={handleDuplicateSelected}
          onDelete={handleDeleteSelected}
          onGroup={handleGroupSelected}
          onUngroup={handleUngroupSelected}
        />
      )}

      {/* Procreate-Style Brush Library Popover */}
      <BrushLibraryPopover
        open={brushLibraryOpen}
        activeTool={paintToolMode}
        brushes={allBrushes}
        selectedBrushId={selectedBrushId}
        onSelectBrush={handleSelectBrushPreset}
        onCreateCustomBrush={handleCreateCustomBrush}
        onDeleteCustomBrush={handleDeleteCustomBrush}
        onClose={() => setBrushLibraryOpen(false)}
      />

      {/* Optional Text Presets Floating Drawer */}
      {textPanelOpen && (
        <aside
          id="board-text-presets-drawer"
          className="ex-text-presets-drawer"
          aria-label="Text Presets"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="ex-library-head">
            <div className="ex-library-title">
              <Type size={15} />
              <span>Text Presets (105)</span>
            </div>
            <button
              type="button"
              className="ex-icon-sm"
              onClick={() => setTextPanelOpen(false)}
              aria-label="Close text presets"
            >
              <X size={15} />
            </button>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <TextPresetsPanel
              surface={isBoardDark ? 'dark' : 'light'}
              addButtonLabel="Add a text box"
              onAddTextBox={() => handleInsertBoardTextPreset()}
              onSelectPreset={(preset) => handleInsertBoardTextPreset(preset)}
            />
          </div>
        </aside>
      )}

      {/* ====================================================================
          RIGHT DRAWER: Reusable Shape & Diagram Library
          ==================================================================== */}
      <BoardLibraryDrawer
        open={libraryOpen}
        builtinBlocks={builtinBlocks}
        customBlocks={customBlocks}
        selectedCount={selectedIds.length}
        addedPackIds={addedPackIds}
        addingPackId={addingPackId}
        onAddExcalidrawPack={handleAddExcalidrawPack}
        onInsertBlock={handleInsertLibraryBlock}
        onSaveSelectionToLibrary={handleSaveSelectionToLibrary}
        onDeleteCustomBlock={handleDeleteCustomBlock}
        onClose={() => setLibraryOpen(false)}
      />

      {/* ====================================================================
          BOTTOM-LEFT: Zoom Pill + Undo / Redo Pill
          ==================================================================== */}
      <div className="ex-corner-bottom-left" onPointerDown={(e) => e.stopPropagation()}>
        <div className="ex-pill-group" aria-label="Zoom controls">
          <button
            id="board-zoom-out-btn"
            type="button"
            className="ex-pill-btn"
            onClick={() => applyZoom((zoomPercent / 100) / 1.15)}
            title="Zoom out"
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            id="board-zoom-reset-btn"
            type="button"
            className="ex-pill-zoom-readout"
            onClick={() => applyZoom(1)}
            title="Reset zoom to 100% (Ctrl+0)"
          >
            {zoomPercent}%
          </button>
          <button
            id="board-zoom-in-btn"
            type="button"
            className="ex-pill-btn"
            onClick={() => applyZoom((zoomPercent / 100) * 1.15)}
            title="Zoom in"
            aria-label="Zoom in"
          >
            +
          </button>
        </div>

        <div className="ex-pill-group" aria-label="History controls">
          <button
            id="board-undo-btn"
            type="button"
            className="ex-pill-btn"
            onClick={handleUnifiedUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={15} />
          </button>
          <button
            id="board-redo-btn"
            type="button"
            className="ex-pill-btn"
            onClick={handleUnifiedRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={15} />
          </button>
        </div>
      </div>

      {/* ====================================================================
          BOTTOM-RIGHT: Help / Keyboard Shortcuts (?)
          ==================================================================== */}
      <div className="ex-corner-bottom-right" onPointerDown={(e) => e.stopPropagation()}>
        <button
          id="board-help-btn"
          type="button"
          className={`ex-surface-btn ${shortcutsOpen ? 'active' : ''}`}
          onClick={() => setShortcutsOpen((v) => !v)}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <HelpCircle size={17} />
        </button>
      </div>

      {/* Modals */}
      <BoardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <LazyStockPhotoPicker
        variant="modal"
        open={stockPickerOpen}
        onClose={() => setStockPickerOpen(false)}
        onSelectPhoto={handleSelectStockPhoto}
        title="Insert Stock Photo"
        subtitle="Drops neatly centered inside your current Board viewport"
      />

      {toast && (
        <div className="ex-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
