import { memo, useDeferredValue, useMemo, useState, type CSSProperties } from 'react';
import { Plus, Search, X } from 'lucide-react';
import {
  TEXT_PRESETS,
  type TextPreset,
  type TextPresetLine,
} from '../lib/textPresets';
import type { StyledTextPresetClip } from './libraryCatalog';
import type { TextClip } from './types';

export type CutTextCategory =
  | 'All'
  | 'Titles'
  | 'Captions'
  | 'Neon'
  | 'Social'
  | 'Burmese/Unicode'
  | 'Badges';

export const CUT_TEXT_CATEGORIES: readonly CutTextCategory[] = [
  'All',
  'Titles',
  'Captions',
  'Neon',
  'Social',
  'Burmese/Unicode',
  'Badges',
] as const;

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

const QUICK_HIERARCHY_STYLES: {
  id: string;
  label: string;
  previewSize: number;
  previewWeight: number;
  clip: StyledTextPresetClip;
}[] = [
  {
    id: 'heading',
    label: 'Add a heading',
    previewSize: 18,
    previewWeight: 800,
    clip: {
      ...DEFAULT_TEXT_BOX_CLIP,
      text: 'Add a heading',
      fontFamily: '"Space Grotesk", "Inter", sans-serif',
      fontWeight: 800,
      fontSize: 54,
      animation: 'pop',
    },
  },
  {
    id: 'subheading',
    label: 'Add a subheading',
    previewSize: 14,
    previewWeight: 600,
    clip: {
      ...DEFAULT_TEXT_BOX_CLIP,
      text: 'Add a subheading',
      fontFamily: '"Inter", system-ui, sans-serif',
      fontWeight: 600,
      fontSize: 36,
      animation: 'slide',
    },
  },
  {
    id: 'body',
    label: 'Add a little bit of body text',
    previewSize: 11,
    previewWeight: 400,
    clip: {
      ...DEFAULT_TEXT_BOX_CLIP,
      text: 'Add a little bit of body text',
      fontFamily: '"Inter", system-ui, sans-serif',
      fontWeight: 400,
      fontSize: 24,
      animation: 'fade',
    },
  },
];

/** Dedicated Burmese / Unicode presets seamlessly integrated into the gallery */
const BURMESE_UNICODE_PRESETS: TextPreset[] = [
  {
    id: 'unicode-myanmar-title',
    name: 'မင်္ဂလာပါ Title',
    category: 'Creator & Video',
    tags: ['burmese', 'myanmar', 'unicode', 'title'],
    cardBg: 'linear-gradient(135deg,#1e1b4b,#312e81)',
    effect: 'none',
    lines: [
      {
        text: 'မင်္ဂလာပါ',
        fontFamily: '"Noto Sans Myanmar", "Padauk", system-ui, sans-serif',
        fontSize: 56,
        fontWeight: 800,
        color: '#ffffff',
        shadowColor: 'rgba(0,0,0,0.65)',
        shadowBlur: 12,
        shadowOffsetY: 3,
      },
      {
        text: 'GLEEDWAVE STUDIO',
        fontFamily: '"Space Grotesk", system-ui, sans-serif',
        fontSize: 24,
        fontWeight: 600,
        color: '#a78bfa',
        letterSpacing: 3,
      },
    ],
  },
  {
    id: 'unicode-myanmar-caption',
    name: 'မြန်မာ Caption',
    category: 'Creator & Video',
    tags: ['burmese', 'myanmar', 'unicode', 'caption', 'subtitle'],
    cardBg: 'linear-gradient(135deg,#0f172a,#1e293b)',
    effect: 'badge',
    lines: [
      {
        text: 'ဗီဒီယို စာတန်းထိုး',
        fontFamily: '"Noto Sans Myanmar", "Padauk", system-ui, sans-serif',
        fontSize: 34,
        fontWeight: 700,
        color: '#fde047',
        backgroundColor: 'rgba(15, 23, 42, 0.84)',
        paddingX: 16,
        paddingY: 8,
        borderRadius: 10,
      },
    ],
  },
  {
    id: 'unicode-myanmar-neon',
    name: 'ရန်ကုန် Neon',
    category: 'Events & Music',
    tags: ['burmese', 'myanmar', 'unicode', 'neon', 'yangon'],
    cardBg: 'linear-gradient(135deg,#09090b,#1e1b4b)',
    effect: 'neon',
    lines: [
      {
        text: 'ရန်ကုန် ညနေခင်း',
        fontFamily: '"Noto Sans Myanmar", "Padauk", system-ui, sans-serif',
        fontSize: 44,
        fontWeight: 800,
        color: '#f472b6',
        shadowColor: '#ec4899',
        shadowBlur: 18,
      },
    ],
  },
  {
    id: 'unicode-cjk-editorial',
    name: '東京 / 서울 Editorial',
    category: 'Business & Editorial',
    tags: ['unicode', 'japanese', 'korean', 'cjk', 'multilingual'],
    cardBg: 'linear-gradient(135deg,#18181b,#27272a)',
    effect: 'none',
    lines: [
      {
        text: '東京 · SEOUL · 2026',
        fontFamily: '"Noto Sans JP", "Inter", system-ui, sans-serif',
        fontSize: 42,
        fontWeight: 700,
        color: '#f8fafc',
        letterSpacing: 2,
      },
    ],
  },
];

function classifyPresetCategory(preset: TextPreset): CutTextCategory[] {
  const cats: CutTextCategory[] = [];
  const tags = preset.tags.join(' ').toLowerCase();
  const name = preset.name.toLowerCase();

  if (
    tags.includes('burmese') ||
    tags.includes('myanmar') ||
    tags.includes('unicode') ||
    /[\u1000-\u109F\u3000-\u9FFF\uAC00-\uD7AF]/.test(preset.lines.map((l) => l.text).join(''))
  ) {
    cats.push('Burmese/Unicode');
  }
  if (preset.effect === 'neon' || tags.includes('neon') || tags.includes('glow') || name.includes('neon')) {
    cats.push('Neon');
  }
  if (
    preset.effect === 'badge' ||
    preset.effect === 'highlight' ||
    preset.category === 'Urgency & Sales' ||
    preset.lines.some((l) => Boolean(l.backgroundColor)) ||
    tags.includes('badge') ||
    tags.includes('sale') ||
    tags.includes('tag')
  ) {
    cats.push('Badges');
  }
  if (
    preset.category === 'Creator & Video' ||
    tags.includes('caption') ||
    tags.includes('subtitle') ||
    tags.includes('vlog') ||
    tags.includes('podcast')
  ) {
    cats.push('Captions');
  }
  if (
    preset.category === 'Fun, Stickers & Vibes' ||
    preset.category === 'Food & Drinks' ||
    preset.category === 'Family, Lifestyle & Aesthetic' ||
    tags.includes('social') ||
    tags.includes('tiktok') ||
    tags.includes('reels') ||
    tags.includes('youtube') ||
    tags.includes('viral')
  ) {
    cats.push('Social');
  }
  if (
    preset.category === 'Business & Editorial' ||
    preset.category === 'Events & Music' ||
    cats.length === 0
  ) {
    cats.push('Titles');
  }
  return cats;
}

export function designTextPresetToCutClip(preset: TextPreset): StyledTextPresetClip {
  const primary = preset.lines[0];
  const secondary = preset.lines.slice(1).map((l) => l.text).join(' · ').trim() || undefined;
  const hasBg = Boolean(primary?.backgroundColor);
  const hasShadow = Boolean(primary?.shadowColor);
  return {
    text: primary?.text || preset.name,
    subtitle: secondary,
    duration: 4,
    color: primary?.color || '#ffffff',
    bgColor: primary?.backgroundColor || 'rgba(15, 23, 42, 0.72)',
    pillBg: hasBg,
    background: hasBg
      ? {
          enabled: true,
          color: primary.backgroundColor || '#0f172a',
          opacity: 0.9,
          radius: primary.borderRadius ?? 10,
        }
      : { enabled: false, color: '#0f172a', opacity: 0.75, radius: 10 },
    textShadow: hasShadow || preset.effect === 'neon' || preset.effect === 'isometric3d',
    shadow: hasShadow
      ? {
          color: primary.shadowColor || '#000000',
          opacity: preset.effect === 'neon' ? 0.92 : 0.72,
          blur: primary.shadowBlur ?? (preset.effect === 'neon' ? 18 : 8),
          distance: primary.shadowOffsetY ?? 3,
        }
      : undefined,
    fontFamily: primary?.fontFamily || '"Inter", system-ui, sans-serif',
    fontWeight: primary?.fontWeight ?? 700,
    italic: Boolean(primary?.italic),
    textCase: primary?.uppercase ? 'upper' : 'none',
    letterSpacing: primary?.letterSpacing ?? 0,
    fontSize: Math.max(20, Math.min(64, Math.round((primary?.fontSize ?? 48) * 0.78))),
    strokeColor: primary?.strokeColor,
    strokeWidth: primary?.strokeWidth ? Math.min(8, Math.max(1, primary.strokeWidth * 0.5)) : 0,
    rotation: primary?.rotation ?? 0,
    position: 'center',
    posX: 50,
    posY: 50,
    opacity: 1,
    fadeIn: 0.18,
    fadeOut: 0.18,
    animation:
      preset.effect === 'neon' || preset.effect === 'glitch'
        ? 'pop'
        : preset.effect === 'badge'
          ? 'slide'
          : 'fade',
    align: 'center',
  };
}

function buildLinePreviewStyle(line: TextPresetLine, effect: TextPreset['effect']): CSSProperties {
  const scaledSize = Math.max(10, Math.min(22, Math.round(line.fontSize * 0.3)));
  const shadows: string[] = [];

  if (effect === 'neon' && line.shadowColor) {
    const blur = Math.max(5, Math.round((line.shadowBlur ?? 16) * 0.5));
    shadows.push(`0 0 ${blur}px ${line.shadowColor}`, `0 0 ${Math.round(blur * 1.7)}px ${line.shadowColor}`);
  } else if (effect === 'isometric3d' && line.shadowColor) {
    const c = line.shadowColor;
    shadows.push(`1px 1px 0 ${c}`, `2px 2px 0 ${c}`, `3px 3px 0 ${c}`);
  } else if (effect === 'glitch' && line.shadowColor) {
    shadows.push(`2px -1px 0 ${line.shadowColor}`, `-2px 1px 0 #38bdf8`);
  } else if (line.shadowColor) {
    shadows.push(
      `${Math.round((line.shadowOffsetX ?? 0) * 0.5)}px ${Math.round((line.shadowOffsetY ?? 2) * 0.5)}px ${Math.round((line.shadowBlur ?? 0) * 0.5)}px ${line.shadowColor}`,
    );
  }

  return {
    fontFamily: line.fontFamily,
    fontSize: `${scaledSize}px`,
    fontWeight: line.fontWeight,
    fontStyle: line.italic ? 'italic' : 'normal',
    textTransform: line.uppercase ? 'uppercase' : 'none',
    letterSpacing: line.letterSpacing ? `${Math.min(2.5, line.letterSpacing * 0.4)}px` : undefined,
    color: line.color,
    textShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
    backgroundColor: line.backgroundColor,
    padding: line.backgroundColor
      ? `${Math.max(1, Math.round((line.paddingY ?? 3) * 0.4))}px ${Math.max(4, Math.round((line.paddingX ?? 10) * 0.4))}px`
      : undefined,
    borderRadius: line.borderRadius ? `${Math.min(999, Math.round(line.borderRadius * 0.55))}px` : undefined,
    transform: line.rotation ? `rotate(${line.rotation}deg)` : undefined,
    WebkitTextStroke:
      line.strokeColor && line.strokeWidth
        ? `${Math.max(0.5, line.strokeWidth * 0.28)}px ${line.strokeColor}`
        : undefined,
  };
}

const DesignPresetTile = memo(function DesignPresetTile({
  preset,
  onAdd,
}: {
  preset: TextPreset;
  onAdd: (preset: TextPreset) => void;
}) {
  return (
    <button
      type="button"
      className="te-preset-card cut-shell-design-text-card"
      data-preset-id={preset.id}
      style={{ background: preset.cardBg }}
      title={`Add "${preset.name}" at playhead`}
      onClick={() => onAdd(preset)}
    >
      <div className="cut-shell-design-text-stage">
        {preset.lines.map((line, idx) => (
          <span
            key={`${preset.id}-${idx}`}
            className="cut-shell-design-text-line"
            style={buildLinePreviewStyle(line, preset.effect)}
          >
            {line.text}
          </span>
        ))}
      </div>
      <span className="te-preset-label">{preset.name}</span>
    </button>
  );
});

export interface TextPresetGalleryProps {
  onAddTitlePreset: (
    preset: Omit<TextClip, 'id' | 'track' | 'start'>,
    label?: string,
  ) => void;
}

const ALL_PRESETS_WITH_UNICODE: { preset: TextPreset; categories: CutTextCategory[] }[] = [
  ...TEXT_PRESETS.map((preset) => ({ preset, categories: classifyPresetCategory(preset) })),
  ...BURMESE_UNICODE_PRESETS.map((preset) => ({
    preset,
    categories: classifyPresetCategory(preset),
  })),
];

export function TextPresetGallery({ onAddTitlePreset }: TextPresetGalleryProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<CutTextCategory>('All');

  const presets = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return ALL_PRESETS_WITH_UNICODE.filter(({ preset, categories }) => {
      if (category !== 'All' && !categories.includes(category)) return false;
      if (!q) return true;
      return (
        preset.name.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q) ||
        preset.tags.some((t) => t.toLowerCase().includes(q)) ||
        preset.lines.some((l) => l.text.toLowerCase().includes(q))
      );
    }).map((entry) => entry.preset);
  }, [deferredQuery, category]);

  return (
    <div className="te-text-gallery" id="cut-text-presets">
      <div className="cut-shell-text-lib-head">
        <h3 className="te-text-gallery-title">Text Library</h3>
        <span className="mono cut-shell-text-count" data-testid="cut-text-preset-count">
          {TEXT_PRESETS.length} presets
        </span>
      </div>

      <div className="nle-search-pill full">
        <Search size={11} />
        <input
          id="edit-text-search-input"
          type="text"
          placeholder={`Search ${TEXT_PRESETS.length} /design presets…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search text presets"
        />
        {query && (
          <button
            type="button"
            className="cut-micro-btn"
            onClick={() => setQuery('')}
            aria-label="Clear text search"
          >
            <X size={10} />
          </button>
        )}
      </div>

      <button
        type="button"
        id="cut-lib-add-text-box"
        className="te-add-textbox-btn"
        onClick={() => onAddTitlePreset(DEFAULT_TEXT_BOX_CLIP, 'Text')}
      >
        <Plus size={13} /> <span>Add a text box</span>
      </button>

      {/* Default Heading / Subheading / Body quick styles from /design */}
      <div className="cut-shell-text-hierarchy" aria-label="Default text styles">
        {QUICK_HIERARCHY_STYLES.map((style) => (
          <button
            key={style.id}
            id={`cut-text-style-${style.id}`}
            type="button"
            className="cut-shell-hierarchy-btn"
            onClick={() => onAddTitlePreset(style.clip, style.label)}
          >
            <span
              style={{
                fontSize: `${style.previewSize}px`,
                fontWeight: style.previewWeight,
                lineHeight: 1.2,
              }}
            >
              {style.label}
            </span>
          </button>
        ))}
      </div>

      <div className="te-chip-row" role="tablist" aria-label="Preset categories">
        {CUT_TEXT_CATEGORIES.map((c) => (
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
          <DesignPresetTile
            key={p.id}
            preset={p}
            onAdd={(preset) => onAddTitlePreset(designTextPresetToCutClip(preset), preset.name)}
          />
        ))}
      </div>
      {presets.length === 0 && (
        <div className="te-preset-empty">No presets match &ldquo;{query}&rdquo;.</div>
      )}
    </div>
  );
}
