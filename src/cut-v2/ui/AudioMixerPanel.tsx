import { useState } from 'react';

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
  onChangeMasterGain: (db: number) => void;
  onToggleMasterMute: () => void;
}

function MeterBars({ level, muted }: { level: number; muted: boolean }) {
  const segments = 14;
  const activeCount = muted ? 0 : Math.round(Math.max(0, Math.min(1, level)) * segments);
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column-reverse',
        gap: 1.5,
        width: 7,
        height: 82,
        padding: 1,
        background: '#09090b',
        borderRadius: 2,
        border: '1px solid #27272a',
      }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const lit = idx < activeCount;
        const color =
          idx >= 12 ? '#ef4444' : idx >= 9 ? '#eab308' : '#22c55e';
        return (
          <span
            key={idx}
            style={{
              flex: 1,
              borderRadius: 1,
              background: lit ? color : '#18181b',
            }}
          />
        );
      })}
    </div>
  );
}

export function AudioMixerPanel({
  masterGainDb,
  masterMuted,
  isPlaying,
  playheadMs,
  onChangeMasterGain,
  onToggleMasterMute,
}: AudioMixerPanelProps) {
  const [channels, setChannels] = useState<Record<'A1' | 'A2' | 'A3', { gainDb: number; muted: boolean; solo: boolean }>>({
    A1: { gainDb: 0, muted: false, solo: false },
    A2: { gainDb: -2, muted: false, solo: false },
    A3: { gainDb: -6, muted: false, solo: false },
  });

  const pulse = isPlaying ? 0.55 + 0.35 * Math.abs(Math.sin(playheadMs / 180)) : 0.42;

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
        width: 216,
        minWidth: 216,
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
          gap: 2,
          padding: '6px 5px',
          overflowY: 'auto',
        }}
      >
        {strips.map((ch, idx) => {
          const isMaster = ch.id === 'Master';
          const normalizedGain = Math.max(0, Math.min(1, (ch.gainDb + 24) / 36));
          const levelL = normalizedGain * Math.min(1, pulse * (0.85 + idx * 0.06));
          const levelR = normalizedGain * Math.min(1, pulse * (0.8 + ((idx + 1) % 3) * 0.08));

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

              {/* Dual Stereo Peak Meters */}
              <div style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                <MeterBars level={levelL} muted={ch.muted || masterMuted} />
                <MeterBars level={levelR} muted={ch.muted || masterMuted} />
              </div>

              <input
                type="range"
                aria-label={`${ch.id} gain dB`}
                min={-24}
                max={12}
                step={0.5}
                value={ch.gainDb}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (isMaster) onChangeMasterGain(val);
                  else updateChannel(ch.id as 'A1' | 'A2' | 'A3', { gainDb: val });
                }}
                style={{
                  width: 38,
                  accentColor: isMaster ? '#3b82f6' : '#10b981',
                  cursor: 'pointer',
                }}
              />
              <span className="cutv2-mono" style={{ fontSize: 8.5, color: '#71717a' }}>
                {ch.gainDb > 0 ? `+${ch.gainDb.toFixed(0)}` : ch.gainDb.toFixed(0)}dB
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
