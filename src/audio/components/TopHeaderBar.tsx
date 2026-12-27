import { useState } from 'react';
import {
  Bell,
  Check,
  CloudUpload,
  Crown,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Mic,
  Music2,
  Palette,
  Pause,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Timer,
  Undo2,
  FileText,
} from 'lucide-react';
import type { SaveStatus } from '../../utils/projectStore';
import type {
  AudioEntitlementConfig,
  AudioSubscriptionTier,
} from '../audioEntitlements';
import {
  MUSICAL_KEYS,
  TIME_SIGNATURES,
  type MusicalKey,
  type TimeSignature,
  type WorkspaceView,
} from '../types';

interface TopHeaderBarProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  saveStatus: SaveStatus;
  isPlaying: boolean;
  isRecording: boolean;
  loopEnabled: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSkipStart: () => void;
  onToggleLoop: () => void;
  onToggleRecord: () => void;
  bpm: number;
  onBpmChange: (bpm: number) => void;
  musicalKey: MusicalKey;
  onKeyChange: (key: MusicalKey) => void;
  timeSignature: TimeSignature;
  onTimeSignatureChange: (sig: TimeSignature) => void;
  metronomeEnabled: boolean;
  onToggleMetronome: () => void;
  activeView: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  entitlements: AudioEntitlementConfig;
  onSetTierPreview: (tier: AudioSubscriptionTier) => void;
  onOpenExport: () => void;
  onSendToCut: () => void;
  onDesignCoverArt: () => void;
  onSaveToDrive: () => void;
  handoffBusy: boolean;
  coverArtUrl?: string | null;
  coverArtTitle?: string | null;
  onOpenCoverArtPicker?: () => void;
}

export function TopHeaderBar({
  projectName,
  onProjectNameChange,
  saveStatus,
  isPlaying,
  isRecording,
  loopEnabled,
  onTogglePlay,
  onStop,
  onSkipStart,
  onToggleLoop,
  onToggleRecord,
  bpm,
  onBpmChange,
  musicalKey,
  onKeyChange,
  timeSignature,
  onTimeSignatureChange,
  metronomeEnabled,
  onToggleMetronome,
  activeView,
  onChangeView,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  entitlements,
  onSetTierPreview,
  onOpenExport,
  onSendToCut,
  onDesignCoverArt,
  onSaveToDrive,
  handoffBusy,
  coverArtUrl,
  coverArtTitle,
  onOpenCoverArtPicker,
}: TopHeaderBarProps) {
  const [tierMenuOpen, setTierMenuOpen] = useState(false);
  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);

  return (
    <header className="as-topbar" aria-label="Audio Studio Header">
      <div className="as-topbar-left">
        <button
          id="audio-cover-art-btn"
          type="button"
          className={`as-brand-pill as-cover-art-btn ${coverArtUrl ? 'has-cover' : ''}`}
          onClick={onOpenCoverArtPicker}
          title={
            coverArtTitle
              ? `Cover Art: ${coverArtTitle} · Click to replace`
              : 'Pick or replace track / episode Cover Art'
          }
          aria-label={
            coverArtUrl
              ? 'Replace track or episode cover art'
              : 'Pick track or episode cover art'
          }
        >
          {coverArtUrl ? (
            <img
              src={coverArtUrl}
              alt={coverArtTitle ?? 'Track cover art'}
              className="as-cover-art-img"
            />
          ) : (
            <Music2 size={15} />
          )}
          <span className="as-cover-art-badge" aria-hidden="true">
            <ImageIcon size={9} />
          </span>
        </button>
        <input
          id="audio-project-title"
          type="text"
          className="as-title-input"
          value={projectName}
          onChange={(e) => onProjectNameChange(e.target.value)}
          aria-label="Project title"
          placeholder="Untitled Track"
        />
        <span id="audio-r2-save-pill" className="as-save-pill" aria-live="polite">
          {saveStatus === 'saving' ? (
            'Saving…'
          ) : (
            <>
              <Check size={11} /> Saved to R2 Drive
            </>
          )}
        </span>

        <div className="as-musical-group" role="group" aria-label="Tempo and key signature">
          <label className="as-bpm-box" title="Beats Per Minute">
            <input
              id="audio-bpm-input"
              type="number"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) {
                  onBpmChange(Math.max(40, Math.min(240, Math.round(val))));
                }
              }}
              aria-label="BPM"
              className="as-bpm-input mono"
            />
            <span className="as-bpm-unit">BPM</span>
          </label>
          <span className="as-dot-sep" aria-hidden="true">·</span>
          <select
            id="audio-key-select"
            className="as-compact-select"
            value={musicalKey}
            onChange={(e) => onKeyChange(e.target.value as MusicalKey)}
            aria-label="Key signature"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <select
            id="audio-timesig-select"
            className="as-compact-select mono"
            value={timeSignature}
            onChange={(e) => onTimeSignatureChange(e.target.value as TimeSignature)}
            aria-label="Time signature"
          >
            {TIME_SIGNATURES.map((sig) => (
              <option key={sig} value={sig}>
                {sig}
              </option>
            ))}
          </select>
          <button
            id="audio-header-metronome-btn"
            type="button"
            className={`as-icon-btn ${metronomeEnabled ? 'active' : ''}`}
            onClick={onToggleMetronome}
            title="Toggle Metronome"
            aria-pressed={metronomeEnabled}
          >
            <Timer size={14} />
          </button>
        </div>
      </div>

      {/* Center: Studio DAW Top Transport Bar + Workspace View Switcher */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div className="audio-v2-transport-cluster" role="group" aria-label="DAW Transport Controls">
          <button
            type="button"
            className="audio-v2-tr-btn"
            title="Skip to Start"
            onClick={onSkipStart}
          >
            <SkipBack size={13} />
          </button>
          <button
            id="audio-top-play-btn"
            type="button"
            className={`audio-v2-play-circle ${isPlaying ? 'playing' : ''}`}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            type="button"
            className="audio-v2-tr-btn"
            title="Stop"
            onClick={onStop}
          >
            <Square size={12} />
          </button>
          <button
            type="button"
            className="audio-v2-tr-btn"
            title="Return to Bar 1"
            onClick={onSkipStart}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            className={`audio-v2-tr-btn ${loopEnabled ? 'active' : ''}`}
            title="Toggle Loop"
            onClick={onToggleLoop}
          >
            <Repeat size={13} />
          </button>
          <button
            type="button"
            className="audio-v2-tr-btn"
            title="Next Marker"
            onClick={onSkipStart}
          >
            <SkipForward size={13} />
          </button>
          <span className="audio-v2-bpm-badge mono" title="Tempo (BPM)">
            {bpm.toFixed(2)}
          </span>
          <button
            type="button"
            className={`audio-v2-tr-btn rec ${isRecording ? 'active' : ''}`}
            title="Record Mic Track"
            onClick={onToggleRecord}
          >
            <Mic size={13} />
          </button>
        </div>

        <nav className="as-view-switcher" aria-label="Workspace view">
          <button
            id="audio-view-create"
            type="button"
            className={`as-view-tab ${activeView === 'create' ? 'active' : ''}`}
            onClick={() => onChangeView('create')}
          >
            <Sparkles size={13} />
            <span>Create</span>
          </button>
          <button
            id="audio-view-timeline"
            type="button"
            className={`as-view-tab ${activeView === 'timeline' ? 'active' : ''}`}
            onClick={() => onChangeView('timeline')}
          >
            <Layers size={13} />
            <span>Studio Timeline</span>
          </button>
          <button
            id="audio-view-lyrics"
            type="button"
            className={`as-view-tab ${activeView === 'lyrics' ? 'active' : ''}`}
            onClick={() => onChangeView('lyrics')}
          >
            <FileText size={13} />
            <span>Lyrics &amp; Sync</span>
          </button>
        </nav>
      </div>

      {/* Right: Undo/Redo, Tier Badge, Handoffs, Export */}
      <div className="as-topbar-right">
        <div className="as-btn-pair">
          <button
            id="audio-undo-btn"
            type="button"
            className="as-icon-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Cmd/Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            id="audio-redo-btn"
            type="button"
            className="as-icon-btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Cmd/Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>
        </div>

        {/* Tier Badge + Dev/QA Preview Switcher */}
        <div className="as-popover-anchor">
          <button
            id="audio-tier-badge-btn"
            type="button"
            className={`as-tier-badge ${entitlements.isPaid ? 'paid' : 'free'}`}
            onClick={() => {
              setTierMenuOpen((p) => !p);
              setHandoffMenuOpen(false);
            }}
            aria-expanded={tierMenuOpen}
            title="View plan entitlements or toggle Free / Paid QA preview"
          >
            {entitlements.isPaid ? <Crown size={13} /> : <Lock size={12} />}
            <span>{entitlements.badgeLabel}</span>
          </button>

          {tierMenuOpen && (
            <div className="as-popover-menu" role="dialog" aria-label="Tier entitlement preview">
              <div className="as-popover-head">
                <strong>{entitlements.tierLabel}</strong>
                <span>{entitlements.monthlyPriceLabel}</span>
              </div>
              <p className="as-popover-note">
                Free users get the full client-side DAW ($0, zero server GPU). Paid tiers unlock AI song generation, section inpainting, and stem separation.
              </p>
              <div className="as-tier-toggle-row">
                <button
                  id="audio-tier-set-free"
                  type="button"
                  className={`as-tier-opt ${!entitlements.isPaid ? 'active' : ''}`}
                  onClick={() => {
                    onSetTierPreview('free');
                    setTierMenuOpen(false);
                  }}
                >
                  Free DAW
                </button>
                <button
                  id="audio-tier-set-pro"
                  type="button"
                  className={`as-tier-opt ${entitlements.isPaid ? 'active' : ''}`}
                  onClick={() => {
                    onSetTierPreview('pro');
                    setTierMenuOpen(false);
                  }}
                >
                  Paid (Pro AI)
                </button>
              </div>
              <div className="as-popover-foot">QA / Dev Tier Preview Toggle</div>
            </div>
          )}
        </div>

        {/* Cross-Suite Handoff Menu */}
        <div className="as-popover-anchor">
          <button
            id="audio-handoff-menu-btn"
            type="button"
            className="as-btn as-btn-subtle"
            disabled={handoffBusy}
            onClick={() => {
              setHandoffMenuOpen((p) => !p);
              setTierMenuOpen(false);
            }}
            aria-expanded={handoffMenuOpen}
          >
            <Palette size={13} />
            <span>Handoff</span>
          </button>

          {handoffMenuOpen && (
            <div className="as-popover-menu as-handoff-menu" role="menu">
              <button
                id="audio-handoff-cut-btn"
                type="button"
                role="menuitem"
                className="as-menu-item"
                onClick={() => {
                  setHandoffMenuOpen(false);
                  onSendToCut();
                }}
              >
                <Film size={14} />
                <div>
                  <strong>Send Track + Synced Lyrics → /cut</strong>
                  <span>Renders mixdown WAV &amp; SRT captions</span>
                </div>
              </button>
              <button
                id="audio-handoff-design-btn"
                type="button"
                role="menuitem"
                className="as-menu-item"
                onClick={() => {
                  setHandoffMenuOpen(false);
                  onDesignCoverArt();
                }}
              >
                <ImageIcon size={14} />
                <div>
                  <strong>Design Cover Art → /design</strong>
                  <span>Opens 1080×1080 cover in Gleedwave Design</span>
                </div>
              </button>
              <button
                id="audio-handoff-drive-btn"
                type="button"
                role="menuitem"
                className="as-menu-item"
                onClick={() => {
                  setHandoffMenuOpen(false);
                  onSaveToDrive();
                }}
              >
                <CloudUpload size={14} />
                <div>
                  <strong>Save to drive.gleedwave.ai</strong>
                  <span>Upload master mixdown to Drive R2</span>
                </div>
              </button>
            </div>
          )}
        </div>

        <div className="audio-v2-collab-stack" title="Active Session Collaborators">
          <span className="audio-v2-avatar" style={{ background: '#7c5cff' }}>DW</span>
          <span className="audio-v2-avatar" style={{ background: '#ec4899' }}>MK</span>
          <span className="audio-v2-avatar" style={{ background: '#10b981' }}>AL</span>
        </div>

        <button
          type="button"
          className="as-icon-btn"
          title="Studio Notifications"
          aria-label="Notifications"
        >
          <Bell size={14} />
        </button>

        <button
          id="audio-open-export-btn"
          type="button"
          className="as-btn as-btn-primary"
          onClick={onOpenExport}
        >
          <Download size={14} />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
