export type LutType = '1d' | '3d';

export type Vec3 = [number, number, number];

export interface ParsedLut {
  title: string;
  type: LutType;
  size: number;
  domainMin: Vec3;
  domainMax: Vec3;
  /**
   * Flat RGBA Float32Array (4 floats per entry, alpha = 1.0) ready for direct
   * WebGPU (`rgba32float`) or WebGL2 (`RGBA32F`) 1D/3D texture upload.
   * For 3D LUTs, red varies fastest, then green, then blue:
   * texelIndex = (b * size * size + g * size + r) * 4.
   */
  data: Float32Array;
  channels: 4;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function parseTriple(tokens: string[], startIdx: number, label: string): Vec3 {
  if (tokens.length < startIdx + 3) {
    throw new Error(`Invalid ${label}: expected 3 numeric values`);
  }
  const r = Number(tokens[startIdx]);
  const g = Number(tokens[startIdx + 1]);
  const b = Number(tokens[startIdx + 2]);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    throw new Error(`Invalid ${label}: non-finite numeric value`);
  }
  return [r, g, b];
}

/**
 * Parses an Adobe / DaVinci Resolve / Darktable `.cube` 1D or 3D LUT file
 * into a flat RGBA Float32Array ready for GPU texture upload or CPU sampling.
 */
export function parseCubeLut(source: string): ParsedLut {
  let title = '';
  let type: LutType | null = null;
  let size = 0;
  let domainMin: Vec3 = [0, 0, 0];
  let domainMax: Vec3 = [1, 1, 1];

  const lines = source.split(/\r?\n/);
  let data: Float32Array | null = null;
  let expectedEntries = 0;
  let entryCount = 0;
  const deferredEntries: number[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const commentIdx = rawLine.indexOf('#');
    const stripped = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (stripped.length === 0) continue;

    // Header keywords start with an alphabetic character
    const firstChar = stripped.charCodeAt(0);
    const isKeyword =
      (firstChar >= 65 && firstChar <= 90) || (firstChar >= 97 && firstChar <= 122);

    if (isKeyword) {
      const firstSpace = stripped.search(/\s/);
      const keyword = (firstSpace >= 0 ? stripped.slice(0, firstSpace) : stripped).toUpperCase();
      const rest = firstSpace >= 0 ? stripped.slice(firstSpace).trim() : '';

      switch (keyword) {
        case 'TITLE': {
          title = rest.replace(/^"(.*)"$/, '$1').trim();
          break;
        }
        case 'DOMAIN_MIN': {
          domainMin = parseTriple(rest.split(/\s+/), 0, 'DOMAIN_MIN');
          break;
        }
        case 'DOMAIN_MAX': {
          domainMax = parseTriple(rest.split(/\s+/), 0, 'DOMAIN_MAX');
          break;
        }
        case 'LUT_1D_INPUT_RANGE':
        case 'LUT_3D_INPUT_RANGE': {
          const parts = rest.split(/\s+/);
          const minVal = Number(parts[0]);
          const maxVal = Number(parts[1]);
          if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
            throw new Error(`Invalid ${keyword}: expected 2 finite numbers`);
          }
          domainMin = [minVal, minVal, minVal];
          domainMax = [maxVal, maxVal, maxVal];
          break;
        }
        case 'LUT_1D_SIZE':
        case 'LUT_3D_SIZE': {
          const parsedSize = Number.parseInt(rest, 10);
          if (!Number.isInteger(parsedSize) || parsedSize < 2) {
            throw new Error(`Invalid ${keyword}: expected integer >= 2, got "${rest}"`);
          }
          const nextType: LutType = keyword === 'LUT_1D_SIZE' ? '1d' : '3d';
          if (type !== null && type !== nextType) {
            throw new Error('LUT file cannot specify both LUT_1D_SIZE and LUT_3D_SIZE');
          }
          type = nextType;
          size = parsedSize;
          expectedEntries = type === '1d' ? size : size * size * size;
          data = new Float32Array(expectedEntries * 4);
          if (deferredEntries.length > 0) {
            for (let i = 0; i < deferredEntries.length; i += 3) {
              if (entryCount >= expectedEntries) {
                throw new Error(`Too many LUT entries: expected ${expectedEntries}`);
              }
              const offset = entryCount * 4;
              data[offset] = deferredEntries[i];
              data[offset + 1] = deferredEntries[i + 1];
              data[offset + 2] = deferredEntries[i + 2];
              data[offset + 3] = 1.0;
              entryCount++;
            }
            deferredEntries.length = 0;
          }
          break;
        }
        default:
          // Ignore unknown/vendor-specific metadata keywords (e.g. LUT_IN_VIDEO_RANGE)
          break;
      }
      continue;
    }

    const parts = stripped.split(/\s+/);
    if (parts.length < 3) {
      throw new Error(`Invalid LUT data row at line ${lineIdx + 1}: "${stripped}"`);
    }
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
      throw new Error(`Non-finite LUT value at line ${lineIdx + 1}: "${stripped}"`);
    }

    if (data !== null) {
      if (entryCount >= expectedEntries) {
        throw new Error(`Too many LUT entries: expected ${expectedEntries}`);
      }
      const offset = entryCount * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = 1.0;
      entryCount++;
    } else {
      deferredEntries.push(r, g, b);
    }
  }

  if (type === null || data === null || size < 2) {
    throw new Error('Missing LUT_1D_SIZE or LUT_3D_SIZE header in .cube file');
  }
  if (entryCount !== expectedEntries) {
    throw new Error(
      `Incomplete ${type.toUpperCase()} LUT data: expected ${expectedEntries} entries, got ${entryCount}`
    );
  }

  return {
    title,
    type,
    size,
    domainMin,
    domainMax,
    data,
    channels: 4,
  };
}

function normalizeToDomain(value: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return 0;
  return clamp01((value - min) / span);
}

/**
 * Samples a parsed 1D (linear) or 3D (trilinear) `.cube` LUT on the CPU.
 * Pass a reusable `out` tuple in hot loops to avoid per-pixel allocations.
 */
export function sampleLut(
  lut: ParsedLut,
  r: number,
  g: number,
  b: number,
  out: Vec3 = [0, 0, 0]
): Vec3 {
  const nr = normalizeToDomain(r, lut.domainMin[0], lut.domainMax[0]);
  const ng = normalizeToDomain(g, lut.domainMin[1], lut.domainMax[1]);
  const nb = normalizeToDomain(b, lut.domainMin[2], lut.domainMax[2]);

  const { size, data } = lut;
  const maxIdx = size - 1;

  if (lut.type === '1d') {
    const fr = nr * maxIdx;
    const r0 = Math.floor(fr);
    const r1 = r0 < maxIdx ? r0 + 1 : maxIdx;
    const tr = fr - r0;

    const fg = ng * maxIdx;
    const g0 = Math.floor(fg);
    const g1 = g0 < maxIdx ? g0 + 1 : maxIdx;
    const tg = fg - g0;

    const fb = nb * maxIdx;
    const b0 = Math.floor(fb);
    const b1 = b0 < maxIdx ? b0 + 1 : maxIdx;
    const tb = fb - b0;

    out[0] = data[r0 * 4] + (data[r1 * 4] - data[r0 * 4]) * tr;
    out[1] = data[g0 * 4 + 1] + (data[g1 * 4 + 1] - data[g0 * 4 + 1]) * tg;
    out[2] = data[b0 * 4 + 2] + (data[b1 * 4 + 2] - data[b0 * 4 + 2]) * tb;
    return out;
  }

  // 3D trilinear interpolation (R varies fastest, then G, then B)
  const fr = nr * maxIdx;
  const fg = ng * maxIdx;
  const fb = nb * maxIdx;

  const r0 = Math.floor(fr);
  const g0 = Math.floor(fg);
  const b0 = Math.floor(fb);

  const r1 = r0 < maxIdx ? r0 + 1 : maxIdx;
  const g1 = g0 < maxIdx ? g0 + 1 : maxIdx;
  const b1 = b0 < maxIdx ? b0 + 1 : maxIdx;

  const tr = fr - r0;
  const tg = fg - g0;
  const tb = fb - b0;

  const strideG = size;
  const strideB = size * size;

  const i000 = (b0 * strideB + g0 * strideG + r0) * 4;
  const i100 = (b0 * strideB + g0 * strideG + r1) * 4;
  const i010 = (b0 * strideB + g1 * strideG + r0) * 4;
  const i110 = (b0 * strideB + g1 * strideG + r1) * 4;
  const i001 = (b1 * strideB + g0 * strideG + r0) * 4;
  const i101 = (b1 * strideB + g0 * strideG + r1) * 4;
  const i011 = (b1 * strideB + g1 * strideG + r0) * 4;
  const i111 = (b1 * strideB + g1 * strideG + r1) * 4;

  for (let c = 0; c < 3; c++) {
    const c00 = data[i000 + c] + (data[i100 + c] - data[i000 + c]) * tr;
    const c10 = data[i010 + c] + (data[i110 + c] - data[i010 + c]) * tr;
    const c01 = data[i001 + c] + (data[i101 + c] - data[i001 + c]) * tr;
    const c11 = data[i011 + c] + (data[i111 + c] - data[i011 + c]) * tr;

    const c0 = c00 + (c10 - c00) * tg;
    const c1 = c01 + (c11 - c01) * tg;

    out[c] = c0 + (c1 - c0) * tb;
  }

  return out;
}
