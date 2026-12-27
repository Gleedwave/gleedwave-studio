import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sun,
  Moon,
  Paperclip,
  Globe,
  Sparkles,
  SlidersHorizontal,
  Mic,
  MicOff,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Share2,
  MoreHorizontal,
  Search,
  Plus,
  Pin,
  Loader2,
  Check,
  Brain,
  Palette,
  Settings,
  HelpCircle,
  Film,
  Layers,
  AudioWaveform,
  PenTool,
  Box,
} from 'lucide-react';
import { ToolIcon } from '../components/ToolIcon';
import { STUDIO_TOOLS } from '../data/studioTools';
import {
  formatCompactRelativeTime,
  mergeHomeProjects,
  readPinnedIds,
  subscribePinnedProjects,
  togglePinnedProject,
  type HomeProjectItem,
} from '../data/studioHomeData';
import {
  listRecentProjects,
  subscribeRecentProjects,
  type StudioProjectSummary,
} from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { getActiveBrainContext, useBrainStore } from '../utils/brainStore';
import {
  getProjectRoute,
  inferToolFromPrompt,
  launchPromptInStudio,
  launchUploadedFileInStudio,
  type StudioHandoffState,
  type StudioToolId,
} from '../utils/studioRouter';

interface QuickLaunchCardDef {
  id: string;
  title: string;
  subtitle: string;
  toolId: StudioToolId;
  path: string;
  tint: 'violet' | 'rose' | 'emerald' | 'sky' | 'amber';
  starterKey?: StudioHandoffState['studioStarter'];
}

const QUICK_LAUNCH_CARDS: QuickLaunchCardDef[] = [
  {
    id: 'quick-card-video',
    title: 'Video (Cut)',
    subtitle: 'Edit video timeline · Split, trim, effects',
    toolId: 'cut',
    path: '/cut',
    tint: 'violet',
    starterKey: 'quick-video',
  },
  {
    id: 'quick-card-design',
    title: 'Design & Photo',
    subtitle: 'Create layouts · Templates and filters',
    toolId: 'canvas',
    path: '/design',
    tint: 'rose',
    starterKey: 'social-post',
  },
  {
    id: 'quick-card-audio',
    title: 'Audio (Sound)',
    subtitle: 'Multi-track DAW · Voice, music, soundscapes',
    toolId: 'audio',
    path: '/audio',
    tint: 'emerald',
  },
  {
    id: 'quick-card-web',
    title: 'Web (AI Builder)',
    subtitle: '24 Website templates · Visual & AI builder',
    toolId: 'web',
    path: '/web',
    tint: 'violet',
  },
  {
    id: 'quick-card-board',
    title: 'Whiteboard (Board)',
    subtitle: 'Collaborate freely · Flowcharts & brainstorming',
    toolId: 'board',
    path: '/board',
    tint: 'sky',
  },
  {
    id: 'quick-card-stage',
    title: '3D Scene (Stage)',
    subtitle: 'Build in 3D · Models, textures, lighting',
    toolId: 'stage',
    path: '/stage',
    tint: 'amber',
    starterKey: 'mockup',
  },
];

const SLASH_COMMANDS: {
  cmd: string;
  label: string;
  desc: string;
  toolId: StudioToolId;
  path: string;
}[] = [
  { cmd: '/cut', label: 'Cut', desc: 'Open video timeline editor', toolId: 'cut', path: '/cut' },
  {
    cmd: '/design',
    label: 'Design',
    desc: 'Create layouts, posters & templates',
    toolId: 'canvas',
    path: '/design',
  },
  {
    cmd: '/photo',
    label: 'Photo',
    desc: 'Retouch, color grade & filter images',
    toolId: 'photo',
    path: '/photo',
  },
  {
    cmd: '/audio',
    label: 'Audio',
    desc: 'Multi-track DAW & waveform studio',
    toolId: 'audio',
    path: '/audio',
  },
  {
    cmd: '/web',
    label: 'Web',
    desc: 'Website templates & AI visual builder',
    toolId: 'web',
    path: '/web',
  },
  {
    cmd: '/board',
    label: 'Board',
    desc: 'Infinite whiteboard & flowcharts',
    toolId: 'board',
    path: '/board',
  },
  {
    cmd: '/stage',
    label: 'Stage',
    desc: 'Interactive 3D WebGL scene editor',
    toolId: 'stage',
    path: '/stage',
  },
  {
    cmd: '/code',
    label: 'Code',
    desc: 'Live HTML/CSS/JS sandbox',
    toolId: 'code',
    path: '/code',
  },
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

type RightTab = 'all' | 'pinned' | 'shared';

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function QuickCardBadgeIcon({ toolId }: { toolId: StudioToolId }) {
  switch (toolId) {
    case 'cut':
      return <Film size={19} strokeWidth={1.9} />;
    case 'canvas':
      return <Layers size={19} strokeWidth={1.9} />;
    case 'audio':
      return <AudioWaveform size={19} strokeWidth={1.9} />;
    case 'board':
      return <PenTool size={19} strokeWidth={1.9} />;
    case 'stage':
      return <Box size={19} strokeWidth={1.9} />;
    default:
      return <ToolIcon toolId={toolId} size={19} />;
  }
}

/**
 * Pure SVG/CSS miniature project preview per tool type (100% same-origin & COEP-safe).
 */
function ProjectPreviewThumb({ toolId }: { toolId: string }) {
  if (toolId === 'board') {
    return (
      <div className="gsh3-thumb gsh3-thumb-board" aria-hidden="true">
        <svg viewBox="0 0 220 78" fill="none" className="gsh3-thumb-svg">
          <rect x="16" y="16" width="54" height="22" rx="6" className="gsh3-svg-node-a" />
          <rect x="92" y="12" width="54" height="22" rx="6" className="gsh3-svg-node-b" />
          <rect x="150" y="44" width="54" height="22" rx="6" className="gsh3-svg-node-c" />
          <rect x="44" y="48" width="58" height="20" rx="6" className="gsh3-svg-node-d" />
          <path
            d="M70 27H92M119 34V54H150M73 38V48"
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (toolId === 'audio') {
    const bars = [14, 26, 38, 22, 48, 34, 56, 28, 42, 60, 32, 46, 24, 52, 36, 28, 44, 18, 30, 22];
    return (
      <div className="gsh3-thumb gsh3-thumb-audio" aria-hidden="true">
        <div className="gsh3-wave-bars">
          {bars.map((h, i) => (
            <span
              key={i}
              className={`gsh3-wave-bar ${i % 3 === 0 ? 'accent' : ''}`}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (toolId === 'stage') {
    return (
      <div className="gsh3-thumb gsh3-thumb-stage" aria-hidden="true">
        <svg viewBox="0 0 220 78" fill="none" className="gsh3-thumb-svg">
          <ellipse cx="110" cy="62" rx="56" ry="9" fill="currentColor" fillOpacity="0.12" />
          <polygon
            points="110,12 146,30 110,48 74,30"
            className="gsh3-svg-cube-top"
          />
          <polygon
            points="74,30 110,48 110,66 74,48"
            className="gsh3-svg-cube-left"
          />
          <polygon
            points="146,30 110,48 110,66 146,48"
            className="gsh3-svg-cube-right"
          />
        </svg>
      </div>
    );
  }

  if (toolId === 'cut') {
    return (
      <div className="gsh3-thumb gsh3-thumb-cut" aria-hidden="true">
        <div className="gsh3-cut-tracks">
          <div className="gsh3-cut-track">
            <span className="gsh3-cut-clip a" style={{ width: '44%' }} />
            <span className="gsh3-cut-clip b" style={{ width: '36%' }} />
          </div>
          <div className="gsh3-cut-track">
            <span className="gsh3-cut-clip c" style={{ width: '28%', marginLeft: '14%' }} />
            <span className="gsh3-cut-clip d" style={{ width: '42%' }} />
          </div>
          <div className="gsh3-cut-playhead" />
        </div>
      </div>
    );
  }

  if (toolId === 'photo') {
    return (
      <div className="gsh3-thumb gsh3-thumb-photo" aria-hidden="true">
        <div className="gsh3-photo-frame">
          <span className="gsh3-photo-orb" />
          <span className="gsh3-photo-typo">Aa</span>
          <span className="gsh3-photo-lines" />
        </div>
      </div>
    );
  }

  return (
    <div className="gsh3-thumb gsh3-thumb-design" aria-hidden="true">
      <div className="gsh3-design-card">
        <span className="gsh3-design-pill" />
        <span className="gsh3-design-headline" />
        <span className="gsh3-design-sub" />
      </div>
    </div>
  );
}

export default function StudioHome() {
  const navigate = useNavigate();
  const { prefs, toggleTheme } = useStudioPrefs();
  const { brain, activeKit } = useBrainStore();

  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [webSearchOn, setWebSearchOn] = useState(false);
  const [deepThinkOn, setDeepThinkOn] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [topOverflowOpen, setTopOverflowOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const [rightSearch, setRightSearch] = useState('');
  const [rightTab, setRightTab] = useState<RightTab>('all');
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => readPinnedIds());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);
  const topOverflowRef = useRef<HTMLDivElement | null>(null);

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
    if (!workspaceMenuOpen && !topOverflowOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) {
        setWorkspaceMenuOpen(false);
      }
      if (topOverflowRef.current && !topOverflowRef.current.contains(target)) {
        setTopOverflowOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWorkspaceMenuOpen(false);
        setTopOverflowOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [workspaceMenuOpen, topOverflowOpen]);

  const allHomeProjects = useMemo(
    () => mergeHomeProjects(recentProjects, pinnedIds),
    [recentProjects, pinnedIds],
  );

  const filteredRightProjects = useMemo(() => {
    const q = rightSearch.trim().toLowerCase();
    return allHomeProjects.filter((item) => {
      if (rightTab === 'pinned' && !item.pinned) return false;
      if (rightTab === 'shared' && !item.shared) return false;
      if (!q) return true;
      const tool = STUDIO_TOOLS.find((t) => t.id === item.toolId);
      const haystack = `${item.name} ${item.summary ?? ''} ${tool?.shortName ?? ''} ${tool?.category ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allHomeProjects, rightSearch, rightTab]);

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

  const displayName = prefs.displayName.trim() || 'Dingnoei';
  const greetingPrefix = getGreetingPrefix();

  const handleOpenNewProject = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-new-project'));
  };

  const handleOpenBrain = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-brain'));
  };

  const handleOpenSettings = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-settings'));
  };

  const handleOpenHelp = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-help'));
  };

  const handleShareWorkspace = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1800);
  };

  const handleQuickCardClick = (card: QuickLaunchCardDef) => {
    const brainContext = getActiveBrainContext();
    navigate(card.path, {
      state: {
        studioStarter: card.starterKey,
        brainContext,
      } satisfies StudioHandoffState,
    });
  };

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;

    if (trimmed.startsWith('/')) {
      const exact = SLASH_COMMANDS.find(
        (c) => c.cmd === trimmed.toLowerCase() || trimmed.toLowerCase().startsWith(`${c.cmd} `),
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
          setVoiceNote('Microphone unavailable — type your prompt instead');
          window.setTimeout(() => setVoiceNote(null), 2600);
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
        // Fall through to local voice input notice
      }
    }

    setListening(true);
    setVoiceNote('Voice input active — click mic to stop or type below');
    promptInputRef.current?.focus();
  };

  const handleOpenProject = (item: HomeProjectItem) => {
    const href = item.routeOverride ?? getProjectRoute(item);
    navigate(href);
  };

  return (
    <div id="studio-home-3col" className="gsh3-workspace">
      {/* Column 2: Center Main Workspace */}
      <div id="studio-center-workspace" className="gsh3-center-col">
        {/* Top Utility Bar */}
        <header className="gsh3-topbar">
          <div className="gsh3-topbar-left" ref={workspaceMenuRef}>
            <button
              id="workspace-switcher-btn"
              type="button"
              className="gsh3-ws-switcher"
              onClick={() => setWorkspaceMenuOpen((prev) => !prev)}
              aria-expanded={workspaceMenuOpen}
              aria-haspopup="menu"
            >
              <span>Gleedwave Studio</span>
              <ChevronDown size={14} />
            </button>

            {workspaceMenuOpen && (
              <div className="gsh3-dropdown-menu" role="menu">
                <div className="gsh3-dropdown-label">Workspace</div>
                <button
                  type="button"
                  className="gsh3-dropdown-item active"
                  role="menuitem"
                  onClick={() => setWorkspaceMenuOpen(false)}
                >
                  <Sparkles size={14} />
                  <span>Gleedwave Studio</span>
                  <Check size={13} className="gsh3-dropdown-check" />
                </button>
                <button
                  type="button"
                  className="gsh3-dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    navigate('/design');
                  }}
                >
                  <Palette size={14} />
                  <span>Design Studio</span>
                </button>
                <button
                  type="button"
                  className="gsh3-dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    handleOpenBrain();
                  }}
                >
                  <Brain size={14} />
                  <span>
                    {brain.enabled && activeKit ? `Brain · ${activeKit.name}` : 'Studio Brain'}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="gsh3-topbar-right">
            <span
              id="private-workspace-pill"
              className="gsh3-status-pill"
              title="All projects run locally in your browser under Cross-Origin Isolation"
            >
              <span className="gsh3-status-dot" aria-hidden="true" />
              <span>Private workspace</span>
            </span>

            <button
              id="home-theme-toggle"
              type="button"
              className="gsh3-top-btn"
              onClick={toggleTheme}
              aria-label={
                prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
              }
              title={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {prefs.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              id="home-share-btn"
              type="button"
              className="gsh3-top-btn"
              onClick={() => void handleShareWorkspace()}
              aria-label="Share or export workspace link"
              title={shareCopied ? 'Link copied' : 'Share / Export'}
            >
              {shareCopied ? <Check size={15} /> : <Share2 size={15} />}
            </button>

            <div className="gsh3-overflow-wrap" ref={topOverflowRef}>
              <button
                id="home-overflow-btn"
                type="button"
                className="gsh3-top-btn"
                onClick={() => setTopOverflowOpen((prev) => !prev)}
                aria-label="Workspace actions"
                aria-expanded={topOverflowOpen}
                title="More actions"
              >
                <MoreHorizontal size={16} />
              </button>

              {topOverflowOpen && (
                <div className="gsh3-dropdown-menu right" role="menu">
                  <button
                    type="button"
                    className="gsh3-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setTopOverflowOpen(false);
                      handleOpenSettings();
                    }}
                  >
                    <Settings size={14} />
                    <span>Workspace settings</span>
                  </button>
                  <button
                    type="button"
                    className="gsh3-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setTopOverflowOpen(false);
                      handleOpenHelp();
                    }}
                  >
                    <HelpCircle size={14} />
                    <span>Help &amp; keyboard shortcuts</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Centered Hero + 5 Horizontal Quick-Launch Cards */}
        <div className="gsh3-center-body">
          <section className="gsh3-hero" aria-labelledby="studio-home-heading">
            <div className="gsh3-orb-wrap" aria-hidden="true">
              <div className="gsh3-orb-glow" />
              <div className="gsh3-orb-sphere">
                <span className="gsh3-orb-sheen" />
              </div>
            </div>

            <h1 id="studio-home-heading" className="gsh3-hero-title">
              {greetingPrefix}, {displayName}!
            </h1>
            <p className="gsh3-hero-subtitle">What would you like to create today?</p>
          </section>

          <section
            id="studio-quick-launch"
            className="gsh3-cards-section"
            aria-label="Quick launch tools"
          >
            <div className="gsh3-cards-row">
              {QUICK_LAUNCH_CARDS.map((card) => (
                <button
                  key={card.id}
                  id={card.id}
                  type="button"
                  className={`gsh3-quick-card tint-${card.tint}`}
                  onClick={() => handleQuickCardClick(card)}
                >
                  <span className="gsh3-quick-card-top">
                    <span className={`gsh3-quick-badge tint-${card.tint}`} aria-hidden="true">
                      <QuickCardBadgeIcon toolId={card.toolId} />
                    </span>
                    <ArrowUpRight size={15} className="gsh3-quick-arrow" aria-hidden="true" />
                  </span>
                  <span className="gsh3-quick-title">{card.title}</span>
                  <span className="gsh3-quick-desc">{card.subtitle}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Bottom-Anchored Prompt / Command Bar */}
        <div id="studio-prompt-dock" className="gsh3-prompt-dock">
          {(inferredRoute || voiceNote) && (
            <div className="gsh3-prompt-status-row">
              {inferredRoute && (
                <span id="home-inferred-route" className="gsh3-status-chip">
                  <ToolIcon toolId={inferredRoute.toolId} size={12} />
                  <span>
                    Opens in <strong>{inferredRoute.label}</strong>
                  </span>
                </span>
              )}
              {voiceNote && <span className="gsh3-status-chip">{voiceNote}</span>}
            </div>
          )}

          {slashSuggestions.length > 0 && (
            <div className="gsh3-slash-menu" role="listbox" aria-label="Tool commands">
              {slashSuggestions.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  className="gsh3-slash-item"
                  onClick={() => navigate(item.path)}
                >
                  <span className="gsh3-slash-icon">
                    <ToolIcon toolId={item.toolId} size={14} />
                  </span>
                  <span className="gsh3-slash-cmd">{item.cmd}</span>
                  <span className="gsh3-slash-desc">{item.desc}</span>
                </button>
              ))}
            </div>
          )}

          <form
            id="home-prompt-form"
            className="gsh3-prompt-card"
            onSubmit={(e) => void handlePromptSubmit(e)}
          >
            <input
              ref={fileInputRef}
              id="home-file-upload-input"
              type="file"
              accept="image/*,video/*,audio/*"
              className="sr-only"
              onChange={(e) => void handleFileChange(e)}
            />

            <input
              ref={promptInputRef}
              id="home-prompt-input"
              type="text"
              className="gsh3-prompt-input"
              placeholder="Describe your idea, or type / for tools..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              autoComplete="off"
            />

            <div className="gsh3-prompt-toolbar">
              <div className="gsh3-prompt-pills">
                <button
                  id="prompt-pill-attach"
                  type="button"
                  className="gsh3-pill-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={submitting}
                >
                  <Paperclip size={13} />
                  <span>Attach</span>
                </button>

                <button
                  id="prompt-pill-web-search"
                  type="button"
                  className={`gsh3-pill-btn ${webSearchOn ? 'active' : ''}`}
                  onClick={() => setWebSearchOn((prev) => !prev)}
                  aria-pressed={webSearchOn}
                >
                  <Globe size={13} />
                  <span>Web search</span>
                </button>

                <button
                  id="prompt-pill-deep-think"
                  type="button"
                  className={`gsh3-pill-btn ${deepThinkOn ? 'active' : ''}`}
                  onClick={() => setDeepThinkOn((prev) => !prev)}
                  aria-pressed={deepThinkOn}
                >
                  <Sparkles size={13} />
                  <span>Deep think</span>
                </button>

                <button
                  id="prompt-pill-options"
                  type="button"
                  className={`gsh3-pill-btn ${brain.enabled ? 'active' : ''}`}
                  onClick={handleOpenBrain}
                >
                  <SlidersHorizontal size={13} />
                  <span>Options</span>
                </button>
              </div>

              <div className="gsh3-prompt-right">
                <button
                  id="home-mic-btn"
                  type="button"
                  className={`gsh3-mic-btn ${listening ? 'listening' : ''}`}
                  onClick={handleVoiceToggle}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  title={listening ? 'Stop voice input' : 'Voice input'}
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>

                <button
                  id="home-prompt-submit"
                  type="submit"
                  className={`gsh3-send-btn ${prompt.trim() ? 'ready' : ''}`}
                  disabled={!prompt.trim() || submitting}
                  aria-label="Send prompt"
                  title="Send prompt"
                >
                  {submitting ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <ArrowUp size={16} strokeWidth={2.3} />
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Column 3: Right Panel ("Recent projects & drafts") */}
      <aside
        id="studio-right-panel"
        className="gsh3-right-panel"
        aria-label="Recent projects and drafts"
      >
        <div className="gsh3-rp-header">
          <h2 className="gsh3-rp-title">Recent projects &amp; drafts</h2>

          <div className="gsh3-rp-search-wrap">
            <Search size={14} className="gsh3-rp-search-icon" aria-hidden="true" />
            <input
              id="right-panel-search"
              type="search"
              className="gsh3-rp-search"
              placeholder="Search projects..."
              value={rightSearch}
              onChange={(e) => setRightSearch(e.target.value)}
              aria-label="Search projects"
            />
          </div>

          <div
            id="right-panel-tabs"
            className="gsh3-rp-tabs"
            role="tablist"
            aria-label="Filter recent projects"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pinned', label: 'Pinned' },
                { id: 'shared', label: 'Shared' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                id={`rp-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={rightTab === tab.id}
                className={`gsh3-rp-tab ${rightTab === tab.id ? 'active' : ''}`}
                onClick={() => setRightTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="gsh3-rp-feed">
          {filteredRightProjects.length === 0 ? (
            <div className="gsh3-rp-empty">
              No matching projects found.
            </div>
          ) : (
            filteredRightProjects.map((project) => {
              const tool = STUDIO_TOOLS.find((t) => t.id === project.toolId);
              const subtitle =
                project.summary || `${tool?.shortName ?? project.toolId} · ${tool?.category ?? 'Project'}`;
              return (
                <article key={project.id} className="gsh3-project-card">
                  <div className="gsh3-project-card-head">
                    <button
                      type="button"
                      className="gsh3-project-card-main"
                      onClick={() => handleOpenProject(project)}
                    >
                      <span className="gsh3-project-title">{project.name}</span>
                      <span className="gsh3-project-sub">{subtitle}</span>
                    </button>

                    <div className="gsh3-project-card-meta">
                      <span className="gsh3-project-time">
                        {formatCompactRelativeTime(project.updatedAt)}
                      </span>
                      <button
                        type="button"
                        className={`gsh3-pin-btn ${project.pinned ? 'pinned' : ''}`}
                        onClick={() => setPinnedIds(togglePinnedProject(project.id))}
                        aria-label={project.pinned ? `Unpin ${project.name}` : `Pin ${project.name}`}
                        title={project.pinned ? 'Pinned' : 'Pin project'}
                      >
                        <Pin size={12} />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="gsh3-project-preview-btn"
                    onClick={() => handleOpenProject(project)}
                    aria-label={`Open ${project.name}`}
                  >
                    <ProjectPreviewThumb toolId={project.toolId} />
                  </button>
                </article>
              );
            })
          )}
        </div>

        <div className="gsh3-rp-footer">
          <button
            id="right-panel-create-btn"
            type="button"
            className="gsh3-rp-create-btn"
            onClick={handleOpenNewProject}
          >
            <Plus size={15} strokeWidth={2.3} />
            <span>Create new project</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
