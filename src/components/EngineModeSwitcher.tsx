import { Cpu, Zap } from 'lucide-react';
import './engineModeSwitcher.css';

export type EngineMode = 'fast' | 'pro';

interface EngineModeSwitcherProps {
  mode: EngineMode;
  onChange: (mode: EngineMode) => void;
  proLabel: 'FilmCraft' | 'SoundCraft';
  idPrefix: 'cut' | 'audio';
  proLoading?: boolean;
}

export function EngineModeSwitcher({
  mode,
  onChange,
  proLabel,
  idPrefix,
  proLoading = false,
}: EngineModeSwitcherProps) {
  const fastTooltip =
    'Fast Mode: instant browser editing with zero load time and live preview';
  const proTooltip = `Pro Mode (${proLabel}): full rebranded ${proLabel} Rust/WASM engine streamed from Cloudflare R2 with loaded clips preserved`;

  return (
    <div
      id={`${idPrefix}-engine-mode-switcher`}
      className="ems-pill"
      role="tablist"
      aria-label={`${proLabel} engine mode switcher`}
    >
      <button
        id={`${idPrefix}-mode-fast-btn`}
        type="button"
        role="tab"
        aria-selected={mode === 'fast'}
        className={`ems-btn ems-fast ${mode === 'fast' ? 'active' : ''}`}
        onClick={() => onChange('fast')}
        title={fastTooltip}
      >
        <span className={`ems-dot ${mode === 'fast' ? 'on' : ''}`} aria-hidden="true" />
        <Zap size={12} />
        <span>Fast Mode</span>
      </button>

      <span className="ems-divider" aria-hidden="true" />

      <button
        id={`${idPrefix}-mode-pro-btn`}
        type="button"
        role="tab"
        aria-selected={mode === 'pro'}
        className={`ems-btn ems-pro ${mode === 'pro' ? 'active' : ''}`}
        onClick={() => onChange('pro')}
        title={proTooltip}
      >
        <span
          className={`ems-dot pro ${mode === 'pro' ? 'on' : ''} ${proLoading ? 'pulse' : ''}`}
          aria-hidden="true"
        />
        <Cpu size={12} />
        <span>Pro Mode ({proLabel})</span>
      </button>
    </div>
  );
}
