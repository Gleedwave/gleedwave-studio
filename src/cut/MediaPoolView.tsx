import { useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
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
  Search,
  Video,
  Layers,
} from 'lucide-react';
import {
  type AudioClip,
  type MediaAsset,
  type SampleClipId,
  type TextClip,
  type TimelineMarker,
  type VideoClip,
  fmtBytes,
  fmtShortTime,
  fmtTimecode,
} from './types';
import { SAMPLE_CLIP_CATALOG, renderSamplePreviewDataUrl } from './mediaUtils';

type SmartBin = 'samples' | 'all' | 'video' | 'audio' | 'image';

interface MediaPoolViewProps {
  viewerNode: React.ReactNode;
  mediaBin: MediaAsset[];
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  markers: TimelineMarker[];
  playhead: number;
  totalDuration: number;
  importing: boolean;
  generatingSampleId: SampleClipId | null;
  onTriggerImport: () => void;
  onOpenRecorder: () => void;
  onOpenStockPhotos?: () => void;
  onDropFiles: (files: File[]) => void;
  onGenerateSample: (sampleId: SampleClipId, targetTrack?: 'V1' | 'V2') => void;
  onAddToTimeline: (asset: MediaAsset, explicitTrack?: 'V1' | 'V2' | 'A1' | 'A2') => void;
  onPreviewAsset?: (asset: MediaAsset) => void;
  onDeleteAsset: (assetId: string) => void;
  onSeekTo: (time: number) => void;
}

export function MediaPoolView({
  viewerNode,
  mediaBin = [],
  v1Clips = [],
  v2Clips = [],
  a1Clips = [],
  a2Clips = [],
  t1Clips = [],
  markers = [],
  playhead,
  totalDuration,
  importing,
  generatingSampleId,
  onTriggerImport,
  onOpenRecorder,
  onOpenStockPhotos,
  onDropFiles,
  onGenerateSample,
  onAddToTimeline,
  onPreviewAsset,
  onDeleteAsset,
  onSeekTo,
}: MediaPoolViewProps) {
  const [smartBin, setSmartBin] = useState<SmartBin>(
    (mediaBin ?? []).length > 0 ? 'all' : 'samples',
  );
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  // Procedurally render crisp preview thumbnails for all 10+ sample generators once
  const sampleThumbMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of SAMPLE_CLIP_CATALOG) {
      map[s.id] = renderSamplePreviewDataUrl(s.id);
    }
    return map;
  }, []);

  const safeBin = mediaBin ?? [];
  const q = searchQuery.trim().toLowerCase();

  const filteredAssets = useMemo(() => {
    let list = safeBin;
    if (smartBin === 'video' || smartBin === 'audio' || smartBin === 'image') {
      list = list.filter((item) => item.kind === smartBin);
    }
    if (q) {
      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(q) || item.codec.toLowerCase().includes(q),
      );
    }
    return list;
  }, [safeBin, smartBin, q]);

  const filteredSamples = useMemo(() => {
    if (!q) return SAMPLE_CLIP_CATALOG;
    return SAMPLE_CLIP_CATALOG.filter(
      (s) =>
        s.label.toLowerCase().includes(q) || s.tagline.toLowerCase().includes(q),
    );
  }, [q]);

  const counts = {
    samples: SAMPLE_CLIP_CATALOG.length,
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

  const seekOverviewFromClientX = (clientX: number) => {
    const el = overviewRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekTo(ratio * Math.max(1, totalDuration));
  };

  const handleOverviewPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekOverviewFromClientX(e.clientX);
  };

  const handleOverviewPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekOverviewFromClientX(e.clientX);
  };

  const handleOverviewPointerUp = () => {
    scrubbingRef.current = false;
  };

  const isGenerating = generatingSampleId !== null;
  const safeTotal = Math.max(1, totalDuration);
  const playheadPct = Math.max(0, Math.min(100, (playhead / safeTotal) * 100));
  const winWidthPct = Math.min(100, Math.max(16, (10 / safeTotal) * 100));
  const winLeftPct = Math.max(0, Math.min(100 - winWidthPct, playheadPct - winWidthPct / 2));

  return (
    <div className="cut-media-resolve-page" id="cut-media-page">
      {/* Upper Split: Compact Media Pool (Left) + Single Program Viewer (Right) */}
      <div className="cut-media-upper-split">
        <section
          className={`cut-media-pool-pane ${dragActive ? 'drag-over' : ''}`}
          aria-label="Compact Media Pool"
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
        >
          {/* Compact Bin Strip */}
          <div className="cut-media-pool-head">
            <div className="cut-media-bin-pills" role="tablist" aria-label="Media Bins">
              {(
                [
                  ['samples', 'Sample Media', Sparkles],
                  ['all', 'Project', FolderOpen],
                  ['video', 'Video', Film],
                  ['audio', 'Audio', Music],
                  ['image', 'Stills', ImageIcon],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  id={`media-bin-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={smartBin === id}
                  className={`cut-media-bin-pill ${smartBin === id ? 'active' : ''}`}
                  onClick={() => setSmartBin(id)}
                >
                  <Icon size={11} />
                  <span>{label}</span>
                  <span className="mono opacity-70">{counts[id]}</span>
                </button>
              ))}
              {onOpenStockPhotos && (
                <button
                  id="media-bin-stock-photos"
                  type="button"
                  className="cut-media-bin-pill"
                  onClick={onOpenStockPhotos}
                  title="Browse open-source Stock Photos (CC0 Starter Pack & Openverse)"
                >
                  <ImageIcon size={11} />
                  <span>Stock Photos</span>
                </button>
              )}
            </div>

            <div className="cut-media-pool-actions">
              <div className="cut-media-search-box">
                <Search size={11} />
                <input
                  id="media-pool-search"
                  type="text"
                  placeholder="Search media & generators…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              {onOpenStockPhotos && (
                <button
                  id="media-stock-photos-btn"
                  type="button"
                  className="cut-nle-btn"
                  onClick={onOpenStockPhotos}
                  title="Open Stock Photo Library"
                >
                  <ImageIcon size={12} />
                  <span>Stock</span>
                </button>
              )}
              <button
                id="media-import-files-btn"
                type="button"
                className="cut-nle-btn primary"
                onClick={onTriggerImport}
                disabled={importing}
              >
                {importing ? <Loader2 size={12} className="spin" /> : <Upload size={12} />}
                <span>Import</span>
              </button>
              <button
                id="media-record-btn"
                type="button"
                className="cut-nle-btn"
                onClick={onOpenRecorder}
                title="Record Screen or Webcam"
              >
                <Video size={12} />
                <span>Rec</span>
              </button>
              {smartBin !== 'samples' && (
                <>
                  <button
                    id="media-view-grid-btn"
                    type="button"
                    className={`cut-nle-btn icon ${viewMode === 'grid' ? 'active' : ''}`}
                    title="Grid view"
                    onClick={() => setViewMode('grid')}
                  >
                    <LayoutGrid size={12} />
                  </button>
                  <button
                    id="media-view-list-btn"
                    type="button"
                    className={`cut-nle-btn icon ${viewMode === 'list' ? 'active' : ''}`}
                    title="Metadata list view"
                    onClick={() => setViewMode('list')}
                  >
                    <List size={12} />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Media Pool Scroll Content */}
          <div className="cut-media-pool-body">
            {smartBin === 'samples' ? (
              <div className="cut-sample-cards-grid">
                {filteredSamples.map((sample) => {
                  const isBusy = generatingSampleId === sample.id;
                  const thumbUrl = sampleThumbMap[sample.id];
                  return (
                    <div
                      key={sample.id}
                      id={`media-sample-${sample.id}`}
                      className={`cut-sample-media-card ${isBusy ? 'busy' : ''}`}
                      onClick={() => {
                        if (!isGenerating) onGenerateSample(sample.id, 'V1');
                      }}
                      title={`${sample.label} — ${sample.tagline}. Click to add to timeline.`}
                    >
                      <div className="cut-sample-media-thumb">
                        {thumbUrl ? (
                          <img src={thumbUrl} alt={sample.label} draggable={false} />
                        ) : (
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              background: sample.swatch,
                            }}
                          />
                        )}
                        <span className="cut-bin-dur mono">
                          {fmtShortTime(sample.duration)}
                        </span>
                        {isBusy && (
                          <span className="cut-sample-busy-overlay">
                            <Loader2 size={16} className="spin" color="#ffffff" />
                          </span>
                        )}
                        <div className="cut-sample-card-btns">
                          <button
                            type="button"
                            className="cut-sample-mini-add"
                            disabled={isGenerating}
                            title={`Add ${sample.label} to ${sample.kind === 'audio' ? 'A1' : 'V1'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onGenerateSample(sample.id, 'V1');
                            }}
                          >
                            <Plus size={10} /> {sample.kind === 'audio' ? 'A1' : 'V1'}
                          </button>
                          {sample.kind === 'video' && (
                            <button
                              type="button"
                              className="cut-sample-mini-add v2"
                              disabled={isGenerating}
                              title={`Overlay ${sample.label} on V2`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onGenerateSample(sample.id, 'V2');
                              }}
                            >
                              <Layers size={9} /> V2
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="cut-sample-media-meta">
                        <div className="cut-bin-name" title={sample.label}>
                          {sample.label}
                        </div>
                        <div className="cut-sample-media-sub" title={sample.tagline}>
                          {sample.tagline}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : filteredAssets.length === 0 ? (
              <div className="cut-media-empty compact">
                <Upload size={22} color="#3b82f6" />
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                  Drop video, audio, or still files here
                </div>
                <div style={{ fontSize: '0.73rem', opacity: 0.72, maxWidth: 360 }}>
                  Everything stays 100% local in your browser. Or browse{' '}
                  <strong>Sample Media</strong> for 10 instant playable generators.
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  <button
                    type="button"
                    className="cut-nle-btn primary"
                    onClick={onTriggerImport}
                  >
                    <Upload size={12} /> Browse Files
                  </button>
                  <button
                    type="button"
                    className="cut-nle-btn"
                    onClick={() => setSmartBin('samples')}
                  >
                    <Sparkles size={12} /> Open Sample Media (10)
                  </button>
                </div>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="cut-sample-cards-grid">
                {filteredAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="cut-sample-media-card"
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData('text/gleedwave-asset-id', asset.id)
                    }
                    onClick={() => {
                      onPreviewAsset?.(asset);
                      onAddToTimeline(asset);
                    }}
                    title={`${asset.name} — Click or drag onto timeline`}
                  >
                    <div className="cut-sample-media-thumb">
                      {asset.kind === 'audio' ? (
                        <div className="cut-media-wave-preview">
                          {(asset.waveform ?? []).slice(0, 32).map((pk, idx) => (
                            <span
                              key={idx}
                              style={{
                                flex: 1,
                                height: `${Math.max(14, Math.round(pk * 100))}%`,
                                background: '#2dd4bf',
                                borderRadius: 2,
                              }}
                            />
                          ))}
                        </div>
                      ) : (asset.thumbnails ?? [])[0] ? (
                        <img
                          src={(asset.thumbnails ?? [])[0]}
                          alt={asset.name}
                          draggable={false}
                        />
                      ) : (
                        <Film size={20} color="#64748b" />
                      )}
                      <span className="cut-bin-dur mono">
                        {fmtShortTime(asset.duration)}
                      </span>
                      <div className="cut-sample-card-btns">
                        <button
                          type="button"
                          className="cut-sample-mini-add"
                          title="Append to timeline"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddToTimeline(asset);
                          }}
                        >
                          <Plus size={10} /> Add
                        </button>
                        <button
                          type="button"
                          className="cut-sample-mini-add danger"
                          title="Remove from bin"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteAsset(asset.id);
                          }}
                        >
                          <Trash2 size={9} />
                        </button>
                      </div>
                    </div>
                    <div className="cut-sample-media-meta">
                      <div className="cut-bin-name" title={asset.name}>
                        {asset.name}
                      </div>
                      <div className="cut-sample-media-sub mono">
                        {asset.width > 0
                          ? `${asset.width}×${asset.height} · ${asset.fps || 30}fps`
                          : `${asset.codec} · ${fmtBytes(asset.sizeBytes)}`}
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
                      <th>Res</th>
                      <th>Dur</th>
                      <th>Codec</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAssets.map((asset) => (
                      <tr key={asset.id}>
                        <td style={{ fontWeight: 600 }}>{asset.name}</td>
                        <td style={{ textTransform: 'capitalize' }}>{asset.kind}</td>
                        <td className="mono">
                          {asset.width > 0 ? `${asset.width}×${asset.height}` : '—'}
                        </td>
                        <td className="mono">{fmtShortTime(asset.duration)}</td>
                        <td className="mono">{asset.codec}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="cut-micro-btn active"
                              onClick={() => onAddToTimeline(asset)}
                            >
                              <Plus size={10} /> Add
                            </button>
                            <button
                              type="button"
                              className="cut-micro-btn"
                              title="Remove from bin"
                              onClick={() => onDeleteAsset(asset.id)}
                            >
                              <Trash2 size={10} />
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
        </section>

        {/* Right: Single Clean Program Viewer */}
        <div className="cut-media-viewer-pane">{viewerNode}</div>
      </div>

      {/* Dual Timeline Upper Strip: Zoomed-Out Full-Project Overview Bar */}
      <div
        id="cut-dual-timeline-overview"
        className="cut-dual-overview-bar"
        aria-label="Full-Project Overview Timeline"
      >
        <div className="cut-dual-overview-meta">
          <span className="cut-dual-overview-badge">FULL TIMELINE</span>
          <span className="mono cut-dual-overview-tc">
            {fmtTimecode(playhead)} / {fmtTimecode(totalDuration)}
          </span>
          <span className="cut-dual-overview-counts mono">
            V1:{v1Clips.length} · V2:{v2Clips.length} · T1:{t1Clips.length} · A:
            {a1Clips.length + a2Clips.length}
          </span>
        </div>

        <div
          ref={overviewRef}
          className="cut-dual-overview-track"
          title="Click or drag anywhere on the full-project strip to jump instantly"
          onPointerDown={handleOverviewPointerDown}
          onPointerMove={handleOverviewPointerMove}
          onPointerUp={handleOverviewPointerUp}
        >
          {/* Highlighted viewport window matching zoomed detailed timeline below */}
          <div
            className="cut-dual-overview-window"
            style={{ left: `${winLeftPct}%`, width: `${winWidthPct}%` }}
          />

          {/* Proportional mini bars for T1, V2, V1, A1/A2 */}
          <div className="cut-dual-overview-lane lane-t1">
            {t1Clips.map((c) => (
              <span
                key={c.id}
                className="cut-dual-mini-clip t1"
                style={{
                  left: `${(c.start / safeTotal) * 100}%`,
                  width: `${Math.max(1.2, (c.duration / safeTotal) * 100)}%`,
                }}
              />
            ))}
          </div>
          <div className="cut-dual-overview-lane lane-v2">
            {v2Clips.map((c) => (
              <span
                key={c.id}
                className="cut-dual-mini-clip v2"
                style={{
                  left: `${(c.start / safeTotal) * 100}%`,
                  width: `${Math.max(1.4, (c.duration / safeTotal) * 100)}%`,
                }}
              />
            ))}
          </div>
          <div className="cut-dual-overview-lane lane-v1">
            {v1Clips.map((c) => (
              <span
                key={c.id}
                className="cut-dual-mini-clip v1"
                style={{
                  left: `${(c.start / safeTotal) * 100}%`,
                  width: `${Math.max(1.6, (c.duration / safeTotal) * 100)}%`,
                }}
              />
            ))}
          </div>
          <div className="cut-dual-overview-lane lane-a1">
            {[...a1Clips, ...a2Clips].map((c) => (
              <span
                key={c.id}
                className="cut-dual-mini-clip a1"
                style={{
                  left: `${(c.start / safeTotal) * 100}%`,
                  width: `${Math.max(1.4, (c.duration / safeTotal) * 100)}%`,
                }}
              />
            ))}
          </div>

          {/* Markers */}
          {markers.map((m) => (
            <span
              key={m.id}
              className="cut-dual-marker-dot"
              style={{
                left: `${(m.time / safeTotal) * 100}%`,
                background: m.color || '#facc15',
              }}
            />
          ))}

          {/* Overview Playhead */}
          <div
            className="cut-dual-playhead"
            style={{ left: `${playheadPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
