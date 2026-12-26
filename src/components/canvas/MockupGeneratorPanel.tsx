import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Frame,
  Laptop,
  Layers,
  Loader2,
  Share2,
  Smartphone,
  Tablet,
  Upload,
} from 'lucide-react';
import {
  MOCKUP_BG_PRESETS,
  renderMockupToCanvas,
  type MockupFrameId,
} from '../../utils/mockupRenderer';

interface MockupGeneratorPanelProps {
  onCaptureCurrentCanvas: () => Promise<HTMLCanvasElement | null>;
  onInsertMockupToCanvas: (dataUrl: string, label: string, w: number, h: number) => void;
}

const FRAME_ITEMS: { id: MockupFrameId; label: string; Icon: typeof Smartphone }[] = [
  { id: 'phone', label: 'Phone', Icon: Smartphone },
  { id: 'laptop', label: 'Laptop', Icon: Laptop },
  { id: 'tablet', label: 'Tablet', Icon: Tablet },
  { id: 'poster', label: 'Poster', Icon: Frame },
  { id: 'social-card', label: 'Social Card', Icon: Share2 },
];

export function MockupGeneratorPanel({
  onCaptureCurrentCanvas,
  onInsertMockupToCanvas,
}: MockupGeneratorPanelProps) {
  const [frame, setFrame] = useState<MockupFrameId>('phone');
  const [bgPresetId, setBgPresetId] = useState('cobalt');
  const [paddingPct, setPaddingPct] = useState(11);
  const [shadowPct, setShadowPct] = useState(72);
  const [sourceKind, setSourceKind] = useState<'canvas' | 'upload'>('canvas');
  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [capturing, setCapturing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const captureLiveCanvas = async () => {
    setCapturing(true);
    try {
      const c = await onCaptureCurrentCanvas();
      if (c) {
        setSourceCanvas(c);
        setSourceKind('canvas');
      }
    } finally {
      setCapturing(false);
    }
  };

  useEffect(() => {
    let active = true;
    void onCaptureCurrentCanvas().then((c) => {
      if (!active || !c) return;
      setSourceCanvas(c);
      setSourceKind('canvas');
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previewUrl = useMemo(() => {
    const activeSrc = sourceKind === 'upload' && uploadedImg ? uploadedImg : sourceCanvas;
    if (!activeSrc) return null;
    const rendered = renderMockupToCanvas(
      activeSrc,
      { frame, bgPresetId, paddingPct, shadowPct },
      640,
      480,
    );
    return rendered.toDataURL('image/png');
  }, [frame, bgPresetId, paddingPct, shadowPct, sourceKind, sourceCanvas, uploadedImg]);

  const handleUploadImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setUploadedImg(img);
        setSourceKind('upload');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const renderHighResCanvas = async (): Promise<HTMLCanvasElement | null> => {
    let activeSrc: HTMLImageElement | HTMLCanvasElement | null =
      sourceKind === 'upload' && uploadedImg ? uploadedImg : sourceCanvas;
    if (!activeSrc) {
      activeSrc = await onCaptureCurrentCanvas();
      if (activeSrc) setSourceCanvas(activeSrc);
    }
    if (!activeSrc) return null;
    return renderMockupToCanvas(
      activeSrc,
      { frame, bgPresetId, paddingPct, shadowPct },
      1400,
      1050,
    );
  };

  const handleExportPng = async () => {
    const hiRes = await renderHighResCanvas();
    if (!hiRes) return;
    hiRes.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gleedwave-mockup-${frame}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  const handleInsertIntoCanvas = async () => {
    const hiRes = await renderHighResCanvas();
    if (!hiRes) return;
    const dataUrl = hiRes.toDataURL('image/png');
    const label = FRAME_ITEMS.find((f) => f.id === frame)?.label ?? 'Mockup';
    onInsertMockupToCanvas(dataUrl, `${label} Mockup`, hiRes.width, hiRes.height);
  };

  return (
    <div id="canvas-mockups-panel" className="cnv-drawer-stack">
      {/* Live Mockup Preview */}
      <div className="cnv-mockup-preview-box">
        {previewUrl ? (
          <img
            id="canvas-mockup-preview-img"
            src={previewUrl}
            alt={`${frame} mockup preview`}
            className="cnv-mockup-preview-img"
          />
        ) : (
          <div className="cnv-empty-hint">
            <Loader2 size={16} className="spin" />
            <span>Rendering mockup…</span>
          </div>
        )}
      </div>

      {/* Source Selection */}
      <div className="cnv-mockup-src-row">
        <button
          id="canvas-mockup-use-page-btn"
          type="button"
          className={`cnv-filter-pill ${sourceKind === 'canvas' ? 'active' : ''}`}
          disabled={capturing}
          onClick={() => void captureLiveCanvas()}
        >
          <Layers size={11} /> {capturing ? 'Capturing…' : 'Use Current Page'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleUploadImage(f);
            e.target.value = '';
          }}
        />
        <button
          id="canvas-mockup-upload-btn"
          type="button"
          className={`cnv-filter-pill ${sourceKind === 'upload' ? 'active' : ''}`}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={11} /> Upload Image
        </button>
      </div>

      {/* Device Frame Picker */}
      <div className="cnv-section-label">Device Frame</div>
      <div className="cnv-mockup-frame-grid">
        {FRAME_ITEMS.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`canvas-mockup-frame-${id}`}
            type="button"
            className={`cnv-mockup-frame-btn ${frame === id ? 'active' : ''}`}
            onClick={() => setFrame(id)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Background Gradient Presets */}
      <div className="cnv-section-label">Background</div>
      <div className="cnv-mockup-bg-grid">
        {MOCKUP_BG_PRESETS.map((bg) => (
          <button
            key={bg.id}
            type="button"
            className={`cnv-mockup-bg-chip ${bgPresetId === bg.id ? 'active' : ''}`}
            title={bg.label}
            style={{
              background: bg.transparent
                ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%) 50% / 8px 8px'
                : `linear-gradient(${bg.angle}deg, ${bg.colorA}, ${bg.colorB})`,
            }}
            onClick={() => setBgPresetId(bg.id)}
          />
        ))}
      </div>

      {/* Padding & Shadow Sliders */}
      <label className="cnv-slider-row">
        <div className="cnv-slider-head">
          <span>Padding</span>
          <span className="mono">{paddingPct}%</span>
        </div>
        <input
          id="canvas-mockup-padding"
          type="range"
          min={4}
          max={24}
          value={paddingPct}
          onChange={(e) => setPaddingPct(Number(e.target.value))}
        />
      </label>

      <label className="cnv-slider-row">
        <div className="cnv-slider-head">
          <span>Drop Shadow</span>
          <span className="mono">{shadowPct}%</span>
        </div>
        <input
          id="canvas-mockup-shadow"
          type="range"
          min={0}
          max={100}
          value={shadowPct}
          onChange={(e) => setShadowPct(Number(e.target.value))}
        />
      </label>

      {/* Actions */}
      <div className="cnv-mockup-actions">
        <button
          id="canvas-mockup-insert-btn"
          type="button"
          className="cnv-load-more-btn"
          onClick={() => void handleInsertIntoCanvas()}
        >
          <Layers size={13} /> Insert into Design
        </button>
        <button
          id="canvas-mockup-export-png-btn"
          type="button"
          className="cnv-load-more-btn"
          onClick={() => void handleExportPng()}
        >
          <Download size={13} /> Export PNG
        </button>
      </div>
    </div>
  );
}
