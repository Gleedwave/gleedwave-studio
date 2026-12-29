import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Power,
  Radio,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  MIXER_INSERT_META,
  type AudioBus,
  type DawTrack,
  type MixerInsertPluginId,
  type SpatialPosition,
  type TrackFxConfig,
} from '../types';
import { SpatialRendererPanel } from './SpatialRendererPanel';

interface ProMixerViewProps {
  tracks: DawTrack[];
  buses: AudioBus[];
  selectedTrackId: string | null;
  focusRequestSeq?: number;
  trackLevels: Record<string, number>;
  trackStereoLevels: Record<string, { l: number; r: number }>;
  masterVolumeDb: number;
  masterLevel: number;
  masterStereoLevel: { l: number; r: number };
  masterLoudness: { lufs: number; truePeakDb: number };
  onSelectTrack: (trackId: string, openDetails?: boolean) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onTogglePfl: (trackId: string) => void;
  onTogglePhaseInvert: (trackId: string) => void;
  onToggleTrackVisibility: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onChangeTrackPan: (trackId: string, pan: number) => void;
  onUpdateTrackSpatialPos: (trackId: string, pos: SpatialPosition) => void;
  onChangeTrackIo: (
    trackId: string,
    patch: Partial<Pick<DawTrack, 'inputSource' | 'inputSourceB' | 'outputBusId' | 'outputBusIdB'>>,
  ) => void;
  onSetTrackInsertSlot: (
    trackId: string,
    slotIndex: number,
    pluginId: MixerInsertPluginId | null,
  ) => void;
  onToggleTrackInsertBypass: (trackId: string, slotIndex: number) => void;
  onMoveTrackInsertSlot: (trackId: string, slotIndex: number, dir: -1 | 1) => void;
  onChangeTrackSendLevel: (trackId: string, busId: string, level: number) => void;
  onChangeTrackFx: (trackId: string, patch: Partial<TrackFxConfig>) => void;
  onOpenTrackEq: (trackId: string) => void;
  onOpenMasterEq: () => void;
  onOpenTrackDetails: (trackId: string) => void;
  onChangeMasterVolume: (db: number) => void;
  onClose: () => void;
}

const INSERT_PLUGIN_LIST: MixerInsertPluginId[] = [
  'eq',
  'compressor',
  'rnnoise',
  'convolutionReverb',
  'delay',
  'chorus',
  'saturation',
  'deEsser',
  'noiseGate',
  'limiter',
];

const INPUT_SOURCES = [
  'Off',
  '1 Line 0',
  '2 Line 0',
  'In 1',
  'In 2',
  'In 1-2',
  'Mic 1',
  'Inst 1',
];

const FADER_TICKS = ['0', '-6', '-12', '-24', '-48'];
const MASTER_TICKS = ['0', '-6', '-12', '-24', '-36', '-48'];
const PHYSICAL_OUTS = ['1 Out', '2 Out', '3 Out', '4 Out', 'Off'];

function formatDbPill(db: number): string {
  if (db <= -59.5) return '-inf dB';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

function estimateTrackLatencySamples(track: DawTrack): number {
  let samples = 0;
  if (track.fx.enhanceVoiceEnabled && !track.fx.enhanceVoiceBypass) samples += 480;
  if (track.fx.reverbMix > 0.01) samples += 256;
  if (track.fx.limiterEnabled || track.eq.limiterEnabled) samples += 64;
  return samples;
}

function isStereoTrack(track: DawTrack): boolean {
  return (
    track.inputSource === 'In 1-2' ||
    track.kind === 'drums' ||
    track.kind === 'synth' ||
    track.kind === 'keys'
  );
}

/**
 * Interactive Rotary Pan Knob (vertical drag to rotate, double-click to reset to center).
 */
function RotaryPanKnob({
  value,
  onChange,
  defaultValue = 0,
  ariaLabel,
  tintColor,
}: {
  value: number; // -1..+1
  onChange: (next: number) => void;
  defaultValue?: number;
  ariaLabel: string;
  tintColor?: string;
}) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(-1, Math.min(1, value));
  const angleDeg = clamped * 135; // -135deg .. +135deg
  const numericVal = Math.round(clamped * 64);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: clamped };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const next = Math.max(-1, Math.min(1, dragRef.current.startVal + dy / 72));
    onChange(Number(next.toFixed(2)));
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="desk-knob-wrap"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={-64}
      aria-valuemax={64}
      aria-valuenow={numericVal}
      title={`${ariaLabel}: ${numericVal === 0 ? 'Center' : numericVal < 0 ? `${Math.abs(numericVal)} L` : `${numericVal} R`} (drag vertically, double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          onChange(Number(Math.min(1, clamped + 0.05).toFixed(2)));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onChange(Number(Math.max(-1, clamped - 0.05).toFixed(2)));
        } else if (e.key === '0' || e.key === 'Home') {
          e.preventDefault();
          onChange(defaultValue);
        }
      }}
    >
      <svg className="desk-knob-svg" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="13" className="desk-knob-ring" />
        <circle cx="16" cy="16" r="10.5" className="desk-knob-body" />
        <g transform={`rotate(${angleDeg} 16 16)`}>
          <line
            x1="16"
            y1="16"
            x2="16"
            y2="6.5"
            stroke={tintColor ?? '#22d3ee'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
        <circle cx="16" cy="16" r="2" className="desk-knob-cap" />
      </svg>
      <span className="desk-knob-val mono">
        {numericVal === 0 ? 'C' : numericVal < 0 ? `${numericVal}` : `+${numericVal}`}
      </span>
    </div>
  );
}

export function ProMixerView({
  tracks,
  buses,
  selectedTrackId,
  focusRequestSeq = 0,
  trackLevels,
  trackStereoLevels,
  masterVolumeDb,
  masterLevel,
  masterStereoLevel,
  masterLoudness,
  onSelectTrack,
  onToggleMute,
  onToggleSolo,
  onTogglePfl,
  onTogglePhaseInvert,
  onToggleTrackVisibility,
  onChangeTrackVolume,
  onChangeTrackPan,
  onUpdateTrackSpatialPos,
  onChangeTrackIo,
  onSetTrackInsertSlot,
  onToggleTrackInsertBypass,
  onMoveTrackInsertSlot,
  onChangeTrackSendLevel,
  onChangeTrackFx,
  onOpenTrackEq,
  onOpenMasterEq,
  onOpenTrackDetails,
  onChangeMasterVolume,
  onClose,
}: ProMixerViewProps) {
  const [rendererOpen, setRendererOpen] = useState(false);
  const [masterLinked, setMasterLinked] = useState(true);
  const [masterTrimR, setMasterTrimR] = useState(0); // dB offset for R when unlinked
  const [masterOutL, setMasterOutL] = useState('1 Out');
  const [masterOutR, setMasterOutR] = useState('2 Out');
  const [stereoPanWidth, setStereoPanWidth] = useState<Record<string, number>>({});
  const [peakHolds, setPeakHolds] = useState<Record<string, { l: number; r: number }>>({});
  const [masterPeakHold, setMasterPeakHold] = useState<{ l: number; r: number }>({ l: 0, r: 0 });

  const [activeInsertModal, setActiveInsertModal] = useState<{
    trackId: string;
    slotIndex: number;
  } | null>(null);
  const [activeAuxModalTrackId, setActiveAuxModalTrackId] = useState<string | null>(null);

  const stripRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Scroll selected strip into view when requested from Track Details "Open Mixer"
  useEffect(() => {
    if (!selectedTrackId || focusRequestSeq === 0) return;
    const el = stripRefs.current[selectedTrackId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedTrackId, focusRequestSeq]);

  // Smooth peak-hold decay synced to 60fps stereo level updates
  useEffect(() => {
    setPeakHolds((prev) => {
      let changed = false;
      const next: Record<string, { l: number; r: number }> = { ...prev };
      for (const track of tracks) {
        const st = trackStereoLevels[track.id];
        const fallback = trackLevels[track.id] ?? 0;
        const l = st ? st.l : fallback;
        const r = st ? st.r : fallback * 0.95;
        const cur = prev[track.id] ?? { l: 0, r: 0 };
        const nl = l >= cur.l ? l : Math.max(0, cur.l - 0.014);
        const nr = r >= cur.r ? r : Math.max(0, cur.r - 0.014);
        if (Math.abs(nl - cur.l) > 0.001 || Math.abs(nr - cur.r) > 0.001) {
          next[track.id] = { l: nl, r: nr };
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    const ml = masterStereoLevel.l || masterLevel;
    const mr = masterStereoLevel.r || masterLevel * 0.96;
    setMasterPeakHold((prev) => ({
      l: ml >= prev.l ? ml : Math.max(0, prev.l - 0.014),
      r: mr >= prev.r ? mr : Math.max(0, prev.r - 0.014),
    }));
  }, [tracks, trackLevels, trackStereoLevels, masterLevel, masterStereoLevel]);

  const visibleTracks = useMemo(
    () => tracks.filter((t) => !t.hiddenInMixer),
    [tracks],
  );

  const objectCount = useMemo(
    () => tracks.filter((t) => t.spatialMode === 'object').length,
    [tracks],
  );

  const pflTracksCount = useMemo(
    () => tracks.filter((t) => Boolean(t.pfl)).length,
    [tracks],
  );

  const modalTrack = useMemo(() => {
    const id = activeInsertModal?.trackId ?? activeAuxModalTrackId;
    return id ? tracks.find((t) => t.id === id) ?? null : null;
  }, [activeInsertModal, activeAuxModalTrackId, tracks]);

  const activeInsertPluginId =
    activeInsertModal && modalTrack
      ? modalTrack.insertSlots[activeInsertModal.slotIndex] ?? null
      : null;

  const activeInsertBypassed =
    activeInsertModal && modalTrack
      ? Boolean(modalTrack.insertBypassed?.[activeInsertModal.slotIndex])
      : false;

  const masterDbL = masterVolumeDb;
  const masterDbR = masterLinked
    ? masterVolumeDb
    : Math.max(-60, Math.min(6, masterVolumeDb + masterTrimR));

  const masterMeterL = Math.round(Math.min(100, (masterStereoLevel.l || masterLevel) * 100));
  const masterMeterR = Math.round(
    Math.min(100, (masterStereoLevel.r || masterLevel * 0.96) * 100),
  );

  const scrollToTrack = (trackId: string, openDetails = false) => {
    onSelectTrack(trackId, openDetails);
    const el = stripRefs.current[trackId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  return (
    <section
      id="audio-mixer-view"
      className="audio-mixer-shell desk-console"
      aria-label="Pro Channel-Strip Mixer Console"
    >
      {/* Top Console Header Bar */}
      <div className="audio-mixer-head desk-head">
        <div className="audio-drawer-title">
          <SlidersHorizontal size={15} />
          <span>SoundCraft Mix Console</span>
          <span className="desk-head-sub mono">
            {visibleTracks.length}/{tracks.length} Channels · 48 kHz
          </span>
        </div>

        <div className="audio-mixer-head-right">
          {pflTracksCount > 0 && (
            <span className="desk-pfl-active-badge mono">PFL ACTIVE ({pflTracksCount})</span>
          )}

          <button
            id="audio-mixer-renderer-btn"
            type="button"
            className={`audio-renderer-toggle-btn ${rendererOpen ? 'active' : ''}`}
            onClick={() => setRendererOpen((v) => !v)}
            aria-pressed={rendererOpen}
          >
            <Radio size={13} />
            <span>7.1.4 Renderer</span>
            <em className="mono">{objectCount}</em>
          </button>

          <div className="audio-mixer-lufs-badge mono">
            <span>
              {masterLoudness.lufs <= -58 ? '--.-' : masterLoudness.lufs.toFixed(1)} LUFS
            </span>
            <span>·</span>
            <span>
              {masterLoudness.truePeakDb <= -58 ? '--.-' : masterLoudness.truePeakDb.toFixed(1)}{' '}
              dBTP
            </span>
          </div>

          <button
            type="button"
            className="audio-mini-close-btn"
            onClick={onClose}
            aria-label="Close Mixer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* 3-Column Desk Layout: Far-left Tracks List | Horizontal Scrolling Strips | Pinned Master Strip */}
      <div className="desk-body">
        {/* 1. Far-Left Tracks Sidebar */}
        <aside id="audio-mixer-tracks-list" className="desk-tracks-sidebar" aria-label="Mixer Tracks">
          <div className="desk-sidebar-head">
            <span>Tracks</span>
            <span className="mono">{tracks.length}</span>
          </div>
          <div className="desk-sidebar-list">
            {tracks.map((track, idx) => {
              const selected = track.id === selectedTrackId;
              const hidden = Boolean(track.hiddenInMixer);
              return (
                <div
                  key={track.id}
                  id={`audio-mixer-track-row-${track.id}`}
                  className={`desk-sidebar-item ${selected ? 'selected' : ''} ${hidden ? 'hidden-strip' : ''}`}
                >
                  <button
                    type="button"
                    className="desk-sidebar-select"
                    onClick={() => scrollToTrack(track.id, false)}
                    title={`Channel ${idx + 1}: ${track.name}`}
                  >
                    <span
                      className="desk-sidebar-dot"
                      style={{ backgroundColor: track.color }}
                    />
                    <span className="desk-sidebar-label">
                      <em className="mono">Ch {idx + 1}</em> {track.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="desk-sidebar-eye"
                    onClick={() => onToggleTrackVisibility(track.id)}
                    title={hidden ? 'Show channel strip' : 'Hide channel strip'}
                    aria-label={`${hidden ? 'Show' : 'Hide'} ${track.name} in mixer`}
                  >
                    {hidden ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        {/* 2. Main Horizontal Scrolling Channel Strips Area */}
        <div id="audio-mixer-strips-scroll" className="desk-strips-scroll">
          {visibleTracks.map((track, visIdx) => {
            const trackIndex = tracks.findIndex((t) => t.id === track.id);
            const selected = track.id === selectedTrackId;
            const stereo = trackStereoLevels[track.id];
            const fallbackLvl = trackLevels[track.id] ?? 0;
            const lvlL = Math.round(Math.min(100, (stereo ? stereo.l : fallbackLvl) * 100));
            const lvlR = Math.round(
              Math.min(100, (stereo ? stereo.r : fallbackLvl * 0.94) * 100),
            );
            const hold = peakHolds[track.id] ?? { l: 0, r: 0 };
            const dualPan = isStereoTrack(track);
            const panSpread = stereoPanWidth[track.id] ?? 0.5;
            const panLVal = Math.max(-1, Math.min(1, track.pan - (dualPan ? panSpread * 0.5 : 0)));
            const panRVal = Math.max(-1, Math.min(1, track.pan + (dualPan ? panSpread * 0.5 : 0)));
            const activeSendsCount = buses.filter((b) => (track.sends?.[b.id] ?? 0) > 0.01).length;
            const latencySamples = estimateTrackLatencySamples(track);

            return (
              <div
                key={track.id}
                ref={(el) => {
                  stripRefs.current[track.id] = el;
                }}
                id={`audio-mixer-strip-${track.id}`}
                className={`desk-strip ${selected ? 'selected' : ''}`}
                style={{ '--strip-tint': track.color } as React.CSSProperties}
                onClick={() => onSelectTrack(track.id, false)}
              >
                {/* Color-Coded Top Header Bar (click to select & open Track Details) */}
                <button
                  id={`audio-mixer-strip-header-${track.id}`}
                  type="button"
                  className="desk-strip-header"
                  style={{
                    borderTopColor: track.color,
                    background: `linear-gradient(180deg, ${track.color}38 0%, ${track.color}14 100%)`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTrack(track.id, true);
                  }}
                  title={`Click to select ${track.name} and open Track Details`}
                >
                  <span className="desk-strip-ch mono">Ch {trackIndex >= 0 ? trackIndex + 1 : visIdx + 1}</span>
                  <span className="desk-strip-name">{track.name}</span>
                </button>

                {/* 1. Input / Routing Slots (A / B) */}
                <div className="desk-io-pair" onClick={(e) => e.stopPropagation()}>
                  <div className="desk-io-row">
                    <span className="desk-io-tag mono">A</span>
                    <select
                      className="desk-io-select"
                      value={track.inputSource || 'In 1'}
                      onChange={(e) => onChangeTrackIo(track.id, { inputSource: e.target.value })}
                      aria-label={`${track.name} Input A`}
                    >
                      {INPUT_SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="desk-io-row">
                    <span className="desk-io-tag mono">B</span>
                    <select
                      className="desk-io-select"
                      value={track.inputSourceB ?? 'Off'}
                      onChange={(e) => onChangeTrackIo(track.id, { inputSourceB: e.target.value })}
                      aria-label={`${track.name} Input B`}
                    >
                      {INPUT_SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 2. Insert Slots Rack */}
                <div className="desk-inserts-rack" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="desk-utilities-bar"
                    onClick={() => onOpenTrackDetails(track.id)}
                    title="Open Track Details & Utilities"
                  >
                    Utilities
                  </button>
                  <div className="desk-insert-slots">
                    {[0, 1, 2, 3, 4, 5].map((slotIdx) => {
                      const pluginId = track.insertSlots[slotIdx] ?? null;
                      const bypassed = Boolean(track.insertBypassed?.[slotIdx]);
                      return (
                        <div
                          key={slotIdx}
                          className={`desk-insert-slot ${pluginId ? 'filled' : 'empty'} ${bypassed ? 'bypassed' : ''}`}
                        >
                          <button
                            id={`audio-insert-${track.id}-${slotIdx}`}
                            type="button"
                            className="desk-insert-slot-btn"
                            onClick={() => {
                              onSelectTrack(track.id, false);
                              setActiveAuxModalTrackId(null);
                              setActiveInsertModal({ trackId: track.id, slotIndex: slotIdx });
                            }}
                            title={
                              pluginId
                                ? `${MIXER_INSERT_META[pluginId].fullName}${bypassed ? ' (Bypassed)' : ''} — click to configure`
                                : `Insert Slot ${slotIdx + 1}: None (click to add plugin)`
                            }
                          >
                            <span>{pluginId ? MIXER_INSERT_META[pluginId].shortLabel : 'None'}</span>
                          </button>
                          {pluginId && (
                            <button
                              type="button"
                              className={`desk-insert-bypass-dot ${bypassed ? 'off' : 'on'}`}
                              onClick={() => onToggleTrackInsertBypass(track.id, slotIdx)}
                              title={bypassed ? 'Enable plugin' : 'Bypass plugin'}
                              aria-label={`${bypassed ? 'Enable' : 'Bypass'} ${MIXER_INSERT_META[pluginId].shortLabel}`}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Aux Send Slot */}
                <div className="desk-aux-wrap" onClick={(e) => e.stopPropagation()}>
                  <button
                    id={`audio-aux-send-${track.id}`}
                    type="button"
                    className={`desk-aux-btn ${activeSendsCount > 0 ? 'has-sends' : ''}`}
                    onClick={() => {
                      onSelectTrack(track.id, false);
                      setActiveInsertModal(null);
                      setActiveAuxModalTrackId((prev) => (prev === track.id ? null : track.id));
                    }}
                    title="Configure Aux Sends & Buses"
                  >
                    <span>Aux Send</span>
                    {activeSendsCount > 0 && <em className="mono">{activeSendsCount}</em>}
                  </button>
                </div>

                {/* Lower Tinted Channel Control Body (M/S, Pan, dB, Fader + Meter, PFL) */}
                <div className="desk-strip-lower">
                  {/* 4. Mute / Solo Row */}
                  <div className="desk-ms-row" onClick={(e) => e.stopPropagation()}>
                    <button
                      id={`audio-mixer-mute-${track.id}`}
                      type="button"
                      className={`desk-ms-btn mute ${track.muted ? 'active' : ''}`}
                      onClick={() => onToggleMute(track.id)}
                      aria-pressed={track.muted}
                      title="Mute"
                    >
                      M
                    </button>
                    <button
                      id={`audio-mixer-solo-${track.id}`}
                      type="button"
                      className={`desk-ms-btn solo ${track.solo ? 'active' : ''}`}
                      onClick={() => onToggleSolo(track.id)}
                      aria-pressed={track.solo}
                      title="Solo"
                    >
                      S
                    </button>
                  </div>

                  {/* 5. Rotary Pan Knob(s) */}
                  <div
                    className={`desk-pan-row ${dualPan ? 'dual' : 'single'}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {dualPan ? (
                      <>
                        <RotaryPanKnob
                          value={panLVal}
                          defaultValue={-0.5}
                          ariaLabel={`${track.name} Left Pan`}
                          tintColor={track.color}
                          onChange={(nextL) => {
                            const nextPan = Number(((nextL + panRVal) / 2).toFixed(2));
                            const nextSpread = Math.max(0, Math.min(1, panRVal - nextL));
                            setStereoPanWidth((prev) => ({ ...prev, [track.id]: nextSpread }));
                            onChangeTrackPan(track.id, nextPan);
                          }}
                        />
                        <RotaryPanKnob
                          value={panRVal}
                          defaultValue={0.5}
                          ariaLabel={`${track.name} Right Pan`}
                          tintColor={track.color}
                          onChange={(nextR) => {
                            const nextPan = Number(((panLVal + nextR) / 2).toFixed(2));
                            const nextSpread = Math.max(0, Math.min(1, nextR - panLVal));
                            setStereoPanWidth((prev) => ({ ...prev, [track.id]: nextSpread }));
                            onChangeTrackPan(track.id, nextPan);
                          }}
                        />
                      </>
                    ) : (
                      <RotaryPanKnob
                        value={track.pan}
                        defaultValue={0}
                        ariaLabel={`${track.name} Pan`}
                        tintColor={track.color}
                        onChange={(nextPan) => onChangeTrackPan(track.id, nextPan)}
                      />
                    )}
                  </div>

                  {/* 6. Digital dB Readout Pill */}
                  <div
                    id={`audio-mixer-db-${track.id}`}
                    className="desk-db-pill mono"
                    title="Double-click fader to reset to 0.0 dB"
                  >
                    {formatDbPill(track.volumeDb)}
                  </div>

                  {/* 7. Tall Vertical Fader + Live Stereo Meter + PFL */}
                  <div className="desk-fader-meter-zone" onClick={(e) => e.stopPropagation()}>
                    <div className="desk-fader-col">
                      <div className="desk-fader-ticks mono" aria-hidden="true">
                        {FADER_TICKS.map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                      <div className="desk-fader-slot">
                        <input
                          id={`audio-mixer-fader-${track.id}`}
                          type="range"
                          min={-60}
                          max={6}
                          step={0.1}
                          value={track.volumeDb}
                          onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                          onDoubleClick={() => onChangeTrackVolume(track.id, 0)}
                          className="desk-vslider"
                          aria-label={`${track.name} volume fader`}
                        />
                      </div>
                    </div>

                    <div className="desk-right-col">
                      <button
                        id={`audio-mixer-pfl-${track.id}`}
                        type="button"
                        className={`desk-pfl-btn ${track.pfl ? 'active' : ''}`}
                        onClick={() => onTogglePfl(track.id)}
                        aria-pressed={Boolean(track.pfl)}
                        title="Pre-Fader Listen (PFL)"
                      >
                        PFL
                      </button>
                      <button
                        type="button"
                        className={`desk-phase-btn ${track.phaseInvert ? 'active' : ''}`}
                        onClick={() => onTogglePhaseInvert(track.id)}
                        aria-pressed={Boolean(track.phaseInvert)}
                        title="Phase Invert (Polarity Ø)"
                      >
                        Ø
                      </button>

                      {/* Dual L/R Live LED Peak Meter */}
                      <div className="desk-led-meter" aria-hidden="true">
                        <div className="desk-led-bar">
                          <div className="desk-led-fill" style={{ height: `${lvlL}%` }} />
                          {hold.l > 0.02 && (
                            <span
                              className="desk-led-peak"
                              style={{ bottom: `${Math.min(98, Math.round(hold.l * 100))}%` }}
                            />
                          )}
                        </div>
                        <div className="desk-led-bar">
                          <div className="desk-led-fill" style={{ height: `${lvlR}%` }} />
                          {hold.r > 0.02 && (
                            <span
                              className="desk-led-peak"
                              style={{ bottom: `${Math.min(98, Math.round(hold.r * 100))}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 8. Latency & Output Footer */}
                <div className="desk-footer" onClick={(e) => e.stopPropagation()}>
                  <div className="desk-latency-pill mono">{latencySamples} samples</div>
                  <div className="desk-io-row">
                    <span className="desk-io-tag mono">A</span>
                    <select
                      id={`audio-mixer-out-a-${track.id}`}
                      className="desk-io-select"
                      value={track.outputBusId || 'master'}
                      onChange={(e) => onChangeTrackIo(track.id, { outputBusId: e.target.value })}
                      aria-label={`${track.name} Output Bus A`}
                    >
                      <option value="master">Master</option>
                      {buses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="desk-io-row">
                    <span className="desk-io-tag mono">B</span>
                    <select
                      className="desk-io-select"
                      value={track.outputBusIdB ?? 'master'}
                      onChange={(e) => onChangeTrackIo(track.id, { outputBusIdB: e.target.value })}
                      aria-label={`${track.name} Output Bus B`}
                    >
                      <option value="master">Master</option>
                      <option value="off">Off</option>
                      {buses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 3. Pinned Right-Side Master / Stereo Out Strip */}
        <aside id="audio-mixer-strip-master" className="desk-master-strip" aria-label="Master Stereo Out">
          <div className="desk-master-header">
            <span className="desk-master-title">Master</span>
            <span className="desk-master-sub mono">Stereo Out</span>
          </div>

          {/* Master Top Grid: Master Inserts + PFL / Stereo Out Monitor */}
          <div className="desk-master-top">
            <div className="desk-master-inserts">
              <button
                id="audio-master-eq-insert"
                type="button"
                className="desk-insert-slot filled master-slot"
                onClick={onOpenMasterEq}
                title="Open Master Pro EQ"
              >
                <span>Master EQ</span>
              </button>
              <div className="desk-insert-slot filled master-slot static">
                <span>Limiter</span>
              </div>
              <div className="desk-insert-slot empty master-slot static">
                <span>None</span>
              </div>
              <div className="desk-insert-slot empty master-slot static">
                <span>None</span>
              </div>
            </div>

            <div className="desk-master-mon">
              <div className="desk-mon-block">
                <span className="desk-mon-label">PFL Out</span>
                <span className="desk-mon-val mono">
                  {pflTracksCount > 0 ? '0.0 dB' : 'Off'}
                </span>
              </div>
              <div className="desk-mon-block">
                <span className="desk-mon-label">Stereo Out</span>
                <span className="desk-mon-val mono">
                  {masterLoudness.truePeakDb <= -58
                    ? '-inf dBFS'
                    : `${masterLoudness.truePeakDb.toFixed(1)} dBFS`}
                </span>
              </div>
            </div>
          </div>

          {/* Link Toggle */}
          <label className="desk-master-link-row">
            <input
              id="audio-master-link-toggle"
              type="checkbox"
              checked={masterLinked}
              onChange={(e) => {
                setMasterLinked(e.target.checked);
                if (e.target.checked) setMasterTrimR(0);
              }}
            />
            <span>Link L/R</span>
          </label>

          {/* Master L / R Digital dB Readout Pills */}
          <div className="desk-master-db-row">
            <div className="desk-db-pill mono">{formatDbPill(masterDbL)}</div>
            <div className="desk-db-pill mono">{formatDbPill(masterDbR)}</div>
          </div>

          {/* Tall Stereo L/R Master Faders + Calibrated dBFS Peak Meters */}
          <div className="desk-master-fader-zone">
            <div className="desk-fader-slot">
              <input
                id="audio-master-fader-l"
                type="range"
                min={-60}
                max={6}
                step={0.1}
                value={masterDbL}
                onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                onDoubleClick={() => onChangeMasterVolume(0)}
                className="desk-vslider master"
                aria-label="Master Left volume"
              />
            </div>

            <div className="desk-master-meter-wrap" aria-hidden="true">
              <div className="desk-led-bar master">
                <div className="desk-led-fill master" style={{ height: `${masterMeterL}%` }} />
                {masterPeakHold.l > 0.02 && (
                  <span
                    className="desk-led-peak"
                    style={{ bottom: `${Math.min(98, Math.round(masterPeakHold.l * 100))}%` }}
                  />
                )}
              </div>
              <div className="desk-master-ticks mono">
                {MASTER_TICKS.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <div className="desk-led-bar master">
                <div className="desk-led-fill master" style={{ height: `${masterMeterR}%` }} />
                {masterPeakHold.r > 0.02 && (
                  <span
                    className="desk-led-peak"
                    style={{ bottom: `${Math.min(98, Math.round(masterPeakHold.r * 100))}%` }}
                  />
                )}
              </div>
            </div>

            <div className="desk-fader-slot">
              <input
                id="audio-master-fader-r"
                type="range"
                min={-60}
                max={6}
                step={0.1}
                value={masterDbR}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (masterLinked) {
                    onChangeMasterVolume(val);
                  } else {
                    setMasterTrimR(Number((val - masterVolumeDb).toFixed(1)));
                  }
                }}
                onDoubleClick={() => {
                  if (masterLinked) onChangeMasterVolume(0);
                  else setMasterTrimR(0);
                }}
                className="desk-vslider master"
                aria-label="Master Right volume"
              />
            </div>
          </div>

          {/* Physical Output Routing Footer (1 Out / 2 Out) */}
          <div className="desk-master-footer">
            <select
              className="desk-io-select"
              value={masterOutL}
              onChange={(e) => setMasterOutL(e.target.value)}
              aria-label="Master Physical Output Left"
            >
              {PHYSICAL_OUTS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <select
              className="desk-io-select"
              value={masterOutR}
              onChange={(e) => setMasterOutR(e.target.value)}
              aria-label="Master Physical Output Right"
            >
              {PHYSICAL_OUTS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
        </aside>

        {/* Optional Floating 7.1.4 Spatial Renderer */}
        <SpatialRendererPanel
          open={rendererOpen}
          tracks={tracks}
          selectedTrackId={selectedTrackId}
          onSelectTrack={(id) => onSelectTrack(id, false)}
          onUpdateSpatialPos={onUpdateTrackSpatialPos}
          onClose={() => setRendererOpen(false)}
        />

        {/* Insert Slot Editor Popover */}
        {activeInsertModal && modalTrack && (
          <div
            id="audio-insert-modal"
            className="audio-mixer-popover"
            role="dialog"
            aria-label="Insert Slot Editor"
          >
            <div className="audio-mixer-pop-head">
              <span>
                {modalTrack.name} · Slot {activeInsertModal.slotIndex + 1}
              </span>
              <button
                type="button"
                className="audio-mini-close-btn"
                onClick={() => setActiveInsertModal(null)}
                aria-label="Close Insert Editor"
              >
                <X size={13} />
              </button>
            </div>

            <div className="audio-mixer-pop-body">
              <label className="audio-pop-field">
                <span>Insert Plugin</span>
                <select
                  id="audio-insert-plugin-select"
                  className="audio-sub-select full"
                  value={activeInsertPluginId ?? ''}
                  onChange={(e) => {
                    const val = e.target.value as MixerInsertPluginId | '';
                    onSetTrackInsertSlot(
                      modalTrack.id,
                      activeInsertModal.slotIndex,
                      val || null,
                    );
                  }}
                >
                  <option value="">None (Empty)</option>
                  {INSERT_PLUGIN_LIST.map((pid) => (
                    <option key={pid} value={pid}>
                      {MIXER_INSERT_META[pid].fullName}
                    </option>
                  ))}
                </select>
              </label>

              {/* Reorder & Bypass Row */}
              {activeInsertPluginId && (
                <div className="desk-pop-actions">
                  <button
                    type="button"
                    className={`audio-mini-pill ${activeInsertBypassed ? 'active warn' : ''}`}
                    onClick={() =>
                      onToggleTrackInsertBypass(modalTrack.id, activeInsertModal.slotIndex)
                    }
                  >
                    <Power size={11} />
                    <span>{activeInsertBypassed ? 'Bypassed' : 'Active'}</span>
                  </button>
                  <div className="desk-pop-reorder">
                    <button
                      type="button"
                      className="audio-mini-pill"
                      disabled={activeInsertModal.slotIndex === 0}
                      onClick={() => {
                        onMoveTrackInsertSlot(modalTrack.id, activeInsertModal.slotIndex, -1);
                        setActiveInsertModal({
                          trackId: modalTrack.id,
                          slotIndex: Math.max(0, activeInsertModal.slotIndex - 1),
                        });
                      }}
                      title="Move insert up"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      className="audio-mini-pill"
                      disabled={activeInsertModal.slotIndex >= 5}
                      onClick={() => {
                        onMoveTrackInsertSlot(modalTrack.id, activeInsertModal.slotIndex, 1);
                        setActiveInsertModal({
                          trackId: modalTrack.id,
                          slotIndex: Math.min(5, activeInsertModal.slotIndex + 1),
                        });
                      }}
                      title="Move insert down"
                    >
                      <ArrowDown size={11} />
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Inline Controls for Selected Plugin */}
              {activeInsertPluginId === 'eq' && (
                <button
                  type="button"
                  className="audio-dock-primary-btn full"
                  onClick={() => {
                    setActiveInsertModal(null);
                    onOpenTrackEq(modalTrack.id);
                  }}
                >
                  Open Pro EQ Editor
                </button>
              )}

              {activeInsertPluginId === 'rnnoise' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Voice Enhance Strength</span>
                    <span className="mono">
                      {Math.round((modalTrack.fx.enhanceVoiceStrength ?? 0.75) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((modalTrack.fx.enhanceVoiceStrength ?? 0.75) * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, {
                        enhanceVoiceEnabled: true,
                        enhanceVoiceStrength: Number(e.target.value) / 100,
                      })
                    }
                    className="audio-range"
                  />
                </div>
              )}

              {activeInsertPluginId === 'compressor' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Compressor Amount</span>
                    <span className="mono">{Math.round(modalTrack.fx.compAmount * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.compAmount * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, { compAmount: Number(e.target.value) / 100 })
                    }
                    className="audio-range"
                  />
                </div>
              )}

              {activeInsertPluginId === 'convolutionReverb' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Reverb Mix</span>
                    <span className="mono">{Math.round(modalTrack.fx.reverbMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.reverbMix * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, { reverbMix: Number(e.target.value) / 100 })
                    }
                    className="audio-range"
                  />
                </div>
              )}

              {activeInsertPluginId === 'delay' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Delay Mix</span>
                    <span className="mono">{Math.round(modalTrack.fx.delayMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.delayMix * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, { delayMix: Number(e.target.value) / 100 })
                    }
                    className="audio-range"
                  />
                </div>
              )}

              {activeInsertPluginId === 'chorus' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Chorus Mix</span>
                    <span className="mono">{Math.round(modalTrack.fx.chorusMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.chorusMix * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, { chorusMix: Number(e.target.value) / 100 })
                    }
                    className="audio-range"
                  />
                </div>
              )}

              {activeInsertPluginId && activeInsertPluginId !== 'eq' && (
                <button
                  type="button"
                  className="audio-details-add-fx-btn"
                  onClick={() => {
                    setActiveInsertModal(null);
                    onOpenTrackDetails(modalTrack.id);
                  }}
                >
                  Open Full Controls in Track Details
                </button>
              )}
            </div>
          </div>
        )}

        {/* Aux Send Popover */}
        {activeAuxModalTrackId && modalTrack && (
          <div
            id="audio-aux-modal"
            className="audio-mixer-popover"
            role="dialog"
            aria-label="Aux Sends"
          >
            <div className="audio-mixer-pop-head">
              <span>{modalTrack.name} · Aux Sends</span>
              <button
                type="button"
                className="audio-mini-close-btn"
                onClick={() => setActiveAuxModalTrackId(null)}
                aria-label="Close Aux Sends"
              >
                <X size={13} />
              </button>
            </div>
            <div className="audio-mixer-pop-body">
              {buses.map((bus) => {
                const pct = Math.round((modalTrack.sends?.[bus.id] ?? 0) * 100);
                return (
                  <div key={bus.id} className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span className="desk-bus-label">
                        <em className="audio-color-dot" style={{ backgroundColor: bus.color }} />
                        {bus.name}
                      </span>
                      <span className="mono">{pct}%</span>
                    </div>
                    <input
                      id={`audio-mixer-send-${modalTrack.id}-${bus.id}`}
                      type="range"
                      min={0}
                      max={100}
                      value={pct}
                      onChange={(e) =>
                        onChangeTrackSendLevel(
                          modalTrack.id,
                          bus.id,
                          Number(e.target.value) / 100,
                        )
                      }
                      className="audio-range"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
