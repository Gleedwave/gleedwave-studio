#!/usr/bin/env node
/**
 * Generates 20 crisp, high-contrast minimal SVG practice/tracing reference sheets
 * across 4 categories (5 per category) into `dist-board-practice/` along with
 * `dist-board-practice/catalog.json` and `public/board-practice/catalog.json`.
 *
 * Usage:
 *   node scripts/generate-board-practice.mjs           # generate SVGs + catalog.json
 *   node scripts/generate-board-practice.mjs --upload  # also upload to Cloudflare R2
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist-board-practice');
const SHEETS_DIR = path.join(OUT_DIR, 'sheets');
const CATALOG_PATH = path.join(OUT_DIR, 'catalog.json');
const PUBLIC_CATALOG_PATH = path.join(ROOT, 'public', 'board-practice', 'catalog.json');

const BUCKET = process.env.R2_BUCKET || 'gleedwave-studio';
const R2_PREFIX = 'board-practice';
const PUBLIC_R2_BASE =
  process.env.R2_PUBLIC_BASE || `https://templates.gleedwave.ai/${R2_PREFIX}`;

const SHOULD_UPLOAD = process.argv.includes('--upload');

const INK = '#1e293b';
const GUIDE = '#64748b';
const LIGHT_GUIDE = '#94a3b8';

function svgWrap(width, height, title, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" fill="none" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>
    .main { stroke: ${INK}; stroke-width: 2.5; fill: none; }
    .bold { stroke: ${INK}; stroke-width: 3.2; fill: none; }
    .thin { stroke: ${INK}; stroke-width: 1.6; fill: none; }
    .guide { stroke: ${GUIDE}; stroke-width: 1.3; stroke-dasharray: 7 6; fill: none; }
    .fine { stroke: ${LIGHT_GUIDE}; stroke-width: 1; stroke-dasharray: 4 5; fill: none; }
    .solid-guide { stroke: ${GUIDE}; stroke-width: 1.25; fill: none; }
    .dot { fill: ${INK}; stroke: none; }
    .label { fill: ${GUIDE}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 16px; font-weight: 600; letter-spacing: 0.04em; }
    .label-sm { fill: ${GUIDE}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 13px; font-weight: 500; }
  </style>
${body}
</svg>
`;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function range(n) {
  return Array.from({ length: n }, (_, i) => i);
}

// ============================================================================
// 1. BASICS (5)
// ============================================================================

function sheetGeometricShapes() {
  return svgWrap(1200, 900, 'Geometric Shapes', `
  <!-- Circle with crosshairs -->
  <g transform="translate(80, 90)">
    <rect x="0" y="0" width="280" height="280" class="fine"/>
    <line x1="140" y1="0" x2="140" y2="280" class="guide"/>
    <line x1="0" y1="140" x2="280" y2="140" class="guide"/>
    <circle cx="140" cy="140" r="126" class="bold"/>
    <circle cx="140" cy="140" r="4" class="dot"/>
    <text x="140" y="312" text-anchor="middle" class="label">CIRCLE</text>
  </g>

  <!-- Square with diagonals -->
  <g transform="translate(460, 90)">
    <rect x="14" y="14" width="252" height="252" class="bold"/>
    <line x1="14" y1="14" x2="266" y2="266" class="guide"/>
    <line x1="266" y1="14" x2="14" y2="266" class="guide"/>
    <line x1="140" y1="14" x2="140" y2="266" class="fine"/>
    <line x1="14" y1="140" x2="266" y2="140" class="fine"/>
    <text x="140" y="312" text-anchor="middle" class="label">SQUARE</text>
  </g>

  <!-- Equilateral Triangle -->
  <g transform="translate(840, 90)">
    <line x1="140" y1="14" x2="140" y2="266" class="guide"/>
    <line x1="24" y1="266" x2="256" y2="266" class="fine"/>
    <polygon points="140,22 256,262 24,262" class="bold"/>
    <circle cx="140" cy="182" r="3.5" class="dot"/>
    <text x="140" y="312" text-anchor="middle" class="label">TRIANGLE</text>
  </g>

  <!-- Cylinder -->
  <g transform="translate(210, 470)">
    <line x1="160" y1="10" x2="160" y2="330" class="guide"/>
    <line x1="40" y1="68" x2="280" y2="68" class="fine"/>
    <line x1="40" y1="286" x2="280" y2="286" class="fine"/>
    <ellipse cx="160" cy="68" rx="112" ry="38" class="bold"/>
    <line x1="48" y1="68" x2="48" y2="286" class="bold"/>
    <line x1="272" y1="68" x2="272" y2="286" class="bold"/>
    <path d="M48 286 A112 38 0 0 0 272 286" class="bold"/>
    <path d="M48 286 A112 38 0 0 1 272 286" class="guide"/>
    <text x="160" y="362" text-anchor="middle" class="label">CYLINDER</text>
  </g>

  <!-- Cone -->
  <g transform="translate(670, 470)">
    <line x1="160" y1="10" x2="160" y2="330" class="guide"/>
    <line x1="40" y1="286" x2="280" y2="286" class="fine"/>
    <line x1="160" y1="24" x2="48" y2="286" class="bold"/>
    <line x1="160" y1="24" x2="272" y2="286" class="bold"/>
    <path d="M48 286 A112 38 0 0 0 272 286" class="bold"/>
    <path d="M48 286 A112 38 0 0 1 272 286" class="guide"/>
    <circle cx="160" cy="24" r="4" class="dot"/>
    <text x="160" y="362" text-anchor="middle" class="label">CONE</text>
  </g>
`);
}

function sheetShadingSphereCube() {
  return svgWrap(1200, 900, 'Shading Sphere & Cube', `
  <!-- Light Source & Direction Arrow -->
  <g transform="translate(110, 70)">
    <circle cx="44" cy="44" r="24" class="main"/>
    <line x1="44" y1="6" x2="44" y2="14" class="thin"/>
    <line x1="44" y1="74" x2="44" y2="82" class="thin"/>
    <line x1="6" y1="44" x2="14" y2="44" class="thin"/>
    <line x1="74" y1="44" x2="82" y2="44" class="thin"/>
    <line x1="17" y1="17" x2="23" y2="23" class="thin"/>
    <line x1="65" y1="65" x2="71" y2="71" class="thin"/>
    <line x1="71" y1="17" x2="65" y2="23" class="thin"/>
    <line x1="23" y1="65" x2="17" y2="71" class="thin"/>
    <line x1="88" y1="72" x2="210" y2="148" class="bold"/>
    <polyline points="190,148 212,149 203,129" class="bold"/>
    <text x="108" y="48" class="label">LIGHT DIRECTION</text>
  </g>

  <!-- Sphere Value Zones -->
  <g transform="translate(100, 220)">
    <!-- Ground line -->
    <line x1="20" y1="470" x2="540" y2="470" class="fine"/>
    <!-- Cast Shadow -->
    <ellipse cx="360" cy="472" rx="168" ry="42" class="guide"/>
    <text x="415" y="544" text-anchor="middle" class="label-sm">CAST SHADOW</text>

    <!-- Main Sphere -->
    <circle cx="240" cy="290" r="180" class="bold"/>

    <!-- Highlight ellipse -->
    <ellipse cx="165" cy="205" rx="46" ry="30" transform="rotate(-28 165 205)" class="guide"/>
    <text x="165" y="210" text-anchor="middle" class="label-sm">HIGHLIGHT</text>

    <!-- Terminator / Core Shadow band -->
    <path d="M126 426 C188 370, 270 300, 386 186" class="guide"/>
    <path d="M170 456 C248 412, 336 334, 412 238" class="guide"/>
    <text x="292" y="346" text-anchor="middle" class="label-sm">CORE SHADOW</text>

    <!-- Reflected Light rim -->
    <path d="M236 456 C318 446, 390 384, 408 310" class="fine"/>
    <text x="342" y="424" text-anchor="middle" class="label-sm">REFLECTED</text>

    <text x="240" y="610" text-anchor="middle" class="label">SPHERE SHADING</text>
  </g>

  <!-- Cube Planar Shading -->
  <g transform="translate(680, 220)">
    <line x1="10" y1="470" x2="460" y2="470" class="fine"/>
    <!-- Cast shadow polygon -->
    <polygon points="220,470 365,388 455,442 330,516" class="guide"/>
    <text x="372" y="544" text-anchor="middle" class="label-sm">CAST SHADOW</text>

    <!-- Cube faces -->
    <!-- Top face (lightest) -->
    <polygon points="220,130 365,204 220,278 75,204" class="bold"/>
    <!-- Left face (midtone) -->
    <polygon points="75,204 220,278 220,470 75,388" class="bold"/>
    <!-- Right face (shadow) -->
    <polygon points="220,278 365,204 365,388 220,470" class="bold"/>

    <!-- Light hatching guides on shadow face -->
    ${range(7).map((i) => `<line x1="${234 + i * 18}" y1="${272 - i * 9}" x2="${234 + i * 18}" y2="${462 - i * 11}" class="fine"/>`).join('\n    ')}

    <text x="220" y="210" text-anchor="middle" class="label-sm">1. LIGHT</text>
    <text x="148" y="346" text-anchor="middle" class="label-sm">2. MID</text>
    <text x="292" y="346" text-anchor="middle" class="label-sm">3. DARK</text>

    <text x="220" y="610" text-anchor="middle" class="label">CUBE PLANES</text>
  </g>
`);
}

function sheetOnePointPerspective() {
  const vx = 600;
  const vy = 420;
  const outerRays = [
    [0, 0], [200, 0], [400, 0], [600, 0], [800, 0], [1000, 0], [1200, 0],
    [1200, 140], [1200, 280], [1200, 560], [1200, 720], [1200, 900],
    [1000, 900], [800, 900], [600, 900], [400, 900], [200, 900], [0, 900],
    [0, 720], [0, 560], [0, 280], [0, 140],
  ];
  const floorLines = [470, 525, 595, 685, 795];
  const ceilLines = [370, 315, 245, 155, 55];

  return svgWrap(1200, 900, '1-Point Perspective Grid', `
  <!-- Outer frame -->
  <rect x="40" y="40" width="1120" height="820" class="thin"/>

  <!-- Horizon Line -->
  <line x1="40" y1="${vy}" x2="1160" y2="${vy}" class="bold"/>
  <text x="58" y="${vy - 12}" class="label">HORIZON LINE</text>

  <!-- Receding rays -->
  ${outerRays.map(([x, y]) => `<line x1="${vx}" y1="${vy}" x2="${x}" y2="${y}" class="fine"/>`).join('\n  ')}

  <!-- Horizontal depth divisions -->
  ${floorLines.map((y) => `<line x1="40" y1="${y}" x2="1160" y2="${y}" class="guide"/>`).join('\n  ')}
  ${ceilLines.map((y) => `<line x1="40" y1="${y}" x2="1160" y2="${y}" class="fine"/>`).join('\n  ')}

  <!-- Sample 1-point corridor / room box -->
  <rect x="420" y="294" width="360" height="252" class="main"/>
  <line x1="420" y1="294" x2="160" y2="112" class="main"/>
  <line x1="780" y1="294" x2="1040" y2="112" class="main"/>
  <line x1="420" y1="546" x2="160" y2="728" class="main"/>
  <line x1="780" y1="546" x2="1040" y2="728" class="main"/>

  <!-- Vanishing Point -->
  <circle cx="${vx}" cy="${vy}" r="7" class="dot"/>
  <circle cx="${vx}" cy="${vy}" r="16" class="main"/>
  <text x="${vx}" y="${vy - 24}" text-anchor="middle" class="label">VP</text>
`);
}

function sheetTwoPointPerspective() {
  const lx = 90;
  const rx = 1110;
  const hy = 420;
  const targetsY = [60, 180, 300, 540, 680, 820];

  return svgWrap(1200, 900, '2-Point Perspective Grid', `
  <rect x="36" y="36" width="1128" height="828" class="thin"/>

  <!-- Horizon Line -->
  <line x1="36" y1="${hy}" x2="1164" y2="${hy}" class="bold"/>
  <text x="600" y="${hy - 14}" text-anchor="middle" class="label">HORIZON LINE</text>

  <!-- Rays from Left VP -->
  ${targetsY.map((y) => `<line x1="${lx}" y1="${hy}" x2="1164" y2="${y}" class="fine"/>`).join('\n  ')}
  <!-- Rays from Right VP -->
  ${targetsY.map((y) => `<line x1="${rx}" y1="${hy}" x2="36" y2="${y}" class="fine"/>`).join('\n  ')}

  <!-- Center Box (eye level) -->
  <g>
    <line x1="600" y1="270" x2="600" y2="570" class="bold"/>
    <line x1="430" y1="320" x2="430" y2="520" class="bold"/>
    <line x1="770" y1="320" x2="770" y2="520" class="bold"/>
    <line x1="600" y1="270" x2="430" y2="320" class="bold"/>
    <line x1="600" y1="570" x2="430" y2="520" class="bold"/>
    <line x1="600" y1="270" x2="770" y2="320" class="bold"/>
    <line x1="600" y1="570" x2="770" y2="520" class="bold"/>
  </g>

  <!-- Lower Left Box (below horizon) -->
  <g>
    <line x1="440" y1="610" x2="440" y2="760" class="main"/>
    <line x1="320" y1="556" x2="320" y2="686" class="main"/>
    <line x1="560" y1="566" x2="560" y2="700" class="main"/>
    <polygon points="440,610 320,556 446,522 560,566" class="main"/>
    <line x1="440" y1="760" x2="320" y2="686" class="main"/>
    <line x1="440" y1="760" x2="560" y2="700" class="main"/>
  </g>

  <!-- Upper Right Box (above horizon) -->
  <g>
    <line x1="780" y1="120" x2="780" y2="250" class="main"/>
    <line x1="665" y1="168" x2="665" y2="278" class="main"/>
    <line x1="890" y1="176" x2="890" y2="282" class="main"/>
    <polygon points="780,250 665,278 784,306 890,282" class="main"/>
    <line x1="780" y1="120" x2="665" y2="168" class="main"/>
    <line x1="780" y1="120" x2="890" y2="176" class="main"/>
  </g>

  <!-- Vanishing Points -->
  <circle cx="${lx}" cy="${hy}" r="7" class="dot"/>
  <circle cx="${lx}" cy="${hy}" r="15" class="main"/>
  <text x="${lx}" y="${hy - 24}" text-anchor="middle" class="label">VP L</text>

  <circle cx="${rx}" cy="${hy}" r="7" class="dot"/>
  <circle cx="${rx}" cy="${hy}" r="15" class="main"/>
  <text x="${rx}" y="${hy - 24}" text-anchor="middle" class="label">VP R</text>
`);
}

function sheetLineWeightHatching() {
  return svgWrap(1200, 900, 'Line-Weight & Hatching Drills', `
  <!-- Row 1: Parallel lines + pressure taper -->
  <g transform="translate(70, 60)">
    <text x="0" y="20" class="label">1. PARALLEL LINES &amp; PRESSURE TAPER</text>
    ${range(6).map((i) => {
      const y = 55 + i * 32;
      const w = (1 + i * 0.7).toFixed(1);
      return `<line x1="0" y1="${y}" x2="500" y2="${y}" stroke="${INK}" stroke-width="${w}"/>`;
    }).join('\n    ')}
    <g transform="translate(560, 0)">
      <text x="0" y="20" class="label">2. SMOOTH S-CURVES</text>
      ${range(4).map((i) => {
        const y = 65 + i * 48;
        return `<path d="M0 ${y} C120 ${y - 45}, 240 ${y + 45}, 360 ${y} S460 ${y - 30}, 500 ${y}" class="main"/>`;
      }).join('\n      ')}
    </g>
  </g>

  <!-- Row 2: Value scale hatching boxes -->
  <g transform="translate(70, 340)">
    <text x="0" y="20" class="label">3. HATCHING &amp; CROSS-HATCHING VALUE SCALE</text>
    ${range(5).map((box) => {
      const x = box * 216;
      const lines = [];
      const count = 5 + box * 3;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        lines.push(`<line x1="${x + t * 190}" y1="42" x2="${x + Math.max(0, t * 190 - 70)}" y2="212" class="thin"/>`);
      }
      if (box >= 2) {
        const c2 = 4 + (box - 2) * 3;
        for (let i = 0; i < c2; i++) {
          const t = (i + 0.5) / c2;
          lines.push(`<line x1="${x + t * 190}" y1="42" x2="${x + Math.min(190, t * 190 + 70)}" y2="212" class="thin"/>`);
        }
      }
      if (box >= 4) {
        for (let i = 1; i <= 7; i++) {
          lines.push(`<line x1="${x}" y1="${42 + i * 21}" x2="${x + 190}" y2="${42 + i * 21}" class="fine"/>`);
        }
      }
      return `<rect x="${x}" y="42" width="190" height="170" class="bold"/>
      ${lines.join('\n      ')}
      <text x="${x + 95}" y="238" text-anchor="middle" class="label-sm">${(box + 1) * 20}%</text>`;
    }).join('\n    ')}
  </g>

  <!-- Row 3: Ellipses & Contour Loops -->
  <g transform="translate(70, 640)">
    <text x="0" y="20" class="label">4. ELLIPSE DEGREE DRILL</text>
    <line x1="0" y1="130" x2="1060" y2="130" class="guide"/>
    ${[14, 28, 44, 62, 82].map((ry, idx) => {
      const cx = 100 + idx * 215;
      return `<line x1="${cx}" y1="40" x2="${cx}" y2="220" class="fine"/>
      <ellipse cx="${cx}" cy="130" rx="84" ry="${ry}" class="bold"/>`;
    }).join('\n    ')}
  </g>
`);
}

// ============================================================================
// 2. FACES & POSES (5)
// ============================================================================

function sheetHeadFront() {
  return svgWrap(800, 1000, 'Head Proportions — Front View', `
  <!-- Center Vertical Axis -->
  <line x1="400" y1="70" x2="400" y2="920" class="guide"/>

  <!-- Cranium Circle (Loomis) -->
  <circle cx="400" cy="390" r="240" class="main"/>
  <!-- Side planes cropped -->
  <line x1="196" y1="224" x2="196" y2="556" class="guide"/>
  <line x1="604" y1="224" x2="604" y2="556" class="guide"/>

  <!-- Jaw & Chin Construction -->
  <path d="M196 420 L206 600 C216 695, 295 790, 400 806 C505 790, 584 695, 594 600 L604 420" class="bold"/>
  <!-- Cranium top arc -->
  <path d="M196 420 C196 245, 286 150, 400 150 C514 150, 604 245, 604 420" class="bold"/>

  <!-- Ears -->
  <path d="M196 440 C162 444, 158 552, 198 584" class="main"/>
  <path d="M604 440 C638 444, 642 552, 602 584" class="main"/>

  <!-- Neck guides -->
  <path d="M294 748 L280 900" class="main"/>
  <path d="M506 748 L520 900" class="main"/>

  <!-- Horizontal Thirds Guides -->
  <line x1="110" y1="264" x2="690" y2="264" class="guide"/>
  <text x="698" y="269" class="label-sm">HAIRLINE</text>

  <line x1="110" y1="436" x2="690" y2="436" class="guide"/>
  <text x="698" y="441" class="label-sm">BROW</text>

  <line x1="110" y1="484" x2="690" y2="484" class="fine"/>
  <text x="698" y="489" class="label-sm">EYES</text>

  <line x1="110" y1="606" x2="690" y2="606" class="guide"/>
  <text x="698" y="611" class="label-sm">NOSE</text>

  <line x1="110" y1="678" x2="690" y2="678" class="fine"/>
  <text x="698" y="683" class="label-sm">MOUTH</text>

  <line x1="110" y1="806" x2="690" y2="806" class="guide"/>
  <text x="698" y="811" class="label-sm">CHIN</text>

  <!-- Minimal Feature Placement Marks -->
  <path d="M258 438 Q305 422 356 436" class="thin"/>
  <path d="M444 436 Q495 422 542 438" class="thin"/>
  <ellipse cx="308" cy="484" rx="44" ry="18" class="thin"/>
  <ellipse cx="492" cy="484" rx="44" ry="18" class="thin"/>
  <path d="M372 602 Q400 618 428 602" class="thin"/>
  <path d="M332 678 Q400 690 468 678" class="thin"/>
`);
}

function sheetHeadThreeQuarter() {
  return svgWrap(800, 1000, 'Head Proportions — 3/4 View', `
  <!-- Cranium Sphere -->
  <circle cx="420" cy="390" r="236" class="main"/>

  <!-- Side Plane Oval (Loomis ear plane) -->
  <ellipse cx="520" cy="408" rx="112" ry="156" transform="rotate(-8 520 408)" class="guide"/>
  <line x1="520" y1="252" x2="520" y2="564" class="fine"/>
  <line x1="408" y1="408" x2="632" y2="408" class="fine"/>

  <!-- Curved Vertical Centerline -->
  <path d="M360 156 C265 270, 240 480, 286 804" class="guide"/>

  <!-- Horizontal Wrap Guides -->
  <path d="M196 270 Q340 248 532 290" class="fine"/>
  <path d="M180 434 Q326 420 532 456" class="guide"/>
  <path d="M186 482 Q326 472 480 496" class="fine"/>
  <path d="M198 602 Q314 600 448 614" class="guide"/>
  <path d="M214 676 Q312 676 416 686" class="fine"/>

  <!-- Head Contour & Jawline -->
  <path d="M236 240 C306 146, 486 132, 594 226 C672 294, 672 440, 622 556 C590 632, 514 704, 444 748 C372 794, 308 814, 274 794 C240 774, 218 710, 206 626 C198 570, 184 522, 194 468 C202 426, 200 290, 236 240 Z" class="bold"/>

  <!-- Ear at back-bottom quadrant of side plane -->
  <path d="M518 446 C552 434, 578 468, 566 534 C558 578, 526 594, 504 576" class="main"/>

  <!-- Neck & Sternocleidomastoid guide -->
  <path d="M358 784 L366 910" class="main"/>
  <path d="M576 588 L592 910" class="main"/>
  <line x1="538" y1="584" x2="412" y2="900" class="fine"/>

  <!-- Labels -->
  <text x="86" y="438" class="label-sm">BROW</text>
  <text x="86" y="606" class="label-sm">NOSE</text>
  <text x="86" y="802" class="label-sm">CHIN</text>
  <text x="530" y="232" class="label-sm">SIDE PLANE</text>
`);
}

function sheetEyesNoseMouth() {
  return svgWrap(1200, 900, 'Eyes, Nose & Mouth Studies', `
  <!-- EYE STUDY (Top Left) -->
  <g transform="translate(80, 70)">
    <text x="0" y="20" class="label">EYES — ALMOND &amp; EYELID FOLD</text>
    <line x1="20" y1="185" x2="460" y2="185" class="guide"/>
    <circle cx="240" cy="185" r="95" class="fine"/>
    <!-- Upper & lower lids -->
    <path d="M70 192 C135 110, 325 102, 412 182" class="bold"/>
    <path d="M70 192 C152 246, 322 244, 412 182" class="bold"/>
    <!-- Crease -->
    <path d="M88 156 C158 84, 322 80, 404 148" class="thin"/>
    <!-- Iris & Pupil -->
    <circle cx="240" cy="176" r="46" class="main"/>
    <circle cx="240" cy="176" r="18" class="bold"/>
    <circle cx="222" cy="160" r="8" class="thin"/>
    <!-- Brow -->
    <path d="M50 112 C150 56, 315 58, 434 104" class="main"/>
  </g>

  <!-- 3/4 EYE STUDY (Top Right) -->
  <g transform="translate(650, 70)">
    <text x="0" y="20" class="label">EYE — 3/4 PERSPECTIVE</text>
    <line x1="20" y1="185" x2="440" y2="185" class="guide"/>
    <circle cx="220" cy="185" r="88" class="fine"/>
    <path d="M98 188 C154 114, 286 112, 354 176" class="bold"/>
    <path d="M98 188 C166 238, 286 236, 354 176" class="bold"/>
    <path d="M112 152 C170 92, 282 94, 346 146" class="thin"/>
    <ellipse cx="212" cy="176" rx="34" ry="44" class="main"/>
    <ellipse cx="212" cy="176" rx="13" ry="17" class="bold"/>
  </g>

  <!-- NOSE STUDY (Bottom Left) -->
  <g transform="translate(80, 460)">
    <text x="0" y="20" class="label">NOSE — WEDGE &amp; BALL BLOCK-IN</text>
    <line x1="240" y1="54" x2="240" y2="355" class="guide"/>
    <!-- Keystone & bridge -->
    <polygon points="204,70 276,70 264,132 216,132" class="guide"/>
    <line x1="216" y1="132" x2="196" y2="262" class="main"/>
    <line x1="264" y1="132" x2="284" y2="262" class="main"/>
    <!-- Tip & wings -->
    <circle cx="240" cy="264" r="46" class="guide"/>
    <circle cx="182" cy="282" r="28" class="fine"/>
    <circle cx="298" cy="282" r="28" class="fine"/>
    <!-- Final contour -->
    <path d="M158 286 C158 258, 184 246, 200 264 C214 294, 266 294, 280 264 C296 246, 322 258, 322 286 C322 308, 294 316, 276 306 C258 320, 222 320, 204 306 C186 316, 158 308, 158 286" class="bold"/>
    <!-- Nostrils -->
    <path d="M180 296 Q198 284 214 298" class="main"/>
    <path d="M266 298 Q282 284 300 296" class="main"/>
  </g>

  <!-- MOUTH STUDY (Bottom Right) -->
  <g transform="translate(650, 460)">
    <text x="0" y="20" class="label">MOUTH — 3-PILLOW VOLUME</text>
    <line x1="20" y1="210" x2="460" y2="210" class="guide"/>
    <line x1="240" y1="86" x2="240" y2="330" class="guide"/>
    <!-- Construction circles -->
    <circle cx="240" cy="186" r="26" class="fine"/>
    <circle cx="192" cy="236" r="34" class="fine"/>
    <circle cx="288" cy="236" r="34" class="fine"/>
    <!-- Center lip line -->
    <path d="M74 212 C134 210, 198 202, 240 214 C282 202, 346 210, 406 212" class="bold"/>
    <!-- Upper lip (Cupid's bow) -->
    <path d="M74 212 C134 176, 192 146, 218 156 C230 162, 240 168, 240 168 C240 168, 250 162, 262 156 C288 146, 346 176, 406 212" class="bold"/>
    <!-- Lower lip -->
    <path d="M96 220 C148 278, 206 286, 240 286 C274 286, 332 278, 384 220" class="bold"/>
  </g>
`);
}

function sheetBasicHandPoses() {
  return svgWrap(1200, 900, 'Basic Hand Poses', `
  <!-- 1. Open Palm -->
  <g transform="translate(70, 90)">
    <text x="150" y="20" text-anchor="middle" class="label">1. OPEN PALM</text>
    <!-- Palm pentagon block-in -->
    <polygon points="88,430 222,430 242,276 155,256 74,296" class="guide"/>
    <path d="M96 540 L96 430 L68 356 C56 322, 46 290, 26 274 C12 262, 22 240, 42 246 C64 252, 82 288, 92 316 L86 156 C86 134, 114 134, 116 156 L124 276 L134 114 C136 90, 166 90, 168 114 L168 270 L182 128 C186 106, 214 108, 214 130 L204 282 L226 174 C232 152, 258 158, 254 180 L236 334 C234 384, 224 416, 216 430 L216 540" class="bold"/>
    <!-- Knuckle arc -->
    <path d="M84 276 Q160 250 238 286" class="fine"/>
    <!-- Joint circles -->
    <circle cx="102" cy="212" r="7" class="fine"/>
    <circle cx="151" cy="184" r="7" class="fine"/>
    <circle cx="196" cy="196" r="7" class="fine"/>
    <circle cx="238" cy="236" r="7" class="fine"/>
  </g>

  <!-- 2. Pointing Hand -->
  <g transform="translate(450, 90)">
    <text x="150" y="20" text-anchor="middle" class="label">2. POINTING</text>
    <rect x="86" y="280" width="142" height="162" rx="22" class="guide"/>
    <!-- Extended index finger -->
    <path d="M104 286 L104 104 C104 82, 138 82, 138 104 L138 284" class="bold"/>
    <line x1="104" y1="162" x2="138" y2="162" class="fine"/>
    <line x1="104" y1="220" x2="138" y2="220" class="fine"/>
    <!-- Curled fingers -->
    <rect x="142" y="274" width="32" height="84" rx="14" class="bold"/>
    <rect x="174" y="282" width="30" height="78" rx="14" class="bold"/>
    <rect x="204" y="294" width="26" height="68" rx="12" class="bold"/>
    <!-- Thumb crossing -->
    <path d="M86 356 C70 318, 86 286, 136 292 C164 296, 174 328, 144 338 L106 346" class="bold"/>
    <!-- Wrist & palm contour -->
    <path d="M92 540 L92 436 C78 408, 76 376, 86 356" class="bold"/>
    <path d="M230 344 C236 394, 224 426, 214 442 L214 540" class="bold"/>
  </g>

  <!-- 3. Relaxed Grip -->
  <g transform="translate(830, 90)">
    <text x="150" y="20" text-anchor="middle" class="label">3. RELAXED GRIP</text>
    <!-- Imaginary cylinder held -->
    <ellipse cx="145" cy="316" rx="44" ry="86" class="fine"/>
    <!-- Back of hand & wrist -->
    <path d="M120 540 L124 436 C90 404, 72 344, 86 286 C98 236, 146 212, 200 226" class="bold"/>
    <path d="M226 540 L236 426 C258 380, 260 302, 232 248" class="bold"/>
    <!-- Curled finger tubes -->
    <path d="M144 224 C210 218, 246 244, 234 276 C224 300, 174 294, 152 284" class="bold"/>
    <path d="M150 284 C214 278, 250 304, 238 336 C228 360, 176 354, 154 344" class="bold"/>
    <path d="M152 344 C212 338, 244 362, 232 392 C222 414, 174 406, 154 398" class="bold"/>
    <!-- Thumb opposing -->
    <path d="M98 378 C98 332, 128 310, 168 320 C190 326, 188 356, 162 362 L126 368" class="bold"/>
  </g>

  <!-- Proportion Reference Bar -->
  <g transform="translate(110, 720)">
    <line x1="0" y1="60" x2="980" y2="60" class="guide"/>
    <text x="490" y="34" text-anchor="middle" class="label">PALM LENGTH ≈ MIDDLE FINGER LENGTH (1 : 1 RATIO)</text>
    <line x1="250" y1="48" x2="250" y2="72" class="main"/>
    <line x1="490" y1="48" x2="490" y2="72" class="main"/>
    <line x1="730" y1="48" x2="730" y2="72" class="main"/>
    <text x="370" y="92" text-anchor="middle" class="label-sm">PALM</text>
    <text x="610" y="92" text-anchor="middle" class="label-sm">MIDDLE FINGER</text>
  </g>
`);
}

function sheetStandingFigure() {
  const top = 70;
  const headH = 104;
  const labels = [
    '0 — CROWN',
    '1 — CHIN',
    '2 — CHEST',
    '3 — WAIST',
    '4 — PELVIS (MID)',
    '5 — MID-THIGH',
    '6 — KNEES',
    '7 — MID-CALF',
    '8 — GROUND',
  ];

  return svgWrap(800, 1000, 'Standing Figure Mannequin', `
  <!-- 8-Head Horizontal Proportion Grid -->
  ${labels.map((label, i) => {
    const y = top + i * headH;
    return `<line x1="70" y1="${y}" x2="730" y2="${y}" class="${i === 0 || i === 4 || i === 8 ? 'guide' : 'fine'}"/>
    <text x="74" y="${y - 6}" class="label-sm">${label}</text>`;
  }).join('\n  ')}

  <!-- Plumb Center Line -->
  <line x1="420" y1="50" x2="420" y2="930" class="guide"/>

  <!-- Head -->
  <ellipse cx="420" cy="${top + 52}" rx="38" ry="50" class="bold"/>
  <!-- Neck -->
  <line x1="406" y1="${top + 100}" x2="406" y2="${top + 132}" class="main"/>
  <line x1="434" y1="${top + 100}" x2="434" y2="${top + 132}" class="main"/>

  <!-- Ribcage Box -->
  <polygon points="342,${top + 134} 498,${top + 134} 478,${top + 292} 362,${top + 292}" class="bold"/>
  <!-- Waist -->
  <line x1="368" y1="${top + 292}" x2="374" y2="${top + 334}" class="main"/>
  <line x1="472" y1="${top + 292}" x2="466" y2="${top + 334}" class="main"/>
  <!-- Pelvis Box -->
  <polygon points="356,${top + 334} 484,${top + 334} 476,${top + 422} 420,${top + 436} 364,${top + 422}" class="bold"/>

  <!-- Shoulder Joints -->
  <circle cx="326" cy="${top + 148}" r="16" class="main"/>
  <circle cx="514" cy="${top + 148}" r="16" class="main"/>

  <!-- Left Arm -->
  <line x1="322" y1="${top + 164}" x2="306" y2="${top + 306}" class="bold"/>
  <circle cx="304" cy="${top + 314}" r="12" class="main"/>
  <line x1="302" y1="${top + 326}" x2="294" y2="${top + 436}" class="bold"/>
  <ellipse cx="292" cy="${top + 468}" rx="14" ry="30" class="main"/>

  <!-- Right Arm -->
  <line x1="518" y1="${top + 164}" x2="534" y2="${top + 306}" class="bold"/>
  <circle cx="536" cy="${top + 314}" r="12" class="main"/>
  <line x1="538" y1="${top + 326}" x2="546" y2="${top + 436}" class="bold"/>
  <ellipse cx="548" cy="${top + 468}" rx="14" ry="30" class="main"/>

  <!-- Hip Joints -->
  <circle cx="384" cy="${top + 416}" r="16" class="main"/>
  <circle cx="456" cy="${top + 416}" r="16" class="main"/>

  <!-- Left Leg -->
  <path d="M366 ${top + 428} L374 ${top + 608} L398 ${top + 608} L404 ${top + 428}" class="bold"/>
  <circle cx="386" cy="${top + 622}" r="15" class="main"/>
  <path d="M372 ${top + 636} L378 ${top + 798} L396 ${top + 798} L400 ${top + 636}" class="bold"/>
  <polygon points="374,${top + 802} 398,${top + 802} 404,${top + 832} 364,${top + 832}" class="bold"/>

  <!-- Right Leg -->
  <path d="M436 ${top + 428} L442 ${top + 608} L466 ${top + 608} L474 ${top + 428}" class="bold"/>
  <circle cx="454" cy="${top + 622}" r="15" class="main"/>
  <path d="M440 ${top + 636} L444 ${top + 798} L462 ${top + 798} L468 ${top + 636}" class="bold"/>
  <polygon points="442,${top + 802} 466,${top + 802} 476,${top + 832} 436,${top + 832}" class="bold"/>
`);
}

// ============================================================================
// 3. OBJECTS (5)
// ============================================================================

function sheetCoffeeMug() {
  return svgWrap(1200, 900, 'Coffee Mug', `
  <!-- Construction centerlines -->
  <line x1="540" y1="80" x2="540" y2="820" class="guide"/>
  <line x1="250" y1="220" x2="830" y2="220" class="fine"/>
  <line x1="250" y1="690" x2="830" y2="690" class="fine"/>

  <!-- Outer rim ellipse -->
  <ellipse cx="540" cy="220" rx="220" ry="68" class="bold"/>
  <!-- Inner rim ellipse -->
  <ellipse cx="540" cy="220" rx="196" ry="54" class="thin"/>
  <!-- Coffee surface arc -->
  <path d="M358 242 A186 44 0 0 0 722 242" class="guide"/>

  <!-- Cylinder walls -->
  <line x1="320" y1="220" x2="334" y2="690" class="bold"/>
  <line x1="760" y1="220" x2="746" y2="690" class="bold"/>

  <!-- Bottom ellipse -->
  <path d="M334 690 A206 64 0 0 0 746 690" class="bold"/>
  <path d="M334 690 A206 64 0 0 1 746 690" class="guide"/>

  <!-- Handle construction box -->
  <rect x="756" y="300" width="166" height="270" rx="40" class="fine"/>
  <!-- Handle outer & inner C-curve -->
  <path d="M758 310 C896 296, 944 374, 926 456 C912 524, 856 574, 750 568" class="bold"/>
  <path d="M756 356 C856 346, 888 394, 876 452 C866 498, 824 530, 752 524" class="bold"/>

  <!-- Ground shadow ellipse -->
  <ellipse cx="540" cy="730" rx="250" ry="52" class="fine"/>

  <!-- Steam guide curves -->
  <path d="M470 144 C452 108, 492 92, 476 58" class="guide"/>
  <path d="M540 132 C522 94, 562 78, 546 44" class="guide"/>
  <path d="M610 144 C592 108, 632 92, 616 58" class="guide"/>
`);
}

function sheetSneaker() {
  return svgWrap(1200, 900, 'Sneaker', `
  <!-- Proportion grid -->
  <rect x="130" y="210" width="940" height="470" class="fine"/>
  <line x1="130" y1="590" x2="1070" y2="590" class="guide"/>
  <line x1="480" y1="210" x2="480" y2="680" class="fine"/>
  <line x1="760" y1="210" x2="760" y2="680" class="fine"/>

  <!-- Midsole & Outsole -->
  <path d="M162 612 C164 654, 210 676, 300 676 L880 676 C996 676, 1054 646, 1054 606 C1054 584, 1030 572, 992 570 L204 574 C172 574, 160 590, 162 612 Z" class="bold"/>
  <path d="M174 636 L1026 632" class="thin"/>

  <!-- Upper Silhouette -->
  <path d="M188 574 C174 510, 186 382, 232 294 C248 264, 276 266, 294 294 C334 358, 412 362, 460 302 C486 270, 514 252, 540 264 C562 274, 576 318, 614 366 C668 434, 756 456, 868 474 C968 490, 1036 522, 1038 572" class="bold"/>

  <!-- Ankle Collar & Tongue -->
  <path d="M236 318 C274 378, 392 384, 468 320" class="main"/>
  <path d="M474 282 C504 230, 558 228, 576 278" class="main"/>

  <!-- Toe Cap & Heel Counter -->
  <path d="M840 572 C858 518, 916 490, 996 508" class="main"/>
  <path d="M202 574 C236 516, 292 478, 358 476 C378 476, 396 516, 404 574" class="main"/>

  <!-- Eyestay & Laces -->
  <path d="M518 286 L732 456" class="guide"/>
  <line x1="548" y1="308" x2="588" y2="294" class="bold"/>
  <line x1="582" y1="336" x2="622" y2="322" class="bold"/>
  <line x1="618" y1="364" x2="658" y2="352" class="bold"/>
  <line x1="654" y1="392" x2="696" y2="380" class="bold"/>
  <line x1="690" y1="420" x2="732" y2="410" class="bold"/>

  <!-- Side Panel Accent -->
  <path d="M424 514 C512 522, 628 496, 728 456" class="main"/>
  <path d="M446 544 C538 548, 650 518, 756 476" class="thin"/>

  <text x="600" y="742" text-anchor="middle" class="label">SIDE-PROFILE BLOCK-IN + SOLE CURVE</text>
`);
}

function sheetHouseplant() {
  return svgWrap(1200, 900, 'Houseplant & Leaves', `
  <!-- Center axis -->
  <line x1="600" y1="70" x2="600" y2="835" class="guide"/>

  <!-- Ceramic Pot -->
  <ellipse cx="600" cy="570" rx="164" ry="38" class="bold"/>
  <ellipse cx="600" cy="570" rx="142" ry="28" class="thin"/>
  <path d="M436 570 L470 796 C474 824, 530 842, 600 842 C670 842, 726 824, 730 796 L764 570" class="bold"/>
  <path d="M448 624 A154 34 0 0 0 752 624" class="thin"/>

  <!-- Stems -->
  <path d="M582 576 C552 460, 480 390, 392 316" class="bold"/>
  <path d="M600 578 C600 436, 594 314, 604 198" class="bold"/>
  <path d="M620 576 C656 462, 736 392, 824 334" class="bold"/>
  <path d="M566 580 C524 500, 444 476, 360 472" class="main"/>
  <path d="M636 580 C684 502, 760 478, 846 476" class="main"/>

  <!-- Center Large Monstera Leaf -->
  <g transform="translate(604, 212)">
    <path d="M0 -126 C88 -114, 134 -42, 118 46 C106 106, 48 134, 0 110 C-48 134, -106 106, -118 46 C-134 -42, -88 -114, 0 -126 Z" class="bold"/>
    <line x1="0" y1="-112" x2="0" y2="112" class="thin"/>
    <!-- Fenestration cuts -->
    <path d="M114 -14 C72 -10, 56 6, 98 16" class="main"/>
    <path d="M104 48 C64 44, 52 60, 86 72" class="main"/>
    <path d="M-114 -14 C-72 -10, -56 6, -98 16" class="main"/>
    <path d="M-104 48 C-64 44, -52 60, -86 72" class="main"/>
  </g>

  <!-- Left Monstera Leaf -->
  <g transform="translate(362, 304) rotate(-32)">
    <path d="M0 -106 C74 -96, 112 -34, 98 38 C88 88, 40 112, 0 92 C-40 112, -88 88, -98 38 C-112 -34, -74 -96, 0 -106 Z" class="bold"/>
    <line x1="0" y1="-94" x2="0" y2="92" class="thin"/>
    <path d="M94 -8 C58 -6, 48 8, 82 16" class="main"/>
    <path d="M-94 -8 C-58 -6, -48 8, -82 16" class="main"/>
  </g>

  <!-- Right Monstera Leaf -->
  <g transform="translate(848, 326) rotate(34)">
    <path d="M0 -104 C72 -94, 110 -32, 96 36 C86 86, 38 110, 0 90 C-38 110, -86 86, -96 36 C-110 -32, -72 -94, 0 -104 Z" class="bold"/>
    <line x1="0" y1="-92" x2="0" y2="90" class="thin"/>
    <path d="M92 -8 C56 -6, 46 8, 80 16" class="main"/>
    <path d="M-92 -8 C-56 -6, -46 8, -80 16" class="main"/>
  </g>

  <!-- Lower Accent Leaves -->
  <path d="M360 472 C296 420, 232 456, 250 518 C272 562, 344 530, 360 472 Z" class="main"/>
  <path d="M846 476 C910 424, 974 460, 956 522 C934 566, 862 534, 846 476 Z" class="main"/>
`);
}

function sheetSimpleCabin() {
  return svgWrap(1200, 900, 'Simple Cabin / House', `
  <!-- Isometric / Perspective Construction Guides -->
  <line x1="90" y1="680" x2="1110" y2="680" class="fine"/>
  <line x1="520" y1="140" x2="520" y2="790" class="guide"/>

  <!-- Ground footprint -->
  <polygon points="220,636 520,760 980,624 680,520" class="fine"/>

  <!-- Front Gable Wall -->
  <polygon points="240,636 520,750 520,450 380,270 240,400" class="bold"/>

  <!-- Right Side Wall -->
  <polygon points="520,750 940,622 940,368 520,450" class="bold"/>

  <!-- Roof Planes -->
  <polygon points="380,248 806,204 970,368 520,464" class="bold"/>
  <polyline points="212,412 380,248 520,464" class="bold"/>

  <!-- Chimney -->
  <polygon points="690,230 756,222 756,136 690,142" class="main"/>
  <polygon points="756,222 794,234 794,148 756,136" class="main"/>
  <polygon points="690,142 756,136 794,148 728,154" class="main"/>

  <!-- Front Door -->
  <polygon points="342,678 418,708 418,546 342,516" class="main"/>
  <circle cx="404" cy="624" r="4" class="dot"/>

  <!-- Front Gable Round Window -->
  <circle cx="380" cy="390" r="32" class="main"/>
  <line x1="380" y1="358" x2="380" y2="422" class="thin"/>
  <line x1="348" y1="390" x2="412" y2="390" class="thin"/>

  <!-- Side Windows -->
  <g>
    <polygon points="596,596 698,568 698,468 596,492" class="main"/>
    <line x1="647" y1="480" x2="647" y2="582" class="thin"/>
    <line x1="596" y1="544" x2="698" y2="518" class="thin"/>

    <polygon points="762,550 860,524 860,428 762,452" class="main"/>
    <line x1="811" y1="440" x2="811" y2="537" class="thin"/>
    <line x1="762" y1="501" x2="860" y2="476" class="thin"/>
  </g>

  <!-- Roof Shingle Guide Lines -->
  <line x1="436" y1="322" x2="860" y2="262" class="fine"/>
  <line x1="482" y1="392" x2="914" y2="318" class="fine"/>

  <!-- Front Path -->
  <path d="M342 678 C316 742, 260 778, 190 818" class="guide"/>
  <path d="M418 708 C390 768, 342 802, 286 838" class="guide"/>
`);
}

function sheetCameraHeadphones() {
  return svgWrap(1200, 900, 'Classic Camera / Headphones', `
  <!-- Left: Classic Rangefinder Camera -->
  <g transform="translate(70, 150)">
    <text x="270" y="20" text-anchor="middle" class="label">CLASSIC CAMERA</text>
    <line x1="270" y1="60" x2="270" y2="560" class="guide"/>
    <line x1="20" y1="336" x2="520" y2="336" class="guide"/>

    <!-- Top dials & prism -->
    <rect x="86" y="128" width="64" height="32" rx="6" class="main"/>
    <polygon points="184,160 214,104 326,104 356,160" class="bold"/>
    <rect x="386" y="122" width="54" height="38" rx="6" class="main"/>
    <rect x="448" y="138" width="28" height="22" rx="4" class="main"/>

    <!-- Camera body -->
    <rect x="40" y="160" width="460" height="330" rx="26" class="bold"/>
    <line x1="40" y1="226" x2="500" y2="226" class="main"/>
    <!-- Viewfinder window -->
    <rect x="372" y="178" width="84" height="34" rx="6" class="main"/>
    <circle cx="104" cy="195" r="14" class="thin"/>

    <!-- Lens rings -->
    <circle cx="270" cy="346" r="120" class="bold"/>
    <circle cx="270" cy="346" r="96" class="main"/>
    <circle cx="270" cy="346" r="64" class="main"/>
    <circle cx="270" cy="346" r="34" class="thin"/>
    <path d="M236 314 A48 48 0 0 1 286 300" class="thin"/>
  </g>

  <!-- Right: Studio Headphones -->
  <g transform="translate(650, 150)">
    <text x="240" y="20" text-anchor="middle" class="label">STUDIO HEADPHONES</text>
    <line x1="240" y1="60" x2="240" y2="560" class="guide"/>
    <line x1="40" y1="404" x2="440" y2="404" class="guide"/>

    <!-- Headband outer & inner arcs -->
    <path d="M68 352 C68 156, 144 96, 240 96 C336 96, 412 156, 412 352" class="bold"/>
    <path d="M102 352 C102 184, 162 132, 240 132 C318 132, 378 184, 378 352" class="bold"/>
    <!-- Cushion stitching -->
    <path d="M146 154 C196 138, 284 138, 334 154" class="guide"/>

    <!-- Left Earcup -->
    <rect x="44" y="324" width="54" height="162" rx="22" class="bold"/>
    <rect x="98" y="310" width="46" height="190" rx="22" class="bold"/>
    <line x1="70" y1="354" x2="70" y2="456" class="thin"/>

    <!-- Right Earcup -->
    <rect x="382" y="324" width="54" height="162" rx="22" class="bold"/>
    <rect x="336" y="310" width="46" height="190" rx="22" class="bold"/>
    <line x1="410" y1="354" x2="410" y2="456" class="thin"/>

    <!-- Cable -->
    <path d="M74 486 C74 548, 124 556, 142 586" class="main"/>
  </g>
`);
}

// ============================================================================
// 4. UI FRAMES (5)
// ============================================================================

function sheetMobilePhoneFrame() {
  const cols = 4;
  const colW = 86;
  const gap = 16;
  const startX = 204;

  return svgWrap(800, 1000, 'Blank Mobile Phone Frame', `
  <!-- Outer Device Bezel -->
  <rect x="172" y="44" width="456" height="912" rx="68" class="bold"/>
  <!-- Inner Screen Bezel -->
  <rect x="190" y="62" width="420" height="876" rx="52" class="main"/>

  <!-- Side Hardware Buttons -->
  <line x1="168" y1="196" x2="168" y2="236" class="bold"/>
  <line x1="168" y1="264" x2="168" y2="328" class="bold"/>
  <line x1="168" y1="346" x2="168" y2="410" class="bold"/>
  <line x1="632" y1="286" x2="632" y2="380" class="bold"/>

  <!-- Dynamic Island -->
  <rect x="334" y="80" width="132" height="32" rx="16" class="main"/>
  <circle cx="442" cy="96" r="6" class="thin"/>

  <!-- Safe Area Guides (Top & Bottom) -->
  <line x1="190" y1="130" x2="610" y2="130" class="guide"/>
  <line x1="190" y1="888" x2="610" y2="888" class="guide"/>
  <text x="626" y="134" class="label-sm">SAFE TOP</text>
  <text x="626" y="892" class="label-sm">SAFE BTM</text>

  <!-- 4-Column Layout Grid -->
  ${range(cols).map((c) => {
    const x = startX + c * (colW + gap);
    return `<rect x="${x}" y="142" width="${colW}" height="734" class="fine"/>`;
  }).join('\n  ')}

  <!-- Home Indicator -->
  <rect x="330" y="914" width="140" height="6" rx="3" class="main"/>
`);
}

function sheetTabletFrame() {
  return svgWrap(1200, 900, 'Blank Tablet Frame', `
  <!-- Landscape Tablet Outer Frame -->
  <rect x="70" y="84" width="1060" height="732" rx="44" class="bold"/>
  <!-- Inner Display -->
  <rect x="104" y="116" width="992" height="668" rx="22" class="main"/>

  <!-- Front Camera Dot -->
  <circle cx="600" cy="100" r="5" class="dot"/>

  <!-- 8-Column Grid -->
  ${range(8).map((c) => {
    const x = 132 + c * 118;
    return `<rect x="${x}" y="144" width="102" height="608" class="fine"/>`;
  }).join('\n  ')}

  <!-- Portrait Safe Crop Guide Overlay -->
  <rect x="340" y="116" width="520" height="668" class="guide"/>
  <text x="600" y="138" text-anchor="middle" class="label-sm">PORTRAIT CENTER GUIDE</text>

  <!-- Home Bar -->
  <rect x="500" y="766" width="200" height="6" rx="3" class="main"/>

  <text x="600" y="856" text-anchor="middle" class="label">TABLET FRAME — LANDSCAPE &amp; PORTRAIT GUIDES</text>
`);
}

function sheetDesktopBrowserFrame() {
  const cols = 12;
  const colW = 74;
  const gap = 14;
  const startX = 76;

  return svgWrap(1200, 900, 'Desktop Browser Frame', `
  <!-- Browser Window -->
  <rect x="44" y="48" width="1112" height="804" rx="16" class="bold"/>

  <!-- Top Chrome Bar -->
  <line x1="44" y1="112" x2="1156" y2="112" class="main"/>
  <!-- Traffic lights -->
  <circle cx="76" cy="80" r="7" class="main"/>
  <circle cx="102" cy="80" r="7" class="main"/>
  <circle cx="128" cy="80" r="7" class="main"/>

  <!-- Nav arrows -->
  <polyline points="172,72 162,80 172,88" class="thin"/>
  <polyline points="194,72 204,80 194,88" class="thin"/>

  <!-- URL Bar -->
  <rect x="236" y="64" width="728" height="32" rx="16" class="main"/>
  <text x="260" y="85" class="label-sm">https://app.example.com</text>

  <!-- Toolbar right icons -->
  <rect x="1084" y="68" width="24" height="24" rx="5" class="thin"/>
  <rect x="1116" y="68" width="24" height="24" rx="5" class="thin"/>

  <!-- 12-Column Responsive Grid -->
  ${range(cols).map((c) => {
    const x = startX + c * (colW + gap);
    return `<rect x="${x}" y="132" width="${colW}" height="698" class="fine"/>`;
  }).join('\n  ')}

  <!-- Fold Line -->
  <line x1="44" y1="680" x2="1156" y2="680" class="guide"/>
  <text x="64" y="670" class="label-sm">ABOVE THE FOLD</text>
`);
}

function sheetMobileWireframeStarter() {
  return svgWrap(800, 1000, 'Mobile App Wireframe Starter', `
  <!-- Phone Outer & Screen -->
  <rect x="172" y="44" width="456" height="912" rx="68" class="bold"/>
  <rect x="190" y="62" width="420" height="876" rx="52" class="main"/>
  <rect x="334" y="80" width="132" height="28" rx="14" class="thin"/>

  <!-- App Header -->
  <line x1="190" y1="168" x2="610" y2="168" class="main"/>
  <circle cx="228" cy="140" r="14" class="main"/>
  <rect x="256" y="130" width="132" height="18" rx="6" class="main"/>
  <circle cx="570" cy="140" r="14" class="main"/>

  <!-- Hero Card -->
  <rect x="214" y="190" width="372" height="196" rx="18" class="bold"/>
  <line x1="214" y1="190" x2="586" y2="386" class="fine"/>
  <line x1="586" y1="190" x2="214" y2="386" class="fine"/>
  <rect x="236" y="324" width="180" height="16" rx="5" class="main"/>
  <rect x="236" y="348" width="112" height="12" rx="4" class="thin"/>

  <!-- Section Heading -->
  <rect x="214" y="410" width="140" height="14" rx="4" class="main"/>
  <rect x="524" y="410" width="62" height="14" rx="4" class="thin"/>

  <!-- List Rows (4) -->
  ${range(4).map((i) => {
    const y = 442 + i * 94;
    return `<rect x="214" y="${y}" width="372" height="78" rx="14" class="main"/>
    <rect x="230" y="${y + 15}" width="48" height="48" rx="10" class="thin"/>
    <rect x="294" y="${y + 20}" width="186" height="14" rx="4" class="main"/>
    <rect x="294" y="${y + 44}" width="128" height="11" rx="4" class="thin"/>
    <polyline points="558,${y + 30} 568,${y + 39} 558,${y + 48}" class="thin"/>`;
  }).join('\n  ')}

  <!-- Bottom Tab Bar -->
  <line x1="190" y1="844" x2="610" y2="844" class="main"/>
  ${range(4).map((i) => {
    const cx = 248 + i * 102;
    return `<circle cx="${cx}" cy="874" r="13" class="main"/>
    <rect x="${cx - 18}" y="894" width="36" height="7" rx="3" class="thin"/>`;
  }).join('\n  ')}
  <rect x="330" y="920" width="140" height="5" rx="2.5" class="main"/>
`);
}

function sheetDashboardGridStarter() {
  return svgWrap(1200, 900, 'Dashboard Grid Starter', `
  <!-- App Shell -->
  <rect x="44" y="44" width="1112" height="812" rx="16" class="bold"/>

  <!-- Left Sidebar -->
  <line x1="244" y1="44" x2="244" y2="856" class="main"/>
  <rect x="68" y="70" width="152" height="32" rx="8" class="bold"/>
  ${range(6).map((i) => {
    const y = 132 + i * 48;
    return `<rect x="68" y="${y}" width="152" height="32" rx="8" class="${i === 0 ? 'main' : 'thin'}"/>`;
  }).join('\n  ')}
  <rect x="68" y="784" width="152" height="44" rx="10" class="thin"/>

  <!-- Top Header -->
  <line x1="244" y1="112" x2="1156" y2="112" class="main"/>
  <rect x="272" y="64" width="240" height="28" rx="8" class="main"/>
  <rect x="860" y="64" width="176" height="28" rx="14" class="thin"/>
  <circle cx="1076" cy="78" r="14" class="main"/>
  <circle cx="1116" cy="78" r="14" class="main"/>

  <!-- 4 KPI Cards -->
  ${range(4).map((i) => {
    const x = 272 + i * 218;
    return `<rect x="${x}" y="136" width="200" height="114" rx="12" class="bold"/>
    <rect x="${x + 16}" y="154" width="84" height="12" rx="4" class="thin"/>
    <rect x="${x + 16}" y="182" width="116" height="26" rx="6" class="main"/>
    <rect x="${x + 16}" y="220" width="64" height="10" rx="3" class="fine"/>`;
  }).join('\n  ')}

  <!-- Main Chart Area (Left 2/3) -->
  <rect x="272" y="274" width="564" height="280" rx="14" class="bold"/>
  <rect x="294" y="294" width="148" height="14" rx="4" class="main"/>
  ${range(4).map((i) => {
    const y = 342 + i * 48;
    return `<line x1="296" y1="${y}" x2="812" y2="${y}" class="fine"/>`;
  }).join('\n  ')}
  <polyline points="304,506 384,458 464,478 544,394 624,422 704,352 804,376" class="bold"/>

  <!-- Secondary Side Card (Right 1/3) -->
  <rect x="856" y="274" width="272" height="280" rx="14" class="bold"/>
  <rect x="878" y="294" width="128" height="14" rx="4" class="main"/>
  <circle cx="992" cy="432" r="78" class="main"/>
  <circle cx="992" cy="432" r="42" class="thin"/>
  <line x1="992" y1="354" x2="992" y2="390" class="main"/>
  <line x1="1070" y1="432" x2="1034" y2="432" class="main"/>

  <!-- Data Table Block -->
  <rect x="272" y="576" width="856" height="254" rx="14" class="bold"/>
  <line x1="272" y1="622" x2="1128" y2="622" class="main"/>
  ${range(4).map((r) => {
    const y = 668 + r * 44;
    return `<line x1="272" y1="${y}" x2="1128" y2="${y}" class="fine"/>`;
  }).join('\n  ')}
  ${[296, 512, 712, 912].map((x) => `<rect x="${x}" y="592" width="110" height="12" rx="4" class="thin"/>`).join('\n  ')}
`);
}

// ============================================================================
// CATALOG DEFINITION (20 SHEETS, 5 PER CATEGORY)
// ============================================================================

const SHEETS = [
  // Basics (5)
  {
    id: 'basics-geometric-shapes',
    title: 'Geometric Shapes',
    category: 'Basics',
    width: 1200,
    height: 900,
    render: sheetGeometricShapes,
  },
  {
    id: 'basics-shading-sphere-cube',
    title: 'Shading Sphere & Cube',
    category: 'Basics',
    width: 1200,
    height: 900,
    render: sheetShadingSphereCube,
  },
  {
    id: 'basics-1pt-perspective',
    title: '1-Point Perspective Grid',
    category: 'Basics',
    width: 1200,
    height: 900,
    render: sheetOnePointPerspective,
  },
  {
    id: 'basics-2pt-perspective',
    title: '2-Point Perspective Grid',
    category: 'Basics',
    width: 1200,
    height: 900,
    render: sheetTwoPointPerspective,
  },
  {
    id: 'basics-line-weight-hatching',
    title: 'Line-Weight & Hatching Drills',
    category: 'Basics',
    width: 1200,
    height: 900,
    render: sheetLineWeightHatching,
  },

  // Faces & Poses (5)
  {
    id: 'faces-head-front',
    title: 'Head Proportions — Front View',
    category: 'Faces & Poses',
    width: 800,
    height: 1000,
    render: sheetHeadFront,
  },
  {
    id: 'faces-head-three-quarter',
    title: 'Head Proportions — 3/4 View',
    category: 'Faces & Poses',
    width: 800,
    height: 1000,
    render: sheetHeadThreeQuarter,
  },
  {
    id: 'faces-eyes-nose-mouth',
    title: 'Eyes, Nose & Mouth Studies',
    category: 'Faces & Poses',
    width: 1200,
    height: 900,
    render: sheetEyesNoseMouth,
  },
  {
    id: 'faces-basic-hand-poses',
    title: 'Basic Hand Poses',
    category: 'Faces & Poses',
    width: 1200,
    height: 900,
    render: sheetBasicHandPoses,
  },
  {
    id: 'faces-standing-mannequin',
    title: 'Standing Figure Mannequin',
    category: 'Faces & Poses',
    width: 800,
    height: 1000,
    render: sheetStandingFigure,
  },

  // Objects (5)
  {
    id: 'objects-coffee-mug',
    title: 'Coffee Mug',
    category: 'Objects',
    width: 1200,
    height: 900,
    render: sheetCoffeeMug,
  },
  {
    id: 'objects-sneaker',
    title: 'Sneaker',
    category: 'Objects',
    width: 1200,
    height: 900,
    render: sheetSneaker,
  },
  {
    id: 'objects-houseplant-leaves',
    title: 'Houseplant & Leaves',
    category: 'Objects',
    width: 1200,
    height: 900,
    render: sheetHouseplant,
  },
  {
    id: 'objects-simple-cabin',
    title: 'Simple Cabin / House',
    category: 'Objects',
    width: 1200,
    height: 900,
    render: sheetSimpleCabin,
  },
  {
    id: 'objects-camera-headphones',
    title: 'Classic Camera / Headphones',
    category: 'Objects',
    width: 1200,
    height: 900,
    render: sheetCameraHeadphones,
  },

  // UI Frames (5)
  {
    id: 'ui-mobile-phone-frame',
    title: 'Blank Mobile Phone Frame',
    category: 'UI Frames',
    width: 800,
    height: 1000,
    render: sheetMobilePhoneFrame,
  },
  {
    id: 'ui-tablet-frame',
    title: 'Blank Tablet Frame',
    category: 'UI Frames',
    width: 1200,
    height: 900,
    render: sheetTabletFrame,
  },
  {
    id: 'ui-desktop-browser-frame',
    title: 'Desktop Browser Frame',
    category: 'UI Frames',
    width: 1200,
    height: 900,
    render: sheetDesktopBrowserFrame,
  },
  {
    id: 'ui-mobile-wireframe-starter',
    title: 'Mobile App Wireframe Starter',
    category: 'UI Frames',
    width: 800,
    height: 1000,
    render: sheetMobileWireframeStarter,
  },
  {
    id: 'ui-dashboard-grid-starter',
    title: 'Dashboard Grid Starter',
    category: 'UI Frames',
    width: 1200,
    height: 900,
    render: sheetDashboardGridStarter,
  },
];

async function uploadFileToR2(r2Key, localPath, contentType, cacheControl) {
  await execFileAsync(
    'npx',
    [
      '--yes',
      'wrangler',
      'r2',
      'object',
      'put',
      `${BUCKET}/${r2Key}`,
      '--file',
      localPath,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
      '--remote',
    ],
    { maxBuffer: 10 * 1024 * 1024 },
  );
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = idx++;
      if (i >= items.length) break;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

async function main() {
  fs.mkdirSync(SHEETS_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(PUBLIC_CATALOG_PATH), { recursive: true });

  const catalogItems = [];
  const filesToUpload = [];

  for (const sheet of SHEETS) {
    const svg = sheet.render();
    const relFile = `sheets/${sheet.id}.svg`;
    const localPath = path.join(OUT_DIR, relFile);
    fs.writeFileSync(localPath, svg, 'utf8');

    const publicUrl = `${PUBLIC_R2_BASE}/${relFile}`;
    catalogItems.push({
      id: sheet.id,
      title: sheet.title,
      category: sheet.category,
      file: relFile,
      url: publicUrl,
      preview: publicUrl,
      width: sheet.width,
      height: sheet.height,
    });

    filesToUpload.push({
      r2Key: `${R2_PREFIX}/${relFile}`,
      localPath,
      contentType: 'image/svg+xml; charset=utf-8',
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }

  const categoryCounts = {};
  for (const item of catalogItems) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  const catalog = {
    version: 1,
    baseUrl: PUBLIC_R2_BASE,
    updatedAt: new Date().toISOString(),
    totalSheets: catalogItems.length,
    categories: ['Basics', 'Faces & Poses', 'Objects', 'UI Frames'],
    categoryCounts,
    sheets: catalogItems,
  };

  const catalogJson = JSON.stringify(catalog, null, 2) + '\n';
  fs.writeFileSync(CATALOG_PATH, catalogJson, 'utf8');
  fs.writeFileSync(PUBLIC_CATALOG_PATH, catalogJson, 'utf8');

  console.log(`Generated ${catalogItems.length} practice sheets in ${OUT_DIR}`);
  console.log('Category counts:', categoryCounts);

  if (SHOULD_UPLOAD) {
    console.log(`Uploading ${filesToUpload.length} SVGs + catalog.json to r2://${BUCKET}/${R2_PREFIX}/ ...`);
    await runPool(filesToUpload, 4, async (item) => {
      await uploadFileToR2(item.r2Key, item.localPath, item.contentType, item.cacheControl);
      console.log(`  ✓ ${item.r2Key}`);
    });
    await uploadFileToR2(
      `${R2_PREFIX}/catalog.json`,
      CATALOG_PATH,
      'application/json; charset=utf-8',
      'public, max-age=300',
    );
    console.log(`  ✓ ${R2_PREFIX}/catalog.json`);
    console.log('R2 upload complete.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
