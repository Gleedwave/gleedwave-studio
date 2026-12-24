import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Upload,
  Download,
  RotateCw,
  FlipHorizontal2,
  RotateCcw,
  ShieldCheck,
  Crop,
  SlidersHorizontal,
} from 'lucide-react';

type AspectPreset = 'original' | '1:1' | '16:9' | '4:5';

/**
 * Generates a clean procedural architectural gradient sample on an offscreen
 * canvas so Photo works immediately with zero external image requests.
 */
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

  // Soft sculptural forms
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

  // Architectural glass card inside sample photo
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
  ctx.fillText('Adjust filters, crop ratio, or upload any local photo.', 164, 290);
  ctx.fillStyle = '#2563eb';
  ctx.font = '600 18px ui-monospace, monospace';
  ctx.fillText('COEP: require-corp · 100% local Canvas 2D', 164, 420);

  return c;
}

export default function PhotoPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(null);

  const [fileName, setFileName] = useState('studio-sample.png');
  const [sourceTick, setSourceTick] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [blur, setBlur] = useState(0);
  const [grayscale, setGrayscale] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [aspect, setAspect] = useState<AspectPreset>('original');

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

    const quarterTurn = rotation % 180 !== 0;
    const baseW = quarterTurn ? srcH : srcW;
    const baseH = quarterTurn ? srcW : srcH;

    let cropW = baseW;
    let cropH = baseH;
    if (aspect === '1:1') {
      const side = Math.min(baseW, baseH);
      cropW = side;
      cropH = side;
    } else if (aspect === '16:9') {
      const targetRatio = 16 / 9;
      if (baseW / baseH > targetRatio) {
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropH = Math.round(baseW / targetRatio);
      }
    } else if (aspect === '4:5') {
      const targetRatio = 4 / 5;
      if (baseW / baseH > targetRatio) {
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropH = Math.round(baseW / targetRatio);
      }
    }

    canvas.width = cropW;
    canvas.height = cropH;

    ctx.save();
    ctx.clearRect(0, 0, cropW, cropH);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) blur(${blur}px) grayscale(${grayscale}%)`;
    ctx.translate(cropW / 2, cropH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(src, -srcW / 2, -srcH / 2);
    ctx.restore();
  }, [sourceTick, brightness, contrast, saturate, blur, grayscale, rotation, flipX, aspect]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceRef.current = img;
      setFileName(file.name);
      setSourceTick((t) => t + 1);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleReset = () => {
    setBrightness(100);
    setContrast(100);
    setSaturate(100);
    setBlur(0);
    setGrayscale(0);
    setRotation(0);
    setFlipX(false);
    setAspect('original');
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    const base = fileName.replace(/\.[^.]+$/, '');
    link.download = `${base}-edited.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="workspace-page">
      <div className="glass-toolbar">
        <div className="toolbar-left">
          <div className="page-title-group">
            <h1 className="page-h1">Gleedwave Photo</h1>
            <span className="page-subtitle">COEP-Safe Image Editor</span>
          </div>
          <span className="chip chip-live">
            <ShieldCheck size={12} /> Self-hosted Canvas 2D
          </span>
        </div>

        <div className="toolbar-right">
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
            <Upload size={14} /> Open Image
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setRotation((r) => (r + 90) % 360)}
          >
            <RotateCw size={14} /> Rotate
          </button>
          <button
            type="button"
            className={`btn btn-sm ${flipX ? 'btn-active' : ''}`}
            onClick={() => setFlipX((v) => !v)}
          >
            <FlipHorizontal2 size={14} /> Flip
          </button>
          <button type="button" className="btn btn-sm" onClick={handleReset}>
            <RotateCcw size={14} /> Reset
          </button>
          <button
            id="photo-export-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={handleExportPng}
          >
            <Download size={14} /> Export PNG
          </button>
        </div>
      </div>

      <div className="workspace-body">
        <div className="artboard-stage">
          <canvas
            ref={canvasRef}
            aria-label="Image editor preview canvas"
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              borderRadius: 14,
              boxShadow: '0 24px 60px -24px rgba(15, 23, 42, 0.25)',
              border: '1px solid rgba(15, 23, 42, 0.09)',
              background: '#ffffff',
            }}
          />
        </div>

        <aside className="inspector-panel" aria-label="Photo filters and crop">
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
                  className={`btn btn-sm ${aspect === ratio ? 'btn-active' : ''}`}
                  onClick={() => setAspect(ratio)}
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
                <span className="mono">{brightness}%</span>
              </span>
              <input
                type="range"
                min={30}
                max={180}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Contrast</span>
                <span className="mono">{contrast}%</span>
              </span>
              <input
                type="range"
                min={30}
                max={200}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Saturation</span>
                <span className="mono">{saturate}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={200}
                value={saturate}
                onChange={(e) => setSaturate(Number(e.target.value))}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Grayscale</span>
                <span className="mono">{grayscale}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={grayscale}
                onChange={(e) => setGrayscale(Number(e.target.value))}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Blur</span>
                <span className="mono">{blur}px</span>
              </span>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={blur}
                onChange={(e) => setBlur(Number(e.target.value))}
                className="range-input"
              />
            </label>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">COOP / COEP Note</h2>
            <div className="coep-callout">
              <div>
                External cross-origin iframes (such as Photopea) do not emit{' '}
                <code>COEP: require-corp</code> / <code>CORP</code> headers and
                are blocked under cross-origin isolation. Gleedwave Photo uses a
                self-hosted local Canvas pipeline so <code>SharedArrayBuffer</code>{' '}
                stays enabled across the entire Studio.
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
