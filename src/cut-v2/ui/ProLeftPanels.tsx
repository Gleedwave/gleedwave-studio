import { useMemo, useState } from 'react';
import {
  Folder,
  Sparkles,
  Upload,
  Plus,
  ChevronLeft,
  ChevronRight,
  Music,
  Wand2,
  Sliders,
  Layers,
  Type,
  Droplets,
  Search,
  Mountain,
  Volume2,
} from 'lucide-react';
import type { CutDragKind, EffectLayerPreset } from '../core/schema.ts';
import type { TitlePresetId } from '../graphics/titleTemplates.ts';
import {
  AUDIO_TRANSITIONS_CATALOG,
  BUILTIN_LUTS,
  EFFECTS_GENERATORS_CATALOG,
  TITLES_CATALOG,
  VIDEO_TRANSITIONS_CATALOG,
} from '../media/sampleLibrary.ts';
import type { SampleAudioKind, SampleSceneId, ToolboxItem } from '../media/sampleLibrary.ts';
import { clearActiveCutDragPayload, writeCutDragPayload } from './dragDrop.ts';

export type MediaBinId = 'master' | 'stock' | 'audio' | 'broll' | 'interviews';

export interface MediaPoolItem {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  bin: MediaBinId;
  durationMs: number;
  url: string | null;
  thumbnailUrl: string;
  subtitle?: string;
  sceneId?: SampleSceneId;
  audioKind?: SampleAudioKind;
}

type EffectsCategoryId =
  | 'filters'
  | 'videoTransitions'
  | 'audioTransitions'
  | 'titles'
  | 'effects';

interface ProLeftPanelsProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mediaPool: MediaPoolItem[];
  activeMediaId: string;
  onSelectMediaItem: (item: MediaPoolItem) => void;
  onAddMediaToTimeline?: (item: MediaPoolItem) => void;
  onLoadMedia: () => void;
  onDropExternalFiles?: (files: FileList) => void;
  onAddEffectLayer: (preset: EffectLayerPreset, customName?: string) => void;
  onApplyTitlePreset: (preset: TitlePresetId, customLabel?: string) => void;
  onSelectLutPreset: (id: string) => void;
}

const BINS: ReadonlyArray<{ id: MediaBinId; label: string }> = [
  { id: 'master', label: 'Master' },
  { id: 'stock', label: 'Nature / Drone' },
  { id: 'audio', label: 'Sample Audio' },
  { id: 'broll', label: 'B-Roll' },
  { id: 'interviews', label: 'Interviews' },
];

const FX_CATEGORIES: ReadonlyArray<{ id: EffectsCategoryId; label: string }> = [
  { id: 'filters', label: 'LUTs / Filters' },
  { id: 'videoTransitions', label: 'Video Trans.' },
  { id: 'audioTransitions', label: 'Audio Trans.' },
  { id: 'titles', label: 'Titles / Text' },
  { id: 'effects', label: 'Effects / Gen' },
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
  onAddMediaToTimeline,
  onLoadMedia,
  onDropExternalFiles,
  onAddEffectLayer,
  onApplyTitlePreset,
  onSelectLutPreset,
}: ProLeftPanelsProps) {
  const [activeBin, setActiveBin] = useState<MediaBinId>('master');
  const [activeCategory, setActiveCategory] = useState<EffectsCategoryId>('filters');
  const [thumbSize, setThumbSize] = useState<'M' | 'L'>('L');
  const [mediaQuery, setMediaQuery] = useState('');
  const [fxQuery, setFxQuery] = useState('');
  const [mediaFileDropHover, setMediaFileDropHover] = useState(false);

  const lutItems = useMemo<ToolboxItem[]>(
    () =>
      Object.values(BUILTIN_LUTS).map((l) => ({
        id: `lut-${l.id}`,
        label: l.label,
        tag: l.tag,
        lutId: l.id,
      })),
    []
  );

  const visibleMedia = useMemo(() => {
    const q = mediaQuery.trim().toLowerCase();
    return mediaPool.filter((m) => {
      if (activeBin !== 'master' && m.bin !== activeBin) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.subtitle?.toLowerCase().includes(q) ?? false) ||
        m.kind.toLowerCase().includes(q)
      );
    });
  }, [mediaPool, activeBin, mediaQuery]);

  const visibleFxItems = useMemo(() => {
    const q = fxQuery.trim().toLowerCase();
    const list: readonly ToolboxItem[] =
      activeCategory === 'filters'
        ? lutItems
        : activeCategory === 'videoTransitions'
          ? VIDEO_TRANSITIONS_CATALOG
          : activeCategory === 'audioTransitions'
            ? AUDIO_TRANSITIONS_CATALOG
            : activeCategory === 'titles'
              ? TITLES_CATALOG
              : EFFECTS_GENERATORS_CATALOG;
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q)
    );
  }, [activeCategory, fxQuery, lutItems]);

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
          style={{ width: 28, height: 28, padding: 0, color: '#e4e4e7' }}
        >
          <ChevronRight size={14} />
        </button>
      </aside>
    );
  }

  const handleApplyItem = (item: ToolboxItem) => {
    if (item.lutId) {
      onSelectLutPreset(item.lutId);
      return;
    }
    if (item.titlePreset) {
      onApplyTitlePreset(item.titlePreset, item.label);
      return;
    }
    onAddEffectLayer(item.preset ?? 'colorGrade', item.label);
  };

  return (
    <aside
      className="cutv2-left-column"
      data-testid="pro-left-column"
      aria-label="Media Pool and Effects Library"
    >
      {/* TOP-LEFT: Media Pool */}
      <section
        className="cutv2-media-pool"
        data-testid="media-pool-panel"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (!mediaFileDropHover) setMediaFileDropHover(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setMediaFileDropHover(false);
          }
        }}
        onDrop={(e) => {
          setMediaFileDropHover(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            onDropExternalFiles?.(e.dataTransfer.files);
          }
        }}
        style={{
          outline: mediaFileDropHover ? '2px dashed #60a5fa' : undefined,
          outlineOffset: -2,
        }}
      >
        <div className="cutv2-panel-header">
          <span className="cutv2-panel-title">Media Pool</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* M / L Thumbnail Size Toggle */}
            <div
              style={{
                display: 'inline-flex',
                borderRadius: 4,
                border: '1px solid #3f3f46',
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
                    background: thumbSize === sz ? '#2563eb' : '#18181b',
                    color: thumbSize === sz ? '#ffffff' : '#e4e4e7',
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
              style={{
                height: 22,
                padding: '0 7px',
                fontSize: 10.5,
                gap: 4,
                borderColor: '#3f3f46',
                color: '#e4e4e7',
              }}
            >
              <Upload size={11} /> Load
            </button>
            <button
              type="button"
              className="cutv2-icon-btn"
              data-testid="toggle-left-panels"
              onClick={onToggleCollapse}
              title="Collapse left panels"
              aria-label="Collapse left panels"
              style={{ height: 22, minWidth: 22, padding: 0, color: '#e4e4e7' }}
            >
              <ChevronLeft size={12} />
            </button>
          </div>
        </div>

        {/* Media Pool Search Bar */}
        <div
          style={{
            padding: '5px 8px',
            borderBottom: '1px solid #27272a',
            background: '#0d0d10',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <Search size={11} style={{ color: '#a1a1aa', flexShrink: 0 }} />
          <input
            type="text"
            data-testid="media-pool-search"
            aria-label="Search media pool"
            value={mediaQuery}
            onChange={(e) => setMediaQuery(e.target.value)}
            placeholder="Search clips, nature, audio…"
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#f4f4f5',
              fontSize: 11,
            }}
          />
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
                  data-media-bin={bin.id}
                  aria-selected={active}
                  onClick={() => setActiveBin(bin.id)}
                  className={`cutv2-sub-nav-item ${active ? 'active' : ''}`}
                >
                  {bin.id === 'stock' ? (
                    <Mountain size={11} style={{ flexShrink: 0, color: active ? '#60a5fa' : '#a1a1aa' }} />
                  ) : bin.id === 'audio' ? (
                    <Volume2 size={11} style={{ flexShrink: 0, color: active ? '#34d399' : '#a1a1aa' }} />
                  ) : (
                    <Folder size={11} style={{ flexShrink: 0, color: active ? '#60a5fa' : '#a1a1aa' }} />
                  )}
                  <span>{bin.label}</span>
                </button>
              );
            })}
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
              const dragKind: CutDragKind =
                item.kind === 'audio'
                  ? 'media-audio'
                  : item.kind === 'image'
                    ? 'media-image'
                    : 'media-video';
              return (
                <div
                  key={item.id}
                  data-media-item={item.id}
                  draggable
                  onDragStart={(e) => {
                    writeCutDragPayload(e.dataTransfer, {
                      kind: dragKind,
                      id: item.id,
                      payload: {
                        id: item.id,
                        name: item.name,
                        kind: item.kind,
                        bin: item.bin,
                        durationMs: item.durationMs,
                        url: item.url,
                        thumbnailUrl: item.thumbnailUrl,
                        subtitle: item.subtitle,
                        sceneId: item.sceneId,
                        audioKind: item.audioKind,
                      },
                    });
                  }}
                  onDragEnd={() => clearActiveCutDragPayload()}
                  onClick={() => onSelectMediaItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMediaItem(item);
                    }
                  }}
                  title={`${item.name} (${formatDurationShort(item.durationMs)}) — Drag to timeline or click`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    padding: 4,
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: isSelected ? '#3b82f6' : '#27272a',
                    background: isSelected ? 'rgba(37, 99, 235, 0.16)' : '#171717',
                    cursor: 'grab',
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
                      background: '#09090b',
                    }}
                  >
                    <img
                      src={item.thumbnailUrl}
                      alt={item.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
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
                    <button
                      type="button"
                      data-testid={`media-add-${item.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onAddMediaToTimeline) onAddMediaToTimeline(item);
                        else onSelectMediaItem(item);
                      }}
                      title={`Add ${item.name} to timeline`}
                      aria-label={`Add ${item.name} to timeline`}
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        width: 20,
                        height: 20,
                        borderRadius: 4,
                        border: '1px solid rgba(59, 130, 246, 0.7)',
                        background: 'rgba(9, 9, 11, 0.82)',
                        color: '#93c5fd',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, padding: '0 2px' }}>
                    <span
                      style={{
                        fontSize: thumbSize === 'L' ? 11 : 9.5,
                        fontWeight: 500,
                        color: '#f4f4f5',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.name}
                    </span>
                    {thumbSize === 'L' && item.subtitle && (
                      <span style={{ fontSize: 9.5, color: '#a1a1aa' }}>{item.subtitle}</span>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleMedia.length === 0 && (
              <div style={{ fontSize: 11, color: '#71717a', padding: '12px 6px', textAlign: 'center' }}>
                No matching clips
              </div>
            )}
          </div>
        </div>
      </section>

      {/* BOTTOM-LEFT: DaVinci-Style Effects Library / Toolbox */}
      <section className="cutv2-effects-library" data-testid="effects-library-panel">
        <div className="cutv2-panel-header">
          <span className="cutv2-panel-title">Effects Library / Toolbox</span>
          <span className="cutv2-mono" style={{ fontSize: 9.5, color: '#a1a1aa' }}>
            {visibleFxItems.length}
          </span>
        </div>

        {/* Toolbox Search Bar */}
        <div
          style={{
            padding: '5px 8px',
            borderBottom: '1px solid #27272a',
            background: '#0d0d10',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <Search size={11} style={{ color: '#a1a1aa', flexShrink: 0 }} />
          <input
            type="text"
            data-testid="effects-library-search"
            aria-label="Search effects library"
            value={fxQuery}
            onChange={(e) => setFxQuery(e.target.value)}
            placeholder="Search LUTs, transitions, titles…"
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#f4f4f5',
              fontSize: 11,
            }}
          />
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

          {/* Category Items with Icons, Tags & One-Click Apply */}
          <div className="cutv2-fx-list" data-testid="effects-library-list">
            {visibleFxItems.map((item) => {
              const Icon =
                activeCategory === 'filters'
                  ? Wand2
                  : activeCategory === 'videoTransitions'
                    ? Layers
                    : activeCategory === 'audioTransitions'
                      ? Music
                      : activeCategory === 'titles'
                        ? Type
                        : item.preset === 'blur'
                          ? Droplets
                          : item.preset === 'vignette'
                            ? Sparkles
                            : Sliders;
              const iconColor =
                activeCategory === 'filters'
                  ? '#c084fc'
                  : activeCategory === 'videoTransitions'
                    ? '#60a5fa'
                    : activeCategory === 'audioTransitions'
                      ? '#34d399'
                      : activeCategory === 'titles'
                        ? '#93c5fd'
                        : '#d8b4fe';
              const dragKind: CutDragKind =
                activeCategory === 'filters'
                  ? 'lut'
                  : activeCategory === 'videoTransitions'
                    ? 'video-transition'
                    : activeCategory === 'audioTransitions'
                      ? 'audio-transition'
                      : activeCategory === 'titles'
                        ? 'title'
                        : 'effect';
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable
                  data-toolbox-item={item.id}
                  data-drag-kind={dragKind}
                  className="cutv2-fx-item"
                  onDragStart={(e) => {
                    writeCutDragPayload(e.dataTransfer, {
                      kind: dragKind,
                      id: item.id,
                      payload: {
                        id: item.id,
                        label: item.label,
                        tag: item.tag,
                        lutId: item.lutId,
                        preset: item.preset,
                        titlePreset: item.titlePreset,
                      },
                    });
                  }}
                  onDragEnd={() => clearActiveCutDragPayload()}
                  onClick={() => handleApplyItem(item)}
                  title={`Apply or drag ${item.label} to timeline`}
                  style={{
                    justifyContent: 'space-between',
                    color: '#e4e4e7',
                    cursor: 'grab',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, overflow: 'hidden' }}>
                    <Icon size={11} style={{ color: iconColor, flexShrink: 0 }} />
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.label}
                    </span>
                  </span>
                  <span
                    style={{
                      fontSize: 9,
                      padding: '1px 4px',
                      borderRadius: 3,
                      background: '#09090b',
                      border: '1px solid #27272a',
                      color: '#a1a1aa',
                      flexShrink: 0,
                    }}
                  >
                    {item.tag}
                  </span>
                </button>
              );
            })}
            {visibleFxItems.length === 0 && (
              <div style={{ fontSize: 11, color: '#71717a', padding: '12px 6px', textAlign: 'center' }}>
                No matching items
              </div>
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
              color: '#f3e8ff',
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
