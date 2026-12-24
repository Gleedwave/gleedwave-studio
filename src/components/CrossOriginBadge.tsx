import { useState } from 'react';
import { ShieldCheck, ShieldAlert, ChevronDown, ChevronUp } from 'lucide-react';

interface CrossOriginBadgeProps {
  compact?: boolean;
}

export function CrossOriginBadge({ compact = false }: CrossOriginBadgeProps) {
  const [expanded, setExpanded] = useState(false);
  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';

  if (compact) {
    return (
      <span
        id="mobile-coi-indicator"
        className={`chip ${isolated ? 'chip-live' : ''}`}
        title={
          isolated
            ? 'window.crossOriginIsolated === true (COOP/COEP active)'
            : 'window.crossOriginIsolated === false'
        }
      >
        <span
          className="coi-dot"
          style={{
            width: 7,
            height: 7,
            background: isolated ? '#10b981' : '#f59e0b',
            boxShadow: 'none',
          }}
        />
        {isolated ? 'COI Active' : 'Standard'}
      </span>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        id="coi-status-button"
        type="button"
        className={`coi-badge ${isolated ? 'active' : 'inactive'}`}
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <span className="coi-dot" />
        <span className="coi-text">
          <span className="coi-label">
            {isolated ? 'Cross-Origin Isolated' : 'Isolation Inactive'}
          </span>
          <span className="coi-sub">
            {isolated ? 'SharedArrayBuffer on' : 'Headers missing'}
          </span>
        </span>
        {isolated ? (
          <ShieldCheck size={15} color="#059669" />
        ) : (
          <ShieldAlert size={15} color="#b45309" />
        )}
        {expanded ? (
          <ChevronUp size={14} color="#64748b" />
        ) : (
          <ChevronDown size={14} color="#64748b" />
        )}
      </button>

      {expanded && (
        <div className="coi-detail-card" role="region" aria-label="Isolation diagnostics">
          <div>
            <code>window.crossOriginIsolated</code>:{' '}
            <strong>{String(isolated)}</strong>
          </div>
          <div>
            <code>SharedArrayBuffer</code>:{' '}
            <strong>{hasSharedArrayBuffer ? 'available' : 'unavailable'}</strong>
          </div>
          <div style={{ marginTop: 6, color: '#64748b' }}>
            Backed by <code>public/_headers</code> with{' '}
            <code>COOP: same-origin</code> and <code>COEP: require-corp</code>{' '}
            for multi-threaded WASM &amp; FFmpeg.
          </div>
        </div>
      )}
    </div>
  );
}
