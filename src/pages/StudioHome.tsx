import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CloudUpload,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Clock,
  Trash2,
  FolderOpen,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/studioTools';
import { ToolIcon } from '../components/ToolIcon';
import { ExportDriveModal } from '../components/ExportDriveModal';
import {
  listRecentProjects,
  subscribeRecentProjects,
  deleteProject,
  formatRelativeTime,
  type StudioProjectSummary,
} from '../utils/projectStore';

export default function StudioHome() {
  const [exportOpen, setExportOpen] = useState(false);
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );

  useEffect(() => {
    return subscribeRecentProjects(() => {
      setRecentProjects(listRecentProjects());
    });
  }, []);

  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const handleDeleteRecent = (id: string) => {
    void deleteProject(id);
  };

  return (
    <div className="home-page">
      <section className="glass-panel home-hero" aria-labelledby="studio-home-heading">
        <div className="home-hero-copy">
          <h1 id="studio-home-heading" className="home-hero-title">
            Gleedwave Studio
          </h1>
          <p className="home-hero-desc">
            A local-first creative suite running entirely in your browser.
            FFmpeg.wasm video trimming, Three.js WebGL framing, drag-and-drop
            design layouts, Excalidraw whiteboarding, photo editing, waveform
            audio, and live sandboxes — zero backend required.
          </p>
        </div>

        <div className="home-hero-actions">
          <button
            id="home-export-drive-btn"
            type="button"
            className="btn btn-accent"
            onClick={() => setExportOpen(true)}
          >
            <CloudUpload size={15} /> Export to Drive
          </button>
          <Link id="home-launch-canvas-btn" to="/canvas" className="btn btn-primary">
            New Design <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      <section className="home-metrics" aria-label="Environment status">
        <div className="glass-panel metric-card">
          <span className="metric-label">Isolation Mode</span>
          <div
            className="metric-value"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              color: isolated ? 'var(--success-ink)' : 'var(--warn-ink)',
            }}
          >
            {isolated ? <ShieldCheck size={17} /> : <ShieldAlert size={17} />}
            {isolated ? 'crossOriginIsolated: true' : 'crossOriginIsolated: false'}
          </div>
          <span className="metric-sub">
            {isolated
              ? 'COOP/COEP active · SharedArrayBuffer ready for WASM'
              : 'Serve via Cloudflare _headers or Vite dev/preview'}
          </span>
        </div>

        <div className="glass-panel metric-card">
          <span className="metric-label">Local Storage</span>
          <div
            className="metric-value"
            style={{ display: 'flex', alignItems: 'center', gap: 7 }}
          >
            <Clock size={17} color="#2563eb" />
            {recentProjects.length === 0
              ? 'Auto-Save Ready'
              : `${recentProjects.length} Saved ${recentProjects.length === 1 ? 'Project' : 'Projects'}`}
          </div>
          <span className="metric-sub">
            Edits auto-save locally via IndexedDB + localStorage.
          </span>
        </div>

        <div className="glass-panel metric-card">
          <span className="metric-label">Quick Navigation</span>
          <div
            className="metric-value"
            style={{ display: 'flex', alignItems: 'center', gap: 7 }}
          >
            <Cpu size={17} color="#0d9488" />
            Press ⌘K / Ctrl+K Anywhere
          </div>
          <span className="metric-sub">
            Jump across all 7 studio tools, recent projects, or Gleedwave apps.
          </span>
        </div>
      </section>

      <section aria-labelledby="recent-projects-heading">
        <div className="tools-grid-header" style={{ marginBottom: 14 }}>
          <h2 id="recent-projects-heading" className="section-heading">
            Recent Projects
          </h2>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Auto-saved locally on this device
          </span>
        </div>

        {recentProjects.length === 0 ? (
          <div className="glass-panel recent-empty">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FolderOpen size={18} color="#2563eb" />
              <span>
                No saved projects yet — edit or rename any workspace below and it
                will appear here automatically.
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Link to="/canvas" className="btn btn-sm">
                Start in Canvas
              </Link>
              <Link to="/photo" className="btn btn-sm">
                Start in Photo
              </Link>
            </div>
          </div>
        ) : (
          <div className="recent-grid">
            {recentProjects.slice(0, 8).map((project) => {
              const tool = STUDIO_TOOLS.find((t) => t.id === project.toolId);
              const href = `${tool?.path ?? '/'}?project=${encodeURIComponent(project.id)}`;
              return (
                <div key={project.id} className="glass-panel recent-card">
                  <Link to={href} className="recent-card-link">
                    <div
                      className="tool-icon-box"
                      style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0 }}
                    >
                      <ToolIcon
                        toolId={project.toolId}
                        size={17}
                        color={tool?.accent ?? '#2563eb'}
                      />
                    </div>
                    <div className="recent-card-meta">
                      <span className="recent-card-name">{project.name}</span>
                      <span className="recent-card-sub">
                        {tool?.shortName ?? project.toolId}
                        {project.summary ? ` · ${project.summary}` : ''} ·{' '}
                        {formatRelativeTime(project.updatedAt)}
                      </span>
                    </div>
                  </Link>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    aria-label={`Delete ${project.name}`}
                    title="Remove from recent projects"
                    onClick={() => handleDeleteRecent(project.id)}
                  >
                    <Trash2 size={13} color="#64748b" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="tools-section-heading">
        <div className="tools-grid-header" style={{ marginBottom: 14 }}>
          <h2 id="tools-section-heading" className="section-heading">
            Creative Suite
          </h2>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            All 7 workspaces run 100% client-side
          </span>
        </div>

        <div className="tools-grid">
          {STUDIO_TOOLS.map((tool) => (
            <Link
              key={tool.id}
              id={`card-launch-${tool.id}`}
              to={tool.path}
              className="glass-panel tool-card"
            >
              <div className="tool-card-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="tool-icon-box">
                    <ToolIcon toolId={tool.id} size={19} color={tool.accent} />
                  </div>
                  <div>
                    <h3 className="tool-card-title">{tool.name}</h3>
                    <div className="tool-card-category">{tool.category}</div>
                  </div>
                </div>
                <span className="chip chip-live">Ready</span>
              </div>

              <p className="tool-card-desc">{tool.description}</p>

              <div className="tool-card-footer">
                <span className="mono">{tool.engine}</span>
                <span className="tool-card-launch">
                  Open <ArrowRight size={13} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <ExportDriveModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        sourceLabel="Gleedwave Studio Dashboard"
      />
    </div>
  );
}
