import { X } from 'lucide-react';

interface BoardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const TOOL_SHORTCUTS = [
  ['Hand (Pan)', '1 or Space + Drag'],
  ['Selection', '2 or V'],
  ['Rectangle', '3 or R'],
  ['Diamond', '4 or D'],
  ['Ellipse', '5 or O'],
  ['Arrow (magnetic bind)', '6 or A'],
  ['Line', '7 or L'],
  ['Draw / Brush Library', '8 or P'],
  ['Text', '9 or T'],
  ['Insert Image', '0'],
  ['Eraser', 'E'],
  ['Frame (Slide)', 'Shift + F'],
  ['Lock active tool', 'Q'],
];

const CANVAS_SHORTCUTS = [
  ['Full Screen', 'F / Esc'],
  ['Zoom in / out', 'Ctrl + Wheel or +/-'],
  ['Reset zoom to 100%', 'Ctrl + 0'],
  ['Undo / Redo', 'Ctrl + Z / Ctrl + Shift + Z'],
  ['Duplicate selection', 'Ctrl + D'],
  ['Group / Ungroup', 'Ctrl + G / Ctrl + Shift + G'],
  ['Copy / Paste', 'Ctrl + C / Ctrl + V'],
  ['Delete selection', 'Backspace / Delete'],
  ['Toggle Grid', "Ctrl + '"],
  ['Toggle Help', '?'],
];

export function BoardShortcutsModal({ open, onClose }: BoardShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="ex-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        id="board-shortcuts-modal"
        className="ex-shortcuts-modal"
        role="dialog"
        aria-label="Keyboard Shortcuts"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ex-modal-head">
          <h2>Keyboard Shortcuts</h2>
          <button
            type="button"
            className="ex-icon-sm"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ex-shortcuts-grid">
          <div>
            <h3>Tools</h3>
            <ul className="ex-shortcut-list">
              {TOOL_SHORTCUTS.map(([label, keys]) => (
                <li key={label}>
                  <span>{label}</span>
                  <kbd>{keys}</kbd>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Canvas &amp; Editing</h3>
            <ul className="ex-shortcut-list">
              {CANVAS_SHORTCUTS.map(([label, keys]) => (
                <li key={label}>
                  <span>{label}</span>
                  <kbd>{keys}</kbd>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
