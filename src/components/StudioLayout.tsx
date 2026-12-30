import { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  Plus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Brain,
  Sparkles,
  HelpCircle,
  History,
  Settings,
  ArrowUpRight,
  Search,
  Trash2,
  Clapperboard,
  Palette,
  Sliders,
  Sun,
  Moon,
} from 'lucide-react';
import { STUDIO_TOOLS, ECOSYSTEM_LINKS } from '../data/studioTools';
import {
  mergeHomeProjects,
  readPinnedIds,
  subscribePinnedProjects,
} from '../data/studioHomeData';
import { CrossOriginBadge } from './CrossOriginBadge';
import { GleedwaveEmblem } from './GleedwaveBrand';
import { ToolIcon } from './ToolIcon';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { CommandPalette } from './CommandPalette';
import { BrainDrawer } from './BrainDrawer';
import {
  StudioUtilityModals,
  type UtilityModalKind,
} from './StudioUtilityModals';
import { StockPhotoAttributionToast } from './StockPhotoAttributionToast';
import {
  deleteProject,
  listRecentProjects,
  subscribeRecentProjects,
  type StudioProjectSummary,
} from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { useBrainStore } from '../utils/brainStore';
import { getProjectRoute } from '../utils/studioRouter';

const RECENT_COLLAPSED_COUNT = 4;

export function StudioLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModalKind>(null);
  const [recentExpanded, setRecentExpanded] = useState(true);
  const [showMoreRecent, setShowMoreRecent] = useState(false);
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => readPinnedIds());

  const location = useLocation();
  const navigate = useNavigate();
  const { prefs, toggleSidebarCollapsed, toggleTheme } = useStudioPrefs();
  const { brain, activeKit } = useBrainStore();

  useEffect(() => {
    const unsubProjects = subscribeRecentProjects(() => {
      setRecentProjects(listRecentProjects());
    });
    const unsubPinned = subscribePinnedProjects(() => {
      setPinnedIds(readPinnedIds());
    });
    return () => {
      unsubProjects();
      unsubPinned();
    };
  }, []);

  useEffect(() => {
    const activeTool = STUDIO_TOOLS.find((tool) => location.pathname.startsWith(tool.path));
    if (location.pathname === '/brain') {
      document.title = 'Brain — Gleedwave Studio';
    } else if (location.pathname === '/showcase') {
      document.title = 'Showcase — Gleedwave Studio';
    } else if (location.pathname === '/brand-kit') {
      document.title = 'Brand Kit — Gleedwave Studio';
    } else if (location.pathname === '/utilities') {
      document.title = 'Utilities — Gleedwave Studio';
    } else if (activeTool) {
      document.title = `${activeTool.name} — Gleedwave Studio`;
    } else {
      document.title = 'Gleedwave Studio — Local-First Creative Suite';
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((event.metaKey || event.ctrlKey) && key === 'n') {
        const target = event.target as HTMLElement | null;
        const isEditable =
          target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.isContentEditable;
        if (!isEditable) {
          event.preventDefault();
          setUtilityModal('new-project');
        }
      }
    };
    const onOpenBrain = () => setBrainOpen(true);
    const onOpenSettings = () => setUtilityModal('settings');
    const onOpenNewProject = () => setUtilityModal('new-project');
    const onOpenActivity = () => setUtilityModal('activity');
    const onOpenHelp = () => setUtilityModal('help');

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('gleedwave:open-brain', onOpenBrain);
    window.addEventListener('gleedwave:open-settings', onOpenSettings);
    window.addEventListener('gleedwave:open-new-project', onOpenNewProject);
    window.addEventListener('gleedwave:open-activity', onOpenActivity);
    window.addEventListener('gleedwave:open-help', onOpenHelp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('gleedwave:open-brain', onOpenBrain);
      window.removeEventListener('gleedwave:open-settings', onOpenSettings);
      window.removeEventListener('gleedwave:open-new-project', onOpenNewProject);
      window.removeEventListener('gleedwave:open-activity', onOpenActivity);
      window.removeEventListener('gleedwave:open-help', onOpenHelp);
    };
  }, []);

  const collapsed = prefs.sidebarCollapsed;
  const displayProjects = mergeHomeProjects(recentProjects, pinnedIds);
  const visibleRecents = showMoreRecent
    ? displayProjects.slice(0, 12)
    : displayProjects.slice(0, RECENT_COLLAPSED_COUNT);

  const isBrainRoute = location.pathname === '/brain';
  const isPhotoRoute = location.pathname.startsWith('/photo');
  const isDesignRoute =
    location.pathname.startsWith('/design') || location.pathname.startsWith('/canvas');
  const isDesignEditRoute =
    location.pathname.startsWith('/design/edit') || location.pathname.startsWith('/canvas/edit');

  return (
    <div
      className={`studio-shell ${collapsed ? 'sidebar-collapsed' : ''} ${
        isPhotoRoute ? 'studio-shell-photo' : ''
      } ${isDesignRoute ? 'studio-shell-design' : ''} ${
        isDesignEditRoute ? 'studio-shell-design-edit' : ''
      }`}
    >
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="studio-left-sidebar"
        className={`studio-sidebar ${mobileSidebarOpen ? 'open' : ''} ${
          collapsed ? 'collapsed' : ''
        }`}
        aria-label="Studio navigation"
      >
        {/* 1. Top: Collapse toggle + Gleedwave Studio brand mark + Quick jump */}
        <div className="sidebar-top-bar">
          <button
            id="sidebar-collapse-toggle"
            type="button"
            className="sidebar-menu-btn"
            onClick={() => {
              if (mobileSidebarOpen) {
                setMobileSidebarOpen(false);
              } else {
                toggleSidebarCollapsed();
              }
            }}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {mobileSidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>

          {!collapsed && (
            <Link
              id="nav-home"
              to="/"
              className="sidebar-brand-link"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <span className="brand-mark brand-mark-emblem" aria-hidden="true">
                <GleedwaveEmblem size={26} />
              </span>
              <span className="brand-title">Gleedwave Studio</span>
            </Link>
          )}

          {!collapsed && (
            <button
              id="sidebar-command-trigger"
              type="button"
              className="sidebar-menu-btn sidebar-search-icon"
              onClick={() => {
                setMobileSidebarOpen(false);
                setPaletteOpen(true);
              }}
              aria-label="Quick jump (⌘K)"
              title="Quick jump (⌘K)"
            >
              <Search size={15} />
            </button>
          )}
        </div>

        <button
          id="sidebar-new-project-btn"
          type="button"
          className="sidebar-new-pill"
          onClick={() => {
            setMobileSidebarOpen(false);
            setUtilityModal('new-project');
          }}
          title="New project"
        >
          <Plus size={17} strokeWidth={2.25} />
          {!collapsed && <span>New project</span>}
        </button>

        <div className="sidebar-scroll-region">
          {/* 2. Creative Suite section */}
          <section
            id="sidebar-section-creative-suite"
            className="sidebar-group"
            aria-label="Creative Suite"
          >
            {!collapsed && <div className="sidebar-section-label">Creative Suite</div>}
            <nav className="sidebar-nav" aria-label="Studio applications">
              {STUDIO_TOOLS.map((tool) => (
                <NavLink
                  key={tool.id}
                  id={`nav-${tool.id}`}
                  to={tool.path}
                  onClick={() => setMobileSidebarOpen(false)}
                  title={`${tool.shortName} (${tool.category})`}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-item-icon">
                    <ToolIcon toolId={tool.id} size={16} />
                  </span>
                  {!collapsed && (
                    <>
                      <span className="nav-item-label">{tool.shortName}</span>
                      <span className="nav-item-meta">{tool.category}</span>
                    </>
                  )}
                </NavLink>
              ))}

              <NavLink
                id="nav-showcase"
                to="/showcase"
                onClick={() => setMobileSidebarOpen(false)}
                title="Showcase (Video Feed)"
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <span className="nav-item-icon">
                  <Clapperboard size={16} />
                </span>
                {!collapsed && (
                  <>
                    <span className="nav-item-label">Showcase</span>
                    <span className="nav-item-meta">Feed</span>
                  </>
                )}
              </NavLink>

              <NavLink
                id="nav-brand-kit"
                to="/brand-kit"
                onClick={() => setMobileSidebarOpen(false)}
                title="Brand Kit (Shared Assets)"
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <span className="nav-item-icon">
                  <Palette size={16} />
                </span>
                {!collapsed && (
                  <>
                    <span className="nav-item-label">Brand Kit</span>
                    <span className="nav-item-meta">Shared</span>
                  </>
                )}
              </NavLink>

              <NavLink
                id="nav-utilities"
                to="/utilities"
                onClick={() => setMobileSidebarOpen(false)}
                title="Utilities (Batch & Captions)"
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <span className="nav-item-icon">
                  <Sliders size={16} />
                </span>
                {!collapsed && (
                  <>
                    <span className="nav-item-label">Utilities</span>
                    <span className="nav-item-meta">Batch</span>
                  </>
                )}
              </NavLink>
            </nav>
          </section>

          {/* 3. Collapsible Recent section — directly UNDERNEATH Creative Suite */}
          {!collapsed && (
            <section
              id="sidebar-section-recent"
              className="sidebar-group sidebar-recent-section"
              aria-label="Recent projects"
            >
              <button
                id="sidebar-recent-collapse"
                type="button"
                className="sidebar-section-toggle"
                onClick={() => setRecentExpanded((prev) => !prev)}
                aria-expanded={recentExpanded}
              >
                <span>Recent</span>
                {recentExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>

              {recentExpanded && (
                <>
                  {displayProjects.length === 0 ? (
                    <div className="sidebar-recent-empty">
                      Projects you create auto-save here
                    </div>
                  ) : (
                    <div className="sidebar-recent-list">
                      {visibleRecents.map((project) => {
                        const tool = STUDIO_TOOLS.find((t) => t.id === project.toolId);
                        const href = project.routeOverride ?? getProjectRoute(project);
                        return (
                          <div key={project.id} className="sidebar-recent-row">
                            <button
                              type="button"
                              className="sidebar-recent-item"
                              onClick={() => {
                                setMobileSidebarOpen(false);
                                navigate(href);
                              }}
                              title={`${project.name} (${tool?.shortName ?? project.toolId})`}
                            >
                              <span className="sidebar-recent-icon">
                                <ToolIcon toolId={project.toolId} size={14} />
                              </span>
                              <span className="sidebar-recent-name">{project.name}</span>
                            </button>
                            {!project.isSample && (
                              <button
                                type="button"
                                className="sidebar-recent-del"
                                aria-label={`Remove ${project.name}`}
                                title="Remove from recent"
                                onClick={() => void deleteProject(project.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {displayProjects.length > RECENT_COLLAPSED_COUNT && (
                    <button
                      id="sidebar-recent-toggle"
                      type="button"
                      className="sidebar-show-more"
                      onClick={() => setShowMoreRecent((prev) => !prev)}
                    >
                      {showMoreRecent ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>{showMoreRecent ? 'Show less' : 'Show more'}</span>
                    </button>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {/* 4. Prominent Brain Entry */}
        <div className="sidebar-brain-slot">
          <button
            id="sidebar-brain-btn"
            type="button"
            className={`sidebar-brain-pill ${brainOpen || isBrainRoute ? 'active' : ''}`}
            onClick={() => {
              setMobileSidebarOpen(false);
              setBrainOpen(true);
            }}
            title={
              brain.enabled && activeKit
                ? `Brain · Active: ${activeKit.name}`
                : 'Brain · Brand kits, palettes & project context'
            }
          >
            <span className="sidebar-brain-icon">
              <Brain size={17} />
            </span>
            {!collapsed && (
              <>
                <span className="sidebar-brain-copy">
                  <span className="sidebar-brain-label">Brain</span>
                  <span className="sidebar-brain-sub">
                    {brain.enabled && activeKit ? activeKit.name : 'Brand kits & context'}
                  </span>
                </span>
                <span
                  className={`sidebar-brain-spark ${brain.enabled ? 'on' : ''}`}
                  aria-hidden="true"
                >
                  <Sparkles size={13} />
                </span>
              </>
            )}
          </button>
        </div>

        {/* 5. Bottom utility links + Cross-Origin Badge + Ecosystem */}
        <div className="sidebar-footer">
          <div className="sidebar-utility-list">
            <button
              id="sidebar-help-btn"
              type="button"
              className="sidebar-utility-btn"
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('help');
              }}
              title="Help"
            >
              <HelpCircle size={15} />
              {!collapsed && <span>Help</span>}
            </button>
            <button
              id="sidebar-activity-btn"
              type="button"
              className="sidebar-utility-btn"
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('activity');
              }}
              title="Activity"
            >
              <History size={15} />
              {!collapsed && <span>Activity</span>}
            </button>
            <button
              id="sidebar-settings-btn"
              type="button"
              className="sidebar-utility-btn"
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('settings');
              }}
              title="Settings"
            >
              <Settings size={15} />
              {!collapsed && <span>Settings</span>}
            </button>
          </div>

          {!collapsed && <CrossOriginBadge />}

          {!collapsed && (
            <div className="ecosystem-strip" aria-label="Gleedwave Ecosystem">
              {ECOSYSTEM_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="eco-link-compact"
                  title={item.domain}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight size={11} />
                </a>
              ))}
            </div>
          )}
        </div>
      </aside>

      <div className="studio-main-wrap">
        <header className="mobile-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              id="mobile-menu-btn"
              type="button"
              className="studio-icon-btn"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <Link to="/" className="gw-brand-lockup brand-title">
              <GleedwaveEmblem size={22} />
              <span>Gleedwave Studio</span>
            </Link>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              id="mobile-theme-btn"
              type="button"
              className="studio-icon-btn"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              id="mobile-brain-btn"
              type="button"
              className="studio-icon-btn"
              onClick={() => setBrainOpen(true)}
              aria-label="Open Brain"
            >
              <Brain size={16} />
            </button>
            <button
              id="mobile-command-btn"
              type="button"
              className="studio-icon-btn"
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

      <BrainDrawer
        open={brainOpen}
        onClose={() => setBrainOpen(false)}
      />

      <StudioUtilityModals
        activeModal={utilityModal}
        onClose={() => setUtilityModal(null)}
        recentProjects={recentProjects}
        onOpenBrain={() => setBrainOpen(true)}
      />

      <StockPhotoAttributionToast />
    </div>
  );
}
