import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Badge,
  Brush,
  Check,
  ChevronLeft,
  Circle,
  CircleDashed,
  Copy,
  Crop,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  GripVertical,
  Hexagon,
  Image as ImageIcon,
  Layers,
  Link2,
  Link2Off,
  Lock,
  Maximize2,
  Merge,
  Minus,
  MousePointer2,
  PanelLeftOpen,
  RotateCcw,
  RotateCw,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Square,
  Stamp,
  Star,
  Trash2,
  Triangle,
  Type,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import { TextPresetsPanel } from '../TextPresetsPanel';
import { AiMaskSkyControls } from './AiMaskSkyControls';
import type { SkyPreset } from '../../utils/photoAiSegmentation';
import type { TextPreset } from '../../lib/textPresets';
import type { SharedColorPreset } from '../../lib/colorPresets';
import {
  BLEND_MODES,
  DEFAULT_DOCUMENT_BORDER,
  type BackgroundGradientConfig,
  type CanvasTheme,
  type ColorAdjustments,
  type CropAspectPreset,
  type CropRect,
  type DocumentBorderConfig,
  type DocumentBorderStyle,
  type FilmstripPhotoItem,
  type FrameMaskKind,
  type ImageLayer,
  type LayerBlendMode,
  type LayerMaskData,
  type LibraryCollection,
  type LibraryViewMode,
  type SkyLayerConfig,
  type LocalMaskAdjustments,
  type LocalMaskKind,
  type PhotoAlbum,
  type PhotoLayer,
  type PhotoLeftTab,
  type PhotoLocalMask,
  type PhotoMeta,
  type RetouchBrushSettings,
  type RetouchTool,
  type ShapeKind,
} from './types';
import { CANVAS_SIZE_PRESETS } from './templates';
import { AdjustmentsPanel } from './AdjustmentsPanel';
import { MaskingPanel } from './MaskingPanel';
import { EffectsPanel } from './EffectsPanel';
import { ImagesPanel } from './ImagesPanel';
import type { MagicWandSelection } from './retouchEngine';
import type { PhotoLibraryItem } from '../../photo/photoLibrary';

interface LeftRailProps {
  activeTab: PhotoLeftTab;
  collapsed: boolean;
  theme: CanvasTheme;
  onSelectTab: (tab: PhotoLeftTab) => void;
  onToggleCollapsed: () => void;
  // Document size & border
  docWidth: number;
  docHeight: number;
  border: DocumentBorderConfig;
  onUpdateBorder: (patch: Partial<DocumentBorderConfig>) => void;
  // Transform / Edit actions
  onAutoFix: () => void;
  cropRect: CropRect | null;
  cropAspect: CropAspectPreset;
  onStartCrop: () => void;
  onChangeCropAspect: (aspect: CropAspectPreset) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onRotate90: (dir: -1 | 1) => void;
  onFlip: (axis: 'x' | 'y') => void;
  straightenDeg: number;
  onChangeStraighten: (deg: number) => void;
  onApplyStraighten: () => void;
  onResampleResize: (width: number, height: number) => void;
  onUpdateSkew: (skewX: number, skewY: number) => void;
  // Retouch tools
  activeTool: RetouchTool;
  onSelectTool: (tool: RetouchTool) => void;
  brushSettings: RetouchBrushSettings;
  onUpdateBrushSettings: (patch: Partial<RetouchBrushSettings>) => void;
  cloneSourcePickMode: boolean;
  onRequestCloneSourcePick: () => void;
  magicSelection: MagicWandSelection | null;
  onDeleteMagicSelection: () => void;
  onMaskMagicSelection: (keepSelected: boolean) => void;
  onClearMagicSelection: () => void;
  bgRemovalStatus: string | null;
  skyReplaceStatus: string | null;
  activeAiBackend: string | null;
  skyLayer: ImageLayer | null;
  transparentBackground: boolean;
  backgroundColor: string;
  backgroundGradient: BackgroundGradientConfig;
  onRemoveBackground: () => void;
  onReplaceSky: (preset?: SkyPreset) => void;
  onUpdateLayerMask: (layerId: string, patch: Partial<LayerMaskData>, recordHistory?: boolean) => void;
  onRemoveLayerMask: (layerId: string) => void;
  onReplaceBackdrop: (
    mode: 'transparent' | 'solid' | 'gradient' | 'stock',
    payload?: { color?: string; color1?: string; color2?: string; stockUrl?: string; stockTitle?: string },
  ) => void;
  onSelectSkyPreset: (preset: SkyPreset) => void;
  onUploadCustomSky: (file: File) => void;
  onPickR2SkyPhoto: (url: string, title: string) => void;
  onUpdateSkyConfig: (patch: Partial<SkyLayerConfig>, recordHistory?: boolean) => void;
  onRemoveSkyLayer: () => void;
  // Shapes & Frames
  onAddShape: (kind: ShapeKind) => void;
  onApplyFrameMask: (mask: FrameMaskKind) => void;
  // Text
  onAddTextBox: () => void;
  onAddStyledTextPreset: (preset: TextPreset) => void;
  // Adjustments & Effects
  targetImageLayer: ImageLayer | null;
  colorPresets: SharedColorPreset[];
  showBefore: boolean;
  onToggleBeforeAfter: () => void;
  onToggleWbPicker: () => void;
  onBeginAdjustment: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onPatchAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onApplyColorPreset: (preset: SharedColorPreset) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;
  onResetAdjustments: () => void;
  // Local Masking
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  maskBrushRadius: number;
  onSelectMask: (id: string | null) => void;
  onToggleMaskOverlay: () => void;
  onCreateMask: (kind: LocalMaskKind) => void;
  onUpdateMask: (id: string, patch: Partial<PhotoLocalMask>, recordHistory?: boolean) => void;
  onUpdateMaskAdjustment: <K extends keyof LocalMaskAdjustments>(
    id: string,
    key: K,
    value: LocalMaskAdjustments[K],
  ) => void;
  onResetMaskAdjustments: (id: string) => void;
  onDeleteMask: (id: string) => void;
  onChangeMaskBrushRadius: (r: number) => void;
  onToggleMaskColorPick: () => void;
  // Layers
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  selectedLayer: PhotoLayer | null;
  onUploadImageClick: () => void;
  onAddAdjustmentLayer: () => void;
  onSelectLayer: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<PhotoLayer>, recordHistory?: boolean) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onReorderLayers: (fromBottomUp: number, toBottomUp: number) => void;
  onMoveLayerStep: (id: string, delta: 1 | -1) => void;
  onToggleClippingMask: (id: string) => void;
  onMergeDown: (id: string) => void;
  onFlattenLayers: () => void;
  // Images Library & Imported Photos
  importedPhotos: FilmstripPhotoItem[];
  favoriteIds: Set<string>;
  activePhotoId: string | null;
  photoMetaMap: Record<string, PhotoMeta>;
  albums: PhotoAlbum[];
  activeCollection: LibraryCollection;
  libraryViewMode: LibraryViewMode;
  onChangeCollection: (col: LibraryCollection) => void;
  onChangeLibraryViewMode: (mode: LibraryViewMode) => void;
  onCreateAlbum: (name: string) => void;
  onAddPhotoToAlbum: (albumId: string, photoId: string) => void;
  onRestoreDeletedPhoto: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onOpenStockAsBase: (item: PhotoLibraryItem) => void;
  onAddStockAsLayer: (item: PhotoLibraryItem) => void;
  onOpenImportedAsBase: (item: FilmstripPhotoItem) => void;
  onAddImportedAsLayer: (item: FilmstripPhotoItem) => void;
}

const RAIL_TABS: { id: PhotoLeftTab; label: string; title: string; Icon: typeof Crop }[] = [
  { id: 'images', label: 'Photos', title: 'My Photos & Stock 100', Icon: ImageIcon },
  { id: 'adjust', label: 'Edit', title: 'Edit (Light, Color, Effects, Detail)', Icon: SlidersHorizontal },
  { id: 'masking', label: 'Masking', title: 'Local Adjustment Masks', Icon: CircleDashed },
  { id: 'transform', label: 'Crop', title: 'Crop, Rotate & Resize', Icon: Crop },
  { id: 'effects', label: 'LUTs', title: 'Filters, Presets & 3D LUTs', Icon: Sparkles },
  { id: 'retouch', label: 'Retouch', title: 'Brush, Heal & Cutout', Icon: Brush },
  { id: 'text', label: 'Text', title: 'Text & 105 Presets', Icon: Type },
  { id: 'shapes', label: 'Shapes', title: 'Vector Shapes', Icon: Shapes },
  { id: 'frames', label: 'Frames', title: 'Frames & Borders', Icon: Frame },
  { id: 'layers', label: 'Layers', title: 'Layers Stack', Icon: Layers },
];

const CROP_ASPECTS: { id: CropAspectPreset; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' },
];

const SHAPE_ITEMS: { kind: ShapeKind; label: string; Icon: typeof Square }[] = [
  { kind: 'rect', label: 'Rectangle', Icon: Square },
  { kind: 'rounded-rect', label: 'Rounded Rect', Icon: Square },
  { kind: 'circle', label: 'Circle', Icon: Circle },
  { kind: 'ellipse', label: 'Ellipse', Icon: Circle },
  { kind: 'triangle', label: 'Triangle', Icon: Triangle },
  { kind: 'star', label: 'Star', Icon: Star },
  { kind: 'line', label: 'Line', Icon: Minus },
  { kind: 'arrow', label: 'Arrow', Icon: ArrowRight },
  { kind: 'polygon', label: 'Polygon', Icon: Hexagon },
  { kind: 'badge', label: 'Badge / Pill', Icon: Badge },
];

const FRAME_MASK_ITEMS: { id: FrameMaskKind; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'circle', label: 'Circle' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'phone', label: 'Phone Mockup' },
  { id: 'laptop', label: 'Laptop Mockup' },
  { id: 'blob', label: 'Organic Blob' },
  { id: 'hexagon', label: 'Geometric Hex' },
];

const BORDER_STYLES: { id: DocumentBorderStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'solid', label: 'Solid' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'inner', label: 'Inner' },
  { id: 'outer', label: 'Outer' },
];

export function LeftRail({
  activeTab,
  collapsed,
  theme,
  onSelectTab,
  onToggleCollapsed,
  docWidth,
  docHeight,
  border,
  onUpdateBorder,
  onAutoFix,
  cropRect,
  cropAspect,
  onStartCrop,
  onChangeCropAspect,
  onApplyCrop,
  onCancelCrop,
  onRotate90,
  onFlip,
  straightenDeg,
  onChangeStraighten,
  onApplyStraighten,
  onResampleResize,
  onUpdateSkew,
  activeTool,
  onSelectTool,
  brushSettings,
  onUpdateBrushSettings,
  cloneSourcePickMode,
  onRequestCloneSourcePick,
  magicSelection,
  onDeleteMagicSelection,
  onMaskMagicSelection,
  onClearMagicSelection,
  bgRemovalStatus,
  skyReplaceStatus,
  activeAiBackend,
  skyLayer,
  transparentBackground,
  backgroundColor,
  backgroundGradient,
  onRemoveBackground,
  onReplaceSky,
  onUpdateLayerMask,
  onRemoveLayerMask,
  onReplaceBackdrop,
  onSelectSkyPreset,
  onUploadCustomSky,
  onPickR2SkyPhoto,
  onUpdateSkyConfig,
  onRemoveSkyLayer,
  onAddShape,
  onApplyFrameMask,
  onAddTextBox,
  onAddStyledTextPreset,
  targetImageLayer,
  colorPresets,
  showBefore,
  onToggleBeforeAfter,
  onToggleWbPicker,
  onBeginAdjustment,
  onChangeAdjustment,
  onPatchAdjustments,
  onApplyColorPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
  onResetAdjustments,
  selectedMaskId,
  showMaskOverlay,
  maskBrushRadius,
  onSelectMask,
  onToggleMaskOverlay,
  onCreateMask,
  onUpdateMask,
  onUpdateMaskAdjustment,
  onResetMaskAdjustments,
  onDeleteMask,
  onChangeMaskBrushRadius,
  onToggleMaskColorPick,
  layers,
  selectedLayerId,
  selectedLayer,
  onUploadImageClick,
  onAddAdjustmentLayer,
  onSelectLayer,
  onUpdateLayer,
  onToggleVisibility,
  onToggleLock,
  onRenameLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onReorderLayers,
  onMoveLayerStep,
  onToggleClippingMask,
  onMergeDown,
  onFlattenLayers,
  importedPhotos,
  favoriteIds,
  activePhotoId,
  photoMetaMap,
  albums,
  activeCollection,
  libraryViewMode,
  onChangeCollection,
  onChangeLibraryViewMode,
  onCreateAlbum,
  onAddPhotoToAlbum,
  onRestoreDeletedPhoto,
  onToggleFavorite,
  onOpenStockAsBase,
  onAddStockAsLayer,
  onOpenImportedAsBase,
  onAddImportedAsLayer,
}: LeftRailProps) {
  const [dragFromBottomIdx, setDragFromBottomIdx] = useState<number | null>(null);
  const [dragOverBottomIdx, setDragOverBottomIdx] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [framesSubTab, setFramesSubTab] = useState<'frames' | 'borders'>('frames');

  // Resize form state synced with current document size
  const [resizeW, setResizeW] = useState(docWidth);
  const [resizeH, setResizeH] = useState(docHeight);
  const [resizeLockAspect, setResizeLockAspect] = useState(true);

  useEffect(() => {
    setResizeW(docWidth);
    setResizeH(docHeight);
  }, [docWidth, docHeight]);

  const topDownLayers = [...layers].reverse();
  const activeBorder = { ...DEFAULT_DOCUMENT_BORDER, ...border };
  const skewLayer = selectedLayer ?? targetImageLayer;
  const activeMeta = RAIL_TABS.find((t) => t.id === activeTab) ?? RAIL_TABS[0];

  return (
    <div className={`photo-left-area photo-v2-left-area ${collapsed ? 'drawer-collapsed' : ''}`}>
      {/* Far-Left Vertical Icon Rail — 8 unique, non-duplicated tabs */}
      <nav className="photo-icon-rail photo-v2-icon-rail" aria-label="Photo editor tools">
        {RAIL_TABS.map(({ id, label, title, Icon }) => {
          const isActive = !collapsed && activeTab === id;
          return (
            <button
              key={id}
              id={`photo-rail-tab-${id}`}
              type="button"
              className={`photo-rail-btn ${isActive ? 'active' : ''}`}
              onClick={() => {
                if (activeTab === id && !collapsed) {
                  onToggleCollapsed();
                } else {
                  onSelectTab(id);
                }
              }}
              aria-pressed={isActive}
              title={title}
            >
              <Icon size={17} />
              <span>{label}</span>
              {id === 'layers' && layers.length > 0 && (
                <em className="photo-rail-count">{layers.length}</em>
              )}
            </button>
          );
        })}

        <div className="photo-rail-spacer" />

        {collapsed && (
          <button
            type="button"
            className="photo-rail-btn"
            onClick={onToggleCollapsed}
            title="Expand panel"
            aria-label="Expand left panel"
          >
            <PanelLeftOpen size={16} />
            <span>Open</span>
          </button>
        )}
      </nav>

      {/* Expandable Panel Drawer */}
      {!collapsed && (
        <aside
          className="photo-left-drawer photo-v2-drawer"
          aria-label={`${activeMeta.title} panel`}
          data-active-tab={activeTab}
        >
          <div className="photo-drawer-header">
            <span className="photo-drawer-title">{activeMeta.title}</span>
            <button
              type="button"
              className="photo-icon-mini"
              onClick={onToggleCollapsed}
              title="Collapse drawer"
              aria-label="Collapse left drawer"
            >
              <ChevronLeft size={14} />
            </button>
          </div>

          <div className="photo-drawer-body">
            {/* 0. IMAGES LIBRARY (My Photos + 100 Curated R2 Stock Photos + Albums) */}
            {activeTab === 'images' && (
              <ImagesPanel
                importedPhotos={importedPhotos}
                favoriteIds={favoriteIds}
                activePhotoId={activePhotoId}
                photoMetaMap={photoMetaMap}
                albums={albums}
                activeCollection={activeCollection}
                libraryViewMode={libraryViewMode}
                onChangeCollection={onChangeCollection}
                onChangeLibraryViewMode={onChangeLibraryViewMode}
                onCreateAlbum={onCreateAlbum}
                onAddPhotoToAlbum={onAddPhotoToAlbum}
                onRestoreDeletedPhoto={onRestoreDeletedPhoto}
                onToggleFavorite={onToggleFavorite}
                onUploadClick={onUploadImageClick}
                onOpenStockAsBase={onOpenStockAsBase}
                onAddStockAsLayer={onAddStockAsLayer}
                onOpenImportedAsBase={onOpenImportedAsBase}
                onAddImportedAsLayer={onAddImportedAsLayer}
              />
            )}

            {/* 1. TRANSFORM / EDIT (Geometry & Quick Fix ONLY — zero Light/Color/LUT duplicates) */}
            {activeTab === 'transform' && (
              <>
                <div className="photo-drawer-section">
                  <div className="photo-section-label">One-Click Fix</div>
                  <button
                    id="photo-auto-fix-btn"
                    type="button"
                    className="photo-prop-btn primary full"
                    disabled={!targetImageLayer}
                    onClick={onAutoFix}
                  >
                    <Wand2 size={14} /> Auto-Fix Tone &amp; Contrast
                  </button>
                </div>

                {/* Crop */}
                <div className="photo-drawer-section">
                  <div className="photo-section-head-row">
                    <span className="photo-section-label">Crop</span>
                    {cropRect && (
                      <span className="photo-z-meta mono">
                        {cropRect.width}×{cropRect.height}
                      </span>
                    )}
                  </div>
                  {!cropRect ? (
                    <button
                      id="photo-start-crop-btn"
                      type="button"
                      className="photo-prop-btn full"
                      onClick={onStartCrop}
                    >
                      <Crop size={14} /> Crop Canvas
                    </button>
                  ) : (
                    <>
                      <div className="photo-chip-grid-3">
                        {CROP_ASPECTS.map((preset) => (
                          <button
                            key={preset.id}
                            id={`photo-crop-aspect-${preset.id.replace(':', '-')}`}
                            type="button"
                            className={`photo-chip-btn ${cropAspect === preset.id ? 'active' : ''}`}
                            onClick={() => onChangeCropAspect(preset.id)}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="photo-grid-2" style={{ marginTop: 8 }}>
                        <button
                          id="photo-crop-apply-btn"
                          type="button"
                          className="photo-prop-btn primary"
                          onClick={onApplyCrop}
                        >
                          <Check size={13} /> Apply
                        </button>
                        <button
                          id="photo-crop-cancel-btn"
                          type="button"
                          className="photo-prop-btn"
                          onClick={onCancelCrop}
                        >
                          <X size={13} /> Cancel
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Rotate & Flip + Straighten */}
                <div className="photo-drawer-section">
                  <div className="photo-section-label">Rotate &amp; Flip</div>
                  <div className="photo-grid-4">
                    <button
                      id="photo-rotate-ccw-btn"
                      type="button"
                      className="photo-prop-btn"
                      onClick={() => onRotate90(-1)}
                      title="Rotate 90° CCW"
                    >
                      <RotateCcw size={14} />
                    </button>
                    <button
                      id="photo-rotate-cw-btn"
                      type="button"
                      className="photo-prop-btn"
                      onClick={() => onRotate90(1)}
                      title="Rotate 90° CW"
                    >
                      <RotateCw size={14} />
                    </button>
                    <button
                      id="photo-flip-h-btn"
                      type="button"
                      className="photo-prop-btn"
                      onClick={() => onFlip('x')}
                      title="Flip Horizontal"
                    >
                      <FlipHorizontal2 size={14} />
                    </button>
                    <button
                      id="photo-flip-v-btn"
                      type="button"
                      className="photo-prop-btn"
                      onClick={() => onFlip('y')}
                      title="Flip Vertical"
                    >
                      <FlipVertical2 size={14} />
                    </button>
                  </div>

                  <div className="photo-slider-row" style={{ marginTop: 10 }}>
                    <div className="photo-slider-head">
                      <span>Straighten</span>
                      <span className="photo-slider-val mono">{straightenDeg.toFixed(1)}°</span>
                    </div>
                    <input
                      id="photo-straighten-slider"
                      type="range"
                      min={-45}
                      max={45}
                      step={0.5}
                      value={straightenDeg}
                      onChange={(e) => onChangeStraighten(Number(e.target.value))}
                      className="photo-range"
                    />
                  </div>
                  {Math.abs(straightenDeg) > 0.05 && (
                    <div className="photo-grid-2" style={{ marginTop: 6 }}>
                      <button
                        id="photo-straighten-apply-btn"
                        type="button"
                        className="photo-prop-btn primary"
                        onClick={onApplyStraighten}
                      >
                        <Check size={13} /> Apply Angle
                      </button>
                      <button
                        type="button"
                        className="photo-prop-btn"
                        onClick={() => onChangeStraighten(0)}
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {/* Resize */}
                <div className="photo-drawer-section">
                  <div className="photo-section-head-row">
                    <span className="photo-section-label">Resize Canvas</span>
                    <button
                      type="button"
                      className={`photo-inline-toggle ${resizeLockAspect ? 'active' : ''}`}
                      onClick={() => setResizeLockAspect((v) => !v)}
                      title="Lock aspect ratio"
                    >
                      {resizeLockAspect ? <Link2 size={12} /> : <Link2Off size={12} />}
                      <span>Lock</span>
                    </button>
                  </div>
                  <div className="photo-grid-2">
                    <label className="photo-num-field">
                      <span>W</span>
                      <input
                        id="photo-resize-w-input"
                        type="number"
                        min={64}
                        max={8192}
                        value={resizeW}
                        onChange={(e) => {
                          const w = Math.max(64, Math.min(8192, Number(e.target.value) || 64));
                          setResizeW(w);
                          if (resizeLockAspect && docWidth > 0) {
                            setResizeH(Math.max(64, Math.round((w * docHeight) / docWidth)));
                          }
                        }}
                      />
                    </label>
                    <label className="photo-num-field">
                      <span>H</span>
                      <input
                        id="photo-resize-h-input"
                        type="number"
                        min={64}
                        max={8192}
                        value={resizeH}
                        onChange={(e) => {
                          const h = Math.max(64, Math.min(8192, Number(e.target.value) || 64));
                          setResizeH(h);
                          if (resizeLockAspect && docHeight > 0) {
                            setResizeW(Math.max(64, Math.round((h * docWidth) / docHeight)));
                          }
                        }}
                      />
                    </label>
                  </div>
                  <button
                    id="photo-resize-apply-btn"
                    type="button"
                    className="photo-prop-btn primary full"
                    style={{ marginTop: 8 }}
                    onClick={() => onResampleResize(resizeW, resizeH)}
                  >
                    <Maximize2 size={13} /> Apply Resize ({resizeW}×{resizeH})
                  </button>
                  <div className="photo-preset-chips compact" style={{ marginTop: 8 }}>
                    {CANVAS_SIZE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`photo-size-chip ${docWidth === p.width && docHeight === p.height ? 'active' : ''}`}
                        onClick={() => {
                          setResizeW(p.width);
                          setResizeH(p.height);
                          onResampleResize(p.width, p.height);
                        }}
                      >
                        <strong>{p.category}</strong>
                        <span className="mono">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Perspective / Skew */}
                <div className="photo-drawer-section">
                  <div className="photo-section-head-row">
                    <span className="photo-section-label">Perspective / Skew</span>
                    {skewLayer && ((skewLayer.skewX ?? 0) !== 0 || (skewLayer.skewY ?? 0) !== 0) && (
                      <button
                        type="button"
                        className="photo-inline-toggle"
                        onClick={() => onUpdateSkew(0, 0)}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="photo-slider-row">
                    <div className="photo-slider-head">
                      <span>Horizontal Tilt</span>
                      <span className="photo-slider-val mono">{skewLayer?.skewX ?? 0}°</span>
                    </div>
                    <input
                      id="photo-skew-x"
                      type="range"
                      min={-35}
                      max={35}
                      step={1}
                      value={skewLayer?.skewX ?? 0}
                      disabled={!skewLayer}
                      onPointerDown={onBeginAdjustment}
                      onChange={(e) =>
                        onUpdateSkew(Number(e.target.value), skewLayer?.skewY ?? 0)
                      }
                      className="photo-range"
                    />
                  </div>
                  <div className="photo-slider-row">
                    <div className="photo-slider-head">
                      <span>Vertical Tilt</span>
                      <span className="photo-slider-val mono">{skewLayer?.skewY ?? 0}°</span>
                    </div>
                    <input
                      id="photo-skew-y"
                      type="range"
                      min={-35}
                      max={35}
                      step={1}
                      value={skewLayer?.skewY ?? 0}
                      disabled={!skewLayer}
                      onPointerDown={onBeginAdjustment}
                      onChange={(e) =>
                        onUpdateSkew(skewLayer?.skewX ?? 0, Number(e.target.value))
                      }
                      className="photo-range"
                    />
                  </div>
                </div>
              </>
            )}

            {/* 2. ADJUST / EDIT (Lightcraft / Lightroom Edit Panel in the Left Bar) */}
            {activeTab === 'adjust' && (
              <AdjustmentsPanel
                targetLayer={targetImageLayer}
                theme={theme}
                showBefore={showBefore}
                wbPickerActive={activeTool === 'wb-eyedropper'}
                colorPresets={colorPresets}
                onToggleBeforeAfter={onToggleBeforeAfter}
                onToggleWbPicker={onToggleWbPicker}
                onAutoFix={onAutoFix}
                onBeginEdit={onBeginAdjustment}
                onChangeAdjustment={onChangeAdjustment}
                onPatchAdjustments={onPatchAdjustments}
                onApplyColorPreset={onApplyColorPreset}
                onClearActiveLut={onClearActiveLut}
                onImportCubeFile={onImportCubeFile}
                onResetAdjustments={onResetAdjustments}
              />
            )}

            {/* 2b. MASKING (Create New Mask 2x4 Grid, Active Masks, Ops & Per-Mask Sliders) */}
            {activeTab === 'masking' && (
              <MaskingPanel
                targetLayer={targetImageLayer}
                selectedMaskId={selectedMaskId}
                showMaskOverlay={showMaskOverlay}
                maskBrushRadius={maskBrushRadius}
                maskColorPickActive={activeTool === 'mask-color-picker'}
                onSelectMask={onSelectMask}
                onToggleMaskOverlay={onToggleMaskOverlay}
                onCreateMask={onCreateMask}
                onUpdateMask={onUpdateMask}
                onUpdateMaskAdjustment={onUpdateMaskAdjustment}
                onResetMaskAdjustments={onResetMaskAdjustments}
                onDeleteMask={onDeleteMask}
                onChangeMaskBrushRadius={onChangeMaskBrushRadius}
                onToggleMaskColorPick={onToggleMaskColorPick}
                onBeginEdit={onBeginAdjustment}
              />
            )}

            {/* 3. FILTERS & EFFECTS (Presets, 3D LUTs & Creative Effects) */}
            {activeTab === 'effects' && (
              <EffectsPanel
                targetLayer={targetImageLayer}
                presets={colorPresets}
                showBefore={showBefore}
                onBeginEdit={onBeginAdjustment}
                onChangeAdjustment={onChangeAdjustment}
                onApplyPreset={onApplyColorPreset}
                onChangeLutIntensity={onChangeLutIntensity}
                onClearActiveLut={onClearActiveLut}
                onImportCubeFile={onImportCubeFile}
                onDeleteCustomPreset={onDeleteCustomPreset}
              />
            )}

            {/* 4. RETOUCH (Brush, Eraser, Spot Heal, Clone Stamp, Magic Wand, Cutout) */}
            {activeTab === 'retouch' && (
              <>
                <div className="photo-drawer-section">
                  <div className="photo-section-label">Retouching Tools</div>
                  <div className="photo-retouch-grid">
                    {(
                      [
                        { id: 'select', label: 'Select', Icon: MousePointer2 },
                        { id: 'spot-heal', label: 'Spot Heal', Icon: Sparkles },
                        { id: 'clone-stamp', label: 'Clone Stamp', Icon: Stamp },
                        { id: 'brush', label: 'Brush', Icon: Brush },
                        { id: 'eraser', label: 'Eraser', Icon: Eraser },
                        { id: 'magic-wand', label: 'Magic Wand', Icon: Wand2 },
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        id={`photo-retouch-tool-${id}`}
                        type="button"
                        className={`photo-shape-tile ${activeTool === id ? 'active' : ''}`}
                        onClick={() => onSelectTool(id)}
                      >
                        <Icon size={17} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(activeTool === 'brush' ||
                  activeTool === 'eraser' ||
                  activeTool === 'spot-heal' ||
                  activeTool === 'clone-stamp') && (
                  <div className="photo-drawer-section">
                    <div className="photo-section-label">Brush Settings</div>
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Size</span>
                        <span className="photo-slider-val mono">{brushSettings.size}px</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={160}
                        value={brushSettings.size}
                        onChange={(e) =>
                          onUpdateBrushSettings({ size: Number(e.target.value) })
                        }
                        className="photo-range"
                      />
                    </div>
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Hardness</span>
                        <span className="photo-slider-val mono">{brushSettings.hardness}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={brushSettings.hardness}
                        onChange={(e) =>
                          onUpdateBrushSettings({ hardness: Number(e.target.value) })
                        }
                        className="photo-range"
                      />
                    </div>
                    {activeTool !== 'spot-heal' && (
                      <div className="photo-slider-row">
                        <div className="photo-slider-head">
                          <span>Opacity</span>
                          <span className="photo-slider-val mono">{brushSettings.opacity}%</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={100}
                          value={brushSettings.opacity}
                          onChange={(e) =>
                            onUpdateBrushSettings({ opacity: Number(e.target.value) })
                          }
                          className="photo-range"
                        />
                      </div>
                    )}
                    {activeTool === 'brush' && (
                      <div className="photo-color-row" style={{ marginTop: 6 }}>
                        <span>Brush Color</span>
                        <label className="photo-color-chip">
                          <input
                            type="color"
                            value={brushSettings.color}
                            onChange={(e) =>
                              onUpdateBrushSettings({ color: e.target.value })
                            }
                          />
                          <span className="mono">{brushSettings.color.toUpperCase()}</span>
                        </label>
                      </div>
                    )}
                    {activeTool === 'clone-stamp' && (
                      <button
                        type="button"
                        className={`photo-prop-btn full ${cloneSourcePickMode ? 'primary' : ''}`}
                        style={{ marginTop: 8 }}
                        onClick={onRequestCloneSourcePick}
                      >
                        <Stamp size={13} />{' '}
                        {cloneSourcePickMode
                          ? 'Click canvas to set source…'
                          : 'Set Clone Source (or Alt+Click)'}
                      </button>
                    )}
                  </div>
                )}

                {activeTool === 'magic-wand' && (
                  <div className="photo-drawer-section">
                    <div className="photo-section-label">Magic Wand Selection</div>
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Tolerance</span>
                        <span className="photo-slider-val mono">{brushSettings.tolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={120}
                        value={brushSettings.tolerance}
                        onChange={(e) =>
                          onUpdateBrushSettings({ tolerance: Number(e.target.value) })
                        }
                        className="photo-range"
                      />
                    </div>
                    <p className="photo-mask-hint" style={{ marginTop: 6 }}>
                      {magicSelection
                        ? `Selected ${magicSelection.pixelCount.toLocaleString()} pixels.`
                        : 'Click any area on the active photo to select matching pixels.'}
                    </p>
                    {magicSelection && (
                      <div className="photo-stack-gap" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="photo-prop-btn primary full"
                          onClick={onDeleteMagicSelection}
                        >
                          <Trash2 size={13} /> Delete Selected Pixels
                        </button>
                        <div className="photo-grid-2">
                          <button
                            type="button"
                            className="photo-prop-btn"
                            onClick={() => onMaskMagicSelection(true)}
                          >
                            Keep Selection
                          </button>
                          <button
                            type="button"
                            className="photo-prop-btn"
                            onClick={() => onMaskMagicSelection(false)}
                          >
                            Mask Out
                          </button>
                        </div>
                        <button
                          type="button"
                          className="photo-prop-btn full"
                          onClick={onClearMagicSelection}
                        >
                          Clear Selection
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* AI Background Remove (BiRefNet-lite / MODNet) + AI Sky Replace (SegFormer-B0) */}
                <AiMaskSkyControls
                  targetImageLayer={targetImageLayer}
                  skyLayer={skyLayer}
                  activeTool={activeTool}
                  brushSettings={brushSettings}
                  bgRemovalStatus={bgRemovalStatus}
                  skyReplaceStatus={skyReplaceStatus}
                  activeAiBackend={activeAiBackend}
                  transparentBackground={transparentBackground}
                  backgroundColor={backgroundColor}
                  backgroundGradient={backgroundGradient}
                  onRemoveBackground={onRemoveBackground}
                  onReplaceSky={onReplaceSky}
                  onUpdateMask={onUpdateLayerMask}
                  onRemoveMask={onRemoveLayerMask}
                  onSelectMaskTool={(tool) => onSelectTool(tool)}
                  onBrushSettingsChange={onUpdateBrushSettings}
                  onReplaceBackdrop={onReplaceBackdrop}
                  onSelectSkyPreset={onSelectSkyPreset}
                  onUploadCustomSky={onUploadCustomSky}
                  onPickR2SkyPhoto={onPickR2SkyPhoto}
                  onUpdateSkyConfig={onUpdateSkyConfig}
                  onRemoveSkyLayer={onRemoveSkyLayer}
                />
              </>
            )}

            {/* 5. TEXT (Single home for 105 Text Presets) */}
            {activeTab === 'text' && (
              <div
                className="photo-drawer-section"
                style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
              >
                <TextPresetsPanel
                  onAddTextBox={onAddTextBox}
                  onSelectPreset={onAddStyledTextPreset}
                  addButtonLabel="Add a text box"
                  surface={theme}
                />
              </div>
            )}

            {/* 6. SHAPES (Vector Shapes & Elements) */}
            {activeTab === 'shapes' && (
              <div className="photo-drawer-section">
                <div className="photo-section-label">Vector Shapes</div>
                <div className="photo-shape-grid">
                  {SHAPE_ITEMS.map(({ kind, label, Icon }) => (
                    <button
                      key={kind}
                      id={`photo-add-shape-${kind}`}
                      type="button"
                      className="photo-shape-tile"
                      onClick={() => onAddShape(kind)}
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 7. FRAMES & BORDERS (Sub-tabs) */}
            {activeTab === 'frames' && (
              <>
                <div className="photo-seg-2" style={{ marginBottom: 10 }}>
                  <button
                    id="photo-frames-subtab"
                    type="button"
                    className={framesSubTab === 'frames' ? 'active' : ''}
                    onClick={() => setFramesSubTab('frames')}
                  >
                    Frames
                  </button>
                  <button
                    id="photo-borders-subtab"
                    type="button"
                    className={framesSubTab === 'borders' ? 'active' : ''}
                    onClick={() => setFramesSubTab('borders')}
                  >
                    Borders
                  </button>
                </div>

                {framesSubTab === 'frames' ? (
                  <div className="photo-drawer-section">
                    <div className="photo-section-label">Photo Mask Frames</div>
                    {!targetImageLayer ? (
                      <p className="photo-mask-hint">
                        Import or select an image layer to clip it into a frame.
                      </p>
                    ) : (
                      <div className="photo-shape-grid">
                        {FRAME_MASK_ITEMS.map((item) => {
                          const active = (targetImageLayer.frameMask ?? 'none') === item.id;
                          return (
                            <button
                              key={item.id}
                              id={`photo-frame-mask-${item.id}`}
                              type="button"
                              className={`photo-shape-tile ${active ? 'active' : ''}`}
                              onClick={() => onApplyFrameMask(item.id)}
                            >
                              <Frame size={16} />
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="photo-drawer-section">
                    <div className="photo-section-label">Canvas Border Style</div>
                    <div className="photo-chip-grid-3">
                      {BORDER_STYLES.map((st) => (
                        <button
                          key={st.id}
                          id={`photo-border-style-${st.id}`}
                          type="button"
                          className={`photo-chip-btn ${activeBorder.style === st.id ? 'active' : ''}`}
                          onClick={() => onUpdateBorder({ style: st.id })}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>

                    {activeBorder.style !== 'none' && (
                      <div className="photo-slider-list" style={{ marginTop: 10 }}>
                        <div className="photo-slider-row">
                          <div className="photo-slider-head">
                            <span>Border Width</span>
                            <span className="photo-slider-val mono">{activeBorder.width}px</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={100}
                            value={activeBorder.width}
                            onChange={(e) =>
                              onUpdateBorder({ width: Number(e.target.value) })
                            }
                            className="photo-range"
                          />
                        </div>
                        <div className="photo-color-row">
                          <span>Color</span>
                          <label className="photo-color-chip">
                            <input
                              type="color"
                              value={activeBorder.color}
                              onChange={(e) => onUpdateBorder({ color: e.target.value })}
                            />
                            <span className="mono">{activeBorder.color.toUpperCase()}</span>
                          </label>
                        </div>
                        {activeBorder.style === 'gradient' && (
                          <div className="photo-color-row">
                            <span>Color 2</span>
                            <label className="photo-color-chip">
                              <input
                                type="color"
                                value={activeBorder.color2}
                                onChange={(e) => onUpdateBorder({ color2: e.target.value })}
                              />
                              <span className="mono">{activeBorder.color2.toUpperCase()}</span>
                            </label>
                          </div>
                        )}
                        <div className="photo-slider-row">
                          <div className="photo-slider-head">
                            <span>Corner Radius</span>
                            <span className="photo-slider-val mono">
                              {activeBorder.cornerRadius}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={160}
                            value={activeBorder.cornerRadius}
                            onChange={(e) =>
                              onUpdateBorder({ cornerRadius: Number(e.target.value) })
                            }
                            className="photo-range"
                          />
                        </div>
                        {activeBorder.style === 'inner' && (
                          <div className="photo-slider-row">
                            <div className="photo-slider-head">
                              <span>Inset Padding</span>
                              <span className="photo-slider-val mono">
                                {activeBorder.padding}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={activeBorder.padding}
                              onChange={(e) =>
                                onUpdateBorder({ padding: Number(e.target.value) })
                              }
                              className="photo-range"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* 8. LAYERS (Full Photoshop/PhotoCraft-style stack) */}
            {activeTab === 'layers' && (
              <>
                <div className="photo-layers-toolbar">
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={onUploadImageClick}
                    title="Add image layer"
                  >
                    <ImageIcon size={12} /> Image
                  </button>
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={() => onAddShape('rounded-rect')}
                    title="Add shape layer"
                  >
                    <Shapes size={12} /> Shape
                  </button>
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={onAddTextBox}
                    title="Add text layer"
                  >
                    <Type size={12} /> Text
                  </button>
                  <button
                    id="photo-add-adjustment-layer-btn"
                    type="button"
                    className="photo-mini-action"
                    onClick={onAddAdjustmentLayer}
                    title="Add Adjustment Layer"
                  >
                    <SlidersHorizontal size={12} /> Adj
                  </button>
                </div>

                {/* Selected layer blend mode & opacity quick bar */}
                {selectedLayer && (
                  <div className="photo-layers-blend-bar">
                    <select
                      className="photo-select"
                      value={selectedLayer.blendMode}
                      aria-label="Layer blend mode"
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, {
                          blendMode: e.target.value as LayerBlendMode,
                        })
                      }
                    >
                      {BLEND_MODES.map((bm) => (
                        <option key={bm.value} value={bm.value}>
                          {bm.label}
                        </option>
                      ))}
                    </select>
                    <div className="photo-slider-row" style={{ marginTop: 6 }}>
                      <div className="photo-slider-head">
                        <span>Opacity</span>
                        <span className="photo-slider-val mono">{selectedLayer.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedLayer.opacity}
                        onPointerDown={onBeginAdjustment}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { opacity: Number(e.target.value) },
                            false,
                          )
                        }
                        className="photo-range"
                      />
                    </div>
                    <div className="photo-grid-3" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className={`photo-mini-action ${selectedLayer.clippedToBelow ? 'active' : ''}`}
                        onClick={() => onToggleClippingMask(selectedLayer.id)}
                        title="Create / Release Clipping Mask"
                      >
                        Clip
                      </button>
                      <button
                        type="button"
                        className="photo-mini-action"
                        onClick={() => onMergeDown(selectedLayer.id)}
                        title="Merge Down"
                      >
                        <Merge size={11} /> Merge
                      </button>
                      <button
                        type="button"
                        className="photo-mini-action"
                        onClick={onFlattenLayers}
                        title="Flatten all layers"
                      >
                        Flatten
                      </button>
                    </div>
                  </div>
                )}

                {topDownLayers.length === 0 ? (
                  <div className="photo-empty-state">
                    <Layers size={18} />
                    <strong>No layers yet</strong>
                    <span>Add an image, shape, text, or adjustment layer.</span>
                  </div>
                ) : (
                  <div className="photo-layer-stack" role="list" data-testid="photo-layer-stack">
                    {topDownLayers.map((layer, visualIdx) => {
                      const bottomIdx = layers.length - 1 - visualIdx;
                      const isSelected = layer.id === selectedLayerId;
                      const isDragOver = dragOverBottomIdx === bottomIdx;
                      return (
                        <div
                          key={layer.id}
                          role="listitem"
                          data-layer-id={layer.id}
                          draggable={renamingId !== layer.id}
                          onDragStart={() => setDragFromBottomIdx(bottomIdx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverBottomIdx !== bottomIdx) {
                              setDragOverBottomIdx(bottomIdx);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverBottomIdx === bottomIdx) setDragOverBottomIdx(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (
                              dragFromBottomIdx !== null &&
                              dragFromBottomIdx !== bottomIdx
                            ) {
                              onReorderLayers(dragFromBottomIdx, bottomIdx);
                            }
                            setDragFromBottomIdx(null);
                            setDragOverBottomIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragFromBottomIdx(null);
                            setDragOverBottomIdx(null);
                          }}
                          onClick={() => onSelectLayer(layer.id)}
                          className={`photo-layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'is-hidden' : ''} ${layer.locked ? 'is-locked' : ''} ${isDragOver ? 'drag-over' : ''}`}
                        >
                          <div className="photo-layer-top">
                            <span className="photo-layer-grip" title="Drag to reorder z-index">
                              <GripVertical size={12} />
                            </span>

                            <span className={`photo-layer-badge kind-${layer.kind}`}>
                              {layer.kind === 'image' && <ImageIcon size={12} />}
                              {layer.kind === 'text' && <Type size={12} />}
                              {layer.kind === 'shape' && <Shapes size={12} />}
                              {layer.kind === 'adjustment' && <SlidersHorizontal size={12} />}
                            </span>

                            <div
                              className="photo-layer-info"
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                setRenamingId(layer.id);
                                setRenameDraft(layer.name);
                              }}
                            >
                              {renamingId === layer.id ? (
                                <input
                                  autoFocus
                                  className="photo-layer-rename-input"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onBlur={() => {
                                    const clean = renameDraft.trim();
                                    if (clean) onRenameLayer(layer.id, clean);
                                    setRenamingId(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const clean = renameDraft.trim();
                                      if (clean) onRenameLayer(layer.id, clean);
                                      setRenamingId(null);
                                    } else if (e.key === 'Escape') {
                                      setRenamingId(null);
                                    }
                                  }}
                                />
                              ) : (
                                <span className="photo-layer-name" title={layer.name}>
                                  {layer.clippedToBelow ? '↳ ' : ''}
                                  {layer.name}
                                </span>
                              )}
                            </div>

                            <div
                              className="photo-layer-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className={`photo-row-btn ${!layer.visible ? 'is-off' : ''}`}
                                onClick={() => onToggleVisibility(layer.id)}
                                title={layer.visible ? 'Hide layer' : 'Show layer'}
                                aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                              >
                                {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                              </button>
                              <button
                                type="button"
                                className={`photo-row-btn ${layer.locked ? 'is-active' : ''}`}
                                onClick={() => onToggleLock(layer.id)}
                                title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                                aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
                              >
                                {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                              </button>
                            </div>
                          </div>

                          <div
                            className="photo-layer-bottom"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="photo-layer-sub mono">
                              z{bottomIdx + 1} · {layer.opacity}% · {layer.blendMode}
                            </span>
                            <div className="photo-layer-actions">
                              <button
                                type="button"
                                className="photo-row-btn"
                                disabled={bottomIdx === layers.length - 1}
                                onClick={() => onMoveLayerStep(layer.id, 1)}
                                title="Move layer up"
                                aria-label="Move layer up"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn"
                                disabled={bottomIdx === 0}
                                onClick={() => onMoveLayerStep(layer.id, -1)}
                                title="Move layer down"
                                aria-label="Move layer down"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn"
                                onClick={() => onDuplicateLayer(layer.id)}
                                title="Duplicate layer"
                                aria-label="Duplicate layer"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn danger"
                                onClick={() => onDeleteLayer(layer.id)}
                                title="Delete layer"
                                aria-label="Delete layer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
