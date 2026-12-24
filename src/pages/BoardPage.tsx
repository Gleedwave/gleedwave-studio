import { useState, useCallback, useEffect } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Download, RotateCcw, ShieldCheck } from 'lucide-react';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

if (typeof window !== 'undefined') {
  window.EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/';
}

export default function BoardPage() {
  const [excalidrawAPI, setExcalidrawAPI] =
    useState<ExcalidrawImperativeAPI | null>(null);
  const [elementCount, setElementCount] = useState(0);

  useEffect(() => {
    window.EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/';
  }, []);

  const handleExportScene = useCallback(() => {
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
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gleedwave-board.excalidraw';
    link.click();
    URL.revokeObjectURL(url);
  }, [excalidrawAPI]);

  const handleReset = useCallback(() => {
    if (!excalidrawAPI) return;
    excalidrawAPI.resetScene();
    setElementCount(0);
  }, [excalidrawAPI]);

  return (
    <div className="workspace-page">
      <div className="glass-toolbar">
        <div className="toolbar-left">
          <div className="page-title-group">
            <h1 className="page-h1">Gleedwave Board</h1>
            <span className="page-subtitle">Infinite Whiteboard</span>
          </div>
          <span className="chip chip-live">
            <ShieldCheck size={12} /> Self-hosted assets
          </span>
          <span className="chip mono">{elementCount} elements</span>
        </div>

        <div className="toolbar-right">
          <button
            id="board-reset-btn"
            type="button"
            className="btn btn-sm"
            onClick={handleReset}
            disabled={!excalidrawAPI}
          >
            <RotateCcw size={14} /> Clear
          </button>
          <button
            id="board-export-btn"
            type="button"
            className="btn btn-sm btn-primary"
            onClick={handleExportScene}
            disabled={!excalidrawAPI}
          >
            <Download size={14} /> Save .excalidraw
          </button>
        </div>
      </div>

      <div className="board-container">
        <Excalidraw
          excalidrawAPI={(api) => setExcalidrawAPI(api)}
          theme="light"
          onChange={(elements) => {
            const visible = elements.filter((el) => !el.isDeleted).length;
            setElementCount(visible);
          }}
          UIOptions={{
            canvasActions: {
              loadScene: true,
              export: { saveFileToDisk: true },
              saveAsImage: true,
              changeViewBackgroundColor: true,
              clearCanvas: true,
            },
          }}
        />
      </div>
    </div>
  );
}
