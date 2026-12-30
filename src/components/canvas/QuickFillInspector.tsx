import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Sparkles,
  FileText,
  LayoutGrid,
  X,
  Upload,
  QrCode,
  Download,
  Palette,
  Shapes,
} from 'lucide-react';
import QRCode from 'qrcode';
import type {
  CanvasLayer,
  CanvasPageData,
  CircularSealBadgeConfig,
  InterlockingMonogramConfig,
  PageBackground,
  QuickFillConfig,
  QuickFillPalettePreset,
  UploadedAsset,
} from './types';
import {
  deriveMonogramInitials,
  fetchLogoMarksManifest,
  getCachedLogoMarksManifest,
  LOGO_MARK_CATEGORIES,
  type LogoMarkCategory,
  type LogoMarkItem,
  type LogoMarksManifest,
} from '../../utils/logoMarksLibrary';
import { LogoMarkPreview } from './LogoMarkPreview';

const MARK_CATEGORY_SHORT_LABELS: Record<LogoMarkCategory, string> = {
  'Botanical & Floral': 'Botanical',
  'Café, Food & Bakery': 'Café & Food',
  'Craft, Salon & Local Business': 'Craft & Salon',
  'Outdoor, Coastal & Lifestyle': 'Outdoor',
  Animals: 'Animals',
  Birds: 'Birds',
  Trees: 'Trees',
  'Letter Styles': 'Letter Styles',
};

interface QuickFillInspectorProps {
  open: boolean;
  onClose: () => void;
  quickFill: QuickFillConfig;
  page: CanvasPageData;
  uploads: UploadedAsset[];
  onUpdateLayerText: (layerId: string, nextText: string) => void;
  onUpdateCircularBadge?: (layerId: string, patch: Partial<CircularSealBadgeConfig>) => void;
  onUpdateInterlockingMonogram?: (
    layerId: string,
    patch: Partial<InterlockingMonogramConfig>,
  ) => void;
  onSwapLogoMark?: (mark: LogoMarkItem) => void;
  onApplyPalette: (palette: QuickFillPalettePreset) => void;
  onToggleTransparentBg: (transparent: boolean) => void;
  onReplaceSlotPhotoFile: (layerId: string, file: File) => void;
  onReplaceSlotPhotoUrl: (layerId: string, src: string) => void;
  onUpdateBackground: (patch: Partial<PageBackground>) => void;
  onUpdateCollageGap: (gapPx: number) => void;
  onExportTransparentPng: () => void;
}

const COLLAGE_BG_SWATCHES = [
  '#ffffff',
  '#faf8f5',
  '#f2ece1',
  '#fff1f2',
  '#ffedd5',
  '#f0fdf4',
  '#eff6ff',
  '#141414',
  '#0f172a',
];

export function QuickFillInspector({
  open,
  onClose,
  quickFill,
  page,
  uploads,
  onUpdateLayerText,
  onUpdateCircularBadge,
  onUpdateInterlockingMonogram,
  onSwapLogoMark,
  onApplyPalette,
  onToggleTransparentBg,
  onReplaceSlotPhotoFile,
  onReplaceSlotPhotoUrl,
  onUpdateBackground,
  onUpdateCollageGap,
  onExportTransparentPng,
}: QuickFillInspectorProps) {
  const [gapPx, setGapPx] = useState<number>(quickFill.defaultGap ?? 18);
  const [qrInput, setQrInput] = useState<string>(quickFill.qrPlaceholderUrl ?? 'https://studio.gleedwave.ai');
  const [qrBusy, setQrBusy] = useState(false);
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);
  const [marksManifest, setMarksManifest] = useState<LogoMarksManifest | null>(() =>
    getCachedLogoMarksManifest(),
  );
  const [marksLoading, setMarksLoading] = useState(false);
  const [activeMarkCategory, setActiveMarkCategory] = useState<LogoMarkCategory>(
    LOGO_MARK_CATEGORIES[0],
  );
  const [swappingMarkId, setSwappingMarkId] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  // Lazy-load the R2 logo-marks manifest once and reuse from module memory cache
  useEffect(() => {
    if (!open || quickFill.family !== 'logo') return;
    const cached = getCachedLogoMarksManifest();
    if (cached) {
      setMarksManifest(cached);
      return;
    }
    let cancelled = false;
    setMarksLoading(true);
    void fetchLogoMarksManifest().then((m) => {
      if (!cancelled) {
        setMarksManifest(m);
        setMarksLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, quickFill.family]);

  // Auto-select the active mark's category when switching between logo templates
  const activeLogoIcon = page.layers.find((l) => l.smartRole === 'logo-icon');
  useEffect(() => {
    if (!marksManifest || !activeLogoIcon?.logoMarkId) return;
    const found = marksManifest.marks.find((m) => m.id === activeLogoIcon.logoMarkId);
    if (found && (LOGO_MARK_CATEGORIES as readonly string[]).includes(found.category)) {
      setActiveMarkCategory(found.category as LogoMarkCategory);
    }
  }, [marksManifest, activeLogoIcon?.logoMarkId]);

  if (!open) return null;

  const byRole = (role: string): CanvasLayer | undefined =>
    page.layers.find((l) => l.smartRole === role);

  const familyMeta =
    quickFill.family === 'logo'
      ? { badge: 'Logo Quick Fill', title: 'Brand & Export', Icon: Sparkles }
      : quickFill.family === 'flyer'
        ? { badge: 'Flyer & Sign Quick Fill', title: 'Edit Copy & Style', Icon: FileText }
        : { badge: 'Collage Quick Fill', title: 'Photos & Grid', Icon: LayoutGrid };

  const FamilyIcon = familyMeta.Icon;

  const isTransparent = page.background.mode === 'transparent';

  // Collage photo slots sorted by index (collage-slot-1..N)
  const photoSlots = page.layers
    .filter((l) => l.kind === 'image' && l.smartRole?.startsWith('collage-slot-'))
    .sort((a, b) => {
      const na = Number(a.smartRole?.replace('collage-slot-', '') || 0);
      const nb = Number(b.smartRole?.replace('collage-slot-', '') || 0);
      return na - nb;
    });

  const imageUploads = uploads.filter(
    (u) => u.mediaType !== 'video' && !u.mimeType.startsWith('video/'),
  );

  const handleGenerateQr = async () => {
    const qrLayer = byRole('flyer-qr-slot');
    if (!qrLayer || !qrInput.trim()) return;
    setQrBusy(true);
    try {
      const dataUrl = await QRCode.toDataURL(qrInput.trim(), {
        width: 512,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      onReplaceSlotPhotoUrl(qrLayer.id, dataUrl);
      const contactLayer = byRole('flyer-contact');
      if (contactLayer) {
        onUpdateLayerText(contactLayer.id, qrInput.trim());
      }
    } catch {
      // ignore QR generation failure
    } finally {
      setQrBusy(false);
    }
  };

  const handleSlotDrop = (slotId: string, e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverSlotId(null);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onReplaceSlotPhotoFile(slotId, file);
    }
  };

  return (
    <aside
      id="design-quick-fill-inspector"
      className="cnv-smart-inspector"
      aria-label="Template Quick Fill Inspector"
      data-quickfill-family={quickFill.family}
    >
      <div className="cnv-si-header">
        <div className="cnv-si-title-wrap">
          <span className="cnv-si-badge">
            <FamilyIcon size={11} />
            <span>{familyMeta.badge}</span>
          </span>
          <h3 className="cnv-si-title">{familyMeta.title}</h3>
        </div>
        <button
          type="button"
          className="cnv-icon-btn"
          onClick={onClose}
          title="Close Quick Fill"
          aria-label="Close Quick Fill Inspector"
        >
          <X size={14} />
        </button>
      </div>

      <div className="cnv-si-scroll">
        {/* ==================== LOGO QUICK FILL ==================== */}
        {quickFill.family === 'logo' && (
          <>
            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Brand Identity</span>
              </div>

              {byRole('logo-monogram') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-logo-monogram">
                    Monogram Initials
                  </label>
                  <input
                    id="qf-logo-monogram"
                    type="text"
                    className="cnv-si-input"
                    maxLength={4}
                    value={byRole('logo-monogram')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-monogram');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('logo-monogram-svg')?.interlockingMonogram && onUpdateInterlockingMonogram && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-monogram-brand">
                    Brand Name
                  </label>
                  <input
                    id="qf-monogram-brand"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('logo-monogram-svg')?.interlockingMonogram?.brandName ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-monogram-svg');
                      if (!l?.interlockingMonogram) return;
                      const nextBrand = e.target.value;
                      const [firstLetter, secondLetter] = deriveMonogramInitials(nextBrand);
                      onUpdateInterlockingMonogram(l.id, {
                        brandName: nextBrand,
                        firstLetter,
                        secondLetter,
                      });
                    }}
                  />
                  <label className="cnv-si-label" htmlFor="qf-monogram-first">
                    Monogram Initials
                  </label>
                  <div className="cnv-qf-monogram-pair">
                    <input
                      id="qf-monogram-first"
                      type="text"
                      className="cnv-si-input cnv-qf-monogram-char"
                      maxLength={1}
                      aria-label="First monogram initial"
                      value={
                        byRole('logo-monogram-svg')?.interlockingMonogram?.firstLetter ??
                        deriveMonogramInitials(
                          byRole('logo-monogram-svg')?.interlockingMonogram?.brandName ??
                            byRole('logo-brand')?.text,
                        )[0]
                      }
                      onChange={(e) => {
                        const l = byRole('logo-monogram-svg');
                        if (!l) return;
                        onUpdateInterlockingMonogram(l.id, {
                          firstLetter: e.target.value.slice(0, 1).toUpperCase(),
                        });
                      }}
                    />
                    <input
                      id="qf-monogram-second"
                      type="text"
                      className="cnv-si-input cnv-qf-monogram-char"
                      maxLength={1}
                      aria-label="Second monogram initial"
                      value={
                        byRole('logo-monogram-svg')?.interlockingMonogram?.secondLetter ??
                        deriveMonogramInitials(
                          byRole('logo-monogram-svg')?.interlockingMonogram?.brandName ??
                            byRole('logo-brand')?.text,
                        )[1]
                      }
                      onChange={(e) => {
                        const l = byRole('logo-monogram-svg');
                        if (!l) return;
                        onUpdateInterlockingMonogram(l.id, {
                          secondLetter: e.target.value.slice(0, 1).toUpperCase(),
                        });
                      }}
                    />
                  </div>
                </>
              )}

              {byRole('logo-brand') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-logo-brand">
                    Brand Name
                  </label>
                  <input
                    id="qf-logo-brand"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('logo-brand')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-brand');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('logo-tagline') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-logo-tagline">
                    Tagline
                  </label>
                  <input
                    id="qf-logo-tagline"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('logo-tagline')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-tagline');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('logo-badge')?.circularBadge && onUpdateCircularBadge && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-logo-badge-top">
                    Seal Top Arc (Brand Name)
                  </label>
                  <input
                    id="qf-logo-badge-top"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('logo-badge')?.circularBadge?.topText ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-badge');
                      if (l) onUpdateCircularBadge(l.id, { topText: e.target.value });
                    }}
                  />
                  <label className="cnv-si-label" htmlFor="qf-logo-badge-bottom">
                    Seal Bottom Arc (Tagline)
                  </label>
                  <input
                    id="qf-logo-badge-bottom"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('logo-badge')?.circularBadge?.bottomText ?? ''}
                    onChange={(e) => {
                      const l = byRole('logo-badge');
                      if (l) onUpdateCircularBadge(l.id, { bottomText: e.target.value });
                    }}
                  />
                  <div className="cnv-qf-divider-row">
                    <span className="cnv-si-label" style={{ margin: 0 }}>
                      Arc Divider
                    </span>
                    <div className="cnv-qf-divider-pills">
                      {(['•', '★'] as const).map((div) => {
                        const l = byRole('logo-badge');
                        const active = (l?.circularBadge?.divider ?? '•') === div;
                        return (
                          <button
                            key={div}
                            type="button"
                            className={`cnv-qf-cat-pill${active ? ' active' : ''}`}
                            onClick={() => l && onUpdateCircularBadge(l.id, { divider: div })}
                          >
                            {div}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </section>

            {onSwapLogoMark && activeLogoIcon && (
              <section className="cnv-si-section" data-testid="qf-swap-mark-section">
                <div className="cnv-si-sec-head">
                  <span>Swap Mark</span>
                  <Shapes size={12} />
                </div>
                <div className="cnv-qf-mark-cats" role="tablist" aria-label="Logo mark categories">
                  {LOGO_MARK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={activeMarkCategory === cat}
                      title={cat}
                      className={`cnv-qf-cat-pill${activeMarkCategory === cat ? ' active' : ''}`}
                      onClick={() => setActiveMarkCategory(cat)}
                    >
                      {MARK_CATEGORY_SHORT_LABELS[cat]}
                    </button>
                  ))}
                </div>
                {marksLoading && !marksManifest ? (
                  <div className="cnv-qf-mark-status">Loading 44 vector marks…</div>
                ) : !marksManifest ? (
                  <div className="cnv-qf-mark-status">Unable to load R2 logo marks.</div>
                ) : (
                  <div className="cnv-qf-mark-grid">
                    {marksManifest.marks
                      .filter((m) => m.category === activeMarkCategory)
                      .map((mark) => {
                        const isActive = activeLogoIcon.logoMarkId === mark.id;
                        const isBusy = swappingMarkId === mark.id;
                        return (
                          <button
                            key={mark.id}
                            type="button"
                            className={`cnv-qf-mark-btn${isActive ? ' active' : ''}`}
                            title={mark.name}
                            aria-label={`Swap logo mark to ${mark.name}`}
                            disabled={isBusy}
                            onClick={() => {
                              setSwappingMarkId(mark.id);
                              Promise.resolve(onSwapLogoMark(mark)).finally(() => {
                                setSwappingMarkId((cur) => (cur === mark.id ? null : cur));
                              });
                            }}
                          >
                            <LogoMarkPreview url={mark.url} name={mark.name} />
                            <span className="cnv-qf-mark-label">{mark.name}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>
            )}

            {quickFill.palettes && quickFill.palettes.length > 0 && (
              <section className="cnv-si-section">
                <div className="cnv-si-sec-head">
                  <span>1-Click Brand Palette</span>
                  <Palette size={12} />
                </div>
                <div className="cnv-qf-palette-list">
                  {quickFill.palettes.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      className="cnv-qf-palette-btn"
                      onClick={() => onApplyPalette(pal)}
                      title={`Apply ${pal.name}`}
                    >
                      <span className="cnv-qf-palette-dots">
                        <span style={{ background: pal.bg }} />
                        <span style={{ background: pal.primary }} />
                        <span style={{ background: pal.accent }} />
                      </span>
                      <span className="cnv-qf-palette-name">{pal.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Transparent Export</span>
              </div>
              <label className="cnv-qf-toggle-row">
                <input
                  id="qf-logo-transparent-toggle"
                  type="checkbox"
                  checked={isTransparent}
                  onChange={(e) => onToggleTransparentBg(e.target.checked)}
                />
                <span>Transparent Background (PNG / SVG)</span>
              </label>
              <button
                id="qf-logo-export-png"
                type="button"
                className="cnv-right-insp-primary-btn"
                style={{ marginTop: 8 }}
                onClick={onExportTransparentPng}
              >
                <Download size={13} />
                <span>Export Logo PNG</span>
              </button>
            </section>
          </>
        )}

        {/* ==================== FLYER & SIGN QUICK FILL ==================== */}
        {quickFill.family === 'flyer' && (
          <>
            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Editable Text Slots</span>
              </div>

              {byRole('flyer-headline') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-flyer-headline">
                    Headline
                  </label>
                  <textarea
                    id="qf-flyer-headline"
                    className="cnv-si-textarea"
                    rows={2}
                    value={byRole('flyer-headline')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('flyer-headline');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('flyer-subheadline') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-flyer-subheadline">
                    Subheadline / Body
                  </label>
                  <textarea
                    id="qf-flyer-subheadline"
                    className="cnv-si-textarea"
                    rows={3}
                    value={byRole('flyer-subheadline')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('flyer-subheadline');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('flyer-meta') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-flyer-meta">
                    Date / Hours / Price
                  </label>
                  <textarea
                    id="qf-flyer-meta"
                    className="cnv-si-textarea"
                    rows={2}
                    value={byRole('flyer-meta')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('flyer-meta');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}

              {byRole('flyer-contact') && (
                <>
                  <label className="cnv-si-label" htmlFor="qf-flyer-contact">
                    Contact / Location / URL
                  </label>
                  <input
                    id="qf-flyer-contact"
                    type="text"
                    className="cnv-si-input"
                    value={byRole('flyer-contact')?.text ?? ''}
                    onChange={(e) => {
                      const l = byRole('flyer-contact');
                      if (l) onUpdateLayerText(l.id, e.target.value);
                    }}
                  />
                </>
              )}
            </section>

            {byRole('flyer-qr-slot') && (
              <section className="cnv-si-section">
                <div className="cnv-si-sec-head">
                  <span>QR Code Slot</span>
                  <QrCode size={12} />
                </div>
                <label className="cnv-si-label" htmlFor="qf-flyer-qr-url">
                  Link or Wi-Fi Text
                </label>
                <input
                  id="qf-flyer-qr-url"
                  type="text"
                  className="cnv-si-input"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="https://yourbusiness.com"
                />
                <button
                  type="button"
                  className="cnv-right-insp-primary-btn"
                  style={{ marginTop: 8 }}
                  disabled={qrBusy}
                  onClick={() => void handleGenerateQr()}
                >
                  <QrCode size={13} />
                  <span>{qrBusy ? 'Generating…' : 'Update Live QR Code'}</span>
                </button>
              </section>
            )}

            {quickFill.palettes && quickFill.palettes.length > 0 && (
              <section className="cnv-si-section">
                <div className="cnv-si-sec-head">
                  <span>1-Click Palette Swap</span>
                  <Palette size={12} />
                </div>
                <div className="cnv-qf-palette-list">
                  {quickFill.palettes.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      className="cnv-qf-palette-btn"
                      onClick={() => onApplyPalette(pal)}
                    >
                      <span className="cnv-qf-palette-dots">
                        <span style={{ background: pal.bg }} />
                        <span style={{ background: pal.primary }} />
                        <span style={{ background: pal.accent }} />
                      </span>
                      <span className="cnv-qf-palette-name">{pal.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* ==================== COLLAGE QUICK FILL ==================== */}
        {quickFill.family === 'collage' && (
          <>
            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Photo Drop Zones ({photoSlots.length})</span>
              </div>
              <div className="cnv-qf-slots-grid">
                {photoSlots.map((slot, idx) => (
                  <div
                    key={slot.id}
                    className={`cnv-qf-slot-card ${dragOverSlotId === slot.id ? 'over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverSlotId(slot.id);
                    }}
                    onDragLeave={() => setDragOverSlotId(null)}
                    onDrop={(e) => handleSlotDrop(slot.id, e)}
                    onClick={() => fileInputsRef.current[slot.id]?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        fileInputsRef.current[slot.id]?.click();
                      }
                    }}
                    title={`Click or drop image to replace Photo ${idx + 1}`}
                  >
                    {slot.src ? (
                      <img
                        src={slot.src}
                        alt={slot.name}
                        crossOrigin="anonymous"
                        className="cnv-qf-slot-thumb"
                      />
                    ) : (
                      <div className="cnv-qf-slot-empty">
                        <Upload size={14} />
                      </div>
                    )}
                    <span className="cnv-qf-slot-badge">{idx + 1}</span>
                    <input
                      ref={(el) => {
                        fileInputsRef.current[slot.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onReplaceSlotPhotoFile(slot.id, file);
                        e.target.value = '';
                      }}
                    />
                  </div>
                ))}
              </div>
              {imageUploads.length > 0 && photoSlots[0] && (
                <div className="cnv-si-uploads-strip" style={{ marginTop: 8 }}>
                  {imageUploads.slice(0, 6).map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="cnv-si-upload-chip"
                      onClick={() => onReplaceSlotPhotoUrl(photoSlots[0].id, asset.dataUrl)}
                      title={`Use ${asset.name} in Slot 1`}
                    >
                      <img src={asset.dataUrl} alt={asset.name} />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {(byRole('collage-title') || byRole('collage-subtitle')) && (
              <section className="cnv-si-section">
                <div className="cnv-si-sec-head">
                  <span>Optional Title</span>
                </div>
                {byRole('collage-title') && (
                  <>
                    <label className="cnv-si-label" htmlFor="qf-collage-title">
                      Title
                    </label>
                    <input
                      id="qf-collage-title"
                      type="text"
                      className="cnv-si-input"
                      value={byRole('collage-title')?.text ?? ''}
                      onChange={(e) => {
                        const l = byRole('collage-title');
                        if (l) onUpdateLayerText(l.id, e.target.value);
                      }}
                    />
                  </>
                )}
                {byRole('collage-subtitle') && (
                  <>
                    <label className="cnv-si-label" htmlFor="qf-collage-subtitle">
                      Caption / Year
                    </label>
                    <input
                      id="qf-collage-subtitle"
                      type="text"
                      className="cnv-si-input"
                      value={byRole('collage-subtitle')?.text ?? ''}
                      onChange={(e) => {
                        const l = byRole('collage-subtitle');
                        if (l) onUpdateLayerText(l.id, e.target.value);
                      }}
                    />
                  </>
                )}
              </section>
            )}

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Frame / Gap Spacing</span>
                <span className="cnv-si-dim mono">{gapPx}px</span>
              </div>
              <input
                id="qf-collage-gap-slider"
                type="range"
                min={0}
                max={40}
                step={2}
                value={gapPx}
                className="cnv-si-slider"
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setGapPx(next);
                  onUpdateCollageGap(next);
                }}
              />
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Background Color</span>
                <input
                  type="color"
                  aria-label="Custom collage background color"
                  value={page.background.colorA || '#ffffff'}
                  onChange={(e) =>
                    onUpdateBackground({ mode: 'solid', colorA: e.target.value, colorB: e.target.value })
                  }
                  style={{ width: 22, height: 22, border: 'none', background: 'none', cursor: 'pointer' }}
                />
              </div>
              <div className="cnv-qf-swatch-row">
                {COLLAGE_BG_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`cnv-qf-swatch ${page.background.colorA?.toLowerCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    aria-label={`Set background ${hex}`}
                    onClick={() => onUpdateBackground({ mode: 'solid', colorA: hex, colorB: hex })}
                  />
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
