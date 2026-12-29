import { useRef, useState, type DragEvent } from 'react';
import { Upload, Sparkles, Loader2, Check, SlidersHorizontal, Download } from 'lucide-react';
import {
  SMART_TREND_ASPECTS,
  SMART_TREND_TEMPLATES,
  getSmartTrendThumbDataUrl,
  type SmartTrendAspect,
  type SmartTrendTemplateId,
} from './smartTrendTemplates';
import type { SmartPhotoAnalysis } from './smartPhotoAnalyzer';
import type { UploadedAsset } from './types';
import type { BackgroundRemovalProgress } from '../../utils/backgroundRemoval';

interface SmartTrendsPanelProps {
  activeTemplateId: SmartTrendTemplateId | null;
  activeAspect: SmartTrendAspect;
  activeAnalysis: SmartPhotoAnalysis | null;
  analyzingProgress: BackgroundRemovalProgress | null;
  uploads: UploadedAsset[];
  onSelectAspect: (aspect: SmartTrendAspect) => void;
  onApplyTemplate: (
    templateId: SmartTrendTemplateId,
    photoOverride?: File | UploadedAsset,
  ) => void;
  onDropPhoto: (file: File) => void;
  onSelectUploadPhoto: (asset: UploadedAsset) => void;
  onOpenInspector: () => void;
  onExportR2Json: () => void;
}

export function SmartTrendsPanel({
  activeTemplateId,
  activeAspect,
  activeAnalysis,
  analyzingProgress,
  uploads,
  onSelectAspect,
  onApplyTemplate,
  onDropPhoto,
  onSelectUploadPhoto,
  onOpenInspector,
  onExportR2Json,
}: SmartTrendsPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const [hoverCardId, setHoverCardId] = useState<SmartTrendTemplateId | null>(null);

  const imageUploads = uploads.filter(
    (u) => u.mediaType !== 'video' && !u.mimeType.startsWith('video/'),
  );

  const handleGlobalDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onDropPhoto(file);
    }
  };

  return (
    <div className="cnv-trends-panel">
      {/* 1-Click Photo Dropzone */}
      <div
        className={`cnv-trends-dropzone ${dropActive ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={handleGlobalDrop}
        onClick={() => fileRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click();
        }}
      >
        {activeAnalysis?.sourceDataUrl ? (
          <img
            src={activeAnalysis.sourceDataUrl}
            alt="Active Smart Trend photo"
            className="cnv-trends-photo-preview"
          />
        ) : (
          <div className="cnv-trends-photo-icon">
            <Upload size={16} />
          </div>
        )}
        <div className="cnv-trends-drop-text">
          <strong>
            {activeAnalysis ? 'Photo Ready · Drop to Swap' : 'Drop 1 Photo for 1-Click Magic'}
          </strong>
          <span>
            {activeAnalysis
              ? 'Cutout, palette & bounds cached client-side'
              : 'Or click any template below to preview instantly'}
          </span>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onDropPhoto(file);
            e.target.value = '';
          }}
        />
      </div>

      {/* Live AI Progress Bar */}
      {analyzingProgress && (
        <div className="cnv-trends-progress" role="status">
          <div className="cnv-trends-progress-row">
            <Loader2 size={12} className="spin" />
            <span>{analyzingProgress.message}</span>
            <strong className="mono">{analyzingProgress.percent}%</strong>
          </div>
          <div className="cnv-trends-progress-track">
            <div
              className="cnv-trends-progress-bar"
              style={{ width: `${analyzingProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Quick Pick from Uploads */}
      {imageUploads.length > 0 && (
        <div className="cnv-trends-uploads-row">
          <span className="cnv-trends-mini-label">Recent uploads:</span>
          <div className="cnv-trends-uploads-list">
            {imageUploads.slice(0, 5).map((u) => (
              <button
                key={u.id}
                type="button"
                className={`cnv-trends-upload-dot ${activeAnalysis?.imageId === u.id ? 'active' : ''}`}
                onClick={() => onSelectUploadPhoto(u)}
                title={`Use "${u.name}"`}
              >
                <img src={u.dataUrl} alt={u.name} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Aspect Ratio Toggle (4:5 default, 1:1, 9:16) */}
      <div className="cnv-trends-aspect-bar">
        {(['4:5', '1:1', '9:16'] as SmartTrendAspect[]).map((ratio) => (
          <button
            key={ratio}
            type="button"
            className={`cnv-trends-aspect-btn ${activeAspect === ratio ? 'active' : ''}`}
            onClick={() => onSelectAspect(ratio)}
            title={SMART_TREND_ASPECTS[ratio].label}
          >
            <span>{ratio}</span>
            <small className="mono">
              {SMART_TREND_ASPECTS[ratio].width}×{SMART_TREND_ASPECTS[ratio].height}
            </small>
          </button>
        ))}
      </div>

      {/* 8 Pro Smart Trend Templates Grid */}
      <div className="cnv-trends-grid">
        {SMART_TREND_TEMPLATES.map((tpl) => {
          const isActive = activeTemplateId === tpl.id;
          const isCardDrop = hoverCardId === tpl.id;
          return (
            <button
              key={tpl.id}
              id={`smart-trend-card-${tpl.id}`}
              type="button"
              className={`cnv-trend-card ${isActive ? 'active' : ''} ${isCardDrop ? 'drop-hover' : ''}`}
              onClick={() => onApplyTemplate(tpl.id)}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setHoverCardId(tpl.id);
              }}
              onDragLeave={() => setHoverCardId((cur) => (cur === tpl.id ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setHoverCardId(null);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  onApplyTemplate(tpl.id, file);
                }
              }}
              title={tpl.description}
            >
              <div className="cnv-trend-thumb-wrap">
                <img
                  src={getSmartTrendThumbDataUrl(tpl.id)}
                  alt={`${tpl.name} preview`}
                  className="cnv-trend-thumb"
                  loading="lazy"
                />
                <span className="cnv-trend-badge">{tpl.badge}</span>
                {isActive && (
                  <span className="cnv-trend-active-check" aria-label="Active template">
                    <Check size={11} />
                  </span>
                )}
              </div>
              <div className="cnv-trend-meta">
                <span className="cnv-trend-name">{tpl.shortName}</span>
                <span className="cnv-trend-sub">
                  {tpl.usesCutout ? 'AI Cutout' : 'Editorial'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="cnv-trends-footer">
        {activeTemplateId && (
          <button
            type="button"
            className="cnv-trends-action-btn primary"
            onClick={onOpenInspector}
          >
            <SlidersHorizontal size={13} />
            <span>Open Right Inspector</span>
          </button>
        )}
        <button
          type="button"
          className="cnv-trends-action-btn"
          onClick={onExportR2Json}
        >
          <Download size={13} />
          <span>Export 8 R2 JSONs</span>
        </button>
      </div>
    </div>
  );
}

export { Sparkles };
