import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { BrushPreset, PaintToolMode } from './brushTypes';
import { BrushStrokeEngine } from './brushEngine';

const WORLD_W = 3200;
const WORLD_H = 2200;
const WORLD_OFFSET_X = 1000;
const WORLD_OFFSET_Y = 700;
const MAX_HISTORY = 40;

interface DirtyPatch {
  x: number;
  y: number;
  before: ImageData;
  after: ImageData;
}

export interface BoardBrushCanvasHandle {
  undo: () => boolean;
  redo: () => boolean;
  clear: () => void;
  syncViewport: (scrollX: number, scrollY: number, zoom: number) => void;
  hasStrokes: () => boolean;
  getWorldCanvas: () => { canvas: HTMLCanvasElement; offsetX: number; offsetY: number } | null;
}

interface BoardBrushCanvasProps {
  active: boolean;
  toolMode: PaintToolMode;
  brush: BrushPreset;
  color: string;
  size: number;
  opacity: number; // 0.05 - 1
  excalidrawAPI: ExcalidrawImperativeAPI | null;
  onHistoryChange: (canUndo: boolean, canRedo: boolean, strokeCount: number) => void;
  onStrokeCommitted: () => void;
  onSampleColor: (hex: string) => void;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const BoardBrushCanvas = forwardRef<BoardBrushCanvasHandle, BoardBrushCanvasProps>(
  function BoardBrushCanvas(
    {
      active,
      toolMode,
      brush,
      color,
      size,
      opacity,
      excalidrawAPI,
      onHistoryChange,
      onStrokeCommitted,
      onSampleColor,
    },
    ref,
  ) {
    const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const worldCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const preStrokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<BrushStrokeEngine>(new BrushStrokeEngine());

    const viewportRef = useRef({ scrollX: 0, scrollY: 0, zoom: 1 });
    const rafIdRef = useRef<number | null>(null);
    const drawingRef = useRef(false);
    const activePointerIdRef = useRef<number | null>(null);
    const dirtyBoundsRef = useRef({ minX: WORLD_W, minY: WORLD_H, maxX: 0, maxY: 0 });

    const undoStackRef = useRef<DirtyPatch[]>([]);
    const redoStackRef = useRef<DirtyPatch[]>([]);

    const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

    const ensureWorldCanvases = useCallback(() => {
      if (!worldCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = WORLD_W;
        c.height = WORLD_H;
        worldCanvasRef.current = c;
      }
      if (!preStrokeCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = WORLD_W;
        c.height = WORLD_H;
        preStrokeCanvasRef.current = c;
      }
      return worldCanvasRef.current;
    }, []);

    const renderDisplay = useCallback(() => {
      rafIdRef.current = null;
      const display = displayCanvasRef.current;
      const world = worldCanvasRef.current;
      if (!display || !world) return;
      const ctx = display.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { scrollX, scrollY, zoom } = viewportRef.current;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, display.width, display.height);
      ctx.scale(dpr, dpr);
      // Map world canvas coordinates (sceneX + WORLD_OFFSET_X, sceneY + WORLD_OFFSET_Y)
      // to screen coordinates: screenX = (sceneX + scrollX) * zoom
      const drawX = (scrollX - WORLD_OFFSET_X) * zoom;
      const drawY = (scrollY - WORLD_OFFSET_Y) * zoom;
      ctx.drawImage(world, drawX, drawY, WORLD_W * zoom, WORLD_H * zoom);
      ctx.restore();
    }, []);

    const scheduleRender = useCallback(() => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(renderDisplay);
    }, [renderDisplay]);

    const notifyHistory = useCallback(() => {
      onHistoryChange(
        undoStackRef.current.length > 0,
        redoStackRef.current.length > 0,
        undoStackRef.current.length,
      );
    }, [onHistoryChange]);

    // Sync initial viewport from Excalidraw when API mounts
    useEffect(() => {
      if (!excalidrawAPI) return;
      const appState = excalidrawAPI.getAppState();
      viewportRef.current = {
        scrollX: appState.scrollX ?? 0,
        scrollY: appState.scrollY ?? 0,
        zoom: appState.zoom?.value ?? 1,
      };
      ensureWorldCanvases();
      scheduleRender();
    }, [excalidrawAPI, ensureWorldCanvases, scheduleRender]);

    // Keep display canvas sized to host
    useEffect(() => {
      const display = displayCanvasRef.current;
      if (!display) return;
      const parent = display.parentElement;
      if (!parent) return;

      const resize = () => {
        const rect = parent.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (display.width !== w || display.height !== h) {
          display.width = w;
          display.height = h;
          scheduleRender();
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(parent);
      return () => {
        ro.disconnect();
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
      };
    }, [scheduleRender]);

    useImperativeHandle(
      ref,
      () => ({
        syncViewport(scrollX: number, scrollY: number, zoom: number) {
          const prev = viewportRef.current;
          if (
            Math.abs(prev.scrollX - scrollX) < 0.01 &&
            Math.abs(prev.scrollY - scrollY) < 0.01 &&
            Math.abs(prev.zoom - zoom) < 0.0001
          ) {
            return;
          }
          viewportRef.current = { scrollX, scrollY, zoom };
          scheduleRender();
        },
        undo() {
          const patch = undoStackRef.current.pop();
          if (!patch) return false;
          const world = ensureWorldCanvases();
          const ctx = world.getContext('2d');
          if (!ctx) return false;
          ctx.putImageData(patch.before, patch.x, patch.y);
          redoStackRef.current.push(patch);
          scheduleRender();
          notifyHistory();
          return true;
        },
        redo() {
          const patch = redoStackRef.current.pop();
          if (!patch) return false;
          const world = ensureWorldCanvases();
          const ctx = world.getContext('2d');
          if (!ctx) return false;
          ctx.putImageData(patch.after, patch.x, patch.y);
          undoStackRef.current.push(patch);
          scheduleRender();
          notifyHistory();
          return true;
        },
        clear() {
          const world = ensureWorldCanvases();
          const ctx = world.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, WORLD_W, WORLD_H);
          undoStackRef.current = [];
          redoStackRef.current = [];
          scheduleRender();
          notifyHistory();
        },
        hasStrokes() {
          return undoStackRef.current.length > 0;
        },
        getWorldCanvas() {
          if (!worldCanvasRef.current || undoStackRef.current.length === 0) return null;
          return {
            canvas: worldCanvasRef.current,
            offsetX: WORLD_OFFSET_X,
            offsetY: WORLD_OFFSET_Y,
          };
        },
      }),
      [ensureWorldCanvases, notifyHistory, scheduleRender],
    );

    const screenToWorld = useCallback((clientX: number, clientY: number) => {
      const display = displayCanvasRef.current;
      if (!display) return { wx: WORLD_OFFSET_X, wy: WORLD_OFFSET_Y, lx: 0, ly: 0 };
      const rect = display.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      const { scrollX, scrollY, zoom } = viewportRef.current;
      const sceneX = lx / zoom - scrollX;
      const sceneY = ly / zoom - scrollY;
      return {
        wx: sceneX + WORLD_OFFSET_X,
        wy: sceneY + WORLD_OFFSET_Y,
        lx,
        ly,
      };
    }, []);

    const expandDirtyBounds = useCallback(
      (wx: number, wy: number) => {
        const pad = Math.ceil(size * (1.25 + brush.scatter * 1.4) + 20);
        const b = dirtyBoundsRef.current;
        b.minX = Math.max(0, Math.min(b.minX, Math.floor(wx - pad)));
        b.minY = Math.max(0, Math.min(b.minY, Math.floor(wy - pad)));
        b.maxX = Math.min(WORLD_W, Math.max(b.maxX, Math.ceil(wx + pad)));
        b.maxY = Math.min(WORLD_H, Math.max(b.maxY, Math.ceil(wy + pad)));
      },
      [brush.scatter, size],
    );

    const sampleAtPoint = useCallback(
      (wx: number, wy: number, lx: number, ly: number) => {
        const world = ensureWorldCanvases();
        const wCtx = world.getContext('2d', { willReadFrequently: true });
        if (wCtx) {
          const px = Math.max(0, Math.min(WORLD_W - 1, Math.round(wx)));
          const py = Math.max(0, Math.min(WORLD_H - 1, Math.round(wy)));
          const pixel = wCtx.getImageData(px, py, 1, 1).data;
          if (pixel[3] > 16) {
            onSampleColor(rgbToHex(pixel[0], pixel[1], pixel[2]));
            return;
          }
        }
        // Fallback: sample underlying Excalidraw static/interactive canvas
        const host = displayCanvasRef.current?.parentElement;
        const exCanvas = host?.querySelector<HTMLCanvasElement>('canvas.excalidraw__canvas.static');
        if (exCanvas) {
          try {
            const exCtx = exCanvas.getContext('2d');
            if (exCtx) {
              const exRect = exCanvas.getBoundingClientRect();
              const sx = Math.round((lx / Math.max(1, exRect.width)) * exCanvas.width);
              const sy = Math.round((ly / Math.max(1, exRect.height)) * exCanvas.height);
              const px = exCtx.getImageData(
                Math.max(0, Math.min(exCanvas.width - 1, sx)),
                Math.max(0, Math.min(exCanvas.height - 1, sy)),
                1,
                1,
              ).data;
              if (px[3] > 16) {
                onSampleColor(rgbToHex(px[0], px[1], px[2]));
                return;
              }
            }
          } catch {
            // Ignore tainted canvas errors
          }
        }
        const bg = excalidrawAPI?.getAppState().viewBackgroundColor || '#ffffff';
        onSampleColor(bg);
      },
      [ensureWorldCanvases, excalidrawAPI, onSampleColor],
    );

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!active || e.button !== 0) return;
        e.stopPropagation();

        // Sync viewport right before starting stroke so coordinates are exact
        if (excalidrawAPI) {
          const appState = excalidrawAPI.getAppState();
          viewportRef.current = {
            scrollX: appState.scrollX ?? 0,
            scrollY: appState.scrollY ?? 0,
            zoom: appState.zoom?.value ?? 1,
          };
        }

        const { wx, wy, lx, ly } = screenToWorld(e.clientX, e.clientY);
        setCursorPos({ x: lx, y: ly });

        if (toolMode === 'eyedropper') {
          sampleAtPoint(wx, wy, lx, ly);
          return;
        }

        const world = ensureWorldCanvases();
        const worldCtx = world.getContext('2d');
        const preCtx = preStrokeCanvasRef.current?.getContext('2d');
        if (!worldCtx || !preCtx) return;

        // Snapshot current world canvas before stroke for dirty-rect undo
        preCtx.clearRect(0, 0, WORLD_W, WORLD_H);
        preCtx.drawImage(world, 0, 0);

        dirtyBoundsRef.current = { minX: WORLD_W, minY: WORLD_H, maxX: 0, maxY: 0 };
        expandDirtyBounds(wx, wy);

        drawingRef.current = true;
        activePointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);

        const pressure = e.pointerType === 'pen' ? e.pressure : 0.65;
        engineRef.current.beginStroke(worldCtx, brush, color, size, opacity, toolMode, {
          x: wx,
          y: wy,
          pressure,
          time: e.timeStamp || performance.now(),
        });
        scheduleRender();
      },
      [
        active,
        brush,
        color,
        ensureWorldCanvases,
        excalidrawAPI,
        expandDirtyBounds,
        opacity,
        sampleAtPoint,
        scheduleRender,
        screenToWorld,
        size,
        toolMode,
      ],
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!active) return;
        const { wx, wy, lx, ly } = screenToWorld(e.clientX, e.clientY);
        setCursorPos({ x: lx, y: ly });

        if (!drawingRef.current || activePointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();

        // Use coalesced events when available for silky high-Hz stylus/mouse curves
        const nativeEvt = e.nativeEvent as PointerEvent;
        const coalesced =
          typeof nativeEvt.getCoalescedEvents === 'function'
            ? nativeEvt.getCoalescedEvents()
            : null;

        if (coalesced && coalesced.length > 0) {
          for (const ce of coalesced) {
            const pt = screenToWorld(ce.clientX, ce.clientY);
            expandDirtyBounds(pt.wx, pt.wy);
            engineRef.current.addPoint({
              x: pt.wx,
              y: pt.wy,
              pressure: ce.pointerType === 'pen' ? ce.pressure : 0.5,
              time: ce.timeStamp || performance.now(),
            });
          }
        } else {
          expandDirtyBounds(wx, wy);
          engineRef.current.addPoint({
            x: wx,
            y: wy,
            pressure: e.pointerType === 'pen' ? e.pressure : 0.5,
            time: e.timeStamp || performance.now(),
          });
        }
        scheduleRender();
      },
      [active, expandDirtyBounds, scheduleRender, screenToWorld],
    );

    const finishStroke = useCallback(
      (e?: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        if (e && activePointerIdRef.current === e.pointerId) {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }
        activePointerIdRef.current = null;
        engineRef.current.endStroke();

        const world = worldCanvasRef.current;
        const pre = preStrokeCanvasRef.current;
        const b = dirtyBoundsRef.current;
        const rw = b.maxX - b.minX;
        const rh = b.maxY - b.minY;

        if (world && pre && rw > 0 && rh > 0) {
          const wCtx = world.getContext('2d', { willReadFrequently: true });
          const pCtx = pre.getContext('2d', { willReadFrequently: true });
          if (wCtx && pCtx) {
            const before = pCtx.getImageData(b.minX, b.minY, rw, rh);
            const after = wCtx.getImageData(b.minX, b.minY, rw, rh);
            undoStackRef.current.push({ x: b.minX, y: b.minY, before, after });
            if (undoStackRef.current.length > MAX_HISTORY) {
              undoStackRef.current.shift();
            }
            redoStackRef.current = [];
            notifyHistory();
            onStrokeCommitted();
          }
        }
        scheduleRender();
      },
      [notifyHistory, onStrokeCommitted, scheduleRender],
    );

    const handleWheel = useCallback(
      (e: React.WheelEvent<HTMLCanvasElement>) => {
        if (!active || !excalidrawAPI) return;
        const appState = excalidrawAPI.getAppState();
        const curZoom = appState.zoom?.value ?? 1;
        const curScrollX = appState.scrollX ?? 0;
        const curScrollY = appState.scrollY ?? 0;
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const rect = displayCanvasRef.current?.getBoundingClientRect();
          const cx = rect ? e.clientX - rect.left : 0;
          const cy = rect ? e.clientY - rect.top : 0;
          const factor = e.deltaY < 0 ? 1.1 : 0.91;
          const nextZoom = Math.max(0.1, Math.min(5, curZoom * factor));
          // Keep scene point under cursor fixed
          const sceneX = cx / curZoom - curScrollX;
          const sceneY = cy / curZoom - curScrollY;
          const nextScrollX = cx / nextZoom - sceneX;
          const nextScrollY = cy / nextZoom - sceneY;
          excalidrawAPI.updateScene({
            appState: {
              zoom: { value: nextZoom as never },
              scrollX: nextScrollX,
              scrollY: nextScrollY,
            },
          });
          viewportRef.current = { scrollX: nextScrollX, scrollY: nextScrollY, zoom: nextZoom };
          scheduleRender();
        } else {
          const nextScrollX = curScrollX - e.deltaX / curZoom;
          const nextScrollY = curScrollY - e.deltaY / curZoom;
          excalidrawAPI.updateScene({
            appState: { scrollX: nextScrollX, scrollY: nextScrollY },
          });
          viewportRef.current.scrollX = nextScrollX;
          viewportRef.current.scrollY = nextScrollY;
          scheduleRender();
        }
      },
      [active, excalidrawAPI, scheduleRender],
    );

    const reticleDiameter = Math.max(6, Math.min(260, size * viewportRef.current.zoom));

    return (
      <>
        <canvas
          ref={displayCanvasRef}
          id="board-brush-paint-canvas"
          className={`procreate-paint-canvas ${active ? 'interactive' : ''} ${
            toolMode === 'eyedropper' ? 'eyedropper' : ''
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={() => setCursorPos(null)}
          onWheel={handleWheel}
        />
        {active && cursorPos && toolMode !== 'eyedropper' && (
          <div
            className={`procreate-brush-reticle ${toolMode}`}
            style={{
              width: reticleDiameter,
              height: reticleDiameter,
              transform: `translate(${cursorPos.x - reticleDiameter / 2}px, ${
                cursorPos.y - reticleDiameter / 2
              }px)`,
            }}
            aria-hidden="true"
          />
        )}
      </>
    );
  },
);
