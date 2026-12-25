import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Palette,
  Type,
  Image as ImageIcon,
  Plus,
  Trash2,
  Pipette,
  Upload,
  Check,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  STUDIO_API_URL,
  extractPaletteFromImageFile,
  getBrandKitR2Path,
  getWcagContrastRatio,
  getWcagGrade,
  uploadBrandAssetFile,
  useSharedBrandKit,
  type WatermarkPosition,
} from '../utils/brandKitStore';
import {
  FONT_STYLE_GROUPS,
  ensureFontLoaded,
  fetchFontsIndex,
  getCachedFontsIndex,
  type CuratedFontEntry,
} from '../utils/fontLibrary';

const WM_POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'center', label: 'Center' },
];

export function BrandKitPanel() {
  const {
    collection,
    activeKit,
    selectKit,
    createKit,
    updateActiveKit,
    deleteKit,
    syncNow,
  } = useSharedBrandKit();

  const [fonts, setFonts] = useState<CuratedFontEntry[]>(() => getCachedFontsIndex());
  const [newKitName, setNewKitName] = useState('');
  const [addingKit, setAddingKit] = useState(false);
  const [extractedSwatches, setExtractedSwatches] = useState<string[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [dragSlot, setDragSlot] = useState<string | null>(null);

  const extractorInputRef = useRef<HTMLInputElement | null>(null);
  const logoLightRef = useRef<HTMLInputElement | null>(null);
  const logoDarkRef = useRef<HTMLInputElement | null>(null);
  const watermarkRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void fetchFontsIndex().then((list) => setFonts(list));
  }, []);

  if (!activeKit) return null;

  const lightNeutral = activeKit.colors.neutrals[0] ?? '#f8fafc';
  const darkNeutral =
    activeKit.colors.neutrals[activeKit.colors.neutrals.length - 1] ?? '#0b1120';

  const contrastChecks = [
    {
      label: 'Primary on Light',
      fg: activeKit.colors.primary,
      bg: lightNeutral,
    },
    {
      label: 'Primary on Dark',
      fg: activeKit.colors.primary,
      bg: darkNeutral,
    },
    {
      label: 'Accent on Dark',
      fg: activeKit.colors.accent,
      bg: darkNeutral,
    },
    {
      label: 'Secondary on Light',
      fg: activeKit.colors.secondary,
      bg: lightNeutral,
    },
  ].map((item) => {
    const ratio = getWcagContrastRatio(item.fg, item.bg);
    const grade = getWcagGrade(ratio);
    return { ...item, ratio, grade };
  });

  const handleExtractImage = async (file: File) => {
    setExtracting(true);
    try {
      const palette = await extractPaletteFromImageFile(file, 5);
      setExtractedSwatches(palette);
    } finally {
      setExtracting(false);
    }
  };

  const handleApplyExtracted = () => {
    if (extractedSwatches.length === 0) return;
    updateActiveKit((prev) => ({
      ...prev,
      colors: {
        primary: extractedSwatches[0] ?? prev.colors.primary,
        secondary: extractedSwatches[1] ?? prev.colors.secondary,
        accent: extractedSwatches[2] ?? prev.colors.accent,
        neutrals: [
          extractedSwatches[3] ?? prev.colors.neutrals[0] ?? '#f8fafc',
          prev.colors.neutrals[1] ?? '#e2e8f0',
          prev.colors.neutrals[2] ?? '#475569',
          extractedSwatches[4] ?? prev.colors.neutrals[3] ?? '#0b1120',
        ],
      },
    }));
  };

  const handleAssetUpload = async (
    slot: 'logoLight' | 'logoDark' | 'watermark',
    file: File,
  ) => {
    const url = await uploadBrandAssetFile(activeKit, slot, file);
    updateActiveKit((prev) => ({
      ...prev,
      assets: { ...prev.assets, [slot]: url },
    }));
  };

  const handleSlotDrop = (
    slot: 'logoLight' | 'logoDark' | 'watermark',
    e: DragEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    setDragSlot(null);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handleAssetUpload(slot, file);
    }
  };

  const handleSyncClick = async () => {
    const ok = await syncNow();
    setSyncNotice(
      ok
        ? `Synced to R2 at ${getBrandKitR2Path(activeKit)}`
        : STUDIO_API_URL
          ? 'Saved locally (R2 endpoint unreachable)'
          : `Saved locally · Ready for R2 path ${getBrandKitR2Path(activeKit)}`,
    );
    window.setTimeout(() => setSyncNotice(null), 3200);
  };

  const renderFontSelect = (
    id: string,
    label: string,
    value: string,
    field: 'heading' | 'body' | 'mono',
  ) => (
    <label className="bk-field">
      <span className="bk-label">{label}</span>
      <select
        id={id}
        className="brain-select"
        value={value}
        onChange={(e) => {
          const stack = e.target.value;
          void ensureFontLoaded(stack, field === 'heading' ? 700 : 400);
          updateActiveKit((prev) => ({
            ...prev,
            fonts: { ...prev.fonts, [field]: stack },
          }));
        }}
      >
        {FONT_STYLE_GROUPS.map((group) => {
          const groupFonts = fonts.filter((f) => f.styleGroup === group);
          if (groupFonts.length === 0) return null;
          return (
            <optgroup key={group} label={group}>
              {groupFonts.map((f) => (
                <option key={f.id} value={f.cssStack}>
                  {f.family} ({f.license})
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </label>
  );

  const wmPosStyle = (() => {
    const p = activeKit.watermarkDefaults.position;
    if (p === 'top-left') return { top: 12, left: 12 };
    if (p === 'top-right') return { top: 12, right: 12 };
    if (p === 'bottom-left') return { bottom: 12, left: 12 };
    if (p === 'center')
      return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
    return { bottom: 12, right: 12 };
  })();

  return (
    <div className="bk-root">
      {/* Header & Kit Switcher */}
      <header className="bk-header">
        <div className="bk-header-left">
          <div className="bk-title-row">
            <h1 className="bk-page-title">Shared Brand Kit</h1>
            <span className="bk-r2-pill mono">{getBrandKitR2Path(activeKit)}</span>
          </div>
          <p className="bk-page-sub">
            Shared across Canvas, Photo Export watermarks, and Cut titles &amp; brand overlays.
          </p>
        </div>

        <div className="bk-header-actions">
          <select
            id="brand-kit-selector"
            className="brain-select bk-kit-select"
            value={activeKit.id}
            onChange={(e) => selectKit(e.target.value)}
            aria-label="Select brand kit"
          >
            {collection.kits.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>

          <button
            id="brand-kit-new-btn"
            type="button"
            className="brain-ghost-btn"
            onClick={() => setAddingKit((v) => !v)}
          >
            <Plus size={14} /> New Kit
          </button>

          {collection.kits.length > 1 && (
            <button
              type="button"
              className="studio-icon-btn brain-delete-btn"
              onClick={() => deleteKit(activeKit.id)}
              title="Delete active kit"
              aria-label="Delete active kit"
            >
              <Trash2 size={14} />
            </button>
          )}

          <button
            id="brand-kit-sync-btn"
            type="button"
            className="brain-primary-btn"
            onClick={() => void handleSyncClick()}
          >
            <RefreshCw size={13} /> Sync R2
          </button>
        </div>
      </header>

      {syncNotice && (
        <div className="bk-notice" role="status">
          <Check size={14} /> <span>{syncNotice}</span>
        </div>
      )}

      {addingKit && (
        <div className="bk-new-kit-bar">
          <input
            type="text"
            className="brain-input"
            placeholder="New brand kit name (e.g. Summer Campaign 2026)"
            value={newKitName}
            onChange={(e) => setNewKitName(e.target.value)}
          />
          <button
            type="button"
            className="brain-primary-btn"
            onClick={() => {
              if (!newKitName.trim()) return;
              createKit(newKitName);
              setNewKitName('');
              setAddingKit(false);
            }}
          >
            Create
          </button>
          <button
            type="button"
            className="brain-ghost-btn"
            onClick={() => setAddingKit(false)}
          >
            Cancel
          </button>
        </div>
      )}

      {/* 3-Section Brand Kit Grid */}
      <div className="bk-grid">
        {/* SECTION 1: Colors, Canvas Color Extractor & WCAG Contrast */}
        <section className="bk-card" aria-labelledby="bk-sec-colors">
          <div className="bk-card-head">
            <Palette size={16} />
            <div>
              <h2 id="bk-sec-colors">1. Brand Colors &amp; Contrast</h2>
              <p>Editable hex swatches, client-side image extractor &amp; WCAG 2.1 checks.</p>
            </div>
          </div>

          <div className="bk-swatch-grid">
            {(
              [
                ['primary', 'Primary'],
                ['secondary', 'Secondary'],
                ['accent', 'Accent'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="bk-color-tile">
                <span className="bk-label">{label}</span>
                <div className="bk-color-box">
                  <input
                    id={`bk-color-${key}`}
                    type="color"
                    value={activeKit.colors[key]}
                    onChange={(e) =>
                      updateActiveKit((prev) => ({
                        ...prev,
                        colors: { ...prev.colors, [key]: e.target.value },
                      }))
                    }
                  />
                  <input
                    type="text"
                    className="bk-hex-input mono"
                    value={activeKit.colors[key]}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/^#[0-9a-f]{6}$/i.test(val)) {
                        updateActiveKit((prev) => ({
                          ...prev,
                          colors: { ...prev.colors, [key]: val },
                        }));
                      }
                    }}
                  />
                </div>
              </label>
            ))}
          </div>

          <div className="bk-neutrals-block">
            <div className="bk-row-head">
              <span className="bk-label">Neutrals</span>
              <button
                type="button"
                className="brain-mini-btn"
                onClick={() =>
                  updateActiveKit((prev) => ({
                    ...prev,
                    colors: {
                      ...prev.colors,
                      neutrals: [...prev.colors.neutrals.slice(0, 5), '#94a3b8'],
                    },
                  }))
                }
              >
                + Neutral
              </button>
            </div>
            <div className="bk-neutrals-row">
              {activeKit.colors.neutrals.map((hex, idx) => (
                <div key={`${idx}-${hex}`} className="bk-neutral-pill">
                  <input
                    type="color"
                    value={hex}
                    aria-label={`Neutral color ${idx + 1}`}
                    onChange={(e) =>
                      updateActiveKit((prev) => {
                        const next = [...prev.colors.neutrals];
                        next[idx] = e.target.value;
                        return { ...prev, colors: { ...prev.colors, neutrals: next } };
                      })
                    }
                  />
                  <span className="mono">{hex}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Client-side HTML <canvas> image color extractor */}
          <div className="bk-extractor-box">
            <input
              ref={extractorInputRef}
              id="bk-extractor-file"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleExtractImage(file);
                e.target.value = '';
              }}
            />
            <div className="bk-row-head">
              <span className="bk-label">
                <Pipette size={13} style={{ display: 'inline', verticalAlign: '-2px' }} />{' '}
                Extract Palette from Image (Canvas 2D)
              </span>
              <button
                id="bk-extract-btn"
                type="button"
                className="brain-ghost-btn"
                onClick={() => extractorInputRef.current?.click()}
                disabled={extracting}
              >
                <Upload size={12} /> {extracting ? 'Extracting…' : 'Pick Image'}
              </button>
            </div>

            {extractedSwatches.length > 0 && (
              <div className="bk-extracted-row">
                <div className="bk-extracted-swatches">
                  {extractedSwatches.map((hex) => (
                    <span
                      key={hex}
                      className="bk-extracted-chip mono"
                      title={hex}
                    >
                      <i style={{ background: hex }} />
                      {hex}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="brain-mini-btn"
                  onClick={handleApplyExtracted}
                >
                  <Sparkles size={11} /> Apply to kit
                </button>
              </div>
            )}
          </div>

          {/* WCAG Contrast Matrix */}
          <div className="bk-wcag-block">
            <span className="bk-label">WCAG 2.1 Contrast Indicator</span>
            <div className="bk-wcag-grid">
              {contrastChecks.map((c) => (
                <div key={c.label} className="bk-wcag-item">
                  <span
                    className="bk-wcag-sample"
                    style={{ background: c.bg, color: c.fg }}
                  >
                    Aa
                  </span>
                  <div className="bk-wcag-meta">
                    <span>{c.label}</span>
                    <strong className="mono">{c.ratio}:1</strong>
                  </div>
                  <span
                    className={`bk-wcag-badge ${c.grade.pass ? 'pass' : 'fail'}`}
                  >
                    {c.grade.pass ? (
                      <ShieldCheck size={11} />
                    ) : (
                      <AlertTriangle size={11} />
                    )}
                    {c.grade.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 2: Typography & Live Preview */}
        <section className="bk-card" aria-labelledby="bk-sec-fonts">
          <div className="bk-card-head">
            <Type size={16} />
            <div>
              <h2 id="bk-sec-fonts">2. Typography &amp; Free Font Library</h2>
              <p>Commercial-safe SIL OFL / Apache 2.0 fonts lazy-loaded on demand.</p>
            </div>
          </div>

          <div className="bk-fonts-controls">
            {renderFontSelect('bk-font-heading', 'Heading Font', activeKit.fonts.heading, 'heading')}
            {renderFontSelect('bk-font-body', 'Body Font', activeKit.fonts.body, 'body')}
            {renderFontSelect('bk-font-mono', 'Mono / Caption Font', activeKit.fonts.mono, 'mono')}
          </div>

          <div
            className="bk-type-preview"
            style={{
              background: darkNeutral,
              color: lightNeutral,
              borderColor: activeKit.colors.accent,
            }}
          >
            <span
              className="bk-type-badge"
              style={{
                background: activeKit.colors.primary,
                color: '#ffffff',
                fontFamily: activeKit.fonts.mono,
              }}
            >
              {activeKit.name.toUpperCase()} · SPECIMEN
            </span>
            <h3
              className="bk-type-heading"
              style={{ fontFamily: activeKit.fonts.heading, color: lightNeutral }}
            >
              Create bold visuals with local-first speed.
            </h3>
            <p
              className="bk-type-body"
              style={{ fontFamily: activeKit.fonts.body, color: lightNeutral, opacity: 0.84 }}
            >
              Your heading, body, and mono fonts sync cleanly across Canvas designs, Cut lower
              thirds, and burned-in captions.
            </p>
            <div
              className="bk-type-mono-line"
              style={{ fontFamily: activeKit.fonts.mono, color: activeKit.colors.accent }}
            >
              00:04.12 · 1080×1920 · 60 FPS · STUDIO.GLEEDWAVE.AI
            </div>
          </div>
        </section>

        {/* SECTION 3: Logos & Watermark Defaults */}
        <section className="bk-card" aria-labelledby="bk-sec-assets">
          <div className="bk-card-head">
            <ImageIcon size={16} />
            <div>
              <h2 id="bk-sec-assets">3. Logos &amp; Watermark Defaults</h2>
              <p>Drag-and-drop PNG/SVG/WebP assets with live corner &amp; opacity preview.</p>
            </div>
          </div>

          <div className="bk-asset-slots">
            {(
              [
                ['logoLight', 'Logo (Light)', logoLightRef, '#0f172a'],
                ['logoDark', 'Logo (Dark)', logoDarkRef, '#f8fafc'],
                ['watermark', 'Watermark', watermarkRef, '#1e293b'],
              ] as const
            ).map(([slot, label, ref, previewBg]) => {
              const currentUrl = activeKit.assets[slot];
              return (
                <div
                  key={slot}
                  className={`bk-drop-slot ${dragSlot === slot ? 'dragging' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragSlot(slot);
                  }}
                  onDragLeave={() => setDragSlot(null)}
                  onDrop={(e) => handleSlotDrop(slot, e)}
                >
                  <input
                    ref={ref}
                    id={`bk-upload-${slot}`}
                    type="file"
                    accept="image/*,.svg"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAssetUpload(slot, file);
                      e.target.value = '';
                    }}
                  />
                  <div className="bk-slot-head">
                    <span className="bk-label">{label}</span>
                    {currentUrl && (
                      <button
                        type="button"
                        className="bk-clear-link"
                        onClick={() =>
                          updateActiveKit((prev) => ({
                            ...prev,
                            assets: { ...prev.assets, [slot]: null },
                          }))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="bk-slot-preview"
                    style={{ background: previewBg }}
                    onClick={() => ref.current?.click()}
                  >
                    {currentUrl ? (
                      <img src={currentUrl} alt={label} className="bk-slot-img" />
                    ) : (
                      <span className="bk-slot-empty">
                        <Upload size={14} /> Drop or click
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Watermark Defaults + Interactive Preview */}
          <div className="bk-wm-controls">
            <div className="bk-field">
              <span className="bk-label">Watermark Position</span>
              <div className="bk-pos-pills">
                {WM_POSITIONS.map((pos) => (
                  <button
                    key={pos.id}
                    id={`bk-wm-pos-${pos.id}`}
                    type="button"
                    className={`brain-choice-chip ${
                      activeKit.watermarkDefaults.position === pos.id ? 'selected' : ''
                    }`}
                    onClick={() =>
                      updateActiveKit((prev) => ({
                        ...prev,
                        watermarkDefaults: {
                          ...prev.watermarkDefaults,
                          position: pos.id,
                        },
                      }))
                    }
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bk-sliders-row">
              <label className="bk-slider-field">
                <div className="bk-row-head">
                  <span className="bk-label">Opacity</span>
                  <span className="mono bk-val">
                    {Math.round(activeKit.watermarkDefaults.opacity * 100)}%
                  </span>
                </div>
                <input
                  id="bk-wm-opacity"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={activeKit.watermarkDefaults.opacity}
                  onChange={(e) =>
                    updateActiveKit((prev) => ({
                      ...prev,
                      watermarkDefaults: {
                        ...prev.watermarkDefaults,
                        opacity: Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>

              <label className="bk-slider-field">
                <div className="bk-row-head">
                  <span className="bk-label">Scale</span>
                  <span className="mono bk-val">
                    {Math.round(activeKit.watermarkDefaults.scale * 100)}%
                  </span>
                </div>
                <input
                  id="bk-wm-scale"
                  type="range"
                  min={0.06}
                  max={0.4}
                  step={0.02}
                  value={activeKit.watermarkDefaults.scale}
                  onChange={(e) =>
                    updateActiveKit((prev) => ({
                      ...prev,
                      watermarkDefaults: {
                        ...prev.watermarkDefaults,
                        scale: Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>
            </div>

            <div
              className="bk-wm-stage"
              style={{
                background: `linear-gradient(135deg, ${activeKit.colors.secondary} 0%, ${activeKit.colors.primary} 100%)`,
              }}
              aria-label="Watermark placement preview"
            >
              <span className="bk-wm-stage-label">Photo &amp; Video Watermark Preview</span>
              <div
                className="bk-wm-badge"
                style={{
                  ...wmPosStyle,
                  opacity: activeKit.watermarkDefaults.opacity,
                  ...(activeKit.assets.watermark || activeKit.assets.logoLight
                    ? { width: `${Math.round(activeKit.watermarkDefaults.scale * 240)}px` }
                    : { width: 'auto', maxWidth: '80%' }),
                }}
              >
                {activeKit.assets.watermark || activeKit.assets.logoLight ? (
                  <img
                    src={activeKit.assets.watermark || activeKit.assets.logoLight || ''}
                    alt="Watermark preview"
                    style={{ width: '100%', height: 'auto', display: 'block' }}
                  />
                ) : (
                  <span
                    className="bk-wm-text-fallback"
                    style={{ fontFamily: activeKit.fonts.mono }}
                  >
                    {activeKit.name}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
