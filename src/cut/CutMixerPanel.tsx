import { useEffect, useRef, useState } from 'react';
import type { AudioChannelState } from './types';

export interface CutMixerPanelProps {
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  meterLevels: { V1: number; A1: number; A2: number; MASTER: number };
  masterGainDb: number;
  masterMuted: boolean;
  isPlaying: boolean;
  hasAudio: boolean;
  onUpdateChannel: (
    track: 'V1' | 'A1' | 'A2',
    patch: Partial<AudioChannelState>,
  ) => void;
  onChangeMasterGain: (db: number) => void;
  onToggleMasterMute: () => void;
}

const MIN_DB = -24;
const MAX_DB = 12;

function clampDb(db: number): number {
  return Math.max(MIN_DB, Math.min(MAX_DB, db));
}

function dbToFraction(db: number): number {
  return Math.max(0, Math.min(1, (clampDb(db) - MIN_DB) / (MAX_DB - MIN_DB)));
}

function fractionToDb(frac: number): number {
  const raw = MIN_DB + Math.max(0, Math.min(1, frac)) * (MAX_DB - MIN_DB);
  return Math.round(raw * 2) / 2;
}

function VerticalMeterBar({
  level,
  peak,
  muted,
}: {
  level: number;
  peak: number;
  muted: boolean;
}) {
  const segments = 16;
  const safeLevel = muted ? 0 : Math.max(0, Math.min(1, level));
  const safePeak = muted ? 0 : Math.max(0, Math.min(1, peak));
  const activeCount = safeLevel > 0.005 ? Math.round(safeLevel * segments) : 0;
  const peakIdx =
    safePeak > 0.005
      ? Math.min(segments - 1, Math.round(safePeak * (segments - 1)))
      : -1;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column-reverse',
        gap: 1.5,
        width: 5,
        height: 86,
        padding: 1,
        background: '#0d0d0d',
        borderRadius: 2,
        border: '1px solid #262626',
      }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const lit = idx < activeCount || idx === peakIdx;
        const color = idx >= 13 ? '#ef4444' : idx >= 10 ? '#eab308' : '#22c55e';
        return (
          <span
            key={idx}
            style={{
              flex: 1,
              borderRadius: 1,
              background: lit ? color : '#1a1a1a',
              opacity: idx === peakIdx && idx >= activeCount ? 0.95 : 1,
            }}
          />
        );
      })}
    </div>
  );
}

function VerticalFader({
  id,
  valueDb,
  accent,
  onChange,
}: {
  id: string;
  valueDb: number;
  accent: string;
  onChange: (db: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const clamped = clampDb(valueDb);
  const frac = dbToFraction(clamped);
  const zeroFrac = dbToFraction(0);

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const nextFrac = 1 - (clientY - rect.top) / rect.height;
    onChange(fractionToDb(nextFrac));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    updateFromClientY(e.clientY);

    const onMove = (ev: PointerEvent) => {
      updateFromClientY(ev.clientY);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={`${id} vertical fader`}
      aria-orientation="vertical"
      aria-valuemin={MIN_DB}
      aria-valuemax={MAX_DB}
      aria-valuenow={clamped}
      data-testid={`mixer-fader-${id}`}
      data-gain-db={clamped}
      onPointerDown={handlePointerDown}
      onDoubleClick={() => onChange(0)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(MAX_DB, clamped + 1));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(MIN_DB, clamped - 1));
        }
      }}
      title="Drag up/down to adjust gain · Double-click to reset to 0 dB"
      style={{
        position: 'relative',
        width: 16,
        height: 86,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'ns-resize',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      {/* Fader Rail */}
      <div
        style={{
          position: 'relative',
          width: 4,
          height: '100%',
          borderRadius: 2,
          background: '#171717',
          border: '1px solid #262626',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: `${frac * 100}%`,
            background: accent,
            opacity: 0.78,
          }}
        />
      </div>

      {/* 0 dB Unity Tick */}
      <div
        style={{
          position: 'absolute',
          left: 1,
          right: 1,
          bottom: `${zeroFrac * 100}%`,
          height: 1,
          background: 'rgba(161, 161, 170, 0.45)',
          pointerEvents: 'none',
        }}
      />

      {/* Metallic Fader Cap */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: `calc(${frac * 100}% - 5px)`,
          transform: 'translateX(-50%)',
          width: 14,
          height: 10,
          borderRadius: 2,
          background: 'linear-gradient(180deg, #52525b 0%, #27272a 50%, #3f3f46 100%)',
          border: '1px solid #71717a',
          boxShadow: '0 2px 4px rgba(0,0,0,0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <span style={{ width: 8, height: 1.5, background: '#fafafa', borderRadius: 1 }} />
      </div>
    </div>
  );
}

export function CutMixerPanel({
  channels,
  meterLevels,
  masterGainDb,
  masterMuted,
  isPlaying,
  hasAudio,
  onUpdateChannel,
  onChangeMasterGain,
  onToggleMasterMute,
}: CutMixerPanelProps) {
  const [peaks, setPeaks] = useState<Record<string, number>>({
    A1: 0,
    A2: 0,
    A3: 0,
    Master: 0,
  });

  const anySolo = Boolean(channels.A1.solo || channels.A2.solo || channels.V1.solo);
  const activeAudio = isPlaying && hasAudio && !masterMuted;
  const masterScale = Math.max(0, Math.min(1.5, Math.pow(10, clampDb(masterGainDb) / 20)));

  const rawA1 =
    activeAudio && !channels.A1.muted && (!anySolo || channels.A1.solo)
      ? Math.min(1, (meterLevels.A1 || 0) * masterScale)
      : 0;
  const rawA2 =
    activeAudio && !channels.A2.muted && (!anySolo || channels.A2.solo)
      ? Math.min(1, (meterLevels.A2 || 0) * masterScale)
      : 0;
  const rawA3 =
    activeAudio && !channels.V1.muted && (!anySolo || channels.V1.solo)
      ? Math.min(1, (meterLevels.V1 || 0) * masterScale)
      : 0;
  const rawMaster = activeAudio
    ? Math.min(1, Math.max(meterLevels.MASTER || 0, rawA1, rawA2, rawA3) * masterScale)
    : 0;

  // Strictly zero peaks to silence when paused or empty
  useEffect(() => {
    if (!activeAudio) {
      setPeaks({ A1: 0, A2: 0, A3: 0, Master: 0 });
      return;
    }
    setPeaks((prev) => ({
      A1: Math.max(rawA1, (prev.A1 ?? 0) * 0.9),
      A2: Math.max(rawA2, (prev.A2 ?? 0) * 0.9),
      A3: Math.max(rawA3, (prev.A3 ?? 0) * 0.9),
      Master: Math.max(rawMaster, (prev.Master ?? 0) * 0.9),
    }));
  }, [activeAudio, rawA1, rawA2, rawA3, rawMaster]);

  const strips = [
    {
      id: 'A1' as const,
      header: 'A1',
      label: 'Audio 1',
      title: 'A1 Audio Track',
      channelKey: 'A1' as const,
      gainDb: clampDb(channels.A1.gainDb),
      muted: channels.A1.muted,
      solo: channels.A1.solo,
      pan: channels.A1.pan ?? 0,
      hasDy: Boolean(channels.A1.compressor || channels.A1.limiter),
      hasEq: Boolean(channels.A1.eqLow || channels.A1.eqMid || channels.A1.eqHigh),
      hasFx: Boolean(channels.A1.humCut || channels.A1.duckingEnabled),
      level: Math.max(rawA1, rawA3),
      peak: Math.max(peaks.A1 ?? 0, peaks.A3 ?? 0),
    },
    {
      id: 'Master' as const,
      header: 'Bus1',
      label: 'Bus 1',
      title: 'Master Output Bus 1',
      channelKey: null,
      gainDb: clampDb(masterGainDb),
      muted: masterMuted,
      solo: false,
      pan: 0,
      hasDy: Boolean(channels.A1.limiter || channels.V1.limiter),
      hasEq: Boolean(channels.A1.eqLow || channels.A1.eqMid || channels.A1.eqHigh),
      hasFx: false,
      level: rawMaster,
      peak: peaks.Master ?? 0,
    },
  ];

  return (
    <aside
      className="cut-desk-mixer r21-mixer"
      data-testid="audio-mixer-panel"
      aria-label="Audio Mixer"
      style={{
        width: 172,
        minWidth: 172,
        flexShrink: 0,
        borderLeft: '1px solid rgba(255,255,255,0.08)',
        background: '#141416',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        style={{
          height: 26,
          padding: '0 8px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          background: '#161619',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: '#e4e4e7' }}>Mixer</span>
        <span className="cut-desk-mono" style={{ fontSize: 9.5, color: '#71717a' }}>
          48kHz
        </span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 1,
          background: 'rgba(255,255,255,0.06)',
          overflowY: 'auto',
          alignItems: 'stretch',
        }}
      >
        {strips.map((ch) => {
          const isMaster = ch.id === 'Master';
          const levelL = ch.level;
          const levelR = ch.level * 0.94;
          const isSilent = ch.muted || masterMuted || !activeAudio;
          const panDotX = Math.max(12, Math.min(88, 50 + ch.pan * 38));

          return (
            <div
              key={ch.id}
              data-mixer-strip={ch.id}
              title={ch.title}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 4,
                padding: '5px 4px 6px',
                background: '#141416',
                borderTop: isMaster ? '2px solid #0ea5e9' : '2px solid #22c55e',
              }}
            >
              {/* Channel Header */}
              <span style={{ fontSize: 10, fontWeight: 700, color: '#d4d4d8' }}>
                {ch.header}
              </span>

              {/* FX / DY / EQ Status Pills */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 8.5, fontWeight: 700 }}>
                {!isMaster && (
                  <span style={{ color: ch.hasFx ? '#a78bfa' : '#52525b' }}>FX</span>
                )}
                <span style={{ color: ch.hasDy ? '#eab308' : '#71717a' }}>DY</span>
                <span style={{ color: ch.hasEq ? '#38bdf8' : '#22d3ee', opacity: ch.hasEq ? 1 : 0.65 }}>
                  EQ
                </span>
              </div>

              {/* Compact 2D Pan Box (A1) or Bus Spacer */}
              {!isMaster ? (
                <div
                  title={`Pan: ${ch.pan.toFixed(2)} (click to center)`}
                  onClick={() => ch.channelKey && onUpdateChannel(ch.channelKey, { pan: 0 })}
                  style={{
                    position: 'relative',
                    width: 46,
                    height: 30,
                    borderRadius: 3,
                    background: '#0d0d10',
                    border: '1px solid rgba(255,255,255,0.1)',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: 0,
                      bottom: 0,
                      width: 1,
                      background: 'rgba(255,255,255,0.08)',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: 0,
                      right: 0,
                      height: 1,
                      background: 'rgba(255,255,255,0.08)',
                    }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      left: `${panDotX}%`,
                      top: '35%',
                      width: 5,
                      height: 5,
                      transform: 'translate(-50%, -50%)',
                      borderRadius: '50%',
                      background: '#38bdf8',
                    }}
                  />
                </div>
              ) : (
                <div style={{ height: 30 }} />
              )}

              {/* Amber Track Name / Bus Name */}
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 600,
                  color: isMaster ? '#a1a1aa' : '#f59e0b',
                  whiteSpace: 'nowrap',
                }}
              >
                {ch.label}
              </span>

              {/* S / M Buttons */}
              <div style={{ display: 'flex', gap: 3 }}>
                {!isMaster && ch.channelKey && (
                  <button
                    type="button"
                    aria-pressed={ch.solo}
                    onClick={() => onUpdateChannel(ch.channelKey, { solo: !ch.solo })}
                    title={`Solo ${ch.header}`}
                    style={{
                      width: 18,
                      height: 16,
                      padding: 0,
                      borderRadius: 3,
                      border: '1px solid',
                      borderColor: ch.solo ? '#eab308' : 'rgba(255,255,255,0.12)',
                      background: ch.solo ? 'rgba(234, 179, 8, 0.22)' : '#1c1c20',
                      color: ch.solo ? '#fde047' : '#a1a1aa',
                      fontSize: 8.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    S
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={ch.muted}
                  onClick={() => {
                    if (isMaster) onToggleMasterMute();
                    else if (ch.channelKey) {
                      onUpdateChannel(ch.channelKey, { muted: !ch.muted });
                    }
                  }}
                  title={`Mute ${ch.header}`}
                  style={{
                    width: 18,
                    height: 16,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid',
                    borderColor: ch.muted ? '#ef4444' : 'rgba(255,255,255,0.12)',
                    background: ch.muted ? 'rgba(239, 68, 68, 0.22)' : '#1c1c20',
                    color: ch.muted ? '#fca5a5' : '#a1a1aa',
                    fontSize: 8.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  M
                </button>
              </div>

              {/* Numeric dB Readout */}
              <span
                className="cut-desk-mono"
                data-testid={`mixer-db-${ch.id}`}
                style={{ fontSize: 9, color: '#a1a1aa', lineHeight: 1 }}
              >
                {ch.gainDb > 0 ? `+${ch.gainDb.toFixed(1)}` : ch.gainDb.toFixed(1)}
              </span>

              {/* Vertical Fader + Stereo Meter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                <VerticalFader
                  id={ch.id}
                  valueDb={ch.gainDb}
                  accent={isMaster ? '#38bdf8' : '#22c55e'}
                  onChange={(db) => {
                    if (isMaster) onChangeMasterGain(db);
                    else if (ch.channelKey) onUpdateChannel(ch.channelKey, { gainDb: db });
                  }}
                />
                <div style={{ display: 'flex', gap: 1.5 }}>
                  <VerticalMeterBar level={levelL} peak={ch.peak} muted={isSilent} />
                  <VerticalMeterBar level={levelR} peak={ch.peak} muted={isSilent} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
