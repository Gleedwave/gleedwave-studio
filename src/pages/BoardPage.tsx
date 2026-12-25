import { useState, useCallback, useEffect, useRef } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { RotateCcw, Plus } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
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

export default function BoardPage() {
  const [excalidrawAPI, setExcalidrawAPI] =
    useState<ExcalidrawImperativeAPI | null>(null);
  const [elementCount, setElementCount] = useState(0);
  const loadedProjectIdRef = useRef<string | null>(null);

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
    getSummary: (d) => `${d.elements.length} elements`,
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
    excalidrawAPI.updateScene({
      elements: data.elements as unknown as Parameters<
        ExcalidrawImperativeAPI['updateScene']
      >[0]['elements'],
      appState: {
        viewBackgroundColor: data.viewBackgroundColor || '#ffffff',
      },
    });
  }, [excalidrawAPI, hydrated, projectId, data]);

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
    URL.revokeObjectURL(url);
  }, [excalidrawAPI, projectName]);

  const handleReset = useCallback(() => {
    if (!excalidrawAPI) return;
    excalidrawAPI.resetScene();
    setElementCount(0);
    setData(DEFAULT_BOARD_STATE);
  }, [excalidrawAPI, setData]);

  const handleNewBoard = useCallback(() => {
    loadedProjectIdRef.current = null;
    createNewProject(DEFAULT_BOARD_STATE, 'Untitled Board');
    excalidrawAPI?.resetScene();
    setElementCount(0);
  }, [createNewProject, excalidrawAPI]);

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
          </>
        }
        exportId="board-export-btn"
        exportLabel="Export .excalidraw"
        onExport={handleExportScene}
        exportDisabled={!excalidrawAPI}
      />

      <div className="board-container">
        <Excalidraw
          excalidrawAPI={(api) => setExcalidrawAPI(api)}
          theme="light"
          onChange={(elements, appState) => {
            const visible = elements.filter((el) => !el.isDeleted);
            setElementCount(visible.length);
            if (loadedProjectIdRef.current === projectId && visible.length > 0) {
              setData({
                elements: visible as unknown as readonly Record<string, unknown>[],
                viewBackgroundColor: appState.viewBackgroundColor || '#ffffff',
              });
            }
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
