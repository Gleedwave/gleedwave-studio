import {
  ArrowRight,
  Crown,
  Drum,
  Headphones,
  Layers,
  Lock,
  Mic,
  Piano,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { AudioEntitlementConfig } from '../audioEntitlements';

interface CreateOverviewViewProps {
  entitlements: AudioEntitlementConfig;
  onStartTemplate: (templateId: 'lofi-beat' | 'vocal-session' | 'synthwave-jam') => void;
  onOpenTimeline: () => void;
  onOpenSynthDock: () => void;
  onOpenAiComposer: () => void;
  onPreviewPaidTier: () => void;
}

export function CreateOverviewView({
  entitlements,
  onStartTemplate,
  onOpenTimeline,
  onOpenSynthDock,
  onOpenAiComposer,
  onPreviewPaidTier,
}: CreateOverviewViewProps) {
  return (
    <section className="as-create-workspace" aria-label="Create Music Studio Overview">
      <div className="as-create-hero">
        <div className="as-create-badge-row">
          <span className="as-free-pill">100% Client-Side Web Audio DAW</span>
          <span className={`as-tier-mini ${entitlements.isPaid ? 'paid' : 'free'}`}>
            {entitlements.isPaid ? <Crown size={11} /> : <Lock size={11} />}
            {entitlements.isPaid ? 'Paid AI Composer Unlocked' : 'Free Tier · $0 Zero GPU'}
          </span>
        </div>
        <h2>Compose, Perform &amp; Mix in Your Browser</h2>
        <p>
          Start instantly in the Free Multi-Track Studio with playable Web Audio synths, a 16-step drum machine, live mic recording, and studio FX—or unlock Paid AI composition for two-variation generation, section inpainting, and stem splitting.
        </p>

        <div className="as-create-cta-row">
          <button
            id="audio-create-open-timeline-btn"
            type="button"
            className="as-btn as-btn-primary"
            onClick={onOpenTimeline}
          >
            <Layers size={15} />
            <span>Open Studio Timeline</span>
            <ArrowRight size={14} />
          </button>
          <button
            id="audio-create-play-synth-btn"
            type="button"
            className="as-btn as-btn-subtle"
            onClick={onOpenSynthDock}
          >
            <Piano size={15} />
            <span>Play Synth &amp; Drums Now</span>
          </button>
          <button
            id="audio-create-ai-btn"
            type="button"
            className={`as-btn ${entitlements.isPaid ? 'as-btn-ai-lg' : 'as-btn-subtle'}`}
            onClick={entitlements.isPaid ? onOpenAiComposer : onPreviewPaidTier}
          >
            {entitlements.isPaid ? <Wand2 size={15} /> : <Crown size={15} />}
            <span>
              {entitlements.isPaid ? 'Launch AI Composer' : 'Preview Paid AI Tier'}
            </span>
          </button>
        </div>
      </div>

      <div className="as-create-grid">
        <button
          type="button"
          className="as-starter-card"
          onClick={() => onStartTemplate('lofi-beat')}
        >
          <div className="as-starter-icon" style={{ background: 'rgba(239, 68, 68, 0.14)', color: '#ef4444' }}>
            <Drum size={18} />
          </div>
          <strong>Lo-Fi Beat &amp; Rhodes Session</strong>
          <span>Boom bap drums + Warm Rhodes Cmaj9 + shimmer pluck at 120 BPM.</span>
        </button>

        <button
          type="button"
          className="as-starter-card"
          onClick={() => onStartTemplate('vocal-session')}
        >
          <div className="as-starter-icon" style={{ background: 'rgba(20, 184, 166, 0.14)', color: '#14b8a6' }}>
            <Mic size={18} />
          </div>
          <strong>Vocal &amp; Podcast Recording Rig</strong>
          <span>Record-armed vocal track with Clean Vocal FX chain + live mic dock.</span>
        </button>

        <button
          type="button"
          className="as-starter-card"
          onClick={() => onStartTemplate('synthwave-jam')}
        >
          <div className="as-starter-icon" style={{ background: 'rgba(99, 102, 241, 0.14)', color: '#6366f1' }}>
            <Headphones size={18} />
          </div>
          <strong>Synthwave Neon Jam</strong>
          <span>Analog pad swell, house 4-on-the-floor drums &amp; Moog sub-bass.</span>
        </button>
      </div>

      <div className="as-tier-compare">
        <div className="as-compare-col">
          <h4>Free Studio ($0 · Always Unlocked)</h4>
          <ul>
            <li>Unlimited multi-track DAW, clip split, trim, fades &amp; loop regions</li>
            <li>Playable Web Audio Synth (A–K) &amp; 16-step Drum Machine</li>
            <li>Live Microphone recording with 3-2-1 countdown &amp; monitor</li>
            <li>Per-track 3-Band EQ, Compressor, Reverb, Delay, Saturation &amp; Chorus</li>
            <li>Lyrics editor, tap-to-sync karaoke, WAV/MP3/WebM/Stems &amp; /cut handoff</li>
          </ul>
        </div>
        <div className="as-compare-col paid">
          <h4>
            <Sparkles size={14} /> Paid AI Tiers (Starter / Pro)
          </h4>
          <ul>
            <li>AI Song Generation (Describe a Vibe &amp; Custom Lyrics modes)</li>
            <li>Side-by-side 2-Variation output &amp; Style/Vocal consistency chips</li>
            <li>Section Replace / Inpaint &amp; Extend Track directly on timeline blocks</li>
            <li>4-Stem Separation (Vocals / Drums / Bass / Other)</li>
            <li>Add Vocals / Instrumental, Audio-to-Cover &amp; AI Auto-Lyric Sync</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
