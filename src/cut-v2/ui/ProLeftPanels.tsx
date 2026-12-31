import { useMemo, useState } from 'react';
import {
  Film,
  Library,
  Type,
  Sparkles,
  Music,
  Sliders,
  Subtitles,
  Upload,
  Plus,
  Search,
  Volume2,
  Wand2,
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
import type { SampleAudioKind, ToolboxItem } from '../media/sampleLibrary.ts';
import { clearActiveCutDragPayload, writeCutDragPayload } from './dragDrop.ts';
import {
  getEffectPreviewSwatch,
  getLutPreviewSwatch,
  getTransitionPreviewSwatch,
} from './visualSwatches.ts';

export type MediaBinId = 'master' | 'stock' | 'audio' | 'broll' | 'interviews';

export type LeftRailTabId =
  | 'media'
  | 'library'
  | 'titles'
  | 'effects'
  | 'audio'
  | 'mixer'
  | 'captions';

export interface MediaPoolItem {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  bin: MediaBinId;
  durationMs: number;
  url: string | null;
  thumbnailUrl: string;
  subtitle?: string;
  audioKind?: SampleAudioKind;
}

type EffectsSubCategoryId =
  | 'filters'
  | 'videoTransitions'
  | 'audioTransitions'
  | 'effects';

interface ProLeftPanelsProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mediaPool: MediaPoolItem[];
  activeMediaId: string;
  trackCount?: number;
  captionsCount?: number;
  autoCaptionRunning?: boolean;
  cleanVoiceEnabled?: boolean;
  onSelectMediaItem: (item: MediaPoolItem) => void;
  onAddMediaToTimeline?: (item: MediaPoolItem) => void;
  onLoadMedia: () => void;
  onDropExternalFiles?: (files: FileList) => void;
  onAddEffectLayer: (preset: EffectLayerPreset, customName?: string) => void;
  onApplyTitlePreset: (preset: TitlePresetId, customLabel?: string) => void;
  onSelectLutPreset: (id: string) => void;
  onRunAutoCaptions?: () => void;
  onOpenInspectorTab?: (tab: 'video' | 'color' | 'vfx' | 'audio' | 'graphics') => void;
}

const FX_SUB_CATEGORIES: ReadonlyArray<{ id: EffectsSubCategoryId; label: string }> = [
  { id: 'filters', label: 'LUTs' },
  { id: 'videoTransitions', label: 'Trans.' },
  { id: 'audioTransitions', label: 'Audio' },
  { id: 'effects', label: 'FX / Gen' },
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
  trackCount = 5,
  captionsCount = 0,
  autoCaptionRunning = false,
  cleanVoiceEnabled = false,
  onSelectMediaItem,
  onAddMediaToTimeline,
  onLoadMedia,
  onDropExternalFiles,
  onAddEffectLayer,
  onApplyTitlePreset,
  onSelectLutPreset,
  onRunAutoCaptions,
  onOpenInspectorTab,
}: ProLeftPanelsProps) {
  const [activeTab, setActiveTab] = useState<LeftRailTabId>('library');
  const [fxSubCategory, setFxSubCategory] = useState<EffectsSubCategoryId>('filters');
  const [thumbSize, setThumbSize] = useState<'M' | 'L'>('L');
  const [query, setQuery] = useState('');
  const [mediaFileDropHover, setMediaFileDropHover] = useState(false);

  const stockVideoItems = useMemo(
    () => mediaPool.filter((m) => m.bin === 'stock'),
    [mediaPool]
  );
  const audioItems = useMemo(
    () => mediaPool.filter((m) => m.kind === 'audio' || m.bin === 'audio'),
    [mediaPool]
  );
  const projectMediaItems = useMemo(
    () => mediaPool.filter((m) => m.bin !== 'audio'),
    [mediaPool]
  );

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

  const q = query.trim().toLowerCase();

  const visibleMediaCards = useMemo(() => {
    const base =
      activeTab === 'library'
        ? stockVideoItems
        : activeTab === 'audio'
          ? audioItems
          : projectMediaItems;
    if (!q) return base;
    return base.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.subtitle?.toLowerCase().includes(q) ?? false) ||
        m.kind.toLowerCase().includes(q)
    );
  }, [activeTab, stockVideoItems, audioItems, projectMediaItems, q]);

  const visibleTitles = useMemo(() => {
    if (!q) return TITLES_CATALOG;
    return TITLES_CATALOG.filter(
      (t) => t.label.toLowerCase().includes(q) || t.tag.toLowerCase().includes(q)
    );
  }, [q]);

  const visibleFxItems = useMemo(() => {
    const list: readonly ToolboxItem[] =
      fxSubCategory === 'filters'
        ? lutItems
        : fxSubCategory === 'videoTransitions'
          ? VIDEO_TRANSITIONS_CATALOG
          : fxSubCategory === 'audioTransitions'
            ? AUDIO_TRANSITIONS_CATALOG
            : EFFECTS_GENERATORS_CATALOG;
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q)
    );
  }, [fxSubCategory, lutItems, q]);

  const railTabs: ReadonlyArray<{
    id: LeftRailTabId;
    label: string;
    icon: typeof Film;
    badge?: number;
  }> = [
    { id: 'media', label: 'Media', icon: Film, badge: projectMediaItems.length },
    { id: 'library', label: 'Library', icon: Library, badge: stockVideoItems.length },
    { id: 'titles', label: 'Titles', icon: Type },
    { id: 'effects', label: 'Effects', icon: Sparkles },
    { id: 'audio', label: 'Audio', icon: Music, badge: audioItems.length },
    { id: 'mixer', label: 'Mixer', icon: Sliders, badge: trackCount },
    { id: 'captions', label: 'Captions', icon: Subtitles, badge: captionsCount > 0 ? captionsCount : undefined },
  ];

  const handleRailTabClick = (tabId: LeftRailTabId) => {
    if (activeTab === tabId) {
      onToggleCollapse();
      return;
    }
    setActiveTab(tabId);
    setQuery('');
    if (collapsed) {
      onToggleCollapse();
    }
    if (tabId === 'audio' || tabId === 'mixer') {
      onOpenInspectorTab?.('audio');
    } else if (tabId === 'titles' || tabId === 'captions') {
      onOpenInspectorTab?.('graphics');
    }
  };

  const handleApplyToolboxItem = (item: ToolboxItem) => {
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

  const renderMediaCard = (item: MediaPoolItem) => {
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
              audioKind: item.audioKind,
            },
          });
        }}
        onDragEnd={() => clearActiveCutDragPayload()}
        onClick={() => onSelectMediaItem(item)}
        onDoubleClick={() => (onAddMediaToTimeline ? onAddMediaToTimeline(item) : onSelectMediaItem(item))}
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
            minHeight: thumbSize === 'L' ? 104 : 58,
            borderRadius: 4,
            overflow: 'hidden',
            background: '#09090b',
          }}
        >
          <img
            src={item.thumbnailUrl}
            alt={item.name}
            crossOrigin="anonymous"
            loading="lazy"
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
              background: 'rgba(9, 9, 11, 0.84)',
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
  };

  return (
    <aside
      className="cutv2-left-shell"
      data-testid="pro-left-column"
      aria-label="Left Navigation Rail and Library Drawer"
      style={{
        display: 'flex',
        height: '100%',
        minHeight: 0,
        background: '#111113',
        borderRight: '1px solid #27272a',
        flexShrink: 0,
      }}
    >
      {/* CRISP 68px VERTICAL ICON + LABEL NAVIGATION RAIL (Mockup Style in Dark Charcoal) */}
      <nav
        data-testid="left-icon-rail"
        aria-label="Studio Tool Rail"
        style={{
          width: 68,
          minWidth: 68,
          background: '#09090b',
          borderRight: '1px solid #27272a',
          padding: '8px 5px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 5,
          overflowY: 'auto',
          flexShrink: 0,
        }}
      >
        {railTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id && !collapsed;
          return (
            <button
              key={tab.id}
              type="button"
              data-rail-tab={tab.id}
              aria-pressed={isActive}
              onClick={() => handleRailTabClick(tab.id)}
              title={`${tab.label}${isActive ? ' (click to collapse)' : ''}`}
              style={{
                position: 'relative',
                width: 58,
                minHeight: 50,
                padding: '6px 2px',
                borderRadius: 10,
                border: '1px solid',
                borderColor: isActive ? 'rgba(6, 182, 212, 0.55)' : 'transparent',
                background: isActive
                  ? 'linear-gradient(180deg, rgba(6, 182, 212, 0.22) 0%, rgba(37, 99, 235, 0.18) 100%)'
                  : 'transparent',
                color: isActive ? '#67e8f9' : '#a1a1aa',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                cursor: 'pointer',
                flexShrink: 0,
                transition: 'background 0.12s ease, border-color 0.12s ease',
              }}
            >
              <Icon size={17} strokeWidth={isActive ? 2.2 : 1.8} />
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? '#f4f4f5' : '#a1a1aa',
                  lineHeight: 1,
                }}
              >
                {tab.label}
              </span>
              {tab.badge !== undefined && (
                <span
                  data-testid={`rail-badge-${tab.id}`}
                  className="cutv2-mono"
                  style={{
                    position: 'absolute',
                    top: 3,
                    right: 4,
                    minWidth: 15,
                    height: 14,
                    padding: '0 3px',
                    borderRadius: 999,
                    background: isActive ? '#06b6d4' : '#27272a',
                    color: isActive ? '#09090b' : '#d4d4d8',
                    fontSize: 8.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* COLLAPSIBLE ADJACENT DRAWER */}
      {!collapsed && (
        <div
          data-testid="left-rail-drawer"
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
            width: 244,
            minWidth: 244,
            height: '100%',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            background: '#111113',
            outline: mediaFileDropHover ? '2px dashed #06b6d4' : undefined,
            outlineOffset: -2,
          }}
        >
          {/* Drawer Header */}
          <div className="cutv2-panel-header">
            <span className="cutv2-panel-title">
              {activeTab === 'media'
                ? 'Project Media'
                : activeTab === 'library'
                  ? '4K Stock Nature & Drone'
                  : activeTab === 'titles'
                    ? 'Titles & Typography'
                    : activeTab === 'effects'
                      ? 'Effects & LUTs'
                      : activeTab === 'audio'
                        ? 'Audio Library & EQ'
                        : activeTab === 'mixer'
                          ? 'Audio Mixer'
                          : 'Auto-Captions'}
            </span>
            {(activeTab === 'media' || activeTab === 'library' || activeTab === 'audio') && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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
                      title={sz === 'L' ? 'Large 1-column cards' : 'Medium 2-column grid'}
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
                  title="Import media from device"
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
              </div>
            )}
          </div>

          {/* Search Bar (Media / Library / Titles / Effects / Audio) */}
          {activeTab !== 'mixer' && activeTab !== 'captions' && (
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
                data-testid="left-drawer-search"
                aria-label="Search library"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  activeTab === 'effects'
                    ? 'Search LUTs, transitions, FX…'
                    : activeTab === 'titles'
                      ? 'Search title styles…'
                      : 'Search clips, nature, audio…'
                }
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
          )}

          {/* MEDIA / LIBRARY / AUDIO DRAWER BODY */}
          {(activeTab === 'media' || activeTab === 'library' || activeTab === 'audio') && (
            <div
              className="cutv2-media-grid"
              data-testid="media-pool-grid"
              data-thumb-size={thumbSize}
              style={{
                flex: 1,
                minHeight: 0,
                padding: 8,
                overflowY: 'auto',
                display: 'grid',
                alignContent: 'start',
                gridTemplateColumns:
                  thumbSize === 'L' ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
                gap: thumbSize === 'L' ? 8 : 6,
              }}
            >
              {visibleMediaCards.map(renderMediaCard)}
              {visibleMediaCards.length === 0 && (
                <div style={{ fontSize: 11, color: '#71717a', padding: '16px 6px', textAlign: 'center', gridColumn: '1 / -1' }}>
                  No matching clips. Drop files here or click Load.
                </div>
              )}
            </div>
          )}

          {/* TITLES DRAWER BODY: Live Mini Typography Cards */}
          {activeTab === 'titles' && (
            <div
              data-testid="titles-library-list"
              style={{
                flex: 1,
                minHeight: 0,
                padding: 8,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: '1fr',
                alignContent: 'start',
                gap: 7,
              }}
            >
              {visibleTitles.map((item) => {
                const isLower = item.titlePreset === 'lowerThird';
                const isPill = item.titlePreset === 'calloutPill';
                const isSub = item.titlePreset === 'subtitleBar';
                return (
                  <button
                    key={item.id}
                    type="button"
                    draggable
                    data-toolbox-item={item.id}
                    data-drag-kind="title"
                    onDragStart={(e) => {
                      writeCutDragPayload(e.dataTransfer, {
                        kind: 'title',
                        id: item.id,
                        payload: {
                          id: item.id,
                          label: item.label,
                          tag: item.tag,
                          titlePreset: item.titlePreset,
                        },
                      });
                    }}
                    onDragEnd={() => clearActiveCutDragPayload()}
                    onClick={() => handleApplyToolboxItem(item)}
                    onDoubleClick={() => handleApplyToolboxItem(item)}
                    title={`Click or drag "${item.label}" onto timeline`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      padding: 6,
                      borderRadius: 6,
                      border: '1px solid #27272a',
                      background: '#171717',
                      cursor: 'grab',
                      textAlign: 'left',
                    }}
                  >
                    {/* Live Mini Typography Preview Card */}
                    <div
                      data-testid={`title-preview-${item.id}`}
                      style={{
                        width: '100%',
                        height: 48,
                        borderRadius: 4,
                        background: 'linear-gradient(135deg, #09090b 0%, #18181b 100%)',
                        border: '1px solid #27272a',
                        display: 'flex',
                        alignItems: isLower || isSub ? 'flex-end' : 'center',
                        justifyContent: isLower ? 'flex-start' : 'center',
                        padding: 7,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: item.id.includes('typewriter')
                            ? 'ui-monospace, monospace'
                            : item.id.includes('cinematic')
                              ? 'Georgia, serif'
                              : 'Inter, system-ui, sans-serif',
                          fontSize: isPill ? 10.5 : isSub ? 10 : 12.5,
                          fontWeight: isPill || item.id.includes('bold') ? 800 : 700,
                          letterSpacing: item.id.includes('cinematic') ? '0.12em' : '0.01em',
                          color: '#fafafa',
                          padding: isPill ? '2px 8px' : isLower ? '2px 6px' : '1px 4px',
                          borderRadius: isPill ? 999 : 3,
                          background: isPill
                            ? '#2563eb'
                            : isSub
                              ? 'rgba(0,0,0,0.85)'
                              : isLower
                                ? 'rgba(9,9,11,0.85)'
                                : 'transparent',
                          borderLeft: isLower ? '3px solid #06b6d4' : undefined,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.label}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: '#e4e4e7' }}>{item.label}</span>
                      <span style={{ fontSize: 9, color: '#a1a1aa' }}>{item.tag}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* EFFECTS / LUTS / TRANSITIONS DRAWER BODY WITH LIVE VISUAL SWATCHES */}
          {activeTab === 'effects' && (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 3,
                  padding: '6px 8px',
                  borderBottom: '1px solid #27272a',
                  background: '#0d0d10',
                  flexShrink: 0,
                }}
              >
                {FX_SUB_CATEGORIES.map((cat) => {
                  const active = fxSubCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-fx-category={cat.id}
                      onClick={() => setFxSubCategory(cat.id)}
                      style={{
                        height: 23,
                        borderRadius: 5,
                        border: '1px solid',
                        borderColor: active ? '#06b6d4' : '#27272a',
                        background: active ? 'rgba(6, 182, 212, 0.2)' : '#171717',
                        color: active ? '#67e8f9' : '#d4d4d8',
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div
                data-testid="effects-library-list"
                style={{
                  flex: 1,
                  minHeight: 0,
                  padding: 8,
                  overflowY: 'auto',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  alignContent: 'start',
                  gap: 6,
                }}
              >
                {visibleFxItems.map((item) => {
                  const dragKind: CutDragKind =
                    fxSubCategory === 'filters'
                      ? 'lut'
                      : fxSubCategory === 'videoTransitions'
                        ? 'video-transition'
                        : fxSubCategory === 'audioTransitions'
                          ? 'audio-transition'
                          : 'effect';
                  const swatchUrl =
                    fxSubCategory === 'filters' && item.lutId
                      ? getLutPreviewSwatch(item.lutId)
                      : fxSubCategory === 'videoTransitions' || fxSubCategory === 'audioTransitions'
                        ? getTransitionPreviewSwatch(item.id)
                        : getEffectPreviewSwatch(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable
                      data-toolbox-item={item.id}
                      data-drag-kind={dragKind}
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
                          },
                        });
                      }}
                      onDragEnd={() => clearActiveCutDragPayload()}
                      onClick={() => handleApplyToolboxItem(item)}
                      onDoubleClick={() => handleApplyToolboxItem(item)}
                      title={`Drag onto clip/lane or click to apply ${item.label}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: 4,
                        borderRadius: 6,
                        border: '1px solid #27272a',
                        background: '#171717',
                        cursor: 'grab',
                        textAlign: 'left',
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 9',
                          borderRadius: 4,
                          overflow: 'hidden',
                          background: '#09090b',
                          border: '1px solid rgba(255,255,255,0.06)',
                        }}
                      >
                        <img
                          src={swatchUrl}
                          alt={item.label}
                          data-testid={`swatch-img-${item.id}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: '#e4e4e7',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          padding: '0 2px',
                        }}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>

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
            </>
          )}

          {/* MIXER DRAWER SUMMARY */}
          {activeTab === 'mixer' && (
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 11.5, color: '#d4d4d8' }}>
              <div style={{ padding: 10, borderRadius: 6, background: '#171717', border: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#f4f4f5' }}>
                  <Volume2 size={13} color="#34d399" /> 48 kHz Live Mixer Active
                </div>
                <p style={{ margin: 0, fontSize: 11, color: '#a1a1aa', lineHeight: 1.45 }}>
                  Use the vertical channel strips beside the timeline for A1–A3 &amp; Master faders, or drag top corners on any audio clip for rubber-band fades.
                </p>
                <div style={{ fontSize: 10.5, color: cleanVoiceEnabled ? '#34d399' : '#a1a1aa' }}>
                  Clean Voice AI: <strong>{cleanVoiceEnabled ? 'Enabled' : 'Off'}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenInspectorTab?.('audio')}
                  style={{
                    height: 26,
                    borderRadius: 5,
                    border: '1px solid #3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Open Audio / EQ Inspector
                </button>
              </div>
            </div>
          )}

          {/* CAPTIONS DRAWER BODY */}
          {activeTab === 'captions' && (
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 11.5, color: '#d4d4d8' }}>
              <div style={{ padding: 10, borderRadius: 6, background: '#171717', border: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#f4f4f5' }}>
                  <Wand2 size={13} color="#60a5fa" /> Lazy Whisper Auto-Captions
                </div>
                <p style={{ margin: 0, fontSize: 11, color: '#a1a1aa', lineHeight: 1.45 }}>
                  Zero startup weight — Whisper loads only when you click Generate. Feeds Clean Voice audio automatically when enabled.
                </p>
                <button
                  type="button"
                  disabled={autoCaptionRunning || !onRunAutoCaptions}
                  onClick={onRunAutoCaptions}
                  style={{
                    height: 28,
                    borderRadius: 5,
                    border: '1px solid #3b82f6',
                    background: 'rgba(37, 99, 235, 0.24)',
                    color: '#bfdbfe',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: autoCaptionRunning ? 'wait' : 'pointer',
                  }}
                >
                  {autoCaptionRunning ? 'Transcribing…' : 'Generate Auto-Captions'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInspectorTab?.('graphics')}
                  style={{
                    height: 26,
                    borderRadius: 5,
                    border: '1px solid #3f3f46',
                    background: '#18181b',
                    color: '#e4e4e7',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Open Graphics &amp; SRT Editor
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
