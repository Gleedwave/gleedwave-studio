import { useDeferredValue, useMemo, useState } from 'react';
import { Plus, Search, Type, X } from 'lucide-react';
import {
  SHARED_TEXT_PRESETS,
  TEXT_PRESET_CATEGORIES,
  type TextPresetCategory,
  type TextStylePreset,
} from '../lib/textPresets';
import { loadGoogleFontCoepSafe } from '../lib/googleFonts';
import './textPresetsPanel.css';

export interface TextPresetsPanelProps {
  idPrefix: 'design' | 'photo' | 'cut' | 'stage' | 'board';
  onAddTextBox: () => void;
  onSelectPreset: (preset: TextStylePreset) => void;
  addButtonLabel?: string;
}

const SHORT_CATEGORY_LABELS: Record<TextPresetCategory, string> = {
  'Creator & Video': 'Creator & Video',
  'Fun/Stickers & Vibes': 'Fun & Vibes',
  'Business/Editorial': 'Business',
  'Urgency/Sales': 'Sales',
  'Food & Drinks': 'Food & Drinks',
  'Events/Music': 'Events & Music',
  'Family/Lifestyle/Aesthetic': 'Lifestyle',
};

/**
 * Shared 100+ Styled Font-Combination Text Presets panel for Gleedwave Studio editors
 * (/design, /photo, /cut, /stage, /board).
 */
export function TextPresetsPanel({
  idPrefix,
  onAddTextBox,
  onSelectPreset,
  addButtonLabel = 'Add a text box',
}: TextPresetsPanelProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | TextPresetCategory>('All');
  const deferredQuery = useDeferredValue(query);

  const filteredPresets = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return SHARED_TEXT_PRESETS.filter((preset) => {
      if (selectedCategory !== 'All' && preset.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        preset.name.toLowerCase().includes(q) ||
        preset.title.toLowerCase().includes(q) ||
        (preset.subtitle ?? '').toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q) ||
        preset.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [deferredQuery, selectedCategory]);

  const handleSelect = (preset: TextStylePreset) => {
    void loadGoogleFontCoepSafe(preset.fontFamily);
    if (preset.subtitleFontFamily) {
      void loadGoogleFontCoepSafe(preset.subtitleFontFamily);
    }
    onSelectPreset(preset);
  };

  return (
    <div
      id={`${idPrefix}-text-presets-panel`}
      className="tp-panel"
      data-testid="shared-text-presets-panel"
    >
      <button
        id={`${idPrefix}-add-textbox-btn`}
        type="button"
        className="tp-add-box-btn"
        onClick={onAddTextBox}
      >
        <Type size={15} />
        <span>{addButtonLabel}</span>
        <Plus size={14} />
      </button>

      <div className="tp-search-wrap">
        <Search size={13} className="tp-search-icon" />
        <input
          id={`${idPrefix}-text-presets-search`}
          type="text"
          className="tp-search-input"
          placeholder={`Search ${SHARED_TEXT_PRESETS.length} text presets…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search text presets"
        />
        {query && (
          <button
            type="button"
            className="tp-search-clear"
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="tp-chips" role="tablist" aria-label="Text preset categories">
        <button
          id={`${idPrefix}-tp-cat-all`}
          type="button"
          role="tab"
          aria-selected={selectedCategory === 'All'}
          className={`tp-chip ${selectedCategory === 'All' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('All')}
        >
          All ({SHARED_TEXT_PRESETS.length})
        </button>
        {TEXT_PRESET_CATEGORIES.map((cat) => {
          const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          return (
            <button
              key={cat}
              id={`${idPrefix}-tp-cat-${slug}`}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              className={`tp-chip ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {SHORT_CATEGORY_LABELS[cat]}
            </button>
          );
        })}
      </div>

      <div className="tp-count-row">
        <span>Font Combinations</span>
        <span>{filteredPresets.length} presets</span>
      </div>

      <div className="tp-grid-scroll">
        {filteredPresets.length === 0 ? (
          <div className="tp-empty">No matching text presets. Try another keyword.</div>
        ) : (
          <div className="tp-grid">
            {filteredPresets.map((preset) => {
              const previewFontSize = Math.max(13, Math.min(20, Math.round(preset.fontSize * 0.34)));
              return (
                <button
                  key={preset.id}
                  id={`${idPrefix}-tp-card-${preset.id}`}
                  type="button"
                  className="tp-card"
                  style={{ background: preset.previewBg }}
                  onClick={() => handleSelect(preset)}
                  title={`${preset.name} (${preset.category}) — Click to insert`}
                >
                  <span
                    className="tp-card-inner"
                    style={{
                      transform: preset.rotation ? `rotate(${preset.rotation}deg)` : undefined,
                    }}
                  >
                    <span
                      className="tp-card-title"
                      style={{
                        fontFamily: preset.fontFamily,
                        fontWeight: preset.fontWeight,
                        fontSize: `${previewFontSize}px`,
                        letterSpacing: `${Math.min(2, preset.letterSpacing * 0.6)}px`,
                        textTransform: preset.textTransform,
                        fontStyle: preset.italic ? 'italic' : 'normal',
                        color: preset.color,
                        backgroundColor: preset.pillBg ? preset.pillColor : 'transparent',
                        textShadow: preset.shadowCss,
                        paintOrder: preset.strokeColor && preset.strokeWidth ? 'stroke fill' : undefined,
                        WebkitTextStroke:
                          preset.strokeColor && preset.strokeWidth
                            ? `${Math.min(2.2, preset.strokeWidth * 0.75)}px ${preset.strokeColor}`
                            : undefined,
                      }}
                    >
                      {preset.title}
                    </span>
                    {preset.subtitle && (
                      <span
                        className="tp-card-sub"
                        style={{
                          fontFamily: preset.subtitleFontFamily || preset.fontFamily,
                          color: preset.subtitleColor || preset.accentColor,
                        }}
                      >
                        {preset.subtitle}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
