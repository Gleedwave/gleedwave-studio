import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Upload,
  RotateCw,
  FlipHorizontal2,
  RotateCcw,
  Undo2,
  Redo2,
  Crop,
  SlidersHorizontal,
  Type,
  Shapes,
  FileImage,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';

type AspectPreset = 'original' | '1:1' | '16:9' | '4:5';
type ExportFormat = 'image/png' | 'image/jpeg' | 'image/webp';
type ShapeOverlayKind = 'none' | 'pill' | 'frame' | 'badge';

interface PhotoEditState {
  fileName: string;
  brightness: number;
  contrast: number;
  saturate: number;
  blur: number;
  grayscale: number;
  rotation: number;
  flipX: boolean;
  aspect: AspectPreset;
  textEnabled: boolean;
  overlayText: string;
  overlayTextColor: string;
  overlayTextSize: number;
  overlayX: number; // 0..100 (% of canvas width)
  overlayY: number; // 0..100 (% of canvas height)
  shapeKind: ShapeOverlayKind;
  shapeColor: string;
  shapeOpacity: number;
  exportFormat: ExportFormat;
  exportQuality: number; // 0.1..1
}

const DEFAULT_PHOTO_STATE: PhotoEditState = {
  fileName: 'studio-sample.png',
  brightness: 100,
  contrast: 100,
  saturate: 100,
  blur: 0,
  grayscale: 0,
  rotation: 0,
  flipX: false,
  aspect: 'original',
  textEnabled: false,
  overlayText: 'studio.gleedwave.ai',
  overlayTextColor: '#0f172a',
  overlayTextSize: 42,
  overlayX: 50,
  overlayY: 84,
  shapeKind: 'none',
  shapeColor: '#2563eb',
  shapeOpacity: 0.22,
  exportFormat: 'image/webp',
  exportQuality: 0.9,
};

function buildSampleCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 640;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const sky = ctx.createLinearGradient(0, 0, 960, 640);
  sky.addColorStop(0, '#e0f2fe');
  sky.addColorStop(0.5, '#f8fafc');
  sky.addColorStop(1, '#dbeafe');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 960, 640);

  const orb = ctx.createRadialGradient(690, 210, 20, 690, 210, 220);
  orb.addColorStop(0, 'rgba(37, 99, 235, 0.52)');
  orb.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(690, 210, 220, 0, Math.PI * 2);
  ctx.fill();

  const orb2 = ctx.createRadialGradient(280, 440, 20, 280, 440, 260);
  orb2.addColorStop(0, 'rgba(13, 148, 136, 0.36)');
  orb2.addColorStop(1, 'rgba(13, 148, 136, 0)');
  ctx.fillStyle = orb2;
  ctx.beginPath();
  ctx.arc(280, 440, 260, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(120, 140, 480, 340, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 44px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Studio Sample', 164, 240);
  ctx.fillStyle = '#475569';
  ctx.font = '500 22px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Adjust filters, overlays, or open a local photo.', 164, 290);
  ctx.fillStyle = '#2563eb';
  ctx.font = '600 18px ui-monospace, monospace';
  ctx.fillText('COEP: require-corp · 100% local Canvas 2D', 164, 420);

  return c;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extForMime(mime: ExportFormat): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

export default function PhotoPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(null);
  const draggingOverlayRef = useRef(false);

  const {
    projectName,
    setProjectName,
    data: state,
    setData: setProjectState,
    saveStatus,
  } = useStudioProject<PhotoEditState>({
    toolId: 'photo',
    defaultName: 'Studio Photo Edit',
    initialData: DEFAULT_PHOTO_STATE,
    getSummary: (s) => `${s.aspect} · ${extForMime(s.exportFormat).toUpperCase()}`,
  });

  const [past, setPast] = useState<PhotoEditState[]>([]);
  const [future, setFuture] = useState<PhotoEditState[]>([]);
  const [sourceTick, setSourceTick] = useState(0);
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);

  const commitChange = useCallback(
    (patch: Partial<PhotoEditState>, recordHistory = true) => {
      setProjectState((prev) => {
        if (recordHistory) {
          setPast((h) => [...h.slice(-39), prev]);
          setFuture([]);
        }
        return { ...prev, ...patch };
      });
    },
    [setProjectState],
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setProjectState((current) => {
        setFuture((f) => [current, ...f.slice(0, 39)]);
        return previous;
      });
      return prevPast.slice(0, -1);
    });
  }, [setProjectState]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setProjectState((current) => {
        setPast((p) => [...p.slice(-39), current]);
        return next;
      });
      return prevFuture.slice(1);
    });
  }, [setProjectState]);

  // Keyboard shortcuts for Undo / Redo (Cmd/Ctrl + Z, Cmd/Ctrl + Shift + Z)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Render image + filters + shape/text overlays to Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!sourceRef.current) {
      sourceRef.current = buildSampleCanvas();
    }
    const src = sourceRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const srcW = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
    const srcH = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
    if (!srcW || !srcH) return;

    const quarterTurn = state.rotation % 180 !== 0;
    const baseW = quarterTurn ? srcH : srcW;
    const baseH = quarterTurn ? srcW : srcH;

    let cropW = baseW;
    let cropH = baseH;
    if (state.aspect === '1:1') {
      const side = Math.min(baseW, baseH);
      cropW = side;
      cropH = side;
    } else if (state.aspect === '16:9') {
      const targetRatio = 16 / 9;
      if (baseW / baseH > targetRatio) {
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropH = Math.round(baseW / targetRatio);
      }
    } else if (state.aspect === '4:5') {
      const targetRatio = 4 / 5;
      if (baseW / baseH > targetRatio) {
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropH = Math.round(baseW / targetRatio);
      }
    }

    canvas.width = cropW;
    canvas.height = cropH;

    // 1. Base photo with filters and transforms
    ctx.save();
    ctx.clearRect(0, 0, cropW, cropH);
    ctx.filter = `brightness(${state.brightness}%) contrast(${state.contrast}%) saturate(${state.saturate}%) blur(${state.blur}px) grayscale(${state.grayscale}%)`;
    ctx.translate(cropW / 2, cropH / 2);
    ctx.rotate((state.rotation * Math.PI) / 180);
    if (state.flipX) ctx.scale(-1, 1);
    ctx.drawImage(src, -srcW / 2, -srcH / 2);
    ctx.restore();

    const anchorX = (state.overlayX / 100) * cropW;
    const anchorY = (state.overlayY / 100) * cropH;

    // 2. Shape overlay layer
    if (state.shapeKind !== 'none') {
      ctx.save();
      ctx.globalAlpha = state.shapeOpacity;
      if (state.shapeKind === 'frame') {
        const inset = Math.round(Math.min(cropW, cropH) * 0.05);
        ctx.strokeStyle = state.shapeColor;
        ctx.lineWidth = Math.max(6, Math.round(Math.min(cropW, cropH) * 0.014));
        ctx.beginPath();
        ctx.roundRect(inset, inset, cropW - inset * 2, cropH - inset * 2, 24);
        ctx.stroke();
      } else if (state.shapeKind === 'pill') {
        const pillW = Math.round(cropW * 0.56);
        const pillH = Math.round(state.overlayTextSize * 2.1);
        ctx.fillStyle = state.shapeColor;
        ctx.beginPath();
        ctx.roundRect(anchorX - pillW / 2, anchorY - pillH / 2, pillW, pillH, pillH / 2);
        ctx.fill();
      } else if (state.shapeKind === 'badge') {
        const r = Math.round(Math.min(cropW, cropH) * 0.14);
        ctx.fillStyle = state.shapeColor;
        ctx.beginPath();
        ctx.arc(anchorX, anchorY, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Text overlay layer
    if (state.textEnabled && state.overlayText.trim()) {
      ctx.save();
      ctx.font = `700 ${state.overlayTextSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = state.overlayTextColor;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
      ctx.shadowBlur = 10;
      ctx.fillText(state.overlayText, anchorX, anchorY, cropW * 0.9);
      ctx.restore();
    }
  }, [sourceTick, state]);

  // Estimate encoded output size whenever canvas or export format/quality changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      canvas.toBlob(
        (blob) => {
          if (!cancelled) {
            setEstimatedBytes(blob ? blob.size : null);
          }
        },
        state.exportFormat,
        state.exportFormat === 'image/png' ? undefined : state.exportQuality,
      );
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceTick, state]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceRef.current = img;
      commitChange({ fileName: file.name }, false);
      setSourceTick((t) => t + 1);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleReset = () => {
    commitChange({
      brightness: 100,
      contrast: 100,
      saturate: 100,
      blur: 0,
      grayscale: 0,
      rotation: 0,
      flipX: false,
      aspect: 'original',
      textEnabled: false,
      shapeKind: 'none',
    });
  };

  const handleExportImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const slug = (projectName.trim() || state.fileName.replace(/\.[^.]+$/, ''))
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        link.download = `${slug}.${extForMime(state.exportFormat)}`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
      },
      state.exportFormat,
      state.exportFormat === 'image/png' ? undefined : state.exportQuality,
    );
  };

  const updateOverlayFromPointer = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xPct = Math.round(
      Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100)),
    );
    const yPct = Math.round(
      Math.max(5, Math.min(95, ((e.clientY - rect.top) / rect.height) * 100)),
    );
    commitChange({ overlayX: xPct, overlayY: yPct }, false);
  };

  const overlayActive = state.textEnabled || state.shapeKind !== 'none';

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="photo"
        toolLabel="Photo"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <input
              ref={fileInputRef}
              id="photo-file-input"
              type="file"
              accept="image/*"
              onChange={handleUpload}
              style={{ display: 'none' }}
            />
            <button
              id="photo-upload-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} /> Open
            </button>
            <button
              id="photo-undo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleUndo}
              disabled={past.length === 0}
              title="Undo (Cmd/Ctrl+Z)"
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              id="photo-redo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Cmd/Ctrl+Shift+Z)"
            >
              <Redo2 size={14} /> Redo
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => commitChange({ rotation: (state.rotation + 90) % 360 })}
            >
              <RotateCw size={14} /> Rotate
            </button>
            <button
              type="button"
              className={`btn btn-sm ${state.flipX ? 'btn-active' : ''}`}
              onClick={() => commitChange({ flipX: !state.flipX })}
            >
              <FlipHorizontal2 size={14} /> Flip
            </button>
            <button type="button" className="btn btn-sm" onClick={handleReset}>
              <RotateCcw size={14} /> Reset
            </button>
          </>
        }
        exportId="photo-export-btn"
        exportLabel={`Export ${extForMime(state.exportFormat).toUpperCase()}`}
        onExport={handleExportImage}
      />

      <div className="workspace-body">
        <div className="artboard-stage">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <canvas
              ref={canvasRef}
              aria-label="Image editor preview canvas"
              onPointerDown={(e) => {
                if (!overlayActive) return;
                draggingOverlayRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                setPast((h) => [...h.slice(-39), state]);
                setFuture([]);
                updateOverlayFromPointer(e);
              }}
              onPointerMove={(e) => {
                if (!draggingOverlayRef.current) return;
                updateOverlayFromPointer(e);
              }}
              onPointerUp={() => {
                draggingOverlayRef.current = false;
              }}
              style={{
                maxWidth: '100%',
                maxHeight: 'calc(100dvh - 150px)',
                borderRadius: 14,
                boxShadow: '0 24px 60px -24px rgba(15, 23, 42, 0.25)',
                border: '1px solid rgba(15, 23, 42, 0.09)',
                background: '#ffffff',
                cursor: overlayActive ? 'crosshair' : 'default',
              }}
            />
            {overlayActive && (
              <span className="chip">
                Drag anywhere on the image to reposition the overlay layer
              </span>
            )}
          </div>
        </div>

        <aside className="inspector-panel" aria-label="Photo controls">
          <section className="inspector-section">
            <h2 className="inspector-title">
              <Crop size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Aspect Crop
            </h2>
            <div className="segmented-grid">
              {(['original', '1:1', '16:9', '4:5'] as AspectPreset[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={`btn btn-sm ${state.aspect === ratio ? 'btn-active' : ''}`}
                  onClick={() => commitChange({ aspect: ratio })}
                >
                  {ratio === 'original' ? 'Original' : ratio}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <SlidersHorizontal size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Tone &amp; Filters
            </h2>

            <label className="control-row">
              <span className="control-label-row">
                <span>Brightness</span>
                <span className="mono">{state.brightness}%</span>
              </span>
              <input
                type="range"
                min={30}
                max={180}
                value={state.brightness}
                onChange={(e) =>
                  commitChange({ brightness: Number(e.target.value) })
                }
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Contrast</span>
                <span className="mono">{state.contrast}%</span>
              </span>
              <input
                type="range"
                min={30}
                max={200}
                value={state.contrast}
                onChange={(e) =>
                  commitChange({ contrast: Number(e.target.value) })
                }
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Saturation</span>
                <span className="mono">{state.saturate}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={200}
                value={state.saturate}
                onChange={(e) =>
                  commitChange({ saturate: Number(e.target.value) })
                }
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Grayscale</span>
                <span className="mono">{state.grayscale}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={state.grayscale}
                onChange={(e) =>
                  commitChange({ grayscale: Number(e.target.value) })
                }
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Blur</span>
                <span className="mono">{state.blur}px</span>
              </span>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={state.blur}
                onChange={(e) => commitChange({ blur: Number(e.target.value) })}
                className="range-input"
              />
            </label>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Type size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Text &amp; Shape Overlay
            </h2>

            <button
              id="photo-toggle-text-overlay"
              type="button"
              className={`btn btn-sm ${state.textEnabled ? 'btn-active' : ''}`}
              onClick={() => commitChange({ textEnabled: !state.textEnabled })}
            >
              <Type size={13} />
              {state.textEnabled ? 'Text Layer: On' : 'Add Text Overlay'}
            </button>

            {state.textEnabled && (
              <>
                <input
                  type="text"
                  className="text-input"
                  value={state.overlayText}
                  onChange={(e) => commitChange({ overlayText: e.target.value })}
                  placeholder="Watermark or headline…"
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                    <span>Color</span>
                    <input
                      type="color"
                      value={state.overlayTextColor}
                      onChange={(e) =>
                        commitChange({ overlayTextColor: e.target.value })
                      }
                    />
                  </label>
                  <label className="control-row" style={{ flex: 1 }}>
                    <span className="control-label-row">
                      <span>Size</span>
                      <span className="mono">{state.overlayTextSize}px</span>
                    </span>
                    <input
                      type="range"
                      min={18}
                      max={110}
                      value={state.overlayTextSize}
                      onChange={(e) =>
                        commitChange({ overlayTextSize: Number(e.target.value) })
                      }
                      className="range-input"
                    />
                  </label>
                </div>
              </>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <Shapes size={12} color="#64748b" />
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                Shape Layer
              </span>
            </div>
            <div className="segmented-grid">
              {(
                [
                  ['none', 'None'],
                  ['pill', 'Glass Pill'],
                  ['frame', 'Border Frame'],
                  ['badge', 'Orb Badge'],
                ] as [ShapeOverlayKind, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`photo-shape-${id}`}
                  type="button"
                  className={`btn btn-sm ${state.shapeKind === id ? 'btn-active' : ''}`}
                  onClick={() => commitChange({ shapeKind: id })}
                >
                  {label}
                </button>
              ))}
            </div>

            {state.shapeKind !== 'none' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                  <span>Tint</span>
                  <input
                    type="color"
                    value={state.shapeColor}
                    onChange={(e) => commitChange({ shapeColor: e.target.value })}
                  />
                </label>
                <label className="control-row" style={{ flex: 1 }}>
                  <span className="control-label-row">
                    <span>Opacity</span>
                    <span className="mono">{Math.round(state.shapeOpacity * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.08}
                    max={1}
                    step={0.02}
                    value={state.shapeOpacity}
                    onChange={(e) =>
                      commitChange({ shapeOpacity: Number(e.target.value) })
                    }
                    className="range-input"
                  />
                </label>
              </div>
            )}
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <FileImage size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Export Quality
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {(
                [
                  ['image/png', 'PNG'],
                  ['image/jpeg', 'JPEG'],
                  ['image/webp', 'WebP'],
                ] as [ExportFormat, string][]
              ).map(([mime, label]) => (
                <button
                  key={mime}
                  id={`photo-fmt-${label.toLowerCase()}`}
                  type="button"
                  className={`btn btn-sm ${state.exportFormat === mime ? 'btn-active' : ''}`}
                  onClick={() => commitChange({ exportFormat: mime }, false)}
                >
                  {label}
                </button>
              ))}
            </div>

            {state.exportFormat !== 'image/png' && (
              <label className="control-row">
                <span className="control-label-row">
                  <span>Quality</span>
                  <span className="mono">{Math.round(state.exportQuality * 100)}%</span>
                </span>
                <input
                  id="photo-quality-slider"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={state.exportQuality}
                  onChange={(e) =>
                    commitChange({ exportQuality: Number(e.target.value) }, false)
                  }
                  className="range-input"
                />
              </label>
            )}

            <div className="control-label-row" style={{ fontSize: '0.75rem' }}>
              <span>Estimated file size</span>
              <strong className="mono">{formatBytes(estimatedBytes)}</strong>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
