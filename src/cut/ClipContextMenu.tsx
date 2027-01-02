import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { RESOLVE_CLIP_COLORS } from './cutDragDrop';
import type { TrackId } from './types';

export interface ClipContextMenuTarget {
  x: number;
  y: number;
  clipId: string;
  storageTrack: TrackId;
  displayTrack: string;
  clipKind: 'video' | 'audio';
  clipName: string;
  hasAudio: boolean;
  isEnabled: boolean;
  isLinked: boolean;
  canLink: boolean;
  canCompound: boolean;
  hasAttributesToRemove: boolean;
  currentColor?: string;
}

export interface ClipContextMenuProps {
  target: ClipContextMenuTarget | null;
  onClose: () => void;
  onNewCompoundClip: () => void;
  onCopy: () => void;
  onRemoveAttributes: () => void;
  onCut: () => void;
  onRippleCut: () => void;
  onDeleteSelected: () => void;
  onRippleDelete: () => void;
  onToggleEnableClip: () => void;
  onChangeDuration: () => void;
  onChangeSpeed: () => void;
  onOpenRetimeControls: () => void;
  onNormalizeAudio: () => void;
  onOpenVoiceCleanup: () => void;
  onSetClipColor: (hex: string | undefined) => void;
  onFindInMediaPool: () => void;
  onOpenClipAttributes: () => void;
  onToggleLinkClips: () => void;
}

const isMacPlatform =
  typeof navigator !== 'undefined' &&
  /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

const SC = {
  copy: isMacPlatform ? '⌘C' : 'Ctrl+C',
  cut: isMacPlatform ? '⌘X' : 'Ctrl+X',
  rippleCut: isMacPlatform ? '⇧⌘X' : 'Ctrl+Shift+X',
  del: isMacPlatform ? '⌫' : 'Del',
  rippleDel: isMacPlatform ? '⇧⌫' : 'Shift+Del',
  enable: 'D',
  duration: isMacPlatform ? '⌘D' : 'Ctrl+D',
  retime: isMacPlatform ? '⌘R' : 'Ctrl+R',
  findPool: isMacPlatform ? '⌥F' : 'Alt+F',
  link: isMacPlatform ? '⌥⌘L' : 'Alt+Ctrl+L',
};

export const ClipContextMenu: React.FC<ClipContextMenuProps> = ({
  target,
  onClose,
  onNewCompoundClip,
  onCopy,
  onRemoveAttributes,
  onCut,
  onRippleCut,
  onDeleteSelected,
  onRippleDelete,
  onToggleEnableClip,
  onChangeDuration,
  onChangeSpeed,
  onOpenRetimeControls,
  onNormalizeAudio,
  onOpenVoiceCleanup,
  onSetClipColor,
  onFindInMediaPool,
  onOpenClipAttributes,
  onToggleLinkClips,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [colorSubOpen, setColorSubOpen] = useState(false);
  const [subFlipLeft, setSubFlipLeft] = useState(false);
  const [subFlipUp, setSubFlipUp] = useState(false);

  // Clamp menu strictly inside viewport on all 4 edges
  useLayoutEffect(() => {
    if (!target) return;
    const el = menuRef.current;
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = el?.offsetWidth || 244;
    const height = el?.offsetHeight || 516;

    let left = target.x;
    let top = target.y;

    if (left + width + pad > vw) {
      left = Math.max(pad, vw - width - pad);
    }
    if (left < pad) left = pad;

    if (top + height + pad > vh) {
      top = Math.max(pad, vh - height - pad);
    }
    if (top < pad) top = pad;

    setPos({ left, top });
    setSubFlipLeft(left + width + 188 > vw);
    // Clip Color row sits near ~74% down the menu; flip submenu upward if < 330px space below
    setSubFlipUp(top + height * 0.72 + 328 > vh);
  }, [target]);

  // Close on Escape, outside click, or scroll
  useEffect(() => {
    if (!target) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = () => {
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [target, onClose]);

  if (!target) return null;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Clip actions for ${target.clipName}`}
      data-testid="clip-context-menu"
      className="cut-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Group 1 */}
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        disabled={!target.canCompound}
        onClick={() => run(onNewCompoundClip)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">New Compound Clip...</span>
      </button>

      <div className="cut-ctx-sep" role="separator" />

      {/* Group 2 */}
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onCopy)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Copy</span>
        <span className="cut-ctx-kbd">{SC.copy}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        disabled={!target.hasAttributesToRemove}
        onClick={() => run(onRemoveAttributes)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Remove Attributes...</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onCut)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Cut</span>
        <span className="cut-ctx-kbd">{SC.cut}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onRippleCut)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Ripple Cut</span>
        <span className="cut-ctx-kbd">{SC.rippleCut}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onDeleteSelected)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Delete Selected</span>
        <span className="cut-ctx-kbd">{SC.del}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onRippleDelete)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Ripple Delete</span>
        <span className="cut-ctx-kbd">{SC.rippleDel}</span>
      </button>

      <div className="cut-ctx-sep" role="separator" />

      {/* Group 3 */}
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={target.isEnabled}
        data-testid="ctx-toggle-enable"
        className="cut-ctx-item"
        onClick={() => run(onToggleEnableClip)}
      >
        <span className="cut-ctx-check">
          {target.isEnabled && <Check size={12} />}
        </span>
        <span className="cut-ctx-label">Enable/Disable Clip</span>
        <span className="cut-ctx-kbd">{SC.enable}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onChangeDuration)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Change Clip Duration...</span>
        <span className="cut-ctx-kbd">{SC.duration}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onChangeSpeed)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Change Clip Speed...</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onOpenRetimeControls)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Retime Controls</span>
        <span className="cut-ctx-kbd">{SC.retime}</span>
      </button>

      <div className="cut-ctx-sep" role="separator" />

      {/* Group 4 */}
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        disabled={!target.hasAudio}
        onClick={() => run(onNormalizeAudio)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Normalize Audio Levels...</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        disabled={!target.hasAudio}
        onClick={() => run(onOpenVoiceCleanup)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Voice Convert / AI Cleanup...</span>
      </button>

      <div className="cut-ctx-sep" role="separator" />

      {/* Group 5: Clip Color submenu */}
      <div
        className="cut-ctx-sub-wrap"
        onMouseEnter={() => setColorSubOpen(true)}
        onMouseLeave={() => setColorSubOpen(false)}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={colorSubOpen}
          data-testid="ctx-clip-color"
          className={`cut-ctx-item ${colorSubOpen ? 'open' : ''}`}
          onClick={() => setColorSubOpen((v) => !v)}
        >
          <span className="cut-ctx-check">
            {target.currentColor && (
              <span
                className="cut-ctx-color-dot"
                style={{ background: target.currentColor }}
              />
            )}
          </span>
          <span className="cut-ctx-label">Clip Color</span>
          <ChevronRight size={12} className="cut-ctx-chevron" />
        </button>

        {colorSubOpen && (
          <div
            role="menu"
            data-testid="ctx-clip-color-submenu"
            className={`cut-ctx-submenu ${subFlipLeft ? 'flip-left' : ''} ${subFlipUp ? 'flip-up' : ''}`}
          >
            <button
              type="button"
              role="menuitem"
              className="cut-ctx-item"
              onClick={() => run(() => onSetClipColor(undefined))}
            >
              <span className="cut-ctx-check">
                {!target.currentColor && <Check size={11} />}
              </span>
              <span className="cut-ctx-color-swatch default" />
              <span className="cut-ctx-label">Default</span>
            </button>
            <div className="cut-ctx-sep" role="separator" />
            {RESOLVE_CLIP_COLORS.map((col) => (
              <button
                key={col.id}
                type="button"
                role="menuitem"
                data-testid={`ctx-color-${col.id}`}
                className="cut-ctx-item"
                onClick={() => run(() => onSetClipColor(col.hex))}
              >
                <span className="cut-ctx-check">
                  {target.currentColor === col.hex && <Check size={11} />}
                </span>
                <span
                  className="cut-ctx-color-swatch"
                  style={{ background: col.hex }}
                />
                <span className="cut-ctx-label">{col.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="cut-ctx-sep" role="separator" />

      {/* Group 6 */}
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onFindInMediaPool)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Find in Media Pool</span>
        <span className="cut-ctx-kbd">{SC.findPool}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cut-ctx-item"
        onClick={() => run(onOpenClipAttributes)}
      >
        <span className="cut-ctx-check" />
        <span className="cut-ctx-label">Clip Attributes...</span>
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={target.isLinked}
        disabled={!target.canLink}
        data-testid="ctx-link-clips"
        className="cut-ctx-item"
        onClick={() => run(onToggleLinkClips)}
      >
        <span className="cut-ctx-check">
          {target.isLinked && <Check size={12} />}
        </span>
        <span className="cut-ctx-label">Link Clips</span>
        <span className="cut-ctx-kbd">{SC.link}</span>
      </button>
    </div>
  );
};
