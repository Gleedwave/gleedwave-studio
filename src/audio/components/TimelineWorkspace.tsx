import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  AudioWaveform,
  Copy,
  Disc3,
  Drum,
  Film,
  Flag,
  Guitar,
  Layers,
  Magnet,
  Mic,
  Music2,
  PanelBottom,
  Piano,
  Plus,
  Scissors,
  Sliders,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  AUTOMATION_PARAM_META,
  TRACK_KIND_META,
  createId,
  formatShortTime,
  type AudioClip,
  type AutomationParam,
  type AutomationPoint,
  type DawTrack,
  type EditMode,
  type GridResolution,
  type SpectralHealRegion,
  type TimelineMarker,
  type TrackKind,
} from '../types';
import { computeTrackCrossfades } from '../webAudioEngine';
import { SpectrogramLane } from './SpectrogramLane';

interface TimelineWorkspaceProps {
  tracks: DawTrack[];
  clips: AudioClip[];
  selectedTrackId: string | null;
  selectedClipId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  zoomPxPerSec: number;
  snapEnabled: boolean;
  bpm: number;
  meter: string;
  editMode: EditMode;
  gridResolution: GridResolution;
  markers: TimelineMarker[];
  clipsPanelOpen: boolean;
  bottomDockOpen: boolean;
  punchInEnabled: boolean;
  punchInSec: number;
  punchOutSec: number;
  trackLevels: Record<string, number>;
  isRecording: boolean;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string, trackId: string) => void;
  onScrub: (sec: number) => void;
  onChangeEditMode: (mode: EditMode) => void;
  onChangeGridResolution: (res: GridResolution) => void;
  onChangeBpm: (bpm: number) => void;
  onChangeMeter: (meter: string) => void;
  onJumpToMarker: (marker: TimelineMarker) => void;
  onAddMarkerAtPlayhead: () => void;
  onToggleClipsPanel: () => void;
  onToggleBottomDock: () => void;
  onToggleRecordArm: () => void;
  onToggleTrackArm: (trackId: string) => void;
  onTogglePunchIn: () => void;
  onSplitAtPlayhead: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: () => void;
  onAddTrack: (kind: TrackKind) => void;
  onDeleteTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, dir: -1 | 1) => void;
  onRenameTrack: (trackId: string, name: string) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onMoveClip: (clipId: string, nextStartSec: number) => void;
  onUpdateClipFades: (clipId: string, fadeInSec: number, fadeOutSec: number) => void;
  onToggleSnap: () => void;
  onChangeZoom: (pxPerSec: number) => void;
  onOpenTrackEq: (trackId: string) => void;
  onOpenTrackDetailsMobile: (trackId: string) => void;
  onToggleAutomationLane: (trackId: string) => void;
  onChangeAutomationParam: (trackId: string, param: AutomationParam) => void;
  onUpdateAutomationPoints: (
    trackId: string,
    param: AutomationParam,
    points: AutomationPoint[],
  ) => void;
  onToggleSpectrumLane: (trackId: string) => void;
  onAddSpectralRegion: (trackId: string, region: SpectralHealRegion) => void;
  onDeleteSpectralRegion: (trackId: string, regionId: string) => void;
  onClearSpectralRegions: (trackId: string) => void;
  onToggleTakesExpanded: (trackId: string) => void;
  onSelectTakeCompRange: (
    trackId: string,
    takeId: string,
    startSec: number,
    endSec: number,
  ) => void;
  onAddTakeToTrack: (trackId: string) => void;
  onBuildCompToTrack: (trackId: string) => void;
  onDropR2ClipOnTrack?: (r2ClipId: string, trackId: string, startSec: number) => void;
  onDropProjectClipOnTrack?: (clipId: string, trackId: string, startSec: number) => void;
}

export function TrackKindIcon({ kind, size = 15 }: { kind: TrackKind; size?: number }) {
  switch (kind) {
    case 'vocal':
      return <Mic size={size} />;
    case 'instrument':
      return <Guitar size={size} />;
    case 'drums':
      return <Drum size={size} />;
    case 'bass':
      return <Music2 size={size} />;
    case 'synth':
      return <Waves size={size} />;
    case 'keys':
      return <Piano size={size} />;
    case 'audio':
    default:
      return <AudioWaveform size={size} />;
  }
}

const ADD_TRACK_KINDS: TrackKind[] = [
  'audio',
  'vocal',
  'instrument',
  'drums',
  'bass',
  'synth',
  'keys',
];

const AUTOMATION_PARAMS: AutomationParam[] = [
  'volume',
  'pan',
  'mute',
  'eq1Gain',
  'eq1Freq',
  'eq4Gain',
  'eq4Freq',
];

function ClipWaveformSvg({ peaks, color }: { peaks: number[]; color: string }) {
  const count = Math.max(12, peaks.length);
  const w = count * 4;
  const h = 44;
  const mid = h / 2;

  return (
    <svg
      className="audio-clip-wave-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {peaks.map((amp, i) => {
        const barH = Math.max(3, amp * (h - 6));
        const x = i * 4 + 1;
        const y = mid - barH / 2;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={2.2}
            height={barH}
            rx={1}
            fill={color}
            opacity={0.85}
          />
        );
      })}
    </svg>
  );
}

function AutomationLaneSvg({
  track,
  timelineWidthPx,
  zoomPxPerSec,
  onChangePoints,
}: {
  track: DawTrack;
  timelineWidthPx: number;
  zoomPxPerSec: number;
  onChangePoints: (points: AutomationPoint[]) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragPtId, setDragPtId] = useState<string | null>(null);
  const param = track.activeAutomationParam || 'volume';
  const meta = AUTOMATION_PARAM_META[param];
  const points = useMemo(
    () => [...(track.automation?.[param] ?? [])].sort((a, b) => a.timeSec - b.timeSec),
    [track.automation, param],
  );
  const laneH = 62;

  const valToY = (v: number) => {
    const norm = (v - meta.min) / Math.max(1e-4, meta.max - meta.min);
    return Math.max(7, Math.min(laneH - 7, (1 - norm) * (laneH - 14) + 7));
  };

  const yToVal = (y: number) => {
    const norm = 1 - Math.max(0, Math.min(1, (y - 7) / (laneH - 14)));
    const raw = meta.min + norm * (meta.max - meta.min);
    return Number(raw.toFixed(param === 'pan' || param === 'mute' ? 2 : 1));
  };

  const pathD = useMemo(() => {
    if (points.length === 0) {
      const y = valToY(meta.defaultValue);
      return `M 0 ${y} L ${timelineWidthPx} ${y}`;
    }
    const coords = points.map((p) => ({
      x: p.timeSec * zoomPxPerSec,
      y: valToY(p.value),
      curve: p.curve,
    }));
    let d = `M 0 ${coords[0].y.toFixed(1)} L ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i += 1) {
      const prev = coords[i - 1];
      const curr = coords[i];
      if (curr.curve === 'bezier') {
        const cx = ((prev.x + curr.x) / 2).toFixed(1);
        d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      } else {
        d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      }
    }
    d += ` L ${timelineWidthPx} ${coords[coords.length - 1].y.toFixed(1)}`;
    return d;
  }, [points, timelineWidthPx, zoomPxPerSec, meta.defaultValue]);

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).dataset.pointId) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const y = Math.max(0, Math.min(laneH, e.clientY - rect.top));
    const timeSec = Number((x / zoomPxPerSec).toFixed(2));
    const value = yToVal(y);
    const nextPt: AutomationPoint = {
      id: createId('apt'),
      timeSec,
      value,
      curve: 'bezier',
    };
    const next = [...points, nextPt].sort((a, b) => a.timeSec - b.timeSec);
    onChangePoints(next);
    setDragPtId(nextPt.id);
    svg.setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragPtId || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(timelineWidthPx, e.clientX - rect.left));
    const y = Math.max(0, Math.min(laneH, e.clientY - rect.top));
    const timeSec = Number((x / zoomPxPerSec).toFixed(2));
    const value = yToVal(y);
    onChangePoints(
      points
        .map((p) => (p.id === dragPtId ? { ...p, timeSec, value } : p))
        .sort((a, b) => a.timeSec - b.timeSec),
    );
  };

  const handleSvgPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragPtId) {
      setDragPtId(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  return (
    <svg
      id={`audio-auto-lane-${track.id}`}
      ref={svgRef}
      className="audio-automation-svg"
      width={timelineWidthPx}
      height={laneH}
      onPointerDown={handleSvgPointerDown}
      onPointerMove={handleSvgPointerMove}
      onPointerUp={handleSvgPointerUp}
      onPointerCancel={handleSvgPointerUp}
    >
      <line
        x1={0}
        y1={laneH / 2}
        x2={timelineWidthPx}
        y2={laneH / 2}
        stroke="currentColor"
        strokeOpacity={0.14}
        strokeDasharray="4 4"
      />
      <path d={pathD} fill="none" stroke={meta.color} strokeWidth={2} />
      {points.map((pt) => {
        const cx = pt.timeSec * zoomPxPerSec;
        const cy = valToY(pt.value);
        return (
          <circle
            key={pt.id}
            data-point-id={pt.id}
            cx={cx}
            cy={cy}
            r={5}
            fill={meta.color}
            stroke="#0d0f14"
            strokeWidth={1.6}
            className="audio-auto-point"
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragPtId(pt.id);
              svgRef.current?.setPointerCapture(e.pointerId);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onChangePoints(points.filter((p) => p.id !== pt.id));
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChangePoints(points.filter((p) => p.id !== pt.id));
            }}
          >
            <title>
              {meta.label}: {pt.value}
              {meta.unit} @ {pt.timeSec.toFixed(1)}s (drag to move, double-click to delete)
            </title>
          </circle>
        );
      })}
    </svg>
  );
}

const EDIT_MODES: { id: EditMode; label: string }[] = [
  { id: 'shuffle', label: 'SHUFFLE' },
  { id: 'spot', label: 'SPOT' },
  { id: 'slip', label: 'SLIP' },
  { id: 'grid', label: 'GRID' },
];

const GRID_RESOLUTIONS: { id: GridResolution; label: string; beats: number }[] = [
  { id: '1/4', label: '1/4 note', beats: 1 },
  { id: '1/8', label: '1/8 note', beats: 0.5 },
  { id: '1/16', label: '1/16 note', beats: 0.25 },
  { id: '1/32', label: '1/32 note', beats: 0.125 },
];

const METER_OPTIONS = ['4/4', '3/4', '6/8', '5/4'];

export function TimelineWorkspace({
  tracks,
  clips,
  selectedTrackId,
  selectedClipId,
  currentTimeSec,
  totalDurationSec,
  zoomPxPerSec,
  snapEnabled,
  bpm,
  meter,
  editMode,
  gridResolution,
  markers,
  clipsPanelOpen,
  bottomDockOpen,
  punchInEnabled,
  punchInSec,
  punchOutSec,
  trackLevels,
  isRecording,
  onSelectTrack,
  onSelectClip,
  onScrub,
  onChangeEditMode,
  onChangeGridResolution,
  onChangeBpm,
  onChangeMeter,
  onJumpToMarker,
  onAddMarkerAtPlayhead,
  onToggleClipsPanel,
  onToggleBottomDock,
  onToggleRecordArm,
  onToggleTrackArm,
  onTogglePunchIn,
  onSplitAtPlayhead,
  onDuplicateClip,
  onDeleteClip,
  onAddTrack,
  onDeleteTrack,
  onMoveTrack,
  onRenameTrack,
  onToggleMute,
  onToggleSolo,
  onChangeTrackVolume,
  onMoveClip,
  onUpdateClipFades,
  onToggleSnap,
  onChangeZoom,
  onOpenTrackEq,
  onOpenTrackDetailsMobile,
  onToggleAutomationLane,
  onChangeAutomationParam,
  onUpdateAutomationPoints,
  onToggleSpectrumLane,
  onAddSpectralRegion,
  onDeleteSpectralRegion,
  onClearSpectralRegions,
  onToggleTakesExpanded,
  onSelectTakeCompRange,
  onAddTakeToTrack,
  onBuildCompToTrack,
  onDropR2ClipOnTrack,
  onDropProjectClipOnTrack,
}: TimelineWorkspaceProps) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [brushAttenuationDb, setBrushAttenuationDb] = useState<number>(-24);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [dragClip, setDragClip] = useState<{
    id: string;
    startClientX: number;
    origStartSec: number;
  } | null>(null);
  const [dragFade, setDragFade] = useState<{
    clipId: string;
    edge: 'in' | 'out';
    startClientX: number;
    origFadeIn: number;
    origFadeOut: number;
    durationSec: number;
  } | null>(null);
  const [compSwipe, setCompSwipe] = useState<{
    trackId: string;
    takeId: string;
    startSec: number;
  } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const lanesScrollRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [addMenuOpen]);

  const timelineSeconds = Math.max(60, Math.ceil(totalDurationSec + 10));
  const timelineWidthPx = Math.max(760, Math.round(timelineSeconds * zoomPxPerSec));
  const playheadLeftPx = Math.max(0, currentTimeSec * zoomPxPerSec);

  const beatsPerBar = Math.max(2, Number(meter.split('/')[0]) || 4);
  const beatSec = 60 / Math.max(40, bpm);
  const barSec = beatSec * beatsPerBar;
  const barStep = zoomPxPerSec * barSec < 42 ? 2 : 1;
  const barTicks = useMemo(() => {
    const arr: { bar: number; sec: number }[] = [];
    const totalBars = Math.ceil(timelineSeconds / barSec) + 1;
    for (let b = 0; b < totalBars; b += barStep) {
      arr.push({ bar: b + 1, sec: b * barSec });
    }
    return arr;
  }, [timelineSeconds, barSec, barStep]);

  const tickStepSec = zoomPxPerSec >= 34 ? 5 : zoomPxPerSec >= 18 ? 5 : 10;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let s = 0; s <= timelineSeconds; s += tickStepSec) {
      arr.push(s);
    }
    return arr;
  }, [timelineSeconds, tickStepSec]);

  const scrubFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, clientX - rect.left);
    const sec = Math.max(0, Math.min(timelineSeconds, relX / zoomPxPerSec));
    onScrub(sec);
  };

  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    setScrubbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleClipPointerDown = (e: ReactPointerEvent<HTMLDivElement>, clip: AudioClip) => {
    e.stopPropagation();
    onSelectClip(clip.id, clip.trackId);
    setDragClip({
      id: clip.id,
      startClientX: e.clientX,
      origStartSec: clip.startSec,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleClipPointerMove = (e: ReactPointerEvent<HTMLDivElement>, clip: AudioClip) => {
    if (dragFade && dragFade.clipId === clip.id) {
      const dxSec = (e.clientX - dragFade.startClientX) / zoomPxPerSec;
      const maxFade = Math.max(0.1, dragFade.durationSec * 0.48);
      if (dragFade.edge === 'in') {
        const nextIn = Math.max(0, Math.min(maxFade, dragFade.origFadeIn + dxSec));
        onUpdateClipFades(clip.id, Number(nextIn.toFixed(2)), dragFade.origFadeOut);
      } else {
        const nextOut = Math.max(0, Math.min(maxFade, dragFade.origFadeOut - dxSec));
        onUpdateClipFades(clip.id, dragFade.origFadeIn, Number(nextOut.toFixed(2)));
      }
      return;
    }
    if (!dragClip || dragClip.id !== clip.id) return;
    const dx = e.clientX - dragClip.startClientX;
    let nextSec = Math.max(0, dragClip.origStartSec + dx / zoomPxPerSec);
    if (editMode === 'grid' || (snapEnabled && editMode !== 'slip')) {
      const resMeta =
        GRID_RESOLUTIONS.find((g) => g.id === gridResolution) ?? GRID_RESOLUTIONS[2];
      const stepSec = beatSec * resMeta.beats;
      nextSec = Math.round(nextSec / stepSec) * stepSec;
    } else if (editMode === 'spot') {
      nextSec = Math.round(nextSec * 10) / 10;
    } else if (editMode === 'shuffle') {
      const prevClip = clips
        .filter((c) => c.trackId === clip.trackId && c.id !== clip.id && c.startSec < nextSec)
        .sort((a, b) => b.startSec + b.durationSec - (a.startSec + a.durationSec))[0];
      if (prevClip && Math.abs(nextSec - (prevClip.startSec + prevClip.durationSec)) < 1.2) {
        nextSec = prevClip.startSec + prevClip.durationSec;
      }
    }
    onMoveClip(clip.id, Number(nextSec.toFixed(3)));
  };

  const handleClipPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragClip || dragFade) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragClip(null);
      setDragFade(null);
    }
  };

  const handleLaneDrop = (e: ReactDragEvent<HTMLDivElement>, trackId: string) => {
    const projectClipId = e.dataTransfer.getData('application/x-gleedwave-project-clip');
    if (projectClipId && onDropProjectClipOnTrack) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = Math.max(0, e.clientX - rect.left);
      const startSec = Number(Math.max(0, relX / zoomPxPerSec).toFixed(2));
      onDropProjectClipOnTrack(projectClipId, trackId, startSec);
      return;
    }
    const r2Id = e.dataTransfer.getData('application/x-gleedwave-r2-clip');
    if (!r2Id || !onDropR2ClipOnTrack) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, e.clientX - rect.left);
    const startSec = Number(Math.max(0, relX / zoomPxPerSec).toFixed(2));
    onDropR2ClipOnTrack(r2Id, trackId, startSec);
  };

  const zoomFactor = (zoomPxPerSec / 18).toFixed(1).replace(/\.0$/, '');

  return (
    <section className="audio-timeline-shell" aria-label="Multi-Track Timeline">
      {/* Compact Edit Header Controls Above Ruler */}
      <div className="audio-timeline-toolbar">
        <div className="audio-tl-tool-group">
          {/* Edit Mode Pills: SHUFFLE / SPOT / SLIP / GRID */}
          <div
            id="audio-edit-mode-group"
            className="audio-edit-mode-group"
            role="group"
            aria-label="Edit mode"
          >
            {EDIT_MODES.map((m) => (
              <button
                key={m.id}
                id={`audio-edit-mode-${m.id}`}
                type="button"
                className={`audio-edit-mode-pill ${editMode === m.id ? 'active' : ''}`}
                aria-pressed={editMode === m.id}
                onClick={() => onChangeEditMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Grid Resolution Selector */}
          <label className="audio-grid-res-wrap" title="Grid resolution">
            <span className="audio-grid-res-label">Grid</span>
            <select
              id="audio-grid-res-select"
              className="audio-grid-res-select mono"
              value={gridResolution}
              onChange={(e) => onChangeGridResolution(e.target.value as GridResolution)}
              aria-label="Grid resolution"
            >
              {GRID_RESOLUTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>

          <span className="audio-tl-divider" aria-hidden="true" />

          <button
            id="audio-tl-record-btn"
            type="button"
            className={`audio-tl-btn ${isRecording ? 'danger-active' : ''}`}
            onClick={onToggleRecordArm}
            title="Record / Punch-In"
            aria-label="Record or Arm track"
          >
            <Mic size={14} />
          </button>

          <button
            id="audio-tl-punch-btn"
            type="button"
            className={`audio-tl-pill-btn ${punchInEnabled ? 'active' : ''}`}
            onClick={onTogglePunchIn}
            title="Toggle Punch-In / Punch-Out range recording"
            aria-pressed={punchInEnabled}
          >
            <span>Punch {punchInEnabled ? `${punchInSec}–${punchOutSec}s` : 'Off'}</span>
          </button>

          <button
            id="audio-tl-split-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead"
            aria-label="Split clip at playhead"
          >
            <Scissors size={14} />
          </button>

          <button
            id="audio-tl-duplicate-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onDuplicateClip}
            title="Duplicate selected clip"
            aria-label="Duplicate selected clip"
          >
            <Copy size={14} />
          </button>

          <button
            id="audio-tl-delete-clip-btn"
            type="button"
            className="audio-tl-btn"
            disabled={!selectedClipId}
            onClick={onDeleteClip}
            title="Delete selected clip"
            aria-label="Delete selected clip"
          >
            <Trash2 size={14} />
          </button>

          <div className="audio-add-track-wrap" ref={addMenuRef}>
            <button
              id="audio-add-track-btn"
              type="button"
              className="audio-tl-add-btn"
              aria-expanded={addMenuOpen}
              onClick={() => setAddMenuOpen((v) => !v)}
            >
              <Plus size={14} />
              <span>Add Track</span>
            </button>

            {addMenuOpen && (
              <div className="audio-dropdown-menu" role="menu">
                {ADD_TRACK_KINDS.map((kind) => (
                  <button
                    key={kind}
                    id={`audio-add-track-${kind}`}
                    type="button"
                    role="menuitem"
                    className="audio-dropdown-item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onAddTrack(kind);
                    }}
                  >
                    <span
                      className="audio-color-dot"
                      style={{ backgroundColor: TRACK_KIND_META[kind].color }}
                    />
                    <TrackKindIcon kind={kind} size={13} />
                    <span>{TRACK_KIND_META[kind].label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="audio-tl-right-group">
          <button
            id="audio-dock-toggle-btn"
            type="button"
            className={`audio-tl-pill-toggle ${bottomDockOpen ? 'active' : ''}`}
            onClick={onToggleBottomDock}
            aria-pressed={bottomDockOpen}
            title="Toggle MIDI Editor / Memory Locations / Undo History Dock"
          >
            <PanelBottom size={13} />
            <span>MIDI</span>
          </button>

          <button
            id="audio-clips-toggle-btn"
            type="button"
            className={`audio-tl-pill-toggle ${clipsPanelOpen ? 'active' : ''}`}
            onClick={onToggleClipsPanel}
            aria-pressed={clipsPanelOpen}
            title="Toggle Clips Panel"
          >
            <Film size={13} />
            <span>Clips</span>
          </button>

          <button
            id="audio-snap-toggle"
            type="button"
            className={`audio-tl-btn ${snapEnabled ? 'active' : ''}`}
            onClick={onToggleSnap}
            title={snapEnabled ? 'Grid Snap ON' : 'Grid Snap OFF'}
            aria-label="Toggle Grid Snap"
            aria-pressed={snapEnabled}
          >
            <Magnet size={14} />
          </button>

          <div className="audio-tl-zoom">
            <input
              id="audio-tl-zoom-slider"
              type="range"
              min={10}
              max={90}
              step={1}
              value={zoomPxPerSec}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="audio-range compact"
              aria-label="Timeline horizontal zoom"
            />
            <span className="mono audio-tl-zoom-val">{zoomFactor}x</span>
          </div>
        </div>
      </div>

      {/* Main Split: Track Headers Column + Scrollable Lanes & Dual Ruler */}
      <div className="audio-timeline-grid">
        {/* Left: Track Headers */}
        <div className="audio-headers-col">
          <div className="audio-headers-corner pro-ruler-labels">
            <div className="audio-ruler-label-row">
              <span>Bars|Beats</span>
            </div>
            <div className="audio-ruler-label-row">
              <span>Min:Secs</span>
            </div>
            <div className="audio-ruler-label-row tempo">
              <span>Tempo</span>
              <button
                type="button"
                className="audio-marker-add-mini"
                onClick={() => onChangeBpm(Math.min(240, bpm + 2))}
                title="Add tempo point"
                aria-label="Add tempo point"
              >
                <Plus size={10} />
              </button>
            </div>
            <div className="audio-ruler-label-row meter">
              <span>Meter</span>
              <button
                type="button"
                className="audio-marker-add-mini"
                onClick={() => {
                  const idx = METER_OPTIONS.indexOf(meter);
                  onChangeMeter(METER_OPTIONS[(idx + 1) % METER_OPTIONS.length]);
                }}
                title="Cycle time signature"
                aria-label="Cycle time signature"
              >
                <Plus size={10} />
              </button>
            </div>
            <div className="audio-ruler-label-row markers">
              <span>Markers</span>
              <button
                id="audio-add-marker-ruler-btn"
                type="button"
                className="audio-marker-add-mini"
                onClick={onAddMarkerAtPlayhead}
                title="Add marker at playhead"
                aria-label="Add marker at playhead"
              >
                <Plus size={10} />
              </button>
            </div>
          </div>
          <div className="audio-headers-list">
            {tracks.map((track, idx) => {
              const selected = track.id === selectedTrackId;
              const lvl = trackLevels[track.id] ?? 0;
              const meterPct = Math.round(Math.min(100, lvl * 100));
              const isEditing = editingTrackId === track.id;
              const defaultView =
                track.kind === 'keys' || track.name.toLowerCase().includes('lead')
                  ? 'notes'
                  : 'waveform';

              return (
                <div key={track.id} className="audio-track-header-group">
                  <div
                    id={`audio-track-header-${track.id}`}
                    className={`audio-track-header sc-track-header ${selected ? 'selected' : ''} ${
                      track.muted ? 'muted' : ''
                    }`}
                    onClick={() => onSelectTrack(track.id)}
                  >
                    <span
                      className="sc-track-edge-stripe"
                      style={{ backgroundColor: track.color }}
                      aria-hidden="true"
                    />
                    <div className="audio-th-top">
                      <span
                        className="audio-th-icon"
                        style={{ color: track.color, borderColor: `${track.color}55`, background: `${track.color}18` }}
                      >
                        <TrackKindIcon kind={track.kind} size={13} />
                      </span>

                      <div className="audio-th-title-wrap">
                        {isEditing ? (
                          <input
                            type="text"
                            className="audio-th-rename-input"
                            value={editingDraft}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            onBlur={() => {
                              if (editingDraft.trim()) {
                                onRenameTrack(track.id, editingDraft.trim());
                              }
                              setEditingTrackId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                if (editingDraft.trim()) {
                                  onRenameTrack(track.id, editingDraft.trim());
                                }
                                setEditingTrackId(null);
                              } else if (e.key === 'Escape') {
                                setEditingTrackId(null);
                              }
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className="audio-th-name"
                            title="Double-click to rename track"
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingTrackId(track.id);
                              setEditingDraft(track.name);
                            }}
                          >
                            {track.name}
                          </button>
                        )}
                        <span className="audio-th-type">
                          {TRACK_KIND_META[track.kind].typeLabel}
                          {track.fx.sidechainSourceTrackId ? ' · SC' : ''}
                        </span>
                      </div>

                      <div className="audio-th-actions">
                        <button
                          type="button"
                          className="audio-th-mini-btn"
                          title="Open Track EQ"
                          aria-label={`Open EQ for ${track.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenTrackEq(track.id);
                          }}
                        >
                          <Sliders size={11} />
                        </button>
                        <button
                          type="button"
                          className="audio-th-mini-btn"
                          disabled={idx === 0}
                          title="Move track up"
                          aria-label={`Move ${track.name} up`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveTrack(track.id, -1);
                          }}
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="audio-th-mini-btn"
                          disabled={idx === tracks.length - 1}
                          title="Move track down"
                          aria-label={`Move ${track.name} down`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveTrack(track.id, 1);
                          }}
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          id={`audio-track-delete-${track.id}`}
                          type="button"
                          className="audio-th-mini-btn danger"
                          disabled={tracks.length <= 1}
                          title="Delete track"
                          aria-label={`Delete ${track.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTrack(track.id);
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>

                    <div className="audio-th-controls">
                      <button
                        id={`audio-track-arm-${track.id}`}
                        type="button"
                        className={`audio-ms-btn arm ${track.armed ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackArm(track.id);
                        }}
                        aria-pressed={track.armed}
                        title="Arm track for recording"
                      >
                        R
                      </button>

                      <button
                        type="button"
                        className={`audio-ms-btn input-mon ${track.inputMonitor ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTrackDetailsMobile(track.id);
                        }}
                        title="Input Monitor / Track Inspector"
                      >
                        I
                      </button>

                      <button
                        id={`audio-track-solo-${track.id}`}
                        type="button"
                        className={`audio-ms-btn solo ${track.solo ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSolo(track.id);
                        }}
                        aria-pressed={track.solo}
                        title="Solo track"
                      >
                        S
                      </button>

                      <button
                        id={`audio-track-mute-${track.id}`}
                        type="button"
                        className={`audio-ms-btn mute ${track.muted ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleMute(track.id);
                        }}
                        aria-pressed={track.muted}
                        title="Mute track"
                      >
                        M
                      </button>

                      <button
                        id={`audio-track-auto-${track.id}`}
                        type="button"
                        className={`audio-ms-btn auto ${track.automationVisible ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleAutomationLane(track.id);
                        }}
                        aria-pressed={track.automationVisible}
                        title="Toggle Automation Lane"
                      >
                        <Activity size={10} />
                      </button>

                      <button
                        id={`audio-track-spectrum-${track.id}`}
                        type="button"
                        className={`audio-ms-btn spectrum ${track.spectrumVisible ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSpectrumLane(track.id);
                        }}
                        aria-pressed={track.spectrumVisible}
                        title="Toggle Spectrum & Spot Heal Brush"
                      >
                        <Waves size={10} />
                      </button>

                      <button
                        id={`audio-track-takes-${track.id}`}
                        type="button"
                        className={`audio-ms-btn takes ${track.takesExpanded ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTakesExpanded(track.id);
                        }}
                        aria-pressed={track.takesExpanded}
                        title={`Take Lanes (${track.takes.length})`}
                      >
                        <Layers size={10} />
                      </button>

                      <input
                        id={`audio-track-vol-${track.id}`}
                        type="range"
                        min={-48}
                        max={6}
                        step={0.1}
                        value={track.volumeDb}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                        className="audio-range track-vol"
                        style={{ accentColor: track.color }}
                        aria-label={`${track.name} volume`}
                      />
                    </div>

                    <div className="sc-track-meta-row" onClick={(e) => e.stopPropagation()}>
                      <select
                        className="sc-track-view-select"
                        defaultValue={defaultView}
                        aria-label={`${track.name} view mode`}
                        onChange={(e) => {
                          if (e.target.value === 'volume' && !track.automationVisible) {
                            onToggleAutomationLane(track.id);
                          }
                        }}
                      >
                        <option value="waveform">waveform</option>
                        <option value="notes">notes</option>
                        <option value="volume">volume</option>
                      </select>
                      <span className="sc-track-pill dyn">dyn</span>
                      <span className="sc-track-pill read">{track.automationMode || 'read'}</span>
                      <span className="audio-th-db mono">{track.volumeDb.toFixed(1)}</span>
                    </div>

                    <div className="audio-th-meter" aria-hidden="true">
                      <div
                        className="audio-th-meter-fill"
                        style={{ width: `${meterPct}%`, backgroundColor: track.color }}
                      />
                    </div>
                  </div>

                  {/* Automation Header Sub-row */}
                  {track.automationVisible && (
                    <div className="audio-sub-header automation">
                      <select
                        id={`audio-auto-param-${track.id}`}
                        className="audio-sub-select"
                        value={track.activeAutomationParam || 'volume'}
                        onChange={(e) =>
                          onChangeAutomationParam(track.id, e.target.value as AutomationParam)
                        }
                        aria-label={`${track.name} automation parameter`}
                      >
                        {AUTOMATION_PARAMS.map((p) => (
                          <option key={p} value={p}>
                            {AUTOMATION_PARAM_META[p].label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="audio-sub-mini-btn"
                        onClick={() =>
                          onUpdateAutomationPoints(
                            track.id,
                            track.activeAutomationParam || 'volume',
                            [],
                          )
                        }
                        title="Clear automation points"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  {/* Spectrum & Spot Heal Header Sub-row */}
                  {track.spectrumVisible && (
                    <div className="audio-sub-header spectrum">
                      <div className="audio-spectrum-head-row">
                        <span className="audio-spectrum-head-title">Spectrum · Spot Heal</span>
                        <select
                          id={`audio-heal-atten-${track.id}`}
                          className="audio-sub-select compact"
                          value={brushAttenuationDb}
                          onChange={(e) => setBrushAttenuationDb(Number(e.target.value))}
                          aria-label="Spot Heal Attenuation"
                        >
                          <option value={-12}>-12 dB</option>
                          <option value={-24}>-24 dB</option>
                          <option value={-40}>-40 dB</option>
                        </select>
                      </div>
                      <div className="audio-spectrum-head-row">
                        <span className="mono audio-spectrum-count">
                          {track.spectralRegions.length} heal
                          {track.spectralRegions.length === 1 ? '' : 's'}
                        </span>
                        <button
                          id={`audio-heal-clear-${track.id}`}
                          type="button"
                          className="audio-sub-mini-btn"
                          disabled={track.spectralRegions.length === 0}
                          onClick={() => onClearSpectralRegions(track.id)}
                          title="Clear all spectral repair regions"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Take Lanes Header Sub-rows */}
                  {track.takesExpanded && (
                    <div className="audio-takes-headers">
                      <div className="audio-sub-header takes-bar">
                        <span>Takes ({track.takes.length})</span>
                        <div className="audio-takes-bar-btns">
                          <button
                            id={`audio-add-take-${track.id}`}
                            type="button"
                            className="audio-sub-mini-btn"
                            onClick={() => onAddTakeToTrack(track.id)}
                          >
                            + Take
                          </button>
                          <button
                            id={`audio-build-comp-${track.id}`}
                            type="button"
                            className="audio-sub-mini-btn primary"
                            disabled={track.takes.length === 0}
                            onClick={() => onBuildCompToTrack(track.id)}
                          >
                            Comp
                          </button>
                        </div>
                      </div>
                      {track.takes.map((take) => (
                        <div key={take.id} className="audio-sub-header take-row">
                          <span
                            className="audio-color-dot"
                            style={{ backgroundColor: take.color }}
                          />
                          <span className="audio-take-label">{take.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Aux & Master Volume Lane Headers */}
            <div className="audio-track-header-group">
              <div className="audio-track-header sc-track-header sc-bus-header">
                <span className="sc-track-edge-stripe" style={{ backgroundColor: '#8b94a5' }} aria-hidden="true" />
                <div className="audio-th-top">
                  <span className="audio-th-name">Verb</span>
                  <span className="audio-th-type">Aux</span>
                </div>
                <div className="sc-track-meta-row">
                  <span className="sc-track-pill">volume</span>
                  <span className="sc-track-pill dyn">dyn</span>
                  <span className="sc-track-pill read">read</span>
                </div>
              </div>
            </div>
            <div className="audio-track-header-group">
              <div className="audio-track-header sc-track-header sc-bus-header">
                <span className="sc-track-edge-stripe" style={{ backgroundColor: '#94a3b8' }} aria-hidden="true" />
                <div className="audio-th-top">
                  <span className="audio-th-name">Master 1</span>
                  <span className="audio-th-type">Master</span>
                </div>
                <div className="sc-track-meta-row">
                  <span className="sc-track-pill">volume</span>
                  <span className="sc-track-pill read">read</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Scrollable Ruler + Clip Lanes + Sub-lanes + Playhead */}
        <div className="audio-lanes-scroll" ref={lanesScrollRef}>
          <div className="audio-lanes-inner" style={{ width: `${timelineWidthPx}px` }}>
            {/* Dual Ruler (Bars|Beats + Min:Secs) + Tempo / Meter / Markers Lanes */}
            <div
              id="audio-timeline-ruler"
              ref={rulerRef}
              className="audio-ruler pro-dual-ruler"
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerCancel={handleRulerPointerUp}
            >
              {/* Row 1: Bars|Beats */}
              <div className="audio-ruler-row bars">
                {punchInEnabled && (
                  <div
                    className="audio-punch-range-bar"
                    style={{
                      left: `${punchInSec * zoomPxPerSec}px`,
                      width: `${Math.max(12, (punchOutSec - punchInSec) * zoomPxPerSec)}px`,
                    }}
                    title={`Punch-In: ${punchInSec}s – ${punchOutSec}s`}
                  >
                    <span>PUNCH IN/OUT</span>
                  </div>
                )}
                {barTicks.map((bt) => (
                  <div
                    key={bt.bar}
                    className="audio-ruler-tick bar"
                    style={{ left: `${bt.sec * zoomPxPerSec}px` }}
                  >
                    <span className="mono">{bt.bar}</span>
                  </div>
                ))}
              </div>

              {/* Row 2: Min:Secs */}
              <div className="audio-ruler-row time">
                {ticks.map((sec) => (
                  <div
                    key={sec}
                    className="audio-ruler-tick"
                    style={{ left: `${sec * zoomPxPerSec}px` }}
                  >
                    <span className="mono">{formatShortTime(sec)}</span>
                  </div>
                ))}
              </div>

              {/* Row 3: Tempo Lane */}
              <div
                className="audio-ruler-row tempo sc-tempo-bar"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  id="audio-tempo-lane-pill"
                  type="button"
                  className="audio-lane-chip tempo mono"
                  onClick={() => {
                    const presets = [96, 104, 110, 120, 128, 140];
                    const idx = presets.indexOf(bpm);
                    onChangeBpm(presets[(idx + 1) % presets.length]);
                  }}
                  title="Click to cycle project tempo"
                >
                  ♩ {bpm}
                </button>
              </div>

              {/* Row 4: Meter Lane */}
              <div
                className="audio-ruler-row meter sc-meter-bar"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  id="audio-meter-lane-pill"
                  type="button"
                  className="audio-lane-chip meter mono"
                  onClick={() => {
                    const idx = METER_OPTIONS.indexOf(meter);
                    onChangeMeter(METER_OPTIONS[(idx + 1) % METER_OPTIONS.length]);
                  }}
                  title="Click to cycle time signature"
                >
                  {meter}
                </button>
              </div>

              {/* Row 5: Clickable Yellow Markers Span Lane */}
              <div
                id="audio-markers-lane"
                className="audio-ruler-row markers sc-markers-bar"
                onPointerDown={(e) => e.stopPropagation()}
              >
                {(() => {
                  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
                  return sorted.map((mk, mIdx) => {
                    const nextSec = sorted[mIdx + 1]?.timeSec ?? Math.max(mk.timeSec + 12, totalDurationSec);
                    const leftPx = mk.timeSec * zoomPxPerSec;
                    const widthPx = Math.max(64, (nextSec - mk.timeSec) * zoomPxPerSec - 2);
                    return (
                      <button
                        key={mk.id}
                        id={`audio-marker-${mk.id}`}
                        type="button"
                        className="audio-marker-flag sc-marker-span"
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        onClick={() => onJumpToMarker(mk)}
                        title={`Jump to ${mk.name} (${formatShortTime(mk.timeSec)})`}
                      >
                        <Flag size={9} />
                        <span>{mk.name}</span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Track Lanes */}
            <div className="audio-lanes-body">
              {tracks.map((track) => {
                const selected = track.id === selectedTrackId;
                const trackClips = clips.filter((c) => c.trackId === track.id);
                const crossfades = computeTrackCrossfades(trackClips);
                const sortedClips = [...trackClips].sort((a, b) => a.startSec - b.startSec);
                const overlaps: { leftPx: number; widthPx: number; key: string }[] = [];
                for (let i = 0; i < sortedClips.length - 1; i += 1) {
                  const a = sortedClips[i];
                  const b = sortedClips[i + 1];
                  const aEnd = a.startSec + a.durationSec;
                  if (aEnd > b.startSec + 0.05) {
                    overlaps.push({
                      key: `${a.id}-${b.id}`,
                      leftPx: b.startSec * zoomPxPerSec,
                      widthPx: Math.max(8, (aEnd - b.startSec) * zoomPxPerSec),
                    });
                  }
                }

                return (
                  <div key={track.id} className="audio-track-lane-group">
                    <div
                      className={`audio-track-lane ${selected ? 'selected' : ''} ${
                        track.muted ? 'muted' : ''
                      }`}
                      onClick={() => onSelectTrack(track.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleLaneDrop(e, track.id)}
                    >
                      {trackClips.map((clip) => {
                        const isClipSel = clip.id === selectedClipId;
                        const leftPx = clip.startSec * zoomPxPerSec;
                        const widthPx = Math.max(44, clip.durationSec * zoomPxPerSec);
                        const cf = crossfades.get(clip.id);
                        const fadeInPx = Math.min(
                          widthPx * 0.45,
                          Math.max(clip.fadeInSec || 0, cf?.autoFadeInSec || 0) * zoomPxPerSec,
                        );
                        const fadeOutPx = Math.min(
                          widthPx * 0.45,
                          Math.max(clip.fadeOutSec || 0, cf?.autoFadeOutSec || 0) * zoomPxPerSec,
                        );

                        return (
                          <div
                            key={clip.id}
                            id={`audio-clip-${clip.id}`}
                            className={`audio-clip ${isClipSel ? 'selected' : ''}`}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                              borderColor: track.color,
                              background: `linear-gradient(180deg, ${track.color}2b 0%, ${track.color}14 100%)`,
                            }}
                            onPointerDown={(e) => handleClipPointerDown(e, clip)}
                            onPointerMove={(e) => handleClipPointerMove(e, clip)}
                            onPointerUp={handleClipPointerUp}
                            onPointerCancel={handleClipPointerUp}
                          >
                            <span
                              className="audio-clip-accent-bar"
                              style={{ backgroundColor: track.color }}
                            />

                            {/* Non-destructive Fade-In & Fade-Out SVG overlays */}
                            {fadeInPx > 2 && (
                              <svg
                                className="audio-fade-overlay left"
                                width={fadeInPx}
                                height={74}
                                viewBox={`0 0 ${fadeInPx} 74`}
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <path
                                  d={
                                    clip.fadeCurve === 'equal-power'
                                      ? `M 0 0 L ${fadeInPx} 0 Q ${fadeInPx * 0.35} 18 0 74 Z`
                                      : `M 0 0 L ${fadeInPx} 0 L 0 74 Z`
                                  }
                                  fill="rgba(7, 10, 16, 0.46)"
                                />
                              </svg>
                            )}
                            {fadeOutPx > 2 && (
                              <svg
                                className="audio-fade-overlay right"
                                width={fadeOutPx}
                                height={74}
                                viewBox={`0 0 ${fadeOutPx} 74`}
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <path
                                  d={
                                    clip.fadeCurve === 'equal-power'
                                      ? `M 0 0 L ${fadeOutPx} 0 L ${fadeOutPx} 74 Q ${fadeOutPx * 0.65} 18 0 0 Z`
                                      : `M 0 0 L ${fadeOutPx} 0 L ${fadeOutPx} 74 Z`
                                  }
                                  fill="rgba(7, 10, 16, 0.46)"
                                />
                              </svg>
                            )}

                            {/* Draggable Fade-In & Fade-Out Corner Handles */}
                            <div
                              id={`audio-fade-in-${clip.id}`}
                              className="audio-fade-handle left"
                              style={{ left: `${Math.max(2, fadeInPx - 4)}px` }}
                              title={`Fade In: ${(clip.fadeInSec || 0).toFixed(2)}s (drag)`}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id, clip.trackId);
                                setDragFade({
                                  clipId: clip.id,
                                  edge: 'in',
                                  startClientX: e.clientX,
                                  origFadeIn: clip.fadeInSec || 0,
                                  origFadeOut: clip.fadeOutSec || 0,
                                  durationSec: clip.durationSec,
                                });
                                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                              }}
                            />
                            <div
                              id={`audio-fade-out-${clip.id}`}
                              className="audio-fade-handle right"
                              style={{ right: `${Math.max(2, fadeOutPx - 4)}px` }}
                              title={`Fade Out: ${(clip.fadeOutSec || 0).toFixed(2)}s (drag)`}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id, clip.trackId);
                                setDragFade({
                                  clipId: clip.id,
                                  edge: 'out',
                                  startClientX: e.clientX,
                                  origFadeIn: clip.fadeInSec || 0,
                                  origFadeOut: clip.fadeOutSec || 0,
                                  durationSec: clip.durationSec,
                                });
                                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                              }}
                            />

                            <div className="audio-clip-header">
                              <span className="audio-clip-name">{clip.name}</span>
                              <div className="audio-clip-badges">
                                {clip.warpEnabled && (
                                  <span className="audio-clip-tag warp">WARP</span>
                                )}
                                {clip.pitchSemitones !== 0 && (
                                  <span className="audio-clip-tag pitch">
                                    {clip.pitchSemitones > 0
                                      ? `+${clip.pitchSemitones}st`
                                      : `${clip.pitchSemitones}st`}
                                  </span>
                                )}
                                {clip.autoTuneEnabled && (
                                  <span className="audio-clip-tag autotune">AT</span>
                                )}
                                <button
                                  type="button"
                                  className="audio-clip-fx-badge"
                                  style={{ backgroundColor: `${track.color}38`, color: '#ffffff' }}
                                  title={`Open Pro EQ for ${track.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenTrackEq(track.id);
                                  }}
                                >
                                  <Disc3 size={10} />
                                  <span>EQ</span>
                                </button>
                              </div>
                            </div>

                            <div className="audio-clip-wave-wrap">
                              {track.kind === 'keys' || track.name.toLowerCase().includes('lead') ? (
                                <svg
                                  className="audio-clip-wave-svg"
                                  viewBox="0 0 120 44"
                                  preserveAspectRatio="none"
                                  aria-hidden="true"
                                >
                                  {[
                                    { x: 4, y: 10, w: 12 },
                                    { x: 10, y: 24, w: 14 },
                                    { x: 22, y: 16, w: 11 },
                                    { x: 35, y: 8, w: 15 },
                                    { x: 42, y: 28, w: 12 },
                                    { x: 56, y: 18, w: 14 },
                                    { x: 72, y: 12, w: 13 },
                                    { x: 80, y: 26, w: 16 },
                                    { x: 98, y: 14, w: 18 },
                                  ].map((n, ni) => (
                                    <rect
                                      key={ni}
                                      x={n.x}
                                      y={n.y}
                                      width={n.w}
                                      height={4}
                                      rx={1}
                                      fill={track.color}
                                      opacity={0.92}
                                    />
                                  ))}
                                </svg>
                              ) : (
                                <ClipWaveformSvg peaks={clip.peaks} color={track.color} />
                              )}
                            </div>

                            <span className="sc-clip-gain-badge mono">
                              {`${(clip.gainDb ?? 0) >= 0 ? '+' : ''}${(clip.gainDb ?? 0).toFixed(1)} dB`}
                            </span>
                          </div>
                        );
                      })}

                      {/* Automatic Crossfade X-Curve Overlays */}
                      {overlaps.map((ov) => (
                        <svg
                          key={ov.key}
                          className="audio-crossfade-x"
                          style={{ left: `${ov.leftPx}px`, width: `${ov.widthPx}px` }}
                          viewBox="0 0 100 74"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <line x1="0" y1="6" x2="100" y2="68" stroke="#facc15" strokeWidth="2" />
                          <line x1="0" y1="68" x2="100" y2="6" stroke="#22d3ee" strokeWidth="2" />
                        </svg>
                      ))}
                    </div>

                    {/* Interactive Automation Lane */}
                    {track.automationVisible && (
                      <div className="audio-automation-lane">
                        <AutomationLaneSvg
                          track={track}
                          timelineWidthPx={timelineWidthPx}
                          zoomPxPerSec={zoomPxPerSec}
                          onChangePoints={(pts) =>
                            onUpdateAutomationPoints(
                              track.id,
                              track.activeAutomationParam || 'volume',
                              pts,
                            )
                          }
                        />
                      </div>
                    )}

                    {/* Interactive STFT Spectrogram & Spot Heal Brush Lane */}
                    {track.spectrumVisible && (
                      <SpectrogramLane
                        track={track}
                        trackClips={trackClips}
                        zoomPxPerSec={zoomPxPerSec}
                        timelineWidth={timelineWidthPx}
                        brushAttenuationDb={brushAttenuationDb}
                        onAddRegion={(region) => onAddSpectralRegion(track.id, region)}
                        onDeleteRegion={(regionId) => onDeleteSpectralRegion(track.id, regionId)}
                      />
                    )}

                    {/* Expandable Take Lanes with Click-Drag Comping */}
                    {track.takesExpanded && (
                      <div className="audio-takes-lanes">
                        <div className="audio-takes-spacer-lane">
                          <span>Click &amp; drag across any take below to swipe-comp sections</span>
                        </div>
                        {track.takes.map((take) => {
                          const leftPx = take.startSec * zoomPxPerSec;
                          const widthPx = Math.max(48, take.durationSec * zoomPxPerSec);
                          const activeComps = track.compSections.filter(
                            (cs) => cs.takeId === take.id,
                          );
                          return (
                            <div
                              key={take.id}
                              id={`audio-take-lane-${take.id}`}
                              className="audio-take-lane"
                              onPointerDown={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const sec = Math.max(
                                  0,
                                  Number(((e.clientX - rect.left) / zoomPxPerSec).toFixed(2)),
                                );
                                setCompSwipe({ trackId: track.id, takeId: take.id, startSec: sec });
                              }}
                              onPointerUp={(e) => {
                                if (!compSwipe || compSwipe.takeId !== take.id) return;
                                const rect = e.currentTarget.getBoundingClientRect();
                                const endRaw = Math.max(
                                  0,
                                  Number(((e.clientX - rect.left) / zoomPxPerSec).toFixed(2)),
                                );
                                const s = Math.min(compSwipe.startSec, endRaw);
                                const en = Math.max(compSwipe.startSec, endRaw);
                                const finalEnd = en - s < 0.4 ? s + Math.min(4, take.durationSec) : en;
                                onSelectTakeCompRange(track.id, take.id, s, finalEnd);
                                setCompSwipe(null);
                              }}
                            >
                              <div
                                className="audio-take-clip"
                                style={{
                                  left: `${leftPx}px`,
                                  width: `${widthPx}px`,
                                  borderColor: `${take.color}88`,
                                }}
                              >
                                <span className="audio-take-clip-name">{take.name}</span>
                                <ClipWaveformSvg peaks={take.peaks} color={take.color} />
                              </div>
                              {activeComps.map((cs) => (
                                <div
                                  key={cs.id}
                                  className="audio-comp-highlight"
                                  style={{
                                    left: `${cs.startSec * zoomPxPerSec}px`,
                                    width: `${Math.max(10, (cs.endSec - cs.startSec) * zoomPxPerSec)}px`,
                                  }}
                                  title={`Comp active: ${cs.startSec.toFixed(1)}s – ${cs.endSec.toFixed(1)}s`}
                                />
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Verb Aux & Master 1 Volume Lanes */}
              <div className="audio-track-lane-group">
                <div className="audio-track-lane sc-bus-volume-lane">
                  <span className="sc-bus-lane-tag">volume</span>
                  <div className="sc-bus-volume-line" aria-hidden="true" />
                </div>
              </div>
              <div className="audio-track-lane-group">
                <div className="audio-track-lane sc-bus-volume-lane">
                  <span className="sc-bus-lane-tag">volume</span>
                  <div className="sc-bus-volume-line" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Playhead Needle */}
            <div
              className="audio-playhead"
              style={{ transform: `translateX(${playheadLeftPx}px)` }}
              aria-hidden="true"
            >
              <span className="audio-playhead-cap" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
