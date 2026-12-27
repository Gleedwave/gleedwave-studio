import type { ReactNode } from 'react';
import { CloudCheck, Cpu, ShieldCheck } from 'lucide-react';

interface StudioStatusBarProps {
  idPrefix: 'cut' | 'audio';
  engineLabel: string;
  wasmConnected: boolean;
  wasmLoading?: boolean;
  crossOriginIsolated: boolean;
  r2SyncLabel?: string;
  metricsText: string;
  driveLabel?: string;
  centerSlot?: ReactNode;
}

/**
 * Shared slim bottom status bar for both /cut and /audio workspaces.
 */
export function StudioStatusBar({
  idPrefix,
  engineLabel,
  wasmConnected,
  wasmLoading = false,
  crossOriginIsolated,
  r2SyncLabel = 'R2 Sync Active',
  metricsText,
  driveLabel = 'Drive Ready',
  centerSlot,
}: StudioStatusBarProps) {
  return (
    <footer
      id={`${idPrefix}-bottom-statusbar`}
      className="gw-pro-statusbar"
      aria-label="Workspace Engine Status"
    >
      <div className="gw-sb-group">
        <span
          id={`${idPrefix}-sb-wasm`}
          className={`gw-sb-item ${wasmConnected ? 'ok' : wasmLoading ? 'loading' : 'fallback'}`}
        >
          <span className="gw-sb-dot" aria-hidden="true" />
          <Cpu size={11} />
          <span>
            {wasmConnected
              ? `${engineLabel} WASM Connected`
              : wasmLoading
                ? `${engineLabel} WASM Connecting…`
                : `${engineLabel} WASM Ready`}
          </span>
        </span>

        <span className="gw-sb-sep" aria-hidden="true" />

        <span
          id={`${idPrefix}-sb-coi`}
          className={`gw-sb-item mono ${crossOriginIsolated ? 'ok' : 'warn'}`}
          title="COOP/COEP SharedArrayBuffer isolation status"
        >
          <ShieldCheck size={11} />
          <span>crossOriginIsolated: {String(crossOriginIsolated)}</span>
        </span>

        <span className="gw-sb-sep" aria-hidden="true" />

        <span id={`${idPrefix}-sb-r2`} className="gw-sb-item ok">
          <CloudCheck size={11} />
          <span>{r2SyncLabel}</span>
        </span>
      </div>

      {centerSlot && <div className="gw-sb-center">{centerSlot}</div>}

      <div className="gw-sb-group right">
        <span id={`${idPrefix}-sb-metrics`} className="gw-sb-item mono">
          {metricsText}
        </span>
        <span className="gw-sb-sep" aria-hidden="true" />
        <span id={`${idPrefix}-sb-drive`} className="gw-sb-item">
          {driveLabel}
        </span>
      </div>
    </footer>
  );
}
