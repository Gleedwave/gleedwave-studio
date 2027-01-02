import { useEffect, useRef, useState } from 'react';
import {
  Activity,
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
import type { SoundCraftEngineStatus } from '../../lib/soundcraftWasm';

export type AudioViewMode = 'hybrid' | 'native' | 'react';

interface AudioTopBarProps {
  sessionTitle: string;
  onChangeSessionTitle: (title: string) => void;
  isDirty?: boolean;
  onBackToStudioHome: () => void;
  onNewSession: () => void;
  onSaveProjectBundle: () => void;
  onOpenProjectBundle: (file: File) => void;
  onImportAudioFiles?: (files: FileList | File[]) => void;
  onOpenSoundCraftSession?: () => void;
  onSaveSoundCraftSession?: () => void;
  onExportWavQuick?: (opts: { bitDepth: 16 | 24; sampleRate: 44100 | 48000 }) => void;
  exportProgressLabel?: string | null;
  viewMode: AudioViewMode;
  wasmStatus: SoundCraftEngineStatus;
  wasmLoadLabel?: string | null;
  onChangeViewMode: (mode: AudioViewMode) => void;
  visualizerDockOpen?: boolean;
  onToggleVisualizerDock?: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  saveLabel: string;
  onOpenExport: () => void;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  showDetailsToggle?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function AudioTopBar({
  sessionTitle,
  onChangeSessionTitle,
  isDirty = false,
  onBackToStudioHome,
  onNewSession,
  onSaveProjectBundle,
  onOpenProjectBundle,
  onImportAudioFiles,
  onOpenSoundCraftSession,
  onSaveSoundCraftSession,
  onExportWavQuick,
  exportProgressLabel,
  viewMode,
  wasmStatus,
  wasmLoadLabel,
  onChangeViewMode,
  visualizerDockOpen = false,
  onToggleVisualizerDock,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  saveLabel,
  onOpenExport,
  detailsOpen,
  onToggleDetails,
  showDetailsToggle = true,
  theme,
  onToggleTheme,
}: AudioTopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const openFileRef = useRef<HTMLInputElement | null>(null);
  const importAudioRef = useRef<HTMLInputElement | null>(null);
  const wasmDotState =
    wasmStatus === 'ready'
      ? 'ready'
      : wasmStatus === 'loading'
        ? 'loading'
        : 'fallback';
  const wasmStatusLabel =
    wasmStatus === 'ready'
      ? 'WASM Ready'
      : wasmStatus === 'loading'
        ? wasmLoadLabel || 'Loading WASM…'
        : 'React Engine';

  useEffect(() => {
    if (!menuOpen && !exportMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (
        exportMenuOpen &&
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [menuOpen, exportMenuOpen]);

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
      <input
        id="audio-import-file-input"
        ref={importAudioRef}
        type="file"
        accept=".wav,.mp3,.flac,.ogg,.m4a,.scraftz,.scraft,audio/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0 && onImportAudioFiles) {
            onImportAudioFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Left: Audio Logo Dropdown + Editable Session Title + Unsaved Dot */}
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
              <AudioWaveform size={15} />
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
              {onImportAudioFiles && (
                <button
                  id="audio-menu-import-audio"
                  type="button"
                  role="menuitem"
                  className="audio-dropdown-item"
                  onClick={() => {
                    setMenuOpen(false);
                    importAudioRef.current?.click();
                  }}
                >
                  <FolderOpen size={14} />
                  <span>Import Audio / .scraftz…</span>
                </button>
              )}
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
              {wasmStatus === 'ready' && onOpenSoundCraftSession && (
                <button
                  id="audio-menu-open-soundcraft"
                  type="button"
                  role="menuitem"
                  className="audio-dropdown-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSoundCraftSession();
                  }}
                >
                  <FolderOpen size={14} />
                  <span>Open SoundCraft (.scraftz)</span>
                </button>
              )}
              {wasmStatus === 'ready' && onSaveSoundCraftSession && (
                <button
                  id="audio-menu-save-soundcraft"
                  type="button"
                  role="menuitem"
                  className="audio-dropdown-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onSaveSoundCraftSession();
                  }}
                >
                  <CloudUpload size={14} />
                  <span>Export SoundCraft (.scraftz)</span>
                </button>
              )}
            </div>
          )}
        </div>

        <span className="audio-topbar-divider" aria-hidden="true" />

        <div className="audio-session-title-wrap">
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
          <span
            className={`audio-unsaved-dot ${isDirty ? 'dirty' : ''}`}
            title={isDirty ? 'Unsaved changes' : 'Session synced'}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Center: Segmented Mode Switcher (Hybrid | Native | React) + WASM Status */}
      <div className="audio-topbar-center">
        <div
          id="audio-view-mode-switcher"
          className="audio-view-mode-switcher"
          role="group"
          aria-label="Audio workspace mode"
        >
          <button
            id="audio-mode-hybrid"
            type="button"
            className={`audio-mode-pill ${viewMode === 'hybrid' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('hybrid')}
            aria-pressed={viewMode === 'hybrid'}
            title="Hybrid Studio (SoundCraft DAW + Gleedwave Studio drawers & Visualizer)"
          >
            <span>Hybrid</span>
          </button>
          <button
            id="audio-mode-native"
            type="button"
            className={`audio-mode-pill ${viewMode === 'native' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('native')}
            aria-pressed={viewMode === 'native'}
            title="Full-bleed Native SoundCraft DAW"
          >
            <span>Native</span>
          </button>
          <button
            id="audio-mode-react"
            type="button"
            className={`audio-mode-pill ${viewMode === 'react' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('react')}
            aria-pressed={viewMode === 'react'}
            title="Fast React UI fallback"
          >
            <span>React</span>
          </button>
        </div>

        <div
          id="audio-wasm-status-badge"
          className={`audio-wasm-status-badge ${wasmDotState}`}
          aria-live="polite"
        >
          <span className={`audio-engine-dot ${wasmDotState}`} aria-hidden="true" />
          <span>{wasmStatusLabel}</span>
        </div>
      </div>

      {/* Right: Visualizer Chip, Save, Blue Export, Subtle Icon Buttons */}
      <div className="audio-topbar-right">
        {viewMode === 'hybrid' && onToggleVisualizerDock && (
          <button
            id="audio-visualizer-toggle"
            type="button"
            className={`audio-viz-chip ${visualizerDockOpen ? 'active' : ''}`}
            onClick={onToggleVisualizerDock}
            aria-pressed={visualizerDockOpen}
            title={visualizerDockOpen ? 'Hide Aurora Scope Visualizer Dock' : 'Show Aurora Scope Visualizer Dock'}
          >
            <Activity size={13} aria-hidden="true" />
            <span className="audio-btn-label">Visualizer</span>
          </button>
        )}

        <button
          id="audio-save-btn"
          type="button"
          className="audio-top-btn"
          onClick={onSave}
          title="Save session to IndexedDB"
        >
          <Save size={13} />
          <span className="audio-btn-label">{saveLabel}</span>
        </button>

        <div className="audio-export-menu-wrap" ref={exportMenuRef}>
          <button
            id="audio-export-btn"
            type="button"
            className="audio-export-btn"
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            disabled={Boolean(exportProgressLabel)}
            onClick={() => setExportMenuOpen((v) => !v)}
          >
            <Download size={13} />
            <span>{exportProgressLabel || 'Export'}</span>
            {!exportProgressLabel && <ChevronDown size={12} />}
          </button>

          {exportMenuOpen && (
            <div className="audio-dropdown-menu audio-dropdown-menu-right" role="menu">
              <button
                id="audio-export-scraftz-btn"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                disabled={wasmStatus !== 'ready' || !onSaveSoundCraftSession}
                onClick={() => {
                  setExportMenuOpen(false);
                  onSaveSoundCraftSession?.();
                }}
              >
                <CloudUpload size={14} />
                <span>Save Project (.scraftz)</span>
              </button>
              <button
                id="audio-export-wav-24-btn"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportWavQuick?.({ bitDepth: 24, sampleRate: 48000 });
                }}
              >
                <Download size={14} />
                <span>Export Audio (.wav · 24-bit / 48 kHz)</span>
              </button>
              <button
                id="audio-export-wav-16-btn"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportWavQuick?.({ bitDepth: 16, sampleRate: 44100 });
                }}
              >
                <Download size={14} />
                <span>Export Audio (.wav · 16-bit / 44.1 kHz)</span>
              </button>
              <button
                id="audio-export-modal-btn"
                type="button"
                role="menuitem"
                className="audio-dropdown-item"
                onClick={() => {
                  setExportMenuOpen(false);
                  onOpenExport();
                }}
              >
                <Sliders size={14} />
                <span>Advanced Export (MP3 / FLAC / LUFS)…</span>
              </button>
            </div>
          )}
        </div>

        <button
          id="audio-undo-btn"
          type="button"
          className="audio-top-icon-btn"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={14} />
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
          <Redo2 size={14} />
        </button>

        {viewMode === 'react' && (
          <button
            id="audio-theme-toggle"
            type="button"
            className="audio-top-icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        )}

        {showDetailsToggle && (
          <button
            id="audio-details-toggle-btn"
            type="button"
            className={`audio-top-icon-btn ${detailsOpen ? 'active' : ''}`}
            onClick={onToggleDetails}
            title={detailsOpen ? 'Hide Track Details' : 'Show Track Details'}
            aria-label={detailsOpen ? 'Hide Track Details' : 'Show Track Details'}
            aria-pressed={detailsOpen}
          >
            <Sliders size={14} />
          </button>
        )}
      </div>
    </header>
  );
}
