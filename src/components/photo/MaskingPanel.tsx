import {
  AlignJustify,
  Brush,
  Circle,
  CloudSun,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Pipette,
  RotateCcw,
  Sliders,
  Trash2,
  User,
} from 'lucide-react';
import {
  DEFAULT_LOCAL_MASK_ADJUSTMENTS,
  type ImageLayer,
  type LocalMaskAdjustments,
  type LocalMaskKind,
  type PhotoLocalMask,
} from './types';

interface MaskingPanelProps {
  targetLayer: ImageLayer | null;
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  maskBrushRadius: number;
  maskColorPickActive: boolean;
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
  onOpenLayersTab: () => void;
  onBeginEdit: () => void;
}

const CREATE_MASK_BUTTONS: {
  kind: LocalMaskKind;
  label: string;
  Icon: typeof User;
}[] = [
  { kind: 'subject', label: 'Subject', Icon: User },
  { kind: 'sky', label: 'Sky', Icon: CloudSun },
  { kind: 'background', label: 'Background', Icon: Layers },
  { kind: 'brush', label: 'Brush', Icon: Brush },
  { kind: 'linear', label: 'Linear', Icon: AlignJustify },
  { kind: 'radial', label: 'Radial', Icon: Circle },
  { kind: 'luminance', label: 'Luminance', Icon: Sliders },
  { kind: 'color', label: 'Color', Icon: Pipette },
];

interface MaskSliderSpec {
  key: keyof LocalMaskAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  gradientClass?: string;
}

const MASK_SLIDERS: MaskSliderSpec[] = [
  { key: 'temperature', label: 'Temp', min: -100, max: 100, gradientClass: 'lr-track-temp' },
  { key: 'tint', label: 'Tint', min: -100, max: 100, gradientClass: 'lr-track-tint' },
  { key: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.05 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
  { key: 'texture', label: 'Texture', min: -100, max: 100 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
  { key: 'hue', label: 'Hue', min: -180, max: 180, gradientClass: 'lr-track-hue' },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100, gradientClass: 'lr-track-saturation' },
  { key: 'sharpness', label: 'Sharpness', min: 0, max: 100 },
];

function getMaskKindIcon(kind: LocalMaskKind) {
  const found = CREATE_MASK_BUTTONS.find((b) => b.kind === kind);
  return found ? found.Icon : Circle;
}

function getMaskKindTitle(kind: LocalMaskKind): string {
  switch (kind) {
    case 'radial':
      return 'Radial Gradient';
    case 'linear':
      return 'Linear Gradient';
    case 'luminance':
      return 'Luminance Range';
    case 'color':
      return 'Color Range';
    case 'subject':
      return 'Select Subject';
    case 'sky':
      return 'Select Sky';
    case 'background':
      return 'Select Background';
    case 'object':
      return 'Select Object';
    case 'face':
      return 'Face';
    case 'eyes':
      return 'Eyes';
    case 'skin-body':
      return 'Skin / Body';
    case 'hair':
      return 'Hair';
    case 'clothes':
      return 'Clothes';
    case 'brush':
      return 'Brush Mask';
  }
}

export function MaskingPanel({
  targetLayer,
  selectedMaskId,
  showMaskOverlay,
  maskBrushRadius,
  maskColorPickActive,
  onToggleMaskOverlay,
  onCreateMask,
  onUpdateMask,
  onUpdateMaskAdjustment,
  onResetMaskAdjustments,
  onDeleteMask,
  onChangeMaskBrushRadius,
  onToggleMaskColorPick,
  onOpenLayersTab,
  onBeginEdit,
}: MaskingPanelProps) {
  if (!targetLayer) {
    return (
      <div className="photo-empty-state">
        <ImageIcon size={20} />
        <strong>No Image Layer</strong>
        <span>Import or open a photo to create non-destructive local masks.</span>
      </div>
    );
  }

  const masks = targetLayer.localMasks ?? [];
  const activeMask = masks.find((m) => m.id === selectedMaskId) ?? masks[0] ?? null;

  return (
    <div className="lr-masking-panel" data-testid="photo-masking-panel">
      {/* Create New Mask 2x4 Grid */}
      <div className="lr-mask-section">
        <div className="lr-mask-list-header">
          <span className="lr-mask-heading">Create New Mask</span>
          <button
            id="photo-mask-overlay-toggle"
            type="button"
            className={`photo-icon-mini ${showMaskOverlay ? 'active' : ''}`}
            aria-pressed={showMaskOverlay}
            onClick={onToggleMaskOverlay}
            title={showMaskOverlay ? 'Hide red rubylith mask overlay' : 'Show red rubylith mask overlay'}
          >
            {showMaskOverlay ? <Eye size={12} /> : <EyeOff size={12} />}
          </button>
        </div>
        <div className="lr-mask-create-grid" data-testid="photo-mask-create-grid">
          {CREATE_MASK_BUTTONS.map(({ kind, label, Icon }) => (
            <button
              key={kind}
              id={`photo-mask-create-${kind}`}
              type="button"
              className="lr-mask-create-tile"
              onClick={() => onCreateMask(kind)}
              title={`Create ${getMaskKindTitle(kind)}`}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          id="photo-mask-open-layers-btn"
          type="button"
          className="lr-mask-layers-link"
          onClick={onOpenLayersTab}
        >
          <Layers size={12} />
          <span>
            {masks.length === 0
              ? 'New masks are added to the Layers panel'
              : `Manage ${masks.length} mask ${masks.length === 1 ? 'layer' : 'layers'} in Layers`}
          </span>
        </button>
      </div>

      {/* Selected Mask Operations & Per-Mask Sliders */}
      {activeMask && (
        <>
          <div className="lr-mask-section">
            <div className="lr-mask-active-subhead">
              {(() => {
                const ActiveIcon = getMaskKindIcon(activeMask.kind);
                return <ActiveIcon size={13} />;
              })()}
              <span>{activeMask.name}</span>
              <button
                type="button"
                className="photo-icon-mini"
                style={{ marginLeft: 'auto', width: 20, height: 20 }}
                title="Reset mask sliders"
                onClick={() => onResetMaskAdjustments(activeMask.id)}
              >
                <RotateCcw size={10} />
              </button>
            </div>

            {/* Mask Operations Row: Add | Subtract | Invert | Delete */}
            <div className="lr-mask-ops-row">
              <button
                id="photo-mask-op-add"
                type="button"
                className={`lr-pill-btn ${activeMask.mode === 'add' ? 'active' : ''}`}
                onClick={() => onUpdateMask(activeMask.id, { mode: 'add' }, true)}
              >
                Add
              </button>
              <button
                id="photo-mask-op-subtract"
                type="button"
                className={`lr-pill-btn ${activeMask.mode === 'subtract' ? 'active' : ''}`}
                onClick={() => onUpdateMask(activeMask.id, { mode: 'subtract' }, true)}
              >
                Subtract
              </button>
              <button
                id="photo-mask-op-invert"
                type="button"
                className={`lr-pill-btn ${activeMask.inverted ? 'active' : ''}`}
                onClick={() =>
                  onUpdateMask(activeMask.id, { inverted: !activeMask.inverted }, true)
                }
              >
                Invert
              </button>
              <button
                id="photo-mask-op-delete"
                type="button"
                className="photo-icon-mini danger"
                onClick={() => onDeleteMask(activeMask.id)}
                title="Delete active mask"
                aria-label="Delete active mask"
              >
                <Trash2 size={12} />
              </button>
            </div>

            {/* Geometry / Range Controls */}
            {(activeMask.kind === 'radial' || activeMask.kind === 'linear') && (
              <div className="photo-slider-row lr-slider-row" style={{ marginTop: 4 }}>
                <div className="photo-slider-head">
                  <span>Feather</span>
                  <span className="photo-slider-val mono">{activeMask.feather}</span>
                </div>
                <input
                  id="photo-mask-feather"
                  type="range"
                  min={0}
                  max={100}
                  value={activeMask.feather}
                  onPointerDown={onBeginEdit}
                  onChange={(e) =>
                    onUpdateMask(activeMask.id, { feather: Number(e.target.value) }, false)
                  }
                  className="photo-range lr-slider"
                />
              </div>
            )}

            {activeMask.kind === 'luminance' && (
              <div className="photo-slider-list" style={{ marginTop: 4 }}>
                <div className="photo-slider-row lr-slider-row">
                  <div className="photo-slider-head">
                    <span>Luminance Min</span>
                    <span className="photo-slider-val mono">{activeMask.lumaMin}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={activeMask.lumaMin}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateMask(
                        activeMask.id,
                        { lumaMin: Math.min(Number(e.target.value), activeMask.lumaMax - 5) },
                        false,
                      )
                    }
                    className="photo-range lr-slider"
                  />
                </div>
                <div className="photo-slider-row lr-slider-row">
                  <div className="photo-slider-head">
                    <span>Luminance Max</span>
                    <span className="photo-slider-val mono">{activeMask.lumaMax}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={activeMask.lumaMax}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateMask(
                        activeMask.id,
                        { lumaMax: Math.max(Number(e.target.value), activeMask.lumaMin + 5) },
                        false,
                      )
                    }
                    className="photo-range lr-slider"
                  />
                </div>
              </div>
            )}

            {activeMask.kind === 'color' && (
              <div className="photo-slider-list" style={{ marginTop: 4 }}>
                <div className="lr-mask-color-row">
                  <span
                    className="lr-mask-color-swatch"
                    style={{
                      backgroundColor: `rgb(${Math.round(activeMask.targetColor[0] * 255)}, ${Math.round(activeMask.targetColor[1] * 255)}, ${Math.round(activeMask.targetColor[2] * 255)})`,
                    }}
                  />
                  <button
                    id="photo-mask-color-pick-btn"
                    type="button"
                    className={`lr-pill-btn ${maskColorPickActive ? 'active' : ''}`}
                    onClick={onToggleMaskColorPick}
                  >
                    <Pipette size={11} />
                    <span>{maskColorPickActive ? 'Click Photo…' : 'Sample Color'}</span>
                  </button>
                </div>
                <div className="photo-slider-row lr-slider-row">
                  <div className="photo-slider-head">
                    <span>Color Range</span>
                    <span className="photo-slider-val mono">{activeMask.colorRange}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={activeMask.colorRange}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateMask(activeMask.id, { colorRange: Number(e.target.value) }, false)
                    }
                    className="photo-range lr-slider"
                  />
                </div>
              </div>
            )}

            {activeMask.kind === 'brush' && (
              <div className="photo-slider-list" style={{ marginTop: 4 }}>
                <div className="lr-hint-pill">
                  Drag directly on the photo to paint this mask ({activeMask.strokes?.length ?? 0} dabs).
                </div>
                <div className="photo-slider-row lr-slider-row">
                  <div className="photo-slider-head">
                    <span>Brush Size</span>
                    <span className="photo-slider-val mono">{Math.round(maskBrushRadius * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    value={Math.round(maskBrushRadius * 100)}
                    onChange={(e) => onChangeMaskBrushRadius(Number(e.target.value) / 100)}
                    className="photo-range lr-slider"
                  />
                </div>
                {(activeMask.strokes?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    className="lr-pill-btn"
                    onClick={() => onUpdateMask(activeMask.id, { strokes: [] }, true)}
                  >
                    Clear Brush Strokes
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Per-Mask Adjustment Sliders */}
          <div className="lr-mask-section" data-testid="photo-mask-sliders">
            <div className="photo-slider-list">
              {MASK_SLIDERS.map((spec) => {
                const val =
                  activeMask.adjustments[spec.key] ?? DEFAULT_LOCAL_MASK_ADJUSTMENTS[spec.key];
                const isModified = Math.abs(val) > 0.001;
                const displayVal =
                  spec.step && spec.step < 1
                    ? val > 0
                      ? `+${val.toFixed(2)}`
                      : val.toFixed(2)
                    : val > 0 && spec.min < 0
                      ? `+${val}`
                      : String(val);

                return (
                  <div key={spec.key} className="photo-slider-row lr-slider-row">
                    <div className="photo-slider-head">
                      <span>{spec.label}</span>
                      <button
                        type="button"
                        className={`photo-slider-val mono ${isModified ? 'modified' : ''}`}
                        title="Click to reset"
                        onClick={() => {
                          onBeginEdit();
                          onUpdateMaskAdjustment(activeMask.id, spec.key, 0);
                        }}
                      >
                        {displayVal}
                      </button>
                    </div>
                    <input
                      id={`photo-mask-adj-${spec.key}`}
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={spec.step ?? 1}
                      value={val}
                      onPointerDown={onBeginEdit}
                      onChange={(e) =>
                        onUpdateMaskAdjustment(activeMask.id, spec.key, Number(e.target.value))
                      }
                      className={`photo-range lr-slider ${spec.gradientClass ?? ''}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
