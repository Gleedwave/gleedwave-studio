import { useState, type DragEvent } from 'react';
import {
  FolderOpen,
  Film,
  Music,
  Image as ImageIcon,
  Upload,
  Sparkles,
  Plus,
  LayoutGrid,
  List,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  type MediaAsset,
  type SampleClipId,
  fmtBytes,
  fmtShortTime,
} from './types';
import { SAMPLE_CLIP_CATALOG } from './mediaUtils';

type SmartBin = 'all' | 'video' | 'audio' | 'image';

interface MediaPoolViewProps {
  mediaBin: MediaAsset[];
  importing: boolean;
  generatingSampleId: SampleClipId | null;
  onTriggerImport: () => void;
  onDropFiles: (files: File[]) => void;
  onGenerateSample: (sampleId: SampleClipId) => void;
  onAddToTimeline: (asset: MediaAsset) => void;
  onDeleteAsset: (assetId: string) => void;
}

export function MediaPoolView({
  mediaBin = [],
  importing,
  generatingSampleId,
  onTriggerImport,
  onDropFiles,
  onGenerateSample,
  onAddToTimeline,
  onDeleteAsset,
}: MediaPoolViewProps) {
  const [smartBin, setSmartBin] = useState<SmartBin>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [dragActive, setDragActive] = useState(false);

  const safeBin = mediaBin ?? [];
  const filtered =
    smartBin === 'all'
      ? safeBin
      : safeBin.filter((item) => item.kind === smartBin);

  const counts = {
    all: safeBin.length,
    video: safeBin.filter((a) => a.kind === 'video').length,
    audio: safeBin.filter((a) => a.kind === 'audio').length,
    image: safeBin.filter((a) => a.kind === 'image').length,
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) onDropFiles(files);
  };

  const isGenerating = generatingSampleId !== null;

  return (
    <div className="cut-media-page">
      {/* Left Smart Bins Sidebar */}
      <aside className="cut-smart-bins" aria-label="Smart Bins">
        <div className="cut-section-cap">Smart Bins</div>
        {(
          [
            ['all', 'All Media', FolderOpen],
            ['video', 'Video Clips', Film],
            ['audio', 'Audio Tracks', Music],
            ['image', 'Still Images', ImageIcon],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`media-bin-${id}`}
            type="button"
            className={`cut-smart-bin-item ${smartBin === id ? 'active' : ''}`}
            onClick={() => setSmartBin(id)}
          >
            <Icon size={14} />
            <span>{label}</span>
            <span className="cut-smart-bin-count mono">{counts[id]}</span>
          </button>
        ))}

        <div className="cut-section-cap" style={{ marginTop: 14 }}>
          Built-In Sample Clips
        </div>
        <div className="cut-sample-list">
          {SAMPLE_CLIP_CATALOG.map((sample) => (
            <button
              key={sample.id}
              id={`media-sample-${sample.id}`}
              type="button"
              className="cut-sample-item"
              onClick={() => onGenerateSample(sample.id)}
              disabled={isGenerating}
              title={sample.tagline}
            >
              <span
                className="cut-sample-swatch"
                style={{ background: sample.swatch }}
              >
                {generatingSampleId === sample.id ? (
                  <Loader2 size={12} className="spin" color="#ffffff" />
                ) : sample.kind === 'audio' ? (
                  <Music size={11} color="#ffffff" />
                ) : (
                  <Sparkles size={11} color="#ffffff" />
                )}
              </span>
              <span className="cut-sample-copy">
                <span className="cut-sample-title">{sample.label}</span>
                <span className="cut-sample-sub">{sample.tagline}</span>
              </span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Media Pool Workspace */}
      <div
        className={`cut-media-main ${dragActive ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <div className="cut-media-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
              Media Pool
            </span>
            <span className="cut-nle-pill mono">{filtered.length} items</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              id="media-import-files-btn"
              type="button"
              className="cut-nle-btn primary"
              onClick={onTriggerImport}
              disabled={importing}
            >
              {importing ? <Loader2 size={13} className="spin" /> : <Upload size={13} />}
              Import Media
            </button>
            <button
              id="media-view-grid-btn"
              type="button"
              className={`cut-nle-btn icon ${viewMode === 'grid' ? 'active' : ''}`}
              title="Thumbnail grid view"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              id="media-view-list-btn"
              type="button"
              className={`cut-nle-btn icon ${viewMode === 'list' ? 'active' : ''}`}
              title="Metadata table view"
              onClick={() => setViewMode('list')}
            >
              <List size={14} />
            </button>
          </div>
        </div>

        <div className="cut-media-content">
          {filtered.length === 0 ? (
            <div className="cut-media-empty">
              <Upload size={28} color="#3b82f6" />
              <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                Drop video, audio, or image files here
              </div>
              <div style={{ fontSize: '0.8rem', opacity: 0.72, maxWidth: 420 }}>
                All media stays 100% on your device. Extracted frame thumbnails,
                Web Audio waveforms, and clip metadata appear immediately.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="cut-nle-btn primary"
                  onClick={onTriggerImport}
                >
                  <Upload size={13} /> Browse Files
                </button>
                <button
                  type="button"
                  className="cut-nle-btn"
                  onClick={() => onGenerateSample('windy-horizon')}
                  disabled={isGenerating}
                >
                  <Sparkles size={13} /> Load Windy Horizon
                </button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="cut-media-grid-large">
              {filtered.map((asset) => (
                <div key={asset.id} className="cut-media-tile">
                  <div className="cut-media-tile-thumb">
                    {asset.kind === 'audio' ? (
                      <div className="cut-media-wave-preview">
                        {(asset.waveform ?? []).slice(0, 42).map((pk, idx) => (
                          <span
                            key={idx}
                            style={{
                              flex: 1,
                              height: `${Math.max(12, Math.round(pk * 100))}%`,
                              background: '#2dd4bf',
                              borderRadius: 2,
                            }}
                          />
                        ))}
                      </div>
                    ) : (asset.thumbnails ?? [])[0] ? (
                      <img src={(asset.thumbnails ?? [])[0]} alt={asset.name} />
                    ) : (
                      <Film size={24} color="#64748b" />
                    )}
                    <span className="cut-bin-dur">{fmtShortTime(asset.duration)}</span>
                    <button
                      type="button"
                      className="cut-bin-add"
                      title="Append to Timeline"
                      onClick={() => onAddToTimeline(asset)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <div className="cut-media-tile-info">
                    <div className="cut-bin-name" title={asset.name}>
                      {asset.name}
                    </div>
                    <div className="cut-media-tile-meta mono">
                      <span>
                        {asset.width > 0 ? `${asset.width}×${asset.height}` : asset.codec}
                      </span>
                      <span>
                        {asset.fps > 0 ? `${asset.fps}fps` : fmtBytes(asset.sizeBytes)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="cut-media-table-wrap">
              <table className="cut-media-table">
                <thead>
                  <tr>
                    <th>Clip Name</th>
                    <th>Type</th>
                    <th>Resolution</th>
                    <th>FPS</th>
                    <th>Duration</th>
                    <th>Codec</th>
                    <th>Size</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((asset) => (
                    <tr key={asset.id}>
                      <td style={{ fontWeight: 600 }}>{asset.name}</td>
                      <td style={{ textTransform: 'capitalize' }}>{asset.kind}</td>
                      <td className="mono">
                        {asset.width > 0 ? `${asset.width}×${asset.height}` : '—'}
                      </td>
                      <td className="mono">{asset.fps > 0 ? `${asset.fps}` : '—'}</td>
                      <td className="mono">{fmtShortTime(asset.duration)}</td>
                      <td className="mono">{asset.codec}</td>
                      <td className="mono">{fmtBytes(asset.sizeBytes)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            type="button"
                            className="cut-nle-btn"
                            onClick={() => onAddToTimeline(asset)}
                          >
                            <Plus size={12} /> Timeline
                          </button>
                          <button
                            type="button"
                            className="cut-nle-btn icon"
                            title="Remove from bin"
                            onClick={() => onDeleteAsset(asset.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
