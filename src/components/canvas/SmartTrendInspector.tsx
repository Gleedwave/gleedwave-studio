import { useRef, useState, type DragEvent } from 'react';
import {
  Sparkles,
  X,
  Upload,
  RotateCcw,
  Contrast,
  Download,
  Check,
  Loader2,
  Sliders,
} from 'lucide-react';
import {
  SMART_TREND_ASPECTS,
  SMART_TREND_TEMPLATES,
  getSmartTrendMeta,
  type SmartTrendAspect,
  type SmartTrendParams,
  type SmartTrendTemplateId,
} from './smartTrendTemplates';
import type { SmartPhotoAnalysis } from './smartPhotoAnalyzer';
import type { ImageClipMask, UploadedAsset } from './types';
import type { BackgroundRemovalProgress } from '../../utils/backgroundRemoval';

interface SmartTrendInspectorProps {
  open: boolean;
  onClose: () => void;
  templateId: SmartTrendTemplateId;
  analysis: SmartPhotoAnalysis | null;
  params: SmartTrendParams;
  analyzingProgress: BackgroundRemovalProgress | null;
  uploads: UploadedAsset[];
  onSwitchTemplate: (id: SmartTrendTemplateId) => void;
  onUpdateParams: (patch: Partial<SmartTrendParams>) => void;
  onSwapPhotoFile: (file: File) => void;
  onSwapPhotoAsset: (asset: UploadedAsset) => void;
  onAutoContrastHeadline: () => void;
  onExportR2Json: () => void;
}

const CLIP_MASK_OPTIONS: { id: ImageClipMask; label: string }[] = [
  { id: 'none', label: 'Clean' },
  { id: 'diagonal-slash', label: 'Diagonal' },
  { id: 'chevron-band', label: 'Chevron' },
  { id: 'torn-paper', label: 'Torn' },
  { id: 'arch', label: 'Arch' },
];

export function SmartTrendInspector({
  open,
  onClose,
  templateId,
  analysis,
  params,
  analyzingProgress,
  uploads,
  onSwitchTemplate,
  onUpdateParams,
  onSwapPhotoFile,
  onSwapPhotoAsset,
  onAutoContrastHeadline,
  onExportR2Json,
}: SmartTrendInspectorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  if (!open) return null;

  const meta = getSmartTrendMeta(templateId);
  const palette = analysis?.palette;
  const paletteSwatches = palette
    ? [
        { label: 'Dominant', hex: palette.dominant },
        { label: 'Muted BG', hex: palette.mutedBg },
        { label: 'Accent', hex: palette.accent },
        { label: 'Dark Ink', hex: palette.darkText },
        { label: 'Light Ink', hex: palette.lightText },
      ]
    : [];

  const imageUploads = uploads.filter(
    (u) => u.mediaType !== 'video' && !u.mimeType.startsWith('video/'),
  );

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onSwapPhotoFile(file);
    }
  };

  return (
    <aside className="cnv-smart-inspector" aria-label="Smart Trend Inspector">
      <div className="cnv-si-header">
        <div className="cnv-si-title-wrap">
          <span className="cnv-si-badge">
            <Sparkles size={11} />
            <span>{meta.badge}</span>
          </span>
          <h3 className="cnv-si-title">{meta.name}</h3>
        </div>
        <button
          type="button"
          className="cnv-icon-btn"
          onClick={onClose}
          title="Close Smart Trend Inspector"
          aria-label="Close Smart Trend Inspector"
        >
          <X size={14} />
        </button>
      </div>

      <div className="cnv-si-scroll">
        {/* 1-Click Photo Swap & Analysis Cache Status */}
        <section className="cnv-si-section">
          <div className="cnv-si-sec-head">
            <span>Photo &amp; Cutout Cache</span>
            {analyzingProgress ? (
              <span className="cnv-si-status busy">
                <Loader2 size={11} className="spin" />
                {analyzingProgress.percent}%
              </span>
            ) : analysis ? (
              <span className="cnv-si-status ready" title={`Engine: ${analysis.cutoutEngine}`}>
                <Check size={11} />
                Cached
              </span>
            ) : null}
          </div>

          <div
            className={`cnv-si-dropzone ${dragOver ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
          >
            {analysis?.sourceDataUrl ? (
              <img
                src={analysis.sourceDataUrl}
                alt="Active subject"
                className="cnv-si-thumb"
              />
            ) : (
              <div className="cnv-si-thumb placeholder">
                <Upload size={16} />
              </div>
            )}
            <div className="cnv-si-drop-copy">
              <strong>{analysis ? 'Swap Photo (1-Click)' : 'Drop 1 Photo Here'}</strong>
              <span>
                {analyzingProgress
                  ? analyzingProgress.message
                  : 'Drop or click to swap · edits never re-run AI'}
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onSwapPhotoFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {imageUploads.length > 0 && (
            <div className="cnv-si-uploads-strip" aria-label="Quick swap from uploads">
              {imageUploads.slice(0, 6).map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  className={`cnv-si-upload-chip ${analysis?.imageId === asset.id ? 'active' : ''}`}
                  onClick={() => onSwapPhotoAsset(asset)}
                  title={`Use ${asset.name}`}
                >
                  <img src={asset.dataUrl} alt={asset.name} />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Aspect Ratio & Quick Template Switcher */}
        <section className="cnv-si-section">
          <div className="cnv-si-sec-head">
            <span>Format</span>
            <span className="cnv-si-dim mono">
              {SMART_TREND_ASPECTS[params.aspect].width}×{SMART_TREND_ASPECTS[params.aspect].height}
            </span>
          </div>
          <div className="cnv-si-seg">
            {(['4:5', '1:1', '9:16'] as SmartTrendAspect[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                className={`cnv-si-seg-btn ${params.aspect === ratio ? 'active' : ''}`}
                onClick={() => onUpdateParams({ aspect: ratio })}
              >
                {ratio}
              </button>
            ))}
          </div>

          <label className="cnv-si-label" htmlFor="smart-trend-template-select">
            Switch Template (Instant)
          </label>
          <select
            id="smart-trend-template-select"
            className="cnv-si-select"
            value={templateId}
            onChange={(e) => onSwitchTemplate(e.target.value as SmartTrendTemplateId)}
          >
            {SMART_TREND_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </section>

        {/* Editable Text Layers */}
        <section className="cnv-si-section">
          <div className="cnv-si-sec-head">
            <span>Typography</span>
            <button
              type="button"
              className="cnv-si-mini-btn"
              onClick={onAutoContrastHeadline}
              title="Auto-compute highest-contrast headline color from luminance behind text"
            >
              <Contrast size={11} />
              <span>Auto-Contrast</span>
            </button>
          </div>

          <label className="cnv-si-label" htmlFor="si-headline">
            Headline
          </label>
          <input
            id="si-headline"
            type="text"
            className="cnv-si-input"
            value={params.headline}
            onChange={(e) => onUpdateParams({ headline: e.target.value })}
          />

          <label className="cnv-si-label" htmlFor="si-subhead">
            Subhead / Caption
          </label>
          <input
            id="si-subhead"
            type="text"
            className="cnv-si-input"
            value={params.subhead}
            onChange={(e) => onUpdateParams({ subhead: e.target.value })}
          />

          {meta.controls.dateText && (
            <>
              <label className="cnv-si-label" htmlFor="si-date">
                Film Date
              </label>
              <input
                id="si-date"
                type="text"
                className="cnv-si-input"
                value={params.dateText}
                onChange={(e) => onUpdateParams({ dateText: e.target.value })}
              />
            </>
          )}

          {meta.controls.indexText && (
            <>
              <label className="cnv-si-label" htmlFor="si-index">
                Index Number
              </label>
              <input
                id="si-index"
                type="text"
                className="cnv-si-input"
                value={params.indexText}
                maxLength={6}
                onChange={(e) => onUpdateParams({ indexText: e.target.value })}
              />
            </>
          )}
        </section>

        {/* Template-Specific Strip / Band / Feather / Blur / Clip Mask Controls */}
        {(meta.controls.strip ||
          meta.controls.feather ||
          meta.controls.blur ||
          meta.controls.clipMask ||
          meta.controls.echo ||
          meta.controls.grain) && (
          <section className="cnv-si-section">
            <div className="cnv-si-sec-head">
              <span>
                <Sliders size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                Layout &amp; Effects
              </span>
            </div>

            {meta.controls.strip && (
              <div className="cnv-si-slider-row">
                <div className="cnv-si-slider-head">
                  <span>
                    {meta.controls.strip === 'vertical' ? 'Strip Width' : 'Band Height'}
                  </span>
                  <span className="mono">{params.stripSizePct}%</span>
                </div>
                <input
                  type="range"
                  min={meta.controls.strip === 'vertical' ? 14 : 10}
                  max={meta.controls.strip === 'vertical' ? 48 : 40}
                  step={1}
                  value={params.stripSizePct}
                  onChange={(e) =>
                    onUpdateParams({ stripSizePct: Number(e.target.value) })
                  }
                />
              </div>
            )}

            {meta.controls.feather && (() => {
              const featherMax = meta.controls.featherMax ?? 55;
              const featherVal = Math.min(params.featherBottom, featherMax);
              return (
                <div className="cnv-si-slider-row">
                  <div className="cnv-si-slider-head">
                    <span>Feather Fade</span>
                    <span className="mono">{featherVal}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={featherMax}
                    step={1}
                    value={featherVal}
                    onChange={(e) =>
                      onUpdateParams({ featherBottom: Number(e.target.value) })
                    }
                  />
                </div>
              );
            })()}

            {meta.controls.blur && (() => {
              const blurMax = meta.controls.blurMax ?? 52;
              const blurVal = Math.min(params.blurStrength, blurMax);
              return (
                <div className="cnv-si-slider-row">
                  <div className="cnv-si-slider-head">
                    <span>Blur Strength</span>
                    <span className="mono">{blurVal}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={blurMax}
                    step={1}
                    value={blurVal}
                    onChange={(e) =>
                      onUpdateParams({ blurStrength: Number(e.target.value) })
                    }
                  />
                </div>
              );
            })()}

            {meta.controls.clipMask && (
              <div className="cnv-si-field">
                <span className="cnv-si-label">Polygon / Line Clip Mask</span>
                <div className="cnv-si-pill-grid">
                  {CLIP_MASK_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`cnv-si-pill-btn ${params.clipMask === opt.id ? 'active' : ''}`}
                      onClick={() => onUpdateParams({ clipMask: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {meta.controls.echo && (
              <>
                <div className="cnv-si-slider-row">
                  <div className="cnv-si-slider-head">
                    <span>Ghost Echo Opacity</span>
                    <span className="mono">{Math.round(params.echoOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={60}
                    step={1}
                    value={Math.round(params.echoOpacity * 100)}
                    onChange={(e) =>
                      onUpdateParams({ echoOpacity: Number(e.target.value) / 100 })
                    }
                  />
                </div>
                <div className="cnv-si-slider-row">
                  <div className="cnv-si-slider-head">
                    <span>Ghost Echo Zoom</span>
                    <span className="mono">{Math.round(params.echoScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={105}
                    max={155}
                    step={1}
                    value={Math.round(params.echoScale * 100)}
                    onChange={(e) =>
                      onUpdateParams({ echoScale: Number(e.target.value) / 100 })
                    }
                  />
                </div>
              </>
            )}

            {meta.controls.grain && (
              <div className="cnv-si-slider-row">
                <div className="cnv-si-slider-head">
                  <span>Film / Paper Grain</span>
                  <span className="mono">{Math.round(params.grainOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={35}
                  step={1}
                  value={Math.round(params.grainOpacity * 100)}
                  onChange={(e) =>
                    onUpdateParams({ grainOpacity: Number(e.target.value) / 100 })
                  }
                />
              </div>
            )}
          </section>
        )}

        {/* Subject Position Controls (No re-segmentation!) */}
        {meta.controls.subjectPosition && (
          <section className="cnv-si-section">
            <div className="cnv-si-sec-head">
              <span>Subject Position</span>
              <button
                type="button"
                className="cnv-si-mini-btn"
                onClick={() =>
                  onUpdateParams({
                    subjectOffsetX: 0,
                    subjectOffsetY: 0,
                    subjectScale: 1,
                  })
                }
                title="Reset subject position"
              >
                <RotateCcw size={10} />
                <span>Reset</span>
              </button>
            </div>

            <div className="cnv-si-slider-row">
              <div className="cnv-si-slider-head">
                <span>Offset X</span>
                <span className="mono">{params.subjectOffsetX}px</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={2}
                value={params.subjectOffsetX}
                onChange={(e) =>
                  onUpdateParams({ subjectOffsetX: Number(e.target.value) })
                }
              />
            </div>

            <div className="cnv-si-slider-row">
              <div className="cnv-si-slider-head">
                <span>Offset Y</span>
                <span className="mono">{params.subjectOffsetY}px</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={2}
                value={params.subjectOffsetY}
                onChange={(e) =>
                  onUpdateParams({ subjectOffsetY: Number(e.target.value) })
                }
              />
            </div>

            <div className="cnv-si-slider-row">
              <div className="cnv-si-slider-head">
                <span>Subject Scale</span>
                <span className="mono">{Math.round(params.subjectScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={75}
                max={135}
                step={1}
                value={Math.round(params.subjectScale * 100)}
                onChange={(e) =>
                  onUpdateParams({ subjectScale: Number(e.target.value) / 100 })
                }
              />
            </div>
          </section>
        )}

        {/* Extracted Palette & Color Accents */}
        <section className="cnv-si-section">
          <div className="cnv-si-sec-head">
            <span>Palette &amp; Accents</span>
          </div>

          {paletteSwatches.length > 0 && (
            <div className="cnv-si-palette-row" title="Extracted photo palette — click to set Accent">
              {paletteSwatches.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  className={`cnv-si-swatch ${params.accentColor === sw.hex ? 'active' : ''}`}
                  style={{ background: sw.hex }}
                  title={`${sw.label}: ${sw.hex} (click to use as accent)`}
                  onClick={() => onUpdateParams({ accentColor: sw.hex })}
                />
              ))}
            </div>
          )}

          <div className="cnv-si-color-grid">
            <label className="cnv-si-color-item">
              <span>Accent</span>
              <input
                type="color"
                value={params.accentColor}
                onChange={(e) => onUpdateParams({ accentColor: e.target.value })}
              />
            </label>
            <label className="cnv-si-color-item">
              <span>Canvas BG</span>
              <input
                type="color"
                value={params.bgColor}
                onChange={(e) => onUpdateParams({ bgColor: e.target.value })}
              />
            </label>
            <label className="cnv-si-color-item">
              <span>Headline</span>
              <input
                type="color"
                value={params.headlineColor}
                onChange={(e) => onUpdateParams({ headlineColor: e.target.value })}
              />
            </label>
          </div>
        </section>

        {/* Export All 8 R2 Template Definitions */}
        <section className="cnv-si-section">
          <button
            type="button"
            className="cnv-si-export-btn"
            onClick={onExportR2Json}
          >
            <Download size={13} />
            <span>Export 8 R2 Template JSONs</span>
          </button>
        </section>
      </div>
    </aside>
  );
}
