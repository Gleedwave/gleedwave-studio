import { isDark, xmlEscape } from './util.mjs';

/**
 * Renders one CanvasPageData to a lightweight SVG cover (<~6 KB typical).
 * Web fonts cannot load inside <img> SVG, so text is drawn with a generic family
 * per font category; layout, colours, shapes and decorative paths are exact.
 */

const n = (v) => Math.round(v * 10) / 10;

function gradientDef(id, colorA, colorB, angle) {
  const rad = ((angle - 90) * Math.PI) / 180;
  const x1 = 50 - Math.cos(rad) * 50;
  const y1 = 50 - Math.sin(rad) * 50;
  const x2 = 50 + Math.cos(rad) * 50;
  const y2 = 50 + Math.sin(rad) * 50;
  return `<linearGradient id="${id}" x1="${n(x1)}%" y1="${n(y1)}%" x2="${n(x2)}%" y2="${n(y2)}%"><stop offset="0" stop-color="${colorA}"/><stop offset="1" stop-color="${colorB}"/></linearGradient>`;
}

function wrapForThumb(text, size, em, ls, maxW, upperBoost) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && next.length * (size * em * upperBoost * 1.04 + ls) > maxW) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

export function renderThumbSvg(page, fontMeta, maxSide = 420) {
  const { width: W, height: H, background: bg, layers } = page;
  const defs = [];
  const body = [];

  // Background
  let bgFill = bg.colorA;
  if (bg.mode === 'linear') {
    defs.push(gradientDef('bg', bg.colorA, bg.colorB, bg.angle ?? 135));
    bgFill = 'url(#bg)';
  } else if (bg.mode === 'radial') {
    defs.push(
      `<radialGradient id="bg" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="${bg.colorA}"/><stop offset="1" stop-color="${bg.colorB}"/></radialGradient>`,
    );
    bgFill = 'url(#bg)';
  }
  body.push(`<rect width="${W}" height="${H}" fill="${bgFill}"/>`);

  if (bg.texture && bg.texture !== 'none') {
    const ink = isDark(bg.colorA) ? '#fff' : '#0f172a';
    const op = Math.min(0.5, bg.textureOpacity ?? 0.12);
    let pat = '';
    if (bg.texture === 'dots' || bg.texture === 'paper') {
      pat = `<pattern id="tx" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.2" fill="${ink}" fill-opacity="${op}"/></pattern>`;
    } else if (bg.texture === 'grid' || bg.texture === 'mesh') {
      pat = `<pattern id="tx" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M54 0H0V54" fill="none" stroke="${ink}" stroke-opacity="${op}" stroke-width="2"/></pattern>`;
    } else {
      pat = `<pattern id="tx" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V28" stroke="${ink}" stroke-opacity="${op}" stroke-width="2"/></pattern>`;
    }
    defs.push(pat);
    body.push(`<rect width="${W}" height="${H}" fill="url(#tx)"/>`);
  }

  layers.forEach((l, idx) => {
    if (!l.visible) return;
    const cx = l.x + l.w / 2;
    const cy = l.y + l.h / 2;
    const tr = l.rotation ? ` transform="rotate(${l.rotation} ${n(cx)} ${n(cy)})"` : '';
    const op = l.opacity !== 1 ? ` opacity="${l.opacity}"` : '';

    if (l.kind === 'text') {
      const meta = fontMeta.get(l.fontFamily) ?? { em: 0.54, generic: 'Helvetica, Arial, sans-serif' };
      const upper = l.text === l.text.toUpperCase() && /[A-Z]/.test(l.text) ? 1.13 : 1;
      const lines = wrapForThumb(l.text, l.fontSize, meta.em, l.letterSpacing || 0, l.w, upper);
      const lh = l.lineHeight * l.fontSize;
      const anchor = l.textAlign === 'center' ? 'middle' : l.textAlign === 'right' ? 'end' : 'start';
      const ax = l.textAlign === 'center' ? l.x + l.w / 2 : l.textAlign === 'right' ? l.x + l.w : l.x;
      const first = l.y + (lh - l.fontSize) / 2 + l.fontSize * 0.82;
      const spans = lines
        .map((ln, i) => `<tspan x="${n(ax)}" y="${n(first + i * lh)}">${xmlEscape(ln)}</tspan>`)
        .join('');
      const ls = l.letterSpacing ? ` letter-spacing="${l.letterSpacing}"` : '';
      const stroke = l.textOutlineWidth
        ? ` stroke="${l.textOutlineColor}" stroke-width="${l.textOutlineWidth}" paint-order="stroke" stroke-linejoin="round"`
        : '';
      body.push(
        `<text font-family='${meta.generic}' font-size="${l.fontSize}" font-weight="${l.fontWeight}"${l.fontStyle === 'italic' ? ' font-style="italic"' : ''} fill="${l.color}" text-anchor="${anchor}"${ls}${stroke}${tr}${op}>${spans}</text>`,
      );
      return;
    }

    let fill = l.fill;
    if (l.fillEnd) {
      const id = `g${idx}`;
      defs.push(gradientDef(id, l.fill, l.fillEnd, l.fillGradientAngle ?? 135));
      fill = `url(#${id})`;
    }
    const sw = l.strokeWidth || 0;
    const st = l.stroke && l.stroke !== 'transparent' && sw > 0 ? ` stroke="${l.stroke}" stroke-width="${sw}"` : '';

    if (l.shapeType === 'rect' || l.shapeType === 'pill') {
      const r = l.shapeType === 'pill' ? Math.min(l.w, l.h) / 2 : Math.min(l.radius || 0, l.w / 2, l.h / 2);
      body.push(
        `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}"${r ? ` rx="${n(r)}"` : ''} fill="${fill}"${st}${tr}${op}/>`,
      );
    } else if (l.shapeType === 'circle') {
      body.push(
        `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(l.w / 2)}" ry="${n(l.h / 2)}" fill="${fill}"${st}${tr}${op}/>`,
      );
    } else if (l.shapeType === 'svg-path') {
      const flip = `${l.flipH ? -1 : 1} ${l.flipV ? -1 : 1}`;
      const tf = `translate(${l.x} ${l.y})${l.flipH || l.flipV ? ` translate(${l.flipH ? l.w : 0} ${l.flipV ? l.h : 0}) scale(${flip})` : ''} scale(${n(l.w / 100)} ${n(l.h / 100)})`;
      const inner = `<path d="${l.pathData}" fill="${fill}"${st}${l.strokeWidth ? '' : ''}/>`;
      if (l.rotation) {
        body.push(`<g transform="rotate(${l.rotation} ${n(cx)} ${n(cy)})"${op}><g transform="${tf}">${inner}</g></g>`);
      } else {
        body.push(`<g transform="${tf}"${op}>${inner}</g>`);
      }
    }
  });

  const scale = maxSide / Math.max(W, H);
  const tw = Math.round(W * scale);
  const th = Math.round(H * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${tw}" height="${th}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`;
}
