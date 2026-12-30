import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUp,
  AudioWaveform,
  Box,
  ChevronRight,
  Clock,
  Code2,
  Cpu,
  Film,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  List,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  PenTool,
  Play,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { ToolIcon } from '../components/ToolIcon';
import { CommandPalette } from '../components/CommandPalette';
import { BrainDrawer } from '../components/BrainDrawer';
import {
  StudioUtilityModals,
  type UtilityModalKind,
} from '../components/StudioUtilityModals';
import { StockPhotoAttributionToast } from '../components/StockPhotoAttributionToast';
import {
  fetchTemplatesIndex,
  resolveTemplateAssetUrl,
  type TemplateCatalogEntry,
} from '../components/canvas/templateCatalog';
import { STUDIO_TOOLS } from '../data/studioTools';
import {
  formatCompactRelativeTime,
  mergeHomeProjects,
  readPinnedIds,
  subscribePinnedProjects,
  type HomeProjectItem,
} from '../data/studioHomeData';
import {
  listRecentProjects,
  subscribeRecentProjects,
  type StudioProjectSummary,
} from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { getActiveBrainContext } from '../utils/brainStore';
import {
  getProjectRoute,
  inferToolFromPrompt,
  launchPromptInStudio,
  launchUploadedFileInStudio,
  type StudioHandoffState,
  type StudioToolId,
} from '../utils/studioRouter';
import { fetchShowcasePosts, type ShowcasePost } from '../utils/showcaseStore';
import { WEB_TEMPLATES_CATALOG } from '../web/templateClient';
import '../styles/studioHome.css';

type ProjectFilterKey =
  | 'all'
  | 'canvas'
  | 'photo'
  | 'cut'
  | 'board'
  | 'web'
  | 'stage'
  | 'audio';

const PROJECT_FILTER_TABS: Array<{ id: ProjectFilterKey; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'canvas', label: 'Design' },
  { id: 'photo', label: 'Photo' },
  { id: 'cut', label: 'Cut' },
  { id: 'board', label: 'Board' },
  { id: 'web', label: 'Web' },
  { id: 'stage', label: 'Stage' },
  { id: 'audio', label: 'Audio' },
];

const QUICK_START_PILLS: Array<{
  id: string;
  label: string;
  path: string;
  toolId: StudioToolId;
  Icon: typeof Layers;
}> = [
  { id: 'quick-design', label: 'Design Canvas', path: '/design', toolId: 'canvas', Icon: Layers },
  { id: 'quick-photo', label: 'Edit Photo', path: '/photo', toolId: 'photo', Icon: ImageIcon },
  { id: 'quick-cut', label: 'Cut Video', path: '/cut', toolId: 'cut', Icon: Film },
  { id: 'quick-board', label: 'Sketch Board', path: '/board', toolId: 'board', Icon: PenTool },
  { id: 'quick-web', label: 'Build Web', path: '/web', toolId: 'web', Icon: Globe },
  { id: 'quick-stage', label: '3D Stage', path: '/stage', toolId: 'stage', Icon: Box },
  { id: 'quick-audio', label: 'Mix Audio', path: '/audio', toolId: 'audio', Icon: AudioWaveform },
  { id: 'quick-code', label: 'Code Studio', path: '/code', toolId: 'code', Icon: Code2 },
];

const SUITE_RAIL_LINKS: Array<{
  id: string;
  label: string;
  path: string;
  Icon: typeof Layers;
}> = [
  { id: 'design', label: 'Design', path: '/design', Icon: Layers },
  { id: 'photo', label: 'Photo', path: '/photo', Icon: ImageIcon },
  { id: 'cut', label: 'Cut', path: '/cut', Icon: Film },
  { id: 'audio', label: 'Audio', path: '/audio', Icon: AudioWaveform },
  { id: 'board', label: 'Board', path: '/board', Icon: PenTool },
  { id: 'stage', label: 'Stage', path: '/stage', Icon: Box },
  { id: 'web', label: 'Web', path: '/web', Icon: Globe },
  { id: 'code', label: 'Code', path: '/code', Icon: Code2 },
];

const SLASH_COMMANDS: Array<{
  cmd: string;
  label: string;
  desc: string;
  toolId: StudioToolId;
  path: string;
}> = [
  { cmd: '/web', label: 'Web', desc: 'Website templates & AI visual builder', toolId: 'web', path: '/web' },
  { cmd: '/design', label: 'Design', desc: 'Create layouts, posters & templates', toolId: 'canvas', path: '/design' },
  { cmd: '/board', label: 'Board', desc: 'Infinite whiteboard & flowcharts', toolId: 'board', path: '/board' },
  { cmd: '/photo', label: 'Photo', desc: 'Retouch, color grade & filter images', toolId: 'photo', path: '/photo' },
  { cmd: '/cut', label: 'Cut', desc: 'Open video timeline editor', toolId: 'cut', path: '/cut' },
  { cmd: '/audio', label: 'Audio', desc: 'Multi-track DAW & waveform studio', toolId: 'audio', path: '/audio' },
  { cmd: '/stage', label: 'Stage', desc: 'Interactive 3D WebGL scene editor', toolId: 'stage', path: '/stage' },
  { cmd: '/code', label: 'Code', desc: 'Live HTML/CSS/JS sandbox', toolId: 'code', path: '/code' },
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function ProjectMiniThumb({ toolId }: { toolId: string }) {
  if (toolId === 'board') {
    return (
      <div className="sh-svg-thumb" aria-hidden="true">
        <svg viewBox="0 0 240 135" width="100%" height="100%" fill="none">
          <rect x="24" y="28" width="66" height="30" rx="8" fill="#16161d" stroke="#2d3446" />
          <rect x="128" y="22" width="72" height="30" rx="8" fill="rgba(37,99,235,0.18)" stroke="#2563eb" />
          <rect x="92" y="82" width="84" height="30" rx="8" fill="#16161d" stroke="#2d3446" />
          <path d="M90 43H128M164 52V82" stroke="#52525b" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  if (toolId === 'audio') {
    const bars = [20, 38, 56, 30, 72, 48, 84, 42, 64, 90, 50, 68, 34, 78, 54, 40, 62, 26];
    return (
      <div className="sh-svg-thumb" aria-hidden="true" style={{ gap: 4, padding: '0 24px' }}>
        {bars.map((h, i) => (
          <span
            key={i}
            style={{
              width: 4,
              height: `${Math.round(h * 0.62)}%`,
              borderRadius: 99,
              background: i % 3 === 0 ? '#2563eb' : 'rgba(161,161,170,0.4)',
            }}
          />
        ))}
      </div>
    );
  }
  if (toolId === 'cut') {
    return (
      <div className="sh-svg-thumb" aria-hidden="true">
        <svg viewBox="0 0 240 135" width="100%" height="100%" fill="none">
          <rect x="20" y="34" width="96" height="22" rx="6" fill="rgba(37,99,235,0.28)" stroke="#2563eb" />
          <rect x="124" y="34" width="86" height="22" rx="6" fill="#16161d" stroke="#2d3446" />
          <rect x="44" y="68" width="66" height="22" rx="6" fill="#16161d" stroke="#2d3446" />
          <rect x="118" y="68" width="92" height="22" rx="6" fill="rgba(37,99,235,0.16)" stroke="#2563eb" />
          <line x1="104" y1="20" x2="104" y2="112" stroke="#2563eb" strokeWidth="2" />
        </svg>
      </div>
    );
  }
  if (toolId === 'stage') {
    return (
      <div className="sh-svg-thumb" aria-hidden="true">
        <svg viewBox="0 0 240 135" width="100%" height="100%" fill="none">
          <ellipse cx="120" cy="104" rx="58" ry="10" fill="rgba(37,99,235,0.16)" />
          <polygon points="120,24 164,46 120,68 76,46" fill="rgba(37,99,235,0.32)" stroke="#2563eb" />
          <polygon points="76,46 120,68 120,104 76,82" fill="#16161d" stroke="#2d3446" />
          <polygon points="164,46 120,68 120,104 164,82" fill="#111115" stroke="#2d3446" />
        </svg>
      </div>
    );
  }
  return (
    <div className="sh-svg-thumb" aria-hidden="true">
      <svg viewBox="0 0 240 135" width="100%" height="100%" fill="none">
        <rect x="26" y="22" width="188" height="90" rx="10" fill="#111115" stroke="#2d3446" />
        <rect x="40" y="36" width="44" height="10" rx="5" fill="rgba(37,99,235,0.28)" />
        <rect x="40" y="56" width="136" height="10" rx="4" fill="rgba(250,250,250,0.72)" />
        <rect x="40" y="74" width="100" height="7" rx="3.5" fill="rgba(161,161,170,0.35)" />
        <rect x="40" y="90" width="52" height="12" rx="5" fill="#2563eb" />
      </svg>
    </div>
  );
}

export default function StudioHome() {
  const navigate = useNavigate();
  const { prefs, toggleTheme, toggleSidebarCollapsed } = useStudioPrefs();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModalKind>(null);

  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const [projectFilter, setProjectFilter] = useState<ProjectFilterKey>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeNav, setActiveNav] = useState<'home' | 'recents' | 'templates'>('home');
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => readPinnedIds());
  const [designTemplates, setDesignTemplates] = useState<TemplateCatalogEntry[]>([]);
  const [showcasePosts, setShowcasePosts] = useState<ShowcasePost[]>([]);
  const [webGpuReady, setWebGpuReady] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recentsRef = useRef<HTMLElement | null>(null);
  const templatesRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.title = 'Gleedwave Studio — Local-First Creative Suite';
    setWebGpuReady(
      typeof navigator !== 'undefined' &&
        'gpu' in navigator &&
        Boolean((navigator as Navigator & { gpu?: unknown }).gpu),
    );
  }, []);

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
      } else if (event.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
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
  }, [mobileDrawerOpen]);

  // Fetch trending /design templates from R2 + User Showcase videos lazily
  useEffect(() => {
    let active = true;
    void fetchTemplatesIndex()
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        const curated = list.filter((t) => Boolean(t.thumbUrl)).slice(0, 4);
        setDesignTemplates(curated);
      })
      .catch(() => {});

    void fetchShowcasePosts()
      .then((posts) => {
        if (!active || !Array.isArray(posts)) return;
        setShowcasePosts(posts.slice(0, 3));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const allHomeProjects = useMemo(
    () => mergeHomeProjects(recentProjects, pinnedIds),
    [recentProjects, pinnedIds],
  );

  const filteredProjects = useMemo(() => {
    if (projectFilter === 'all') return allHomeProjects;
    return allHomeProjects.filter((item) => item.toolId === projectFilter);
  }, [allHomeProjects, projectFilter]);

  const featuredWebTemplates = useMemo(
    () => WEB_TEMPLATES_CATALOG.slice(0, 4),
    [],
  );

  const slashSuggestions = useMemo(() => {
    const trimmed = prompt.trim();
    if (!trimmed.startsWith('/')) return [];
    const q = trimmed.toLowerCase();
    return SLASH_COMMANDS.filter(
      (item) =>
        item.cmd.startsWith(q) ||
        item.label.toLowerCase().includes(q.slice(1)),
    );
  }, [prompt]);

  const inferredRoute = useMemo(() => {
    const trimmed = prompt.trim();
    if (!trimmed || trimmed.startsWith('/')) return null;
    return inferToolFromPrompt(trimmed);
  }, [prompt]);

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;

    if (trimmed.startsWith('/')) {
      const exact = SLASH_COMMANDS.find(
        (c) =>
          c.cmd === trimmed.toLowerCase() ||
          trimmed.toLowerCase().startsWith(`${c.cmd} `),
      );
      const match = exact ?? slashSuggestions[0];
      if (match) {
        const rest = trimmed.slice(match.cmd.length).trim();
        const brainContext = getActiveBrainContext();
        navigate(match.path, {
          state: {
            studioStarter: 'prompt',
            studioPrompt: rest || undefined,
            brainContext,
          } satisfies StudioHandoffState,
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      await launchPromptInStudio(trimmed, navigate);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || submitting) return;
    setSubmitting(true);
    try {
      await launchUploadedFileInStudio(file, prompt, navigate);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoiceToggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
      setVoiceNote(null);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript?.trim();
          if (transcript) {
            setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
            promptInputRef.current?.focus();
          }
        };
        rec.onerror = () => {
          setListening(false);
          setVoiceNote('Microphone unavailable');
          window.setTimeout(() => setVoiceNote(null), 2400);
        };
        rec.onend = () => {
          setListening(false);
          recognitionRef.current = null;
        };
        recognitionRef.current = rec;
        setListening(true);
        setVoiceNote('Listening…');
        rec.start();
        return;
      } catch {
        // Fallback notice below
      }
    }

    setListening(true);
    setVoiceNote('Type your idea below');
    promptInputRef.current?.focus();
  };

  const handleOpenProject = (item: HomeProjectItem) => {
    const href = item.routeOverride ?? getProjectRoute(item);
    navigate(href);
  };

  const scrollToSection = (section: 'home' | 'recents' | 'templates') => {
    setActiveNav(section);
    setMobileDrawerOpen(false);
    if (section === 'recents') {
      recentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'templates') {
      templatesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const collapsed = prefs.sidebarCollapsed;
  const usedMb = Math.min(2480, Math.max(120, recentProjects.length * 42 + 180));
  const usedPct = Math.min(100, Math.round((usedMb / 2560) * 100));

  return (
    <div
      id="studio-home-hub"
      className="sh-root"
      data-theme={prefs.theme}
    >
      {/* ===================== SLIM TOP BAR (52px) ===================== */}
      <header className="sh-topbar" aria-label="Studio Home Header">
        <div className="sh-topbar-left">
          <button
            id="mobile-menu-btn"
            type="button"
            className="sh-icon-btn sh-mobile-only"
            aria-label="Open navigation menu"
            aria-expanded={mobileDrawerOpen}
            onClick={() => setMobileDrawerOpen((v) => !v)}
          >
            {mobileDrawerOpen ? <X size={18} /> : <Menu size={18} />}
          </button>

          <button
            id="sidebar-collapse-toggle"
            type="button"
            className="sh-icon-btn sh-desktop-only"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={toggleSidebarCollapsed}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <Link id="nav-home" to="/" className="sh-brand-link">
            <GleedwaveEmblem size={24} />
            <span>Gleedwave Studio</span>
          </Link>
        </div>

        <button
          id="home-global-search-btn"
          type="button"
          className="sh-search-pill"
          aria-label="Search projects, apps, and R2 templates"
          onClick={() => setPaletteOpen(true)}
        >
          <Search size={14} />
          <span className="sh-search-pill-text">
            Search projects, apps, and R2 templates…
          </span>
          <kbd className="sh-kbd">⌘K</kbd>
        </button>

        <div className="sh-topbar-right">
          <span
            id="home-engine-status-pill"
            className="sh-engine-pill"
            title="Local-first browser compute runtime"
          >
            <span className={`sh-engine-dot ${webGpuReady ? '' : 'wasm'}`} aria-hidden="true" />
            <Cpu size={12} />
            <span>{webGpuReady ? 'WebGPU Ready' : 'WASM Mode'}</span>
          </span>

          <button
            id="home-theme-toggle"
            type="button"
            className="sh-icon-btn"
            aria-label={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={prefs.theme === 'dark' ? 'Light theme' : 'Dark theme'}
            onClick={toggleTheme}
          >
            {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            id="home-new-project-btn"
            type="button"
            className="sh-new-btn"
            onClick={() => setUtilityModal('new-project')}
          >
            <Plus size={15} strokeWidth={2.25} />
            <span>New Project</span>
          </button>
        </div>
      </header>

      {/* ===================== BODY: LEFT RAIL + MAIN ===================== */}
      <div className="sh-body">
        {mobileDrawerOpen && (
          <div
            className="sh-drawer-backdrop"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          id="studio-left-sidebar"
          className={`sh-rail ${collapsed ? 'collapsed' : ''} ${
            mobileDrawerOpen ? 'mobile-open' : ''
          }`}
          aria-label="Studio navigation"
        >
          <div className="sh-rail-scroll">
            <nav className="sh-rail-group" aria-label="Workspace">
              <button
                id="rail-home"
                type="button"
                className={`sh-rail-item ${activeNav === 'home' ? 'active' : ''}`}
                onClick={() => scrollToSection('home')}
                title="Home"
              >
                <Home size={16} />
                {!collapsed && <span>Home</span>}
              </button>
              <button
                id="rail-recents"
                type="button"
                className={`sh-rail-item ${activeNav === 'recents' ? 'active' : ''}`}
                onClick={() => scrollToSection('recents')}
                title="Recents"
              >
                <Clock size={16} />
                {!collapsed && <span>Recents</span>}
              </button>
              <button
                id="rail-templates"
                type="button"
                className={`sh-rail-item ${activeNav === 'templates' ? 'active' : ''}`}
                onClick={() => scrollToSection('templates')}
                title="Templates"
              >
                <LayoutTemplate size={16} />
                {!collapsed && <span>Templates</span>}
              </button>
              <Link
                id="rail-brand-kit"
                to="/brand-kit"
                className="sh-rail-item"
                onClick={() => setMobileDrawerOpen(false)}
                title="Brand Kit"
              >
                <Palette size={16} />
                {!collapsed && <span>Brand Kit</span>}
              </Link>
            </nav>

            <nav className="sh-rail-group" aria-label="Creative Suite">
              {!collapsed && <div className="sh-rail-label">Creative Suite</div>}
              {SUITE_RAIL_LINKS.map((app) => (
                <Link
                  key={app.id}
                  id={`rail-app-${app.id}`}
                  to={app.path}
                  className="sh-rail-item"
                  onClick={() => setMobileDrawerOpen(false)}
                  title={app.label}
                >
                  <app.Icon size={16} />
                  {!collapsed && <span>{app.label}</span>}
                </Link>
              ))}
            </nav>
          </div>

          {!collapsed && (
            <div className="sh-rail-footer">
              <div className="sh-storage-card">
                <div className="sh-storage-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <HardDrive size={13} />
                    <span>2.5 GB Free Tier</span>
                  </span>
                  <span className="sh-tabular" style={{ color: 'var(--sh-muted)', fontSize: 11 }}>
                    {usedPct}%
                  </span>
                </div>
                <div className="sh-storage-bar" role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="sh-storage-fill" style={{ width: `${usedPct}%` }} />
                </div>
                <span className="sh-storage-sub sh-tabular">
                  {(usedMb / 1024).toFixed(2)} GB of 2.50 GB R2 storage
                </span>
              </div>

              <a
                id="rail-pricing-link"
                href="/pricing"
                className="sh-pricing-link"
                onClick={(e) => {
                  e.preventDefault();
                  window.open('https://gleedwave.ai/pricing', '_blank', 'noopener,noreferrer');
                }}
              >
                <span>Upgrade to Pro</span>
                <ChevronRight size={14} />
              </a>
            </div>
          )}
        </aside>

        {/* ===================== MAIN SCROLLABLE HUB ===================== */}
        <main className="sh-main">
          <div className="sh-container">
            {/* Compact Lovable-Style Hero Launcher */}
            <section className="sh-hero" aria-labelledby="studio-home-heading">
              <div className="sh-hero-glow" aria-hidden="true" />
              <h1 id="studio-home-heading" className="sh-hero-title">
                What do you want to create?
              </h1>
              <p className="sh-hero-sub">
                Start from an idea, drop a file, or jump straight into any local-first studio app.
              </p>

              <div className="sh-command-wrap">
                <form
                  id="home-prompt-form"
                  className="sh-command-bar"
                  onSubmit={(e) => void handlePromptSubmit(e)}
                >
                  <input
                    ref={fileInputRef}
                    id="home-file-upload-input"
                    type="file"
                    accept="image/*,video/*,audio/*"
                    hidden
                    onChange={(e) => void handleFileChange(e)}
                  />
                  <div className="sh-command-input-row">
                    <Sparkles size={16} color="#2563eb" style={{ flexShrink: 0 }} />
                    <input
                      ref={promptInputRef}
                      id="home-prompt-input"
                      type="text"
                      className="sh-command-input"
                      placeholder="Describe an app, poster, or type /web, /design, /board, /photo…"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div className="sh-command-actions">
                    <div className="sh-command-left">
                      <button
                        type="button"
                        className="sh-cmd-chip"
                        onClick={() => fileInputRef.current?.click()}
                        title="Upload image, video, or audio"
                      >
                        <Paperclip size={13} />
                        <span>Attach</span>
                      </button>
                      <button
                        type="button"
                        className={`sh-cmd-chip ${listening ? 'active' : ''}`}
                        onClick={handleVoiceToggle}
                        title={listening ? 'Stop voice input' : 'Voice prompt'}
                      >
                        {listening ? <MicOff size={13} /> : <Mic size={13} />}
                        <span>{listening ? 'Stop' : 'Voice'}</span>
                      </button>
                      {inferredRoute && (
                        <span id="home-inferred-route" className="sh-inferred-pill">
                          <ToolIcon toolId={inferredRoute.toolId} size={12} />
                          <span>Opens in {inferredRoute.label}</span>
                        </span>
                      )}
                      {voiceNote && <span className="sh-inferred-pill">{voiceNote}</span>}
                    </div>
                    <button
                      id="home-prompt-submit"
                      type="submit"
                      className="sh-command-submit"
                      disabled={!prompt.trim() || submitting}
                    >
                      {submitting ? <Loader2 size={14} className="spin" /> : <ArrowUp size={14} />}
                      <span>Launch</span>
                    </button>
                  </div>
                </form>

                {slashSuggestions.length > 0 && (
                  <div className="sh-slash-menu" role="listbox" aria-label="Tool commands">
                    {slashSuggestions.map((item) => (
                      <button
                        key={item.cmd}
                        type="button"
                        className="sh-slash-item"
                        onClick={() => navigate(item.path)}
                      >
                        <ToolIcon toolId={item.toolId} size={14} />
                        <span className="sh-slash-cmd">{item.cmd}</span>
                        <span className="sh-slash-desc">{item.desc}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Single-Row Quick Start Pills (all 8 studio apps) */}
              <div className="sh-quick-pills-scroll" id="studio-quick-launch">
                <div className="sh-quick-pills" role="navigation" aria-label="Quick Start Apps">
                  {QUICK_START_PILLS.map((pill) => (
                    <Link
                      key={pill.id}
                      id={pill.id}
                      to={pill.path}
                      className="sh-quick-pill"
                    >
                      <pill.Icon size={14} />
                      <span>{pill.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </section>

            {/* ===================== RECENT PROJECTS ===================== */}
            <section
              ref={recentsRef}
              id="studio-recent-projects"
              className="sh-section"
              aria-labelledby="recent-projects-heading"
            >
              <div className="sh-section-head">
                <h2 id="recent-projects-heading" className="sh-section-title">
                  <span>Recent Projects</span>
                  <span className="sh-count-pill sh-tabular">{filteredProjects.length}</span>
                </h2>

                <div className="sh-view-toggle" role="group" aria-label="Project layout view">
                  <button
                    id="projects-view-grid"
                    type="button"
                    className={`sh-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                    aria-label="Grid view"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    id="projects-view-list"
                    type="button"
                    className={`sh-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                    aria-label="List view"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                  >
                    <List size={14} />
                  </button>
                </div>
              </div>

              <div className="sh-controls-row">
                <div className="sh-filter-tabs" role="tablist" aria-label="Filter recent projects">
                  {PROJECT_FILTER_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      id={`home-filter-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={projectFilter === tab.id}
                      className={`sh-filter-tab ${projectFilter === tab.id ? 'active' : ''}`}
                      onClick={() => setProjectFilter(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredProjects.length === 0 ? (
                <div
                  style={{
                    padding: '28px 16px',
                    borderRadius: 12,
                    border: '1px solid var(--sh-border)',
                    background: 'var(--sh-surface)',
                    textAlign: 'center',
                    color: 'var(--sh-muted)',
                    fontSize: 13,
                  }}
                >
                  No projects in this category yet. Click <strong>+ New Project</strong> to create one.
                </div>
              ) : viewMode === 'grid' ? (
                <div className="sh-projects-grid" id="home-projects-grid">
                  {filteredProjects.map((proj) => {
                    const tool = STUDIO_TOOLS.find((t) => t.id === proj.toolId);
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        className="sh-project-card"
                        onClick={() => handleOpenProject(proj)}
                      >
                        <div className="sh-project-thumb">
                          <div className="sh-project-thumb-inner">
                            <ProjectMiniThumb toolId={proj.toolId} />
                          </div>
                          <span className="sh-project-badge">
                            <ToolIcon toolId={proj.toolId} size={11} />
                            <span>{tool?.shortName ?? proj.toolId}</span>
                          </span>
                        </div>
                        <div className="sh-project-meta">
                          <span className="sh-project-title">{proj.name}</span>
                          <span className="sh-project-sub">
                            <span>{proj.summary ?? tool?.category ?? 'Project'}</span>
                            <span className="sh-tabular">
                              {formatCompactRelativeTime(proj.updatedAt)}
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="sh-projects-list" id="home-projects-list">
                  {filteredProjects.map((proj) => {
                    const tool = STUDIO_TOOLS.find((t) => t.id === proj.toolId);
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        className="sh-project-row"
                        onClick={() => handleOpenProject(proj)}
                      >
                        <div className="sh-project-row-thumb">
                          <ProjectMiniThumb toolId={proj.toolId} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="sh-project-title">{proj.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--sh-muted)' }}>
                            {proj.summary ?? tool?.tagline}
                          </div>
                        </div>
                        <span className="sh-project-row-tag">
                          <ToolIcon toolId={proj.toolId} size={12} />
                          <span>{tool?.shortName ?? proj.toolId}</span>
                        </span>
                        <span className="sh-project-row-time sh-tabular">
                          {formatCompactRelativeTime(proj.updatedAt)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ===================== FEATURED /WEB STARTERS ===================== */}
            <section
              ref={templatesRef}
              id="studio-featured-web"
              className="sh-section"
              aria-labelledby="featured-web-heading"
            >
              <div className="sh-section-head">
                <h2 id="featured-web-heading" className="sh-section-title">
                  <span>Modern /web Starters</span>
                  <span className="sh-count-pill sh-tabular">{WEB_TEMPLATES_CATALOG.length}</span>
                </h2>
                <Link to="/web" className="sh-browse-link">
                  <span>Browse all</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              <div className="sh-featured-grid">
                {featuredWebTemplates.map((tpl) => (
                  <Link
                    key={tpl.id}
                    to={`/web?template=${encodeURIComponent(tpl.id)}`}
                    className="sh-tpl-card"
                  >
                    <div className="sh-tpl-thumb">
                      <img
                        src={tpl.thumbnailUrl}
                        alt={tpl.name}
                        loading="lazy"
                        crossOrigin="anonymous"
                      />
                      <span className={`sh-tier-badge ${tpl.theme}`}>
                        {tpl.theme === 'dark' ? 'Dark' : 'Light'}
                      </span>
                    </div>
                    <div className="sh-tpl-meta">
                      <span className="sh-tpl-name">{tpl.name}</span>
                      <span className="sh-tpl-cat">{tpl.category}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* ===================== TRENDING /DESIGN TEMPLATES ===================== */}
            {designTemplates.length > 0 && (
              <section
                id="studio-featured-design"
                className="sh-section"
                aria-labelledby="featured-design-heading"
              >
                <div className="sh-section-head">
                  <h2 id="featured-design-heading" className="sh-section-title">
                    <span>Trending in /design</span>
                  </h2>
                  <Link to="/design" className="sh-browse-link">
                    <span>Browse all</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>

                <div className="sh-featured-grid">
                  {designTemplates.map((tpl) => {
                    const isPro = tpl.tier === 'pro';
                    return (
                      <Link
                        key={tpl.id}
                        to={`/design?template=${encodeURIComponent(tpl.id)}`}
                        className="sh-tpl-card"
                      >
                        <div className="sh-tpl-thumb">
                          <img
                            src={resolveTemplateAssetUrl(tpl.thumbUrl)}
                            alt={tpl.title}
                            loading="lazy"
                            crossOrigin="anonymous"
                          />
                          <span className={`sh-tier-badge ${isPro ? 'pro' : 'free'}`}>
                            {isPro ? 'Pro' : 'Free'}
                          </span>
                        </div>
                        <div className="sh-tpl-meta">
                          <span className="sh-tpl-name">{tpl.title}</span>
                          <span className="sh-tpl-cat sh-tabular">
                            {tpl.width}×{tpl.height}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ===================== USER SHOWCASE VIDEOS ===================== */}
            <section
              id="studio-user-showcase"
              className="sh-section"
              aria-labelledby="user-showcase-heading"
            >
              <div className="sh-section-head">
                <h2 id="user-showcase-heading" className="sh-section-title">
                  <span>Community Showcase</span>
                </h2>
                <Link to="/showcase" className="sh-browse-link">
                  <span>Browse all</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              <div className="sh-showcase-grid">
                {(showcasePosts.length > 0
                  ? showcasePosts
                  : [
                      {
                        id: 'showcase-reel-1',
                        title: 'Product Launch Motion Reel',
                        author: 'Gleedwave Studio',
                        likes: 128,
                      },
                      {
                        id: 'showcase-reel-2',
                        title: 'Dark SaaS Hero & Bento Walkthrough',
                        author: 'Kuro Studio',
                        likes: 94,
                      },
                      {
                        id: 'showcase-reel-3',
                        title: '3D Stage Lighting Breakdown',
                        author: 'Forma Lab',
                        likes: 76,
                      },
                    ]
                ).map((post) => (
                  <Link
                    key={post.id}
                    to="/showcase"
                    className="sh-showcase-card"
                  >
                    <div className="sh-showcase-media">
                      <div className="sh-showcase-play" aria-hidden="true">
                        <Play size={16} fill="currentColor" />
                      </div>
                    </div>
                    <div className="sh-tpl-meta">
                      <span className="sh-tpl-name">{post.title}</span>
                      <span className="sh-tpl-cat sh-tabular">
                        {'likes' in post ? `${post.likes} likes` : 'Video'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <BrainDrawer open={brainOpen} onClose={() => setBrainOpen(false)} />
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
