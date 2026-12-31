import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pencil,
  PenTool,
  Highlighter,
  Paintbrush,
  Palette,
  Feather,
  Wind,
  Grid2x2,
  Flame,
  SprayCan,
  Droplets,
  Eraser,
  Plus,
  Copy,
  X,
  ArrowLeft,
  Check,
  Trash2,
  Bird,
  Sparkles,
  Leaf,
  Flower2,
  Cloud,
  Stamp,
} from 'lucide-react';
import type {
  BrushCategoryId,
  BrushPreset,
  BrushTipShape,
  PaintToolMode,
} from './brushTypes';
import { BRUSH_CATEGORIES } from './brushPresets';
import { renderBrushStrokePreview } from './brushEngine';
import {
  CREATIVE_STAMP_BRUSHES,
  CREATIVE_STAMP_CATEGORIES,
  renderCreativeStampPreview,
  type CreativeStampBrush,
  type CreativeStampCategoryId,
} from '../lib/creativeStampBrushes';

const TIP_SHAPE_OPTIONS: { value: BrushTipShape; label: string }[] = [
  { value: 'round', label: 'Round Ink' },
  { value: 'soft', label: 'Soft Airbrush' },
  { value: 'pencil-grain', label: 'Pencil Grain' },
  { value: 'calligraphy', label: 'Calligraphy Nib' },
  { value: 'flat', label: 'Flat Bristle' },
  { value: 'bristle', label: 'Oil Bristle' },
  { value: 'charcoal', label: 'Rough Charcoal' },
  { value: 'spatter', label: 'Spray Spatter' },
  { value: 'watercolor', label: 'Watercolor Wash' },
  { value: 'texture-halftone', label: 'Halftone Dots' },
  { value: 'texture-crosshatch', label: 'Crosshatch Grid' },
  { value: 'texture-stipple', label: 'Stipple Grain' },
  { value: 'marker', label: 'Chisel Marker' },
];

function CategoryIcon({ id }: { id: BrushCategoryId }) {
  switch (id) {
    case 'sketching':
      return <Pencil size={14} />;
    case 'inking':
      return <PenTool size={14} />;
    case 'drawing':
      return <Highlighter size={14} />;
    case 'painting':
      return <Paintbrush size={14} />;
    case 'artistic':
      return <Palette size={14} />;
    case 'calligraphy':
      return <Feather size={14} />;
    case 'airbrushing':
      return <Wind size={14} />;
    case 'textures':
      return <Grid2x2 size={14} />;
    case 'charcoals':
      return <Flame size={14} />;
    case 'spraypaints':
      return <SprayCan size={14} />;
    case 'watercolor':
      return <Droplets size={14} />;
    case 'smudge-eraser':
      return <Eraser size={14} />;
  }
}

function BrushStrokePreview({ brush, width = 224, height = 42 }: { brush: BrushPreset; width?: number; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    renderBrushStrokePreview(canvas, brush, '#f4f4f7');
  }, [brush, width, height]);

  return (
    <canvas
      ref={canvasRef}
      className="procreate-brush-preview-canvas"
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

function StampCategoryIcon({ id }: { id: CreativeStampCategoryId }) {
  switch (id) {
    case 'birds-flocks':
      return <Bird size={14} />;
    case 'animals-butterflies':
      return <Feather size={14} />;
    case 'leaves-petals':
      return <Leaf size={14} />;
    case 'wedding-overlays':
      return <Flower2 size={14} />;
    case 'nature-sky':
      return <Cloud size={14} />;
  }
}

function CreativeStampPreview({
  stamp,
  width = 224,
  height = 52,
}: {
  stamp: CreativeStampBrush;
  width?: number;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    renderCreativeStampPreview(canvas, stamp, '#f4f4f7');
  }, [stamp, width, height]);

  return (
    <canvas
      ref={canvasRef}
      className="procreate-brush-preview-canvas"
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

interface BrushLibraryPopoverProps {
  open: boolean;
  activeTool: PaintToolMode;
  brushes: BrushPreset[];
  selectedBrushId: string;
  selectedStampId: string | null;
  onSelectBrush: (brush: BrushPreset) => void;
  onSelectCreativeStamp: (stamp: CreativeStampBrush) => void;
  onCreateCustomBrush: (brush: BrushPreset) => void;
  onDeleteCustomBrush: (brushId: string) => void;
  onClose: () => void;
}

export function BrushLibraryPopover({
  open,
  activeTool,
  brushes,
  selectedBrushId,
  selectedStampId,
  onSelectBrush,
  onSelectCreativeStamp,
  onCreateCustomBrush,
  onDeleteCustomBrush,
  onClose,
}: BrushLibraryPopoverProps) {
  const selectedBrush = useMemo(
    () => brushes.find((b) => b.id === selectedBrushId) ?? brushes[0],
    [brushes, selectedBrushId],
  );
  const selectedStamp = useMemo(
    () =>
      selectedStampId
        ? CREATIVE_STAMP_BRUSHES.find((s) => s.id === selectedStampId) ?? null
        : null,
    [selectedStampId],
  );

  const [libraryTab, setLibraryTab] = useState<'brushes' | 'stamps'>(
    selectedStamp ? 'stamps' : 'brushes',
  );
  const [activeCategory, setActiveCategory] = useState<BrushCategoryId>(
    selectedBrush?.category ?? 'sketching',
  );
  const [activeStampCategory, setActiveStampCategory] = useState<CreativeStampCategoryId>(
    selectedStamp?.category ?? 'birds-flocks',
  );
  const [creatorOpen, setCreatorOpen] = useState(false);

  // Sync category tab when popover opens
  useEffect(() => {
    if (!open) return;
    if (selectedStamp) {
      setLibraryTab('stamps');
      setActiveStampCategory(selectedStamp.category);
    } else if (selectedBrush) {
      setActiveCategory(selectedBrush.category);
    }
  }, [open, selectedBrush, selectedStamp]);

  const categoryStamps = useMemo(
    () => CREATIVE_STAMP_BRUSHES.filter((s) => s.category === activeStampCategory),
    [activeStampCategory],
  );

  // Custom brush draft state
  const [draftName, setDraftName] = useState('Custom Brush');
  const [draftTip, setDraftTip] = useState<BrushTipShape>('round');
  const [draftSize, setDraftSize] = useState(18);
  const [draftOpacity, setDraftOpacity] = useState(90);
  const [draftSpacing, setDraftSpacing] = useState(10);
  const [draftScatter, setDraftScatter] = useState(8);
  const [draftSmoothing, setDraftSmoothing] = useState(40);
  const [draftHardness, setDraftHardness] = useState(80);

  const openNewBrushCreator = () => {
    setDraftName('My Custom Brush');
    setDraftTip('bristle');
    setDraftSize(22);
    setDraftOpacity(90);
    setDraftSpacing(10);
    setDraftScatter(12);
    setDraftSmoothing(40);
    setDraftHardness(78);
    setCreatorOpen(true);
  };

  const openDuplicateBrushCreator = (source: BrushPreset) => {
    setDraftName(`${source.name} Copy`);
    setDraftTip(source.tipShape);
    setDraftSize(Math.round(source.defaultSize));
    setDraftOpacity(Math.round(source.defaultOpacity * 100));
    setDraftSpacing(Math.round(source.spacing * 100));
    setDraftScatter(Math.round(source.scatter * 100));
    setDraftSmoothing(Math.round(source.smoothing * 100));
    setDraftHardness(Math.round(source.hardness * 100));
    setCreatorOpen(true);
  };

  const draftPreviewBrush = useMemo<BrushPreset>(
    () => ({
      id: `custom-draft-${draftTip}`,
      name: draftName.trim() || 'Custom Brush',
      category: activeCategory,
      tipShape: draftTip,
      defaultSize: draftSize,
      defaultOpacity: draftOpacity / 100,
      spacing: Math.max(0.04, draftSpacing / 100),
      scatter: draftScatter / 100,
      sizeJitter: draftScatter > 15 ? 0.16 : 0.04,
      opacityJitter: draftScatter > 15 ? 0.14 : 0.04,
      angleJitter: draftTip === 'calligraphy' || draftTip === 'flat' ? 0.04 : 0.5,
      smoothing: draftSmoothing / 100,
      hardness: draftHardness / 100,
      flow: Math.max(0.18, Math.min(1, (draftOpacity / 100) * 0.85)),
      taperStart: 0.18,
      taperEnd: 0.24,
      pressureSize: 0.55,
      pressureOpacity: 0.35,
      nibAngle: -0.65,
      nibRatio: draftTip === 'calligraphy' ? 0.22 : 0.36,
      grainAmount: draftTip === 'pencil-grain' || draftTip === 'charcoal' ? 0.72 : 0.35,
      wetMix: draftTip === 'watercolor' ? 0.85 : 0,
      smudgeStrength: 0.6,
      isCustom: true,
    }),
    [
      activeCategory,
      draftHardness,
      draftName,
      draftOpacity,
      draftScatter,
      draftSize,
      draftSmoothing,
      draftSpacing,
      draftTip,
    ],
  );

  const categoryBrushes = useMemo(
    () => brushes.filter((b) => b.category === activeCategory),
    [brushes, activeCategory],
  );

  if (!open) return null;

  const modeLabel =
    activeTool === 'eraser'
      ? 'Eraser'
      : activeTool === 'smudge'
        ? 'Smudge'
        : 'Brush';

  return (
    <div
      id="board-brush-library-popover"
      className="procreate-library-popover"
      role="dialog"
      aria-label="Brush Library"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Popover Top Caret */}
      <div className="procreate-library-caret" aria-hidden="true" />

      {/* Header */}
      <div className="procreate-library-header">
        <div className="procreate-library-title-wrap">
          {creatorOpen && (
            <button
              type="button"
              className="procreate-lib-icon-btn"
              onClick={() => setCreatorOpen(false)}
              title="Back to Brush Library"
              aria-label="Back to Brush Library"
            >
              <ArrowLeft size={14} />
            </button>
          )}
          <span className="procreate-library-title">
            {creatorOpen ? 'New Custom Brush' : 'Brush & Stamp Library'}
          </span>
          <span className="procreate-library-mode-badge">
            {selectedStamp ? 'Stamp' : modeLabel}
          </span>
        </div>

        <div className="procreate-library-actions">
          {!creatorOpen && libraryTab === 'brushes' && (
            <>
              <button
                id="brush-lib-duplicate-btn"
                type="button"
                className="procreate-lib-icon-btn"
                onClick={() => selectedBrush && openDuplicateBrushCreator(selectedBrush)}
                title="Duplicate selected brush"
                aria-label="Duplicate selected brush"
              >
                <Copy size={13} />
              </button>
              <button
                id="brush-lib-add-btn"
                type="button"
                className="procreate-lib-icon-btn primary"
                onClick={openNewBrushCreator}
                title="Create custom brush"
                aria-label="Create custom brush"
              >
                <Plus size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            className="procreate-lib-icon-btn"
            onClick={onClose}
            title="Close Brush Library"
            aria-label="Close Brush Library"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Mode Switch: Brushes | Creative Stamps & Scatter */}
      {!creatorOpen && (
        <div className="procreate-lib-tab-bar" role="tablist" aria-label="Brush library mode">
          <button
            id="brush-lib-tab-brushes"
            type="button"
            role="tab"
            aria-selected={libraryTab === 'brushes'}
            className={`procreate-lib-tab-btn ${libraryTab === 'brushes' ? 'active' : ''}`}
            onClick={() => setLibraryTab('brushes')}
          >
            <Paintbrush size={13} />
            <span>Brushes ({brushes.length})</span>
          </button>
          <button
            id="brush-lib-tab-stamps"
            type="button"
            role="tab"
            aria-selected={libraryTab === 'stamps'}
            className={`procreate-lib-tab-btn ${libraryTab === 'stamps' ? 'active' : ''}`}
            onClick={() => setLibraryTab('stamps')}
          >
            <Stamp size={13} />
            <span>Creative Stamps ({CREATIVE_STAMP_BRUSHES.length})</span>
          </button>
        </div>
      )}

      {/* Body */}
      {creatorOpen ? (
        <div className="procreate-custom-editor">
          <div className="procreate-custom-preview-box">
            <span className="procreate-custom-preview-label">Live Stroke Preview</span>
            <BrushStrokePreview brush={draftPreviewBrush} width={356} height={58} />
          </div>

          <div className="procreate-custom-form">
            <div className="procreate-custom-row two-col">
              <label className="procreate-field">
                <span>Brush Name</span>
                <input
                  id="custom-brush-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={32}
                  placeholder="My Custom Brush"
                />
              </label>
              <label className="procreate-field">
                <span>Tip Shape</span>
                <select
                  id="custom-brush-tip"
                  value={draftTip}
                  onChange={(e) => setDraftTip(e.target.value as BrushTipShape)}
                >
                  {TIP_SHAPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="procreate-custom-sliders">
              <label className="procreate-slider-row">
                <span>Size</span>
                <input
                  type="range"
                  min={2}
                  max={120}
                  value={draftSize}
                  onChange={(e) => setDraftSize(Number(e.target.value))}
                />
                <output>{draftSize}px</output>
              </label>
              <label className="procreate-slider-row">
                <span>Opacity</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={draftOpacity}
                  onChange={(e) => setDraftOpacity(Number(e.target.value))}
                />
                <output>{draftOpacity}%</output>
              </label>
              <label className="procreate-slider-row">
                <span>Spacing</span>
                <input
                  type="range"
                  min={4}
                  max={80}
                  value={draftSpacing}
                  onChange={(e) => setDraftSpacing(Number(e.target.value))}
                />
                <output>{draftSpacing}%</output>
              </label>
              <label className="procreate-slider-row">
                <span>Scatter</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draftScatter}
                  onChange={(e) => setDraftScatter(Number(e.target.value))}
                />
                <output>{draftScatter}%</output>
              </label>
              <label className="procreate-slider-row">
                <span>Smoothing</span>
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={draftSmoothing}
                  onChange={(e) => setDraftSmoothing(Number(e.target.value))}
                />
                <output>{draftSmoothing}%</output>
              </label>
              <label className="procreate-slider-row">
                <span>Hardness</span>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={draftHardness}
                  onChange={(e) => setDraftHardness(Number(e.target.value))}
                />
                <output>{draftHardness}%</output>
              </label>
            </div>

            <div className="procreate-custom-footer">
              <button
                type="button"
                className="procreate-btn-ghost"
                onClick={() => setCreatorOpen(false)}
              >
                Cancel
              </button>
              <button
                id="custom-brush-save-btn"
                type="button"
                className="procreate-btn-primary"
                onClick={() => {
                  const created: BrushPreset = {
                    ...draftPreviewBrush,
                    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    name: draftName.trim() || 'Custom Brush',
                    category: activeCategory,
                    isCustom: true,
                  };
                  onCreateCustomBrush(created);
                  onSelectBrush(created);
                  setCreatorOpen(false);
                }}
              >
                <Check size={14} />
                <span>Save Brush</span>
              </button>
            </div>
          </div>
        </div>
      ) : libraryTab === 'stamps' ? (
        <div className="procreate-library-columns">
          {/* Left Column: Stamp Categories */}
          <nav className="procreate-category-list" aria-label="Creative Stamp Categories">
            {CREATIVE_STAMP_CATEGORIES.map((cat) => {
              const isActive = cat.id === activeStampCategory;
              return (
                <button
                  key={cat.id}
                  id={`stamp-cat-${cat.id}`}
                  type="button"
                  className={`procreate-category-item ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveStampCategory(cat.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="procreate-category-icon">
                    <StampCategoryIcon id={cat.id} />
                  </span>
                  <span className="procreate-category-label">{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Column: Creative Stamps in Category */}
          <div
            className="procreate-brush-list"
            role="listbox"
            aria-label="Creative stamps in category"
          >
            {categoryStamps.map((stamp) => {
              const isSelected = stamp.id === selectedStampId;
              return (
                <div
                  key={stamp.id}
                  id={`stamp-card-${stamp.id}`}
                  role="option"
                  tabIndex={0}
                  aria-selected={isSelected}
                  className={`procreate-brush-card procreate-stamp-card ${
                    isSelected ? 'selected' : ''
                  }`}
                  onClick={() => onSelectCreativeStamp(stamp)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCreativeStamp(stamp);
                    }
                  }}
                >
                  <div className="procreate-brush-card-top">
                    <span className="procreate-brush-name">{stamp.name}</span>
                    <span className="procreate-stamp-mode-tag">
                      <Sparkles size={10} />
                      <span>{stamp.defaultMode === 'scatter' ? 'Scatter' : 'Stamp'}</span>
                    </span>
                  </div>
                  <div className="procreate-brush-stroke-strip procreate-stamp-preview-strip">
                    <CreativeStampPreview stamp={stamp} />
                  </div>
                  <p className="procreate-stamp-desc">{stamp.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="procreate-library-columns">
          {/* Left Column: Categories */}
          <nav className="procreate-category-list" aria-label="Brush Categories">
            {BRUSH_CATEGORIES.map((cat) => {
              const isActive = cat.id === activeCategory;
              return (
                <button
                  key={cat.id}
                  id={`brush-cat-${cat.id}`}
                  type="button"
                  className={`procreate-category-item ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveCategory(cat.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="procreate-category-icon">
                    <CategoryIcon id={cat.id} />
                  </span>
                  <span className="procreate-category-label">{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Column: Brushes in Category */}
          <div className="procreate-brush-list" role="listbox" aria-label="Brushes in category">
            {categoryBrushes.map((brush) => {
              const isSelected = !selectedStampId && brush.id === selectedBrushId;
              return (
                <div
                  key={brush.id}
                  id={`brush-card-${brush.id}`}
                  role="option"
                  tabIndex={0}
                  aria-selected={isSelected}
                  className={`procreate-brush-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => onSelectBrush(brush)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBrush(brush);
                    }
                  }}
                >
                  <div className="procreate-brush-card-top">
                    <span className="procreate-brush-name">
                      {brush.name}
                      {brush.isCustom && <em className="procreate-custom-tag">Custom</em>}
                    </span>
                    <div className="procreate-brush-card-actions">
                      <button
                        type="button"
                        className="procreate-card-mini-btn"
                        title={`Duplicate ${brush.name}`}
                        aria-label={`Duplicate ${brush.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openDuplicateBrushCreator(brush);
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      {brush.isCustom && (
                        <button
                          type="button"
                          className="procreate-card-mini-btn danger"
                          title={`Delete ${brush.name}`}
                          aria-label={`Delete ${brush.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomBrush(brush.id);
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="procreate-brush-stroke-strip">
                    <BrushStrokePreview brush={brush} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
