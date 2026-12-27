import { memo, useDeferredValue, useMemo, useState, type CSSProperties } from 'react';
import { Plus, Search, X } from 'lucide-react';
import {
  TEXT_PRESETS,
  TEXT_PRESET_CATEGORIES,
  type TextPreset,
  type TextPresetCategory,
  type TextPresetLine,
} from '../lib/textPresets';
import './textPresetsPanel.css';

export interface TextPresetsPanelProps {
  onAddTextBox: () => void;
  onSelectPreset: (preset: TextPreset) => void;
  /** Optional quick text style actions (e.g. Heading / Subheading / Body) */
  addButtonLabel?: string;
  /** 'dark' forces dark surface (for dark-only editor panels like /cut & /stage), 'auto' follows [data-theme] */
  surface?: 'auto' | 'dark' | 'light';
  /** Optional compact header title */
  title?: string;
}

function buildLinePreviewStyle(line: TextPresetLine, effect: TextPreset['effect']): CSSProperties {
  const scaledSize = Math.max(10, Math.min(26, Math.round(line.fontSize * 0.34)));
  const shadows: string[] = [];

  if (effect === 'neon' && line.shadowColor) {
    const blur = Math.max(6, Math.round((line.shadowBlur ?? 16) * 0.55));
    shadows.push(`0 0 ${blur}px ${line.shadowColor}`);
    shadows.push(`0 0 ${Math.round(blur * 1.8)}px ${line.shadowColor}`);
  } else if (effect === 'isometric3d' && line.shadowColor) {
    const c = line.shadowColor;
    shadows.push(`1px 1px 0 ${c}`, `2px 2px 0 ${c}`, `3px 3px 0 ${c}`, `4px 4px 0 ${c}`);
  } else if (effect === 'glitch' && line.shadowColor) {
    shadows.push(`2px -1px 0 ${line.shadowColor}`, `-2px 1px 0 #38bdf8`);
  } else if (line.shadowColor) {
    shadows.push(
      `${Math.round((line.shadowOffsetX ?? 0) * 0.5)}px ${Math.round((line.shadowOffsetY ?? 2) * 0.5)}px ${Math.round((line.shadowBlur ?? 0) * 0.5)}px ${line.shadowColor}`,
    );
  }

  const style: CSSProperties = {
    fontFamily: line.fontFamily,
    fontSize: `${scaledSize}px`,
    fontWeight: line.fontWeight,
    fontStyle: line.italic ? 'italic' : 'normal',
    textTransform: line.uppercase ? 'uppercase' : 'none',
    letterSpacing: line.letterSpacing ? `${Math.min(3, line.letterSpacing * 0.45)}px` : undefined,
    color: line.color,
    textShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
    backgroundColor: line.backgroundColor,
    padding:
      line.backgroundColor
        ? `${Math.max(1, Math.round((line.paddingY ?? 3) * 0.45))}px ${Math.max(4, Math.round((line.paddingX ?? 10) * 0.45))}px`
        : undefined,
    borderRadius: line.borderRadius ? `${Math.min(999, Math.round(line.borderRadius * 0.6))}px` : undefined,
    transform: line.rotation ? `rotate(${line.rotation}deg)` : undefined,
    WebkitTextStroke:
      line.strokeColor && line.strokeWidth
        ? `${Math.max(0.6, line.strokeWidth * 0.32)}px ${line.strokeColor}`
        : undefined,
  };

  return style;
}

const PresetCard = memo(function PresetCard({
  preset,
  onSelect,
}: {
  preset: TextPreset;
  onSelect: (preset: TextPreset) => void;
}) {
  return (
    <button
      type="button"
      className="tp-card"
      data-preset-id={preset.id}
      style={{ background: preset.cardBg }}
      onClick={() => onSelect(preset)}
      title={`${preset.name} · ${preset.category}`}
    >
      <div className="tp-card-stage">
        {preset.lines.map((line, idx) => (
          <span
            key={`${preset.id}-${idx}`}
            className="tp-card-line"
            style={buildLinePreviewStyle(line, preset.effect)}
          >
            {line.text}
          </span>
        ))}
      </div>
      <span className="tp-card-caption">{preset.name}</span>
    </button>
  );
});

export function TextPresetsPanel({
  onAddTextBox,
  onSelectPreset,
  addButtonLabel = 'Add a text box',
  surface = 'auto',
  title,
}: TextPresetsPanelProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<'All' | TextPresetCategory>('All');

  const filteredPresets = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return TEXT_PRESETS.filter((preset) => {
      if (category !== 'All' && preset.category !== category) return false;
      if (!q) return true;
      return (
        preset.name.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q) ||
        preset.tags.some((t) => t.toLowerCase().includes(q)) ||
        preset.lines.some((l) => l.text.toLowerCase().includes(q))
      );
    });
  }, [category, deferredQuery]);

  return (
    <div className={`tp-panel tp-surface-${surface}`} data-testid="shared-text-presets-panel">
      {title && (
        <div className="tp-header-row">
          <span className="tp-header-title">{title}</span>
          <span className="tp-header-count">{filteredPresets.length} styles</span>
        </div>
      )}

      <div className="tp-search-box">
        <Search size={14} className="tp-search-icon" />
        <input
          type="text"
          className="tp-search-input"
          placeholder={`Search ${TEXT_PRESETS.length} text presets...`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search text presets"
        />
        {query && (
          <button
            type="button"
            className="tp-search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <button
        type="button"
        className="tp-add-box-btn"
        onClick={onAddTextBox}
        data-testid="tp-add-text-box"
      >
        <Plus size={15} />
        <span>{addButtonLabel}</span>
      </button>

      <div className="tp-chips" role="tablist" aria-label="Text preset categories">
        <button
          type="button"
          role="tab"
          aria-selected={category === 'All'}
          className={`tp-chip ${category === 'All' ? 'active' : ''}`}
          onClick={() => setCategory('All')}
        >
          All ({TEXT_PRESETS.length})
        </button>
        {TEXT_PRESET_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            className={`tp-chip ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="tp-grid-scroll">
        {filteredPresets.length === 0 ? (
          <div className="tp-empty">No text presets match &ldquo;{query}&rdquo;.</div>
        ) : (
          <div className="tp-grid">
            {filteredPresets.map((preset) => (
              <PresetCard key={preset.id} preset={preset} onSelect={onSelectPreset} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
