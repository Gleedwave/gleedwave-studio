import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import {
  STYLED_TEXT_PRESETS,
  TEXT_PRESET_CATEGORIES,
  type StyledTextPreset,
  type StyledTextPresetClip,
  type TextPresetCategory,
} from './libraryCatalog';
import { drawTextClip, ensureClipFontLoaded } from './textEngine';
import type { TextClip } from './types';

const PREVIEW_W = 150;
const PREVIEW_H = 84;

export const DEFAULT_TEXT_BOX_CLIP: StyledTextPresetClip = {
  text: 'Default text',
  duration: 4,
  color: '#ffffff',
  bgColor: 'transparent',
  pillBg: false,
  textShadow: true,
  fontFamily: '"Inter", system-ui, sans-serif',
  fontWeight: 700,
  fontSize: 44,
  position: 'center',
  posX: 50,
  posY: 50,
  opacity: 1,
  fadeIn: 0.2,
  fadeOut: 0.2,
  animation: 'fade',
  align: 'center',
};

const PresetCard = memo(function PresetCard({
  preset,
  onAdd,
}: {
  preset: StyledTextPreset;
  onAdd: (preset: StyledTextPreset) => void;
}) {
  const wrapRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const previewClip: TextClip = useMemo(
    () => ({
      ...preset.clip,
      id: `preview-${preset.id}`,
      track: 'T1',
      start: 0,
      posX: 50,
      posY: 50,
      animation: 'none',
      fadeIn: 0,
      fadeOut: 0,
      opacity: 1,
      // Keep long samples inside the small tile.
      fontSize: Math.min(preset.clip.fontSize, 46),
    }),
    [preset],
  );

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void ensureClipFontLoaded(previewClip).then(() => {
      if (alive) setTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [visible, previewClip]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = PREVIEW_W * dpr;
    canvas.height = PREVIEW_H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    drawTextClip(ctx, previewClip, {
      width: PREVIEW_W,
      height: PREVIEW_H,
      scale: PREVIEW_W / 400,
      time: 1,
    });
  }, [previewClip, visible, tick]);

  return (
    <button
      ref={wrapRef}
      type="button"
      className="te-preset-card"
      title={`Add "${preset.label}" at playhead`}
      onClick={() => onAdd(preset)}
    >
      <canvas
        ref={canvasRef}
        className="te-preset-canvas"
        style={{ width: PREVIEW_W, height: PREVIEW_H }}
        aria-hidden="true"
      />
      <span className="te-preset-label">{preset.label}</span>
    </button>
  );
});

export interface TextPresetGalleryProps {
  onAddTitlePreset: (
    preset: Omit<TextClip, 'id' | 'track' | 'start'>,
    label?: string,
  ) => void;
}

export function TextPresetGallery({ onAddTitlePreset }: TextPresetGalleryProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | TextPresetCategory>('All');

  const presets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STYLED_TEXT_PRESETS.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.label.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.clip.text.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <div className="te-text-gallery" id="cut-text-presets">
      <h3 className="te-text-gallery-title">Text Presets</h3>
      <div className="nle-search-pill full">
        <Search size={11} />
        <input
          id="edit-text-search-input"
          type="text"
          placeholder="Search text presets…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search text presets"
        />
      </div>
      <button
        type="button"
        id="cut-lib-add-text-box"
        className="te-add-textbox-btn"
        onClick={() => onAddTitlePreset(DEFAULT_TEXT_BOX_CLIP, 'Text')}
      >
        <Plus size={13} /> <span>Add a text box</span>
      </button>
      <div className="te-chip-row" role="tablist" aria-label="Preset categories">
        {(['All', ...TEXT_PRESET_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={category === c}
            className={`te-chip ${category === c ? 'active' : ''}`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="te-preset-grid">
        {presets.map((p) => (
          <PresetCard
            key={p.id}
            preset={p}
            onAdd={(preset) => onAddTitlePreset(preset.clip, preset.label)}
          />
        ))}
        {presets.length === 0 && (
          <p className="te-preset-empty">No presets match “{query}”.</p>
        )}
      </div>
    </div>
  );
}
