import React, { useRef, useState } from 'react';
import { Diamond, RotateCcw, Sliders, X } from 'lucide-react';
import type { AudioChannelState, AudioClip, VideoClip, VoiceEffectId } from './types';
import { VOICE_EFFECT_PRESETS } from './voiceEffects';

export interface ResolveAudioInspectorProps {
  resolvedAudio: { track: 'A1' | 'A2'; clip: AudioClip } | null;
  videoAudioFallback: VideoClip | null;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  onUpdateChannel: (track: 'V1' | 'A1' | 'A2', patch: Partial<AudioChannelState>) => void;
  onPatchAudio?: (
    track: 'A1' | 'A2',
    clipId: string,
    patch: Partial<AudioClip>,
    recordHistory?: boolean,
  ) => void;
  onPatchV1: (clipId: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void;
  onRecordHistory?: () => void;
  fmtTimecode: (sec: number) => string;
}

function gainToDb(gain: number): number {
  if (gain <= 0.001) return -40;
  return Math.max(-40, Math.min(24, Number((20 * Math.log10(gain)).toFixed(1))));
}

function dbToGain(db: number): number {
  if (db <= -39.5) return 0;
  return Math.max(0, Math.min(4, Math.pow(10, db / 20)));
}

export const ResolveAudioInspector: React.FC<ResolveAudioInspectorProps> = ({
  resolvedAudio,
  videoAudioFallback,
  channels,
  onUpdateChannel,
  onPatchAudio,
  onPatchV1,
  onRecordHistory,
  fmtTimecode,
}) => {
  const trackKey: 'A1' | 'A2' | 'V1' = resolvedAudio ? resolvedAudio.track : 'V1';
  const ch = channels[trackKey];
  const hasTarget = Boolean(resolvedAudio || videoAudioFallback);

  const [volEnabled, setVolEnabled] = useState(true);
  const [panEnabled, setPanEnabled] = useState(true);
  const [pitchEnabled, setPitchEnabled] = useState(true);
  const [speedExpanded, setSpeedExpanded] = useState(false);
  const [musicEditorOn, setMusicEditorOn] = useState(false);
  const [eqEnabled, setEqEnabled] = useState(true);
  const [draggingBand, setDraggingBand] = useState<'low' | 'mid' | 'high' | null>(null);
  const eqSvgRef = useRef<SVGSVGElement | null>(null);

  const currentGain = resolvedAudio
    ? resolvedAudio.clip.volume
    : (videoAudioFallback?.volume ?? 1);
  const currentDb = gainToDb(currentGain);
  const currentPan = resolvedAudio?.clip.pan ?? ch.pan ?? 0;
  const voiceIsoOn = Boolean(resolvedAudio?.clip.noiseReduction || ch.humCut);
  const voiceIsoAmount = resolvedAudio?.clip.voiceIsolationAmount ?? 100;
  const dialogueLevelerOn = Boolean(
    resolvedAudio?.clip.dialogueLeveler || resolvedAudio?.clip.compressor || ch.compressor,
  );
  const musicRemixerOn = Boolean(resolvedAudio?.clip.musicRemixer);
  const pitchSemi = resolvedAudio?.clip.pitchSemitones ?? 0;
  const pitchCents = resolvedAudio?.clip.pitchCents ?? 0;
  const clipSpeed = resolvedAudio?.clip.speed ?? videoAudioFallback?.speed ?? 1;
  const clipDuration = resolvedAudio?.clip.duration ?? videoAudioFallback?.duration ?? 0;

  const eqLow = resolvedAudio?.clip.eqLow ?? ch.eqLow ?? 0;
  const eqMid = resolvedAudio?.clip.eqMid ?? ch.eqMid ?? 0;
  const eqHigh = resolvedAudio?.clip.eqHigh ?? ch.eqHigh ?? 0;
  const voiceFx: VoiceEffectId =
    resolvedAudio?.clip.voiceEffect ?? videoAudioFallback?.voiceEffect ?? 'none';

  const applyEq = (patch: { eqLow?: number; eqMid?: number; eqHigh?: number }, record = false) => {
    onUpdateChannel(trackKey, patch);
    if (resolvedAudio && onPatchAudio) {
      onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, patch, record);
    }
  };

  // Interactive SVG Equalizer coordinate helpers (viewBox 260 x 116)
  const svgW = 260;
  const svgH = 116;
  const padL = 22;
  const padR = 24;
  const padT = 10;
  const padB = 10;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const dbToY = (db: number) => {
    // Map +24dB -> padT, -24dB -> padT + plotH (0dB at center)
    const clamped = Math.max(-24, Math.min(24, db));
    return padT + ((24 - clamped) / 48) * plotH;
  };
  const yToDb = (y: number) => {
    const frac = (y - padT) / plotH;
    const raw = 24 - frac * 48;
    return Math.max(-12, Math.min(12, Math.round(raw * 2) / 2));
  };

  const lowX = padL + plotW * 0.18;
  const midX = padL + plotW * 0.5;
  const highX = padL + plotW * 0.82;
  const lowY = dbToY(eqEnabled ? eqLow : 0);
  const midY = dbToY(eqEnabled ? eqMid : 0);
  const highY = dbToY(eqEnabled ? eqHigh : 0);
  const zeroY = dbToY(0);

  const curvePath = `M ${padL} ${lowY} C ${padL + plotW * 0.09} ${lowY}, ${lowX - 18} ${lowY}, ${lowX} ${lowY} S ${midX - 24} ${midY}, ${midX} ${midY} S ${highX - 24} ${highY}, ${highX} ${highY} S ${padL + plotW - 10} ${highY}, ${padL + plotW} ${highY}`;

  const handleEqPointer = (e: React.PointerEvent<SVGSVGElement>, band: 'low' | 'mid' | 'high') => {
    if (!hasTarget || !eqSvgRef.current) return;
    const rect = eqSvgRef.current.getBoundingClientRect();
    const relY = ((e.clientY - rect.top) / rect.height) * svgH;
    const db = yToDb(relY);
    if (band === 'low') applyEq({ eqLow: db }, false);
    else if (band === 'mid') applyEq({ eqMid: db }, false);
    else applyEq({ eqHigh: db }, false);
  };

  return (
    <div className="r21-audio-insp" data-testid="resolve-audio-inspector">
      {/* 1. VOLUME */}
      <div className="r21-audio-sec" data-testid="audio-sec-volume">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${volEnabled ? 'on' : ''}`}
            aria-label="Toggle Volume"
            onClick={() => {
              const next = !volEnabled;
              setVolEnabled(next);
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { muted: !next }, true);
              }
            }}
          />
          <span className="r21-audio-sec-title">Volume</span>
          <div className="r21-audio-sec-tools">
            <Sliders size={11} style={{ opacity: 0.45 }} />
            <Diamond size={8} style={{ opacity: 0.5 }} />
            <button
              type="button"
              className="r21-icon-reset"
              title="Reset Volume to 0.0 dB"
              disabled={!hasTarget}
              onClick={() => {
                if (resolvedAudio && onPatchAudio) {
                  onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { volume: 1 }, true);
                } else if (videoAudioFallback) {
                  onPatchV1(videoAudioFallback.id, { volume: 1 }, true);
                }
              }}
            >
              <RotateCcw size={10} />
            </button>
          </div>
        </div>
        <div className="r21-prop-row">
          <span className="r21-prop-label">Volume</span>
          <input
            type="range"
            min={-40}
            max={24}
            step={0.5}
            disabled={!hasTarget}
            aria-label="Clip Volume dB"
            data-testid="audio-volume-slider"
            className="r21-slider"
            value={currentDb}
            onPointerDown={() => onRecordHistory?.()}
            onChange={(e) => {
              const gain = dbToGain(Number(e.target.value));
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { volume: gain }, false);
              } else if (videoAudioFallback) {
                onPatchV1(videoAudioFallback.id, { volume: gain }, false);
              }
            }}
          />
          <span className="r21-num-box" data-testid="audio-volume-readout">
            {currentDb.toFixed(1)}
          </span>
          <span className="r21-kf-diamond">
            <Diamond size={8} />
          </span>
        </div>
      </div>

      {/* 2. PAN */}
      <div className="r21-audio-sec" data-testid="audio-sec-pan">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${panEnabled ? 'on' : ''}`}
            aria-label="Toggle Pan"
            onClick={() => setPanEnabled((v) => !v)}
          />
          <span className="r21-audio-sec-title">Pan</span>
          <div className="r21-audio-sec-tools">
            <Sliders size={11} style={{ opacity: 0.45 }} />
            <Diamond size={8} style={{ opacity: 0.5 }} />
            <button
              type="button"
              className="r21-icon-reset"
              title="Reset Pan to Center"
              disabled={!hasTarget}
              onClick={() => {
                onRecordHistory?.();
                onUpdateChannel(trackKey, { pan: 0 });
                if (resolvedAudio && onPatchAudio) {
                  onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { pan: 0 }, false);
                }
              }}
            >
              <RotateCcw size={10} />
            </button>
          </div>
        </div>
        <div className="r21-prop-row">
          <span className="r21-prop-label">Pan</span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            disabled={!hasTarget || !panEnabled}
            aria-label="Audio Pan"
            data-testid="audio-pan-slider"
            className="r21-slider"
            value={currentPan}
            onPointerDown={() => onRecordHistory?.()}
            onChange={(e) => {
              const pan = Number(e.target.value);
              onUpdateChannel(trackKey, { pan });
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { pan }, false);
              }
            }}
          />
          <span className="r21-num-box" data-testid="audio-pan-readout">
            {currentPan.toFixed(1)}
          </span>
          <span className="r21-kf-diamond">
            <Diamond size={8} />
          </span>
        </div>
      </div>

      {/* 3. AI VOICE ISOLATION */}
      <div className="r21-audio-sec" data-testid="audio-sec-voice-isolation">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${voiceIsoOn ? 'on' : ''}`}
            aria-pressed={voiceIsoOn}
            aria-label="Toggle AI Voice Isolation"
            disabled={!hasTarget}
            onClick={() => {
              onRecordHistory?.();
              const next = !voiceIsoOn;
              onUpdateChannel(trackKey, { humCut: next });
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { noiseReduction: next },
                  false,
                );
              }
            }}
          />
          <span className="r21-audio-sec-title">AI Voice Isolation</span>
          <div className="r21-audio-sec-tools">
            <button
              type="button"
              className="r21-icon-reset"
              title="Reset AI Voice Isolation"
              disabled={!hasTarget}
              onClick={() => {
                onRecordHistory?.();
                onUpdateChannel(trackKey, { humCut: false });
                if (resolvedAudio && onPatchAudio) {
                  onPatchAudio(
                    resolvedAudio.track,
                    resolvedAudio.clip.id,
                    { noiseReduction: false, voiceIsolationAmount: 100 },
                    false,
                  );
                }
              }}
            >
              <RotateCcw size={10} />
            </button>
          </div>
        </div>
        <div className="r21-prop-row">
          <span className="r21-prop-label">Amount</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!hasTarget}
            aria-label="AI Voice Isolation Amount"
            className="r21-slider"
            value={voiceIsoAmount}
            onPointerDown={() => onRecordHistory?.()}
            onChange={(e) => {
              const amount = Number(e.target.value);
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { voiceIsolationAmount: amount, noiseReduction: amount > 0 },
                  false,
                );
              }
            }}
          />
          <span className="r21-num-box">{voiceIsoAmount}</span>
        </div>
      </div>

      {/* 4. AI DIALOGUE LEVELER */}
      <div className="r21-audio-sec compact" data-testid="audio-sec-dialogue-leveler">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${dialogueLevelerOn ? 'on' : ''}`}
            aria-pressed={dialogueLevelerOn}
            aria-label="Toggle AI Dialogue Leveler"
            disabled={!hasTarget}
            onClick={() => {
              onRecordHistory?.();
              const next = !dialogueLevelerOn;
              onUpdateChannel(trackKey, { compressor: next });
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { dialogueLeveler: next, compressor: next },
                  false,
                );
              }
            }}
          />
          <span className="r21-audio-sec-title">AI Dialogue Leveler</span>
        </div>
      </div>

      {/* 5. AI MUSIC REMIXER */}
      <div className="r21-audio-sec compact" data-testid="audio-sec-music-remixer">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${musicRemixerOn ? 'on' : ''}`}
            aria-pressed={musicRemixerOn}
            aria-label="Toggle AI Music Remixer"
            disabled={!hasTarget}
            onClick={() => {
              const next = !musicRemixerOn;
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { musicRemixer: next },
                  true,
                );
              }
            }}
          />
          <span className="r21-audio-sec-title">AI Music Remixer</span>
        </div>
      </div>

      {/* 6. PITCH */}
      <div className="r21-audio-sec" data-testid="audio-sec-pitch">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${pitchEnabled ? 'on' : ''}`}
            aria-label="Toggle Pitch"
            onClick={() => setPitchEnabled((v) => !v)}
          />
          <span className="r21-audio-sec-title">Pitch</span>
          <div className="r21-audio-sec-tools">
            <button
              type="button"
              className="r21-icon-reset"
              title="Reset Pitch"
              disabled={!hasTarget}
              onClick={() => {
                if (resolvedAudio && onPatchAudio) {
                  onPatchAudio(
                    resolvedAudio.track,
                    resolvedAudio.clip.id,
                    { pitchSemitones: 0, pitchCents: 0 },
                    true,
                  );
                }
              }}
            >
              <RotateCcw size={10} />
            </button>
          </div>
        </div>
        <div className="r21-prop-row">
          <span className="r21-prop-label">Semi Tones</span>
          <input
            type="range"
            min={-12}
            max={12}
            step={1}
            disabled={!hasTarget || !pitchEnabled}
            aria-label="Pitch Semi Tones"
            className="r21-slider"
            value={pitchSemi}
            onPointerDown={() => onRecordHistory?.()}
            onChange={(e) => {
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { pitchSemitones: Number(e.target.value) },
                  false,
                );
              }
            }}
          />
          <span className="r21-num-box">{pitchSemi}</span>
        </div>
        <div className="r21-prop-row">
          <span className="r21-prop-label">Cents</span>
          <input
            type="range"
            min={-100}
            max={100}
            step={1}
            disabled={!hasTarget || !pitchEnabled}
            aria-label="Pitch Cents"
            className="r21-slider"
            value={pitchCents}
            onPointerDown={() => onRecordHistory?.()}
            onChange={(e) => {
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(
                  resolvedAudio.track,
                  resolvedAudio.clip.id,
                  { pitchCents: Number(e.target.value) },
                  false,
                );
              }
            }}
          />
          <span className="r21-num-box">{pitchCents}</span>
        </div>
      </div>

      {/* 7. SPEED CHANGE */}
      <div className="r21-audio-sec compact" data-testid="audio-sec-speed-change">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${speedExpanded || clipSpeed !== 1 ? 'on' : ''}`}
            aria-label="Toggle Speed Change"
            onClick={() => setSpeedExpanded((v) => !v)}
          />
          <span
            className="r21-audio-sec-title"
            style={{ cursor: 'pointer' }}
            onClick={() => setSpeedExpanded((v) => !v)}
          >
            Speed Change
          </span>
          <div className="r21-audio-sec-tools">
            <span className="r21-mono-readout">{Math.round(clipSpeed * 100)}%</span>
          </div>
        </div>
        {speedExpanded && (
          <div className="r21-prop-row" style={{ marginTop: 6 }}>
            <span className="r21-prop-label">Speed %</span>
            <input
              type="range"
              min={25}
              max={400}
              step={5}
              disabled={!hasTarget}
              aria-label="Audio Clip Speed"
              className="r21-slider"
              value={Math.round(clipSpeed * 100)}
              onPointerDown={() => onRecordHistory?.()}
              onChange={(e) => {
                const spd = Number(e.target.value) / 100;
                if (resolvedAudio && onPatchAudio) {
                  onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { speed: spd }, false);
                } else if (videoAudioFallback) {
                  onPatchV1(videoAudioFallback.id, { speed: spd }, false);
                }
              }}
            />
            <span className="r21-num-box">{Math.round(clipSpeed * 100)}%</span>
          </div>
        )}
      </div>

      {/* 8. AI MUSIC EDITOR */}
      <div className="r21-audio-sec" data-testid="audio-sec-music-editor">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${musicEditorOn ? 'on' : ''}`}
            aria-label="Toggle AI Music Editor"
            onClick={() => setMusicEditorOn((v) => !v)}
          />
          <span className="r21-audio-sec-title">AI Music Editor</span>
        </div>
        <div className="r21-music-editor-body">
          <div className="r21-prop-row">
            <span className="r21-prop-label">Target Length</span>
            <span className="r21-num-box wide">{fmtTimecode(clipDuration)}</span>
            <button type="button" className="r21-muted-btn" disabled title="AI Music Retime model not loaded">
              Adjust
            </button>
          </div>
          <div className="r21-prop-row">
            <span className="r21-prop-label" />
            <label className="r21-check-row">
              <input type="checkbox" disabled />
              <span>Live Trim</span>
            </label>
          </div>
          <div className="r21-prop-row">
            <span className="r21-prop-label">Versions</span>
            <div className="r21-version-pills">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} type="button" className="r21-ver-btn" disabled>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 9. EQUALIZER (Interactive 2D SVG Curve wired to Web Audio EQ) */}
      <div className="r21-audio-sec" data-testid="audio-sec-equalizer">
        <div className="r21-audio-sec-head">
          <button
            type="button"
            className={`r21-dot-toggle ${eqEnabled ? 'on' : ''}`}
            aria-pressed={eqEnabled}
            aria-label="Toggle Equalizer"
            onClick={() => {
              const next = !eqEnabled;
              setEqEnabled(next);
              if (!next) applyEq({ eqLow: 0, eqMid: 0, eqHigh: 0 }, true);
            }}
          />
          <span className="r21-audio-sec-title">Equalizer</span>
          <div className="r21-audio-sec-tools">
            <button
              type="button"
              className="r21-icon-reset"
              title="Reset 3-Band EQ"
              disabled={!hasTarget}
              onClick={() => applyEq({ eqLow: 0, eqMid: 0, eqHigh: 0 }, true)}
            >
              <RotateCcw size={10} />
            </button>
          </div>
        </div>

        <div className="r21-eq-graph-wrap">
          <svg
            ref={eqSvgRef}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="r21-eq-svg"
            data-testid="audio-eq-graph"
            onPointerMove={(e) => {
              if (draggingBand) handleEqPointer(e, draggingBand);
            }}
            onPointerUp={() => setDraggingBand(null)}
            onPointerLeave={() => setDraggingBand(null)}
          >
            {/* Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
              const y = padT + f * plotH;
              return (
                <line
                  key={i}
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={i === 2 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'}
                  strokeWidth={i === 2 ? 1 : 0.75}
                />
              );
            })}
            {[0.2, 0.4, 0.6, 0.8].map((f, i) => {
              const x = padL + f * plotW;
              return (
                <line
                  key={i}
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + plotH}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth={0.75}
                />
              );
            })}

            {/* Left scale labels (0..-70) */}
            {(['0', '-10', '-20', '-40', '-60'] as const).map((lbl, i) => (
              <text
                key={lbl}
                x={padL - 4}
                y={padT + (i / 4) * plotH + 3}
                textAnchor="end"
                className="r21-eq-axis"
              >
                {lbl}
              </text>
            ))}

            {/* Right dB scale labels (+24, +12, 0, -12) */}
            {([
              ['+24', padT + 3],
              ['+12', padT + plotH * 0.25 + 3],
              ['0', zeroY + 3],
              ['-12', padT + plotH * 0.75 + 3],
            ] as const).map(([lbl, y]) => (
              <text key={lbl} x={padL + plotW + 4} y={y} textAnchor="start" className="r21-eq-axis">
                {lbl}
              </text>
            ))}

            {/* Response Curve */}
            <path
              d={curvePath}
              fill="none"
              stroke={eqEnabled ? '#38bdf8' : '#52525b'}
              strokeWidth={1.75}
            />

            {/* Draggable Low / Mid / High Band Handles */}
            {([
              { id: 'low' as const, x: lowX, y: lowY, color: '#22c55e', label: 'L' },
              { id: 'mid' as const, x: midX, y: midY, color: '#38bdf8', label: 'M' },
              { id: 'high' as const, x: highX, y: highY, color: '#f59e0b', label: 'H' },
            ]).map((b) => (
              <g
                key={b.id}
                style={{ cursor: hasTarget ? 'ns-resize' : 'default' }}
                onPointerDown={(e) => {
                  if (!hasTarget) return;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  onRecordHistory?.();
                  setEqEnabled(true);
                  setDraggingBand(b.id);
                }}
              >
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={5.5}
                  fill="#141416"
                  stroke={b.color}
                  strokeWidth={1.6}
                />
                <text x={b.x} y={b.y + 2.5} textAnchor="middle" fill="#fff" fontSize="6.5" fontWeight="700">
                  {b.label}
                </text>
              </g>
            ))}
          </svg>

          <div className="r21-eq-readouts">
            <span>Low {eqLow >= 0 ? `+${eqLow}` : eqLow}dB</span>
            <span>Mid {eqMid >= 0 ? `+${eqMid}` : eqMid}dB</span>
            <span>High {eqHigh >= 0 ? `+${eqHigh}` : eqHigh}dB</span>
          </div>
        </div>
      </div>

      {/* Voice DSP Preset & Applied Audio FX Stack */}
      <div className="r21-audio-sec">
        <div className="r21-prop-row">
          <span className="r21-prop-label">Voice DSP</span>
          <select
            aria-label="Voice DSP Preset"
            className="r21-select"
            disabled={!hasTarget}
            value={voiceFx}
            onChange={(e) => {
              const next = e.target.value as VoiceEffectId;
              if (resolvedAudio && onPatchAudio) {
                onPatchAudio(resolvedAudio.track, resolvedAudio.clip.id, { voiceEffect: next }, true);
              } else if (videoAudioFallback) {
                onPatchV1(videoAudioFallback.id, { voiceEffect: next }, true);
              }
            }}
          >
            {VOICE_EFFECT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {resolvedAudio && (resolvedAudio.clip.audioEffects?.length ?? 0) > 0 && (
          <div className="cut-desk-applied-fx-stack" data-testid="inspector-applied-audio-fx" style={{ marginTop: 8, marginBottom: 0 }}>
            <div className="cut-desk-sub-label">
              Applied Audio FX ({resolvedAudio.clip.audioEffects!.length})
            </div>
            {resolvedAudio.clip.audioEffects!.map((afx) => (
              <div key={afx.id} className="cut-desk-applied-fx-row">
                <div className="cut-desk-applied-fx-top">
                  <button
                    type="button"
                    className={`cut-desk-switch ${afx.enabled ? 'on' : ''}`}
                    aria-label={`Toggle ${afx.label}`}
                    onClick={() => {
                      const nextFx = (resolvedAudio.clip.audioEffects ?? []).map((item) =>
                        item.id === afx.id ? { ...item, enabled: !item.enabled } : item,
                      );
                      onPatchAudio?.(
                        resolvedAudio.track,
                        resolvedAudio.clip.id,
                        { audioEffects: nextFx },
                        true,
                      );
                    }}
                  />
                  <span className="cut-desk-applied-fx-name">{afx.label}</span>
                  <button
                    type="button"
                    className="cut-desk-tl-mini-icon-btn"
                    title={`Remove ${afx.label}`}
                    aria-label={`Remove ${afx.label}`}
                    onClick={() => {
                      const nextFx = (resolvedAudio.clip.audioEffects ?? []).filter(
                        (item) => item.id !== afx.id,
                      );
                      onPatchAudio?.(
                        resolvedAudio.track,
                        resolvedAudio.clip.id,
                        { audioEffects: nextFx },
                        true,
                      );
                    }}
                  >
                    <X size={10} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
