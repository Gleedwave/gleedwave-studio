import {
  MousePointer2,
  Crop,
  Brush,
  Eraser,
  Type,
  Shapes,
  Pipette,
  Hand,
  ZoomIn,
  ArrowLeftRight,
} from 'lucide-react';
import type { PhotoTool } from './types';

interface ToolsRailProps {
  activeTool: PhotoTool;
  onSelectTool: (tool: PhotoTool) => void;
  foregroundColor: string;
  backgroundColor: string;
  onForegroundChange: (color: string) => void;
  onBackgroundChange: (color: string) => void;
  onSwapColors: () => void;
}

const TOOL_ITEMS: {
  id: PhotoTool;
  label: string;
  shortcut: string;
  icon: typeof MousePointer2;
}[] = [
  { id: 'select', label: 'Select / Move', shortcut: 'V', icon: MousePointer2 },
  { id: 'crop', label: 'Crop & Straighten', shortcut: 'C', icon: Crop },
  { id: 'brush', label: 'Brush', shortcut: 'B', icon: Brush },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: Eraser },
  { id: 'text', label: 'Text', shortcut: 'T', icon: Type },
  { id: 'shape', label: 'Shape', shortcut: 'U', icon: Shapes },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', icon: Pipette },
  { id: 'hand', label: 'Hand / Pan', shortcut: 'H', icon: Hand },
  { id: 'zoom', label: 'Zoom', shortcut: 'Z', icon: ZoomIn },
];

export function ToolsRail({
  activeTool,
  onSelectTool,
  foregroundColor,
  backgroundColor,
  onForegroundChange,
  onBackgroundChange,
  onSwapColors,
}: ToolsRailProps) {
  return (
    <aside className="photo-tools-rail" aria-label="Photo editor tools">
      <div className="photo-tools-group">
        {TOOL_ITEMS.map(({ id, label, shortcut, icon: Icon }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              id={`photo-tool-${id}`}
              type="button"
              className={`photo-tool-btn ${active ? 'active' : ''}`}
              onClick={() => onSelectTool(id)}
              title={`${label} (${shortcut})`}
              aria-label={`${label} (${shortcut})`}
              aria-pressed={active}
            >
              <Icon size={17} strokeWidth={active ? 2.2 : 1.85} />
              <span className="photo-tool-kbd">{shortcut}</span>
            </button>
          );
        })}
      </div>

      <div className="photo-tools-spacer" />

      <div className="photo-color-well" title="Foreground / Background Colors">
        <div className="photo-swatch-stack">
          <label className="photo-swatch bg-swatch" title={`Background: ${backgroundColor}`}>
            <input
              type="color"
              value={backgroundColor}
              onChange={(e) => onBackgroundChange(e.target.value)}
              aria-label="Background color"
            />
            <span style={{ background: backgroundColor }} />
          </label>
          <label className="photo-swatch fg-swatch" title={`Foreground: ${foregroundColor}`}>
            <input
              type="color"
              value={foregroundColor}
              onChange={(e) => onForegroundChange(e.target.value)}
              aria-label="Foreground color"
            />
            <span style={{ background: foregroundColor }} />
          </label>
        </div>
        <button
          type="button"
          className="photo-swap-btn"
          onClick={onSwapColors}
          title="Swap Colors (X)"
          aria-label="Swap foreground and background colors"
        >
          <ArrowLeftRight size={11} />
        </button>
      </div>
    </aside>
  );
}
