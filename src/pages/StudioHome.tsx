import {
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
  ImagePlus,
  Mic,
  MicOff,
  ArrowUp,
  Brain,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { ToolIcon } from '../components/ToolIcon';
import { useStudioPrefs } from '../utils/studioTheme';
import { getActiveBrainContext, useBrainStore } from '../utils/brainStore';
import {
  inferToolFromPrompt,
  launchPromptInStudio,
  launchUploadedFileInStudio,
  type StudioHandoffState,
  type StudioToolId,
} from '../utils/studioRouter';

interface StarterCardDef {
  id: string;
  starterKey: NonNullable<StudioHandoffState['studioStarter']>;
  title: string;
  snippet: string;
  toolId: StudioToolId;
  toolLabel: string;
  path: string;
  prompt: string;
}

const STARTER_CARDS: StarterCardDef[] = [
  {
    id: 'starter-social-post',
    starterKey: 'social-post',
    title: 'Design a social post',
    snippet:
      'Start with a clean 1080×1080 frame, layered typography, brand palette accents, and crisp PNG/SVG export.',
    toolId: 'canvas',
    toolLabel: 'Design',
    path: '/design',
    prompt: 'Design a social post',
  },
  {
    id: 'starter-quick-video',
    starterKey: 'quick-video',
    title: 'Edit a quick video',
    snippet:
      'Trim clips on a magnetic timeline, add titles or transitions, and export locally with FFmpeg.wasm.',
    toolId: 'cut',
    toolLabel: 'Cut',
    path: '/cut',
    prompt: 'Edit a quick video',
  },
  {
    id: 'starter-retouch-photo',
    starterKey: 'retouch',
    title: 'Enhance or retouch a photo',
    snippet:
      'Balance exposure, refine color looks, work with layers, and save crisp WebP, JPEG, or PNG images.',
    toolId: 'photo',
    toolLabel: 'Photo',
    path: '/photo',
    prompt: 'Enhance or retouch a photo',
  },
  {
    id: 'starter-3d-mockup',
    starterKey: 'mockup',
    title: 'Build a 3D mockup or scene',
    snippet:
      'Orbit a real-time Three.js WebGL stage with studio lighting rigs, material finishes, and camera presets.',
    toolId: 'stage',
    toolLabel: 'Stage',
    path: '/stage',
    prompt: 'Build a 3D mockup or scene',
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

export default function StudioHome() {
  const navigate = useNavigate();
  const { prefs, toggleTheme } = useStudioPrefs();
  const { brain, activeKit } = useBrainStore();

  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const inferredRoute = useMemo(() => {
    if (!prompt.trim()) return null;
    return inferToolFromPrompt(prompt);
  }, [prompt]);

  const userInitial = (prefs.displayName.trim().charAt(0) || 'D').toUpperCase();

  const handleOpenBrain = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-brain'));
  };

  const handleOpenSettings = () => {
    window.dispatchEvent(new CustomEvent('gleedwave:open-settings'));
  };

  const handleCardClick = (card: StarterCardDef) => {
    const brainContext = getActiveBrainContext();
    navigate(card.path, {
      state: {
        studioStarter: card.starterKey,
        studioPrompt: card.prompt,
        brainContext,
      } satisfies StudioHandoffState,
    });
  };

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;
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
        // Fall through to clean local stub
      }
    }

    // Graceful local voice-input stub when SpeechRecognition is unavailable
    setListening(true);
    setVoiceNote('Voice input stub active — click mic to stop or type below');
    promptInputRef.current?.focus();
  };

  return (
    <div className="gsh-page">
      {/* Top-Right minimal controls */}
      <header className="gsh-topbar">
        <div className="gsh-topbar-left" />
        <div className="gsh-topbar-right">
          <button
            id="home-theme-toggle"
            type="button"
            className="gsh-top-icon-btn"
            onClick={toggleTheme}
            aria-label={
              prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
            }
            title={
              prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
            }
          >
            {prefs.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            id="home-user-avatar"
            type="button"
            className="gsh-avatar-btn"
            onClick={handleOpenSettings}
            aria-label={`Workspace profile for ${prefs.displayName}`}
            title={`${prefs.displayName} · Settings`}
          >
            {userInitial}
          </button>
        </div>
      </header>

      {/* Center workspace canvas */}
      <div className="gsh-center">
        <section className="gsh-greeting" aria-labelledby="studio-home-heading">
          <h1 id="studio-home-heading" className="gsh-greeting-title">
            <span className="gsh-greeting-accent">Hello, {prefs.displayName}</span>
            <span className="gsh-greeting-muted">What would you like to create?</span>
          </h1>
        </section>

        <section className="gsh-starters" aria-label="Quick creative starters">
          <div className="gsh-starter-grid">
            {STARTER_CARDS.map((card) => (
              <button
                key={card.id}
                id={card.id}
                type="button"
                className="gsh-starter-card"
                onClick={() => handleCardClick(card)}
              >
                <span className="gsh-starter-title">{card.title}</span>
                <span className="gsh-starter-snippet">{card.snippet}</span>
                <span className="gsh-starter-footer">
                  <span className="gsh-starter-tool-label">{card.toolLabel}</span>
                  <span className="gsh-starter-icon-circle" aria-hidden="true">
                    <ToolIcon toolId={card.toolId} size={15} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom-anchored wide pill prompt bar */}
      <div className="gsh-prompt-dock">
        <div className="gsh-prompt-meta-row">
          <button
            id="home-brain-context-pill"
            type="button"
            className={`gsh-context-chip ${brain.enabled ? 'active' : ''}`}
            onClick={handleOpenBrain}
            title="Configure saved brand kits, palettes, and reusable context in Brain"
          >
            <Brain size={13} />
            <span>
              {brain.enabled && activeKit
                ? `Brain: ${activeKit.name}`
                : 'Brain context paused'}
            </span>
            {brain.enabled && <Sparkles size={11} />}
          </button>

          {inferredRoute && (
            <span id="home-inferred-route" className="gsh-route-chip">
              <ToolIcon toolId={inferredRoute.toolId} size={12} />
              <span>
                Opens in <strong>{inferredRoute.label}</strong>
              </span>
            </span>
          )}

          {voiceNote && <span className="gsh-voice-chip">{voiceNote}</span>}
        </div>

        <form className="gsh-prompt-form" onSubmit={(e) => void handlePromptSubmit(e)}>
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
            className="gsh-prompt-input"
            placeholder="Ask Studio or describe what you want to create..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            autoComplete="off"
          />

          <div className="gsh-prompt-actions">
            <button
              id="home-upload-btn"
              type="button"
              className="gsh-prompt-icon-btn"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload image, video, or audio file"
              title="Open local image, video, or audio in Photo, Design, or Cut"
              disabled={submitting}
            >
              <ImagePlus size={18} />
            </button>

            <button
              id="home-mic-btn"
              type="button"
              className={`gsh-prompt-icon-btn ${listening ? 'listening' : ''}`}
              onClick={handleVoiceToggle}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              title={listening ? 'Stop voice input' : 'Voice input'}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            <button
              id="home-prompt-submit"
              type="submit"
              className={`gsh-prompt-submit ${prompt.trim() ? 'ready' : ''}`}
              disabled={!prompt.trim() || submitting}
              aria-label="Launch in Studio"
              title={
                inferredRoute
                  ? `Launch in ${inferredRoute.label}`
                  : 'Describe what you want to create'
              }
            >
              {submitting ? (
                <Loader2 size={17} className="spin" />
              ) : (
                <ArrowUp size={18} strokeWidth={2.2} />
              )}
            </button>
          </div>
        </form>

        <p className="gsh-disclaimer">
          Gleedwave Studio runs locally in your browser. Projects auto-save on this device and can
          use active context from Brain.
        </p>
      </div>
    </div>
  );
}
