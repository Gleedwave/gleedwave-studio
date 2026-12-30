import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Code2,
  ExternalLink,
  FolderOpen,
  Home,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Redo2,
  Send,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tablet,
  Undo2,
} from 'lucide-react';
import {
  GLEEDWAVE_ECOSYSTEM_APPS,
  GLEEDWAVE_STUDIO_APPS,
} from '../../cut/CutSuiteSwitcher';
import type { WebBreakpoint, WebZoomOption } from '../types';

interface WebTopBarProps {
  projectTitle: string;
  onChangeTitle: (title: string) => void;
  breakpoint: WebBreakpoint;
  onChangeBreakpoint: (bp: WebBreakpoint) => void;
  zoom: WebZoomOption;
  onChangeZoom: (z: WebZoomOption) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  codeViewOpen: boolean;
  onToggleCodeView: () => void;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
  onOpenShare: () => void;
  onOpenPublish: () => void;
  onOpenProjectFile: (file: File) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  saveStatus: string;
  onToggleMobileInspector: () => void;
}

export function WebTopBar({
  projectTitle,
  onChangeTitle,
  breakpoint,
  onChangeBreakpoint,
  zoom,
  onChangeZoom,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  codeViewOpen,
  onToggleCodeView,
  fullScreen,
  onToggleFullScreen,
  onOpenShare,
  onOpenPublish,
  onOpenProjectFile,
  theme,
  onToggleTheme,
  saveStatus,
  onToggleMobileInspector,
}: WebTopBarProps) {
  const navigate = useNavigate();
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const suiteRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!suiteOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (suiteRef.current && !suiteRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuiteOpen(false);
    };
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [suiteOpen]);

  return (
    <header className="web-topbar" aria-label="Gleedwave Web Builder Toolbar">
      <input
        ref={fileInputRef}
        id="web-open-project-input"
        type="file"
        accept=".json,.gleedwave-web.json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onOpenProjectFile(f);
            e.target.value = '';
          }
        }}
      />

      {/* Left: Suite Switcher + Inline Editable Project Title */}
      <div className="web-topbar-left">
        <div className="web-suite-anchor" ref={suiteRef}>
          <button
            id="web-suite-switcher-btn"
            type="button"
            className={`web-icon-btn ${suiteOpen ? 'active' : ''}`}
            aria-label="Gleedwave Suite Switcher"
            aria-expanded={suiteOpen}
            aria-haspopup="menu"
            title="Switch Gleedwave Suite apps"
            onClick={() => setSuiteOpen((v) => !v)}
          >
            <LayoutGrid size={15} />
          </button>

          <button
            id="web-home-btn"
            type="button"
            className="web-top-btn web-home-pill"
            aria-label="Studio Home"
            title="Studio Home (/)"
            onClick={() => navigate('/')}
          >
            <Home size={14} />
            <span className="web-hide-sm">Studio Home</span>
          </button>

          {suiteOpen && (
            <div
              id="web-suite-switcher-menu"
              className="web-suite-popover"
              role="menu"
              aria-label="Gleedwave Suite Apps"
            >
              <div className="web-suite-pop-head">Gleedwave Studio</div>
              <div className="web-suite-grid">
                {GLEEDWAVE_STUDIO_APPS.map((app) => {
                  const isCurrent = app.id === 'web';
                  return (
                    <button
                      key={app.id}
                      id={`web-suite-app-${app.id}`}
                      type="button"
                      role="menuitem"
                      className={`web-suite-tile ${isCurrent ? 'current' : ''}`}
                      onClick={() => {
                        setSuiteOpen(false);
                        if (!isCurrent) navigate(app.href);
                      }}
                    >
                      <span style={{ color: app.accent }}>
                        <app.Icon size={15} />
                      </span>
                      <span>{app.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="web-suite-sep" />
              <div className="web-suite-pop-head">Gleedwave Cloud</div>
              <div className="web-suite-ext-list">
                {GLEEDWAVE_ECOSYSTEM_APPS.map((app) => (
                  <a
                    key={app.id}
                    href={app.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="web-suite-ext-link"
                    role="menuitem"
                    onClick={() => setSuiteOpen(false)}
                  >
                    <app.Icon size={13} style={{ color: app.accent }} />
                    <span>{app.label}</span>
                    <ExternalLink size={10} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="web-title-wrap">
          {editingTitle ? (
            <input
              id="web-project-title-input"
              type="text"
              className="web-title-input"
              value={projectTitle}
              autoFocus
              aria-label="Project title"
              onChange={(e) => onChangeTitle(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
            />
          ) : (
            <button
              id="web-project-title-btn"
              type="button"
              className="web-title-btn"
              title="Click to rename project"
              onClick={() => setEditingTitle(true)}
            >
              {projectTitle || 'Untitled Website'}
            </button>
          )}
          <span className="web-save-pill" title="IndexedDB auto-save status">
            {saveStatus}
          </span>
        </div>
      </div>

      {/* Center: Responsive Breakpoints + Zoom */}
      <div className="web-topbar-center">
        <div className="web-bp-group" role="group" aria-label="Responsive breakpoints">
          <button
            id="web-bp-desktop"
            type="button"
            className={`web-bp-btn ${breakpoint === 'desktop' ? 'active' : ''}`}
            title="Desktop (1440px)"
            aria-label="Desktop 1440px"
            aria-pressed={breakpoint === 'desktop'}
            onClick={() => onChangeBreakpoint('desktop')}
          >
            <Monitor size={15} />
          </button>
          <button
            id="web-bp-tablet"
            type="button"
            className={`web-bp-btn ${breakpoint === 'tablet' ? 'active' : ''}`}
            title="Tablet (768px)"
            aria-label="Tablet 768px"
            aria-pressed={breakpoint === 'tablet'}
            onClick={() => onChangeBreakpoint('tablet')}
          >
            <Tablet size={15} />
          </button>
          <button
            id="web-bp-mobile"
            type="button"
            className={`web-bp-btn ${breakpoint === 'mobile' ? 'active' : ''}`}
            title="Mobile (390px)"
            aria-label="Mobile 390px"
            aria-pressed={breakpoint === 'mobile'}
            onClick={() => onChangeBreakpoint('mobile')}
          >
            <Smartphone size={15} />
          </button>
        </div>

        <select
          id="web-zoom-select"
          className="web-zoom-select"
          aria-label="Canvas zoom level"
          value={zoom}
          onChange={(e) => onChangeZoom(e.target.value as WebZoomOption)}
        >
          <option value="50">50%</option>
          <option value="75">75%</option>
          <option value="85">85%</option>
          <option value="100">100%</option>
          <option value="fit">Fit</option>
        </select>

        <button
          id="web-fullscreen-btn"
          type="button"
          className={`web-top-btn ${fullScreen ? 'active' : ''}`}
          title="Full Screen Preview (F)"
          aria-label="Full Screen Preview"
          aria-pressed={fullScreen}
          onClick={onToggleFullScreen}
        >
          {fullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          <span className="web-hide-sm">Full Screen</span>
        </button>
      </div>

      {/* Right: Undo/Redo, Code View, Share, Publish, Theme */}
      <div className="web-topbar-right">
        <div className="web-history-group">
          <button
            id="web-undo-btn"
            type="button"
            className="web-icon-btn"
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            onClick={onUndo}
          >
            <Undo2 size={14} />
          </button>
          <button
            id="web-redo-btn"
            type="button"
            className="web-icon-btn"
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            onClick={onRedo}
          >
            <Redo2 size={14} />
          </button>
        </div>

        <button
          id="web-open-file-btn"
          type="button"
          className="web-icon-btn web-hide-xs"
          title="Open .gleedwave-web.json"
          aria-label="Open project file"
          onClick={() => fileInputRef.current?.click()}
        >
          <FolderOpen size={14} />
        </button>

        <button
          id="web-code-view-btn"
          type="button"
          className={`web-top-btn ${codeViewOpen ? 'active' : ''}`}
          aria-pressed={codeViewOpen}
          onClick={onToggleCodeView}
        >
          <Code2 size={14} />
          <span>Code View</span>
        </button>

        <button
          id="web-share-btn"
          type="button"
          className="web-top-btn web-hide-sm"
          onClick={onOpenShare}
        >
          <Share2 size={14} />
          <span>Share</span>
        </button>

        <button
          id="web-publish-btn"
          type="button"
          className="web-publish-btn"
          onClick={onOpenPublish}
        >
          <Send size={13} />
          <span>Publish</span>
        </button>

        <button
          id="web-theme-toggle"
          type="button"
          className="web-icon-btn"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        <button
          id="web-mobile-inspector-btn"
          type="button"
          className="web-icon-btn web-mobile-only"
          title="Open Properties Inspector"
          aria-label="Open Properties Inspector"
          onClick={onToggleMobileInspector}
        >
          <SlidersHorizontal size={14} />
        </button>
      </div>
    </header>
  );
}
