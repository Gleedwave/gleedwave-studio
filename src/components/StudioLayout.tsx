import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  Menu,
  X,
  ArrowUpRight,
  Waves,
  Search,
} from 'lucide-react';
import { STUDIO_TOOLS, ECOSYSTEM_LINKS } from '../data/studioTools';
import { CrossOriginBadge } from './CrossOriginBadge';
import { ToolIcon } from './ToolIcon';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { CommandPalette } from './CommandPalette';

export function StudioLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const activeTool = STUDIO_TOOLS.find((tool) => tool.path === location.pathname);
    document.title = activeTool
      ? `${activeTool.name} — Gleedwave Studio`
      : 'Gleedwave Studio — Local-First Creative Suite';
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="studio-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`studio-sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-label="Studio navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <Waves size={18} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <span className="brand-title">Gleedwave Studio</span>
            <span className="brand-domain">studio.gleedwave.ai</span>
          </div>
          <button
            type="button"
            className="btn btn-icon"
            style={{ marginLeft: 'auto', display: sidebarOpen ? 'inline-flex' : 'none' }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <button
          id="sidebar-command-trigger"
          type="button"
          className="command-trigger"
          onClick={() => {
            setSidebarOpen(false);
            setPaletteOpen(true);
          }}
        >
          <Search size={14} color="#64748b" />
          <span>Quick jump…</span>
          <kbd className="kbd-pill">⌘K</kbd>
        </button>

        <nav className="sidebar-nav" aria-label="Workspace overview">
          <NavLink
            id="nav-home"
            to="/"
            end
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <span className="nav-item-icon">
              <LayoutGrid size={17} />
            </span>
            <span>Studio Home</span>
          </NavLink>
        </nav>

        <div className="sidebar-section-label">Creative Suite</div>

        <nav className="sidebar-nav" aria-label="Studio applications">
          {STUDIO_TOOLS.map((tool) => (
            <NavLink
              key={tool.id}
              id={`nav-${tool.id}`}
              to={tool.path}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <span className="nav-item-icon">
                <ToolIcon toolId={tool.id} size={17} />
              </span>
              <span>{tool.shortName}</span>
              <span className="nav-item-meta">{tool.category}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer">
          <CrossOriginBadge />

          <div>
            <div
              className="sidebar-section-label"
              style={{ padding: '4px 4px 6px' }}
            >
              Gleedwave Ecosystem
            </div>
            <div className="ecosystem-links">
              {ECOSYSTEM_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="eco-link"
                  title={item.domain}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight size={12} color="#94a3b8" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </aside>

      <div className="studio-main-wrap">
        <header className="mobile-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              id="mobile-menu-btn"
              type="button"
              className="btn btn-icon"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <span className="brand-title">Gleedwave Studio</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              id="mobile-command-btn"
              type="button"
              className="btn btn-icon"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
            >
              <Search size={15} />
            </button>
            <CrossOriginBadge compact />
          </div>
        </header>

        <main className="studio-content">
          <RouteErrorBoundary key={location.pathname}>
            <Outlet />
          </RouteErrorBoundary>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
