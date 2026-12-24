import { useState } from 'react';
import { CloudUpload, X, CheckCircle2, ExternalLink, FolderArchive } from 'lucide-react';

interface ExportDriveModalProps {
  open: boolean;
  onClose: () => void;
  sourceLabel?: string;
}

export function ExportDriveModal({
  open,
  onClose,
  sourceLabel = 'Studio Workspace Bundle',
}: ExportDriveModalProps) {
  const [targetFolder, setTargetFolder] = useState('/Studio Exports/2026');
  const [format, setFormat] = useState<'project-json' | 'asset-bundle'>('project-json');
  const [queued, setQueued] = useState(false);

  if (!open) return null;

  const handleQueueExport = () => {
    setQueued(true);
  };

  const handleDownloadManifest = () => {
    const manifest = {
      app: 'studio.gleedwave.ai',
      exportedAt: new Date().toISOString(),
      source: sourceLabel,
      destination: `https://drive.gleedwave.ai${targetFolder}`,
      format,
      crossOriginIsolated: typeof window !== 'undefined' && Boolean(window.crossOriginIsolated),
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gleedwave-studio-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-drive-title"
      onClick={onClose}
    >
      <div
        className="glass-panel modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="tool-icon-box" style={{ width: 34, height: 34, borderRadius: 10 }}>
              <CloudUpload size={17} color="#2563eb" />
            </div>
            <div>
              <h2 id="export-drive-title" className="modal-title">
                Export to Gleedwave Drive
              </h2>
              <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                {sourceLabel}
              </div>
            </div>
          </div>
          <button
            id="close-drive-modal-btn"
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="control-row">
          <label htmlFor="drive-folder-input" className="control-label-row">
            <span>Destination Path</span>
            <span className="mono" style={{ fontSize: '0.7rem', color: '#64748b' }}>
              drive.gleedwave.ai
            </span>
          </label>
          <input
            id="drive-folder-input"
            type="text"
            className="text-input mono"
            value={targetFolder}
            onChange={(e) => {
              setTargetFolder(e.target.value);
              setQueued(false);
            }}
          />
        </div>

        <div className="control-row">
          <span className="control-label-row">Export Package</span>
          <div className="segmented-grid">
            <button
              type="button"
              className={`btn btn-sm ${format === 'project-json' ? 'btn-active' : ''}`}
              onClick={() => setFormat('project-json')}
            >
              Manifest (.json)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${format === 'asset-bundle' ? 'btn-active' : ''}`}
              onClick={() => setFormat('asset-bundle')}
            >
              Asset Bundle
            </button>
          </div>
        </div>

        {queued ? (
          <div
            className="coep-callout"
            style={{
              background: 'var(--success-bg)',
              borderColor: 'var(--success-border)',
              color: 'var(--success-ink)',
            }}
          >
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Drive handoff staged (placeholder).</strong> Direct OAuth
              sync to <code>drive.gleedwave.ai</code> will connect here once the
              Drive API bridge is enabled. You can download a local export
              manifest now.
            </div>
          </div>
        ) : (
          <div className="coep-callout">
            <FolderArchive size={17} color="#2563eb" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              Zero-compute local-first mode: exports are assembled directly in
              your browser before uploading to <strong>drive.gleedwave.ai</strong>.
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            paddingTop: 4,
          }}
        >
          <a
            href="https://drive.gleedwave.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm"
          >
            Open Drive <ExternalLink size={13} />
          </a>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              id="download-manifest-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleDownloadManifest}
            >
              Save Local Copy
            </button>
            <button
              id="confirm-drive-export-btn"
              type="button"
              className="btn btn-sm btn-accent"
              onClick={handleQueueExport}
            >
              <CloudUpload size={14} />
              {queued ? 'Staged' : 'Stage Export'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
