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
  ChevronDown,
  FileCode2,
  FileJson,
  Send,
  LayoutTemplate,
  Image as ImageIcon,
  Film,
  HardDrive,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetsPanel } from '../components/TextPresetsPanel';
import type { TextStylePreset } from '../lib/textPresets';
import { fetchStockPhotoAsDataUrl, type StockPhoto } from '../lib/stockPhotos';
import { FontPicker, type FontSelectionMeta } from '../components/FontPicker';
import { FONT_SCRIPT_FILTERS } from '../lib/multilingualFonts';
import { useStudioProject } from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { useBrainStore } from '../utils/brainStore';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import type { StudioHandoffState } from '../utils/studioRouter';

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
  const [textPresetsOpen, setTextPresetsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [boardFont, setBoardFont] = useState<string>(
    () => activeKit.fonts.body || '"Inter", system-ui, sans-serif',
  );
  const [boardFontMeta, setBoardFontMeta] = useState<FontSelectionMeta | undefined>(
    undefined,
  );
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

  const handleReset = useCallback(() => {
    if (!excalidrawAPI) return;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    excalidrawAPI.resetScene();
    setElementCount(0);
    setData(DEFAULT_BOARD_STATE);
  }, [excalidrawAPI, setData]);

  const handleNewBoard = useCallback(() => {
    loadedProjectIdRef.current = null;
    lastSceneSigRef.current = '';
    lastCountRef.current = 0;
    createNewProject(DEFAULT_BOARD_STATE, 'Untitled Board');
    excalidrawAPI?.resetScene();
    setElementCount(0);
  }, [createNewProject, excalidrawAPI]);

  const handleExcalidrawChange = useCallback(
    (
      elements: readonly { id: string; version: number; versionNonce: number; isDeleted?: boolean }[],
      appState: { viewBackgroundColor?: string },
    ) => {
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

  const handleInsertBoardText = useCallback(
    (overrideMeta?: FontSelectionMeta, label?: string) => {
      if (!excalidrawAPI) return;
      const meta = overrideMeta ?? boardFontMeta;
      const sampleEntry = meta?.script
        ? FONT_SCRIPT_FILTERS.find((s) => s.id === meta.script)
        : undefined;
      const text = sampleEntry?.sample ?? 'New Board Note';
      const existing = excalidrawAPI.getSceneElements().filter((el) => !el.isDeleted);
      const offset = (existing.length % 6) * 28;
      const skeleton = [
        {
          type: 'text',
          x: 120 + offset,
          y: 120 + offset,
          text,
          fontSize: 28,
          fontFamily: 2,
          textAlign: meta?.rtl ? 'right' : 'left',
          strokeColor: prefs.theme === 'dark' ? '#f8fafc' : '#0f172a',
        },
      ];
      const converted = convertToExcalidrawElements(
        skeleton as Parameters<typeof convertToExcalidrawElements>[0],
      );
      const next = [...existing, ...converted];
      const bg = excalidrawAPI.getAppState().viewBackgroundColor || '#ffffff';
      excalidrawAPI.updateScene({ elements: next });
      setElementCount(next.length);
      setData({
        elements: next as unknown as readonly Record<string, unknown>[],
        viewBackgroundColor: bg,
      });
      showToast(
        label ? `Loaded "${label}" & added text note.` : `Inserted "${text}" on board.`,
      );
    },
    [boardFontMeta, excalidrawAPI, prefs.theme, setData, showToast],
  );

  const handleInsertStyledTextPreset = useCallback(
    (preset: TextStylePreset) => {
      if (!excalidrawAPI) return;
      const existing = excalidrawAPI.getSceneElements().filter((el) => !el.isDeleted);
      const offset = (existing.length % 6) * 28;
      const appState = excalidrawAPI.getAppState();
      const baseX = Math.round(-(appState.scrollX ?? 0) + 220 + offset);
      const baseY = Math.round(-(appState.scrollY ?? 0) + 160 + offset);
      const isDark = prefs.theme === 'dark';
      const titleColor =
        preset.color.toLowerCase() === '#ffffff' && !isDark
          ? '#0f172a'
          : preset.color.toLowerCase() === '#0f172a' && isDark
            ? '#f8fafc'
            : preset.color;
      const fontFamily =
        preset.fontFamily.toLowerCase().includes('mono')
          ? 3
          : preset.fontFamily.toLowerCase().includes('caveat') ||
              preset.fontFamily.toLowerCase().includes('pacifico') ||
              preset.fontFamily.toLowerCase().includes('bangers') ||
              preset.fontFamily.toLowerCase().includes('permanent') ||
              preset.fontFamily.toLowerCase().includes('satisfy') ||
              preset.fontFamily.toLowerCase().includes('fredoka')
            ? 1
            : 2;
      const skeleton: Record<string, unknown>[] = [
        {
          type: 'text',
          x: baseX,
          y: baseY,
          text:
            preset.textTransform === 'uppercase'
              ? preset.title.toUpperCase()
              : preset.textTransform === 'lowercase'
                ? preset.title.toLowerCase()
                : preset.title,
          fontSize: Math.max(24, Math.min(48, Math.round(preset.fontSize * 0.56))),
          fontFamily,
          textAlign: 'center',
          strokeColor: titleColor,
        },
      ];
      if (preset.subtitle) {
        const subColor =
          (preset.subtitleColor ?? titleColor).toLowerCase() === '#ffffff' && !isDark
            ? '#475569'
            : preset.subtitleColor ?? titleColor;
        skeleton.push({
          type: 'text',
          x: baseX + 8,
          y: baseY + 56,
          text: preset.subtitle,
          fontSize: 18,
          fontFamily: 2,
          textAlign: 'center',
          strokeColor: subColor,
        });
      }
      const converted = convertToExcalidrawElements(
        skeleton as Parameters<typeof convertToExcalidrawElements>[0],
      );
      const next = [...existing, ...converted];
      const bg = appState.viewBackgroundColor || '#ffffff';
      excalidrawAPI.updateScene({ elements: next });
      setElementCount(next.length);
      setData({
        elements: next as unknown as readonly Record<string, unknown>[],
        viewBackgroundColor: bg,
      });
      showToast(`Added "${preset.name}" text preset to board.`);
    },
    [excalidrawAPI, prefs.theme, setData, showToast],
  );

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="board"
        toolLabel="Board"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        badge={<span className="chip mono">{elementCount} elements</span>}
        actions={
          <>
            <div className="board-font-toolbar-group">
              <FontPicker
                id="board-font-picker"
                compact
                value={boardFont}
                brandFonts={activeKit.fonts}
                ariaLabel="Board font family"
                onChange={(cssFamily, displayName, meta) => {
                  setBoardFont(cssFamily);
                  setBoardFontMeta(meta);
                  showToast(`Selected font "${displayName}".`);
                }}
              />
              <button
                id="board-insert-text-btn"
                type="button"
                className="btn btn-sm"
                disabled={!excalidrawAPI}
                onClick={() => handleInsertBoardText()}
                title="Insert text note onto board using active script"
              >
                + Text
              </button>
            </div>

            <div className="studio-handoff-anchor">
              <button
                id="board-templates-btn"
                type="button"
                className="btn btn-sm"
                disabled={!excalidrawAPI}
                onClick={() => {
                  setTemplatesOpen((v) => !v);
                  setHandoffMenuOpen(false);
                }}
                aria-expanded={templatesOpen}
              >
                <LayoutGrid size={14} /> Templates <ChevronDown size={12} />
              </button>
              {templatesOpen && (
                <div className="studio-handoff-menu align-left" role="menu">
                  <div className="studio-handoff-head">
                    Starter Diagrams ({activeKit.name})
                  </div>
                  {(
                    [
                      ['architecture', 'System Architecture', 'Client → Edge → Local WASM + R2'],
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
                </div>
              )}
            </div>

            <button
              id="board-export-svg-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => void handleExportSvg()}
              disabled={!excalidrawAPI}
              title="Export crisp vector SVG"
            >
              <FileCode2 size={14} /> SVG
            </button>
            <button
              id="board-export-json-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleExportSceneJson}
              disabled={!excalidrawAPI}
              title="Save .excalidraw scene JSON"
            >
              <FileJson size={14} /> .excalidraw
            </button>
            <button
              id="board-new-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleNewBoard}
            >
              <Plus size={14} /> New
            </button>
            <button
              id="board-reset-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleReset}
              disabled={!excalidrawAPI}
            >
              <RotateCcw size={14} /> Clear
            </button>

            <div className="studio-handoff-anchor">
              <button
                id="board-handoff-menu-btn"
                type="button"
                className="btn btn-sm"
                disabled={!excalidrawAPI || handoffBusy}
                onClick={() => {
                  setHandoffMenuOpen((v) => !v);
                  setTemplatesOpen(false);
                }}
                aria-expanded={handoffMenuOpen}
              >
                <Send size={13} /> Send to <ChevronDown size={12} />
              </button>
              {handoffMenuOpen && (
                <div className="studio-handoff-menu" role="menu">
                  <div className="studio-handoff-head">Cross-App Handoff</div>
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
                      <small>Add filters, vignette or brand watermark</small>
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
                  <div className="studio-handoff-sep" />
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
          </>
        }
        exportId="board-export-btn"
        exportLabel="Export PNG"
        onExport={() => void handleExportPng()}
        exportDisabled={!excalidrawAPI}
      />

      <div className="board-container">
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
        <aside className="board-left-photo-rail" aria-label="Board insert tools">
          <button
            id="board-rail-text-btn"
            type="button"
            className={`board-rail-tool-btn ${textPresetsOpen ? 'active' : ''}`}
            disabled={!excalidrawAPI}
            onClick={() => setTextPresetsOpen((open) => !open)}
            title="Open 100+ styled Text Presets"
            aria-expanded={textPresetsOpen}
          >
            <Type size={16} />
            <span>Text</span>
          </button>
          <button
            id="board-insert-photo-btn"
            type="button"
            className="board-rail-tool-btn"
            disabled={!excalidrawAPI}
            onClick={() => setStockPickerOpen(true)}
            title="Insert open-source Stock Photo centered in viewport"
          >
            <ImageIcon size={16} />
            <span>Insert Photo</span>
          </button>
          <button
            id="board-upload-image-btn"
            type="button"
            className="board-rail-tool-btn"
            disabled={!excalidrawAPI}
            onClick={() => imageUploadInputRef.current?.click()}
            title="Upload local image centered in viewport"
          >
            <Upload size={16} />
            <span>Upload Image</span>
          </button>
        </aside>

        {textPresetsOpen && (
          <aside
            id="board-text-presets-drawer"
            className="board-text-presets-drawer"
            aria-label="Styled Text Presets"
          >
            <div className="board-text-presets-drawer-head">
              <span className="board-text-presets-drawer-title">
                <Type size={14} /> Text Presets
              </span>
              <button
                id="board-text-presets-close"
                type="button"
                className="board-text-presets-drawer-close"
                onClick={() => setTextPresetsOpen(false)}
                aria-label="Close text presets"
              >
                <X size={14} />
              </button>
            </div>
            <TextPresetsPanel
              idPrefix="board"
              onAddTextBox={() => handleInsertBoardText()}
              onSelectPreset={handleInsertStyledTextPreset}
            />
          </aside>
        )}

        <Excalidraw
          excalidrawAPI={setExcalidrawAPI}
          theme={prefs.theme === 'dark' ? 'dark' : 'light'}
          onChange={handleExcalidrawChange}
          UIOptions={BOARD_UI_OPTIONS}
        />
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
