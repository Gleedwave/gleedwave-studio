import { useState, type CSSProperties } from 'react';
import { Play, Sparkles, Wand2, X } from 'lucide-react';
import { extractFontDisplayName } from '../../lib/googleFonts';
import { sectionBackgroundCss, sectionShadowCss } from '../codeGenerator';
import type {
  WebBreakpoint,
  WebPage,
  WebSection,
  WebTextTarget,
  WebZoomOption,
} from '../types';

interface WebCanvasStageProps {
  siteDomain: string;
  siteTheme: 'dark' | 'light';
  page: WebPage;
  breakpoint: WebBreakpoint;
  zoom: WebZoomOption;
  fullScreen?: boolean;
  selectedSectionId: string | null;
  onSelectSection: (sectionId: string, element?: WebTextTarget) => void;
  onUpdateSectionContent: (sectionId: string, patch: Partial<WebSection['content']>) => void;
  aiPrompt: string;
  onChangeAiPrompt: (val: string) => void;
  aiBusy: boolean;
  aiToast: string | null;
  onRunAi: (mode: 'generate' | 'edit') => void;
  customCss: string;
}

const BP_WIDTHS: Record<WebBreakpoint, number> = {
  desktop: 1200,
  tablet: 768,
  mobile: 390,
};

export function WebCanvasStage({
  siteDomain,
  siteTheme,
  page,
  breakpoint,
  zoom,
  fullScreen = false,
  selectedSectionId,
  onSelectSection,
  onUpdateSectionContent,
  aiPrompt,
  onChangeAiPrompt,
  aiBusy,
  aiToast,
  onRunAi,
  customCss,
}: WebCanvasStageProps) {
  const [editingField, setEditingField] = useState<{
    sectionId: string;
    field: 'eyebrow' | 'heading' | 'subheading' | 'ctaPrimary' | 'ctaSecondary' | 'brandName';
  } | null>(null);

  const scale =
    zoom === 'fit'
      ? breakpoint === 'desktop'
        ? 0.82
        : 1
      : Number(zoom) / 100;

  const frameWidth = BP_WIDTHS[breakpoint];

  const renderEditableText = (
    sec: WebSection,
    field: 'eyebrow' | 'heading' | 'subheading' | 'ctaPrimary' | 'ctaSecondary' | 'brandName',
    value: string | undefined,
    tag: 'h1' | 'h2' | 'p' | 'span' | 'div',
    style?: CSSProperties,
    className?: string,
    targetEl: WebTextTarget = 'heading',
  ) => {
    const isEditing =
      !sec.locked &&
      editingField?.sectionId === sec.id &&
      editingField?.field === field;

    if (isEditing) {
      return (
        <input
          type="text"
          className="wb-inline-edit-input"
          style={style}
          value={value ?? ''}
          autoFocus
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onUpdateSectionContent(sec.id, { [field]: e.target.value })}
          onBlur={() => setEditingField(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') setEditingField(null);
          }}
        />
      );
    }

    const Tag = tag;
    return (
      <Tag
        className={`${className ?? ''} wb-editable-node`.trim()}
        style={style}
        title={sec.locked ? 'Section locked' : 'Double-click to edit text'}
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection(sec.id, targetEl);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!sec.locked) {
            onSelectSection(sec.id, targetEl);
            setEditingField({ sectionId: sec.id, field });
          }
        }}
      >
        {value}
      </Tag>
    );
  };

  const renderSectionBody = (sec: WebSection) => {
    const c = sec.content;
    const hFont = `"${extractFontDisplayName(sec.typography.headingFont)}", system-ui, sans-serif`;
    const bFont = `"${extractFontDisplayName(sec.typography.bodyFont)}", system-ui, sans-serif`;
    const btnFont = `"${extractFontDisplayName(sec.typography.buttonFont)}", system-ui, sans-serif`;
    const isDarkSite = siteTheme === 'dark';

    const hStyle: CSSProperties = {
      fontFamily: hFont,
      fontWeight: sec.typography.headingWeight,
      fontSize:
        breakpoint === 'mobile'
          ? Math.max(24, Math.round(sec.typography.headingSize * 0.62))
          : sec.typography.headingSize,
      lineHeight: sec.typography.lineHeight,
      letterSpacing: `${sec.typography.letterSpacing}em`,
      color: sec.typography.headingColor,
      margin: 0,
    };

    const pStyle: CSSProperties = {
      fontFamily: bFont,
      fontSize: sec.typography.bodySize,
      color: sec.typography.bodyColor,
      lineHeight: 1.58,
      margin: '14px 0 0',
    };

    const primaryBtnStyle: CSSProperties = {
      fontFamily: btnFont,
      background: sec.typography.accentColor,
      color: '#ffffff',
    };

    if (sec.kind === 'navbar') {
      return (
        <div className="wb-inner wb-navbar-inner">
          <div className="wb-brand-wrap">
            <span
              className="wb-brand-dot"
              style={{ background: sec.typography.accentColor }}
            />
            {renderEditableText(
              sec,
              'brandName',
              c.brandName || 'LinearFlow',
              'span',
              { fontFamily: hFont, fontWeight: 700, fontSize: 15, letterSpacing: '-0.02em', color: sec.typography.headingColor },
              'wb-brand-text',
              'navbar',
            )}
          </div>
          {breakpoint !== 'mobile' && (
            <nav className="wb-nav-links" style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
              {(c.navLinks ?? []).map((link) => (
                <span key={link} className="wb-nav-link">
                  {link}
                </span>
              ))}
            </nav>
          )}
          <div className="wb-nav-ctas">
            {c.ctaSecondary && breakpoint !== 'mobile' && (
              <span className="wb-btn-ghost" style={{ fontFamily: btnFont, color: sec.typography.headingColor }}>
                {c.ctaSecondary}
              </span>
            )}
            {c.ctaPrimary &&
              renderEditableText(
                sec,
                'ctaPrimary',
                c.ctaPrimary,
                'span',
                primaryBtnStyle,
                'wb-btn-primary wb-btn-sm',
                'button',
              )}
          </div>
        </div>
      );
    }

    if (sec.kind === 'hero') {
      const isCentered = sec.layout.alignH === 'center' || c.heroStyle === 'centered' || c.heroStyle === 'waitlist';
      const showMockup = !isCentered && !c.imageUrl;

      return (
        <div
          className={`wb-inner wb-hero-grid ${isCentered ? 'centered' : ''}`}
          style={{ gap: sec.layout.gap }}
        >
          <div className="wb-hero-copy">
            {c.eyebrow &&
              renderEditableText(
                sec,
                'eyebrow',
                c.eyebrow,
                'div',
                { color: sec.typography.accentColor, fontFamily: bFont },
                'wb-eyebrow-pill',
                'body',
              )}
            {renderEditableText(sec, 'heading', c.heading, 'h1', hStyle, 'wb-hero-h1', 'heading')}
            {renderEditableText(
              sec,
              'subheading',
              c.subheading,
              'p',
              pStyle,
              'wb-hero-sub',
              'body',
            )}
            <div className="wb-cta-row">
              {c.ctaPrimary &&
                renderEditableText(
                  sec,
                  'ctaPrimary',
                  c.ctaPrimary,
                  'span',
                  primaryBtnStyle,
                  'wb-btn-primary',
                  'button',
                )}
              {c.ctaSecondary && (
                <span className="wb-btn-ghost" style={{ fontFamily: btnFont, color: sec.typography.headingColor }}>
                  <Play size={12} />
                  {c.ctaSecondary}
                </span>
              )}
            </div>
            {c.heroStyle === 'waitlist' && (
              <div className={`wb-waitlist-inline ${isDarkSite ? 'dark' : 'light'}`}>
                <span className="wb-waitlist-input">you@company.com</span>
                <span className="wb-btn-primary wb-btn-sm" style={primaryBtnStyle}>
                  {c.ctaPrimary || 'Join waitlist'}
                </span>
              </div>
            )}
          </div>

          {!isCentered && c.imageUrl ? (
            <div className="wb-hero-photo">
              <img src={c.imageUrl} alt={c.heading || 'Hero'} crossOrigin="anonymous" />
            </div>
          ) : showMockup && c.heroStyle === 'docs' ? (
            <div className="wb-hero-mockup wb-code-mock" aria-hidden="true">
              <div className="wb-mock-bar">
                <span />
                <span />
                <span />
                <small>quickstart.ts · TypeScript</small>
              </div>
              <pre className="wb-code-pre">
                <code>{`import { createClient } from '@sdk/edge'\n\nconst app = createClient({\n  region: 'global-edge',\n  zeroColdStart: true,\n})\n\nawait app.deploy({ instant: true })`}</code>
              </pre>
            </div>
          ) : showMockup && c.heroStyle === 'commerce' ? (
            <div className={`wb-hero-mockup wb-commerce-mock ${isDarkSite ? 'dark' : 'light'}`} aria-hidden="true">
              <div className="wb-mock-bar">
                <span />
                <span />
                <span />
                <small>Product Showcase · Bag (1)</small>
              </div>
              <div className="wb-commerce-body">
                <div className="wb-commerce-swatch" style={{ borderColor: sec.typography.accentColor }}>
                  <span style={{ background: sec.typography.accentColor }} />
                </div>
                <div className="wb-commerce-lines">
                  <strong style={{ color: sec.typography.headingColor }}>{c.ctaPrimary || 'Flagship Edition'}</strong>
                  <span style={{ color: sec.typography.bodyColor }}>In stock · Ships in 24h</span>
                  <div className="wb-commerce-tags">
                    <span>2-Year Warranty</span>
                    <span>Free Shipping</span>
                  </div>
                </div>
              </div>
            </div>
          ) : showMockup ? (
            <div className={`wb-hero-mockup ${isDarkSite ? 'dark' : 'light'}`} aria-hidden="true">
              <div className="wb-mock-bar">
                <span />
                <span />
                <span />
                <small>Live Workspace · 99.99%</small>
              </div>
              <div className="wb-mock-grid">
                <div className="wb-mock-chart">
                  <div className="wb-mock-chip" style={{ color: sec.typography.accentColor }}>
                    Real-Time Telemetry
                  </div>
                  <svg viewBox="0 0 220 74" className="wb-mock-svg">
                    <path
                      d="M4 62 Q42 54 68 38 T136 28 T216 10"
                      fill="none"
                      stroke={sec.typography.accentColor}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M4 62 Q42 54 68 38 T136 28 T216 10 L216 72 L4 72 Z"
                      fill={sec.typography.accentColor}
                      fillOpacity="0.14"
                    />
                  </svg>
                </div>
                <div className="wb-mock-kpis">
                  <div className="wb-mock-kpi">
                    <strong>14ms</strong>
                    <span>p95 Latency</span>
                  </div>
                  <div className="wb-mock-kpi">
                    <strong>2.4M</strong>
                    <span>Daily Runs</span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      );
    }

    if (sec.kind === 'demo') {
      return (
        <div className="wb-inner wb-centered-col" style={{ gap: sec.layout.gap }}>
          {c.eyebrow && (
            <div className="wb-eyebrow-pill" style={{ color: sec.typography.accentColor }}>
              {c.eyebrow}
            </div>
          )}
          {renderEditableText(sec, 'heading', c.heading, 'h2', hStyle, 'wb-sec-h2', 'heading')}
          {renderEditableText(sec, 'subheading', c.subheading, 'p', pStyle, 'wb-sec-sub', 'body')}
          <div className="wb-stats-row">
            {(c.stats ?? []).map((st) => (
              <div
                key={st.label}
                className={`wb-stat-card ${isDarkSite ? 'dark' : 'light'}`}
              >
                <strong style={{ fontFamily: hFont, color: sec.typography.headingColor }}>
                  {st.value}
                </strong>
                <span style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
                  {st.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec.kind === 'features' || sec.kind === 'testimonials' || sec.kind === 'pricing') {
      return (
        <div className="wb-inner" style={{ gap: sec.layout.gap }}>
          <div className="wb-sec-header">
            {c.eyebrow && (
              <div className="wb-eyebrow-pill" style={{ color: sec.typography.accentColor }}>
                {c.eyebrow}
              </div>
            )}
            {renderEditableText(sec, 'heading', c.heading, 'h2', hStyle, 'wb-sec-h2', 'heading')}
            {c.subheading &&
              renderEditableText(sec, 'subheading', c.subheading, 'p', pStyle, 'wb-sec-sub', 'body')}
          </div>

          {c.logos && c.logos.length > 0 && sec.kind === 'testimonials' && (
            <div className="wb-logo-strip">
              {c.logos.map((lg) => (
                <span key={lg} className="wb-logo-pill">
                  {lg}
                </span>
              ))}
            </div>
          )}

          <div
            className="wb-cards-grid"
            style={{ gap: sec.layout.gap }}
          >
            {(c.items ?? []).map((item) => (
              <article
                key={item.id}
                className={`wb-card ${isDarkSite ? 'dark' : 'light'}`}
              >
                {item.badge && (
                  <span
                    className="wb-card-badge"
                    style={{
                      color: sec.typography.accentColor,
                      borderColor: `${sec.typography.accentColor}44`,
                    }}
                  >
                    {item.badge}
                  </span>
                )}
                <h3 style={{ fontFamily: hFont, color: sec.typography.headingColor }}>
                  {item.title}
                </h3>
                {item.price && (
                  <div className="wb-price-val" style={{ fontFamily: hFont, color: sec.typography.headingColor }}>
                    {item.price}
                  </div>
                )}
                {item.subtitle && (
                  <div className="wb-card-sub" style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
                    {item.subtitle}
                  </div>
                )}
                <p style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
                  {item.description}
                </p>
                {item.features && item.features.length > 0 && (
                  <ul className="wb-feat-list" style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
                    {item.features.map((f) => (
                      <li key={f}>✓ {f}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </div>
      );
    }

    if (sec.kind === 'faq') {
      return (
        <div className="wb-inner">
          <div className="wb-sec-header">
            {renderEditableText(sec, 'heading', c.heading, 'h2', hStyle, 'wb-sec-h2', 'heading')}
            {c.subheading &&
              renderEditableText(sec, 'subheading', c.subheading, 'p', pStyle, 'wb-sec-sub', 'body')}
          </div>
          <div className="wb-faq-stack">
            {(c.items ?? []).map((q) => (
              <div key={q.id} className={`wb-faq-card ${isDarkSite ? 'dark' : 'light'}`}>
                <strong style={{ fontFamily: hFont, color: sec.typography.headingColor }}>
                  {q.title}
                </strong>
                <p style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
                  {q.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec.kind === 'contact') {
      return (
        <div className="wb-inner wb-contact-grid">
          <div>
            {c.eyebrow && (
              <div className="wb-eyebrow-pill" style={{ color: sec.typography.accentColor }}>
                {c.eyebrow}
              </div>
            )}
            {renderEditableText(sec, 'heading', c.heading, 'h2', hStyle, 'wb-sec-h2', 'heading')}
            {renderEditableText(sec, 'subheading', c.subheading, 'p', pStyle, 'wb-sec-sub', 'body')}
          </div>
          <div className="wb-form-preview">
            <input type="text" readOnly value="Jane Doe" aria-label="Name preview" />
            <input type="email" readOnly value="jane@company.com" aria-label="Email preview" />
            <div className="wb-btn-primary" style={primaryBtnStyle}>
              {c.ctaPrimary || 'Send Message'}
            </div>
          </div>
        </div>
      );
    }

    if (sec.kind === 'footer') {
      return (
        <div className="wb-inner wb-footer-inner">
          <strong style={{ fontFamily: hFont, color: sec.typography.headingColor }}>
            {c.brandName || 'NexusAI'}
          </strong>
          <div className="wb-footer-links" style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
            {(c.navLinks ?? []).map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
          <small style={{ fontFamily: bFont, color: sec.typography.bodyColor }}>
            {c.copyright}
          </small>
        </div>
      );
    }

    // CTA Banner
    return (
      <div className="wb-inner wb-centered-col">
        {c.eyebrow && (
          <div className="wb-eyebrow-pill" style={{ color: '#ffffff' }}>
            {c.eyebrow}
          </div>
        )}
        {renderEditableText(sec, 'heading', c.heading, 'h2', hStyle, 'wb-sec-h2', 'heading')}
        {renderEditableText(sec, 'subheading', c.subheading, 'p', pStyle, 'wb-sec-sub', 'body')}
        <div className="wb-cta-row">
          {c.ctaPrimary && (
            <span className="wb-btn-primary" style={primaryBtnStyle}>
              {c.ctaPrimary}
            </span>
          )}
          {c.ctaSecondary && (
            <span className="wb-btn-ghost" style={{ fontFamily: btnFont, color: sec.typography.headingColor }}>
              {c.ctaSecondary}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <main className="web-canvas-stage" aria-label="Interactive Website Canvas">
      {customCss.trim() && <style>{customCss}</style>}

      <div className="web-canvas-viewport-scroll">
        <div
          id="web-canvas-frame"
          className={`web-canvas-frame wb-bp-${breakpoint}`}
          data-breakpoint={breakpoint}
          style={{
            width: frameWidth,
            transform: scale === 1 ? undefined : `scale(${scale})`,
            transformOrigin: 'top center',
          }}
        >
          {/* Browser Chrome Top Strip */}
          <div className="wb-browser-chrome">
            <div className="wb-browser-url">
              <span className="wb-browser-dot" />
              <span>{siteDomain}</span>
            </div>
            <div className="wb-browser-meta">
              <span>{page.name}</span>
              <span>·</span>
              <span>{frameWidth}px</span>
            </div>
          </div>

          {/* Live Website Sections */}
          <div className="wb-site-root" id="web-canvas-sections">
            {page.sections.map((sec) => {
              if (!sec.visible) return null;
              const isSelected = sec.id === selectedSectionId;
              const secStyle: CSSProperties = {
                background: sectionBackgroundCss(sec),
                padding: `${sec.layout.paddingTop}px ${
                  breakpoint === 'mobile' ? Math.min(20, sec.layout.paddingRight) : sec.layout.paddingRight
                }px ${sec.layout.paddingBottom}px ${
                  breakpoint === 'mobile' ? Math.min(20, sec.layout.paddingLeft) : sec.layout.paddingLeft
                }px`,
                margin: `${sec.spacing.marginTop}px ${sec.spacing.marginRight}px ${sec.spacing.marginBottom}px ${sec.spacing.marginLeft}px`,
                borderWidth: sec.effects.borderWidth,
                borderStyle: sec.effects.borderStyle,
                borderColor: sec.effects.borderColor,
                borderRadius: sec.effects.borderRadius,
                backdropFilter:
                  sec.effects.backdropBlur > 0 ? `blur(${sec.effects.backdropBlur}px)` : undefined,
                boxShadow: sectionShadowCss(sec.effects.shadow, sec.typography.accentColor),
                textAlign: sec.typography.textAlign,
              };

              return (
                <div
                  key={sec.id}
                  id={`web-canvas-sec-${sec.id}`}
                  data-section-id={sec.id}
                  data-section-kind={sec.kind}
                  data-heading-font={extractFontDisplayName(sec.typography.headingFont)}
                  className={`wb-section-wrap ${!fullScreen && isSelected ? 'selected' : ''} ${sec.locked ? 'locked' : ''}`}
                  style={secStyle}
                  onClick={() => {
                    if (!fullScreen) onSelectSection(sec.id);
                  }}
                >
                  {!fullScreen && isSelected && (
                    <>
                      <div className="wb-active-badge">
                        {sec.name} [Active]
                      </div>
                      <span className="wb-corner-handle tl" />
                      <span className="wb-corner-handle tr" />
                      <span className="wb-corner-handle bl" />
                      <span className="wb-corner-handle br" />
                    </>
                  )}
                  {renderSectionBody(sec)}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Lovable-style Floating Bottom AI Prompt Bar */}
      {!fullScreen && (
        <div className="web-ai-dock" role="region" aria-label="AI Section Builder">
          {aiToast && <div className="web-ai-toast">{aiToast}</div>}
          <form
            className="web-ai-bar"
            onSubmit={(e) => {
              e.preventDefault();
              if (aiPrompt.trim()) onRunAi('generate');
            }}
          >
            <Sparkles size={15} className="web-ai-sparkle" />
            <input
              id="web-ai-prompt-input"
              type="text"
              className="web-ai-input"
              placeholder="Describe a section to add or edit..."
              value={aiPrompt}
              onChange={(e) => onChangeAiPrompt(e.target.value)}
            />
            {aiPrompt && (
              <button
                type="button"
                className="web-ai-clear"
                aria-label="Clear prompt"
                onClick={() => onChangeAiPrompt('')}
              >
                <X size={13} />
              </button>
            )}
            <div className="web-ai-actions">
              <button
                id="web-ai-generate-btn"
                type="submit"
                className="web-ai-gen-btn"
                disabled={aiBusy || !aiPrompt.trim()}
              >
                <Sparkles size={13} />
                <span>{aiBusy ? 'Building…' : 'Generate'}</span>
              </button>
              <button
                id="web-ai-edit-btn"
                type="button"
                className="web-ai-edit-btn"
                disabled={aiBusy || !aiPrompt.trim() || !selectedSectionId}
                onClick={() => onRunAi('edit')}
              >
                <Wand2 size={13} />
                <span>Edit Section</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
