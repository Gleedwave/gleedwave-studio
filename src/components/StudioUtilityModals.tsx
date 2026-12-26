import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Sun,
  Moon,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Trash2,
  Keyboard,
  Sparkles,
  Brain,
  ArrowRight,
  FolderOpen,
  Scale,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/studioTools';
import { GleedwaveEmblem } from './GleedwaveBrand';
import { ToolIcon } from './ToolIcon';
import {
  deleteProject,
  formatRelativeTime,
  type StudioProjectSummary,
} from '../utils/projectStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { useBrainStore } from '../utils/brainStore';
import {
  getProjectRoute,
  launchNewProjectInTool,
  type StudioToolId,
} from '../utils/studioRouter';

export type UtilityModalKind = null | 'new-project' | 'help' | 'activity' | 'settings';

interface StudioUtilityModalsProps {
  activeModal: UtilityModalKind;
  onClose: () => void;
  recentProjects: StudioProjectSummary[];
  onOpenBrain: () => void;
}

const PRIMARY_NEW_TOOLS: { id: StudioToolId; title: string; subtitle: string; badge: string }[] = [
  {
    id: 'canvas',
    title: 'Design',
    subtitle: 'Social posts, posters, thumbnails & pitch slides',
    badge: 'Layout',
  },
  {
    id: 'cut',
    title: 'Cut',
    subtitle: 'Multi-track timeline video editor & FFmpeg export',
    badge: 'Video',
  },
  {
    id: 'photo',
    title: 'Photo',
    subtitle: 'Layers, color grading, retouching & WebP export',
    badge: 'Image',
  },
  {
    id: 'stage',
    title: 'Stage',
    subtitle: 'Interactive Three.js 3D viewport & lighting studio',
    badge: '3D',
  },
  {
    id: 'board',
    title: 'Board',
    subtitle: 'Infinite Excalidraw whiteboard & diagrams',
    badge: 'Whiteboard',
  },
];

const SECONDARY_NEW_TOOLS: { id: StudioToolId; label: string; category: string }[] = [
  { id: 'audio', label: 'Audio', category: 'Sound' },
  { id: 'code', label: 'Code', category: 'Sandbox' },
];

export function StudioUtilityModals({
  activeModal,
  onClose,
  recentProjects,
  onOpenBrain,
}: StudioUtilityModalsProps) {
  const navigate = useNavigate();
  const { prefs, setTheme, setDisplayName } = useStudioPrefs();
  const { brain, setEnabled: setBrainEnabled } = useBrainStore();

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, onClose]);

  if (!activeModal) return null;

  const isolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const handlePickNewTool = async (toolId: StudioToolId) => {
    onClose();
    await launchNewProjectInTool(toolId, navigate);
  };

  return (
    <div
      id={`studio-modal-${activeModal}`}
      className="studio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={
        activeModal === 'new-project'
          ? 'New project picker'
          : activeModal === 'help'
            ? 'Studio help and shortcuts'
            : activeModal === 'activity'
              ? 'Recent Studio activity'
              : 'Studio settings'
      }
      onClick={onClose}
    >
      <div
        className={`studio-modal-card ${activeModal === 'new-project' ? 'studio-modal-picker' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {activeModal === 'new-project' && (
          <>
            <div className="studio-modal-header">
              <div>
                <h2 className="studio-modal-title">New project</h2>
                <p className="studio-modal-sub">
                  Choose a Studio workspace to start a fresh local-first project.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={onClose}
                aria-label="Close new project picker"
              >
                <X size={16} />
              </button>
            </div>

            <div className="new-project-grid">
              {PRIMARY_NEW_TOOLS.map((item) => {
                const toolMeta = STUDIO_TOOLS.find((t) => t.id === item.id);
                return (
                  <button
                    key={item.id}
                    id={`new-project-pick-${item.id}`}
                    type="button"
                    className="new-project-option"
                    onClick={() => void handlePickNewTool(item.id)}
                  >
                    <span
                      className="new-project-icon"
                      style={{ color: toolMeta?.accent ?? 'var(--accent)' }}
                    >
                      <ToolIcon toolId={item.id} size={18} />
                    </span>
                    <span className="new-project-copy">
                      <span className="new-project-name-row">
                        <span className="new-project-name">{item.title}</span>
                        <span className="new-project-badge">{item.badge}</span>
                      </span>
                      <span className="new-project-desc">{item.subtitle}</span>
                    </span>
                    <ArrowRight size={15} className="new-project-arrow" />
                  </button>
                );
              })}
            </div>

            <div className="new-project-secondary">
              <span className="new-project-secondary-label">Also in Studio</span>
              <div className="new-project-secondary-btns">
                {SECONDARY_NEW_TOOLS.map((item) => (
                  <button
                    key={item.id}
                    id={`new-project-pick-${item.id}`}
                    type="button"
                    className="brain-ghost-btn"
                    onClick={() => void handlePickNewTool(item.id)}
                  >
                    <ToolIcon toolId={item.id} size={14} />
                    <span>{item.label}</span>
                    <span className="muted-inline">({item.category})</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {activeModal === 'help' && (
          <>
            <div className="studio-modal-header">
              <div>
                <h2 className="studio-modal-title">Studio Help &amp; Shortcuts</h2>
                <p className="studio-modal-sub">
                  Local-first browser creative suite — zero backend required.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={onClose}
                aria-label="Close help"
              >
                <X size={16} />
              </button>
            </div>

            <div className="studio-modal-body">
              <div className="studio-about-banner">
                <GleedwaveEmblem size={42} alt="Gleedwave Studio emblem" />
                <div className="studio-about-copy">
                  <span className="studio-about-name">Gleedwave Studio</span>
                  <span className="studio-about-sub">
                    studio.gleedwave.ai · Local-first creative suite for Cut, Audio, Stage, Design,
                    Photo, Board, and Code.
                  </span>
                </div>
              </div>

              <div className="utility-info-block">
                <div className="utility-block-title">
                  <Keyboard size={14} /> Keyboard Shortcuts
                </div>
                <div className="shortcut-list">
                  <div className="shortcut-row">
                    <span>Quick Jump Command Palette</span>
                    <kbd>⌘K / Ctrl+K</kbd>
                  </div>
                  <div className="shortcut-row">
                    <span>Submit Prompt on Studio Home</span>
                    <kbd>Enter</kbd>
                  </div>
                  <div className="shortcut-row">
                    <span>Close Active Drawer or Modal</span>
                    <kbd>Esc</kbd>
                  </div>
                </div>
              </div>

              <div className="utility-info-block">
                <div className="utility-block-title">
                  <Sparkles size={14} /> Prompt &amp; File Smart Routing
                </div>
                <p className="utility-paragraph">
                  Type any creative goal in the Studio Home prompt bar or drop a local image, video,
                  or audio file. Studio automatically infers whether to open Design, Cut, Photo,
                  Stage, Board, Audio, or Code and applies your active Brain brand context.
                </p>
              </div>

              <div className="utility-info-block">
                <div className="utility-block-title">
                  {isolated ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />} Cross-Origin
                  Isolation
                </div>
                <p className="utility-paragraph">
                  Status:{' '}
                  <strong>
                    {isolated ? 'Active (SharedArrayBuffer ready)' : 'Standard mode'}
                  </strong>
                  . Self-hosted FFmpeg.wasm and R2-hosted WASM engine workers run safely under
                  COOP/COEP headers.
                </p>
              </div>

              <div className="utility-info-block">
                <div className="utility-block-title">
                  <Scale size={14} /> Open Source &amp; Third-Party Notices
                </div>
                <p className="utility-paragraph">
                  Gleedwave Studio incorporates open-source components and assets. Full license
                  texts and NOTICE files ship in <code>OPEN_SOURCE_CREDITS.md</code> and{' '}
                  <code>THIRD_PARTY_LICENSES/</code>.
                </p>
                <ul className="studio-oss-list">
                  <li>
                    <strong>WASM Engine Components (MIT OR Apache-2.0):</strong> Includes modules
                    derived from open-source SoundCraft, TextureCraft, FilmCraft, and Craft Anything
                    by the ArtCraft team and contributors (Copyright © 2026 ArtCraft Team and
                    contributors). Gleedwave Studio is an independent product and is not affiliated
                    with or endorsed by ArtCraft.
                  </li>
                  <li>
                    <strong>Templates, Fonts &amp; 3D Assets:</strong> Canvix &amp; OpenTempl (MIT),
                    Kenney, Quaternius &amp; Poly Haven (CC0-1.0), and Google Fonts / SIL OFL 1.1
                    catalogs.
                  </li>
                </ul>
              </div>
            </div>
          </>
        )}

        {activeModal === 'activity' && (
          <>
            <div className="studio-modal-header">
              <div>
                <h2 className="studio-modal-title">Studio Activity</h2>
                <p className="studio-modal-sub">
                  {recentProjects.length} auto-saved local{' '}
                  {recentProjects.length === 1 ? 'project' : 'projects'} on this device.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={onClose}
                aria-label="Close activity"
              >
                <X size={16} />
              </button>
            </div>

            <div className="studio-modal-body">
              {recentProjects.length === 0 ? (
                <div className="activity-empty">
                  <FolderOpen size={20} />
                  <div>
                    <div className="activity-empty-title">No saved activity yet</div>
                    <div className="activity-empty-sub">
                      Launch any starter card or create a project — changes auto-save locally via
                      IndexedDB.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="activity-list">
                  {recentProjects.map((proj) => {
                    const tool = STUDIO_TOOLS.find((t) => t.id === proj.toolId);
                    return (
                      <div key={proj.id} className="activity-row">
                        <button
                          type="button"
                          className="activity-row-main"
                          onClick={() => {
                            onClose();
                            navigate(getProjectRoute(proj));
                          }}
                        >
                          <span className="activity-row-icon">
                            <ToolIcon
                              toolId={proj.toolId}
                              size={15}
                              color={tool?.accent ?? 'var(--accent)'}
                            />
                          </span>
                          <span className="activity-row-copy">
                            <span className="activity-row-name">{proj.name}</span>
                            <span className="activity-row-meta">
                              {tool?.shortName ?? proj.toolId}
                              {proj.summary ? ` · ${proj.summary}` : ''} ·{' '}
                              <Clock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                              {formatRelativeTime(proj.updatedAt)}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="studio-icon-btn brain-delete-btn"
                          aria-label={`Remove ${proj.name}`}
                          onClick={() => void deleteProject(proj.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {activeModal === 'settings' && (
          <>
            <div className="studio-modal-header">
              <div>
                <h2 className="studio-modal-title">Settings</h2>
                <p className="studio-modal-sub">
                  Appearance, workspace profile, and Brain defaults.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={onClose}
                aria-label="Close settings"
              >
                <X size={16} />
              </button>
            </div>

            <div className="studio-modal-body">
              <div className="settings-group">
                <span className="brain-field-label">Appearance Theme</span>
                <div className="theme-segmented" role="radiogroup" aria-label="Studio theme">
                  <button
                    id="settings-theme-dark"
                    type="button"
                    role="radio"
                    aria-checked={prefs.theme === 'dark'}
                    className={`theme-seg-btn ${prefs.theme === 'dark' ? 'active' : ''}`}
                    onClick={() => setTheme('dark')}
                  >
                    <Moon size={15} />
                    <span>Dark</span>
                  </button>
                  <button
                    id="settings-theme-light"
                    type="button"
                    role="radio"
                    aria-checked={prefs.theme === 'light'}
                    className={`theme-seg-btn ${prefs.theme === 'light' ? 'active' : ''}`}
                    onClick={() => setTheme('light')}
                  >
                    <Sun size={15} />
                    <span>Light</span>
                  </button>
                </div>
              </div>

              <label className="brain-field">
                <span className="brain-field-label">Display Name (Studio Greeting)</span>
                <input
                  id="settings-display-name"
                  type="text"
                  className="brain-input"
                  value={prefs.displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Dingnoei"
                />
              </label>

              <div className="settings-brain-row">
                <div className="settings-brain-copy">
                  <span className="settings-brain-title">
                    <Brain size={15} /> Active Brain Context
                  </span>
                  <span className="settings-brain-sub">
                    Automatically pass your active brand kit and notes into prompt starters.
                  </span>
                </div>
                <label className="studio-switch">
                  <input
                    type="checkbox"
                    checked={brain.enabled}
                    onChange={(e) => setBrainEnabled(e.target.checked)}
                  />
                  <span>{brain.enabled ? 'On' : 'Off'}</span>
                </label>
              </div>

              <div className="settings-footer-row">
                <button
                  type="button"
                  className="brain-ghost-btn"
                  onClick={() => {
                    onClose();
                    onOpenBrain();
                  }}
                >
                  <Brain size={14} /> Manage Brain Kits
                </button>
                <span className="mono settings-coi-tag">
                  COI: {isolated ? 'isolated' : 'standard'}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
