/**
 * Pure client-side Vector SVG QR Code & Code 39 Barcode Generator
 * Zero server dependencies, 100% COOP/COEP-safe.
 */
import QRCode from 'qrcode';

export type QrPayloadMode = 'url' | 'text' | 'wifi' | 'email';

export interface QrGenerateInput {
  mode: QrPayloadMode;
  value: string;
  wifiSsid?: string;
  wifiPassword?: string;
  wifiSecurity?: 'WPA' | 'WEP' | 'nopass';
  emailTo?: string;
  emailSubject?: string;
  emailBody?: string;
  fgColor: string;
  bgColor: string;
  transparentBg?: boolean;
}

export interface GeneratedVectorGraphic {
  svgString: string;
  dataUrl: string;
  width: number;
  height: number;
  label: string;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeWifiField(raw: string): string {
  return raw.replace(/([\\;,:"])/g, '\\$1');
}

export function buildQrPayloadString(input: QrGenerateInput): string {
  if (input.mode === 'wifi') {
    const sec = input.wifiSecurity || 'WPA';
    const ssid = escapeWifiField(input.wifiSsid?.trim() || 'Gleedwave-Studio');
    const pass = escapeWifiField(input.wifiPassword || '');
    return `WIFI:T:${sec};S:${ssid};P:${pass};;`;
  }
  if (input.mode === 'email') {
    const to = (input.emailTo || 'hello@gleedwave.ai').trim();
    const params = new URLSearchParams();
    if (input.emailSubject?.trim()) params.set('subject', input.emailSubject.trim());
    if (input.emailBody?.trim()) params.set('body', input.emailBody.trim());
    const qs = params.toString();
    return qs ? `mailto:${to}?${qs}` : `mailto:${to}`;
  }
  const v = input.value.trim();
  if (!v) return input.mode === 'url' ? 'https://studio.gleedwave.ai' : 'Gleedwave Studio';
  return v;
}

export function generateQrCodeSvg(input: QrGenerateInput): GeneratedVectorGraphic {
  const payload = buildQrPayloadString(input);
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const margin = 3;
  const total = size + margin * 2;

  const pathParts: string[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (data[y * size + x]) {
        pathParts.push(`M${x + margin} ${y + margin}h1v1h-1z`);
      }
    }
  }

  const fg = input.fgColor || '#0f172a';
  const bgRect = input.transparentBg
    ? ''
    : `<rect width="${total}" height="${total}" rx="2" fill="${escapeXml(input.bgColor || '#ffffff')}" />`;

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">${bgRect}<path d="${pathParts.join('')}" fill="${escapeXml(fg)}" /></svg>`;

  return {
    svgString,
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`,
    width: 512,
    height: 512,
    label: `QR Code (${input.mode.toUpperCase()})`,
  };
}

// Standard Code 39 bar/space width patterns (9 elements: bar, space, bar, ..., bar; n=1, w=3)
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

export function generateBarcodeSvg(
  rawValue: string,
  fgColor = '#0f172a',
  bgColor = '#ffffff',
  transparentBg = false,
): GeneratedVectorGraphic {
  const sanitized =
    rawValue
      .toUpperCase()
      .replace(/[^0-9A-Z\-. $/+%]/g, '')
      .trim()
      .slice(0, 28) || 'GLEEDWAVE-2026';

  const encoded = `*${sanitized}*`;
  const narrow = 3;
  const wide = 8;
  const quiet = 18;
  const barTop = 16;
  const barHeight = 112;

  let cursor = quiet;
  const rects: string[] = [];

  for (let i = 0; i < encoded.length; i += 1) {
    const ch = encoded[i];
    const pattern = CODE39_MAP[ch] || CODE39_MAP['-'];
    for (let j = 0; j < pattern.length; j += 1) {
      const w = pattern[j] === 'w' ? wide : narrow;
      if (j % 2 === 0) {
        rects.push(`<rect x="${cursor}" y="${barTop}" width="${w}" height="${barHeight}" />`);
      }
      cursor += w;
    }
    cursor += narrow; // inter-character gap
  }

  const totalW = Math.max(320, cursor + quiet);
  const totalH = 172;
  const bgRect = transparentBg
    ? ''
    : `<rect width="${totalW}" height="${totalH}" rx="10" fill="${escapeXml(bgColor)}" />`;

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">${bgRect}<g fill="${escapeXml(fgColor)}">${rects.join('')}</g><text x="${(totalW / 2).toFixed(1)}" y="${totalH - 14}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="700" letter-spacing="2.4" fill="${escapeXml(fgColor)}">${escapeXml(sanitized)}</text></svg>`;

  return {
    svgString,
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`,
    width: totalW,
    height: totalH,
    label: `Barcode (${sanitized})`,
  };
}
