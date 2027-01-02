import type { CanvasLayer, PageBackground, ShapeType } from './types';

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildStarPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
): string {
  const coords: string[] = [];
  const step = Math.PI / points;
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = i * step - Math.PI / 2;
    coords.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`);
  }
  return coords.join(' ');
}

function buildPolygonPoints(
  w: number,
  h: number,
  sides: number,
  pad: number,
): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(1, w / 2 - pad);
  const ry = Math.max(1, h / 2 - pad);
  const coords: string[] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2;
    coords.push(`${(cx + Math.cos(angle) * rx).toFixed(2)},${(cy + Math.sin(angle) * ry).toFixed(2)}`);
  }
  return coords.join(' ');
}

/**
 * Generates clean SVG inner markup (within a 0..w x 0..h local coordinate space)
 * for any ShapeType. Used identically by the live DOM artboard, thumbnails,
 * SVG export, and Canvas 2D export via SVG-to-Image rasterization.
 */
export function buildShapeInnerSvg(
  shapeType: ShapeType,
  w: number,
  h: number,
  fillRef: string,
  stroke: string,
  strokeWidth: number,
  radius: number,
  pathData?: string,
  customSvg?: string,
): string {
  const sw = Math.max(0, strokeWidth);
  const pad = sw / 2;
  const safeStroke = stroke && stroke !== 'transparent' && sw > 0 ? escapeAttr(stroke) : 'none';
  const safeFill = escapeAttr(fillRef || '#2563eb');
  const lineColor =
    stroke && stroke !== 'transparent'
      ? escapeAttr(stroke)
      : safeFill !== 'transparent'
        ? safeFill
        : '#0f172a';
  const lineSw = Math.max(1.5, sw || 4);

  switch (shapeType) {
    case 'rect': {
      const rx = Math.min(radius, w / 2, h / 2);
      return `<rect x="${pad}" y="${pad}" width="${Math.max(1, w - sw)}" height="${Math.max(1, h - sw)}" rx="${rx}" ry="${rx}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" />`;
    }
    case 'pill': {
      const rx = Math.min(w, h) / 2;
      return `<rect x="${pad}" y="${pad}" width="${Math.max(1, w - sw)}" height="${Math.max(1, h - sw)}" rx="${rx}" ry="${rx}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" />`;
    }
    case 'circle': {
      return `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${Math.max(1, w / 2 - pad)}" ry="${Math.max(1, h / 2 - pad)}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" />`;
    }
    case 'triangle': {
      const pts = `${w / 2},${pad + 2} ${w - pad - 2},${h - pad - 2} ${pad + 2},${h - pad - 2}`;
      return `<polygon points="${pts}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    }
    case 'diamond': {
      const pts = `${w / 2},${pad} ${w - pad},${h / 2} ${w / 2},${h - pad} ${pad},${h / 2}`;
      return `<polygon points="${pts}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    }
    case 'hexagon': {
      const pts = buildPolygonPoints(w, h, 6, pad);
      return `<polygon points="${pts}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    }
    case 'star': {
      const r = Math.min(w, h) / 2 - pad;
      const pts = buildStarPoints(w / 2, h / 2, Math.max(2, r), Math.max(1, r * 0.44), 5);
      return `<polygon points="${pts}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    }
    case 'badge-burst': {
      const r = Math.min(w, h) / 2 - pad;
      const pts = buildStarPoints(w / 2, h / 2, Math.max(2, r), Math.max(1, r * 0.8), 14);
      return `<polygon points="${pts}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    }
    case 'line': {
      if (h > w * 1.5) {
        return `<line x1="${w / 2}" y1="${lineSw / 2}" x2="${w / 2}" y2="${Math.max(lineSw, h - lineSw / 2)}" stroke="${lineColor}" stroke-width="${lineSw}" stroke-linecap="round" />`;
      }
      return `<line x1="${lineSw / 2}" y1="${h / 2}" x2="${Math.max(lineSw, w - lineSw / 2)}" y2="${h / 2}" stroke="${lineColor}" stroke-width="${lineSw}" stroke-linecap="round" />`;
    }
    case 'dashed-line': {
      const dash = Math.max(8, lineSw * 2.4);
      if (h > w * 1.5) {
        return `<line x1="${w / 2}" y1="${lineSw / 2}" x2="${w / 2}" y2="${Math.max(lineSw, h - lineSw / 2)}" stroke="${lineColor}" stroke-width="${lineSw}" stroke-dasharray="${dash} ${dash * 0.8}" stroke-linecap="round" />`;
      }
      return `<line x1="${lineSw / 2}" y1="${h / 2}" x2="${Math.max(lineSw, w - lineSw / 2)}" y2="${h / 2}" stroke="${lineColor}" stroke-width="${lineSw}" stroke-dasharray="${dash} ${dash * 0.8}" stroke-linecap="round" />`;
    }
    case 'arrow-right': {
      const midY = h / 2;
      const head = Math.min(w * 0.34, h * 0.44);
      const endX = Math.max(head + 4, w - lineSw);
      return `<g fill="none" stroke="${lineColor}" stroke-width="${lineSw}" stroke-linecap="round" stroke-linejoin="round">
        <line x1="${lineSw}" y1="${midY}" x2="${endX - 2}" y2="${midY}" />
        <polyline points="${endX - head},${midY - head * 0.85} ${endX},${midY} ${endX - head},${midY + head * 0.85}" />
      </g>`;
    }
    case 'double-arrow': {
      const midY = h / 2;
      const head = Math.min(w * 0.25, h * 0.42);
      const startX = lineSw;
      const endX = Math.max(startX + head * 2, w - lineSw);
      return `<g fill="none" stroke="${lineColor}" stroke-width="${lineSw}" stroke-linecap="round" stroke-linejoin="round">
        <line x1="${startX + 2}" y1="${midY}" x2="${endX - 2}" y2="${midY}" />
        <polyline points="${startX + head},${midY - head * 0.82} ${startX},${midY} ${startX + head},${midY + head * 0.82}" />
        <polyline points="${endX - head},${midY - head * 0.82} ${endX},${midY} ${endX - head},${midY + head * 0.82}" />
      </g>`;
    }
    case 'curved-arrow': {
      const s = lineSw;
      const endX = w - s * 1.4;
      const endY = h * 0.28;
      const head = Math.min(w, h) * 0.19;
      return `<g fill="none" stroke="${lineColor}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M ${s * 1.4} ${h - s * 1.6} Q ${w * 0.34} ${h * 0.12}, ${endX} ${endY}" />
        <polyline points="${endX - head * 1.15},${endY - head * 0.28} ${endX},${endY} ${endX - head * 0.45},${endY + head * 1.05}" />
      </g>`;
    }
    case 'frame-browser': {
      const rx = Math.min(radius || 18, w / 2, h / 2);
      const barH = Math.max(32, Math.min(54, h * 0.13));
      const dotR = Math.max(4, barH * 0.14);
      const dotY = pad + barH / 2;
      return `<g>
        <rect x="${pad}" y="${pad}" width="${Math.max(1, w - sw)}" height="${Math.max(1, h - sw)}" rx="${rx}" ry="${rx}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" />
        <line x1="${pad}" y1="${pad + barH}" x2="${w - pad}" y2="${pad + barH}" stroke="${safeStroke === 'none' ? '#e2e8f0' : safeStroke}" stroke-width="${Math.max(1.5, sw * 0.75)}" />
        <circle cx="${pad + barH * 0.65}" cy="${dotY}" r="${dotR}" fill="#f87171" />
        <circle cx="${pad + barH * 1.15}" cy="${dotY}" r="${dotR}" fill="#fbbf24" />
        <circle cx="${pad + barH * 1.65}" cy="${dotY}" r="${dotR}" fill="#34d399" />
      </g>`;
    }
    case 'frame-phone': {
      const frameSw = Math.max(8, sw || 12);
      const p = frameSw / 2;
      const rx = Math.min(radius || 44, w / 2, h / 2);
      const notchW = w * 0.34;
      const notchH = Math.max(12, h * 0.032);
      return `<g>
        <rect x="${p}" y="${p}" width="${Math.max(1, w - frameSw)}" height="${Math.max(1, h - frameSw)}" rx="${rx}" ry="${rx}" fill="${safeFill}" stroke="${safeStroke === 'none' ? '#0f172a' : safeStroke}" stroke-width="${frameSw}" />
        <rect x="${(w - notchW) / 2}" y="${p + frameSw * 0.65}" width="${notchW}" height="${notchH}" rx="${notchH / 2}" fill="${safeStroke === 'none' ? '#0f172a' : safeStroke}" opacity="0.88" />
        <rect x="${w * 0.34}" y="${h - p - frameSw * 0.95}" width="${w * 0.32}" height="${Math.max(4, h * 0.008)}" rx="4" fill="#94a3b8" opacity="0.6" />
      </g>`;
    }
    case 'frame-polaroid': {
      const rx = Math.min(radius || 6, 20);
      const side = w * 0.075;
      const top = h * 0.065;
      const innerH = h * 0.72;
      return `<g>
        <rect x="${pad}" y="${pad}" width="${Math.max(1, w - sw)}" height="${Math.max(1, h - sw)}" rx="${rx}" fill="${safeFill}" stroke="${safeStroke === 'none' ? '#e2e8f0' : safeStroke}" stroke-width="${Math.max(1.5, sw)}" />
        <rect x="${side}" y="${top}" width="${Math.max(1, w - side * 2)}" height="${Math.max(1, innerH)}" rx="3" fill="#e2e8f0" />
      </g>`;
    }
    case 'frame-arch': {
      const r = (w - sw) / 2;
      const x0 = pad;
      const x1 = w - pad;
      const y1 = h - pad;
      const arcBottom = Math.min(y1, pad + r);
      const d = `M ${x0} ${y1} L ${x0} ${arcBottom} A ${r} ${r} 0 0 1 ${x1} ${arcBottom} L ${x1} ${y1} Z`;
      return `<path d="${d}" fill="${safeFill}" stroke="${safeStroke}" stroke-width="${sw}" />`;
    }
    case 'icon-sparkles': {
      return wrapIcon24(
        w,
        h,
        `<path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z" fill="${safeFill}" />
         <path d="M19 3L19.9 5.5L22.4 6.4L19.9 7.3L19 9.8L18.1 7.3L15.6 6.4L18.1 5.5L19 3Z" fill="${safeFill}" opacity="0.82" />`,
      );
    }
    case 'icon-check': {
      return wrapIcon24(
        w,
        h,
        `<circle cx="12" cy="12" r="10.5" fill="${safeFill}" />
         <path d="M7.5 12.2L10.6 15.3L16.8 9" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    }
    case 'icon-play': {
      return wrapIcon24(
        w,
        h,
        `<circle cx="12" cy="12" r="10.5" fill="${safeFill}" opacity="0.16" stroke="${safeFill}" stroke-width="1.6" />
         <polygon points="9.8,7.6 17.6,12 9.8,16.4" fill="${safeFill}" />`,
      );
    }
    case 'icon-zap': {
      return wrapIcon24(
        w,
        h,
        `<polygon points="13.5,2 4.5,13.4 11.2,13.4 9.8,22 19.5,10.2 12.6,10.2" fill="${safeFill}" />`,
      );
    }
    case 'icon-globe': {
      return wrapIcon24(
        w,
        h,
        `<g fill="none" stroke="${safeFill}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
           <circle cx="12" cy="12" r="9.5" />
           <ellipse cx="12" cy="12" rx="4.4" ry="9.5" />
           <line x1="2.8" y1="9" x2="21.2" y2="9" />
           <line x1="2.8" y1="15" x2="21.2" y2="15" />
         </g>`,
      );
    }
    case 'icon-heart': {
      return wrapIcon24(
        w,
        h,
        `<path d="M12 20.6C12 20.6 3.5 15.2 3.5 9.1C3.5 6.2 5.7 4 8.4 4C10.1 4 11.4 4.9 12 6.2C12.6 4.9 13.9 4 15.6 4C18.3 4 20.5 6.2 20.5 9.1C20.5 15.2 12 20.6 12 20.6Z" fill="${safeFill}" />`,
      );
    }
    case 'icon-megaphone': {
      return wrapIcon24(
        w,
        h,
        `<g fill="none" stroke="${safeFill}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
           <path d="M3 11V13C3 14.1 3.9 15 5 15H7L17.5 19.5V4.5L7 9H5C3.9 9 3 9.9 3 11Z" fill="${safeFill}" fill-opacity="0.18" />
           <path d="M7.5 15.2L9 20H11.5L10.3 15.8" />
           <path d="M20.2 9.2C21.2 10.6 21.2 13.4 20.2 14.8" />
         </g>`,
      );
    }
    case 'icon-flame': {
      return wrapIcon24(
        w,
        h,
        `<path d="M12.4 2.2C12.4 2.2 18.8 6.9 18.8 13.1C18.8 17.5 15.7 21.2 11.8 21.2C7.8 21.2 5 18 5 14C5 10.8 7 8.4 8.5 7.1C8.3 9.2 9.6 10.5 10.5 10.5C10.5 7.4 11.3 4.6 12.4 2.2Z" fill="${safeFill}" />`,
      );
    }
    case 'icon-award': {
      return wrapIcon24(
        w,
        h,
        `<g fill="none" stroke="${safeFill}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
           <circle cx="12" cy="9" r="6" fill="${safeFill}" fill-opacity="0.18" />
           <polyline points="8.6,14.2 7.2,21.5 12,18.8 16.8,21.5 15.4,14.2" />
         </g>`,
      );
    }
    case 'icon-rocket': {
      return wrapIcon24(
        w,
        h,
        `<g fill="none" stroke="${safeFill}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
           <path d="M14.5 3.5C18.5 3.5 20.5 5.5 20.5 9.5C18 12.5 15.2 15.2 11.8 17.2L6.8 12.2C8.8 8.8 11.5 6 14.5 3.5Z" fill="${safeFill}" fill-opacity="0.22" />
           <circle cx="14.8" cy="9.2" r="1.7" fill="${safeFill}" />
           <path d="M6.8 12.2L3.5 13L5.2 16.2" />
           <path d="M11.8 17.2L11 20.5L7.8 18.8" />
           <path d="M5.5 18.5L3.2 20.8" />
         </g>`,
      );
    }
    case 'icon-quote': {
      return wrapIcon24(
        w,
        h,
        `<path d="M4.2 14.2C4.2 9.4 6.8 5.9 10.6 4.5L11.4 6.6C9.1 7.6 7.8 9.4 7.7 11.5H10.5V18.5H4.2V14.2ZM13.6 14.2C13.6 9.4 16.2 5.9 20 4.5L20.8 6.6C18.5 7.6 17.2 9.4 17.1 11.5H19.9V18.5H13.6V14.2Z" fill="${safeFill}" />`,
      );
    }
    case 'icon-stars5': {
      const gap = w / 5;
      const r = Math.min(gap * 0.44, h * 0.46);
      const stars = Array.from({ length: 5 }, (_, idx) => {
        const cx = gap * idx + gap / 2;
        const pts = buildStarPoints(cx, h / 2, r, r * 0.44, 5);
        return `<polygon points="${pts}" fill="${safeFill}" />`;
      }).join('');
      return `<g>${stars}</g>`;
    }
    case 'svg-path': {
      if (!pathData) return '';
      const sx = Math.max(0.0001, w / 100);
      const sy = Math.max(0.0001, h / 100);
      const avgScale = (sx + sy) / 2;
      const scaledSw = sw > 0 ? +(sw / avgScale).toFixed(3) : 0;
      return `<g transform="scale(${sx.toFixed(4)} ${sy.toFixed(4)})"><path d="${escapeAttr(pathData)}" fill="${safeFill}" fill-rule="evenodd" stroke="${safeStroke}" stroke-width="${scaledSw}" stroke-linejoin="round" stroke-linecap="round" /></g>`;
    }
    case 'custom-svg': {
      if (!customSvg) return '';
      // Strip any script tags or event handlers defensively
      const cleaned = customSvg
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
      const svgOpenMatch = /<svg([^>]*)>/i.exec(cleaned);
      const rootAttrsRaw = svgOpenMatch ? svgOpenMatch[1] : '';
      const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(rootAttrsRaw);
      const innerMatch = /<svg[^>]*>([\s\S]*?)<\/svg>/i.exec(cleaned);
      const vb = vbMatch ? vbMatch[1] : `0 0 ${w} ${h}`;
      const rawInner = innerMatch ? innerMatch[1] : cleaned;

      // Preserve safe presentation attributes from the source root <svg>
      // (e.g. fill="currentColor", stroke="currentColor", stroke-width, linecap/linejoin)
      const preservedAttrs: string[] = [];
      const attrNames = [
        'fill',
        'stroke',
        'stroke-width',
        'stroke-linecap',
        'stroke-linejoin',
        'stroke-miterlimit',
        'fill-rule',
      ];
      for (const name of attrNames) {
        const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i');
        const m = re.exec(rootAttrsRaw);
        if (m) {
          preservedAttrs.push(`${name}="${escapeAttr(m[1])}"`);
        }
      }

      const activeColor =
        safeFill && safeFill !== 'transparent' ? safeFill : '#0f172a';
      const resolveCurrentColor = (str: string) =>
        str.replace(/\bcurrentColor\b/gi, activeColor);

      const resolvedAttrs = resolveCurrentColor(preservedAttrs.join(' '));
      const resolvedInner = resolveCurrentColor(rawInner);
      const hasPreserve = /preserveAspectRatio\s*=/i.test(rootAttrsRaw);
      const preserveMatch = /preserveAspectRatio\s*=\s*["']([^"']+)["']/i.exec(rootAttrsRaw);
      const preserveAttr = hasPreserve && preserveMatch
        ? preserveMatch[1]
        : 'xMidYMid meet';

      return `<svg x="0" y="0" width="${w}" height="${h}" viewBox="${escapeAttr(vb)}" preserveAspectRatio="${escapeAttr(preserveAttr)}" color="${escapeAttr(activeColor)}"${resolvedAttrs ? ` ${resolvedAttrs}` : ''}>${resolvedInner}</svg>`;
    }
    default: {
      return `<rect x="${pad}" y="${pad}" width="${Math.max(1, w - sw)}" height="${Math.max(1, h - sw)}" fill="${safeFill}" />`;
    }
  }
}

function wrapIcon24(w: number, h: number, inner: string): string {
  const sx = w / 24;
  const sy = h / 24;
  return `<g transform="scale(${sx.toFixed(4)} ${sy.toFixed(4)})">${inner}</g>`;
}

export function buildShapeFillDef(
  layer: CanvasLayer,
  gradientId: string,
): { def: string; fillRef: string } {
  const fill = layer.fill ?? '#2563eb';
  if (!layer.fillEnd || fill === 'transparent') {
    return { def: '', fillRef: fill };
  }
  const angle = layer.fillGradientAngle ?? 135;
  const rad = ((angle - 90) * Math.PI) / 180;
  const x1 = 50 - Math.cos(rad) * 50;
  const y1 = 50 - Math.sin(rad) * 50;
  const x2 = 50 + Math.cos(rad) * 50;
  const y2 = 50 + Math.sin(rad) * 50;
  const def = `<linearGradient id="${escapeAttr(gradientId)}" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%"><stop offset="0%" stop-color="${escapeAttr(fill)}" /><stop offset="100%" stop-color="${escapeAttr(layer.fillEnd)}" /></linearGradient>`;
  return { def, fillRef: `url(#${gradientId})` };
}

export function buildBackgroundCss(bg: PageBackground): string {
  if (bg.mode === 'transparent') return 'transparent';
  if (bg.mode === 'solid') return bg.colorA;
  if (bg.mode === 'radial') {
    return `radial-gradient(circle at 50% 45%, ${bg.colorA} 0%, ${bg.colorB} 100%)`;
  }
  return `linear-gradient(${bg.angle}deg, ${bg.colorA} 0%, ${bg.colorB} 100%)`;
}

export function buildTextureOverlayCss(bg: PageBackground): {
  backgroundImage?: string;
  backgroundSize?: string;
  opacity: number;
} {
  if (bg.texture === 'none' || bg.mode === 'transparent') {
    return { opacity: 0 };
  }
  const isDark = isHexDark(bg.colorA);
  const ink = isDark ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.55)';
  const op = Math.max(0.04, Math.min(0.6, bg.textureOpacity));

  switch (bg.texture) {
    case 'dots':
      return {
        backgroundImage: `radial-gradient(${ink} 1.4px, transparent 1.4px)`,
        backgroundSize: '24px 24px',
        opacity: op,
      };
    case 'grid':
      return {
        backgroundImage: `linear-gradient(to right, ${ink} 1px, transparent 1px), linear-gradient(to bottom, ${ink} 1px, transparent 1px)`,
        backgroundSize: '36px 36px',
        opacity: op * 0.75,
      };
    case 'diagonal':
      return {
        backgroundImage: `repeating-linear-gradient(135deg, ${ink} 0px, ${ink} 1.2px, transparent 1.2px, transparent 18px)`,
        opacity: op * 0.75,
      };
    case 'paper':
      return {
        backgroundImage: `radial-gradient(${ink} 0.9px, transparent 0.9px), radial-gradient(${ink} 0.7px, transparent 0.7px)`,
        backgroundSize: '14px 14px',
        opacity: op * 0.45,
      };
    case 'mesh':
      return {
        backgroundImage: `radial-gradient(circle at 12% 14%, rgba(37,99,235,0.38) 0%, transparent 44%), radial-gradient(circle at 86% 82%, rgba(14,165,233,0.34) 0%, transparent 46%)`,
        opacity: Math.min(0.9, op * 2.8),
      };
    default:
      return { opacity: 0 };
  }
}

export function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

/**
 * Normalized 0..100 polygon vertices for editorial image clip masks.
 * Shared by live DOM rendering (CSS clip-path) and Canvas 2D export so both match pixel-for-pixel.
 */
const TORN_PAPER_POINTS: [number, number][] = [
  // Top deckle edge (left -> right)
  [1.8, 2.6], [5.4, 1.1], [9.2, 2.8], [13.5, 1.4], [18.0, 2.9], [22.4, 1.2],
  [27.1, 2.5], [31.8, 1.0], [36.5, 2.7], [41.2, 1.3], [46.0, 2.8], [50.8, 1.1],
  [55.6, 2.6], [60.4, 1.4], [65.1, 2.9], [70.0, 1.2], [74.8, 2.7], [79.5, 1.3],
  [84.3, 2.8], [89.1, 1.1], [93.8, 2.5], [98.2, 1.8],
  // Right deckle edge (top -> bottom)
  [99.1, 8.2], [97.8, 15.0], [99.3, 22.4], [97.9, 30.2], [99.2, 38.0],
  [97.7, 46.5], [99.1, 54.8], [97.8, 63.2], [99.2, 71.5], [97.9, 79.8],
  [99.0, 88.2], [97.9, 96.8],
  // Bottom deckle edge (right -> left)
  [94.2, 98.4], [89.6, 97.1], [84.8, 98.9], [80.0, 97.3], [75.2, 98.7],
  [70.3, 97.2], [65.5, 98.8], [60.7, 97.4], [55.9, 98.9], [51.0, 97.1],
  [46.2, 98.7], [41.4, 97.3], [36.6, 98.8], [31.8, 97.2], [27.0, 98.6],
  [22.2, 97.4], [17.4, 98.9], [12.6, 97.2], [7.8, 98.6], [3.1, 97.4],
  // Left deckle edge (bottom -> top)
  [1.2, 91.5], [2.4, 83.2], [1.0, 75.0], [2.3, 66.5], [0.9, 58.0],
  [2.2, 49.5], [1.0, 41.0], [2.4, 32.5], [1.1, 24.0], [2.3, 15.5], [1.2, 8.0],
];

const DIAGONAL_SLASH_POINTS: [number, number][] = [
  [0, 12],
  [100, 0],
  [100, 88],
  [0, 100],
];

const CHEVRON_BAND_POINTS: [number, number][] = [
  [0, 8],
  [50, 0],
  [100, 8],
  [100, 92],
  [50, 100],
  [0, 92],
];

export function getImageClipPolygonPoints(
  clipMask?: CanvasLayer['clipMask'],
): [number, number][] | null {
  if (!clipMask || clipMask === 'none') return null;
  if (clipMask === 'torn-paper') return TORN_PAPER_POINTS;
  if (clipMask === 'diagonal-slash') return DIAGONAL_SLASH_POINTS;
  if (clipMask === 'chevron-band') return CHEVRON_BAND_POINTS;
  return null;
}

export function getImageClipPathCss(
  clipMask?: CanvasLayer['clipMask'],
): string | undefined {
  if (!clipMask || clipMask === 'none') return undefined;
  if (clipMask === 'arch') {
    return 'inset(0% round 50% 50% 0% 0%)';
  }
  const pts = getImageClipPolygonPoints(clipMask);
  if (!pts) return undefined;
  return `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`;
}

export function applyImageClipMaskToCanvas(
  ctx: CanvasRenderingContext2D,
  clipMask: CanvasLayer['clipMask'],
  w: number,
  h: number,
): boolean {
  if (!clipMask || clipMask === 'none') return false;
  if (clipMask === 'arch') {
    const r = Math.min(w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, r);
    ctx.arc(w / 2, r, r, Math.PI, 0, false);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.clip();
    return true;
  }
  const pts = getImageClipPolygonPoints(clipMask);
  if (!pts || pts.length < 3) return false;
  ctx.beginPath();
  ctx.moveTo((pts[0][0] / 100) * w, (pts[0][1] / 100) * h);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo((pts[i][0] / 100) * w, (pts[i][1] / 100) * h);
  }
  ctx.closePath();
  ctx.clip();
  return true;
}

