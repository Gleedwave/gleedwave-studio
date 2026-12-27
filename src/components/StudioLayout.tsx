import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  Plus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Home,
  Sparkles,
  Bot,
  FolderKanban,
  Library,
  Bell,
  Settings,
  Search,
  MoreHorizontal,
  Sun,
  Moon,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  ShieldAlert,
  Brain,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/studioTools';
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
  listRecentProjects,
  subscribeRecentProjects,
  type StudioProjectSummary,
} from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { getProjectRoute } from '../utils/studioRouter';

const RECENT_COLLAPSED_COUNT = 4;

const CREATIVE_SUITE_ITEMS: {
  id: string;
  label: string;
  typeLabel: string;
  path: string;
}[] = [
  { id: 'cut', label: 'Cut', typeLabel: 'Video', path: '/cut' },
  { id: 'photo', label: 'Photo', typeLabel: 'Image', path: '/photo' },
  { id: 'audio', label: 'Audio', typeLabel: 'Sound', path: '/audio' },
  { id: 'board', label: 'Board', typeLabel: 'Whiteboard', path: '/board' },
  { id: 'stage', label: 'Stage', typeLabel: '3D', path: '/stage' },
  { id: 'code', label: 'Code', typeLabel: 'Sandbox', path: '/code' },
];

export function StudioLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModalKind>(null);
  const [suiteExpanded, setSuiteExpanded] = useState(true);
  const [recentExpanded, setRecentExpanded] = useState(true);
  const [showMoreRecent, setShowMoreRecent] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => readPinnedIds());

  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { prefs, toggleSidebarCollapsed, toggleTheme } = useStudioPrefs();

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
    if (!profileMenuOpen) return;
    const onOutsideClick = (event: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    const activeTool = STUDIO_TOOLS.find((tool) => location.pathname.startsWith(tool.path));
    if (location.pathname === '/brain') {
      document.title = 'Agents — Gleedwave Studio';
    } else if (location.pathname === '/showcase') {
      document.title = 'Library — Gleedwave Studio';
    } else if (location.pathname === '/brand-kit') {
      document.title = 'Collections — Gleedwave Studio';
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
    ? displayProjects.slice(0, 10)
    : displayProjects.slice(0, RECENT_COLLAPSED_COUNT);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
  const newProjectShortcut = isMac ? '⌘N' : 'Ctrl+N';

  const displayName = prefs.displayName.trim() || 'Dingnoei';
  const userInitial = displayName.charAt(0).toUpperCase();
  const userHandle = `@${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'creator'}`;
  const isStudioHome = location.pathname === '/';
  const isolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  return (
    <div className={`studio-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="studio-left-sidebar"
        className={`studio-sidebar gw-left-sidebar ${mobileSidebarOpen ? 'open' : ''} ${
          collapsed ? 'collapsed' : ''
        }`}
        aria-label="Studio navigation"
      >
        {/* 1. Top Brand Header */}
        <div className="gw-sb-header">
          {!collapsed && (
            <Link
              id="nav-brand-home"
              to="/"
              className="gw-sb-brand"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <span className="gw-sb-brand-icon" aria-hidden="true">
                <GleedwaveEmblem size={24} />
              </span>
              <span className="gw-sb-brand-name">Gleedwave Studio</span>
            </Link>
          )}

          <button
            id="sidebar-collapse-toggle"
            type="button"
            className="gw-sb-icon-btn"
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
            {mobileSidebarOpen ? (
              <X size={16} />
            ) : collapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <PanelLeftClose size={16} />
            )}
          </button>
        </div>

        {/* 2. Primary "+ New project" button with shortcut hint */}
        <div className="gw-sb-new-wrap">
          <button
            id="sidebar-new-project-btn"
            type="button"
            className="gw-sb-new-btn"
            onClick={() => {
              setMobileSidebarOpen(false);
              setUtilityModal('new-project');
            }}
            title={`New project (${newProjectShortcut})`}
          >
            <span className="gw-sb-new-left">
              <Plus size={16} strokeWidth={2.3} />
              {!collapsed && <span>New project</span>}
            </span>
            {!collapsed && <kbd className="gw-sb-shortcut">{newProjectShortcut}</kbd>}
          </button>
        </div>

        {/* 3. Scrollable Nav + CREATIVE SUITE + RECENT */}
        <div className="gw-sb-scroll">
          {/* Main Navigation */}
          <nav className="gw-sb-main-nav" aria-label="Main navigation">
            <Link
              id="nav-home"
              to="/"
              className="gw-sb-nav-item"
              onClick={() => setMobileSidebarOpen(false)}
              title="Home"
            >
              <span className="gw-sb-nav-icon">
                <Home size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Home</span>}
            </Link>

            <Link
              id="nav-studio"
              to="/"
              className={`gw-sb-nav-item ${isStudioHome ? 'active-studio' : ''}`}
              onClick={() => setMobileSidebarOpen(false)}
              title="Studio"
              aria-current={isStudioHome ? 'page' : undefined}
            >
              <span className="gw-sb-nav-icon">
                <Sparkles size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Studio</span>}
            </Link>

            <NavLink
              id="nav-agents"
              to="/brain"
              className={({ isActive }) =>
                `gw-sb-nav-item ${isActive ? 'active-studio' : ''}`
              }
              onClick={() => setMobileSidebarOpen(false)}
              title="Agents"
            >
              <span className="gw-sb-nav-icon">
                <Bot size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Agents</span>}
            </NavLink>

            <NavLink
              id="nav-collections"
              to="/brand-kit"
              className={({ isActive }) =>
                `gw-sb-nav-item ${isActive ? 'active-studio' : ''}`
              }
              onClick={() => setMobileSidebarOpen(false)}
              title="Collections"
            >
              <span className="gw-sb-nav-icon">
                <FolderKanban size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Collections</span>}
            </NavLink>

            <NavLink
              id="nav-library"
              to="/showcase"
              className={({ isActive }) =>
                `gw-sb-nav-item ${isActive ? 'active-studio' : ''}`
              }
              onClick={() => setMobileSidebarOpen(false)}
              title="Library"
            >
              <span className="gw-sb-nav-icon">
                <Library size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Library</span>}
            </NavLink>

            <button
              id="nav-notifications"
              type="button"
              className={`gw-sb-nav-item ${utilityModal === 'activity' ? 'active-studio' : ''}`}
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('activity');
              }}
              title="Notifications"
            >
              <span className="gw-sb-nav-icon">
                <Bell size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Notifications</span>}
            </button>

            <button
              id="nav-settings"
              type="button"
              className={`gw-sb-nav-item ${utilityModal === 'settings' ? 'active-studio' : ''}`}
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('settings');
              }}
              title="Settings"
            >
              <span className="gw-sb-nav-icon">
                <Settings size={16} />
              </span>
              {!collapsed && <span className="gw-sb-nav-label">Settings</span>}
            </button>
          </nav>

          {/* CREATIVE SUITE Collapsible Section */}
          <section
            id="sidebar-section-creative-suite"
            className="gw-sb-section"
            aria-label="Creative Suite"
          >
            {!collapsed && (
              <button
                id="sidebar-suite-toggle"
                type="button"
                className="gw-sb-section-toggle"
                onClick={() => setSuiteExpanded((prev) => !prev)}
                aria-expanded={suiteExpanded}
              >
                <span>CREATIVE SUITE</span>
                {suiteExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            )}

            {(suiteExpanded || collapsed) && (
              <nav className="gw-sb-suite-list" aria-label="Creative Suite applications">
                {CREATIVE_SUITE_ITEMS.map((tool) => (
                  <NavLink
                    key={tool.id}
                    id={`nav-${tool.id}`}
                    to={tool.path}
                    onClick={() => setMobileSidebarOpen(false)}
                    title={`${tool.label} (${tool.typeLabel})`}
                    className={({ isActive }) =>
                      `gw-sb-suite-item ${isActive ? 'active' : ''}`
                    }
                  >
                    <span className="gw-sb-nav-icon">
                      <ToolIcon toolId={tool.id} size={15} />
                    </span>
                    {!collapsed && (
                      <>
                        <span className="gw-sb-nav-label">{tool.label}</span>
                        <span className="gw-sb-type-label">{tool.typeLabel}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            )}
          </section>

          {/* RECENT Collapsible Section — directly UNDERNEATH CREATIVE SUITE */}
          {!collapsed && (
            <section
              id="sidebar-section-recent"
              className="gw-sb-section"
              aria-label="Recent projects"
            >
              <button
                id="sidebar-recent-collapse"
                type="button"
                className="gw-sb-section-toggle"
                onClick={() => setRecentExpanded((prev) => !prev)}
                aria-expanded={recentExpanded}
              >
                <span>RECENT</span>
                {recentExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>

              {recentExpanded && (
                <>
                  <div className="gw-sb-recent-list">
                    {visibleRecents.map((project) => {
                      const href = project.routeOverride ?? getProjectRoute(project);
                      return (
                        <button
                          key={project.id}
                          type="button"
                          className="gw-sb-recent-item"
                          onClick={() => {
                            setMobileSidebarOpen(false);
                            navigate(href);
                          }}
                          title={project.name}
                        >
                          <span className="gw-sb-recent-icon">
                            <ToolIcon toolId={project.toolId} size={14} />
                          </span>
                          <span className="gw-sb-recent-title">{project.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {displayProjects.length > RECENT_COLLAPSED_COUNT && (
                    <button
                      id="sidebar-recent-toggle"
                      type="button"
                      className="gw-sb-show-more"
                      onClick={() => setShowMoreRecent((prev) => !prev)}
                    >
                      {showMoreRecent ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      <span>{showMoreRecent ? 'Show less' : 'Show more'}</span>
                    </button>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {/* 4. Bottom Pinned User Profile Row */}
        <div className="gw-sb-profile-wrap" ref={profileMenuRef}>
          {profileMenuOpen && !collapsed && (
            <div className="gw-sb-profile-popover" role="menu">
              <button
                type="button"
                className="gw-sb-popover-item"
                role="menuitem"
                onClick={() => {
                  toggleTheme();
                  setProfileMenuOpen(false);
                }}
              >
                {prefs.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                <span>{prefs.theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
              </button>
              <button
                type="button"
                className="gw-sb-popover-item"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setBrainOpen(true);
                }}
              >
                <Brain size={14} />
                <span>Studio Brain</span>
              </button>
              <button
                type="button"
                className="gw-sb-popover-item"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setUtilityModal('help');
                }}
              >
                <HelpCircle size={14} />
                <span>Help &amp; shortcuts</span>
              </button>
              <button
                type="button"
                className="gw-sb-popover-item"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setUtilityModal('settings');
                }}
              >
                <Settings size={14} />
                <span>Workspace settings</span>
              </button>
              <div className="gw-sb-popover-status">
                {isolated ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                <span>{isolated ? 'COEP Isolated' : 'Standard Context'}</span>
              </div>
            </div>
          )}

          <div className="gw-sb-profile-row">
            <button
              id="sidebar-profile-btn"
              type="button"
              className="gw-sb-profile-main"
              onClick={() => {
                setMobileSidebarOpen(false);
                setUtilityModal('settings');
              }}
              title={`${displayName} (${userHandle})`}
            >
              <span className="gw-sb-avatar" aria-hidden="true">
                {userInitial}
              </span>
              {!collapsed && (
                <span className="gw-sb-profile-meta">
                  <span className="gw-sb-profile-name">{displayName}</span>
                  <span className="gw-sb-profile-handle">{userHandle}</span>
                </span>
              )}
            </button>

            {!collapsed && (
              <button
                id="sidebar-profile-overflow"
                type="button"
                className="gw-sb-icon-btn"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-label="Profile options"
                aria-expanded={profileMenuOpen}
                title="More options"
              >
                <MoreHorizontal size={16} />
              </button>
            )}
          </div>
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
