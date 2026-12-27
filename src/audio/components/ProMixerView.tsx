import {
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Radio, SlidersHorizontal, X } from 'lucide-react';
import {
  MIXER_INSERT_META,
  type AudioBus,
  type DawTrack,
  type MixerInsertPluginId,
  type SpatialMode,
  type SpatialPosition,
  type TrackAutomationMode,
  type TrackFxConfig,
} from '../types';
import { SpatialRendererPanel } from './SpatialRendererPanel';

interface ProMixerViewProps {
  tracks: DawTrack[];
  buses: AudioBus[];
  selectedTrackId: string | null;
  trackLevels: Record<string, number>;
  masterVolumeDb: number;
  masterLevel: number;
  masterLoudness: { lufs: number; truePeakDb: number };
  onSelectTrack: (trackId: string) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onToggleInputMonitor: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volumeDb: number) => void;
  onChangeTrackPan: (trackId: string, pan: number) => void;
  onChangeTrackSpatialMode: (trackId: string, mode: SpatialMode) => void;
  onUpdateTrackSpatialPos: (trackId: string, pos: SpatialPosition) => void;
  onChangeTrackIo: (
    trackId: string,
    patch: Partial<Pick<DawTrack, 'inputSource' | 'outputBusId' | 'automationMode'>>,
  ) => void;
  onSetTrackInsertSlot: (
    trackId: string,
    slotIndex: number,
    pluginId: MixerInsertPluginId | null,
  ) => void;
  onSetTrackSendSlot: (trackId: string, slotIndex: number, busId: string | null) => void;
  onChangeTrackSendLevel: (trackId: string, busId: string, level: number) => void;
  onChangeTrackFx: (trackId: string, patch: Partial<TrackFxConfig>) => void;
  onOpenTrackEq: (trackId: string) => void;
  onUpdateBus: (busId: string, patch: Partial<AudioBus>) => void;
  onChangeMasterVolume: (db: number) => void;
  onClose: () => void;
}

const INSERT_PLUGIN_LIST: MixerInsertPluginId[] = [
  'eq',
  'compressor',
  'saturation',
  'chorus',
  'convolutionReverb',
  'delay',
  'limiter',
  'deEsser',
  'noiseGate',
];

const INPUT_SOURCES = ['In 1', 'In 2', 'In 1-2', 'Mic 1', 'Inst 1'];
const AUTO_MODES: TrackAutomationMode[] = ['read', 'write', 'touch', 'latch', 'off'];
const FADER_TICKS = ['12', '6', '0', '5', '10', '15', '20', '30', '40', '60'];

function MiniSurroundPanner({
  x,
  y,
  isObject,
  color,
  onChange,
}: {
  x: number;
  y: number;
  isObject: boolean;
  color: string;
  onChange?: (nx: number, ny: number) => void;
}) {
  const [dragging, setDragging] = useState(false);

  const updateFromPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!onChange) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, 1 - ((e.clientY - rect.top) / rect.height) * 2));
    onChange(Number(nx.toFixed(2)), Number(ny.toFixed(2)));
  };

  const px = 34 + x * 24;
  const py = 26 - y * 18;

  return (
    <svg
      className={`audio-mini-panner ${onChange ? 'interactive' : ''}`}
      viewBox="0 0 68 52"
      aria-hidden="true"
      onPointerDown={(e) => {
        if (!onChange) return;
        e.stopPropagation();
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        updateFromPointer(e);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        updateFromPointer(e);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        setDragging(false);
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }}
    >
      <rect x="2" y="2" width="64" height="48" rx="4" className="audio-mini-panner-bg" />
      {/* Mini speaker dots: L, C, R, Lss, Rss, Lrs, Rrs */}
      <circle cx="10" cy="8" r="1.8" className="audio-mini-spk" />
      <circle cx="34" cy="6" r="1.8" className="audio-mini-spk" />
      <circle cx="58" cy="8" r="1.8" className="audio-mini-spk" />
      <circle cx="8" cy="26" r="1.8" className="audio-mini-spk" />
      <circle cx="60" cy="26" r="1.8" className="audio-mini-spk" />
      <circle cx="12" cy="44" r="1.8" className="audio-mini-spk" />
      <circle cx="56" cy="44" r="1.8" className="audio-mini-spk" />
      {/* Puck */}
      <circle
        cx={px}
        cy={py}
        r={isObject ? 4.2 : 3.5}
        fill={isObject ? color : '#22c55e'}
        stroke="#ffffff"
        strokeWidth="0.9"
      />
    </svg>
  );
}

function trackTypeTag(kind: DawTrack['kind']): string {
  if (kind === 'instrument' || kind === 'synth' || kind === 'keys') return 'inst';
  return 'audio';
}

export function ProMixerView({
  tracks,
  buses,
  selectedTrackId,
  trackLevels,
  masterVolumeDb,
  masterLevel,
  masterLoudness,
  onSelectTrack,
  onToggleMute,
  onToggleSolo,
  onToggleInputMonitor,
  onChangeTrackVolume,
  onChangeTrackPan,
  onChangeTrackSpatialMode,
  onUpdateTrackSpatialPos,
  onChangeTrackIo,
  onSetTrackInsertSlot,
  onSetTrackSendSlot,
  onChangeTrackSendLevel,
  onChangeTrackFx,
  onOpenTrackEq,
  onUpdateBus,
  onChangeMasterVolume,
  onClose,
}: ProMixerViewProps) {
  const [rendererOpen, setRendererOpen] = useState(false);
  const [activeInsertModal, setActiveInsertModal] = useState<{
    trackId: string;
    slotIndex: number;
  } | null>(null);
  const [activeSendModal, setActiveSendModal] = useState<{
    trackId: string;
    slotIndex: number;
  } | null>(null);

  const objectCount = useMemo(
    () => tracks.filter((t) => t.spatialMode === 'object').length,
    [tracks],
  );

  const busById = useMemo(() => {
    const map = new Map<string, AudioBus>();
    for (const b of buses) map.set(b.id, b);
    return map;
  }, [buses]);

  const modalTrack = useMemo(() => {
    const id = activeInsertModal?.trackId ?? activeSendModal?.trackId;
    return id ? tracks.find((t) => t.id === id) ?? null : null;
  }, [activeInsertModal, activeSendModal, tracks]);

  const activeInsertPluginId =
    activeInsertModal && modalTrack
      ? modalTrack.insertSlots[activeInsertModal.slotIndex] ?? null
      : null;

  const activeSendBusId =
    activeSendModal && modalTrack
      ? modalTrack.sendSlots[activeSendModal.slotIndex] ?? null
      : null;

  return (
    <section id="audio-mixer-view" className="audio-mixer-shell pro-console" aria-label="Pro Mix Console">
      {/* Top Mixer Toolbar */}
      <div className="audio-mixer-head">
        <div className="audio-drawer-title">
          <SlidersHorizontal size={15} />
          <span>Pro Mix Console · Tracks, Aux &amp; Master</span>
        </div>

        <div className="audio-mixer-head-right">
          <button
            id="audio-mixer-renderer-btn"
            type="button"
            className={`audio-renderer-toggle-btn ${rendererOpen ? 'active' : ''}`}
            onClick={() => setRendererOpen((v) => !v)}
            aria-pressed={rendererOpen}
          >
            <Radio size={13} />
            <span>Renderer</span>
            <em className="mono">{objectCount}</em>
          </button>

          <div className="audio-mixer-lufs-badge mono">
            <span>
              {masterLoudness.lufs <= -58 ? '--.-' : masterLoudness.lufs.toFixed(1)} LUFS
            </span>
            <span>·</span>
            <span>
              {masterLoudness.truePeakDb <= -58 ? '--.-' : masterLoudness.truePeakDb.toFixed(1)} dBTP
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

      {/* Main Console Strip Container + Optional Floating 7.1.4 Spatial Renderer */}
      <div className="audio-mixer-body">
        <div className="audio-mixer-strips pro">
          {tracks.map((track) => {
            const selected = track.id === selectedTrackId;
            const lvl = Math.round(Math.min(100, (trackLevels[track.id] ?? 0) * 100));
            const lvlR = Math.round(Math.min(100, (trackLevels[track.id] ?? 0) * 94));
            const isObject = track.spatialMode === 'object';

            return (
              <div
                key={track.id}
                id={`audio-mixer-strip-${track.id}`}
                className={`audio-pro-strip ${selected ? 'selected' : ''}`}
                onClick={() => onSelectTrack(track.id)}
              >
                {/* BED / OBJECT Toggle Pill */}
                <button
                  id={`audio-strip-spatial-${track.id}`}
                  type="button"
                  className={`audio-spatial-pill ${isObject ? 'object' : 'bed'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeTrackSpatialMode(track.id, isObject ? 'bed' : 'object');
                  }}
                  title="Toggle 7.1.4 Bed vs Spatial Object routing"
                >
                  {isObject ? 'OBJECT' : 'BED'}
                </button>

                {/* INSERTS A-E */}
                <div className="audio-strip-section">
                  <div className="audio-strip-sec-title">INSERTS A-E</div>
                  <div className="audio-slot-stack">
                    {[0, 1, 2, 3, 4].map((slotIdx) => {
                      const pluginId = track.insertSlots[slotIdx] ?? null;
                      return (
                        <button
                          key={slotIdx}
                          id={`audio-insert-${track.id}-${slotIdx}`}
                          type="button"
                          className={`audio-slot-pill insert ${pluginId ? 'filled' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setActiveSendModal(null);
                            setActiveInsertModal({ trackId: track.id, slotIndex: slotIdx });
                          }}
                          title={
                            pluginId
                              ? `${MIXER_INSERT_META[pluginId].fullName} (click to edit)`
                              : `Empty Insert ${String.fromCharCode(65 + slotIdx)} (click to add)`
                          }
                        >
                          {pluginId ? MIXER_INSERT_META[pluginId].shortLabel : '·'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SENDS A-E */}
                <div className="audio-strip-section">
                  <div className="audio-strip-sec-title">SENDS A-E</div>
                  <div className="audio-slot-stack">
                    {[0, 1, 2, 3, 4].map((slotIdx) => {
                      const busId = track.sendSlots[slotIdx] ?? null;
                      const bus = busId ? busById.get(busId) : null;
                      const sendLvl = busId ? track.sends?.[busId] ?? 0 : 0;
                      return (
                        <button
                          key={slotIdx}
                          id={`audio-send-${track.id}-${slotIdx}`}
                          type="button"
                          className={`audio-slot-pill send ${bus ? 'filled' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setActiveInsertModal(null);
                            setActiveSendModal({ trackId: track.id, slotIndex: slotIdx });
                          }}
                          title={
                            bus
                              ? `Send to ${bus.name}: ${Math.round(sendLvl * 100)}%`
                              : `Empty Send ${String.fromCharCode(65 + slotIdx)} (click to route)`
                          }
                        >
                          <span>{bus ? bus.name : '·'}</span>
                          {bus && (
                            <em
                              className="audio-send-bar"
                              style={{ width: `${Math.max(8, Math.round(sendLvl * 100))}%` }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact I/O Section */}
                <div className="audio-strip-section io" onClick={(e) => e.stopPropagation()}>
                  <div className="audio-strip-sec-title">I/O</div>
                  <select
                    className="audio-io-select"
                    value={track.inputSource}
                    onChange={(e) => onChangeTrackIo(track.id, { inputSource: e.target.value })}
                    aria-label={`${track.name} input`}
                  >
                    {INPUT_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                  <select
                    className="audio-io-select"
                    value={track.outputBusId}
                    onChange={(e) => onChangeTrackIo(track.id, { outputBusId: e.target.value })}
                    aria-label={`${track.name} output`}
                  >
                    <option value="master">Out 1-2</option>
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className={`audio-io-select auto ${track.automationMode}`}
                    value={track.automationMode}
                    onChange={(e) =>
                      onChangeTrackIo(track.id, {
                        automationMode: e.target.value as TrackAutomationMode,
                      })
                    }
                    aria-label={`${track.name} automation mode`}
                  >
                    {AUTO_MODES.map((m) => (
                      <option key={m} value={m}>
                        auto {m}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Mini Surround Panner Pad */}
                <div className="audio-strip-panner-wrap">
                  <MiniSurroundPanner
                    x={isObject ? track.spatialPos.x : track.pan}
                    y={isObject ? track.spatialPos.y : 0.78}
                    isObject={isObject}
                    color={track.color}
                    onChange={(nx, ny) => {
                      onChangeTrackPan(track.id, nx);
                      onUpdateTrackSpatialPos(track.id, {
                        x: nx,
                        y: ny,
                        z: track.spatialPos.z,
                      });
                    }}
                  />
                </div>

                {/* I / S / M Buttons */}
                <div className="audio-strip-ism" onClick={(e) => e.stopPropagation()}>
                  <button
                    id={`audio-mixer-input-${track.id}`}
                    type="button"
                    className={`audio-ism-btn input ${track.inputMonitor ? 'active' : ''}`}
                    onClick={() => onToggleInputMonitor(track.id)}
                    aria-pressed={track.inputMonitor}
                    title="Input Monitor"
                  >
                    I
                  </button>
                  <button
                    id={`audio-mixer-solo-${track.id}`}
                    type="button"
                    className={`audio-ism-btn solo ${track.solo ? 'active' : ''}`}
                    onClick={() => onToggleSolo(track.id)}
                    aria-pressed={track.solo}
                    title="Solo"
                  >
                    S
                  </button>
                  <button
                    id={`audio-mixer-mute-${track.id}`}
                    type="button"
                    className={`audio-ism-btn mute ${track.muted ? 'active' : ''}`}
                    onClick={() => onToggleMute(track.id)}
                    aria-pressed={track.muted}
                    title="Mute"
                  >
                    M
                  </button>
                </div>

                {/* Fader + dB Scale + Stereo Peak Meter */}
                <div className="audio-pro-fader-area" onClick={(e) => e.stopPropagation()}>
                  <div className="audio-fader-scale mono" aria-hidden="true">
                    {FADER_TICKS.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                  <div className="audio-fader-track">
                    <input
                      type="range"
                      min={-60}
                      max={12}
                      step={0.5}
                      value={track.volumeDb}
                      onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                      className="audio-mixer-vslider pro"
                      aria-label={`${track.name} volume`}
                    />
                  </div>
                  <div className="audio-stereo-meter" aria-hidden="true">
                    <div className="audio-stereo-bar">
                      <div
                        className="audio-stereo-fill"
                        style={{ height: `${lvl}%` }}
                      />
                    </div>
                    <div className="audio-stereo-bar">
                      <div
                        className="audio-stereo-fill"
                        style={{ height: `${lvlR}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* dB Readout + Type + Color-Coded Bottom Name Plate */}
                <div className="audio-pro-db mono">{track.volumeDb.toFixed(1)}</div>
                <div className="audio-pro-kind">{trackTypeTag(track.kind)}</div>
                <div
                  className="audio-pro-nameplate"
                  style={{ borderBottomColor: track.color }}
                >
                  <span>{track.name}</span>
                </div>
              </div>
            );
          })}

          {/* Aux / Return Strips (Verb, Delay, Submix) */}
          {buses.map((bus) => (
            <div
              key={bus.id}
              id={`audio-mixer-bus-${bus.id}`}
              className="audio-pro-strip aux"
            >
              <div className="audio-spatial-pill aux-tag">AUX</div>

              <div className="audio-strip-section">
                <div className="audio-strip-sec-title">INSERTS A-E</div>
                <div className="audio-slot-stack">
                  <div className="audio-slot-pill insert filled static">
                    {bus.kind === 'reverb' ? 'Plate' : bus.kind === 'delay' ? 'Delay' : 'Comp'}
                  </div>
                  <div className="audio-slot-pill static">·</div>
                  <div className="audio-slot-pill static">·</div>
                  <div className="audio-slot-pill static">·</div>
                  <div className="audio-slot-pill static">·</div>
                </div>
              </div>

              <div className="audio-strip-section">
                <div className="audio-strip-sec-title">SENDS A-E</div>
                <div className="audio-slot-stack">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="audio-slot-pill static">
                      ·
                    </div>
                  ))}
                </div>
              </div>

              <div className="audio-strip-section io">
                <div className="audio-strip-sec-title">I/O</div>
                <div className="audio-io-static">{bus.name}</div>
                <div className="audio-io-static">Out 1-2</div>
                <div className="audio-io-static auto">auto read</div>
              </div>

              <div className="audio-strip-panner-wrap">
                <MiniSurroundPanner x={bus.pan} y={0.8} isObject={false} color={bus.color} />
              </div>

              <div className="audio-strip-ism">
                <button
                  type="button"
                  className={`audio-ism-btn solo ${bus.solo ? 'active' : ''}`}
                  onClick={() => onUpdateBus(bus.id, { solo: !bus.solo })}
                >
                  S
                </button>
                <button
                  type="button"
                  className={`audio-ism-btn mute ${bus.muted ? 'active' : ''}`}
                  onClick={() => onUpdateBus(bus.id, { muted: !bus.muted })}
                >
                  M
                </button>
              </div>

              <div className="audio-pro-fader-area">
                <div className="audio-fader-scale mono" aria-hidden="true">
                  {FADER_TICKS.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                <div className="audio-fader-track">
                  <input
                    type="range"
                    min={-48}
                    max={6}
                    step={0.5}
                    value={bus.volumeDb}
                    onChange={(e) => onUpdateBus(bus.id, { volumeDb: Number(e.target.value) })}
                    className="audio-mixer-vslider pro"
                    aria-label={`${bus.name} volume`}
                  />
                </div>
                <div className="audio-stereo-meter" aria-hidden="true">
                  <div className="audio-stereo-bar">
                    <div
                      className="audio-stereo-fill"
                      style={{ height: bus.muted ? '0%' : '26%' }}
                    />
                  </div>
                  <div className="audio-stereo-bar">
                    <div
                      className="audio-stereo-fill"
                      style={{ height: bus.muted ? '0%' : '24%' }}
                    />
                  </div>
                </div>
              </div>

              <div className="audio-pro-db mono">{bus.volumeDb.toFixed(1)}</div>
              <div className="audio-pro-kind">aux</div>
              <div className="audio-pro-nameplate" style={{ borderBottomColor: bus.color }}>
                <span>{bus.name}</span>
              </div>
            </div>
          ))}

          {/* Master Channel Strip */}
          <div id="audio-mixer-strip-master" className="audio-pro-strip master">
            <div className="audio-spatial-pill master-tag">MASTER</div>

            <div className="audio-strip-section">
              <div className="audio-strip-sec-title">INSERTS A-E</div>
              <div className="audio-slot-stack">
                <div className="audio-slot-pill insert filled static">Limiter</div>
                <div className="audio-slot-pill static">·</div>
                <div className="audio-slot-pill static">·</div>
                <div className="audio-slot-pill static">·</div>
                <div className="audio-slot-pill static">·</div>
              </div>
            </div>

            <div className="audio-strip-section">
              <div className="audio-strip-sec-title">SENDS A-E</div>
              <div className="audio-slot-stack">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="audio-slot-pill static">
                    ·
                  </div>
                ))}
              </div>
            </div>

            <div className="audio-strip-section io">
              <div className="audio-strip-sec-title">I/O</div>
              <div className="audio-io-static">Out 1-2</div>
              <div className="audio-io-static">7.1.4</div>
              <div className="audio-io-static auto">auto read</div>
            </div>

            <div className="audio-strip-panner-wrap">
              <MiniSurroundPanner x={0} y={0.85} isObject={false} color="#22d3ee" />
            </div>

            <div className="audio-strip-ism">
              <span className="audio-master-out-pill mono">MAIN</span>
            </div>

            <div className="audio-pro-fader-area">
              <div className="audio-fader-scale mono" aria-hidden="true">
                {FADER_TICKS.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <div className="audio-fader-track">
                <input
                  type="range"
                  min={-48}
                  max={6}
                  step={0.5}
                  value={masterVolumeDb}
                  onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                  className="audio-mixer-vslider pro"
                  aria-label="Master volume"
                />
              </div>
              <div className="audio-stereo-meter" aria-hidden="true">
                <div className="audio-stereo-bar">
                  <div
                    className="audio-stereo-fill master"
                    style={{ height: `${Math.round(Math.min(100, masterLevel * 100))}%` }}
                  />
                </div>
                <div className="audio-stereo-bar">
                  <div
                    className="audio-stereo-fill master"
                    style={{ height: `${Math.round(Math.min(100, masterLevel * 96))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="audio-pro-db mono">{masterVolumeDb.toFixed(1)}</div>
            <div className="audio-pro-kind">master</div>
            <div className="audio-pro-nameplate" style={{ borderBottomColor: '#22d3ee' }}>
              <span>Master</span>
            </div>
          </div>
        </div>

        {/* Optional Floating / Mobile-Sheet 7.1.4 Spatial Renderer */}
        <SpatialRendererPanel
          open={rendererOpen}
          tracks={tracks}
          selectedTrackId={selectedTrackId}
          onSelectTrack={onSelectTrack}
          onUpdateSpatialPos={onUpdateTrackSpatialPos}
          onClose={() => setRendererOpen(false)}
        />

        {/* Insert Plugin Popover / Mobile Sheet */}
        {activeInsertModal && modalTrack && (
          <div
            id="audio-insert-modal"
            className="audio-mixer-popover"
            role="dialog"
            aria-label="Insert Slot Editor"
          >
            <div className="audio-mixer-pop-head">
              <span>
                {modalTrack.name} · Insert {String.fromCharCode(65 + activeInsertModal.slotIndex)}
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
                <span>Plugin</span>
                <select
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

              {activeInsertPluginId === 'eq' && (
                <button
                  type="button"
                  className="audio-dock-primary-btn full"
                  onClick={() => {
                    setActiveInsertModal(null);
                    onOpenTrackEq(modalTrack.id);
                  }}
                >
                  Open Pro EQ 7-Band Editor
                </button>
              )}

              {activeInsertPluginId === 'compressor' && (
                <>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Threshold</span>
                      <span className="mono">{modalTrack.fx.compThreshold} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-48}
                      max={0}
                      value={modalTrack.fx.compThreshold}
                      onChange={(e) =>
                        onChangeTrackFx(modalTrack.id, {
                          compThreshold: Number(e.target.value),
                          compAmount: Math.max(0.3, modalTrack.fx.compAmount),
                        })
                      }
                      className="audio-range"
                    />
                  </div>
                  <div className="audio-slider-row">
                    <div className="audio-slider-head">
                      <span>Ratio</span>
                      <span className="mono">{modalTrack.fx.compRatio.toFixed(1)}:1</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={0.5}
                      value={modalTrack.fx.compRatio}
                      onChange={(e) =>
                        onChangeTrackFx(modalTrack.id, { compRatio: Number(e.target.value) })
                      }
                      className="audio-range"
                    />
                  </div>
                </>
              )}

              {activeInsertPluginId === 'saturation' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Tube Drive</span>
                    <span className="mono">{Math.round(modalTrack.fx.saturationDrive * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.saturationDrive * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, {
                        saturationEnabled: true,
                        saturationDrive: Number(e.target.value) / 100,
                      })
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

              {activeInsertPluginId === 'convolutionReverb' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Plate Reverb Mix</span>
                    <span className="mono">{Math.round(modalTrack.fx.reverbMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(modalTrack.fx.reverbMix * 100)}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, {
                        reverbIr: 'warm-plate',
                        reverbMix: Number(e.target.value) / 100,
                      })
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

              {activeInsertPluginId === 'limiter' && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Limiter Ceiling</span>
                    <span className="mono">{modalTrack.fx.limiterCeiling.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={0}
                    step={0.5}
                    value={modalTrack.fx.limiterCeiling}
                    onChange={(e) =>
                      onChangeTrackFx(modalTrack.id, {
                        limiterEnabled: true,
                        limiterCeiling: Number(e.target.value),
                      })
                    }
                    className="audio-range"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Send Routing Popover / Mobile Sheet */}
        {activeSendModal && modalTrack && (
          <div
            id="audio-send-modal"
            className="audio-mixer-popover"
            role="dialog"
            aria-label="Send Slot Editor"
          >
            <div className="audio-mixer-pop-head">
              <span>
                {modalTrack.name} · Send {String.fromCharCode(65 + activeSendModal.slotIndex)}
              </span>
              <button
                type="button"
                className="audio-mini-close-btn"
                onClick={() => setActiveSendModal(null)}
                aria-label="Close Send Editor"
              >
                <X size={13} />
              </button>
            </div>

            <div className="audio-mixer-pop-body">
              <label className="audio-pop-field">
                <span>Aux / Return Bus</span>
                <select
                  className="audio-sub-select full"
                  value={activeSendBusId ?? ''}
                  onChange={(e) => {
                    const nextBusId = e.target.value || null;
                    onSetTrackSendSlot(modalTrack.id, activeSendModal.slotIndex, nextBusId);
                    if (nextBusId && (modalTrack.sends?.[nextBusId] ?? 0) < 0.05) {
                      onChangeTrackSendLevel(modalTrack.id, nextBusId, 0.3);
                    }
                  }}
                >
                  <option value="">None (Unassigned)</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.kind})
                    </option>
                  ))}
                </select>
              </label>

              {activeSendBusId && (
                <div className="audio-slider-row">
                  <div className="audio-slider-head">
                    <span>Send Level ({busById.get(activeSendBusId)?.name ?? 'Bus'})</span>
                    <span className="mono">
                      {Math.round((modalTrack.sends?.[activeSendBusId] ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((modalTrack.sends?.[activeSendBusId] ?? 0) * 100)}
                    onChange={(e) =>
                      onChangeTrackSendLevel(
                        modalTrack.id,
                        activeSendBusId,
                        Number(e.target.value) / 100,
                      )
                    }
                    className="audio-range"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
