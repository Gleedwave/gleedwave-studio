import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Radio,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  type AudioBus,
  type DawTrack,
  type MixerInsertPluginId,
  type SpatialPosition,
  type TrackFxConfig,
} from '../types';
import { SpatialRendererPanel } from './SpatialRendererPanel';

interface ProMixerViewProps {
  sessionTitle?: string;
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

interface SoundCraftPluginEntry {
  id: string;
  name: string;
  shortLabel: string;
  category: 'DELAY' | 'DITHER' | 'DYNAMICS' | 'EQ' | 'HARMONIC' | 'MODULATION';
  maker: 'SoundCraft';
  color: string;
  mappedInsertId: MixerInsertPluginId;
}

const SOUNDCRAFT_PLUGINS: SoundCraftPluginEntry[] = [
  { id: 'sc-mod-delay', name: 'Mod Delay', shortLabel: 'Delay', category: 'DELAY', maker: 'SoundCraft', color: '#f472b6', mappedInsertId: 'delay' },
  { id: 'sc-dither', name: 'Dither', shortLabel: 'Dith', category: 'DITHER', maker: 'SoundCraft', color: '#38bdf8', mappedInsertId: 'limiter' },
  { id: 'sc-channel-strip', name: 'Channel Strip', shortLabel: 'Strip', category: 'DYNAMICS', maker: 'SoundCraft', color: '#a78bfa', mappedInsertId: 'compressor' },
  { id: 'sc-comp', name: 'Compressor/Limiter', shortLabel: 'Comp', category: 'DYNAMICS', maker: 'SoundCraft', color: '#a78bfa', mappedInsertId: 'compressor' },
  { id: 'sc-deesser', name: 'De-Esser', shortLabel: 'DeEss', category: 'DYNAMICS', maker: 'SoundCraft', color: '#a78bfa', mappedInsertId: 'deEsser' },
  { id: 'sc-gate', name: 'Expander/Gate', shortLabel: 'Gate', category: 'DYNAMICS', maker: 'SoundCraft', color: '#a78bfa', mappedInsertId: 'noiseGate' },
  { id: 'sc-max', name: 'Maximizer', shortLabel: 'Max', category: 'DYNAMICS', maker: 'SoundCraft', color: '#a78bfa', mappedInsertId: 'limiter' },
  { id: 'sc-cleanq', name: 'CleanQ', shortLabel: 'CleanQ', category: 'EQ', maker: 'SoundCraft', color: '#60a5fa', mappedInsertId: 'eq' },
  { id: 'sc-eq1', name: 'EQ 1-Band', shortLabel: 'EQ1', category: 'EQ', maker: 'SoundCraft', color: '#60a5fa', mappedInsertId: 'eq' },
  { id: 'sc-eq7', name: 'EQ 7-Band', shortLabel: 'EQ7', category: 'EQ', maker: 'SoundCraft', color: '#60a5fa', mappedInsertId: 'eq' },
  { id: 'sc-bitcrusher', name: 'Bit Crusher', shortLabel: 'Crush', category: 'HARMONIC', maker: 'SoundCraft', color: '#4ade80', mappedInsertId: 'saturation' },
  { id: 'sc-amp', name: 'Captured Amp', shortLabel: 'Amp', category: 'HARMONIC', maker: 'SoundCraft', color: '#4ade80', mappedInsertId: 'saturation' },
  { id: 'sc-rectifier', name: 'Rectifier', shortLabel: 'Rect', category: 'HARMONIC', maker: 'SoundCraft', color: '#4ade80', mappedInsertId: 'saturation' },
  { id: 'sc-saturator', name: 'Saturator', shortLabel: 'Satur', category: 'HARMONIC', maker: 'SoundCraft', color: '#4ade80', mappedInsertId: 'saturation' },
  { id: 'sc-subharmonic', name: 'Subharmonic', shortLabel: 'SubH', category: 'HARMONIC', maker: 'SoundCraft', color: '#4ade80', mappedInsertId: 'saturation' },
  { id: 'sc-autopan', name: 'Auto Pan', shortLabel: 'APan', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
  { id: 'sc-chorus', name: 'Chorus', shortLabel: 'Chorus', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
  { id: 'sc-flanger', name: 'Flanger', shortLabel: 'Flang', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
  { id: 'sc-freqshift', name: 'Frequency Shifter', shortLabel: 'FShft', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
  { id: 'sc-phaser', name: 'Phaser', shortLabel: 'Phase', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
  { id: 'sc-ringmod', name: 'Ring Modulator', shortLabel: 'Ring', category: 'MODULATION', maker: 'SoundCraft', color: '#facc15', mappedInsertId: 'chorus' },
];

const PLUGIN_CATEGORIES: SoundCraftPluginEntry['category'][] = [
  'DELAY',
  'DITHER',
  'DYNAMICS',
  'EQ',
  'HARMONIC',
  'MODULATION',
];

const SLOT_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
const SEND_LETTERS = ['a', 'b', 'c', 'd', 'e'] as const;
const FADER_SCALE = ['12', '6', '0', '5', '10', '15', '20', '30', '40', '60'];
const INPUT_SOURCES = ['In 1', 'In 2', 'In 1-2', 'All MIDI', 'Verb', 'Off'];

function formatShortPlugin(pluginId: MixerInsertPluginId | null): string {
  if (!pluginId) return '';
  switch (pluginId) {
    case 'eq':
      return 'EQ7';
    case 'compressor':
      return 'Comp';
    case 'saturation':
      return 'Satur';
    case 'chorus':
      return 'Chorus';
    case 'convolutionReverb':
      return 'Plate';
    case 'limiter':
      return 'Max';
    case 'delay':
      return 'Delay';
    case 'deEsser':
      return 'DeEss';
    case 'noiseGate':
      return 'Gate';
    case 'rnnoise':
      return 'Voice';
    default:
      return '';
  }
}

function getTrackTypeLabel(track: DawTrack): string {
  if (track.kind === 'keys' || track.kind === 'synth') return 'inst';
  return 'audio';
}

function isStereoStrip(track: DawTrack): boolean {
  return (
    track.inputSource === 'In 1-2' ||
    track.kind === 'synth' ||
    track.kind === 'keys' ||
    track.name.toLowerCase().includes('pad') ||
    track.name.toLowerCase().includes('lead')
  );
}

function MixPanKnob({
  value,
  onChange,
  defaultValue = 0,
  ariaLabel,
  ringColor = '#4ade80',
  caption,
}: {
  value: number;
  onChange: (next: number) => void;
  defaultValue?: number;
  ariaLabel: string;
  ringColor?: string;
  caption: string;
}) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(-1, Math.min(1, value));
  const angleDeg = clamped * 135;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: clamped };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const next = Math.max(-1, Math.min(1, dragRef.current.startVal + dy / 68));
    onChange(Number(next.toFixed(2)));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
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
      className="sc-mix-knob-wrap"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
    >
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="11" fill="#181a20" stroke={ringColor} strokeOpacity="0.6" strokeWidth="1.5" />
        <circle cx="14" cy="14" r="8.2" fill="#111318" />
        <g transform={`rotate(${angleDeg} 14 14)`}>
          <line x1="14" y1="14" x2="14" y2="6" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      </svg>
      <span className="sc-mix-knob-cap mono">{caption}</span>
    </div>
  );
}

export function ProMixerView({
  sessionTitle = 'Midnight Session',
  tracks,
  buses,
  selectedTrackId,
  focusRequestSeq = 0,
  trackLevels,
  trackStereoLevels,
  masterVolumeDb,
  masterLevel,
  masterStereoLevel,
  onSelectTrack,
  onToggleMute,
  onToggleSolo,
  onTogglePfl,
  onChangeTrackVolume,
  onChangeTrackPan,
  onUpdateTrackSpatialPos,
  onChangeTrackIo,
  onSetTrackInsertSlot,
  onToggleTrackInsertBypass,
  onChangeTrackSendLevel,
  onOpenTrackEq,
  onOpenMasterEq,
  onChangeMasterVolume,
  onClose,
}: ProMixerViewProps) {
  const [rendererOpen, setRendererOpen] = useState(false);
  const [trackSearch, setTrackSearch] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [pluginSearch, setPluginSearch] = useState('');
  const [pluginGroupBy, setPluginGroupBy] = useState<'maker' | 'category' | 'az'>('category');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedPluginId, setSelectedPluginId] = useState<string>('sc-eq7');
  const [activeInsertTarget, setActiveInsertTarget] = useState<{
    trackId: string;
    trackName: string;
    slotIndex: number;
  }>(() => ({
    trackId: tracks[0]?.id ?? 'master',
    trackName: tracks[0]?.name ?? 'Kick',
    slotIndex: 2,
  }));
  const [sendPopover, setSendPopover] = useState<{
    trackId: string;
    slotIndex: number;
  } | null>(null);
  const [sendSearch, setSendSearch] = useState('');
  const [verbMuted, setVerbMuted] = useState(false);
  const [verbSolo, setVerbSolo] = useState(false);
  const [verbVolumeDb, setVerbVolumeDb] = useState(-4.0);
  const stripRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusRequestSeq || !selectedTrackId) return;
    stripRefs.current[selectedTrackId]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [focusRequestSeq, selectedTrackId]);

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter((t) => t.name.toLowerCase().includes(q));
  }, [tracks, trackSearch]);

  const filteredPlugins = useMemo(() => {
    const q = pluginSearch.trim().toLowerCase();
    let list = SOUNDCRAFT_PLUGINS;
    if (favoritesOnly) {
      list = list.filter((p) => ['sc-eq7', 'sc-comp', 'sc-saturator', 'sc-chorus', 'sc-max'].includes(p.id));
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.maker.toLowerCase().includes(q),
      );
    }
    if (pluginGroupBy === 'az') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [pluginSearch, favoritesOnly, pluginGroupBy]);

  const applySelectedPlugin = (pluginEntry?: SoundCraftPluginEntry) => {
    const entry =
      pluginEntry ?? SOUNDCRAFT_PLUGINS.find((p) => p.id === selectedPluginId) ?? SOUNDCRAFT_PLUGINS[0];
    if (!entry) return;
    if (activeInsertTarget.trackId === 'master') {
      onOpenMasterEq();
      return;
    }
    onSetTrackInsertSlot(
      activeInsertTarget.trackId,
      activeInsertTarget.slotIndex,
      entry.mappedInsertId,
    );
  };

  const sendDestinations = useMemo(() => {
    const q = sendSearch.trim().toLowerCase();
    const busList = [
      { id: 'bus-reverb', label: 'Verb' },
      ...buses.filter((b) => b.id !== 'bus-reverb').map((b) => ({ id: b.id, label: b.name })),
    ];
    return {
      outputs: ['Out 1-2'].filter((o) => !q || o.toLowerCase().includes(q)),
      buses: busList.filter((b) => !q || b.label.toLowerCase().includes(q)),
    };
  }, [buses, sendSearch]);

  const masterLvlL = Math.round(Math.min(100, Math.max(0, (masterStereoLevel?.l ?? masterLevel) * 100)));
  const masterLvlR = Math.round(Math.min(100, Math.max(0, (masterStereoLevel?.r ?? masterLevel) * 100)));

  return (
    <section
      id="soundcraft-mix-window"
      className="sc-mix-window"
      aria-label="SoundCraft Mix Window"
      onClick={() => setSendPopover(null)}
    >
      {/* Top SoundCraft Mix Header */}
      <div className="sc-mix-titlebar">
        <div className="sc-mix-titlebar-left">
          <span className="sc-mix-brand-badge">SoundCraft</span>
        </div>
        <h2 id="sc-mix-window-title" className="sc-mix-title">
          {sessionTitle || 'Midnight Session'} — Mix
        </h2>
        <div className="sc-mix-titlebar-right">
          <button
            type="button"
            className={`sc-mix-top-btn ${rendererOpen ? 'active' : ''}`}
            onClick={() => setRendererOpen((v) => !v)}
            title="7.1.4 Spatial Renderer"
          >
            <Radio size={12} />
            <span>Spatial</span>
          </button>
          <button
            type="button"
            className="sc-mix-top-btn"
            onClick={onClose}
            title="Return to Edit View"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Main 3-Pane Mix Console */}
      <div className="sc-mix-body">
        {/* 1. LEFT: Tracks and Groups Sidebar */}
        <aside id="sc-mix-tracks-sidebar" className="sc-mix-left-sidebar" aria-label="Tracks and Groups">
          <div className="sc-mix-sidebar-tab">Tracks and Groups</div>

          <div className="sc-mix-sidebar-section-head">
            <span>TRACKS</span>
            <div className="sc-mix-sidebar-head-btns">
              <Search size={11} />
              <Plus size={12} />
            </div>
          </div>

          <div className="sc-mix-search-wrap">
            <Search size={11} className="sc-mix-search-ico" />
            <input
              type="text"
              className="sc-mix-search-input"
              placeholder="Find tracks"
              value={trackSearch}
              onChange={(e) => setTrackSearch(e.target.value)}
              aria-label="Find tracks"
            />
          </div>

          <div className="sc-mix-track-list">
            {filteredTracks.map((track) => {
              const lvl = Math.round(Math.min(100, (trackLevels[track.id] ?? 0.2) * 100));
              const active = track.id === selectedTrackId;
              return (
                <button
                  key={track.id}
                  type="button"
                  className={`sc-mix-track-row ${active ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTrack(track.id, false);
                    setActiveInsertTarget({ trackId: track.id, trackName: track.name, slotIndex: 2 });
                  }}
                >
                  <span className="sc-mix-track-dot" style={{ backgroundColor: track.color }} />
                  <span className="sc-mix-track-row-name">{track.name}</span>
                  <span className="sc-mix-mini-activity" aria-hidden="true">
                    <em style={{ width: `${lvl}%` }} />
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              className="sc-mix-track-row"
              onClick={() => setActiveInsertTarget({ trackId: 'verb', trackName: 'Verb', slotIndex: 0 })}
            >
              <span className="sc-mix-track-dot" style={{ backgroundColor: '#94a3b8' }} />
              <span className="sc-mix-track-row-name">Verb</span>
            </button>
            <button
              type="button"
              className="sc-mix-track-row"
              onClick={() => setActiveInsertTarget({ trackId: 'master', trackName: 'Master 1', slotIndex: 0 })}
            >
              <span className="sc-mix-track-dot" style={{ backgroundColor: '#cbd5e1' }} />
              <span className="sc-mix-track-row-name">Master 1</span>
            </button>
          </div>

          <div className="sc-mix-groups-section">
            <div className="sc-mix-sidebar-section-head">
              <span>GROUPS</span>
              <div className="sc-mix-sidebar-head-btns mono">
                <span>a-z</span>
                <Plus size={12} />
              </div>
            </div>
            <div className="sc-mix-search-wrap">
              <Search size={11} className="sc-mix-search-ico" />
              <input
                type="text"
                className="sc-mix-search-input"
                placeholder="Find groups"
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                aria-label="Find groups"
              />
            </div>
            <div className="sc-mix-group-item">&lt;ALL&gt;</div>
          </div>
        </aside>

        {/* 2. CENTER: SoundCraft Channel Strips */}
        <div className="sc-mix-strips-scroll">
          <div className="sc-mix-strips-row">
            {tracks.map((track) => {
              const selected = track.id === selectedTrackId;
              const stereo = isStereoStrip(track);
              const stereoLvl = trackStereoLevels[track.id] ?? {
                l: trackLevels[track.id] ?? 0,
                r: trackLevels[track.id] ?? 0,
              };
              const lvlL = Math.round(Math.min(100, Math.max(0, stereoLvl.l * 100)));
              const lvlR = Math.round(Math.min(100, Math.max(0, stereoLvl.r * 100)));
              const verbSendLvl = track.sends['bus-reverb'] ?? 0;

              return (
                <div
                  key={track.id}
                  id={`sc-mix-strip-${track.id}`}
                  ref={(el) => {
                    stripRefs.current[track.id] = el;
                  }}
                  className={`sc-mix-strip ${selected ? 'selected' : ''}`}
                  onClick={() => onSelectTrack(track.id, false)}
                >
                  <div className="sc-mix-strip-cap" style={{ backgroundColor: track.color }} />

                  {/* INSERTS A-E */}
                  <div className="sc-mix-block-title">INSERTS A-E</div>
                  <div className="sc-mix-slots">
                    {SLOT_LETTERS.map((letter, slotIdx) => {
                      const pluginId = track.insertSlots[slotIdx] ?? null;
                      const bypassed = Boolean(track.insertBypassed?.[slotIdx]);
                      const isTarget =
                        activeInsertTarget.trackId === track.id &&
                        activeInsertTarget.slotIndex === slotIdx;
                      return (
                        <div
                          key={letter}
                          className={`sc-mix-insert-row ${pluginId ? 'filled' : ''} ${
                            bypassed ? 'bypassed' : ''
                          } ${isTarget ? 'target' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSendPopover(null);
                            onSelectTrack(track.id, false);
                            setActiveInsertTarget({
                              trackId: track.id,
                              trackName: track.name,
                              slotIndex: slotIdx,
                            });
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (pluginId === 'eq') onOpenTrackEq(track.id);
                          }}
                        >
                          <button
                            type="button"
                            className={`sc-mix-slot-dot ${pluginId && !bypassed ? 'on' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (pluginId) onToggleTrackInsertBypass(track.id, slotIdx);
                            }}
                            title={pluginId ? 'Toggle bypass' : `Insert ${letter}`}
                            aria-label={`Insert ${letter} bypass`}
                          />
                          <span className="sc-mix-slot-label">
                            {pluginId ? formatShortPlugin(pluginId) : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* SENDS A-E */}
                  <div className="sc-mix-block-title">SENDS A-E</div>
                  <div className="sc-mix-slots sends">
                    {SEND_LETTERS.map((letter, sIdx) => {
                      const isVerbSlot = sIdx === 0 && verbSendLvl > 0.01;
                      const isPopoverHere =
                        sendPopover?.trackId === track.id && sendPopover?.slotIndex === sIdx;
                      return (
                        <div
                          key={letter}
                          className="sc-mix-send-row-wrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            id={`sc-send-${track.id}-${letter}`}
                            type="button"
                            className={`sc-mix-send-row ${isVerbSlot ? 'active' : ''}`}
                            onClick={() => {
                              setSendSearch('');
                              setSendPopover((prev) =>
                                prev?.trackId === track.id && prev?.slotIndex === sIdx
                                  ? null
                                  : { trackId: track.id, slotIndex: sIdx },
                              );
                            }}
                          >
                            <span className="sc-mix-send-letter">{letter}</span>
                            <span className="sc-mix-send-name">{isVerbSlot ? 'Verb' : ''}</span>
                            {isVerbSlot && (
                              <span className="sc-mix-send-bar" aria-hidden="true">
                                <em style={{ width: `${Math.round(verbSendLvl * 100)}%` }} />
                              </span>
                            )}
                          </button>

                          {/* Searchable Send Destination Popover */}
                          {isPopoverHere && (
                            <div
                              id="sc-send-destination-popover"
                              className="sc-send-popover"
                              role="dialog"
                              aria-label={`Send ${SLOT_LETTERS[sIdx]} Choose destination`}
                            >
                              <div className="sc-send-popover-title">
                                Send {SLOT_LETTERS[sIdx]} · Choose destination
                              </div>
                              <input
                                type="text"
                                className="sc-send-popover-search"
                                placeholder="Search outputs and buses..."
                                value={sendSearch}
                                onChange={(e) => setSendSearch(e.target.value)}
                                autoFocus
                              />
                              <div className="sc-send-popover-group">Output</div>
                              {sendDestinations.outputs.map((out) => (
                                <button
                                  key={out}
                                  type="button"
                                  className="sc-send-popover-item"
                                  onClick={() => {
                                    onChangeTrackSendLevel(track.id, 'bus-submix', 0.35);
                                    setSendPopover(null);
                                  }}
                                >
                                  <span>{out}</span>
                                </button>
                              ))}
                              <div className="sc-send-popover-group">Bus</div>
                              {sendDestinations.buses.map((b) => (
                                <button
                                  key={b.id}
                                  type="button"
                                  className="sc-send-popover-item"
                                  onClick={() => {
                                    onChangeTrackSendLevel(track.id, b.id, 0.4);
                                    setSendPopover(null);
                                  }}
                                >
                                  <span>{b.label}</span>
                                </button>
                              ))}
                              <button
                                type="button"
                                className="sc-send-popover-item muted"
                                onClick={() => setSendPopover(null)}
                              >
                                <span>new mono bus</span>
                              </button>
                              <button
                                type="button"
                                className="sc-send-popover-item muted"
                                onClick={() => setSendPopover(null)}
                              >
                                <span>new stereo bus</span>
                              </button>
                              <button
                                type="button"
                                className="sc-send-popover-item"
                                onClick={() => setSendPopover(null)}
                              >
                                <span>Track</span>
                                <ChevronRight size={11} />
                              </button>
                              <button
                                type="button"
                                className="sc-send-popover-item muted"
                                onClick={() => setSendPopover(null)}
                              >
                                <span>new track...</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* I/O + Auto Read + Group */}
                  <div className="sc-mix-block-title">I/O</div>
                  <div className="sc-mix-io-stack" onClick={(e) => e.stopPropagation()}>
                    <select
                      className="sc-mix-io-select"
                      value={track.inputSource || 'In 1'}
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
                      className="sc-mix-io-select"
                      value={track.outputBusId || 'master'}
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
                    <div className="sc-mix-auto-pill">auto {track.automationMode || 'read'}</div>
                    <div className="sc-mix-group-pill">no group</div>
                  </div>

                  {/* Pan Knobs */}
                  <div className={`sc-mix-pan-row ${stereo ? 'dual' : 'single'}`}>
                    {stereo ? (
                      <>
                        <MixPanKnob
                          value={Math.max(-1, track.pan - 0.5)}
                          defaultValue={-1}
                          ariaLabel={`${track.name} Left Pan`}
                          caption="<100"
                          onChange={(v) => onChangeTrackPan(track.id, v)}
                        />
                        <MixPanKnob
                          value={Math.min(1, track.pan + 0.5)}
                          defaultValue={1}
                          ariaLabel={`${track.name} Right Pan`}
                          caption="100>"
                          onChange={(v) => onChangeTrackPan(track.id, v)}
                        />
                      </>
                    ) : (
                      <MixPanKnob
                        value={track.pan}
                        defaultValue={0}
                        ariaLabel={`${track.name} Pan`}
                        ringColor="#94a3b8"
                        caption={track.pan === 0 ? '0' : `${Math.round(track.pan * 100)}`}
                        onChange={(v) => onChangeTrackPan(track.id, v)}
                      />
                    )}
                  </div>

                  {/* I / R + S / M Buttons */}
                  <div className="sc-mix-btn-grid" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`sc-mix-mini-btn ${track.pfl ? 'active' : ''}`}
                      onClick={() => onTogglePfl(track.id)}
                      title="Input Monitor / PFL"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      className={`sc-mix-mini-btn rec ${track.armed ? 'active' : ''}`}
                      title="Record Arm"
                    >
                      ●
                    </button>
                    <button
                      type="button"
                      className={`sc-mix-mini-btn solo ${track.solo ? 'active' : ''}`}
                      onClick={() => onToggleSolo(track.id)}
                      aria-pressed={track.solo}
                    >
                      S
                    </button>
                    <button
                      type="button"
                      className={`sc-mix-mini-btn mute ${track.muted ? 'active' : ''}`}
                      onClick={() => onToggleMute(track.id)}
                      aria-pressed={track.muted}
                    >
                      M
                    </button>
                  </div>

                  {/* Calibrated Vertical Fader + Dual Meter */}
                  <div className="sc-mix-fader-zone" onClick={(e) => e.stopPropagation()}>
                    <div className="sc-mix-fader-scale mono" aria-hidden="true">
                      {FADER_SCALE.map((t) => (
                        <span key={t}>{t}</span>
                      ))}
                    </div>
                    <div className="sc-mix-fader-track">
                      <input
                        type="range"
                        min={-60}
                        max={12}
                        step={0.1}
                        value={track.volumeDb}
                        onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                        onDoubleClick={() => onChangeTrackVolume(track.id, 0)}
                        className="sc-mix-vslider"
                        aria-label={`${track.name} volume fader`}
                      />
                    </div>
                    <div className="sc-mix-meter-pair" aria-hidden="true">
                      <div className="sc-mix-meter-col">
                        <div className="sc-mix-meter-fill" style={{ height: `${lvlL}%` }} />
                      </div>
                      <div className="sc-mix-meter-col">
                        <div className="sc-mix-meter-fill" style={{ height: `${lvlR}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Bottom Readout & Track Name */}
                  <div className="sc-mix-bottom-readout">
                    <span className="sc-mix-db-val mono">{track.volumeDb.toFixed(1)}</span>
                    <span className="sc-mix-kind-lbl">{getTrackTypeLabel(track)}</span>
                    <div className="sc-mix-name-pill">{track.name}</div>
                    <div className="sc-mix-strip-foot" style={{ backgroundColor: track.color }} />
                  </div>
                </div>
              );
            })}

            {/* Verb Aux Strip */}
            <div className="sc-mix-strip aux">
              <div className="sc-mix-strip-cap" style={{ backgroundColor: '#94a3b8' }} />
              <div className="sc-mix-block-title">INSERTS A-E</div>
              <div className="sc-mix-slots">
                {SLOT_LETTERS.map((l, idx) => (
                  <div key={l} className={`sc-mix-insert-row ${idx === 0 ? 'filled' : ''}`}>
                    <span className={`sc-mix-slot-dot ${idx === 0 ? 'on' : ''}`} />
                    <span className="sc-mix-slot-label">{idx === 0 ? 'Plate' : ''}</span>
                  </div>
                ))}
              </div>
              <div className="sc-mix-block-title">SENDS A-E</div>
              <div className="sc-mix-slots sends">
                {SEND_LETTERS.map((l) => (
                  <div key={l} className="sc-mix-send-row">
                    <span className="sc-mix-send-letter">{l}</span>
                  </div>
                ))}
              </div>
              <div className="sc-mix-block-title">I/O</div>
              <div className="sc-mix-io-stack">
                <div className="sc-mix-io-static">Verb</div>
                <div className="sc-mix-io-static">Out 1-2</div>
                <div className="sc-mix-auto-pill">auto read</div>
                <div className="sc-mix-group-pill">no group</div>
              </div>
              <div className="sc-mix-pan-row dual">
                <MixPanKnob value={-1} defaultValue={-1} ariaLabel="Verb Left Pan" caption="<100" onChange={() => {}} />
                <MixPanKnob value={1} defaultValue={1} ariaLabel="Verb Right Pan" caption="100>" onChange={() => {}} />
              </div>
              <div className="sc-mix-btn-grid">
                <button
                  type="button"
                  className={`sc-mix-mini-btn solo ${verbSolo ? 'active' : ''}`}
                  onClick={() => setVerbSolo((v) => !v)}
                >
                  S
                </button>
                <button
                  type="button"
                  className={`sc-mix-mini-btn mute ${verbMuted ? 'active' : ''}`}
                  onClick={() => setVerbMuted((v) => !v)}
                >
                  M
                </button>
              </div>
              <div className="sc-mix-fader-zone">
                <div className="sc-mix-fader-scale mono" aria-hidden="true">
                  {FADER_SCALE.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                <div className="sc-mix-fader-track">
                  <input
                    type="range"
                    min={-60}
                    max={12}
                    step={0.1}
                    value={verbVolumeDb}
                    onChange={(e) => setVerbVolumeDb(Number(e.target.value))}
                    className="sc-mix-vslider"
                    aria-label="Verb Aux fader"
                  />
                </div>
                <div className="sc-mix-meter-pair" aria-hidden="true">
                  <div className="sc-mix-meter-col">
                    <div className="sc-mix-meter-fill" style={{ height: `${Math.round(masterLvlL * 0.55)}%` }} />
                  </div>
                  <div className="sc-mix-meter-col">
                    <div className="sc-mix-meter-fill" style={{ height: `${Math.round(masterLvlR * 0.55)}%` }} />
                  </div>
                </div>
              </div>
              <div className="sc-mix-bottom-readout">
                <span className="sc-mix-db-val mono">{verbVolumeDb.toFixed(1)}</span>
                <span className="sc-mix-kind-lbl">aux</span>
                <div className="sc-mix-name-pill">Verb</div>
                <div className="sc-mix-strip-foot" style={{ backgroundColor: '#94a3b8' }} />
              </div>
            </div>

            {/* Master 1 Strip */}
            <div className="sc-mix-strip master">
              <div className="sc-mix-strip-cap" style={{ backgroundColor: '#cbd5e1' }} />
              <div className="sc-mix-block-title">INSERTS A-E</div>
              <div className="sc-mix-slots">
                {SLOT_LETTERS.map((l, idx) => (
                  <div
                    key={l}
                    className={`sc-mix-insert-row ${idx === 0 ? 'filled' : ''}`}
                    onClick={() => {
                      if (idx === 0) onOpenMasterEq();
                    }}
                  >
                    <span className={`sc-mix-slot-dot ${idx === 0 ? 'on' : ''}`} />
                    <span className="sc-mix-slot-label">{idx === 0 ? 'Max' : ''}</span>
                  </div>
                ))}
              </div>
              <div className="sc-mix-block-title">I/O</div>
              <div className="sc-mix-io-stack">
                <div className="sc-mix-io-static">Out 1-2</div>
                <div className="sc-mix-auto-pill">auto read</div>
                <div className="sc-mix-group-pill">no group</div>
              </div>
              <div className="sc-mix-fader-zone master-tall">
                <div className="sc-mix-fader-scale mono" aria-hidden="true">
                  {FADER_SCALE.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
                <div className="sc-mix-fader-track">
                  <input
                    type="range"
                    min={-60}
                    max={12}
                    step={0.1}
                    value={masterVolumeDb}
                    onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                    onDoubleClick={() => onChangeMasterVolume(0)}
                    className="sc-mix-vslider"
                    aria-label="Master 1 volume fader"
                  />
                </div>
                <div className="sc-mix-meter-pair" aria-hidden="true">
                  <div className="sc-mix-meter-col">
                    <div className="sc-mix-meter-fill" style={{ height: `${masterLvlL}%` }} />
                  </div>
                  <div className="sc-mix-meter-col">
                    <div className="sc-mix-meter-fill" style={{ height: `${masterLvlR}%` }} />
                  </div>
                </div>
              </div>
              <div className="sc-mix-bottom-readout">
                <span className="sc-mix-db-val mono">{masterVolumeDb.toFixed(1)}</span>
                <span className="sc-mix-kind-lbl">master</span>
                <div className="sc-mix-name-pill">Master 1</div>
                <div className="sc-mix-strip-foot" style={{ backgroundColor: '#cbd5e1' }} />
              </div>
            </div>
          </div>
        </div>

        {/* 3. RIGHT: SoundCraft Insert Plugin Browser Sidebar */}
        <aside id="sc-mix-plugin-browser" className="sc-mix-right-browser" aria-label="Insert Plugin Browser">
          <div className="sc-mix-sidebar-tab">Insert Plugin</div>

          <div className="sc-mix-browser-slot-head">
            <span>
              {activeInsertTarget.trackName} · Insert {SLOT_LETTERS[activeInsertTarget.slotIndex]}
            </span>
            <button type="button" className="sc-mix-browser-x" onClick={onClose} aria-label="Close">
              <X size={12} />
            </button>
          </div>

          <div className="sc-mix-browser-controls">
            <input
              type="text"
              className="sc-mix-browser-search"
              placeholder="Search plugins and presets"
              value={pluginSearch}
              onChange={(e) => setPluginSearch(e.target.value)}
              aria-label="Search plugins and presets"
            />
            <div className="sc-mix-browser-filters">
              <button
                type="button"
                className={`sc-mix-filter-pill ${favoritesOnly ? 'active' : ''}`}
                onClick={() => setFavoritesOnly((v) => !v)}
              >
                <Star size={10} />
                <span>Favorites</span>
              </button>
              <span className="sc-mix-filter-pill">Recent</span>
              <span className="sc-mix-filter-pill select">Effects ▾</span>
            </div>
            <div className="sc-mix-browser-groupby">
              <span className="sc-mix-groupby-lbl">Group by</span>
              <div className="sc-mix-groupby-pills">
                <button
                  type="button"
                  className={pluginGroupBy === 'maker' ? 'active' : ''}
                  onClick={() => setPluginGroupBy('maker')}
                >
                  Maker
                </button>
                <button
                  type="button"
                  className={pluginGroupBy === 'category' ? 'active' : ''}
                  onClick={() => setPluginGroupBy('category')}
                >
                  Category
                </button>
                <button
                  type="button"
                  className={pluginGroupBy === 'az' ? 'active' : ''}
                  onClick={() => setPluginGroupBy('az')}
                >
                  A-Z
                </button>
              </div>
              <div className="sc-mix-view-icons">
                <span className="active"><List size={11} /></span>
                <span><LayoutGrid size={11} /></span>
              </div>
            </div>
          </div>

          <div className="sc-mix-plugin-list">
            {pluginGroupBy === 'category' ? (
              PLUGIN_CATEGORIES.map((cat) => {
                const items = filteredPlugins.filter((p) => p.category === cat);
                if (items.length === 0) return null;
                return (
                  <div key={cat} className="sc-mix-plugin-cat">
                    <div className="sc-mix-plugin-cat-head">
                      ▾ {cat} · {items.length}
                    </div>
                    {items.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`sc-mix-plugin-row ${selectedPluginId === p.id ? 'selected' : ''}`}
                        onClick={() => setSelectedPluginId(p.id)}
                        onDoubleClick={() => applySelectedPlugin(p)}
                      >
                        <span className="sc-mix-plugin-left">
                          <span className="sc-mix-plugin-dot" style={{ backgroundColor: p.color }} />
                          <span>{p.name}</span>
                        </span>
                        <span className="sc-mix-plugin-maker">{p.maker}</span>
                      </button>
                    ))}
                  </div>
                );
              })
            ) : (
              filteredPlugins.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`sc-mix-plugin-row ${selectedPluginId === p.id ? 'selected' : ''}`}
                  onClick={() => setSelectedPluginId(p.id)}
                  onDoubleClick={() => applySelectedPlugin(p)}
                >
                  <span className="sc-mix-plugin-left">
                    <span className="sc-mix-plugin-dot" style={{ backgroundColor: p.color }} />
                    <span>{p.name}</span>
                  </span>
                  <span className="sc-mix-plugin-maker">{p.maker}</span>
                </button>
              ))
            )}
          </div>

          <div className="sc-mix-browser-footer">
            <button
              id="sc-mix-insert-confirm-btn"
              type="button"
              className="sc-mix-insert-btn primary"
              onClick={() => applySelectedPlugin()}
            >
              Insert
            </button>
            <button
              type="button"
              className="sc-mix-insert-btn"
              onClick={() => {
                setPluginSearch('');
                setFavoritesOnly(false);
              }}
            >
              Full browser
            </button>
          </div>
        </aside>
      </div>

      {/* Optional 7.1.4 Spatial Renderer Overlay */}
      <SpatialRendererPanel
        open={rendererOpen}
        tracks={tracks}
        selectedTrackId={selectedTrackId}
        onSelectTrack={(id) => onSelectTrack(id, false)}
        onUpdateSpatialPos={onUpdateTrackSpatialPos}
        onClose={() => setRendererOpen(false)}
      />
    </section>
  );
}
