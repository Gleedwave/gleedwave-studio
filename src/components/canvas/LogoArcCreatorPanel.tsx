import { useEffect, useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import {
  createId,
  type CanvasLayer,
  type PageBackground,
} from './types';
import {
  buildCircularSealBadgeSvg,
  deriveMonogramInitials,
  fetchLogoMarksManifest,
  fetchLogoMarkSvg,
  getCachedLogoMarksManifest,
  LOGO_MARK_CATEGORIES,
  renderEditableLetterMarkSvg,
  type LogoMarkCategory,
  type LogoMarkItem,
  type LogoMarksManifest,
} from '../../utils/logoMarksLibrary';
import { ensureFontLoaded, extractPrimaryFontFamily } from '../../utils/fontLibrary';
import { LogoMarkPreview } from './LogoMarkPreview';

export type LogoCreatorLayout =
  | 'circular-seal'
  | 'top-arc'
  | 'bottom-arc'
  | 'interlocking-monogram'
  | 'icon-wordmark'
  | 'letter-badge';

const LAYOUT_OPTIONS: Array<{
  id: LogoCreatorLayout;
  title: string;
  sub: string;
}> = [
  { id: 'circular-seal', title: 'Circular Seal', sub: 'Top + bottom arc' },
  { id: 'top-arc', title: 'Top Arc Only', sub: 'Curved headline' },
  { id: 'bottom-arc', title: 'Bottom Arc Only', sub: 'Lower curve' },
  { id: 'interlocking-monogram', title: 'Monogram', sub: '2-letter cutout' },
  { id: 'icon-wordmark', title: 'Icon + Wordmark', sub: 'Classic stack' },
  { id: 'letter-badge', title: 'Letter Badge', sub: 'Editable frame' },
];

const FONT_PAIRINGS: Array<{
  id: string;
  label: string;
  display: string;
  sans: string;
}> = [
  {
    id: 'editorial',
    label: 'Playfair + Inter',
    display: '"Playfair Display", Georgia, serif',
    sans: '"Inter", system-ui, sans-serif',
  },
  {
    id: 'classic',
    label: 'Cinzel + DM Sans',
    display: '"Cinzel", Georgia, serif',
    sans: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'luxury',
    label: 'Cormorant + Space',
    display: '"Cormorant Garamond", Georgia, serif',
    sans: '"Space Grotesk", system-ui, sans-serif',
  },
  {
    id: 'modern',
    label: 'Fraunces + Outfit',
    display: '"Fraunces", Georgia, serif',
    sans: '"Outfit", system-ui, sans-serif',
  },
];

const MATTE_PALETTES: Array<{
  id: string;
  label: string;
  ink: string;
  bg: string;
}> = [
  { id: 'forest-ivory', label: 'Forest & Ivory', ink: '#1f3a2e', bg: '#f5f2ea' },
  { id: 'obsidian-bone', label: 'Obsidian & Bone', ink: '#f2ede4', bg: '#141517' },
  { id: 'espresso-cream', label: 'Espresso & Cream', ink: '#342016', bg: '#f7f1e8' },
  { id: 'navy-linen', label: 'Navy & Linen', ink: '#142942', bg: '#f3f5f8' },
  { id: 'burgundy-blush', label: 'Burgundy & Blush', ink: '#4a192c', bg: '#f8eff1' },
  { id: 'terracotta-sand', label: 'Terracotta & Sand', ink: '#8c3b2b', bg: '#f6efe8' },
];

const SHORT_CAT_LABELS: Record<LogoMarkCategory, string> = {
  'Botanical & Floral': 'Botanical',
  'Café, Food & Bakery': 'Café',
  'Craft, Salon & Local Business': 'Craft',
  'Outdoor, Coastal & Lifestyle': 'Outdoor',
  Animals: 'Animals',
  Birds: 'Birds',
  Trees: 'Trees',
  'Letter Styles': 'Letters',
};

interface LogoArcCreatorPanelProps {
  pageWidth: number;
  pageHeight: number;
  currentBackground: PageBackground;
  onInsertLogoLayers: (
    layers: CanvasLayer[],
    optionalBg?: Partial<PageBackground>,
  ) => void;
}

export function LogoArcCreatorPanel({
  pageWidth,
  pageHeight,
  currentBackground,
  onInsertLogoLayers,
}: LogoArcCreatorPanelProps) {
  const [layout, setLayout] = useState<LogoCreatorLayout>('circular-seal');
  const [brandName, setBrandName] = useState('NORTHWOOD ROASTERY');
  const [tagline, setTagline] = useState('SMALL BATCH • EST. 2026');
  const [fontPairingId, setFontPairingId] = useState(FONT_PAIRINGS[1].id);
  const [paletteId, setPaletteId] = useState(MATTE_PALETTES[0].id);
  const [applyPaletteBg, setApplyPaletteBg] = useState(false);

  const [marksManifest, setMarksManifest] = useState<LogoMarksManifest | null>(() =>
    getCachedLogoMarksManifest(),
  );
  const [activeCat, setActiveCat] = useState<LogoMarkCategory>(LOGO_MARK_CATEGORIES[0]);
  const [selectedMark, setSelectedMark] = useState<LogoMarkItem | null>(null);
  const [inserting, setInserting] = useState(false);

  useEffect(() => {
    const cached = getCachedLogoMarksManifest();
    if (cached) {
      setMarksManifest(cached);
      return;
    }
    let cancelled = false;
    void fetchLogoMarksManifest().then((m) => {
      if (!cancelled && m) setMarksManifest(m);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-pick a sensible default mark once manifest loads
  useEffect(() => {
    if (!marksManifest || selectedMark) return;
    if (layout === 'letter-badge') {
      const firstLetter = marksManifest.marks.find((m) => m.category === 'Letter Styles');
      if (firstLetter) {
        setActiveCat('Letter Styles');
        setSelectedMark(firstLetter);
        return;
      }
    }
    const preferred =
      marksManifest.marks.find((m) => m.id === 'olive-branch') ?? marksManifest.marks[0];
    if (preferred) setSelectedMark(preferred);
  }, [marksManifest, selectedMark, layout]);

  const marksInCat = useMemo(() => {
    if (!marksManifest) return [];
    return marksManifest.marks.filter((m) => m.category === activeCat);
  }, [marksManifest, activeCat]);

  const pairing =
    FONT_PAIRINGS.find((p) => p.id === fontPairingId) ?? FONT_PAIRINGS[0];
  const palette =
    MATTE_PALETTES.find((p) => p.id === paletteId) ?? MATTE_PALETTES[0];

  const handleInsert = async () => {
    setInserting(true);
    try {
      const displayFam = extractPrimaryFontFamily(pairing.display);
      const sansFam = extractPrimaryFontFamily(pairing.sans);
      await Promise.all([
        displayFam ? ensureFontLoaded(displayFam, 600) : Promise.resolve(),
        sansFam ? ensureFontLoaded(sansFam, 500) : Promise.resolve(),
      ]);

      const cx = pageWidth / 2;
      const cy = pageHeight / 2;
      const unit = Math.min(pageWidth, pageHeight);
      const cleanBrand = brandName.trim() || 'ATELIER STUDIO';
      const cleanTag = tagline.trim();
      const ink = palette.ink;
      const cutoutBg =
        currentBackground.mode === 'transparent'
          ? 'transparent'
          : applyPaletteBg
            ? palette.bg
            : currentBackground.colorA || palette.bg;

      const layers: CanvasLayer[] = [];

      const fetchSelectedSvg = async (mark: LogoMarkItem | null): Promise<string | undefined> => {
        if (!mark) return undefined;
        return (await fetchLogoMarkSvg(mark.url)) ?? undefined;
      };

      if (layout === 'circular-seal' || layout === 'top-arc' || layout === 'bottom-arc') {
        const sealSize = Math.round(unit * 0.64);
        const sealId = createId('seal');
        const circularBadge = {
          topText: layout === 'bottom-arc' ? '' : cleanBrand,
          bottomText: layout === 'top-arc' ? '' : cleanTag,
          divider: (layout === 'circular-seal' ? '•' : 'none') as '•' | '★' | 'none',
          fontFamily: pairing.display,
          radius: 402,
          outerRingRadius: 470,
          innerRingRadius: 334,
          showRings: layout === 'circular-seal',
          ringStyle: (layout === 'circular-seal' ? 'double' : 'none') as
            | 'double'
            | 'single'
            | 'dashed'
            | 'none',
          spread: 0.24,
        };
        layers.push({
          id: sealId,
          kind: 'shape',
          name:
            layout === 'circular-seal'
              ? 'Circular Seal'
              : layout === 'top-arc'
                ? 'Top Arc Text'
                : 'Bottom Arc Text',
          x: Math.round(cx - sealSize / 2),
          y: Math.round(cy - sealSize / 2),
          w: sealSize,
          h: sealSize,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shapeType: 'custom-svg',
          fill: ink,
          circularBadge,
          customSvg: buildCircularSealBadgeSvg(circularBadge, sealId),
          smartRole: 'logo-circular-seal',
        });

        if (selectedMark && layout !== 'bottom-arc') {
          const svg = await fetchSelectedSvg(selectedMark);
          if (svg) {
            const iconSize = Math.round(sealSize * 0.34);
            const iconId = createId('mark');
            const isEditableLetter =
              selectedMark.kind === 'editable-letter-mark' || svg.includes('{{LETTER}}');
            const initial = cleanBrand.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || 'A';
            const editableLetterMark = isEditableLetter
              ? { templateSvg: svg, letter: initial, fontFamily: pairing.display }
              : undefined;
            layers.push({
              id: iconId,
              kind: 'shape',
              name: selectedMark.name,
              x: Math.round(cx - iconSize / 2),
              y: Math.round(cy - iconSize / 2),
              w: iconSize,
              h: iconSize,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              shapeType: 'custom-svg',
              fill: ink,
              logoMarkId: selectedMark.id,
              logoMarkUrl: selectedMark.url,
              editableLetterMark,
              customSvg: editableLetterMark
                ? renderEditableLetterMarkSvg(editableLetterMark, iconId)
                : svg,
              smartRole: 'logo-icon',
            });
          }
        }
      } else if (layout === 'interlocking-monogram') {
        const [firstLetter, secondLetter] = deriveMonogramInitials(cleanBrand);
        const monoSize = Math.round(unit * 0.42);
        layers.push({
          id: createId('mono'),
          kind: 'shape',
          name: `${firstLetter}${secondLetter} Monogram`,
          x: Math.round(cx - monoSize / 2),
          y: Math.round(cy - monoSize * 0.62),
          w: monoSize,
          h: monoSize,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          shapeType: 'custom-svg',
          fill: ink,
          interlockingMonogram: {
            firstLetter,
            secondLetter,
            fontFamily: pairing.display,
            fontWeight: 600,
            cutoutColor: cutoutBg,
            frame: 'circle',
            brandName: cleanBrand,
          },
          smartRole: 'logo-monogram-svg',
        });

        if (cleanTag) {
          const tagW = Math.round(unit * 0.72);
          layers.push({
            id: createId('tag'),
            kind: 'text',
            name: 'Logo Tagline',
            x: Math.round(cx - tagW / 2),
            y: Math.round(cy + monoSize * 0.48),
            w: tagW,
            h: 44,
            rotation: 0,
            opacity: 0.85,
            visible: true,
            locked: false,
            text: cleanTag.toUpperCase(),
            fontFamily: pairing.sans,
            fontSize: Math.max(16, Math.round(unit * 0.021)),
            fontWeight: 500,
            letterSpacing: Math.max(4, Math.round(unit * 0.006)),
            lineHeight: 1.2,
            textAlign: 'center',
            color: ink,
            smartRole: 'logo-tagline',
          });
        }
      } else if (layout === 'letter-badge') {
        const letterMark =
          (selectedMark?.kind === 'editable-letter-mark'
            ? selectedMark
            : marksManifest?.marks.find((m) => m.category === 'Letter Styles')) ?? null;
        const svg = await fetchSelectedSvg(letterMark);
        const badgeSize = Math.round(unit * 0.34);
        const badgeId = createId('lbadge');
        const initial = cleanBrand.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || 'A';
        if (letterMark && svg) {
          const editableLetterMark = {
            templateSvg: svg,
            letter: initial,
            fontFamily: pairing.display,
          };
          layers.push({
            id: badgeId,
            kind: 'shape',
            name: letterMark.name,
            x: Math.round(cx - badgeSize / 2),
            y: Math.round(cy - badgeSize * 0.78),
            w: badgeSize,
            h: badgeSize,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            shapeType: 'custom-svg',
            fill: ink,
            logoMarkId: letterMark.id,
            logoMarkUrl: letterMark.url,
            editableLetterMark,
            customSvg: renderEditableLetterMarkSvg(editableLetterMark, badgeId),
            smartRole: 'logo-icon',
          });
        }
        const brandW = Math.round(unit * 0.78);
        layers.push({
          id: createId('brand'),
          kind: 'text',
          name: 'Brand Wordmark',
          x: Math.round(cx - brandW / 2),
          y: Math.round(cy + badgeSize * 0.34),
          w: brandW,
          h: 88,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: cleanBrand,
          fontFamily: pairing.display,
          fontSize: Math.max(40, Math.round(unit * 0.056)),
          fontWeight: 600,
          letterSpacing: 1.5,
          lineHeight: 1.1,
          textAlign: 'center',
          color: ink,
          smartRole: 'logo-brand',
        });
        if (cleanTag) {
          layers.push({
            id: createId('tag'),
            kind: 'text',
            name: 'Logo Tagline',
            x: Math.round(cx - brandW / 2),
            y: Math.round(cy + badgeSize * 0.34 + 92),
            w: brandW,
            h: 40,
            rotation: 0,
            opacity: 0.82,
            visible: true,
            locked: false,
            text: cleanTag.toUpperCase(),
            fontFamily: pairing.sans,
            fontSize: Math.max(15, Math.round(unit * 0.02)),
            fontWeight: 500,
            letterSpacing: Math.max(4, Math.round(unit * 0.006)),
            lineHeight: 1.2,
            textAlign: 'center',
            color: ink,
            smartRole: 'logo-tagline',
          });
        }
      } else {
        // icon-wordmark stack
        const iconSize = Math.round(unit * 0.22);
        if (selectedMark) {
          const svg = await fetchSelectedSvg(selectedMark);
          if (svg) {
            const iconId = createId('mark');
            layers.push({
              id: iconId,
              kind: 'shape',
              name: selectedMark.name,
              x: Math.round(cx - iconSize / 2),
              y: Math.round(cy - iconSize * 1.15),
              w: iconSize,
              h: iconSize,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              shapeType: 'custom-svg',
              fill: ink,
              logoMarkId: selectedMark.id,
              logoMarkUrl: selectedMark.url,
              customSvg: svg,
              smartRole: 'logo-icon',
            });
          }
        }
        const brandW = Math.round(unit * 0.78);
        layers.push({
          id: createId('brand'),
          kind: 'text',
          name: 'Brand Wordmark',
          x: Math.round(cx - brandW / 2),
          y: Math.round(cy + 14),
          w: brandW,
          h: 96,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          text: cleanBrand,
          fontFamily: pairing.display,
          fontSize: Math.max(44, Math.round(unit * 0.064)),
          fontWeight: 600,
          letterSpacing: 1.5,
          lineHeight: 1.08,
          textAlign: 'center',
          color: ink,
          smartRole: 'logo-brand',
        });
        // Hairline divider
        layers.push({
          id: createId('rule'),
          kind: 'shape',
          name: 'Divider Rule',
          x: Math.round(cx - 64),
          y: Math.round(cy + 118),
          w: 128,
          h: 2,
          rotation: 0,
          opacity: 0.45,
          visible: true,
          locked: false,
          shapeType: 'rect',
          fill: ink,
          radius: 1,
        });
        if (cleanTag) {
          layers.push({
            id: createId('tag'),
            kind: 'text',
            name: 'Logo Tagline',
            x: Math.round(cx - brandW / 2),
            y: Math.round(cy + 136),
            w: brandW,
            h: 42,
            rotation: 0,
            opacity: 0.82,
            visible: true,
            locked: false,
            text: cleanTag.toUpperCase(),
            fontFamily: pairing.sans,
            fontSize: Math.max(15, Math.round(unit * 0.02)),
            fontWeight: 500,
            letterSpacing: Math.max(4, Math.round(unit * 0.006)),
            lineHeight: 1.2,
            textAlign: 'center',
            color: ink,
            smartRole: 'logo-tagline',
          });
        }
      }

      if (layers.length > 0) {
        onInsertLogoLayers(
          layers,
          applyPaletteBg ? { mode: 'solid', colorA: palette.bg } : undefined,
        );
      }
    } finally {
      setInserting(false);
    }
  };

  return (
    <div className="cnv-logo-creator-panel" data-testid="left-logo-creator-panel">
      <div className="cnv-drawer-section">
        <div className="cnv-section-cap">Layout Style</div>
        <div className="cnv-logo-layout-grid" role="radiogroup" aria-label="Logo layout">
          {LAYOUT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              id={`logo-creator-layout-${opt.id}`}
              type="button"
              role="radio"
              aria-checked={layout === opt.id}
              className={`cnv-logo-layout-card${layout === opt.id ? ' active' : ''}`}
              onClick={() => {
                setLayout(opt.id);
                if (opt.id === 'letter-badge') {
                  setActiveCat('Letter Styles');
                }
              }}
            >
              <span className="cnv-logo-layout-title">{opt.title}</span>
              <span className="cnv-logo-layout-sub">{opt.sub}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="cnv-drawer-section">
        <div className="cnv-section-cap">Brand &amp; Arc Text</div>
        <label className="cnv-si-label" htmlFor="logo-creator-brand-input">
          {layout === 'circular-seal' || layout === 'top-arc'
            ? 'Brand Name / Top Arc'
            : 'Brand Name'}
        </label>
        <input
          id="logo-creator-brand-input"
          type="text"
          className="cnv-si-input"
          value={brandName}
          onChange={(e) => setBrandName(e.target.value)}
          placeholder="NORTHWOOD ROASTERY"
        />

        <label className="cnv-si-label" htmlFor="logo-creator-tagline-input" style={{ marginTop: 8 }}>
          {layout === 'circular-seal' || layout === 'bottom-arc'
            ? 'Tagline / Bottom Arc'
            : 'Tagline'}
        </label>
        <input
          id="logo-creator-tagline-input"
          type="text"
          className="cnv-si-input"
          value={tagline}
          onChange={(e) => setTagline(e.target.value)}
          placeholder="SMALL BATCH • EST. 2026"
        />
      </div>

      {layout !== 'interlocking-monogram' && layout !== 'bottom-arc' && (
        <div className="cnv-drawer-section">
          <div className="cnv-si-sec-head" style={{ marginBottom: 6 }}>
            <span className="cnv-section-cap" style={{ margin: 0 }}>
              Center Icon (144 R2 Marks)
            </span>
            {selectedMark && (
              <button
                type="button"
                className="cnv-qf-cat-pill"
                onClick={() => setSelectedMark(null)}
              >
                None
              </button>
            )}
          </div>

          <div className="cnv-qf-cat-pills" role="tablist" aria-label="Logo creator icon categories">
            {LOGO_MARK_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={activeCat === cat}
                className={`cnv-qf-cat-pill${activeCat === cat ? ' active' : ''}`}
                onClick={() => setActiveCat(cat)}
              >
                {SHORT_CAT_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="cnv-logo-creator-mini-grid" style={{ marginTop: 6 }}>
            {marksInCat.map((mark) => (
              <button
                key={mark.id}
                type="button"
                className={`cnv-logo-creator-mini-tile${selectedMark?.id === mark.id ? ' active' : ''}`}
                title={mark.name}
                onClick={() => setSelectedMark(mark)}
              >
                <LogoMarkPreview url={mark.url} name={mark.name} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="cnv-drawer-section">
        <div className="cnv-section-cap">Font Pairing</div>
        <div className="cnv-seal-pill-row">
          {FONT_PAIRINGS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`cnv-qf-cat-pill${fontPairingId === p.id ? ' active' : ''}`}
              onClick={() => setFontPairingId(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cnv-drawer-section">
        <div className="cnv-section-cap">2-Color Matte Palette</div>
        <div className="cnv-logo-palette-grid">
          {MATTE_PALETTES.map((pal) => (
            <button
              key={pal.id}
              type="button"
              className={`cnv-logo-palette-btn${paletteId === pal.id ? ' active' : ''}`}
              onClick={() => setPaletteId(pal.id)}
            >
              <span className="cnv-logo-palette-chips">
                <span style={{ background: pal.ink }} />
                <span style={{ background: pal.bg }} />
              </span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {pal.label}
              </span>
            </button>
          ))}
        </div>

        <label className="cnv-draw-snap-toggle" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={applyPaletteBg}
            onChange={(e) => setApplyPaletteBg(e.target.checked)}
          />
          <span>Apply palette matte background</span>
        </label>
      </div>

      <div className="cnv-drawer-section">
        <button
          id="logo-creator-insert-btn"
          type="button"
          className="cnv-logo-creator-submit"
          disabled={inserting}
          onClick={() => void handleInsert()}
        >
          {inserting ? <Sparkles size={14} className="spin" /> : <Plus size={14} />}
          <span>{inserting ? 'Creating Logo…' : 'Drop Logo onto Canvas'}</span>
        </button>
      </div>
    </div>
  );
}
