import { useState } from 'react';
import { Cpu, Loader2, Zap } from 'lucide-react';

export type WorkspaceEngineMode = 'fast' | 'pro';

interface StudioModeSwitchProps {
  idPrefix: 'cut' | 'audio';
  mode: WorkspaceEngineMode;
  proEngineName: 'FilmCraft' | 'SoundCraft';
  proStatus?: 'idle' | 'loading' | 'ready' | 'error';
  preservedMediaCount?: number;
  onChange: (nextMode: WorkspaceEngineMode) => void;
}

/**
 * Unmistakable, high-contrast segmented pill toggle placed in the top header bar
 * of both /cut and /audio:
 *   /cut   -> [ Fast Mode ]  |  [ Pro Mode (FilmCraft) ]
 *   /audio -> [ Fast Mode ]  |  [ Pro Mode (SoundCraft) ]
 */
export function StudioModeSwitch({
  idPrefix,
  mode,
  proEngineName,
  proStatus = 'idle',
  preservedMediaCount = 0,
  onChange,
}: StudioModeSwitchProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);

  const tooltipSummary =
    proEngineName === 'FilmCraft'
      ? 'Fast Mode = instant browser edit; Pro Mode = full FilmCraft WASM engine via R2'
      : 'Fast Mode = instant browser edit; Pro Mode = full SoundCraft WASM engine via R2';

  return (
    <div
      id={`${idPrefix}-mode-switcher`}
      className={`gw-mode-switch-wrap ${mode === 'pro' ? 'is-pro' : 'is-fast'}`}
      onMouseEnter={() => setTooltipOpen(true)}
      onMouseLeave={() => setTooltipOpen(false)}
      onFocus={() => setTooltipOpen(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setTooltipOpen(false);
        }
      }}
    >
      <div
        className="gw-mode-pill-track"
        role="tablist"
        aria-label={`Workspace Engine Mode (${proEngineName})`}
        title={tooltipSummary}
      >
        <button
          id={`${idPrefix}-mode-fast-btn`}
          type="button"
          role="tab"
          aria-selected={mode === 'fast'}
          className={`gw-mode-pill-btn fast ${mode === 'fast' ? 'active' : ''}`}
          onClick={() => onChange('fast')}
        >
          <span className={`gw-mode-dot fast ${mode === 'fast' ? 'on' : ''}`} aria-hidden="true" />
          <Zap size={13} strokeWidth={2.3} />
          <span className="gw-mode-label">Fast Mode</span>
        </button>

        <span className="gw-mode-divider" aria-hidden="true" />

        <button
          id={`${idPrefix}-mode-pro-btn`}
          type="button"
          role="tab"
          aria-selected={mode === 'pro'}
          className={`gw-mode-pill-btn pro ${mode === 'pro' ? 'active' : ''}`}
          onClick={() => onChange('pro')}
        >
          {mode === 'pro' && proStatus === 'loading' ? (
            <Loader2 size={12} className="spin" aria-hidden="true" />
          ) : (
            <span
              className={`gw-mode-dot pro ${mode === 'pro' ? 'on' : ''}`}
              aria-hidden="true"
            />
          )}
          <Cpu size={13} strokeWidth={2.2} />
          <span className="gw-mode-label">
            Pro Mode <span className="gw-mode-engine-tag">({proEngineName})</span>
          </span>
        </button>
      </div>

      {tooltipOpen && (
        <div
          className="gw-mode-tooltip"
          role="tooltip"
          id={`${idPrefix}-mode-tooltip`}
        >
          <div className="gw-mode-tooltip-row">
            <span className="gw-mode-dot fast on" />
            <div>
              <strong>Fast Mode</strong> — Instant browser edit with live WASM scopes/DSP and
              zero startup wait.
            </div>
          </div>
          <div className="gw-mode-tooltip-row">
            <span className="gw-mode-dot pro on" />
            <div>
              <strong>Pro Mode ({proEngineName})</strong> — Full {proEngineName} Rust/WASM
              desktop engine streamed from Cloudflare R2.
            </div>
          </div>
          <div className="gw-mode-tooltip-foot">
            {preservedMediaCount > 0
              ? `${preservedMediaCount} active clip${preservedMediaCount === 1 ? '' : 's'} & project state preserved via shared bridge.`
              : 'Active clips, media & project state are preserved when switching.'}
          </div>
        </div>
      )}
    </div>
  );
}
