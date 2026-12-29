import {
  ArrowDownToLine,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Trash2,
  Group,
  Ungroup,
} from 'lucide-react';
import {
  BACKGROUND_SWATCHES,
  STROKE_SWATCHES,
  type BoardFillStyle,
  type BoardRoundness,
  type BoardStrokeStyle,
  type BoardStyleState,
  type BoardToolId,
} from './boardTypes';

interface BoardPropertiesPanelProps {
  visible: boolean;
  activeTool: BoardToolId;
  selectedCount: number;
  hasSelectedText: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  styleState: BoardStyleState;
  onUpdateStyle: (patch: Partial<BoardStyleState>) => void;
  onLayerOrder: (action: 'sendToBack' | 'sendBackward' | 'bringForward' | 'bringToFront') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
}

const FONT_FAMILIES = [
  { id: 5, label: 'Hand', sample: 'Aa', title: 'Hand-drawn (Excalifont)' },
  { id: 6, label: 'Sans', sample: 'Aa', title: 'Clean Sans (Nunito)' },
  { id: 8, label: 'Mono', sample: 'Aa', title: 'Monospace (Comic Shanns / Code)' },
];

const FONT_SIZES = [
  { value: 16, label: 'S' },
  { value: 20, label: 'M' },
  { value: 28, label: 'L' },
  { value: 36, label: 'XL' },
];

export function BoardPropertiesPanel({
  visible,
  activeTool,
  selectedCount,
  hasSelectedText,
  canGroup,
  canUngroup,
  styleState,
  onUpdateStyle,
  onLayerOrder,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}: BoardPropertiesPanelProps) {
  if (!visible) return null;

  const showFill =
    activeTool === 'rectangle' ||
    activeTool === 'diamond' ||
    activeTool === 'ellipse' ||
    selectedCount > 0;

  const showEdges =
    activeTool === 'rectangle' ||
    activeTool === 'diamond' ||
    activeTool === 'arrow' ||
    activeTool === 'line' ||
    selectedCount > 0;

  const showTextControls = activeTool === 'text' || hasSelectedText;

  const normalizeHex = (color: string, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;

  return (
    <aside
      id="board-properties-panel"
      className="ex-props-card"
      aria-label="Element properties"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Stroke Color */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke</div>
        <div className="ex-swatch-row">
          {STROKE_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`ex-swatch ${
                styleState.strokeColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''
              }`}
              style={{ backgroundColor: hex }}
              onClick={() => onUpdateStyle({ strokeColor: hex })}
              title={`Stroke ${hex}`}
              aria-label={`Stroke color ${hex}`}
            />
          ))}
          <div className="ex-swatch-divider" />
          <label className="ex-color-picker-btn" title="Custom stroke hex color">
            <span
              className="ex-color-picker-preview"
              style={{ backgroundColor: normalizeHex(styleState.strokeColor, '#1e1e1e') }}
            />
            <input
              id="board-prop-stroke-hex"
              type="color"
              value={normalizeHex(styleState.strokeColor, '#1e1e1e')}
              onChange={(e) => onUpdateStyle({ strokeColor: e.target.value })}
              aria-label="Custom stroke color"
            />
          </label>
        </div>
      </div>

      {/* Background Fill */}
      {showFill && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Background</div>
          <div className="ex-swatch-row">
            {BACKGROUND_SWATCHES.map((hex) => {
              const isTransparent = hex === 'transparent';
              const isSelected =
                styleState.backgroundColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  className={`ex-swatch ${isTransparent ? 'transparent' : ''} ${
                    isSelected ? 'active' : ''
                  }`}
                  style={isTransparent ? undefined : { backgroundColor: hex }}
                  onClick={() => onUpdateStyle({ backgroundColor: hex })}
                  title={isTransparent ? 'Transparent fill' : `Background ${hex}`}
                  aria-label={isTransparent ? 'Transparent background' : `Background color ${hex}`}
                />
              );
            })}
            <div className="ex-swatch-divider" />
            <label className="ex-color-picker-btn" title="Custom background hex color">
              <span
                className={`ex-color-picker-preview ${
                  styleState.backgroundColor === 'transparent' ? 'transparent' : ''
                }`}
                style={
                  styleState.backgroundColor === 'transparent'
                    ? undefined
                    : { backgroundColor: normalizeHex(styleState.backgroundColor, '#a5d8ff') }
                }
              />
              <input
                id="board-prop-bg-hex"
                type="color"
                value={normalizeHex(styleState.backgroundColor, '#a5d8ff')}
                onChange={(e) => onUpdateStyle({ backgroundColor: e.target.value })}
                aria-label="Custom background color"
              />
            </label>
          </div>
        </div>
      )}

      {/* Fill Style */}
      {showFill && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Fill</div>
          <div className="ex-toggle-row">
            {(
              [
                ['hachure', 'Hachure'],
                ['cross-hatch', 'Cross-hatch'],
                ['solid', 'Solid'],
              ] as [BoardFillStyle, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`ex-opt-btn ${styleState.fillStyle === val ? 'active' : ''}`}
                onClick={() => onUpdateStyle({ fillStyle: val })}
                title={label}
                aria-label={`Fill style: ${label}`}
                aria-pressed={styleState.fillStyle === val}
              >
                {val === 'hachure' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M4 11L11 4M7 12L12 7M4 7L7 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                )}
                {val === 'cross-hatch' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M4 11L11 4M5 4L12 11M4 7L9 12" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                  </svg>
                )}
                {val === 'solid' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Stroke Width */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke width</div>
        <div className="ex-toggle-row">
          {(
            [
              [1, 'Thin', 1.5],
              [2, 'Bold', 2.8],
              [4, 'Extra bold', 4.5],
            ] as const
          ).map(([val, label, h]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.strokeWidth === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ strokeWidth: val })}
              title={label}
              aria-label={`Stroke width: ${label}`}
              aria-pressed={styleState.strokeWidth === val}
            >
              <span
                className="ex-stroke-bar"
                style={{ height: `${h}px` }}
              />
            </button>
          ))}
        </div>
      </div>

      {/* Stroke Style */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke style</div>
        <div className="ex-toggle-row">
          {(
            [
              ['solid', 'Solid'],
              ['dashed', 'Dashed'],
              ['dotted', 'Dotted'],
            ] as [BoardStrokeStyle, string][]
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.strokeStyle === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ strokeStyle: val })}
              title={label}
              aria-label={`Stroke style: ${label}`}
              aria-pressed={styleState.strokeStyle === val}
            >
              {val === 'solid' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="1" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              )}
              {val === 'dashed' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="1" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
                </svg>
              )}
              {val === 'dotted' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="2" y1="5" x2="16" y2="5" stroke="currentColor" strokeWidth="2.2" strokeDasharray="1 3.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Sloppiness / Roughness */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Sloppiness</div>
        <div className="ex-toggle-row">
          {(
            [
              [0, 'Architect'],
              [1, 'Artist'],
              [2, 'Cartoonist'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.roughness === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ roughness: val })}
              title={label}
              aria-label={`Sloppiness: ${label}`}
              aria-pressed={styleState.roughness === val}
            >
              {val === 0 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 6H17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              )}
              {val === 1 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 7C4 4.5 7 8 10 5.5C13 3.5 15 6.5 17 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
              {val === 2 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 8C3.5 2.5 6 10 9 4.5C12 1.5 14.5 10 17 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Edges */}
      {showEdges && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Edges</div>
          <div className="ex-toggle-row">
            {(
              [
                ['sharp', 'Sharp'],
                ['round', 'Rounded'],
              ] as [BoardRoundness, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`ex-opt-btn ${styleState.roundness === val ? 'active' : ''}`}
                onClick={() => onUpdateStyle({ roundness: val })}
                title={label}
                aria-label={`Edges: ${label}`}
                aria-pressed={styleState.roundness === val}
              >
                {val === 'sharp' ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M3 13V4H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M3 13V7.5C3 5.01 5.01 3 7.5 3H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Typography (Text tool or text selected) */}
      {showTextControls && (
        <>
          <div className="ex-prop-section">
            <div className="ex-prop-label">Font family</div>
            <div className="ex-toggle-row">
              {FONT_FAMILIES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`ex-opt-btn text-opt ${styleState.fontFamily === f.id ? 'active' : ''}`}
                  onClick={() => onUpdateStyle({ fontFamily: f.id })}
                  title={f.title}
                  aria-pressed={styleState.fontFamily === f.id}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ex-prop-section">
            <div className="ex-prop-label">Font size</div>
            <div className="ex-toggle-row">
              {FONT_SIZES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className={`ex-opt-btn text-opt ${
                    Math.abs(styleState.fontSize - s.value) <= 2 ? 'active' : ''
                  }`}
                  onClick={() => onUpdateStyle({ fontSize: s.value })}
                  title={`Font size ${s.label} (${s.value}px)`}
                  aria-pressed={Math.abs(styleState.fontSize - s.value) <= 2}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Opacity */}
      <div className="ex-prop-section">
        <div className="ex-prop-label-row">
          <span className="ex-prop-label">Opacity</span>
          <span className="ex-prop-value">{styleState.opacity}%</span>
        </div>
        <input
          id="board-prop-opacity"
          type="range"
          min={0}
          max={100}
          step={5}
          value={styleState.opacity}
          onChange={(e) => onUpdateStyle({ opacity: Number(e.target.value) })}
          className="ex-opacity-slider"
          aria-label="Opacity"
        />
      </div>

      {/* Layers & Actions (only when elements are selected) */}
      {selectedCount > 0 && (
        <>
          <div className="ex-prop-section">
            <div className="ex-prop-label">Layers</div>
            <div className="ex-toggle-row four-col">
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('sendToBack')}
                title="Send to back (Ctrl+Shift+[)"
                aria-label="Send to back"
              >
                <ArrowDownToLine size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('sendBackward')}
                title="Send backward (Ctrl+[)"
                aria-label="Send backward"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('bringForward')}
                title="Bring forward (Ctrl+])"
                aria-label="Bring forward"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('bringToFront')}
                title="Bring to front (Ctrl+Shift+])"
                aria-label="Bring to front"
              >
                <ArrowUpToLine size={14} />
              </button>
            </div>
          </div>

          <div className="ex-prop-section">
            <div className="ex-prop-label">Actions</div>
            <div className="ex-toggle-row four-col">
              <button
                id="board-prop-duplicate-btn"
                type="button"
                className="ex-opt-btn"
                onClick={onDuplicate}
                title="Duplicate (Ctrl+D)"
                aria-label="Duplicate selection"
              >
                <Copy size={14} />
              </button>
              {canGroup && (
                <button
                  type="button"
                  className="ex-opt-btn"
                  onClick={onGroup}
                  title="Group selection (Ctrl+G)"
                  aria-label="Group selection"
                >
                  <Group size={14} />
                </button>
              )}
              {canUngroup && (
                <button
                  type="button"
                  className="ex-opt-btn"
                  onClick={onUngroup}
                  title="Ungroup (Ctrl+Shift+G)"
                  aria-label="Ungroup selection"
                >
                  <Ungroup size={14} />
                </button>
              )}
              <button
                id="board-prop-delete-btn"
                type="button"
                className="ex-opt-btn danger"
                onClick={onDelete}
                title="Delete (Backspace / Delete)"
                aria-label="Delete selection"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
