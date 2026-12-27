import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Radio, X } from 'lucide-react';
import type { DawTrack, SpatialPosition } from '../types';

interface SpatialRendererPanelProps {
  open: boolean;
  tracks: DawTrack[];
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  onUpdateSpatialPos: (trackId: string, pos: SpatialPosition) => void;
  onClose: () => void;
}

interface SpeakerDef {
  id: string;
  label: string;
  x: number; // -1..1
  y: number; // -1 (rear) .. +1 (front)
  ring: 'outer' | 'inner' | 'center';
}

const SPEAKERS_714: SpeakerDef[] = [
  // Outer 7.1 ear-level ring
  { id: 'C', label: 'C', x: 0, y: 0.94, ring: 'outer' },
  { id: 'L', label: 'L', x: -0.52, y: 0.78, ring: 'outer' },
  { id: 'R', label: 'R', x: 0.52, y: 0.78, ring: 'outer' },
  { id: 'Lss', label: 'Lss', x: -0.94, y: 0.0, ring: 'outer' },
  { id: 'Rss', label: 'Rss', x: 0.94, y: 0.0, ring: 'outer' },
  { id: 'Lrs', label: 'Lrs', x: -0.48, y: -0.82, ring: 'outer' },
  { id: 'Rrs', label: 'Rrs', x: 0.48, y: -0.82, ring: 'outer' },
  // Inner 4 height speakers
  { id: 'Ltf', label: 'Ltf', x: -0.38, y: 0.36, ring: 'inner' },
  { id: 'Rtf', label: 'Rtf', x: 0.38, y: 0.36, ring: 'inner' },
  { id: 'Ltr', label: 'Ltr', x: -0.38, y: -0.36, ring: 'inner' },
  { id: 'Rtr', label: 'Rtr', x: 0.38, y: -0.36, ring: 'inner' },
  // Center LFE
  { id: 'Lfe', label: 'Lfe', x: 0, y: -0.18, ring: 'center' },
];

const VIEW_SIZE = 300;
const CX = VIEW_SIZE / 2;
const CY = VIEW_SIZE / 2;
const RADIUS = 122;

function normToSvg(x: number, y: number): { cx: number; cy: number } {
  return {
    cx: CX + x * RADIUS,
    cy: CY - y * RADIUS,
  };
}

export function SpatialRendererPanel({
  open,
  tracks,
  selectedTrackId,
  onSelectTrack,
  onUpdateSpatialPos,
  onClose,
}: SpatialRendererPanelProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null);

  const objectTracks = useMemo(
    () => tracks.filter((t) => t.spatialMode === 'object'),
    [tracks],
  );

  const activeObj = useMemo(() => {
    return (
      objectTracks.find((t) => t.id === selectedTrackId) ??
      objectTracks[0] ??
      null
    );
  }, [objectTracks, selectedTrackId]);

  if (!open) return null;

  const updateFromClientPos = (trackId: string, clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * VIEW_SIZE;
    const sy = ((clientY - rect.top) / rect.height) * VIEW_SIZE;
    let nx = (sx - CX) / RADIUS;
    let ny = (CY - sy) / RADIUS;
    const dist = Math.hypot(nx, ny);
    if (dist > 0.96) {
      nx = (nx / dist) * 0.96;
      ny = (ny / dist) * 0.96;
    }
    const trk = tracks.find((t) => t.id === trackId);
    onUpdateSpatialPos(trackId, {
      x: Number(nx.toFixed(3)),
      y: Number(ny.toFixed(3)),
      z: trk?.spatialPos?.z ?? 0,
    });
  };

  const handleNodePointerDown = (e: ReactPointerEvent<SVGGElement>, track: DawTrack) => {
    e.stopPropagation();
    onSelectTrack(track.id);
    setDraggingTrackId(track.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }
  };

  const handleNodePointerMove = (e: ReactPointerEvent<SVGGElement>, track: DawTrack) => {
    if (draggingTrackId !== track.id) return;
    updateFromClientPos(track.id, e.clientX, e.clientY);
  };

  const handleNodePointerUp = (e: ReactPointerEvent<SVGGElement>) => {
    if (!draggingTrackId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDraggingTrackId(null);
  };

  return (
    <div
      id="audio-spatial-renderer"
      className="audio-renderer-panel"
      role="dialog"
      aria-label="7.1.4 Spatial Renderer"
    >
      <div className="audio-renderer-head">
        <div className="audio-renderer-title">
          <Radio size={14} />
          <span>Renderer</span>
        </div>
        <button
          id="audio-renderer-close-btn"
          type="button"
          className="audio-mini-close-btn"
          onClick={onClose}
          aria-label="Close Spatial Renderer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="audio-renderer-subhead">
        <span>Main output: 7.1.4</span>
        <span className="mono audio-renderer-hrtf-badge">HRTF Binaural</span>
      </div>

      <div className="audio-renderer-stage">
        <svg
          id="audio-renderer-svg"
          ref={svgRef}
          className="audio-renderer-svg"
          viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
          role="img"
          aria-label="7.1.4 circular speaker layout with draggable object tracks"
        >
          {/* Outer & Inner circular speaker rings */}
          <circle
            cx={CX}
            cy={CY}
            r={RADIUS * 0.94}
            fill="none"
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="1.2"
          />
          <circle
            cx={CX}
            cy={CY}
            r={RADIUS * 0.52}
            fill="none"
            stroke="rgba(148, 163, 184, 0.18)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          {/* Crosshairs */}
          <line
            x1={CX}
            y1={CY - RADIUS * 0.94}
            x2={CX}
            y2={CY + RADIUS * 0.94}
            stroke="rgba(148, 163, 184, 0.08)"
            strokeWidth="1"
          />
          <line
            x1={CX - RADIUS * 0.94}
            y1={CY}
            x2={CX + RADIUS * 0.94}
            y2={CY}
            stroke="rgba(148, 163, 184, 0.08)"
            strokeWidth="1"
          />

          <text
            x={CX}
            y={14}
            textAnchor="middle"
            className="audio-renderer-front-label"
          >
            front
          </text>

          {/* 12 Standard 7.1.4 Speaker Positions */}
          {SPEAKERS_714.map((sp) => {
            const { cx, cy } = normToSvg(sp.x, sp.y);
            return (
              <g key={sp.id} className="audio-renderer-speaker" data-speaker={sp.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={10.5}
                  className={`audio-renderer-spk-dot ${sp.ring}`}
                />
                <text
                  x={cx}
                  y={cy + 3.2}
                  textAnchor="middle"
                  className="audio-renderer-spk-label"
                >
                  {sp.label}
                </text>
              </g>
            );
          })}

          {/* Draggable OBJECT Tracks */}
          {objectTracks.map((trk) => {
            const pos = trk.spatialPos ?? { x: trk.pan, y: 0.45, z: 0 };
            const { cx, cy } = normToSvg(pos.x, pos.y);
            const isSel = activeObj?.id === trk.id;
            return (
              <g
                key={trk.id}
                id={`audio-renderer-obj-${trk.id}`}
                data-track-id={trk.id}
                data-x={pos.x.toFixed(2)}
                data-y={pos.y.toFixed(2)}
                className={`audio-renderer-object ${isSel ? 'selected' : ''}`}
                style={{ cursor: draggingTrackId === trk.id ? 'grabbing' : 'grab' }}
                onPointerDown={(e) => handleNodePointerDown(e, trk)}
                onPointerMove={(e) => handleNodePointerMove(e, trk)}
                onPointerUp={handleNodePointerUp}
                onPointerCancel={handleNodePointerUp}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 12 : 9}
                  fill={trk.color}
                  fillOpacity={0.22}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={6.5}
                  fill={trk.color}
                  stroke="#ffffff"
                  strokeWidth={isSel ? 1.8 : 1.1}
                />
                <text
                  x={cx + 10}
                  y={cy + 3.5}
                  className="audio-renderer-obj-label"
                  fill={trk.color}
                >
                  {trk.name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Object Elevation & Coordinates */}
      {activeObj && (
        <div className="audio-renderer-coords">
          <div className="audio-renderer-coord-head">
            <span className="audio-color-dot" style={{ backgroundColor: activeObj.color }} />
            <span className="audio-renderer-coord-name">{activeObj.name}</span>
            <span id="audio-renderer-coord-readout" className="mono audio-renderer-coord-val">
              X:{activeObj.spatialPos.x.toFixed(2)} Y:{activeObj.spatialPos.y.toFixed(2)} Z:
              {activeObj.spatialPos.z.toFixed(2)}
            </span>
          </div>
          <label className="audio-renderer-z-row">
            <span>Height (Z)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={activeObj.spatialPos.z}
              onChange={(e) =>
                onUpdateSpatialPos(activeObj.id, {
                  ...activeObj.spatialPos,
                  z: Number(e.target.value),
                })
              }
              className="audio-range compact"
              aria-label={`${activeObj.name} spatial height`}
            />
          </label>
        </div>
      )}

      <div className="audio-renderer-foot">
        <span className="mono">{objectTracks.length} object track(s)</span>
        <span className="audio-renderer-hint">Drag nodes to pan in 3D</span>
      </div>
    </div>
  );
}
