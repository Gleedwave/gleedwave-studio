import { useState } from 'react';
import {
  Folder,
  Sparkles,
  Upload,
  Plus,
  ChevronLeft,
  ChevronRight,
  Film,
  Music,
  Image as ImageIcon,
  Wand2,
  Sliders,
  Layers,
  Type,
  Droplets,
} from 'lucide-react';
import type { EffectLayerPreset } from '../core/schema.ts';
import { TITLE_PRESETS } from '../graphics/titleTemplates.ts';
import type { TitlePresetId } from '../graphics/titleTemplates.ts';

export type MediaBinId = 'master' | 'broll' | 'audio' | 'interviews';

export interface MediaPoolItem {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  bin: MediaBinId;
  durationMs: number;
  url: string | null;
  thumbnailUrl?: string;
}

type EffectsCategoryId =
  | 'videoTransitions'
  | 'audioTransitions'
  | 'filters'
  | 'effects'
  | 'titles'
  | 'generators';

interface ProLeftPanelsProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mediaPool: MediaPoolItem[];
  activeMediaId: string;
  onSelectMediaItem: (item: MediaPoolItem) => void;
  onLoadMedia: () => void;
  onAddEffectLayer: (preset: EffectLayerPreset) => void;
  onApplyTitlePreset: (preset: TitlePresetId) => void;
  onSelectLutPreset: (id: string) => void;
}

const BINS: ReadonlyArray<{ id: MediaBinId; label: string }> = [
  { id: 'master', label: 'Master' },
  { id: 'broll', label: 'B-Roll' },
  { id: 'audio', label: 'Audio' },
  { id: 'interviews', label: 'Interviews' },
];

const FX_CATEGORIES: ReadonlyArray<{ id: EffectsCategoryId; label: string }> = [
  { id: 'videoTransitions', label: 'Video Transitions' },
  { id: 'audioTransitions', label: 'Audio Transitions' },
  { id: 'filters', label: 'Filters' },
  { id: 'effects', label: 'Effects' },
  { id: 'titles', label: 'Titles' },
  { id: 'generators', label: 'Generators' },
];

function formatDurationShort(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ProLeftPanels({
  collapsed,
  onToggleCollapse,
  mediaPool,
  activeMediaId,
  onSelectMediaItem,
  onLoadMedia,
  onAddEffectLayer,
  onApplyTitlePreset,
  onSelectLutPreset,
}: ProLeftPanelsProps) {
  const [activeBin, setActiveBin] = useState<MediaBinId>('master');
  const [activeCategory, setActiveCategory] = useState<EffectsCategoryId>('effects');
  const [thumbSize, setThumbSize] = useState<'M' | 'L'>('L');

  if (collapsed) {
    return (
      <aside className="cutv2-left-collapsed" aria-label="Collapsed Left Panels">
        <button
          type="button"
          className="cutv2-icon-btn"
          data-testid="toggle-left-panels"
          onClick={onToggleCollapse}
          title="Expand Media Pool & Effects Library"
          aria-label="Expand Media Pool & Effects Library"
          style={{ width: 28, height: 28, padding: 0 }}
        >
          <ChevronRight size={14} />
        </button>
      </aside>
    );
  }

  const visibleMedia =
    activeBin === 'master' ? mediaPool : mediaPool.filter((m) => m.bin === activeBin);

  return (
    <aside className="cutv2-left-column" data-testid="pro-left-column" aria-label="Media Pool and Effects Library">
      {/* TOP-LEFT: Media Pool */}
      <section className="cutv2-media-pool" data-testid="media-pool-panel">
        <div className="cutv2-panel-header">
          <span className="cutv2-panel-title">Media Pool</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* M / L Thumbnail Size Toggle */}
            <div
              style={{
                display: 'inline-flex',
                borderRadius: 4,
                border: '1px solid #27272a',
                overflow: 'hidden',
              }}
            >
              {(['M', 'L'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`media-thumb-size-${sz}`}
                  onClick={() => setThumbSize(sz)}
                  title={sz === 'L' ? 'Large thumbnails (1 column)' : 'Medium thumbnails (2 columns)'}
                  style={{
                    height: 20,
                    minWidth: 20,
                    padding: '0 5px',
                    border: 'none',
                    background: thumbSize === sz ? '#2563eb' : '#171717',
                    color: thumbSize === sz ? '#ffffff' : '#a1a1aa',
                    fontSize: 9.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {sz}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="cutv2-icon-btn"
              data-testid="media-pool-load-btn"
              onClick={onLoadMedia}
              title="Load Media from device"
              style={{ height: 22, padding: '0 7px', fontSize: 10.5, gap: 4 }}
            >
              <Upload size={11} /> Load Media
            </button>
            <button
              type="button"
              className="cutv2-icon-btn"
              data-testid="toggle-left-panels"
              onClick={onToggleCollapse}
              title="Collapse left panels"
              aria-label="Collapse left panels"
              style={{ height: 22, minWidth: 22, padding: 0 }}
            >
              <ChevronLeft size={12} />
            </button>
          </div>
        </div>

        <div className="cutv2-split-body">
          {/* Bins sidebar */}
          <div className="cutv2-sub-nav" role="tablist" aria-label="Media Bins">
            {BINS.map((bin) => {
              const active = activeBin === bin.id;
              return (
                <button
                  key={bin.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveBin(bin.id)}
                  className={`cutv2-sub-nav-item ${active ? 'active' : ''}`}
                >
                  <Folder size={11} style={{ flexShrink: 0, color: active ? '#93c5fd' : '#71717a' }} />
                  <span>{bin.label}</span>
                </button>
              );
            })}
            <div style={{ fontSize: 9.5, color: '#52525b', textTransform: 'uppercase', padding: '8px 6px 2px', fontWeight: 600 }}>
              Smart Bins
            </div>
            <div className="cutv2-sub-nav-item" style={{ cursor: 'default', opacity: 0.7 }}>
              <span>Timelines</span>
            </div>
            <div className="cutv2-sub-nav-item" style={{ cursor: 'default', opacity: 0.7 }}>
              <span>Keywords</span>
            </div>
          </div>

          {/* Large 16:9 Visual Thumbnail Grid */}
          <div
            className="cutv2-media-grid"
            data-testid="media-pool-grid"
            data-thumb-size={thumbSize}
            style={{
              gridTemplateColumns:
                thumbSize === 'L' ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
              gap: thumbSize === 'L' ? 8 : 6,
            }}
          >
            {visibleMedia.map((item) => {
              const isSelected = item.id === activeMediaId;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-media-item={item.id}
                  onClick={() => onSelectMediaItem(item)}
                  title={`${item.name} (${formatDurationShort(item.durationMs)})`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    padding: 4,
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: isSelected ? '#3b82f6' : '#27272a',
                    background: isSelected ? 'rgba(37, 99, 235, 0.16)' : '#171717',
                    cursor: 'pointer',
                    textAlign: 'left',
                    minWidth: 0,
                  }}
                >
                  <div
                    data-media-thumb={item.id}
                    style={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: '16 / 9',
                      minHeight: thumbSize === 'L' ? 112 : 64,
                      borderRadius: 4,
                      overflow: 'hidden',
                      background:
                        item.kind === 'audio'
                          ? 'linear-gradient(135deg, #064e3b, #0f172a)'
                          : 'linear-gradient(135deg, #1e293b, #09090b)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : item.kind === 'audio' ? (
                      <Music size={thumbSize === 'L' ? 22 : 15} style={{ color: '#6ee7b7' }} />
                    ) : item.kind === 'image' ? (
                      <ImageIcon size={thumbSize === 'L' ? 22 : 15} style={{ color: '#93c5fd' }} />
                    ) : (
                      <Film size={thumbSize === 'L' ? 22 : 15} style={{ color: '#93c5fd' }} />
                    )}
                    <span
                      className="cutv2-mono"
                      style={{
                        position: 'absolute',
                        right: 4,
                        bottom: 4,
                        fontSize: 9.5,
                        fontWeight: 600,
                        padding: '1px 4px',
                        borderRadius: 3,
                        background: 'rgba(9, 9, 11, 0.85)',
                        color: '#fafafa',
                      }}
                    >
                      {formatDurationShort(item.durationMs)}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: thumbSize === 'L' ? 11 : 9.5,
                      fontWeight: 500,
                      color: '#e4e4e7',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      width: '100%',
                      padding: '0 2px',
                    }}
                  >
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* BOTTOM-LEFT: Effects Library / Toolbox */}
      <section className="cutv2-effects-library" data-testid="effects-library-panel">
        <div className="cutv2-panel-header">
          <span className="cutv2-panel-title">Effects Library / Toolbox</span>
        </div>

        <div className="cutv2-split-body">
          {/* Categories */}
          <div className="cutv2-sub-nav" role="tablist" aria-label="Effects Categories">
            {FX_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-fx-category={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`cutv2-sub-nav-item ${active ? 'active' : ''}`}
                >
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Category Items */}
          <div className="cutv2-fx-list">
            {activeCategory === 'videoTransitions' && (
              <>
                {(['Cross Dissolve', 'Blur Dissolve', 'Dip to Color', 'Iris Wipe', 'Smooth Cut'] as const).map(
                  (name) => (
                    <button
                      key={name}
                      type="button"
                      className="cutv2-fx-item"
                      onClick={() => onAddEffectLayer(name === 'Blur Dissolve' ? 'blur' : 'vignette')}
                    >
                      <Layers size={11} style={{ color: '#93c5fd', flexShrink: 0 }} />
                      <span>{name}</span>
                    </button>
                  )
                )}
              </>
            )}

            {activeCategory === 'audioTransitions' && (
              <>
                {(['Constant Power', 'Constant Gain', 'Crossfade +0dB'] as const).map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="cutv2-fx-item"
                    onClick={() => onAddEffectLayer('empty')}
                  >
                    <Music size={11} style={{ color: '#6ee7b7', flexShrink: 0 }} />
                    <span>{name}</span>
                  </button>
                ))}
              </>
            )}

            {activeCategory === 'filters' && (
              <>
                {(
                  [
                    ['tealOrange', 'Teal & Orange (.cube)'],
                    ['warmFilm', 'Warm Film (.cube)'],
                    ['monoPunch', 'Punchy B&W (.cube)'],
                    ['none', 'Reset LUT (Bypass)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className="cutv2-fx-item"
                    onClick={() => onSelectLutPreset(id)}
                  >
                    <Wand2 size={11} style={{ color: '#c084fc', flexShrink: 0 }} />
                    <span>{label}</span>
                  </button>
                ))}
              </>
            )}

            {activeCategory === 'effects' && (
              <>
                {(
                  [
                    ['colorGrade', 'Color Grade & Vignette', Sliders],
                    ['vignette', 'Cinematic Vignette', Sparkles],
                    ['blur', 'Gaussian Blur', Droplets],
                    ['chromaKey', 'Chroma Key Overlay', Layers],
                    ['lut', 'Film .cube LUT Layer', Wand2],
                  ] as const
                ).map(([preset, label, Icon]) => (
                  <button
                    key={preset}
                    type="button"
                    className="cutv2-fx-item"
                    onClick={() => onAddEffectLayer(preset)}
                  >
                    <Icon size={11} style={{ color: '#c084fc', flexShrink: 0 }} />
                    <span>{label}</span>
                  </button>
                ))}
              </>
            )}

            {activeCategory === 'titles' && (
              <>
                {(Object.keys(TITLE_PRESETS) as TitlePresetId[]).map((presetId) => (
                  <button
                    key={presetId}
                    type="button"
                    className="cutv2-fx-item"
                    onClick={() => onApplyTitlePreset(presetId)}
                  >
                    <Type size={11} style={{ color: '#93c5fd', flexShrink: 0 }} />
                    <span>{TITLE_PRESETS[presetId].label}</span>
                  </button>
                ))}
              </>
            )}

            {activeCategory === 'generators' && (
              <>
                <button
                  type="button"
                  className="cutv2-fx-item"
                  onClick={() => onAddEffectLayer('empty')}
                >
                  <Plus size={11} style={{ color: '#c084fc', flexShrink: 0 }} />
                  <span>Adjustment Effect Layer</span>
                </button>
                <button
                  type="button"
                  className="cutv2-fx-item"
                  onClick={() => onAddEffectLayer('vignette')}
                >
                  <Sparkles size={11} style={{ color: '#c084fc', flexShrink: 0 }} />
                  <span>Cinematic Matte Overlay</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pinned Bottom + Add Effect Layer Button */}
        <div
          style={{
            padding: '7px 8px',
            borderTop: '1px solid #27272a',
            background: '#111113',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            data-testid="left-add-fx-layer"
            onClick={() => onAddEffectLayer('colorGrade')}
            style={{
              width: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              height: 27,
              borderRadius: 5,
              border: '1px solid rgba(168, 85, 247, 0.55)',
              background: 'rgba(147, 51, 234, 0.2)',
              color: '#e9d5ff',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Plus size={12} /> Add Effect Layer
          </button>
        </div>
      </section>
    </aside>
  );
}
