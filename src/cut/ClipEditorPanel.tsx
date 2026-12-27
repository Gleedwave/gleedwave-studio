import { useState } from 'react';
import {
  ArrowLeft,
  Film,
  Image as ImageIcon,
  Type,
  Volume2,
  VolumeX,
  Shapes,
  Scissors,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  Snowflake,
  Unlink2,
  Link2,
  Move,
  Sparkles,
  Trash2,
  Activity,
  ExternalLink,
  Diamond,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type AnimatableProp,
  type AudioClip,
  type ClipTransform,
  type KeyframeEasing,
  type OverlayClip,
  type TextClip,
  type VideoClip,
  makeId,
} from './types';
import type { BrandKit } from '../utils/brainStore';
import type { TitlePresetItem } from './VnMediaLibrary';
import { TextInspector } from './TextInspector';

export type ContextualClipSelection =
  | { kind: 'video'; track: 'V1' | 'V2'; clip: VideoClip }
  | { kind: 'audio'; track: 'A1' | 'A2'; clip: AudioClip }
  | { kind: 'text'; clip: TextClip }
  | { kind: 'overlay'; clip: OverlayClip };

interface ClipEditorPanelProps {
  width: number;
  selection: ContextualClipSelection;
  activeBrandKit: BrandKit;
  titlePresets: TitlePresetItem[];
  transformMode: boolean;
  linkToggleState: 'unlink' | 'link' | 'disabled';
  playhead?: number;
  meterLevel?: number;
  onBack: () => void;
  onPatchV1: (id: string, patch: Partial<VideoClip>, record?: boolean) => void;
  onPatchV1Transform: (id: string, trPatch: Partial<ClipTransform>) => void;
  onPatchAudio: (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>) => void;
  onPatchT1: (id: string, patch: Partial<TextClip>) => void;
  onPatchO1: (id: string, patch: Partial<OverlayClip>) => void;
  onToggleTransformMode: () => void;
  onToggleLinkSelected: () => void;
  onFreezeFrame: () => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: () => void;
  onOpenInAudio?: (clipId: string, track: 'V1' | 'V2' | 'A1' | 'A2') => void;
  onStatus: (msg: string) => void;
}

const SPEED_QUICK_PILLS = [0.25, 0.5, 1, 1.5, 2, 4];

export function ClipEditorPanel({
  width,
  selection,
  activeBrandKit,
  titlePresets,
  transformMode,
  linkToggleState,
  playhead = 0,
  meterLevel = 0,
  onBack,
  onPatchV1,
  onPatchV1Transform,
  onPatchAudio,
  onPatchT1,
  onPatchO1,
  onToggleTransformMode,
  onToggleLinkSelected,
  onFreezeFrame,
  onSplitAtPlayhead,
  onDeleteSelected,
  onOpenInAudio,
  onStatus,
}: ClipEditorPanelProps) {
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>('bezier');
  const badge =
    selection.kind === 'video'
      ? selection.clip.kind === 'image'
        ? { label: 'Image Clip', Icon: ImageIcon }
        : { label: `Video · ${selection.track}`, Icon: Film }
      : selection.kind === 'audio'
        ? { label: `Audio · ${selection.track}`, Icon: Volume2 }
        : selection.kind === 'text'
          ? { label: 'Text Clip', Icon: Type }
          : { label: 'Element Clip', Icon: Shapes };

  const clipTitle =
    selection.kind === 'text'
      ? selection.clip.text.slice(0, 28) || 'Text'
      : selection.kind === 'overlay'
        ? selection.clip.label
        : selection.clip.name;

  return (
    <aside
      id="cut-contextual-clip-editor"
      className="vn-library-panel cut-v2-clip-editor"
      style={{ width }}
      aria-label="Contextual Clip Editor"
    >
      <div className="cut-v2-clip-editor-head">
        <button
          id="cut-clip-editor-back-btn"
          type="button"
          className="cut-v2-back-btn"
          onClick={onBack}
          title="Back to Library"
        >
          <ArrowLeft size={13} />
          <span>Back</span>
        </button>
        <span className="cut-v2-clip-badge">
          <badge.Icon size={11} />
          <span>{badge.label}</span>
        </span>
        <button
          type="button"
          className="cut-micro-btn danger"
          onClick={onDeleteSelected}
          title="Delete selected clip"
          aria-label="Delete selected clip"
        >
          <Trash2 size={11} />
        </button>
      </div>

      <div className="cut-v2-clip-editor-subhead" title={clipTitle}>
        {clipTitle}
      </div>

      <div className="cut-v2-clip-editor-body">
        {/* ================= VIDEO / IMAGE CLIP ================= */}
        {selection.kind === 'video' && (() => {
          const clip = selection.clip;
          const tr = clip.transform ?? DEFAULT_TRANSFORM;
          const isImage = clip.kind === 'image';
          return (
            <div className="cut-v2-clip-sections">
              {/* Trim */}
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Trim &amp; Timing</span>
                  <button
                    type="button"
                    className="cut-micro-btn"
                    onClick={onSplitAtPlayhead}
                    title="Split clip at playhead"
                  >
                    <Scissors size={10} /> Split
                  </button>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Start</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(30, clip.start + 15)}
                    step={0.1}
                    value={Number(clip.start.toFixed(2))}
                    onChange={(e) =>
                      onPatchV1(clip.id, { start: Math.max(0, Number(e.target.value)) })
                    }
                  />
                  <span className="mono">{clip.start.toFixed(1)}s</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Duration</span>
                  <input
                    type="range"
                    min={0.3}
                    max={Math.max(12, isImage ? 30 : clip.sourceDuration / Math.max(0.25, clip.speed))}
                    step={0.1}
                    value={Number(clip.duration.toFixed(2))}
                    onChange={(e) =>
                      onPatchV1(clip.id, { duration: Math.max(0.3, Number(e.target.value)) })
                    }
                  />
                  <span className="mono">{clip.duration.toFixed(1)}s</span>
                </label>
              </section>

              {/* Speed */}
              {!isImage && (
                <section className="cut-v2-card-section">
                  <div className="cut-v2-card-head">
                    <span>Speed</span>
                    <button
                      id="cut-clip-reverse-btn"
                      type="button"
                      className={`cut-micro-btn ${clip.reverse ? 'active' : ''}`}
                      onClick={() => {
                        onPatchV1(clip.id, { reverse: !clip.reverse }, true);
                        onStatus(clip.reverse ? 'Disabled reverse playback.' : 'Enabled reverse playback.');
                      }}
                    >
                      Reverse
                    </button>
                  </div>
                  <label className="cut-v2-slider-row">
                    <span>Rate</span>
                    <input
                      id="cut-clip-speed-slider"
                      type="range"
                      min={0.25}
                      max={4}
                      step={0.05}
                      value={Number(clip.speed.toFixed(2))}
                      onChange={(e) => onPatchV1(clip.id, { speed: Number(e.target.value) })}
                    />
                    <span className="mono">{clip.speed.toFixed(2)}×</span>
                  </label>
                  <div className="cut-v2-pill-row">
                    {SPEED_QUICK_PILLS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={`cut-micro-btn mono ${Math.abs(clip.speed - r) < 0.03 ? 'active' : ''}`}
                        onClick={() => onPatchV1(clip.id, { speed: r }, true)}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Crop / Transform */}
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Crop &amp; Transform</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className={`cut-micro-btn ${transformMode ? 'active' : ''}`}
                      onClick={onToggleTransformMode}
                      title="Toggle on-canvas transform handles"
                    >
                      <Move size={10} /> Handles
                    </button>
                    <button
                      type="button"
                      className="cut-micro-btn"
                      onClick={() => {
                        onPatchV1Transform(clip.id, { ...DEFAULT_TRANSFORM });
                        onPatchV1(clip.id, { flipH: false, flipV: false }, true);
                      }}
                      title="Reset transform"
                    >
                      <RotateCcw size={10} />
                    </button>
                  </div>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Scale</span>
                  <input
                    type="range"
                    min={25}
                    max={300}
                    step={1}
                    value={Math.round(tr.scale * 100)}
                    onChange={(e) =>
                      onPatchV1Transform(clip.id, { scale: Number(e.target.value) / 100 })
                    }
                  />
                  <span className="mono">{Math.round(tr.scale * 100)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Pos X</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={Math.round(tr.posX)}
                    onChange={(e) => onPatchV1Transform(clip.id, { posX: Number(e.target.value) })}
                  />
                  <span className="mono">{Math.round(tr.posX)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Pos Y</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={Math.round(tr.posY)}
                    onChange={(e) => onPatchV1Transform(clip.id, { posY: Number(e.target.value) })}
                  />
                  <span className="mono">{Math.round(tr.posY)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Rotation</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(tr.rotation)}
                    onChange={(e) =>
                      onPatchV1Transform(clip.id, { rotation: Number(e.target.value) })
                    }
                  />
                  <span className="mono">{Math.round(tr.rotation)}°</span>
                </label>
                <div className="cut-v2-pill-row">
                  <button
                    type="button"
                    className={`cut-micro-btn ${clip.flipH ? 'active' : ''}`}
                    onClick={() => onPatchV1(clip.id, { flipH: !clip.flipH }, true)}
                  >
                    <FlipHorizontal2 size={11} /> Flip H
                  </button>
                  <button
                    type="button"
                    className={`cut-micro-btn ${clip.flipV ? 'active' : ''}`}
                    onClick={() => onPatchV1(clip.id, { flipV: !clip.flipV }, true)}
                  >
                    <FlipVertical2 size={11} /> Flip V
                  </button>
                </div>
              </section>

              {/* Opacity & Quick Pro Actions */}
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Compositing &amp; Actions</span>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(clip.opacity * 100)}
                    onChange={(e) =>
                      onPatchV1(clip.id, { opacity: Number(e.target.value) / 100 })
                    }
                  />
                  <span className="mono">{Math.round(clip.opacity * 100)}%</span>
                </label>
                <div className="cut-v2-action-grid">
                  <button
                    id="cut-clip-freeze-btn"
                    type="button"
                    className="cut-v2-action-btn"
                    onClick={onFreezeFrame}
                  >
                    <Snowflake size={12} />
                    <span>Freeze Frame</span>
                  </button>
                  <button
                    id="cut-clip-detach-audio-btn"
                    type="button"
                    className="cut-v2-action-btn"
                    disabled={linkToggleState === 'disabled' && !clip.linkedGroupId && isImage}
                    onClick={onToggleLinkSelected}
                  >
                    {linkToggleState === 'link' ? <Link2 size={12} /> : <Unlink2 size={12} />}
                    <span>{linkToggleState === 'link' ? 'Link Audio' : 'Detach Audio (J/L)'}</span>
                  </button>
                  {!isImage && onOpenInAudio && (
                    <button
                      id="cut-video-open-audio-btn"
                      type="button"
                      className="cut-v2-action-btn"
                      onClick={() => onOpenInAudio(clip.id, selection.track)}
                      title="Send clip audio stem to studio.gleedwave.ai/audio for 6-band Pro EQ"
                    >
                      <ExternalLink size={12} />
                      <span>Open in /audio</span>
                    </button>
                  )}
                </div>
              </section>

              {/* Motion Keyframes & Interpolation Curves */}
              <section className="cut-v2-card-section" id="cut-keyframes-section">
                <div className="cut-v2-card-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Diamond size={11} color="#a78bfa" />
                    <span>Motion Keyframes</span>
                  </span>
                  <select
                    id="cut-kf-easing-select"
                    className="cut-v2-aspect-select"
                    style={{ height: 22, fontSize: '0.68rem', padding: '0 6px' }}
                    value={kfEasing}
                    aria-label="Keyframe Interpolation Curve"
                    onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                  >
                    <option value="bezier">Bezier</option>
                    <option value="ease-in">Ease-In</option>
                    <option value="ease-out">Ease-Out</option>
                    <option value="linear">Linear</option>
                  </select>
                </div>
                <div className="cut-v2-pill-row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {(
                    [
                      ['posX', 'Pos X', tr.posX],
                      ['posY', 'Pos Y', tr.posY],
                      ['scale', 'Scale', tr.scale],
                      ['rotation', 'Rot', tr.rotation],
                      ['opacity', 'Opacity', clip.opacity],
                      ['volume', 'Vol', clip.volume],
                    ] as [AnimatableProp, string, number][]
                  ).map(([prop, label, curVal]) => {
                    const pts = clip.keyframes?.[prop] ?? [];
                    const localTime = Number(Math.max(0, playhead - clip.start).toFixed(2));
                    return (
                      <button
                        key={prop}
                        id={`cut-kf-add-${prop}`}
                        type="button"
                        className={`cut-micro-btn ${pts.length > 0 ? 'active' : ''}`}
                        title={`Add ${label} keyframe (${kfEasing}) at ${localTime.toFixed(2)}s`}
                        onClick={() => {
                          const existing = (clip.keyframes?.[prop] ?? []).filter(
                            (p) => Math.abs(p.time - localTime) > 0.08,
                          );
                          const nextPts = [
                            ...existing,
                            { id: makeId('kf'), time: localTime, value: curVal, easing: kfEasing },
                          ].sort((a, b) => a.time - b.time);
                          onPatchV1(
                            clip.id,
                            { keyframes: { ...(clip.keyframes ?? {}), [prop]: nextPts } },
                            true,
                          );
                          onStatus(`Added ${label} (${kfEasing}) keyframe at ${localTime.toFixed(2)}s.`);
                        }}
                      >
                        ◆ {label}
                        {pts.length > 0 ? ` (${pts.length})` : ''}
                      </button>
                    );
                  })}
                </div>
                {Object.values(clip.keyframes ?? {}).some((l) => (l?.length ?? 0) > 0) && (
                  <button
                    type="button"
                    className="cut-micro-btn"
                    style={{ marginTop: 6, width: '100%' }}
                    onClick={() => {
                      onPatchV1(clip.id, { keyframes: {} }, true);
                      onStatus('Cleared all motion keyframes on clip.');
                    }}
                  >
                    Clear Keyframes
                  </button>
                )}
              </section>
            </div>
          );
        })()}

        {/* ================= AUDIO CLIP ================= */}
        {selection.kind === 'audio' && (() => {
          const { track, clip } = selection;
          const activeLevel = clip.muted ? 0 : Math.min(1, Math.max(0, meterLevel * (clip.volume ?? 1)));
          const peakDb = activeLevel > 0.005 ? 20 * Math.log10(activeLevel) : -60;
          const approxLufs = Math.max(-60, peakDb - 3.2);
          const meterPct = Math.round(activeLevel * 100);
          return (
            <div className="cut-v2-clip-sections">
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Volume, Pan &amp; LUFS</span>
                  <button
                    id="cut-audio-clip-mute-btn"
                    type="button"
                    className={`cut-micro-btn ${clip.muted ? 'active' : ''}`}
                    onClick={() => {
                      const next = !clip.muted;
                      onPatchAudio(track, clip.id, { muted: next });
                      onStatus(next ? `Muted ${clip.name}.` : `Unmuted ${clip.name}.`);
                    }}
                  >
                    {clip.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                    <span>{clip.muted ? 'Muted' : 'Mute'}</span>
                  </button>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Volume</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={1}
                    value={Math.round((clip.muted ? 0 : clip.volume) * 100)}
                    onChange={(e) =>
                      onPatchAudio(track, clip.id, {
                        muted: false,
                        volume: Number(e.target.value) / 100,
                      })
                    }
                  />
                  <span className="mono">{Math.round((clip.muted ? 0 : clip.volume) * 100)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Pan</span>
                  <input
                    id="cut-audio-clip-pan-slider"
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={Math.round((clip.pan ?? 0) * 100)}
                    onChange={(e) =>
                      onPatchAudio(track, clip.id, { pan: Number(e.target.value) / 100 })
                    }
                  />
                  <span className="mono">
                    {Math.abs(clip.pan ?? 0) < 0.04
                      ? 'C'
                      : (clip.pan ?? 0) < 0
                        ? `L${Math.abs(Math.round((clip.pan ?? 0) * 100))}`
                        : `R${Math.round((clip.pan ?? 0) * 100)}`}
                  </span>
                </label>

                {/* Live LUFS / Peak dB Meter */}
                <div id="cut-audio-lufs-meter" className="cut-lufs-meter-box">
                  <div className="cut-lufs-readouts mono">
                    <span>{activeLevel > 0.005 ? `${approxLufs.toFixed(1)} LUFS` : '-∞ LUFS'}</span>
                    <span>Peak {activeLevel > 0.005 ? `${peakDb.toFixed(1)} dB` : '-∞ dB'}</span>
                  </div>
                  <div className="cut-lufs-bar-track" role="meter" aria-label="Audio Peak Level" aria-valuenow={meterPct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`cut-lufs-bar-fill ${meterPct > 90 ? 'hot' : ''}`}
                      style={{ width: `${Math.max(2, meterPct)}%` }}
                    />
                  </div>
                </div>
              </section>

              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Fade In / Out</span>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Fade In</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.min(5, clip.duration / 2)}
                    step={0.1}
                    value={Number(clip.fadeIn.toFixed(1))}
                    onChange={(e) =>
                      onPatchAudio(track, clip.id, { fadeIn: Number(e.target.value) })
                    }
                  />
                  <span className="mono">{clip.fadeIn.toFixed(1)}s</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Fade Out</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.min(5, clip.duration / 2)}
                    step={0.1}
                    value={Number(clip.fadeOut.toFixed(1))}
                    onChange={(e) =>
                      onPatchAudio(track, clip.id, { fadeOut: Number(e.target.value) })
                    }
                  />
                  <span className="mono">{clip.fadeOut.toFixed(1)}s</span>
                </label>
              </section>

              {/* 3-Band EQ & Compressor */}
              <section className="cut-v2-card-section" id="cut-audio-quick-eq">
                <div className="cut-v2-card-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Activity size={11} color="#2dd4bf" />
                    <span>3-Band EQ &amp; Compressor</span>
                  </span>
                  <button
                    id="cut-audio-comp-toggle"
                    type="button"
                    className={`cut-micro-btn ${clip.compressor ? 'active' : ''}`}
                    onClick={() => {
                      const next = !clip.compressor;
                      onPatchAudio(track, clip.id, { compressor: next });
                      onStatus(next ? 'Enabled dynamics compressor.' : 'Disabled compressor.');
                    }}
                  >
                    Comp {clip.compressor ? 'ON' : 'OFF'}
                  </button>
                </div>
                {(
                  [
                    ['eqLow', 'Low', clip.eqLow ?? 0],
                    ['eqMid', 'Mid', clip.eqMid ?? 0],
                    ['eqHigh', 'High', clip.eqHigh ?? 0],
                  ] as const
                ).map(([field, label, val]) => (
                  <label key={field} className="cut-v2-slider-row">
                    <span>{label}</span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={val}
                      onChange={(e) =>
                        onPatchAudio(track, clip.id, { [field]: Number(e.target.value) })
                      }
                    />
                    <span className="mono">{val > 0 ? `+${val}` : val}dB</span>
                  </label>
                ))}
              </section>

              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Speed, Cleanup &amp; /audio Bridge</span>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Speed</span>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={Number((clip.speed ?? 1).toFixed(2))}
                    onChange={(e) =>
                      onPatchAudio(track, clip.id, { speed: Number(e.target.value) })
                    }
                  />
                  <span className="mono">{(clip.speed ?? 1).toFixed(2)}×</span>
                </label>
                <label className="cut-v2-toggle-row" htmlFor="cut-audio-noise-reduction">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={12} color="#7C5CFF" />
                    <span>Noise Reduction / Voice Isolation</span>
                  </span>
                  <input
                    id="cut-audio-noise-reduction"
                    type="checkbox"
                    checked={Boolean(clip.noiseReduction)}
                    onChange={(e) => {
                      onPatchAudio(track, clip.id, { noiseReduction: e.target.checked });
                      onStatus(
                        e.target.checked
                          ? 'Enabled Noise Reduction & Voice Isolation.'
                          : 'Disabled Noise Reduction.',
                      );
                    }}
                  />
                </label>
                {onOpenInAudio && (
                  <button
                    id="cut-open-in-audio-btn"
                    type="button"
                    className="cut-v2-action-btn cut-open-audio-cta"
                    style={{ marginTop: 8, width: '100%' }}
                    onClick={() => onOpenInAudio(clip.id, track)}
                  >
                    <ExternalLink size={12} />
                    <span>Open in /audio (6-Band Pro EQ)</span>
                  </button>
                )}
              </section>
            </div>
          );
        })()}

        {/* ================= TEXT CLIP ================= */}
        {selection.kind === 'text' && (
          <TextInspector
            clip={selection.clip}
            brandKit={activeBrandKit}
            titlePresets={titlePresets}
            onPatch={onPatchT1}
            onStatus={onStatus}
          />
        )}

        {/* ================= OVERLAY / ELEMENT CLIP ================= */}
        {selection.kind === 'overlay' && (() => {
          const clip = selection.clip;
          return (
            <div className="cut-v2-clip-sections">
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Element Properties</span>
                </div>
                <label className="control-row">
                  <span className="control-label-row">Label</span>
                  <input
                    type="text"
                    className="cut-nle-input"
                    value={clip.label}
                    onChange={(e) => onPatchO1(clip.id, { label: e.target.value })}
                  />
                </label>
                <div className="te-inline-row" style={{ marginTop: 6 }}>
                  <label className="te-inline-label">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={clip.accentColor}
                      onChange={(e) => onPatchO1(clip.id, { accentColor: e.target.value })}
                    />
                  </label>
                </div>
                <label className="cut-v2-slider-row">
                  <span>Scale</span>
                  <input
                    type="range"
                    min={40}
                    max={250}
                    step={1}
                    value={Math.round(clip.scale * 100)}
                    onChange={(e) =>
                      onPatchO1(clip.id, { scale: Number(e.target.value) / 100 })
                    }
                  />
                  <span className="mono">{Math.round(clip.scale * 100)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Pos X</span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={Math.round(clip.posX)}
                    onChange={(e) => onPatchO1(clip.id, { posX: Number(e.target.value) })}
                  />
                  <span className="mono">{Math.round(clip.posX)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Pos Y</span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={Math.round(clip.posY)}
                    onChange={(e) => onPatchO1(clip.id, { posY: Number(e.target.value) })}
                  />
                  <span className="mono">{Math.round(clip.posY)}%</span>
                </label>
                <label className="cut-v2-slider-row">
                  <span>Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(clip.opacity * 100)}
                    onChange={(e) =>
                      onPatchO1(clip.id, { opacity: Number(e.target.value) / 100 })
                    }
                  />
                  <span className="mono">{Math.round(clip.opacity * 100)}%</span>
                </label>
              </section>
            </div>
          );
        })()}
      </div>
    </aside>
  );
}
