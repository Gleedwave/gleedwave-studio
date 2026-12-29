import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Excalidraw,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  RotateCcw,
  Plus,
  LayoutGrid,
  FileCode2,
  FileJson,
  LayoutTemplate,
  Image as ImageIcon,
  Film,
  HardDrive,
  Upload,
  Type,
  X,
  MousePointer2,
  StickyNote,
  Pencil,
  ArrowUpRight,
  Mic,
  Video,
  MonitorUp,
  MoreHorizontal,
  HelpCircle,
  LogOut,
  Users,
  MessageSquare,
  ZoomIn,
  ZoomOut,
  Grid3X3,
  Undo2,
  Redo2,
  Share2,
  Sun,
  Moon,
  Paintbrush,
  Hand,
  Eraser,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { updateStudioPrefs } from '../utils/studioTheme';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetsPanel } from '../components/TextPresetsPanel';
import {
  getPresetPlainText,
  getPresetPrimaryLine,
  type TextPreset,
} from '../lib/textPresets';
import { fetchStockPhotoAsDataUrl, type StockPhoto } from '../lib/stockPhotos';
import { useStudioProject } from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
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
import '../board/boardBrush.css';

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
}

const DEFAULT_BOARD_STATE: BoardProjectState = {
  elements: [],
  viewBackgroundColor: '#ffffff',
};

const BOARD_UI_OPTIONS = {
  canvasActions: {
    loadScene: true,
    export: { saveFileToDisk: true },
    saveAsImage: true,
    changeViewBackgroundColor: true,
    clearCanvas: true,
  },
};

type BoardTemplateId = 'architecture' | 'userflow' | 'mindmap' | 'wireframe';

function buildBoardTemplateSkeletons(
  templateId: BoardTemplateId,
  primary: string,
  accent: string,
  secondary: string,
  brandName: string,
) {
  const stroke = primary || '#2563eb';
  const strokeAlt = secondary || '#0f172a';
  const accentStroke = accent || '#0ea5e9';
  const softFill = '#eff6ff';
  const softAccent = '#f0f9ff';
  const softNeutral = '#f8fafc';

  if (templateId === 'architecture') {
    return [
      {
        type: 'rectangle',
        x: 60,
        y: 120,
        width: 190,
        height: 92,
        strokeColor: stroke,
        backgroundColor: softFill,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: `${brandName}\nWeb Client` },
      },
      {
        type: 'arrow',
        x: 258,
        y: 166,
        width: 96,
        height: 0,
        strokeColor: strokeAlt,
      },
      {
        type: 'rectangle',
        x: 364,
        y: 120,
        width: 200,
        height: 92,
        strokeColor: accentStroke,
        backgroundColor: softAccent,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Edge Worker\n& COEP Headers' },
      },
      {
        type: 'arrow',
        x: 572,
        y: 145,
        width: 96,
        height: -40,
        strokeColor: strokeAlt,
      },
      {
        type: 'arrow',
        x: 572,
        y: 188,
        width: 96,
        height: 45,
        strokeColor: strokeAlt,
      },
      {
        type: 'rectangle',
        x: 678,
        y: 65,
        width: 200,
        height: 82,
        strokeColor: stroke,
        backgroundColor: softNeutral,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Local WASM Engine\n(FFmpeg / WebGL)' },
      },
      {
        type: 'rectangle',
        x: 678,
        y: 190,
        width: 200,
        height: 82,
        strokeColor: strokeAlt,
        backgroundColor: softNeutral,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'IndexedDB & R2\nDrive Sync' },
      },
    ];
  }

  if (templateId === 'userflow') {
    return [
      {
        type: 'ellipse',
        x: 60,
        y: 150,
        width: 150,
        height: 76,
        strokeColor: stroke,
        backgroundColor: softFill,
        fillStyle: 'solid',
        label: { text: 'Start Flow' },
      },
      {
        type: 'arrow',
        x: 218,
        y: 188,
        width: 82,
        height: 0,
        strokeColor: strokeAlt,
      },
      {
        type: 'rectangle',
        x: 308,
        y: 148,
        width: 175,
        height: 80,
        strokeColor: strokeAlt,
        backgroundColor: softNeutral,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Choose Asset\nor Template' },
      },
      {
        type: 'arrow',
        x: 492,
        y: 188,
        width: 80,
        height: 0,
        strokeColor: strokeAlt,
      },
      {
        type: 'diamond',
        x: 580,
        y: 128,
        width: 150,
        height: 120,
        strokeColor: accentStroke,
        backgroundColor: softAccent,
        fillStyle: 'solid',
        label: { text: 'Ready to\nPublish?' },
      },
      {
        type: 'arrow',
        x: 738,
        y: 188,
        width: 84,
        height: 0,
        strokeColor: stroke,
      },
      {
        type: 'rectangle',
        x: 830,
        y: 148,
        width: 170,
        height: 80,
        strokeColor: stroke,
        backgroundColor: softFill,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Export / Send\nto Studio App' },
      },
    ];
  }

  if (templateId === 'mindmap') {
    return [
      {
        type: 'ellipse',
        x: 340,
        y: 200,
        width: 210,
        height: 100,
        strokeColor: stroke,
        backgroundColor: softFill,
        fillStyle: 'solid',
        label: { text: `${brandName}\nCampaign Hub` },
      },
      {
        type: 'rectangle',
        x: 70,
        y: 70,
        width: 180,
        height: 70,
        strokeColor: accentStroke,
        backgroundColor: softAccent,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Video Cut\n9:16 Reels' },
      },
      {
        type: 'rectangle',
        x: 640,
        y: 70,
        width: 180,
        height: 70,
        strokeColor: stroke,
        backgroundColor: softNeutral,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Design Posters\n& Thumbnails' },
      },
      {
        type: 'rectangle',
        x: 70,
        y: 350,
        width: 180,
        height: 70,
        strokeColor: strokeAlt,
        backgroundColor: softNeutral,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: '3D Stage\nHero Renders' },
      },
      {
        type: 'rectangle',
        x: 640,
        y: 350,
        width: 180,
        height: 70,
        strokeColor: accentStroke,
        backgroundColor: softAccent,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: 'Voiceover &\nSRT Captions' },
      },
      { type: 'arrow', x: 355, y: 212, width: -102, height: -72, strokeColor: strokeAlt },
      { type: 'arrow', x: 535, y: 212, width: 102, height: -72, strokeColor: strokeAlt },
      { type: 'arrow', x: 355, y: 288, width: -102, height: 68, strokeColor: strokeAlt },
      { type: 'arrow', x: 535, y: 288, width: 102, height: 68, strokeColor: strokeAlt },
    ];
  }

  // Wireframe layout
  return [
    {
      type: 'rectangle',
      x: 80,
      y: 40,
      width: 720,
      height: 460,
      strokeColor: strokeAlt,
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      roundness: { type: 3 },
    },
    {
      type: 'rectangle',
      x: 104,
      y: 62,
      width: 672,
      height: 48,
      strokeColor: stroke,
      backgroundColor: softFill,
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: `${brandName}  ·  Navigation Header` },
    },
    {
      type: 'rectangle',
      x: 104,
      y: 128,
      width: 672,
      height: 150,
      strokeColor: accentStroke,
      backgroundColor: softAccent,
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: 'Hero Headline + Interactive Visual' },
    },
    {
      type: 'rectangle',
      x: 104,
      y: 298,
      width: 212,
      height: 175,
      strokeColor: strokeAlt,
      backgroundColor: softNeutral,
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: 'Feature Card 01' },
    },
    {
      type: 'rectangle',
      x: 334,
      y: 298,
      width: 212,
      height: 175,
      strokeColor: strokeAlt,
      backgroundColor: softNeutral,
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: 'Feature Card 02' },
    },
    {
      type: 'rectangle',
      x: 564,
      y: 298,
      width: 212,
      height: 175,
      strokeColor: strokeAlt,
      backgroundColor: softNeutral,
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: 'Feature Card 03' },
    },
  ];
}

export default function BoardPage() {
  const navigate = useNavigate();
  const { prefs } = useStudioPrefs();
  const { activeKit } = useBrainStore();

  const [excalidrawAPI, setExcalidrawAPI] =
    useState<ExcalidrawImperativeAPI | null>(null);
  const [elementCount, setElementCount] = useState(0);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const loadedProjectIdRef = useRef<string | null>(null);
  const lastSceneSigRef = useRef<string>('');
  const lastCountRef = useRef<number>(0);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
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

  useEffect(() => {
    window.EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/';
  }, []);

  // Push hydrated scene elements into Excalidraw once per project switch
  useEffect(() => {
    if (!excalidrawAPI || !hydrated) return;
    if (loadedProjectIdRef.current === projectId) return;
    loadedProjectIdRef.current = projectId;
    const safeElements = Array.isArray(data.elements) ? data.elements : [];
    const bgColor =
      data.viewBackgroundColor ||
      (prefs.theme === 'dark' ? '#121212' : '#ffffff');
    lastCountRef.current = safeElements.length;
    lastSceneSigRef.current = `${safeElements.length}:${bgColor}`;
    excalidrawAPI.updateScene({
      elements: safeElements as unknown as Parameters<
        ExcalidrawImperativeAPI['updateScene']
      >[0]['elements'],
      appState: {
        viewBackgroundColor: bgColor,
      },
    });
  }, [excalidrawAPI, hydrated, projectId, data, prefs.theme]);

  const buildPngBlob = useCallback(async (): Promise<Blob | null> => {
    if (!excalidrawAPI) return null;
    const elements = excalidrawAPI
      .getSceneElements()
      .filter((el) => !el.isDeleted);
    if (elements.length === 0) {
      showToast('Draw or insert a diagram template before exporting.');
      return null;
    }
    const appState = excalidrawAPI.getAppState();
    const files = excalidrawAPI.getFiles();
    return exportToBlob({
      elements,
      appState: {
        ...appState,
        exportBackground: true,
        exportWithDarkMode: prefs.theme === 'dark',
      },
      files,
      mimeType: 'image/png',
      exportPadding: 24,
    });
  }, [excalidrawAPI, prefs.theme, showToast]);

  const handleExportPng = useCallback(async () => {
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
    showToast(`Exported ${slug}.png.`);
  }, [buildPngBlob, projectName, showToast]);

  const handleExportSvg = useCallback(async () => {
    if (!excalidrawAPI) return;
    const elements = excalidrawAPI
      .getSceneElements()
      .filter((el) => !el.isDeleted);
    if (elements.length === 0) {
      showToast('Draw or insert a diagram template before exporting SVG.');
      return;
    }
    const appState = excalidrawAPI.getAppState();
    const files = excalidrawAPI.getFiles();
    const svgEl = await exportToSvg({
      elements,
      appState: {
        ...appState,
        exportBackground: true,
        exportWithDarkMode: prefs.theme === 'dark',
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
    showToast(`Exported ${slug}.svg.`);
  }, [excalidrawAPI, prefs.theme, projectName, showToast]);

  const handleExportSceneJson = useCallback(() => {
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
    showToast(`Saved ${slug}.excalidraw scene file.`);
  }, [excalidrawAPI, projectName, showToast]);

  const handleInsertTemplate = useCallback(
    (templateId: BoardTemplateId, label: string) => {
      setTemplatesOpen(false);
      if (!excalidrawAPI) return;
      const skeletons = buildBoardTemplateSkeletons(
        templateId,
        activeKit.primaryColor,
        activeKit.accentColor,
        activeKit.secondaryColor,
        activeKit.name,
      );
      const converted = convertToExcalidrawElements(
        skeletons as Parameters<typeof convertToExcalidrawElements>[0],
      );
      const bg = excalidrawAPI.getAppState().viewBackgroundColor || '#ffffff';
      const sig =
        converted.map((e) => `${e.id}:${e.version}:${e.versionNonce}`).join('|') +
        `|${bg}`;
      lastSceneSigRef.current = sig;
      lastCountRef.current = converted.length;

      excalidrawAPI.updateScene({
        elements: converted,
      });
      excalidrawAPI.scrollToContent(converted, { fitToContent: true });
      setElementCount(converted.length);
      setData({
        elements: converted as unknown as readonly Record<string, unknown>[],
        viewBackgroundColor: bg,
      });
      setProjectName(`${label} Diagram`);
      showToast(`Inserted "${label}" template styled with ${activeKit.name}.`);
    },
    [excalidrawAPI, activeKit, setData, setProjectName, showToast],
  );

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
      const vpW = appState.width || 1000;
      const vpH = appState.height || 700;
      const centerX = -appState.scrollX + vpW / (2 * zoom);
      const centerY = -appState.scrollY + vpH / (2 * zoom);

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
      const nextElements = [...existing, newElement];
      excalidrawAPI.updateScene({
        elements: nextElements as unknown as Parameters<
          ExcalidrawImperativeAPI['updateScene']
        >[0]['elements'],
        appState: {
          selectedElementIds: { [elementId]: true },
        },
      });
      setElementCount(nextElements.filter((e) => !e.isDeleted).length);
      showToast(`Inserted "${label}" centered in viewport.`);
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
          img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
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

  const [textPanelOpen, setTextPanelOpen] = useState(false);

  const handleInsertBoardTextPreset = useCallback(
    (preset?: TextPreset) => {
      if (!excalidrawAPI) return;
      const appState = excalidrawAPI.getAppState();
      const zoom = appState.zoom?.value || 1;
      const cx = -appState.scrollX + (appState.width || 960) / (2 * zoom);
      const cy = -appState.scrollY + (appState.height || 640) / (2 * zoom);

      const primary = preset ? getPresetPrimaryLine(preset) : null;
      const textContent = preset ? getPresetPlainText(preset) : 'Double-click to edit text';
      const fontSize = primary ? Math.max(20, Math.min(52, Math.round(primary.fontSize * 0.7))) : 28;
      const strokeColor = primary?.color || '#1e293b';

      const skeleton = preset && primary?.backgroundColor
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
      showToast(preset ? `Added "${preset.name}" text preset` : 'Added text box');
    },
    [excalidrawAPI, showToast],
  );

  const handleHandoff = useCallback(
    async (target: 'canvas' | 'photo' | 'cut' | 'drive') => {
      setHandoffMenuOpen(false);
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
    [buildPngBlob, navigate, projectName, showToast],
  );

  const brushCanvasRef = useRef<BoardBrushCanvasHandle | null>(null);
  const [customBrushes, setCustomBrushes] = useState<BrushPreset[]>(() => loadCustomBrushes());
  const allBrushes = [...DEFAULT_BRUSH_PRESETS, ...customBrushes];
  const [paintModeActive, setPaintModeActive] = useState(false);
  const [paintToolMode, setPaintToolMode] = useState<PaintToolMode>('brush');
  const [lastNonEyedropperTool, setLastNonEyedropperTool] = useState<'brush' | 'smudge' | 'eraser'>('brush');
  const [brushLibraryOpen, setBrushLibraryOpen] = useState(false);

  const [brushIdByTool, setBrushIdByTool] = useState<Record<'brush' | 'smudge' | 'eraser', string>>({
    brush: 'sketch-6b',
    smudge: 'se-soft-blend',
    eraser: 'se-textured-eraser',
  });
  const [brushSize, setBrushSize] = useState(14);
  const [brushOpacity, setBrushOpacity] = useState(90);
  const [brushColor, setBrushColor] = useState('#1e293b');
  const [paintCanUndo, setPaintCanUndo] = useState(false);
  const [paintCanRedo, setPaintCanRedo] = useState(false);

  const effectiveToolKey: 'brush' | 'smudge' | 'eraser' =
    paintToolMode === 'eyedropper' ? lastNonEyedropperTool : paintToolMode;
  const selectedBrushId = brushIdByTool[effectiveToolKey];
  const activeBrush =
    allBrushes.find((b) => b.id === selectedBrushId) ?? DEFAULT_BRUSH_PRESETS[0];

  const handleSelectPaintTool = useCallback(
    (mode: 'brush' | 'smudge' | 'eraser') => {
      setTextPanelOpen(false);
      setHandoffMenuOpen(false);
      setTemplatesOpen(false);
      if (paintModeActive && paintToolMode === mode) {
        setBrushLibraryOpen((v) => !v);
        return;
      }
      setPaintModeActive(true);
      setPaintToolMode(mode);
      setLastNonEyedropperTool(mode);
      if (mode === 'brush') {
        setBrushLibraryOpen(true);
      } else {
        setBrushLibraryOpen(false);
      }
      const nextBrush =
        allBrushes.find((b) => b.id === brushIdByTool[mode]) ?? DEFAULT_BRUSH_PRESETS[0];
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

  const handleDeleteCustomBrush = useCallback(
    (id: string) => {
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
    },
    [],
  );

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

  const handleUnifiedUndo = useCallback(() => {
    if (brushCanvasRef.current?.undo()) return;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  }, []);

  const handleUnifiedRedo = useCallback(() => {
    if (brushCanvasRef.current?.redo()) return;
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true }),
    );
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && brushLibraryOpen) {
        setBrushLibraryOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && paintModeActive) {
        if (e.shiftKey) {
          if (brushCanvasRef.current?.redo()) e.preventDefault();
        } else if (brushCanvasRef.current?.undo()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [brushLibraryOpen, paintModeActive]);

  const handleReset = useCallback(() => {
    if (!excalidrawAPI) return;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    excalidrawAPI.resetScene();
    brushCanvasRef.current?.clear();
    setElementCount(0);
    setData(DEFAULT_BOARD_STATE);
  }, [excalidrawAPI, setData]);

  const handleNewBoard = useCallback(() => {
    loadedProjectIdRef.current = null;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    createNewProject(DEFAULT_BOARD_STATE, 'Untitled Board');
    excalidrawAPI?.resetScene();
    brushCanvasRef.current?.clear();
    setElementCount(0);
  }, [createNewProject, excalidrawAPI]);

  const handleExcalidrawChange = useCallback(
    (
      elements: readonly { id: string; version: number; versionNonce: number; isDeleted?: boolean }[],
      appState: { viewBackgroundColor?: string; scrollX?: number; scrollY?: number; zoom?: { value?: number } },
    ) => {
      brushCanvasRef.current?.syncViewport(
        appState.scrollX ?? 0,
        appState.scrollY ?? 0,
        appState.zoom?.value ?? 1,
      );
      const visible = elements.filter((el) => !el.isDeleted);
      if (visible.length !== lastCountRef.current) {
        lastCountRef.current = visible.length;
        setElementCount(visible.length);
      }
      if (loadedProjectIdRef.current !== projectId) return;
      const bg = appState.viewBackgroundColor || '#ffffff';
      const sig =
        visible.map((e) => `${e.id}:${e.version}:${e.versionNonce}`).join('|') +
        `|${bg}`;
      if (sig === lastSceneSigRef.current) return;
      lastSceneSigRef.current = sig;

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const snapshot = visible.slice();
      saveTimerRef.current = window.setTimeout(() => {
        setData({
          elements: snapshot as unknown as readonly Record<string, unknown>[],
          viewBackgroundColor: bg,
        });
      }, 280);
    },
    [projectId, setData],
  );

  const [activeBoardTool, setActiveBoardTool] = useState<'selection' | 'text' | 'rectangle' | 'freedraw' | 'arrow'>('selection');
  const [conferenceOpen, setConferenceOpen] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [boardNotes, setBoardNotes] = useState([
    { id: 'n1', author: 'Dingnoei', initials: 'DW', color: '#2563eb', role: 'Host', text: 'Mapped out the core user flow and export pipeline.' },
    { id: 'n2', author: 'Maya K.', initials: 'MK', color: '#7c5cff', role: 'Design', text: 'Added 105 Text Presets drawer for quick headers.' },
    { id: 'n3', author: 'Alex L.', initials: 'AL', color: '#10b981', role: 'Eng', text: 'Ready for review — feel free to drop sticky notes.' },
  ]);
  const [noteDraft, setNoteDraft] = useState('');
  const [boardDarkOverride, setBoardDarkOverride] = useState<boolean | null>(null);
  const isBoardDark = boardDarkOverride ?? false; // Bright airy dotted-grid default with Dark Mode toggle

  const handleSelectExcalidrawTool = (tool: 'selection' | 'text' | 'rectangle' | 'freedraw' | 'arrow') => {
    setPaintModeActive(false);
    setBrushLibraryOpen(false);
    setActiveBoardTool(tool);
    if (tool === 'text') {
      setTextPanelOpen((v) => !v);
    } else {
      setTextPanelOpen(false);
    }
    try {
      excalidrawAPI?.setActiveTool({ type: tool } as Parameters<ExcalidrawImperativeAPI['setActiveTool']>[0]);
    } catch {
      // Ignore if API not mounted yet
    }
  };

  return (
    <div className={`workspace-page board-v2-shell ${isBoardDark ? 'board-v2-dark' : 'board-v2-light'}`}>
      {/* Top Header: Logo badge, breadcrumb (> Board / Flowchart), collaborator avatar stack (+N), Share pill, overflow, help, exit */}
      <header className="board-v2-header" aria-label="Board Header">
        <div className="board-v2-head-left">
          <button
            type="button"
            className="board-v2-logo-badge"
            onClick={() => navigate('/')}
            title="Gleedwave Studio Home"
          >
            <GleedwaveEmblem size={20} />
          </button>
          <span className="board-v2-breadcrumb">
            <span className="board-v2-crumb-sep">&gt;</span>
            <span>Board / Flowchart</span>
            <span className="board-v2-crumb-sep">/</span>
          </span>
          <input
            type="text"
            className="board-v2-title-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Board Name"
            placeholder="Untitled Flowchart"
          />
          <span className="board-v2-count-pill mono">{elementCount} items · {saveStatus === 'saving' ? 'Saving…' : 'Saved'}</span>
        </div>

        <div className="board-v2-head-right">
          {/* Procreate-Style Paint Tools: Brush, Smudge, Eraser & Active Color */}
          <div className="board-v2-procreate-tools" role="toolbar" aria-label="Brush Tools">
            <button
              id="board-procreate-brush-btn"
              type="button"
              className={`board-v2-procreate-btn ${paintModeActive && paintToolMode === 'brush' ? 'active' : ''}`}
              onClick={() => handleSelectPaintTool('brush')}
              title={`Brush Library (${activeBrush.name})`}
              aria-expanded={brushLibraryOpen && paintToolMode === 'brush'}
            >
              <Paintbrush size={14} />
            </button>
            <button
              id="board-procreate-smudge-btn"
              type="button"
              className={`board-v2-procreate-btn ${paintModeActive && paintToolMode === 'smudge' ? 'active' : ''}`}
              onClick={() => handleSelectPaintTool('smudge')}
              title="Smudge Tool (click again for Brush Library)"
              aria-expanded={brushLibraryOpen && paintToolMode === 'smudge'}
            >
              <Hand size={14} />
            </button>
            <button
              id="board-procreate-eraser-btn"
              type="button"
              className={`board-v2-procreate-btn ${paintModeActive && paintToolMode === 'eraser' ? 'active' : ''}`}
              onClick={() => handleSelectPaintTool('eraser')}
              title="Eraser Tool (click again for Brush Library)"
              aria-expanded={brushLibraryOpen && paintToolMode === 'eraser'}
            >
              <Eraser size={14} />
            </button>
            <label
              id="board-procreate-color-btn"
              className="board-v2-color-dot-btn"
              style={{ background: brushColor }}
              title={`Brush Color (${brushColor})`}
            >
              <input
                type="color"
                className="board-v2-color-dot-input"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
                aria-label="Pick brush color"
              />
            </label>
          </div>

          {/* Collaborator Avatar Stack (+N) */}
          <div className="board-v2-avatar-stack" title="Active Collaborators">
            <span className="board-v2-avatar" style={{ background: '#2563eb' }}>DW</span>
            <span className="board-v2-avatar" style={{ background: '#7c5cff' }}>MK</span>
            <span className="board-v2-avatar" style={{ background: '#10b981' }}>AL</span>
            <span className="board-v2-avatar more">+2</span>
          </div>

          {/* Share Pill Button (Handoff & Export) */}
          <div className="studio-handoff-anchor">
            <button
              id="board-handoff-menu-btn"
              type="button"
              className="board-v2-share-pill"
              disabled={!excalidrawAPI || handoffBusy}
              onClick={() => {
                setHandoffMenuOpen((v) => !v);
                setTemplatesOpen(false);
              }}
              aria-expanded={handoffMenuOpen}
            >
              <Share2 size={13} />
              <span>Share</span>
            </button>
            {handoffMenuOpen && (
              <div className="studio-handoff-menu" role="menu">
                <div className="studio-handoff-head">Export &amp; Cross-App Handoff</div>
                <button
                  id="board-export-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleExportPng()}
                >
                  <ImageIcon size={14} />
                  <span>
                    <strong>Export PNG</strong>
                    <small>Download crisp high-DPI diagram PNG</small>
                  </span>
                </button>
                <button
                  id="board-export-svg-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleExportSvg()}
                >
                  <FileCode2 size={14} />
                  <span>
                    <strong>Export SVG</strong>
                    <small>Scalable vector diagram</small>
                  </span>
                </button>
                <button
                  id="board-export-json-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={handleExportSceneJson}
                >
                  <FileJson size={14} />
                  <span>
                    <strong>Save .excalidraw</strong>
                    <small>Editable scene JSON</small>
                  </span>
                </button>
                <div className="studio-handoff-sep" />
                <button
                  id="board-send-canvas-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleHandoff('canvas')}
                >
                  <LayoutTemplate size={14} />
                  <span>
                    <strong>Send PNG to Design</strong>
                    <small>Drop diagram into a slide or poster</small>
                  </span>
                </button>
                <button
                  id="board-send-photo-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleHandoff('photo')}
                >
                  <ImageIcon size={14} />
                  <span>
                    <strong>Touch Up in Photo</strong>
                    <small>Add filters or brand watermark</small>
                  </span>
                </button>
                <button
                  id="board-send-cut-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleHandoff('cut')}
                >
                  <Film size={14} />
                  <span>
                    <strong>Send to Cut</strong>
                    <small>Use diagram as a video explainer slide</small>
                  </span>
                </button>
                <button
                  id="board-save-drive-btn"
                  type="button"
                  className="studio-handoff-item"
                  onClick={() => void handleHandoff('drive')}
                >
                  <HardDrive size={14} />
                  <span>
                    <strong>Save to Drive</strong>
                    <small>Upload PNG to drive.gleedwave.ai</small>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Overflow / Templates Menu */}
          <div className="studio-handoff-anchor">
            <button
              id="board-templates-btn"
              type="button"
              className="board-v2-icon-btn"
              onClick={() => {
                setTemplatesOpen((v) => !v);
                setHandoffMenuOpen(false);
              }}
              title="Diagram Templates & Board Actions"
              aria-expanded={templatesOpen}
            >
              <MoreHorizontal size={15} />
            </button>
            {templatesOpen && (
              <div className="studio-handoff-menu" role="menu">
                <div className="studio-handoff-head">Starter Diagrams ({activeKit.name})</div>
                {(
                  [
                    ['architecture', 'System Architecture', 'Client → Edge → Native Engine'],
                    ['userflow', 'User Flow', 'Start → Action → Decision → Export'],
                    ['mindmap', 'Campaign Mindmap', 'Central hub + 4 Studio channels'],
                    ['wireframe', 'UI Wireframe', 'Nav, Hero & 3-column card grid'],
                  ] as const
                ).map(([id, label, desc]) => (
                  <button
                    key={id}
                    id={`board-tpl-${id}`}
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => handleInsertTemplate(id, label)}
                  >
                    <LayoutGrid size={14} />
                    <span>
                      <strong>{label}</strong>
                      <small>{desc}</small>
                    </span>
                  </button>
                ))}
                <div className="studio-handoff-sep" />
                <button type="button" className="studio-handoff-item" onClick={handleNewBoard}>
                  <Plus size={14} />
                  <span><strong>New Board</strong></span>
                </button>
                <button type="button" className="studio-handoff-item" onClick={handleReset}>
                  <RotateCcw size={14} />
                  <span><strong>Clear Canvas</strong></span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`board-v2-icon-btn ${conferenceOpen ? 'active' : ''}`}
            onClick={() => setConferenceOpen((v) => !v)}
            title="Toggle Conference & Comments Sidebar"
          >
            <MessageSquare size={15} />
          </button>

          <button
            type="button"
            className="board-v2-icon-btn"
            onClick={() => {
              const nextDark = !isBoardDark;
              setBoardDarkOverride(nextDark);
              updateStudioPrefs({ theme: nextDark ? 'dark' : 'light' });
            }}
            title={`Switch to ${isBoardDark ? 'Light' : 'Dark'} Board`}
          >
            {isBoardDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="board-v2-icon-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('gleedwave:open-help'))}
            title="Help & Shortcuts"
          >
            <HelpCircle size={15} />
          </button>

          <button
            type="button"
            className="board-v2-icon-btn"
            onClick={() => navigate('/')}
            title="Exit to Studio Home"
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      <div className="board-container board-v2-canvas-wrap">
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

        {/* Procreate-Style Left-Edge Floating Vertical Sliders (Size, Eyedropper, Opacity, Undo/Redo) */}
        <BoardSideSliders
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          brushColor={brushColor}
          eyedropperActive={paintModeActive && paintToolMode === 'eyedropper'}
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

        {/* Left Floating Vertical Tool Pill */}
        <aside className="board-v2-floating-pill" aria-label="Board Tools">
          <button
            type="button"
            className={`board-v2-pill-btn ${!paintModeActive && activeBoardTool === 'selection' && !textPanelOpen ? 'active' : ''}`}
            onClick={() => handleSelectExcalidrawTool('selection')}
            title="Select (V)"
          >
            <MousePointer2 size={16} />
          </button>
          <button
            id="board-text-presets-btn"
            type="button"
            className={`board-v2-pill-btn ${textPanelOpen ? 'active' : ''}`}
            onClick={() => handleSelectExcalidrawTool('text')}
            title="Text & 105 Styled Text Presets"
            aria-expanded={textPanelOpen}
          >
            <Type size={16} />
          </button>
          <button
            type="button"
            className={`board-v2-pill-btn ${!paintModeActive && activeBoardTool === 'rectangle' ? 'active' : ''}`}
            onClick={() => handleSelectExcalidrawTool('rectangle')}
            title="Sticky Note / Shapes"
          >
            <StickyNote size={16} />
          </button>
          <button
            type="button"
            className={`board-v2-pill-btn ${!paintModeActive && activeBoardTool === 'freedraw' ? 'active' : ''}`}
            onClick={() => handleSelectExcalidrawTool('freedraw')}
            title="Freehand Draw"
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            className={`board-v2-pill-btn ${!paintModeActive && activeBoardTool === 'arrow' ? 'active' : ''}`}
            onClick={() => handleSelectExcalidrawTool('arrow')}
            title="Connector / Arrow"
          >
            <ArrowUpRight size={16} />
          </button>
          <div className="board-v2-pill-sep" />
          <button
            id="board-insert-photo-btn"
            type="button"
            className="board-v2-pill-btn"
            disabled={!excalidrawAPI}
            onClick={() => setStockPickerOpen(true)}
            title="Insert Stock Photo"
          >
            <ImageIcon size={16} />
          </button>
          <button
            id="board-upload-image-btn"
            type="button"
            className="board-v2-pill-btn"
            disabled={!excalidrawAPI}
            onClick={() => imageUploadInputRef.current?.click()}
            title="Upload Local Image"
          >
            <Upload size={16} />
          </button>
        </aside>

        {/* Bottom-Left Floating Control Bars (Media/Collab + Zoom/Grid/Undo/Redo) */}
        <div className="board-v2-bottom-left" aria-label="Collaboration and Canvas Controls">
          <div className="board-v2-float-bar">
            <button
              type="button"
              className={`board-v2-bar-btn ${micOn ? 'active' : ''}`}
              onClick={() => setMicOn((v) => !v)}
              title={micOn ? 'Mute Microphone' : 'Unmute Microphone'}
            >
              <Mic size={14} />
            </button>
            <button
              type="button"
              className={`board-v2-bar-btn ${camOn ? 'active' : ''}`}
              onClick={() => setCamOn((v) => !v)}
              title={camOn ? 'Turn Camera Off' : 'Turn Camera On'}
            >
              <Video size={14} />
            </button>
            <button
              type="button"
              className={`board-v2-bar-btn ${screenOn ? 'active' : ''}`}
              onClick={() => setScreenOn((v) => !v)}
              title={screenOn ? 'Stop Screen Share' : 'Share Screen'}
            >
              <MonitorUp size={14} />
            </button>
          </div>
          <div className="board-v2-float-bar">
            <button
              type="button"
              className="board-v2-bar-btn"
              onClick={() => {
                const appState = excalidrawAPI?.getAppState();
                const z = Math.max(0.2, (appState?.zoom?.value ?? 1) * 0.85);
                excalidrawAPI?.updateScene({ appState: { zoom: { value: z as never } } });
                brushCanvasRef.current?.syncViewport(appState?.scrollX ?? 0, appState?.scrollY ?? 0, z);
              }}
              title="Zoom Out"
            >
              <ZoomOut size={14} />
            </button>
            <button
              type="button"
              className="board-v2-bar-btn"
              onClick={() => {
                const appState = excalidrawAPI?.getAppState();
                const z = Math.min(4, (appState?.zoom?.value ?? 1) * 1.15);
                excalidrawAPI?.updateScene({ appState: { zoom: { value: z as never } } });
                brushCanvasRef.current?.syncViewport(appState?.scrollX ?? 0, appState?.scrollY ?? 0, z);
              }}
              title="Zoom In"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="board-v2-bar-btn"
              onClick={() => {
                const cur = excalidrawAPI?.getAppState()?.gridSize ?? null;
                excalidrawAPI?.updateScene({ appState: { gridSize: cur ? null : 20 } as never });
              }}
              title="Toggle Dotted Grid"
            >
              <Grid3X3 size={14} />
            </button>
            <button
              type="button"
              className="board-v2-bar-btn"
              onClick={handleUnifiedUndo}
              title="Undo"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className="board-v2-bar-btn"
              onClick={handleUnifiedRedo}
              title="Redo"
            >
              <Redo2 size={14} />
            </button>
          </div>
        </div>

        {/* Shared 105 Text Presets Drawer */}
        {textPanelOpen && (
          <aside
            id="board-text-presets-drawer"
            aria-label="Board text presets"
            className="board-v2-text-drawer"
          >
            <div className="board-v2-drawer-head">
              <span>Text Presets (105)</span>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={() => setTextPanelOpen(false)}
                aria-label="Close text presets"
              >
                <X size={14} />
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

        <div className="board-v2-excalidraw-host">
          <Excalidraw
            excalidrawAPI={setExcalidrawAPI}
            theme={isBoardDark ? 'dark' : 'light'}
            onChange={handleExcalidrawChange}
            UIOptions={BOARD_UI_OPTIONS}
          />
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
        </div>

        {/* Right Collapsible Conference / Comments Sidebar */}
        {conferenceOpen && (
          <aside className="board-v2-conference" aria-label="Conference and Comments">
            <div className="board-v2-conf-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Users size={15} />
                <strong>Conference</strong>
                <span className="board-v2-conf-badge">{boardNotes.length}</span>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={() => setConferenceOpen(false)}
                aria-label="Collapse Conference Sidebar"
              >
                <X size={14} />
              </button>
            </div>
            <div className="board-v2-conf-chips">
              {boardNotes.map((n) => (
                <span key={n.id} className="board-v2-conf-chip">
                  <span className="board-v2-chip-dot" style={{ background: n.color }}>{n.initials}</span>
                  <span>{n.author}</span>
                </span>
              ))}
            </div>
            <div className="board-v2-conf-cards">
              {boardNotes.map((n) => (
                <div key={n.id} className="board-v2-note-card">
                  <div className="board-v2-note-head">
                    <span className="board-v2-avatar sm" style={{ background: n.color }}>{n.initials}</span>
                    <strong>{n.author}</strong>
                    <span className="board-v2-note-role">{n.role}</span>
                  </div>
                  <p>{n.text}</p>
                </div>
              ))}
            </div>
            <form
              className="board-v2-conf-form"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = noteDraft.trim();
                if (!trimmed) return;
                setBoardNotes((prev) => [
                  ...prev,
                  {
                    id: `n-${Date.now()}`,
                    author: prefs.displayName || 'You',
                    initials: (prefs.displayName || 'YO').slice(0, 2).toUpperCase(),
                    color: '#2563eb',
                    role: 'Now',
                    text: trimmed,
                  },
                ]);
                setNoteDraft('');
              }}
            >
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Add a board comment…"
                aria-label="Add board comment"
              />
              <button type="submit">Post</button>
            </form>
          </aside>
        )}
      </div>

      <LazyStockPhotoPicker
        variant="modal"
        open={stockPickerOpen}
        onClose={() => setStockPickerOpen(false)}
        onSelectPhoto={handleSelectStockPhoto}
        title="Insert Stock Photo"
        subtitle="Drops neatly centered inside your current Board viewport"
      />

      {toast && (
        <div className="studio-handoff-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
