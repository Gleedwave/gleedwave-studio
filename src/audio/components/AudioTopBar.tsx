import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  CloudUpload,
  Download,
  FilePlus2,
  FolderOpen,
  Home,
  Moon,
  Redo2,
  Save,
  Sliders,
  Sun,
  Undo2,
} from 'lucide-react';

interface AudioTopBarProps {
  sessionTitle: string;
  onChangeSessionTitle: (title: string) => void;
  onBackToStudioHome: () => void;
  onNewSession: () => void;
  onSaveProjectBundle: () => void;
  onOpenProjectBundle: (file: File) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  saveLabel: string;
  onOpenExport: () => void;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function AudioTopBar({
  sessionTitle,
  onChangeSessionTitle,
  onBackToStudioHome,
  onNewSession,
  onSaveProjectBundle,
  onOpenProjectBundle,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  saveLabel,
  onOpenExport,
  detailsOpen,
  onToggleDetails,
  theme,
  onToggleTheme,
}: AudioTopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const openFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  return (
    <header className="audio-topbar" aria-label="Audio Editor Toolbar">
      <input
        id="audio-open-project-input"
        ref={openFileRef}
        type="file"
        accept=".json,.gleedwave-audio.json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onOpenProjectBundle(f);
            e.target.value = '';
          }
        }}
      />

      {/* Left: Audio Logo Dropdown + Editable Session Title */}
      <div className="audio-topbar-left">
        <div className="audio-logo-menu-wrap" ref={menuRef}>
          <button
            id="audio-logo-menu-btn"
            type="button"
            className="audio-logo-btn"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className="audio-logo-mark" aria-hidden="true">
              <AudioWaveform size={16} />
            </span>
            <span className="audio-logo-text">Audio</span>
            <ChevronDown size={13} className="audio-logo-caret" />
          </button>

          {menuOpen && (
            <div className="audio-dropdown-menu" role="menu">
              <button
                id="audio-menu-home"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onBackToStudioHome();
                }}
              >
                <Home size={14} />
                <span>Back to Studio Home</span>
              </button>
              <button
                id="audio-menu-new-session"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onNewSession();
                }}
              >
                <FilePlus2 size={14} />
                <span>New Session</span>
              </button>
              <button
                id="audio-menu-save-project"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onSaveProjectBundle();
                }}
              >
                <CloudUpload size={14} />
                <span>Save Project (.gleedwave-audio.json)</span>
              </button>
              <button
                id="audio-menu-open-project"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  openFileRef.current?.click();
                }}
              >
                <FolderOpen size={14} />
                <span>Open Project (.gleedwave-audio.json)</span>
              </button>
            </div>
          )}
        </div>

        <span className="audio-topbar-divider" aria-hidden="true" />

        <input
          id="audio-session-title-input"
          type="text"
          className="audio-session-title-input"
          value={sessionTitle}
          onChange={(e) => onChangeSessionTitle(e.target.value)}
          aria-label="Session title"
          placeholder="Untitled Session"
          maxLength={64}
        />
      </div>

      {/* Right: Theme Toggle, Undo, Redo, Save, Primary Export */}
      <div className="audio-topbar-right">
        <button
          id="audio-theme-toggle"
          type="button"
          className="audio-top-icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <button
          id="audio-undo-btn"
          type="button"
          className="audio-top-icon-btn"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={15} />
        </button>

        <button
          id="audio-redo-btn"
          type="button"
          className="audio-top-icon-btn"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Redo2 size={15} />
        </button>

        <button
          id="audio-save-btn"
          type="button"
          className="audio-top-btn"
          onClick={onSave}
          title="Save session to IndexedDB"
        >
          <Save size={14} />
          <span className="audio-btn-label">{saveLabel}</span>
        </button>

        <button
          id="audio-export-btn"
          type="button"
          className="audio-export-btn"
          onClick={onOpenExport}
        >
          <Download size={14} />
          <span>Export</span>
        </button>

        <button
          id="audio-details-toggle-btn"
          type="button"
          className={`audio-top-icon-btn ${detailsOpen ? 'active' : ''}`}
          onClick={onToggleDetails}
          title={detailsOpen ? 'Hide Track Details' : 'Show Track Details'}
          aria-label={detailsOpen ? 'Hide Track Details' : 'Show Track Details'}
          aria-pressed={detailsOpen}
        >
          <Sliders size={15} />
        </button>
      </div>
    </header>
  );
}
