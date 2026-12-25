import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Brain,
  Sparkles,
  X,
  Plus,
  Check,
  Copy,
  Trash2,
  RefreshCw,
  ExternalLink,
  Palette,
  SlidersHorizontal,
  FileText,
  Layers,
  Maximize2,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';
import {
  BRAND_FONT_CHOICES,
  useBrainStore,
  type BrainSnippetCategory,
} from '../utils/brainStore';
import { formatRelativeTime } from '../utils/projectStore';

type BrainTab = 'brand' | 'style' | 'context';

const AESTHETIC_OPTIONS = [
  'Minimalist Glass',
  'Editorial Print',
  'Bold Tech',
  'Warm Organic',
  'High-Contrast Studio',
];

const DENSITY_OPTIONS = ['Spacious', 'Balanced', 'Compact'];
const MOTION_OPTIONS = ['Smooth & subtle', 'Snappy editorial', 'Still / zero motion'];
const ASPECT_OPTIONS = ['1:1 Social', '9:16 Story / Reel', '16:9 Widescreen', '3:4 Poster'];

interface BrainWorkspaceContentProps {
  mode: 'drawer' | 'page';
  onClose?: () => void;
}

export function BrainWorkspaceContent({ mode, onClose }: BrainWorkspaceContentProps) {
  const {
    brain,
    activeKit,
    setEnabled,
    selectBrandKit,
    addBrandKit,
    updateBrandKit,
    deleteBrandKit,
    addPalette,
    deletePalette,
    applyPaletteToActiveKit,
    updateStylePreferences,
    updateToneAndNotes,
    addContextSnippet,
    toggleContextSnippet,
    deleteContextSnippet,
    markLocalSyncStamp,
  } = useBrainStore();

  const [tab, setTab] = useState<BrainTab>('brand');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [syncToast, setSyncToast] = useState<string | null>(null);

  // Add brand kit form state
  const [addingKit, setAddingKit] = useState(false);
  const [newKitName, setNewKitName] = useState('');
  const [newKitTagline, setNewKitTagline] = useState('');

  // Add palette form state
  const [addingPalette, setAddingPalette] = useState(false);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [newPaletteColors, setNewPaletteColors] = useState('#0f172a, #2563eb, #38bdf8, #e0f2fe');

  // Add context snippet form state
  const [addingSnippet, setAddingSnippet] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState('');
  const [snippetCategory, setSnippetCategory] = useState<BrainSnippetCategory>('brief');
  const [snippetBody, setSnippetBody] = useState('');

  const handleCopyHex = (hex: string) => {
    void navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    window.setTimeout(() => {
      setCopiedHex((prev) => (prev === hex ? null : prev));
    }, 1400);
  };

  const handleSyncStub = () => {
    markLocalSyncStamp();
    setSyncToast('Saved locally · Sync bridge to chat.gleedwave.ai/brain queued');
    window.setTimeout(() => setSyncToast(null), 2800);
  };

  const handleLogoFileUpload = (
    variant: 'light' | 'dark',
    file: File | undefined,
  ) => {
    if (!file || !activeKit) return;
    if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.svg')) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateBrandKit(activeKit.id, {
          logos: {
            ...activeKit.logos,
            [variant]: reader.result,
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateKit = () => {
    if (!newKitName.trim()) return;
    addBrandKit({
      name: newKitName.trim(),
      tagline: newKitTagline.trim() || 'Custom Studio brand kit',
      primaryColor: activeKit?.primaryColor ?? '#2563eb',
      secondaryColor: activeKit?.secondaryColor ?? '#0f172a',
      accentColor: activeKit?.accentColor ?? '#38bdf8',
      surfaceColor: activeKit?.surfaceColor ?? '#0b1120',
      textColor: activeKit?.textColor ?? '#f8fafc',
      headingStyle: activeKit?.headingStyle ?? 'geometric',
      bodyStyle: activeKit?.bodyStyle ?? 'sans',
      fonts: activeKit?.fonts ? { ...activeKit.fonts } : undefined,
      logos: activeKit?.logos ? { ...activeKit.logos } : undefined,
      watermarkText: newKitName.trim(),
      watermarkOpacity: activeKit?.watermarkOpacity ?? 0.78,
    });
    setNewKitName('');
    setNewKitTagline('');
    setAddingKit(false);
  };

  const handleCreatePalette = () => {
    const parsed = newPaletteColors
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^#[0-9a-f]{3,8}$/i.test(s));
    if (parsed.length === 0) return;
    addPalette(newPaletteName.trim() || 'Custom Palette', parsed);
    setNewPaletteName('');
    setAddingPalette(false);
  };

  const handleCreateSnippet = () => {
    if (!snippetTitle.trim() || !snippetBody.trim()) return;
    addContextSnippet(snippetTitle, snippetBody, snippetCategory);
    setSnippetTitle('');
    setSnippetBody('');
    setAddingSnippet(false);
  };

  const activeSnippetCount = brain.contextSnippets.filter((s) => s.active).length;

  return (
    <div className={`brain-panel ${mode === 'page' ? 'brain-panel-page' : 'brain-panel-drawer'}`}>
      <header className="brain-header">
        <div className="brain-header-title-row">
          <div className="brain-badge-icon" aria-hidden="true">
            <Brain size={18} />
          </div>
          <div className="brain-header-copy">
            <div className="brain-title-line">
              <h2 className="brain-title">Brain</h2>
              <span className={`brain-status-pill ${brain.enabled ? 'on' : 'off'}`}>
                <Sparkles size={11} />
                {brain.enabled ? 'Context On' : 'Paused'}
              </span>
            </div>
            <p className="brain-subtitle">
              Saved brand kits, logos, palettes, fonts &amp; reusable context across Studio.
            </p>
          </div>
          <div className="brain-header-actions">
            {mode === 'drawer' && (
              <Link
                id="brain-open-full-view"
                to="/brain"
                className="studio-icon-btn"
                title="Open full Brain workspace"
                aria-label="Open full Brain workspace"
                onClick={onClose}
              >
                <Maximize2 size={15} />
              </Link>
            )}
            {mode === 'drawer' && onClose && (
              <button
                id="brain-drawer-close"
                type="button"
                className="studio-icon-btn"
                onClick={onClose}
                aria-label="Close Brain"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="brain-controls-bar">
          <label className="brain-toggle-row" htmlFor="brain-context-switch">
            <input
              id="brain-context-switch"
              type="checkbox"
              checked={brain.enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Apply active Brain kit &amp; context across Canvas, Photo &amp; Cut</span>
          </label>
        </div>

        <div className="brain-tabs" role="tablist" aria-label="Brain sections">
          <button
            id="brain-tab-brand"
            type="button"
            role="tab"
            aria-selected={tab === 'brand'}
            className={`brain-tab ${tab === 'brand' ? 'active' : ''}`}
            onClick={() => setTab('brand')}
          >
            <Layers size={14} />
            <span>Brand Kits</span>
          </button>
          <button
            id="brain-tab-style"
            type="button"
            role="tab"
            aria-selected={tab === 'style'}
            className={`brain-tab ${tab === 'style' ? 'active' : ''}`}
            onClick={() => setTab('style')}
          >
            <Palette size={14} />
            <span>Palettes &amp; Style</span>
          </button>
          <button
            id="brain-tab-context"
            type="button"
            role="tab"
            aria-selected={tab === 'context'}
            className={`brain-tab ${tab === 'context' ? 'active' : ''}`}
            onClick={() => setTab('context')}
          >
            <FileText size={14} />
            <span>Tone &amp; Context</span>
            <span className="brain-tab-count">{activeSnippetCount}</span>
          </button>
        </div>
      </header>

      <div className="brain-body">
        {tab === 'brand' && (
          <div className="brain-section-stack">
            <div className="brain-section-head">
              <div>
                <h3 className="brain-section-title">Saved Brand Kits</h3>
                <p className="brain-section-desc">
                  Active kit logos, swatches, fonts, and watermark sync instantly into Canvas, Photo, and Cut.
                </p>
              </div>
              <button
                id="brain-add-kit-btn"
                type="button"
                className="brain-ghost-btn"
                onClick={() => setAddingKit((v) => !v)}
              >
                <Plus size={14} /> New kit
              </button>
            </div>

            {addingKit && (
              <div className="brain-inline-form">
                <input
                  id="brain-new-kit-name"
                  type="text"
                  className="brain-input"
                  placeholder="Brand kit name (e.g. Launch 2026)"
                  value={newKitName}
                  onChange={(e) => setNewKitName(e.target.value)}
                />
                <input
                  type="text"
                  className="brain-input"
                  placeholder="Short tagline or visual direction"
                  value={newKitTagline}
                  onChange={(e) => setNewKitTagline(e.target.value)}
                />
                <div className="brain-inline-form-actions">
                  <button
                    type="button"
                    className="brain-ghost-btn"
                    onClick={() => setAddingKit(false)}
                  >
                    Cancel
                  </button>
                  <button
                    id="brain-save-new-kit-btn"
                    type="button"
                    className="brain-primary-btn"
                    onClick={handleCreateKit}
                  >
                    Save Kit
                  </button>
                </div>
              </div>
            )}

            <div className="brain-kit-list">
              {brain.brandKits.map((kit) => {
                const isSelected = kit.id === brain.activeBrandKitId;
                return (
                  <div
                    key={kit.id}
                    className={`brain-kit-card ${isSelected ? 'selected' : ''}`}
                  >
                    <button
                      id={`brain-select-kit-${kit.id}`}
                      type="button"
                      className="brain-kit-select"
                      onClick={() => selectBrandKit(kit.id)}
                    >
                      <div className="brain-kit-swatches" aria-hidden="true">
                        <span style={{ background: kit.primaryColor }} />
                        <span style={{ background: kit.secondaryColor }} />
                        <span style={{ background: kit.accentColor }} />
                        <span style={{ background: kit.surfaceColor }} />
                      </div>
                      <div className="brain-kit-meta">
                        <span className="brain-kit-name">
                          {kit.name}
                          {isSelected && <span className="brain-active-tag">Active</span>}
                        </span>
                        <span className="brain-kit-tagline">{kit.tagline}</span>
                      </div>
                    </button>
                    {brain.brandKits.length > 1 && (
                      <button
                        type="button"
                        className="studio-icon-btn brain-delete-btn"
                        aria-label={`Delete ${kit.name}`}
                        onClick={() => deleteBrandKit(kit.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {activeKit && (
              <div className="brain-editor-card">
                <div className="brain-editor-card-title">
                  <SlidersHorizontal size={14} />
                  <span>Active Kit — {activeKit.name}</span>
                </div>

                {/* Kit Name & Tagline */}
                <div className="brain-field-row">
                  <label className="brain-field">
                    <span className="brain-field-label">Kit Name</span>
                    <input
                      id="brain-kit-name-input"
                      type="text"
                      className="brain-input"
                      value={activeKit.name}
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, { name: e.target.value })
                      }
                    />
                  </label>
                  <label className="brain-field">
                    <span className="brain-field-label">Tagline</span>
                    <input
                      type="text"
                      className="brain-input"
                      value={activeKit.tagline}
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, { tagline: e.target.value })
                      }
                    />
                  </label>
                </div>

                {/* Brand Logos (Light & Dark PNG/SVG Data URLs) */}
                <div className="brain-logo-grid">
                  {(
                    [
                      ['light', 'Light Logo (for dark BG)', 'dark-bg'],
                      ['dark', 'Dark Logo (for light BG)', 'light-bg'],
                    ] as const
                  ).map(([variant, label, bgClass]) => {
                    const src = activeKit.logos?.[variant];
                    return (
                      <div key={variant} className="brain-logo-slot">
                        <span className="brain-field-label">{label}</span>
                        <div className={`brain-logo-preview ${bgClass}`}>
                          {src ? (
                            <img src={src} alt={`${activeKit.name} ${variant} logo`} />
                          ) : (
                            <span className="brain-logo-empty">
                              <ImageIcon size={14} /> No logo
                            </span>
                          )}
                        </div>
                        <div className="brain-logo-actions">
                          <label className="brain-mini-btn" style={{ cursor: 'pointer' }}>
                            <Upload size={11} /> Upload
                            <input
                              id={`brain-logo-upload-${variant}`}
                              type="file"
                              accept="image/png,image/svg+xml,image/webp,.png,.svg,.webp"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                handleLogoFileUpload(variant, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {src && (
                            <button
                              type="button"
                              className="brain-mini-btn"
                              onClick={() =>
                                updateBrandKit(activeKit.id, {
                                  logos: { ...activeKit.logos, [variant]: undefined },
                                })
                              }
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 5 Palette Swatches: Primary, Secondary, Accent, Background, Text */}
                <div className="brain-color-grid five">
                  {(
                    [
                      ['primaryColor', 'Primary'],
                      ['secondaryColor', 'Secondary'],
                      ['accentColor', 'Accent'],
                      ['surfaceColor', 'Background'],
                      ['textColor', 'Text'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="brain-color-field">
                      <span className="brain-field-label">{label}</span>
                      <div className="brain-color-input-row">
                        <input
                          id={`brain-color-${field}`}
                          type="color"
                          value={activeKit[field]}
                          onChange={(e) =>
                            updateBrandKit(activeKit.id, { [field]: e.target.value })
                          }
                        />
                        <code className="mono">{activeKit[field]}</code>
                      </div>
                    </label>
                  ))}
                </div>

                {/* Heading & Body Font Pair */}
                <div className="brain-field-row">
                  <label className="brain-field">
                    <span className="brain-field-label">Heading Font</span>
                    <select
                      id="brain-heading-font-select"
                      className="brain-select"
                      value={activeKit.fonts.heading}
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, {
                          fonts: { ...activeKit.fonts, heading: e.target.value },
                        })
                      }
                    >
                      {BRAND_FONT_CHOICES.map((f) => (
                        <option key={f.id} value={f.family}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="brain-field">
                    <span className="brain-field-label">Body Font</span>
                    <select
                      id="brain-body-font-select"
                      className="brain-select"
                      value={activeKit.fonts.body}
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, {
                          fonts: { ...activeKit.fonts, body: e.target.value },
                        })
                      }
                    >
                      {BRAND_FONT_CHOICES.map((f) => (
                        <option key={f.id} value={f.family}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Optional Watermark Text & Opacity */}
                <div className="brain-field-row">
                  <label className="brain-field">
                    <span className="brain-field-label">Watermark Text</span>
                    <input
                      id="brain-watermark-text-input"
                      type="text"
                      className="brain-input"
                      value={activeKit.watermarkText}
                      placeholder="e.g. studio.gleedwave.ai"
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, { watermarkText: e.target.value })
                      }
                    />
                  </label>
                  <label className="brain-field">
                    <span className="brain-field-label">
                      Watermark Opacity ({Math.round(activeKit.watermarkOpacity * 100)}%)
                    </span>
                    <input
                      id="brain-watermark-opacity-input"
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={activeKit.watermarkOpacity}
                      onChange={(e) =>
                        updateBrandKit(activeKit.id, {
                          watermarkOpacity: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'style' && (
          <div className="brain-section-stack">
            <div className="brain-section-head">
              <div>
                <h3 className="brain-section-title">Color Palettes</h3>
                <p className="brain-section-desc">
                  Click any swatch to copy hex, or apply a palette to your active brand kit.
                </p>
              </div>
              <button
                id="brain-add-palette-btn"
                type="button"
                className="brain-ghost-btn"
                onClick={() => setAddingPalette((v) => !v)}
              >
                <Plus size={14} /> Add palette
              </button>
            </div>

            {addingPalette && (
              <div className="brain-inline-form">
                <input
                  type="text"
                  className="brain-input"
                  placeholder="Palette name"
                  value={newPaletteName}
                  onChange={(e) => setNewPaletteName(e.target.value)}
                />
                <input
                  type="text"
                  className="brain-input mono"
                  placeholder="#0f172a, #2563eb, #38bdf8, #e0f2fe"
                  value={newPaletteColors}
                  onChange={(e) => setNewPaletteColors(e.target.value)}
                />
                <div className="brain-inline-form-actions">
                  <button
                    type="button"
                    className="brain-ghost-btn"
                    onClick={() => setAddingPalette(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="brain-primary-btn"
                    onClick={handleCreatePalette}
                  >
                    Save Palette
                  </button>
                </div>
              </div>
            )}

            <div className="brain-palette-list">
              {brain.palettes.map((palette) => (
                <div key={palette.id} className="brain-palette-card">
                  <div className="brain-palette-top">
                    <span className="brain-palette-name">{palette.name}</span>
                    <div className="brain-palette-actions">
                      <button
                        type="button"
                        className="brain-mini-btn"
                        onClick={() => applyPaletteToActiveKit(palette)}
                      >
                        Apply to kit
                      </button>
                      {brain.palettes.length > 1 && (
                        <button
                          type="button"
                          className="studio-icon-btn brain-delete-btn"
                          aria-label={`Delete ${palette.name}`}
                          onClick={() => deletePalette(palette.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="brain-swatch-strip">
                    {palette.colors.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className="brain-swatch-chip"
                        onClick={() => handleCopyHex(hex)}
                        title={`Copy ${hex}`}
                      >
                        <span className="brain-swatch-dot" style={{ background: hex }} />
                        <span className="mono">{copiedHex === hex ? 'Copied' : hex}</span>
                        {copiedHex === hex ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="brain-editor-card">
              <div className="brain-editor-card-title">
                <SlidersHorizontal size={14} />
                <span>Style Preferences</span>
              </div>

              <div className="brain-pref-group">
                <span className="brain-field-label">Visual Direction</span>
                <div className="brain-chip-wrap">
                  {AESTHETIC_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`brain-choice-chip ${
                        brain.stylePreferences.aesthetic === option ? 'selected' : ''
                      }`}
                      onClick={() => updateStylePreferences({ aesthetic: option })}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div className="brain-field-row">
                <label className="brain-field">
                  <span className="brain-field-label">Layout Density</span>
                  <select
                    className="brain-select"
                    value={brain.stylePreferences.layoutDensity}
                    onChange={(e) =>
                      updateStylePreferences({ layoutDensity: e.target.value })
                    }
                  >
                    {DENSITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="brain-field">
                  <span className="brain-field-label">Motion Pace</span>
                  <select
                    className="brain-select"
                    value={brain.stylePreferences.motionPace}
                    onChange={(e) =>
                      updateStylePreferences({ motionPace: e.target.value })
                    }
                  >
                    {MOTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="brain-field">
                <span className="brain-field-label">Default Output Aspect</span>
                <div className="brain-chip-wrap">
                  {ASPECT_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`brain-choice-chip ${
                        brain.stylePreferences.defaultAspect === opt ? 'selected' : ''
                      }`}
                      onClick={() => updateStylePreferences({ defaultAspect: opt })}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </label>
            </div>
          </div>
        )}

        {tab === 'context' && (
          <div className="brain-section-stack">
            <div className="brain-editor-card">
              <div className="brain-editor-card-title">
                <Sparkles size={14} />
                <span>Tone &amp; Prompt Directives</span>
              </div>
              <label className="brain-field">
                <span className="brain-field-label">Voice &amp; Tone</span>
                <input
                  id="brain-tone-input"
                  type="text"
                  className="brain-input"
                  value={brain.tone}
                  onChange={(e) => updateToneAndNotes({ tone: e.target.value })}
                  placeholder="e.g. Minimal, clear, confident, editorial"
                />
              </label>
              <label className="brain-field">
                <span className="brain-field-label">Default Prompt Notes</span>
                <textarea
                  id="brain-notes-input"
                  className="brain-textarea"
                  rows={3}
                  value={brain.promptNotes}
                  onChange={(e) => updateToneAndNotes({ promptNotes: e.target.value })}
                  placeholder="Reusable style guardrails, framing notes, or creative direction…"
                />
              </label>
            </div>

            <div className="brain-section-head">
              <div>
                <h3 className="brain-section-title">Reusable Project Context</h3>
                <p className="brain-section-desc">
                  Toggle creative briefs or brand notes to include them in Studio prompt handoffs.
                </p>
              </div>
              <button
                id="brain-add-snippet-btn"
                type="button"
                className="brain-ghost-btn"
                onClick={() => setAddingSnippet((v) => !v)}
              >
                <Plus size={14} /> Add note
              </button>
            </div>

            {addingSnippet && (
              <div className="brain-inline-form">
                <div className="brain-field-row">
                  <input
                    type="text"
                    className="brain-input"
                    placeholder="Context title"
                    value={snippetTitle}
                    onChange={(e) => setSnippetTitle(e.target.value)}
                  />
                  <select
                    className="brain-select"
                    value={snippetCategory}
                    onChange={(e) =>
                      setSnippetCategory(e.target.value as BrainSnippetCategory)
                    }
                  >
                    <option value="brand">Brand</option>
                    <option value="brief">Brief</option>
                    <option value="audience">Audience</option>
                    <option value="visual">Visual</option>
                  </select>
                </div>
                <textarea
                  className="brain-textarea"
                  rows={3}
                  placeholder="Describe the project context, audience, or visual rules…"
                  value={snippetBody}
                  onChange={(e) => setSnippetBody(e.target.value)}
                />
                <div className="brain-inline-form-actions">
                  <button
                    type="button"
                    className="brain-ghost-btn"
                    onClick={() => setAddingSnippet(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="brain-primary-btn"
                    onClick={handleCreateSnippet}
                  >
                    Add Context
                  </button>
                </div>
              </div>
            )}

            <div className="brain-snippet-list">
              {brain.contextSnippets.map((item) => (
                <div
                  key={item.id}
                  className={`brain-snippet-card ${item.active ? 'active' : ''}`}
                >
                  <div className="brain-snippet-top">
                    <label className="brain-snippet-toggle">
                      <input
                        type="checkbox"
                        checked={item.active}
                        onChange={() => toggleContextSnippet(item.id)}
                      />
                      <span className="brain-snippet-title">{item.title}</span>
                    </label>
                    <div className="brain-snippet-meta-right">
                      <span className="brain-category-pill">{item.category}</span>
                      <button
                        type="button"
                        className="studio-icon-btn brain-delete-btn"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => deleteContextSnippet(item.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="brain-snippet-body">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="brain-footer">
        <div className="brain-sync-info">
          <span className="brain-sync-dot" aria-hidden="true" />
          <div>
            <div className="brain-sync-title">Local-first Brain storage</div>
            <div className="brain-sync-sub">
              {syncToast
                ? syncToast
                : brain.lastSyncedAt
                  ? `Local snapshot updated ${formatRelativeTime(brain.lastSyncedAt)} · Ready for chat.gleedwave.ai/brain`
                  : 'Stored on device · Sync with chat.gleedwave.ai/brain ready'}
            </div>
          </div>
        </div>
        <div className="brain-footer-actions">
          <button
            id="brain-sync-btn"
            type="button"
            className="brain-ghost-btn"
            onClick={handleSyncStub}
          >
            <RefreshCw size={13} /> Sync
          </button>
          <a
            href={brain.syncEndpoint}
            target="_blank"
            rel="noopener noreferrer"
            className="brain-ghost-btn"
            title="Open Gleedwave Chat Brain"
          >
            <span>Chat Brain</span>
            <ExternalLink size={12} />
          </a>
        </div>
      </footer>
    </div>
  );
}

interface BrainDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function BrainDrawer({ open, onClose }: BrainDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      id="brain-drawer-backdrop"
      className="brain-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Gleedwave Studio Brain"
      onClick={onClose}
    >
      <div className="brain-drawer-shell" onClick={(e) => e.stopPropagation()}>
        <BrainWorkspaceContent mode="drawer" onClose={onClose} />
      </div>
    </div>
  );
}
