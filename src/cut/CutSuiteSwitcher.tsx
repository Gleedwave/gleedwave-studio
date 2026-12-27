import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Home,
  Film,
  LayoutTemplate,
  Image as ImageIcon,
  Music,
  Globe,
  PenTool,
  Box,
  HardDrive,
  MessageSquare,
  Code2,
  ExternalLink,
  PanelLeftOpen,
  PanelLeftClose,
} from 'lucide-react';

export interface SuiteAppEntry {
  id: string;
  label: string;
  href: string;
  external?: boolean;
  accent: string;
  Icon: typeof Home;
}

export const GLEEDWAVE_STUDIO_APPS: SuiteAppEntry[] = [
  { id: 'home', label: 'Studio Home', href: '/', accent: '#7C5CFF', Icon: Home },
  { id: 'cut', label: 'Cut', href: '/cut', accent: '#38bdf8', Icon: Film },
  { id: 'design', label: 'Design', href: '/design', accent: '#14b8a6', Icon: LayoutTemplate },
  { id: 'photo', label: 'Photo', href: '/photo', accent: '#0ea5e9', Icon: ImageIcon },
  { id: 'audio', label: 'Audio', href: '/audio', accent: '#10b981', Icon: Music },
  { id: 'web', label: 'Web', href: '/web', accent: '#7c3aed', Icon: Globe },
  { id: 'board', label: 'Board', href: '/board', accent: '#6366f1', Icon: PenTool },
  { id: 'stage', label: 'Stage', href: '/stage', accent: '#3b82f6', Icon: Box },
];

export const GLEEDWAVE_ECOSYSTEM_APPS: SuiteAppEntry[] = [
  { id: 'drive', label: 'Drive', href: 'https://drive.gleedwave.ai', external: true, accent: '#f59e0b', Icon: HardDrive },
  { id: 'chat', label: 'Chat', href: 'https://chat.gleedwave.ai', external: true, accent: '#8b5cf6', Icon: MessageSquare },
  { id: 'dev', label: 'Dev', href: 'https://dev.gleedwave.ai', external: true, accent: '#ec4899', Icon: Code2 },
];

interface CutSuiteSwitcherProps {
  suiteRailExpanded: boolean;
  onToggleSuiteRail: () => void;
}

export function CutSuiteSwitcher({
  suiteRailExpanded,
  onToggleSuiteRail,
}: CutSuiteSwitcherProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="cut-suite-controls" ref={anchorRef}>
      {/* Compact App-Grid (:::) Suite Switcher */}
      <button
        id="cut-suite-switcher-btn"
        type="button"
        className={`cut-suite-icon-btn ${open ? 'active' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Gleedwave Suite Switcher"
        title="Switch Gleedwave Suite apps"
        onClick={() => setOpen((v) => !v)}
      >
        <LayoutGrid size={15} />
      </button>

      {/* Collapsible Mini Suite-Rail Toggle (collapsed by default) */}
      <button
        id="cut-suite-rail-toggle"
        type="button"
        className={`cut-suite-icon-btn ${suiteRailExpanded ? 'active' : ''}`}
        aria-pressed={suiteRailExpanded}
        aria-label={suiteRailExpanded ? 'Collapse Gleedwave Suite Rail' : 'Expand Gleedwave Suite Rail'}
        title={suiteRailExpanded ? 'Collapse mini suite rail' : 'Expand mini suite rail'}
        onClick={onToggleSuiteRail}
      >
        {suiteRailExpanded ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
      </button>

      {/* Slim Back-to-Home Trigger */}
      <button
        id="cut-home-link-btn"
        type="button"
        className="cut-suite-home-btn"
        title="Back to Studio Home (/)"
        aria-label="Back to Studio Home"
        onClick={() => navigate('/')}
      >
        <Home size={13} />
        <span>Home</span>
      </button>

      {open && (
        <div
          id="cut-suite-switcher-menu"
          className="cut-suite-popover"
          role="menu"
          aria-label="Gleedwave Suite Apps"
        >
          <div className="cut-suite-popover-head">Gleedwave Studio</div>
          <div className="cut-suite-grid">
            {GLEEDWAVE_STUDIO_APPS.map((app) => {
              const isCurrent = app.id === 'cut';
              return (
                <button
                  key={app.id}
                  id={`cut-suite-app-${app.id}`}
                  type="button"
                  role="menuitem"
                  className={`cut-suite-tile ${isCurrent ? 'current' : ''}`}
                  onClick={() => {
                    setOpen(false);
                    if (!isCurrent) navigate(app.href);
                  }}
                >
                  <span
                    className="cut-suite-tile-icon"
                    style={{ color: app.accent }}
                  >
                    <app.Icon size={15} />
                  </span>
                  <span className="cut-suite-tile-lbl">{app.label}</span>
                </button>
              );
            })}
          </div>

          <div className="cut-suite-popover-sep" />
          <div className="cut-suite-popover-head">Gleedwave Cloud</div>
          <div className="cut-suite-ext-row">
            {GLEEDWAVE_ECOSYSTEM_APPS.map((app) => (
              <a
                key={app.id}
                id={`cut-suite-app-${app.id}`}
                role="menuitem"
                href={app.href}
                target="_blank"
                rel="noopener noreferrer"
                className="cut-suite-ext-link"
                onClick={() => setOpen(false)}
              >
                <app.Icon size={13} style={{ color: app.accent }} />
                <span>{app.label}</span>
                <ExternalLink size={10} style={{ opacity: 0.5, marginLeft: 'auto' }} />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CutCollapsibleSuiteRail({
  expanded,
  onCollapse,
}: {
  expanded: boolean;
  onCollapse: () => void;
}) {
  const navigate = useNavigate();
  if (!expanded) return null;

  return (
    <aside
      id="cut-mini-suite-rail"
      className="cut-mini-suite-rail"
      aria-label="Gleedwave Suite Rail"
    >
      <div className="cut-mini-suite-group">
        {GLEEDWAVE_STUDIO_APPS.map((app) => {
          const isCurrent = app.id === 'cut';
          return (
            <button
              key={app.id}
              type="button"
              className={`cut-mini-suite-btn ${isCurrent ? 'active' : ''}`}
              title={app.label}
              aria-label={app.label}
              onClick={() => {
                if (!isCurrent) navigate(app.href);
              }}
            >
              <app.Icon size={15} style={{ color: isCurrent ? '#fff' : app.accent }} />
              <span>{app.id === 'home' ? 'Home' : app.label}</span>
            </button>
          );
        })}
      </div>
      <div className="cut-mini-suite-sep" />
      <div className="cut-mini-suite-group">
        {GLEEDWAVE_ECOSYSTEM_APPS.map((app) => (
          <a
            key={app.id}
            href={app.href}
            target="_blank"
            rel="noopener noreferrer"
            className="cut-mini-suite-btn"
            title={`${app.label} (${app.href.replace('https://', '')})`}
            aria-label={app.label}
          >
            <app.Icon size={14} style={{ color: app.accent }} />
            <span>{app.label}</span>
          </a>
        ))}
      </div>
      <button
        type="button"
        className="cut-mini-suite-collapse"
        title="Collapse suite rail"
        aria-label="Collapse suite rail"
        onClick={onCollapse}
      >
        <PanelLeftClose size={13} />
      </button>
    </aside>
  );
}
