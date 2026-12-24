import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CloudUpload,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Layers,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/studioTools';
import { ToolIcon } from '../components/ToolIcon';
import { ExportDriveModal } from '../components/ExportDriveModal';

export default function StudioHome() {
  const [exportOpen, setExportOpen] = useState(false);
  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const liveCount = STUDIO_TOOLS.filter((t) => t.status === 'live').length;

  return (
    <div className="home-page">
      <section className="glass-panel home-hero" aria-labelledby="studio-home-heading">
        <div className="home-hero-copy">
          <h1 id="studio-home-heading" className="home-hero-title">
            Gleedwave Studio
          </h1>
          <p className="home-hero-desc">
            A lightweight, local-first creative workspace running entirely in
            your browser. Video timelines, WebGL 3D framing, infinite
            whiteboarding, waveform trimming, and live sandboxes — deployed
            statically with zero server compute.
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
          <Link id="home-launch-board-btn" to="/board" className="btn btn-primary">
            Open Board <ArrowRight size={15} />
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
              : 'Serve via Cloudflare Pages _headers or Vite dev/preview'}
          </span>
        </div>

        <div className="glass-panel metric-card">
          <span className="metric-label">Execution Model</span>
          <div
            className="metric-value"
            style={{ display: 'flex', alignItems: 'center', gap: 7 }}
          >
            <Cpu size={17} color="#2563eb" />
            Static Edge · Zero Server Compute
          </div>
          <span className="metric-sub">
            All files stay on your device; self-hosted icons &amp; Excalidraw fonts.
          </span>
        </div>

        <div className="glass-panel metric-card">
          <span className="metric-label">Creative Suite</span>
          <div
            className="metric-value"
            style={{ display: 'flex', alignItems: 'center', gap: 7 }}
          >
            <Layers size={17} color="#0d9488" />
            {STUDIO_TOOLS.length} Studio Apps ({liveCount} Interactive)
          </div>
          <span className="metric-sub">
            Board, Stage, Audio &amp; Code ready now; Cut, Canvas &amp; Photo shells wired.
          </span>
        </div>
      </section>

      <section aria-labelledby="tools-section-heading">
        <div className="tools-grid-header" style={{ marginBottom: 14 }}>
          <h2 id="tools-section-heading" className="section-heading">
            Launch a Workspace
          </h2>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Select any tool to start working locally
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
                <span
                  className={`chip ${tool.status === 'live' ? 'chip-live' : 'chip-shell'}`}
                >
                  {tool.status === 'live' ? 'Working' : 'Shell'}
                </span>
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
