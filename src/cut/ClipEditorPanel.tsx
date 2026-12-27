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
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type AudioClip,
  type ClipTransform,
  type OverlayClip,
  type TextClip,
  type VideoClip,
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
  onStatus,
}: ClipEditorPanelProps) {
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
                    disabled={linkToggleState === 'disabled' && !clip.linkedGroupId}
                    onClick={onToggleLinkSelected}
                  >
                    {linkToggleState === 'link' ? <Link2 size={12} /> : <Unlink2 size={12} />}
                    <span>{linkToggleState === 'link' ? 'Link Audio' : 'Detach Audio'}</span>
                  </button>
                </div>
              </section>
            </div>
          );
        })()}

        {/* ================= AUDIO CLIP ================= */}
        {selection.kind === 'audio' && (() => {
          const { track, clip } = selection;
          return (
            <div className="cut-v2-clip-sections">
              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Volume &amp; Mute</span>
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

              <section className="cut-v2-card-section">
                <div className="cut-v2-card-head">
                  <span>Speed &amp; Cleanup</span>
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
