import { useRef, useState, type DragEvent } from 'react';
import {
  Upload,
  Download,
  Trash2,
  Sliders,
  ShieldCheck,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import {
  convertImageFileClientSide,
  type BatchConvertItemResult,
  type BatchConvertOptions,
} from '../utils/smartResize';
import { triggerBlobDownload } from '../components/canvas/renderer';
import { formatBytes } from '../components/canvas/canvasStorage';
import { SubtitleStylerPanel } from '../components/cut/SubtitleStylerModal';

export default function UtilitiesPage() {
  const [options, setOptions] = useState<BatchConvertOptions>({
    format: 'image/webp',
    quality: 0.86,
    maxDimension: 1920,
    stripMetadata: true,
  });
  const [results, setResults] = useState<BatchConvertItemResult[]>([]);
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    const images = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (images.length === 0) return;
    setProcessing(true);
    try {
      const converted: BatchConvertItemResult[] = [];
      for (const file of images) {
        converted.push(await convertImageFileClientSide(file, options));
      }
      setResults((prev) => [...converted, ...prev]);
    } finally {
      setProcessing(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const handleDownloadAll = () => {
    for (const item of results) {
      triggerBlobDownload(item.blob, item.outputName);
    }
  };

  const totalOrig = results.reduce((sum, r) => sum + r.originalBytes, 0);
  const totalOut = results.reduce((sum, r) => sum + r.outputBytes, 0);

  return (
    <div className="studio-feature-page">
      <div className="util-root">
        <header className="bk-header">
          <div className="bk-header-left">
            <h1 className="bk-page-title">Studio Utilities (100% Client-Side)</h1>
            <p className="bk-page-sub">
              Batch image converter, compressor &amp; EXIF stripper plus SRT/VTT caption styler.
            </p>
          </div>
        </header>

        {/* 1. Drag-and-Drop Batch Converter & Compressor */}
        <section className="bk-card util-section" aria-labelledby="util-batch-heading">
          <div className="bk-card-head">
            <Sliders size={16} />
            <div>
              <h2 id="util-batch-heading">Batch Image Converter &amp; Compressor</h2>
              <p>
                Convert between PNG, JPG, and WebP, cap resolution, and strip EXIF/GPS metadata
                locally in your browser.
              </p>
            </div>
          </div>

          <div className="util-controls-row">
            <label className="bk-field">
              <span className="bk-label">Output Format</span>
              <select
                id="util-batch-format"
                className="brain-select"
                value={options.format}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    format: e.target.value as BatchConvertOptions['format'],
                  }))
                }
              >
                <option value="image/webp">WebP (Smallest Web)</option>
                <option value="image/jpeg">JPG (Photo)</option>
                <option value="image/png">PNG (Lossless)</option>
              </select>
            </label>

            <label className="bk-field">
              <span className="bk-label">Max Dimension (px)</span>
              <select
                id="util-batch-maxdim"
                className="brain-select"
                value={options.maxDimension}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    maxDimension: Number(e.target.value),
                  }))
                }
              >
                <option value={0}>Keep Original Size</option>
                <option value={2560}>2560 px (2.5K)</option>
                <option value={1920}>1920 px (Full HD)</option>
                <option value={1280}>1280 px (Web)</option>
                <option value={800}>800 px (Thumb)</option>
              </select>
            </label>

            <label className="bk-field">
              <div className="bk-row-head">
                <span className="bk-label">Quality</span>
                <span className="mono bk-val">{Math.round(options.quality * 100)}%</span>
              </div>
              <input
                id="util-batch-quality"
                type="range"
                min={0.35}
                max={1}
                step={0.05}
                value={options.quality}
                disabled={options.format === 'image/png'}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, quality: Number(e.target.value) }))
                }
              />
            </label>

            <div className="util-meta-pill">
              <ShieldCheck size={14} />
              <span>EXIF &amp; GPS metadata stripped on export</span>
            </div>
          </div>

          <input
            ref={inputRef}
            id="util-batch-file-input"
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div
            id="util-batch-dropzone"
            className={`util-dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
            }}
          >
            {processing ? (
              <Loader2 size={22} className="spin" />
            ) : (
              <Upload size={22} />
            )}
            <strong>
              {processing
                ? 'Converting & compressing locally…'
                : 'Drop images here or click to batch convert'}
            </strong>
            <span>Supports PNG, JPG, WebP, AVIF, and SVG — never leaves your device.</span>
          </div>

          {results.length > 0 && (
            <div className="util-results-block">
              <div className="bk-row-head">
                <span className="bk-label">
                  Converted {results.length} {results.length === 1 ? 'image' : 'images'} ·{' '}
                  <strong className="mono">
                    {formatBytes(totalOrig)} → {formatBytes(totalOut)}
                  </strong>
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="brain-ghost-btn"
                    onClick={() => {
                      results.forEach((r) => URL.revokeObjectURL(r.previewUrl));
                      setResults([]);
                    }}
                  >
                    <Trash2 size={13} /> Clear
                  </button>
                  <button
                    id="util-batch-download-all"
                    type="button"
                    className="brain-primary-btn"
                    onClick={handleDownloadAll}
                  >
                    <Download size={13} /> Download All ({results.length})
                  </button>
                </div>
              </div>

              <div className="util-results-grid">
                {results.map((item) => {
                  const pctSaved =
                    item.originalBytes > 0
                      ? Math.round((1 - item.outputBytes / item.originalBytes) * 100)
                      : 0;
                  return (
                    <div key={item.id} className="util-result-card">
                      <img src={item.previewUrl} alt={item.outputName} className="util-result-thumb" />
                      <div className="util-result-meta">
                        <span className="util-result-name" title={item.outputName}>
                          <ImageIcon size={12} /> {item.outputName}
                        </span>
                        <span className="util-result-sub mono">
                          {item.width}×{item.height} · {formatBytes(item.outputBytes)}
                          {pctSaved > 0 ? ` (−${pctSaved}%)` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="brain-ghost-btn"
                        onClick={() => triggerBlobDownload(item.blob, item.outputName)}
                      >
                        <Download size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 2. Standalone Subtitle / Caption Styler (.srt / .vtt) */}
        <section className="bk-card util-section">
          <SubtitleStylerPanel standalone />
        </section>
      </div>
    </div>
  );
}
