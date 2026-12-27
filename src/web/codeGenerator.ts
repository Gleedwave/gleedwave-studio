import { zipSync, strToU8 } from 'fflate';
import { extractFontDisplayName, lookupGoogleFont } from '../lib/googleFonts';
import type { WebPage, WebProjectState, WebSection } from './types';

function escapeHtml(raw: string | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function collectProjectFonts(project: WebProjectState): string[] {
  const seen = new Set<string>();
  for (const page of project.pages) {
    for (const sec of page.sections) {
      for (const f of [
        sec.typography.headingFont,
        sec.typography.bodyFont,
        sec.typography.buttonFont,
      ]) {
        const display = extractFontDisplayName(f);
        if (!display) continue;
        const item = lookupGoogleFont(display);
        if (item?.isSystem) continue;
        seen.add(display);
      }
    }
  }
  return [...seen];
}

export function buildGoogleFontsLinkTag(fonts: string[]): string {
  if (fonts.length === 0) return '';
  const families = fonts
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@300;400;500;600;700;800`)
    .join('&');
  return `<link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${families}&display=swap" />`;
}

export function sectionBackgroundCss(sec: WebSection): string {
  const { fill } = sec;
  const alpha = Math.max(0, Math.min(100, fill.opacity)) / 100;
  if (fill.mode === 'linear') {
    return `linear-gradient(${fill.gradientAngle}deg, ${fill.gradientStart} 0%, ${fill.gradientEnd} 100%)`;
  }
  if (fill.mode === 'radial') {
    return `radial-gradient(circle at 25% 20%, ${fill.gradientStart} 0%, ${fill.gradientEnd} 60%, ${fill.solidColor} 100%)`;
  }
  if (alpha < 1 && /^#[0-9a-f]{6}$/i.test(fill.solidColor)) {
    const r = parseInt(fill.solidColor.slice(1, 3), 16);
    const g = parseInt(fill.solidColor.slice(3, 5), 16);
    const b = parseInt(fill.solidColor.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
  }
  return fill.solidColor;
}

export function sectionShadowCss(shadow: WebSection['effects']['shadow'], accent: string): string {
  switch (shadow) {
    case 'sm':
      return '0 4px 16px rgba(0,0,0,0.18)';
    case 'md':
      return '0 12px 32px rgba(0,0,0,0.28)';
    case 'lg':
      return '0 24px 60px rgba(0,0,0,0.42)';
    case 'glow':
      return `0 0 40px ${accent}44`;
    default:
      return 'none';
  }
}

function renderSectionHtml(sec: WebSection): string {
  if (!sec.visible) return '';
  const cls = `gw-sec gw-sec-${sec.kind}`;
  const c = sec.content;
  const hFont = extractFontDisplayName(sec.typography.headingFont);
  const bFont = extractFontDisplayName(sec.typography.bodyFont);
  const btnFont = extractFontDisplayName(sec.typography.buttonFont);

  const styleAttr = [
    `background:${sectionBackgroundCss(sec)}`,
    `padding:${sec.layout.paddingTop}px ${sec.layout.paddingRight}px ${sec.layout.paddingBottom}px ${sec.layout.paddingLeft}px`,
    `margin:${sec.spacing.marginTop}px ${sec.spacing.marginRight}px ${sec.spacing.marginBottom}px ${sec.spacing.marginLeft}px`,
    `color:${sec.typography.bodyColor}`,
    `font-family:'${bFont}', system-ui, sans-serif`,
    `text-align:${sec.typography.textAlign}`,
    sec.effects.borderWidth > 0 && sec.effects.borderStyle !== 'none'
      ? `border:${sec.effects.borderWidth}px ${sec.effects.borderStyle} ${sec.effects.borderColor}`
      : '',
    sec.effects.borderRadius > 0 ? `border-radius:${sec.effects.borderRadius}px` : '',
    sec.effects.backdropBlur > 0 ? `backdrop-filter:blur(${sec.effects.backdropBlur}px)` : '',
    sec.effects.shadow !== 'none'
      ? `box-shadow:${sectionShadowCss(sec.effects.shadow, sec.typography.accentColor)}`
      : '',
  ]
    .filter(Boolean)
    .join('; ');

  const hStyle = `font-family:'${hFont}', system-ui, sans-serif; font-weight:${sec.typography.headingWeight}; font-size:${sec.typography.headingSize}px; line-height:${sec.typography.lineHeight}; letter-spacing:${sec.typography.letterSpacing}em; color:${sec.typography.headingColor}`;
  const btnStyle = `font-family:'${btnFont}', system-ui, sans-serif; background:${sec.typography.accentColor}; color:#fff`;

  if (sec.kind === 'navbar') {
    const links = (c.navLinks ?? [])
      .map((l) => `<a href="#${escapeHtml(l.toLowerCase().replace(/\s+/g, '-'))}">${escapeHtml(l)}</a>`)
      .join('\n          ');
    return `  <header id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container gw-nav-row">
      <div class="gw-brand" style="font-family:'${hFont}', sans-serif; color:${sec.typography.headingColor}">${escapeHtml(c.brandName || 'Brand')}</div>
      <nav class="gw-nav-links">
          ${links}
      </nav>
      <div class="gw-nav-actions">
        ${c.ctaSecondary ? `<a href="#contact" class="gw-btn gw-btn-ghost">${escapeHtml(c.ctaSecondary)}</a>` : ''}
        ${c.ctaPrimary ? `<a href="#pricing" class="gw-btn gw-btn-primary" style="${btnStyle}">${escapeHtml(c.ctaPrimary)}</a>` : ''}
      </div>
    </div>
  </header>`;
  }

  if (sec.kind === 'hero') {
    return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container">
      ${c.eyebrow ? `<div class="gw-eyebrow" style="color:${sec.typography.accentColor}">${escapeHtml(c.eyebrow)}</div>` : ''}
      <h1 style="${hStyle}">${escapeHtml(c.heading)}</h1>
      <p class="gw-sub" style="font-size:${sec.typography.bodySize}px">${escapeHtml(c.subheading)}</p>
      <div class="gw-cta-row">
        ${c.ctaPrimary ? `<a href="#pricing" class="gw-btn gw-btn-primary" style="${btnStyle}">${escapeHtml(c.ctaPrimary)}</a>` : ''}
        ${c.ctaSecondary ? `<a href="#demo" class="gw-btn gw-btn-ghost">${escapeHtml(c.ctaSecondary)}</a>` : ''}
      </div>
      ${c.imageUrl ? `<div class="gw-hero-media"><img src="${escapeHtml(c.imageUrl)}" alt="${escapeHtml(c.heading)}" /></div>` : ''}
    </div>
  </section>`;
  }

  if (sec.kind === 'features' || sec.kind === 'testimonials' || sec.kind === 'pricing') {
    const cards = (c.items ?? [])
      .map(
        (item) => `        <article class="gw-card">
          ${item.badge ? `<span class="gw-badge" style="color:${sec.typography.accentColor}">${escapeHtml(item.badge)}</span>` : ''}
          <h3 style="font-family:'${hFont}', sans-serif; color:${sec.typography.headingColor}">${escapeHtml(item.title)}</h3>
          ${item.price ? `<div class="gw-price" style="color:${sec.typography.headingColor}">${escapeHtml(item.price)}</div>` : ''}
          ${item.subtitle ? `<div class="gw-card-sub">${escapeHtml(item.subtitle)}</div>` : ''}
          <p>${escapeHtml(item.description)}</p>
          ${
            item.features && item.features.length > 0
              ? `<ul class="gw-feat-list">${item.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
              : ''
          }
        </article>`,
      )
      .join('\n');
    return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container">
      ${c.eyebrow ? `<div class="gw-eyebrow" style="color:${sec.typography.accentColor}">${escapeHtml(c.eyebrow)}</div>` : ''}
      <h2 style="${hStyle}">${escapeHtml(c.heading)}</h2>
      ${c.subheading ? `<p class="gw-sub" style="font-size:${sec.typography.bodySize}px">${escapeHtml(c.subheading)}</p>` : ''}
      <div class="gw-grid" style="gap:${sec.layout.gap}px">
${cards}
      </div>
    </div>
  </section>`;
  }

  if (sec.kind === 'demo') {
    const stats = (c.stats ?? [])
      .map(
        (s) =>
          `<div class="gw-stat"><strong style="color:${sec.typography.headingColor}">${escapeHtml(s.value)}</strong><span>${escapeHtml(s.label)}</span></div>`,
      )
      .join('\n        ');
    return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container">
      ${c.eyebrow ? `<div class="gw-eyebrow" style="color:${sec.typography.accentColor}">${escapeHtml(c.eyebrow)}</div>` : ''}
      <h2 style="${hStyle}">${escapeHtml(c.heading)}</h2>
      <p class="gw-sub" style="font-size:${sec.typography.bodySize}px">${escapeHtml(c.subheading)}</p>
      <div class="gw-stats-grid">
        ${stats}
      </div>
    </div>
  </section>`;
  }

  if (sec.kind === 'faq') {
    const items = (c.items ?? [])
      .map(
        (q) => `        <details class="gw-faq-item">
          <summary style="color:${sec.typography.headingColor}">${escapeHtml(q.title)}</summary>
          <p>${escapeHtml(q.description)}</p>
        </details>`,
      )
      .join('\n');
    return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container">
      <h2 style="${hStyle}">${escapeHtml(c.heading)}</h2>
      <div class="gw-faq-list">
${items}
      </div>
    </div>
  </section>`;
  }

  if (sec.kind === 'contact') {
    return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container gw-contact-wrap">
      <div>
        ${c.eyebrow ? `<div class="gw-eyebrow" style="color:${sec.typography.accentColor}">${escapeHtml(c.eyebrow)}</div>` : ''}
        <h2 style="${hStyle}">${escapeHtml(c.heading)}</h2>
        <p class="gw-sub">${escapeHtml(c.subheading)}</p>
      </div>
      <form class="gw-form" onsubmit="event.preventDefault()">
        <input type="text" placeholder="Your name" required />
        <input type="email" placeholder="you@company.com" required />
        <textarea rows="4" placeholder="Tell us about your project..."></textarea>
        <button type="submit" class="gw-btn gw-btn-primary" style="${btnStyle}">${escapeHtml(c.ctaPrimary || 'Send Message')}</button>
      </form>
    </div>
  </section>`;
  }

  if (sec.kind === 'footer') {
    const links = (c.navLinks ?? [])
      .map((l) => `<a href="#${escapeHtml(l.toLowerCase())}">${escapeHtml(l)}</a>`)
      .join(' ');
    return `  <footer id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container gw-footer-row">
      <strong style="font-family:'${hFont}', sans-serif; color:${sec.typography.headingColor}">${escapeHtml(c.brandName || 'Brand')}</strong>
      <div class="gw-footer-links">${links}</div>
      <small>${escapeHtml(c.copyright || '')}</small>
    </div>
  </footer>`;
  }

  // CTA or fallback
  return `  <section id="${escapeHtml(sec.id)}" class="${cls}" style="${styleAttr}">
    <div class="gw-container">
      ${c.eyebrow ? `<div class="gw-eyebrow" style="color:${sec.typography.accentColor}">${escapeHtml(c.eyebrow)}</div>` : ''}
      <h2 style="${hStyle}">${escapeHtml(c.heading)}</h2>
      <p class="gw-sub">${escapeHtml(c.subheading)}</p>
      <div class="gw-cta-row">
        ${c.ctaPrimary ? `<a href="#contact" class="gw-btn gw-btn-primary" style="${btnStyle}">${escapeHtml(c.ctaPrimary)}</a>` : ''}
        ${c.ctaSecondary ? `<a href="#features" class="gw-btn gw-btn-ghost">${escapeHtml(c.ctaSecondary)}</a>` : ''}
      </div>
    </div>
  </section>`;
}

export function generateBaseStylesCss(project: WebProjectState): string {
  const isDark = project.siteTheme !== 'light';
  return `/* Generated by Gleedwave Web Builder (studio.gleedwave.ai/web) */
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: ${isDark ? '#090b12' : '#ffffff'}; color: ${isDark ? '#f8fafc' : '#0f172a'}; -webkit-font-smoothing: antialiased; }
img { max-width: 100%; display: block; border-radius: 12px; }
a { color: inherit; text-decoration: none; }
.gw-container { width: 100%; max-width: 1200px; margin: 0 auto; }
.gw-nav-row { display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
.gw-brand { font-weight: 800; font-size: 18px; letter-spacing: -0.02em; }
.gw-nav-links { display: flex; align-items: center; gap: 24px; font-size: 14px; opacity: 0.86; }
.gw-nav-actions { display: flex; align-items: center; gap: 10px; }
.gw-eyebrow { font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 12px; }
.gw-sub { max-width: 640px; opacity: 0.85; line-height: 1.6; margin: 16px auto 0; }
.gw-cta-row { display: flex; align-items: center; gap: 12px; margin-top: 28px; flex-wrap: wrap; }
.gw-btn { display: inline-flex; align-items: center; justify-content: center; padding: 11px 22px; border-radius: 10px; font-size: 14px; font-weight: 600; border: 1px solid transparent; cursor: pointer; }
.gw-btn-ghost { background: rgba(255,255,255,0.06); border-color: rgba(148,163,184,0.28); }
.gw-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); margin-top: 36px; text-align: left; }
.gw-card { padding: 24px; border-radius: 14px; background: ${isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)'}; border: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}; }
.gw-badge { display: inline-block; font-size: 11px; font-weight: 700; margin-bottom: 10px; }
.gw-price { font-size: 32px; font-weight: 800; margin: 8px 0; }
.gw-card-sub { font-size: 13px; opacity: 0.72; margin-bottom: 10px; }
.gw-feat-list { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 8px; font-size: 13px; }
.gw-stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; margin-top: 32px; }
.gw-stat { padding: 20px; border-radius: 12px; background: ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)'}; display: flex; flex-direction: column; gap: 4px; }
.gw-stat strong { font-size: 28px; }
.gw-faq-list { display: grid; gap: 12px; margin-top: 24px; }
.gw-faq-item { padding: 16px 20px; border-radius: 12px; border: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.12)'}; }
.gw-faq-item summary { cursor: pointer; font-weight: 600; }
.gw-contact-wrap { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 32px; align-items: start; }
.gw-form { display: grid; gap: 12px; }
.gw-form input, .gw-form textarea { width: 100%; padding: 12px 14px; border-radius: 10px; border: 1px solid ${isDark ? '#2e3346' : '#cbd5e1'}; background: ${isDark ? '#0e111a' : '#ffffff'}; color: inherit; font: inherit; }
.gw-footer-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.gw-footer-links { display: flex; gap: 18px; font-size: 13px; opacity: 0.78; }
@media (max-width: 768px) {
  .gw-sec { padding-left: 20px !important; padding-right: 20px !important; }
  h1 { font-size: 36px !important; }
}
${project.customCss ? `\n/* Custom CSS */\n${project.customCss}\n` : ''}`;
}

export function generateSingleFileHtml(project: WebProjectState, page?: WebPage): string {
  const activePage =
    page ?? project.pages.find((p) => p.id === project.activePageId) ?? project.pages[0];
  const fonts = collectProjectFonts(project);
  const fontLinks = buildGoogleFontsLinkTag(fonts);
  const css = generateBaseStylesCss(project);
  const bodyHtml = (activePage?.sections ?? []).map(renderSectionHtml).filter(Boolean).join('\n\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.projectTitle)} — ${escapeHtml(activePage?.name || 'Home')}</title>
  ${fontLinks}
  <style>
${css}
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

export function generateTailwindSnippet(project: WebProjectState, page?: WebPage): string {
  const activePage =
    page ?? project.pages.find((p) => p.id === project.activePageId) ?? project.pages[0];
  const fonts = collectProjectFonts(project);
  const fontLinks = buildGoogleFontsLinkTag(fonts);
  const sections = (activePage?.sections ?? [])
    .filter((s) => s.visible)
    .map((sec) => {
      const heading = escapeHtml(sec.content.heading || sec.content.brandName || sec.name);
      const sub = escapeHtml(sec.content.subheading || '');
      const font = extractFontDisplayName(sec.typography.headingFont);
      return `  <!-- ${sec.name} (${sec.kind}) · Font: ${font} -->
  <section class="py-16 px-6 md:px-12" style="background: ${sectionBackgroundCss(sec)}; font-family: '${font}', sans-serif;">
    <div class="max-w-6xl mx-auto">
      <h2 class="text-3xl md:text-5xl font-bold tracking-tight" style="color: ${sec.typography.headingColor}">${heading}</h2>
      ${sub ? `<p class="mt-4 text-base opacity-80 max-w-2xl" style="color: ${sec.typography.bodyColor}">${sub}</p>` : ''}
    </div>
  </section>`;
    })
    .join('\n\n');

  return `<!-- Tailwind CSS v4 Ready Markup · Fonts: ${fonts.join(', ') || 'System'} -->
${fontLinks}
<main class="min-h-screen antialiased">
${sections}
</main>
`;
}

export function generateReactComponentCode(project: WebProjectState, page?: WebPage): string {
  const activePage =
    page ?? project.pages.find((p) => p.id === project.activePageId) ?? project.pages[0];
  const fonts = collectProjectFonts(project);
  const compName =
    (project.projectTitle || 'LandingPage')
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('') || 'LandingPage';

  const sectionsJsx = (activePage?.sections ?? [])
    .filter((s) => s.visible)
    .map((sec) => {
      const hFont = extractFontDisplayName(sec.typography.headingFont);
      const bFont = extractFontDisplayName(sec.typography.bodyFont);
      return `      {/* ${sec.name} */}
      <section
        id="${sec.id}"
        style={{
          background: ${JSON.stringify(sectionBackgroundCss(sec))},
          padding: "${sec.layout.paddingTop}px ${sec.layout.paddingRight}px ${sec.layout.paddingBottom}px ${sec.layout.paddingLeft}px",
          fontFamily: "'${bFont}', system-ui, sans-serif",
          color: ${JSON.stringify(sec.typography.bodyColor)},
        }}
      >
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <h2 style={{ fontFamily: "'${hFont}', sans-serif", fontSize: ${sec.typography.headingSize}, color: ${JSON.stringify(sec.typography.headingColor)} }}>
            ${JSON.stringify(sec.content.heading || sec.content.brandName || sec.name)}
          </h2>
          ${sec.content.subheading ? `<p style={{ marginTop: 12, opacity: 0.85 }}>${JSON.stringify(sec.content.subheading)}</p>` : ''}
        </div>
      </section>`;
    })
    .join('\n\n');

  return `import React from 'react';

// Include in index.html <head>:
// ${buildGoogleFontsLinkTag(fonts).replace(/\n\s+/g, '\n// ')}

export function ${compName}() {
  return (
    <main>
${sectionsJsx}
    </main>
  );
}

export default ${compName};
`;
}

export function buildExportZipBlob(project: WebProjectState): Blob {
  const files: Record<string, Uint8Array> = {};
  const css = generateBaseStylesCss(project);
  files['styles.css'] = strToU8(css);
  files['gleedwave-web.json'] = strToU8(JSON.stringify(project, null, 2));

  for (const page of project.pages) {
    const fileSlug =
      page.slug === '/' ? 'index.html' : `${page.slug.replace(/^\/+/, '').replace(/[^a-z0-9-_]/gi, '-')}.html`;
    files[fileSlug] = strToU8(generateSingleFileHtml(project, page));
  }

  const zipped = zipSync(files, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy.buffer], { type: 'application/zip' });
}
