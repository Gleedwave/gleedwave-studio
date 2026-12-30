import { useEffect, useRef, useState } from 'react';

interface MixerChannel {
  id: 'A1' | 'A2' | 'A3' | 'Master';
  label: string;
  gainDb: number;
  muted: boolean;
  solo: boolean;
}

interface AudioMixerPanelProps {
  masterGainDb: number;
  masterMuted: boolean;
  isPlaying: boolean;
  playheadMs: number;
  hasAudio: boolean;
  onChangeMasterGain: (db: number) => void;
  onToggleMasterMute: () => void;
}

const MIN_DB = -24;
const MAX_DB = 12;

function dbToFraction(db: number): number {
  return Math.max(0, Math.min(1, (db - MIN_DB) / (MAX_DB - MIN_DB)));
}

function fractionToDb(frac: number): number {
  const raw = MIN_DB + Math.max(0, Math.min(1, frac)) * (MAX_DB - MIN_DB);
  return Math.round(raw * 2) / 2;
}

function VerticalMeterBar({ level, peak, muted }: { level: number; peak: number; muted: boolean }) {
  const segments = 18;
  const activeCount = muted ? 0 : Math.round(Math.max(0, Math.min(1, level)) * segments);
  const peakIdx = muted ? -1 : Math.min(segments - 1, Math.round(Math.max(0, Math.min(1, peak)) * (segments - 1)));

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column-reverse',
        gap: 1.5,
        width: 6,
        height: 112,
        padding: 1,
        background: '#09090b',
        borderRadius: 2,
        border: '1px solid #27272a',
      }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const lit = idx < activeCount || idx === peakIdx;
        const color = idx >= 15 ? '#ef4444' : idx >= 12 ? '#eab308' : '#22c55e';
        return (
          <span
            key={idx}
            style={{
              flex: 1,
              borderRadius: 1,
              background: lit ? color : '#18181b',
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
  const frac = dbToFraction(valueDb);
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
      aria-valuenow={valueDb}
      data-testid={`mixer-fader-${id}`}
      data-gain-db={valueDb}
      onPointerDown={handlePointerDown}
      onDoubleClick={() => onChange(0)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(MAX_DB, valueDb + 1));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(MIN_DB, valueDb - 1));
        }
      }}
      title="Drag up/down to adjust gain · Double-click to reset to 0 dB"
      style={{
        position: 'relative',
        width: 18,
        height: 112,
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
          background: '#18181b',
          border: '1px solid #27272a',
          overflow: 'hidden',
        }}
      >
        {/* Active Fill */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: `${frac * 100}%`,
            background: accent,
            opacity: 0.75,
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
          bottom: `calc(${frac * 100}% - 6px)`,
          transform: 'translateX(-50%)',
          width: 16,
          height: 12,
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
        <span style={{ width: 10, height: 1.5, background: '#fafafa', borderRadius: 1 }} />
      </div>
    </div>
  );
}

export function AudioMixerPanel({
  masterGainDb,
  masterMuted,
  isPlaying,
  playheadMs,
  hasAudio,
  onChangeMasterGain,
  onToggleMasterMute,
}: AudioMixerPanelProps) {
  const [channels, setChannels] = useState<
    Record<'A1' | 'A2' | 'A3', { gainDb: number; muted: boolean; solo: boolean }>
  >({
    A1: { gainDb: 0, muted: false, solo: false },
    A2: { gainDb: -2, muted: false, solo: false },
    A3: { gainDb: -6, muted: false, solo: false },
  });
  const [peaks, setPeaks] = useState<Record<string, number>>({
    A1: 0,
    A2: 0,
    A3: 0,
    Master: 0,
  });

  const pulse = !hasAudio
    ? 0
    : isPlaying
      ? 0.56 + 0.36 * Math.abs(Math.sin(playheadMs / 170))
      : 0.4;

  useEffect(() => {
    setPeaks((prev) => {
      const next: Record<string, number> = { ...prev };
      const gains: Record<string, number> = {
        A1: channels.A1.muted ? 0 : dbToFraction(channels.A1.gainDb) * pulse,
        A2: channels.A2.muted ? 0 : dbToFraction(channels.A2.gainDb) * pulse * 0.82,
        A3: channels.A3.muted ? 0 : dbToFraction(channels.A3.gainDb) * pulse * 0.72,
        Master: masterMuted ? 0 : dbToFraction(masterGainDb) * pulse * 0.94,
      };
      for (const k of Object.keys(gains)) {
        next[k] = Math.max(gains[k], (prev[k] ?? 0) * 0.92);
      }
      return next;
    });
  }, [pulse, channels, masterGainDb, masterMuted]);

  const strips: MixerChannel[] = [
    { id: 'A1', label: 'A1', ...channels.A1 },
    { id: 'A2', label: 'A2', ...channels.A2 },
    { id: 'A3', label: 'A3', ...channels.A3 },
    { id: 'Master', label: 'Mst', gainDb: masterGainDb, muted: masterMuted, solo: false },
  ];

  const updateChannel = (
    id: 'A1' | 'A2' | 'A3',
    patch: Partial<{ gainDb: number; muted: boolean; solo: boolean }>
  ) => {
    setChannels((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  };

  return (
    <aside
      className="cutv2-mixer"
      data-testid="audio-mixer-panel"
      aria-label="Audio Mixer"
      style={{
        width: 236,
        minWidth: 236,
        flexShrink: 0,
        borderLeft: '1px solid #27272a',
        background: '#111113',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        style={{
          height: 36,
          padding: '0 10px',
          borderBottom: '1px solid #27272a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: '#e4e4e7' }}>Mixer</span>
        <span className="cutv2-mono" style={{ fontSize: 9.5, color: '#71717a' }}>
          48kHz
        </span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 3,
          padding: '6px 5px',
          overflowY: 'auto',
        }}
      >
        {strips.map((ch, idx) => {
          const isMaster = ch.id === 'Master';
          const normalizedGain = dbToFraction(ch.gainDb);
          const levelL = normalizedGain * Math.min(1, pulse * (0.86 + idx * 0.04));
          const levelR = normalizedGain * Math.min(1, pulse * (0.82 + ((idx + 1) % 3) * 0.05));
          const peakHold = peaks[ch.id] ?? 0;

          return (
            <div
              key={ch.id}
              data-mixer-strip={ch.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                padding: '4px 2px',
                borderRadius: 4,
                background: isMaster ? '#171717' : '#09090b',
                border: '1px solid #27272a',
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: isMaster ? '#93c5fd' : '#6ee7b7',
                }}
              >
                {ch.label}
              </span>

              <div style={{ display: 'flex', gap: 2 }}>
                <button
                  type="button"
                  onClick={() => {
                    if (isMaster) onToggleMasterMute();
                    else updateChannel(ch.id as 'A1' | 'A2' | 'A3', { muted: !ch.muted });
                  }}
                  title={`Mute ${ch.id}`}
                  style={{
                    width: 17,
                    height: 15,
                    padding: 0,
                    borderRadius: 3,
                    border: '1px solid',
                    borderColor: ch.muted ? '#ef4444' : '#27272a',
                    background: ch.muted ? 'rgba(239, 68, 68, 0.2)' : '#171717',
                    color: ch.muted ? '#fca5a5' : '#a1a1aa',
                    fontSize: 8.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  M
                </button>
                {!isMaster && (
                  <button
                    type="button"
                    onClick={() =>
                      updateChannel(ch.id as 'A1' | 'A2' | 'A3', { solo: !ch.solo })
                    }
                    title={`Solo ${ch.id}`}
                    style={{
                      width: 17,
                      height: 15,
                      padding: 0,
                      borderRadius: 3,
                      border: '1px solid',
                      borderColor: ch.solo ? '#eab308' : '#27272a',
                      background: ch.solo ? 'rgba(234, 179, 8, 0.2)' : '#171717',
                      color: ch.solo ? '#fde047' : '#a1a1aa',
                      fontSize: 8.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    S
                  </button>
                )}
              </div>

              {/* Vertical Fader + Tall Stereo Peak Meters side-by-side */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <VerticalFader
                  id={ch.id}
                  valueDb={ch.gainDb}
                  accent={isMaster ? '#3b82f6' : '#10b981'}
                  onChange={(db) => {
                    if (isMaster) onChangeMasterGain(db);
                    else updateChannel(ch.id as 'A1' | 'A2' | 'A3', { gainDb: db });
                  }}
                />
                <div style={{ display: 'flex', gap: 1.5 }}>
                  <VerticalMeterBar level={levelL} peak={peakHold} muted={ch.muted || masterMuted} />
                  <VerticalMeterBar level={levelR} peak={peakHold} muted={ch.muted || masterMuted} />
                </div>
              </div>

              <span
                className="cutv2-mono"
                data-testid={`mixer-db-${ch.id}`}
                style={{ fontSize: 9, color: '#a1a1aa' }}
              >
                {ch.gainDb > 0 ? `+${ch.gainDb.toFixed(1)}` : ch.gainDb.toFixed(1)}
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
