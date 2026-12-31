/**
 * PhotoCraft-grade 100% client-side WebGL2 Fragment Shader Adjustment & 3D .cube LUT Engine.
 *
 * - Runs non-destructively at 60fps on any HTMLImageElement / HTMLCanvasElement.
 * - Supports: Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temperature, Tint,
 *   Vibrance, Saturation, Fade, Dehaze, Levels (Black/Mid/White), 1D Tone Curve LUT (RGB + R/G/B),
 *   8-channel HSL Color Mixer, Sharpen & Clarity (unsharp kernel), Noise Reduction,
 *   Vignette, Film Grain, Motion Blur, Glow/Bloom, Duotone, Sepia, Halftone, Pixelate,
 *   Invert, Grayscale, Chromatic Aberration, and WebGL2 TEXTURE_3D `.cube` LUTs.
 * - Automatically falls back to Canvas 2D CPU grading when WebGL2 is unavailable.
 */

import { sampleCubeLutRgb, type CubeLutData } from '../../lib/colorPresets';
import {
  applyColorGradingToImageData,
  applyLocalMasksToImageData,
  buildToneCurveTextureBytes,
  hexToRgb01,
} from './colorEngine';
import {
  DEFAULT_ADJUSTMENTS,
  HSL_CHANNELS,
  hasActiveLocalMasks,
  isColorGradingNeutral,
  isHslNeutral,
  isLocalMaskAdjustmentsNeutral,
  isNeutralAdjustments,
  isPointColorNeutral,
  isToneCurveNeutral,
  type ActiveLutState,
  type ColorAdjustments,
  type ColorWheelValue,
  type PhotoLocalMask,
} from './types';

export interface GradeRenderOptions {
  adjustments: ColorAdjustments;
  activeLut?: ActiveLutState | null;
  localMasks?: PhotoLocalMask[];
}

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

out vec2 v_uv;

void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = vec2(pos.x, 1.0 - pos.y);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler3D u_lut;
uniform sampler2D u_curveLut;
uniform sampler2D u_brushMaskTex;
uniform vec2 u_texelSize;
uniform vec2 u_resolution;

uniform int u_hasLut;
uniform float u_lutSize;
uniform float u_lutIntensity;
uniform vec3 u_lutDomainMin;
uniform vec3 u_lutDomainMax;
uniform int u_hasCurve;
uniform int u_hasHsl;
uniform int u_hasColorGrading;
uniform int u_hasPointColor;
uniform vec3 u_pcTargetRgb;
uniform vec4 u_pcShift; // x=hueShiftDeg, y=satShift(-1..1), z=lumShift(-1..1), w=range(0.1..1.0)

// Light & Color
uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_temperature;
uniform float u_tint;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_fade;
uniform float u_dehaze;

// Detail & Effects
uniform float u_texture;
uniform float u_clarity;
uniform float u_sharpen;
uniform float u_sharpenRadius;
uniform float u_sharpenDetail;
uniform float u_sharpenMasking;
uniform float u_noiseReduction;
uniform float u_colorNoiseReduction;

// Levels
uniform float u_levelsBlack;
uniform float u_levelsMid;
uniform float u_levelsWhite;

// 8-channel HSL mixer: (h, s, l) normalized
uniform vec3 u_hsl[8];

// 3-Way Color Grading: (rOffset, gOffset, bOffset, lumOffset)
uniform vec4 u_cgShadows;
uniform vec4 u_cgMidtones;
uniform vec4 u_cgHighlights;
uniform vec2 u_cgBlendBalance; // x=blending (0..1), y=balance (-0.25..0.25)

// Creative effects
uniform float u_vignette;
uniform vec3 u_vignetteParams; // x=midpoint, y=roundness, z=feather
uniform float u_grain;
uniform vec2 u_grainParams; // x=size, y=roughness
uniform float u_motionBlur;
uniform float u_glow;
uniform float u_duotone;
uniform vec3 u_duotoneDark;
uniform vec3 u_duotoneLight;
uniform float u_sepia;
uniform float u_halftone;
uniform float u_pixelate;
uniform float u_invert;
uniform float u_grayscale;
uniform float u_chromaticAberration;
uniform float u_perspectiveV;
uniform float u_perspectiveH;
uniform float u_lensDistortion;
uniform float u_defringe;

// Non-destructive Local Adjustment Masks (up to 8)
// u_maskMeta[i]: x=kind (0=radial,1=linear,2=sky,3=subject,4=bg,5=luma,6=color,7=brush), y=inverted(0/1), z=subtract(0/1), w=feather(0..1)
// u_maskGeomA[i]: radial=(cx,cy,rx,ry) | linear=(x1,y1,x2,y2) | luma=(min,max,0,0) | color=(r,g,b,range) | brush=(channelIdx,0,0,0)
// u_maskGeomB[i]: x=rotationRad, y=0, z=0, w=0
// u_maskAdjA[i]: (temp, tint, exposureEV, contrast)
// u_maskAdjB[i]: (highlights, shadows, whites, blacks)
// u_maskAdjC[i]: (texture, clarity, dehaze, sharpness)
// u_maskAdjD[i]: (hueDeg, saturation, 0, 0)
uniform int u_maskCount;
uniform vec4 u_maskMeta[8];
uniform vec4 u_maskGeomA[8];
uniform vec4 u_maskGeomB[8];
uniform vec4 u_maskAdjA[8];
uniform vec4 u_maskAdjB[8];
uniform vec4 u_maskAdjC[8];
uniform vec4 u_maskAdjD[8];

const float HSL_CENTERS[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 230.0, 275.0, 320.0);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z) * 2.0 - 1.0;
}

vec3 rgb2hsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = (maxC + minC) * 0.5;
  float d = maxC - minC;
  if (d < 0.0001) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / max(0.0001, 2.0 - maxC - minC) : d / max(0.0001, maxC + minC);
  float h = 0.0;
  if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h * 60.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = fract(hsl.x / 360.0);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 0.0001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

float computeLocalMaskWeight(int idx, vec2 uv, vec3 rgb) {
  vec4 meta = u_maskMeta[idx];
  vec4 gA = u_maskGeomA[idx];
  vec4 gB = u_maskGeomB[idx];
  int kind = int(meta.x + 0.5);
  float feather = max(0.02, meta.w);
  float w = 0.0;

  if (kind == 0) {
    // Radial gradient
    vec2 d0 = uv - gA.xy;
    float cA = cos(-gB.x);
    float sA = sin(-gB.x);
    vec2 rot = vec2(d0.x * cA - d0.y * sA, d0.x * sA + d0.y * cA);
    vec2 norm = rot / max(vec2(0.02), gA.zw);
    float dist = length(norm);
    float inner = max(0.0, 1.0 - feather);
    w = 1.0 - smoothstep(inner, 1.0 + feather * 0.35, dist);
  } else if (kind == 1) {
    // Linear gradient
    vec2 v = gA.zw - gA.xy;
    float lenSq = max(0.0004, dot(v, v));
    float t = dot(uv - gA.xy, v) / lenSq;
    w = 1.0 - smoothstep(0.0, 1.0, t);
  } else if (kind == 2) {
    // Sky heuristic
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    float vert = 1.0 - smoothstep(0.18, 0.68, uv.y);
    float brightCool = smoothstep(0.25, 0.75, lum + (rgb.b - rgb.r) * 0.35);
    w = clamp(vert * (0.55 + 0.45 * brightCool), 0.0, 1.0);
  } else if (kind == 3 || kind == 4) {
    // Subject / Background
    vec2 d = (uv - vec2(0.5)) / vec2(0.32, 0.38);
    float subj = 1.0 - smoothstep(0.45, 1.12, length(d));
    w = kind == 4 ? (1.0 - subj) : subj;
  } else if (kind == 5) {
    // Luminance range
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722)) * 100.0;
    float f = max(3.0, feather * 35.0);
    float lo = smoothstep(gA.x - f, gA.x + f * 0.5, lum);
    float hi = 1.0 - smoothstep(gA.y - f * 0.5, gA.y + f, lum);
    w = clamp(lo * hi, 0.0, 1.0);
  } else if (kind == 6) {
    // Color range
    float dist = length(rgb - gA.rgb);
    float tol = max(0.06, gA.w * 0.85);
    w = 1.0 - smoothstep(tol * 0.35, tol, dist);
  } else if (kind == 7) {
    // Brush mask sampled from u_brushMaskTex
    vec4 bTex = texture(u_brushMaskTex, uv);
    int ch = int(gA.x + 0.5);
    if (ch == 0) w = bTex.r;
    else if (ch == 1) w = bTex.g;
    else if (ch == 2) w = bTex.b;
    else w = bTex.a;
  }

  if (meta.y > 0.5) w = 1.0 - w;
  if (meta.z > 0.5) w = 1.0 - w;
  return clamp(w, 0.0, 1.0);
}

void main() {
  vec2 uv = v_uv;

  // -1. Geometry: Vertical & Horizontal Perspective (Keystone) + Radial Lens Distortion
  if (abs(u_perspectiveV) > 0.001 || abs(u_perspectiveH) > 0.001 || abs(u_lensDistortion) > 0.001) {
    vec2 p = uv * 2.0 - 1.0;

    // Auto-scale zoom so corrected edges stay filled with minimal empty border
    float autoZoom = 1.0
      - abs(u_perspectiveV) * 0.22
      - abs(u_perspectiveH) * 0.22
      - max(0.0, -u_lensDistortion) * 0.16;
    p *= max(0.58, autoZoom);

    // Projective keystone warp (Vertical & Horizontal)
    if (abs(u_perspectiveV) > 0.001 || abs(u_perspectiveH) > 0.001) {
      float kv = u_perspectiveV * 0.38;
      float kh = u_perspectiveH * 0.38;
      float denom = max(0.25, 1.0 + kv * p.y + kh * p.x);
      p = p / denom;
    }

    // Radial barrel / pincushion distortion (Brown-Conrady k1)
    if (abs(u_lensDistortion) > 0.001) {
      float k1 = u_lensDistortion * 0.32;
      float r2 = dot(p, p);
      p = p * (1.0 + k1 * r2);
    }

    uv = p * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      fragColor = vec4(0.0, 0.0, 0.0, 0.0);
      return;
    }
  }

  // 0. Pixelate
  if (u_pixelate > 0.001) {
    float blockPx = max(2.0, u_pixelate * 36.0);
    vec2 grid = max(vec2(1.0), u_resolution / blockPx);
    uv = (floor(uv * grid) + 0.5) / grid;
  }

  vec4 tex = texture(u_image, uv);
  vec3 rgb = tex.rgb;

  // 1. Chromatic Aberration
  if (u_chromaticAberration > 0.001) {
    float shift = u_chromaticAberration * 14.0 * u_texelSize.x;
    rgb.r = texture(u_image, vec2(clamp(uv.x + shift, 0.0, 1.0), uv.y)).r;
    rgb.b = texture(u_image, vec2(clamp(uv.x - shift, 0.0, 1.0), uv.y)).b;
  }

  // 1b. Chromatic Aberration Defringe (suppresses purple/magenta & green high-contrast fringes)
  if (u_defringe > 0.001) {
    vec2 dOff = u_texelSize * 1.5;
    vec3 cL = texture(u_image, uv - vec2(dOff.x, 0.0)).rgb;
    vec3 cR = texture(u_image, uv + vec2(dOff.x, 0.0)).rgb;
    vec3 cU = texture(u_image, uv - vec2(0.0, dOff.y)).rgb;
    vec3 cD = texture(u_image, uv + vec2(0.0, dOff.y)).rgb;
    float edgeStrength = length(cR - cL) + length(cD - cU);
    float edgeMask = smoothstep(0.08, 0.45, edgeStrength);
    float purpleFringe = max(0.0, min(rgb.r, rgb.b) - rgb.g);
    float greenFringe = max(0.0, rgb.g - max(rgb.r, rgb.b));
    float fringeAmt = clamp((purpleFringe + greenFringe) * 3.5, 0.0, 1.0) * edgeMask * u_defringe;
    float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
    rgb = mix(rgb, vec3(gray), fringeAmt * 0.85);
  }

  // 2. Motion Blur (directional horizontal)
  if (u_motionBlur > 0.001) {
    vec3 acc = rgb;
    float stepX = u_motionBlur * 0.45 * u_texelSize.x;
    for (int i = 1; i <= 4; i++) {
      float f = float(i) * 0.25;
      acc += texture(u_image, vec2(clamp(uv.x + stepX * f, 0.0, 1.0), uv.y)).rgb;
      acc += texture(u_image, vec2(clamp(uv.x - stepX * f, 0.0, 1.0), uv.y)).rgb;
    }
    rgb = acc / 9.0;
  }

  // 3. Noise Reduction, Color NR, Fine Sharpen & High-Frequency Texture (small kernel)
  if (
    u_noiseReduction > 0.001 ||
    u_colorNoiseReduction > 0.001 ||
    abs(u_texture) > 0.001 ||
    u_sharpen > 0.001
  ) {
    vec2 rad = u_texelSize * max(1.0, u_sharpenRadius);
    vec3 n1 = texture(u_image, uv + vec2(-rad.x, 0.0)).rgb;
    vec3 n2 = texture(u_image, uv + vec2(rad.x, 0.0)).rgb;
    vec3 n3 = texture(u_image, uv + vec2(0.0, -rad.y)).rgb;
    vec3 n4 = texture(u_image, uv + vec2(0.0, rad.y)).rgb;
    vec3 avgFine = (n1 + n2 + n3 + n4 + rgb * 2.0) / 6.0;

    if (u_noiseReduction > 0.001) {
      float edge = 1.0 - smoothstep(0.02, 0.22, length(rgb - avgFine));
      rgb = mix(rgb, avgFine, u_noiseReduction * 0.72 * edge);
    }

    if (u_colorNoiseReduction > 0.001) {
      float lumC = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      float lumA = dot(avgFine, vec3(0.2126, 0.7152, 0.0722));
      vec3 chromaSmooth = avgFine - vec3(lumA) + vec3(lumC);
      rgb = mix(rgb, chromaSmooth, u_colorNoiseReduction * 0.78);
    }

    // Texture: high-frequency micro-contrast with halo-free edge clamping
    if (abs(u_texture) > 0.001) {
      vec3 texDiff = clamp(rgb - avgFine, vec3(-0.18), vec3(0.18));
      rgb = clamp(rgb + texDiff * u_texture * 1.45, 0.0, 1.0);
    }

    // Fine Sharpen
    if (u_sharpen > 0.001) {
      float detailBoost = 0.75 + u_sharpenDetail * 0.55;
      vec3 diff = rgb - avgFine;
      float edgeMask = u_sharpenMasking > 0.005 ? smoothstep(u_sharpenMasking * 0.14, u_sharpenMasking * 0.14 + 0.06, length(diff)) : 1.0;
      rgb = rgb + diff * (u_sharpen * 2.1 * detailBoost) * edgeMask;
    }
  }

  // 3b. Mid-Frequency Local Contrast (Clarity) & Localized Dark-Channel Dehaze (wider kernel)
  if (abs(u_clarity) > 0.001 || abs(u_dehaze) > 0.001) {
    vec2 midRad = u_texelSize * 5.5;
    vec2 diagRad = midRad * 0.7071;
    vec3 m1 = texture(u_image, clamp(uv + vec2(-midRad.x, 0.0), 0.0, 1.0)).rgb;
    vec3 m2 = texture(u_image, clamp(uv + vec2(midRad.x, 0.0), 0.0, 1.0)).rgb;
    vec3 m3 = texture(u_image, clamp(uv + vec2(0.0, -midRad.y), 0.0, 1.0)).rgb;
    vec3 m4 = texture(u_image, clamp(uv + vec2(0.0, midRad.y), 0.0, 1.0)).rgb;
    vec3 m5 = texture(u_image, clamp(uv + vec2(-diagRad.x, -diagRad.y), 0.0, 1.0)).rgb;
    vec3 m6 = texture(u_image, clamp(uv + vec2(diagRad.x, -diagRad.y), 0.0, 1.0)).rgb;
    vec3 m7 = texture(u_image, clamp(uv + vec2(-diagRad.x, diagRad.y), 0.0, 1.0)).rgb;
    vec3 m8 = texture(u_image, clamp(uv + vec2(diagRad.x, diagRad.y), 0.0, 1.0)).rgb;
    vec3 blurMid = (m1 + m2 + m3 + m4 + m5 + m6 + m7 + m8 + rgb) / 9.0;

    // Clarity: midtone-weighted local contrast (preserves deep shadows & bright highlights)
    if (abs(u_clarity) > 0.001) {
      float lumM = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
      float midWeight = clamp(4.0 * lumM * (1.0 - lumM), 0.0, 1.0);
      vec3 midDiff = rgb - blurMid;
      rgb = clamp(rgb + midDiff * u_clarity * 1.15 * (0.2 + 0.8 * midWeight), 0.0, 1.0);
    }

    // Dehaze: localized dark-channel atmospheric transmission recovery / mist veil
    if (abs(u_dehaze) > 0.001) {
      float darkLocal = min(min(blurMid.r, blurMid.g), blurMid.b);
      float darkPx = min(min(rgb.r, rgb.g), rgb.b);
      float hazeEst = mix(darkLocal, darkPx, 0.35);
      vec3 airlight = vec3(0.92, 0.94, 0.97);
      if (u_dehaze > 0.0) {
        float t = clamp(1.0 - u_dehaze * 0.68 * hazeEst, 0.28, 1.0);
        vec3 recovered = (rgb - airlight * (1.0 - t) * 0.82) / t;
        // Subtle saturation recovery in dehazed regions
        float lumD = dot(clamp(recovered, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
        rgb = clamp(mix(vec3(lumD), recovered, 1.0 + u_dehaze * 0.18), 0.0, 1.0);
      } else {
        float mist = clamp(-u_dehaze * 0.55 * (0.45 + 0.55 * (1.0 - hazeEst)), 0.0, 0.78);
        rgb = mix(rgb, airlight, mist);
      }
    }
  }

  // 4. Exposure (-5.00 to +5.00 EV mapped from u_exposure in -1..1 -> exp2(u_exposure * 5.0))
  if (abs(u_exposure) > 0.0001) {
    rgb *= exp2(u_exposure * 5.0);
  }

  // 6. White Balance (Temperature & Tint)
  if (abs(u_temperature) > 0.0001 || abs(u_tint) > 0.0001) {
    rgb.r += u_temperature * 0.16 + u_tint * 0.06;
    rgb.g -= u_tint * 0.12;
    rgb.b -= u_temperature * 0.16 - u_tint * 0.06;
  }

  // 7. Tone Recovery: Highlights, Shadows, Whites, Blacks
  float luma = dot(clamp(rgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  if (abs(u_highlights) > 0.0001) {
    rgb += u_highlights * 0.35 * smoothstep(0.45, 1.0, luma);
  }
  if (abs(u_shadows) > 0.0001) {
    rgb += u_shadows * 0.35 * (1.0 - smoothstep(0.0, 0.55, luma));
  }
  if (abs(u_whites) > 0.0001) {
    rgb += u_whites * 0.25 * smoothstep(0.7, 1.0, luma);
  }
  if (abs(u_blacks) > 0.0001) {
    rgb += u_blacks * 0.25 * (1.0 - smoothstep(0.0, 0.3, luma));
  }

  // 8. Contrast
  if (abs(u_contrast) > 0.0001) {
    float c = u_contrast * 1.35;
    float factor = (1.0 + c) / max(0.05, 1.0 - c * 0.55);
    rgb = (rgb - 0.5) * factor + 0.5;
  }

  // 9. Levels (Black / Mid Gamma / White)
  if (u_levelsBlack > 0.001 || u_levelsWhite < 0.999 || abs(u_levelsMid - 1.0) > 0.005) {
    float range = max(0.01, u_levelsWhite - u_levelsBlack);
    rgb = clamp((rgb - vec3(u_levelsBlack)) / range, 0.0, 1.0);
    rgb = pow(rgb, vec3(1.0 / max(0.15, u_levelsMid)));
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 10. Tone Curve 1D LUT (R, G, B then Master RGB in alpha)
  if (u_hasCurve == 1) {
    float cr = texture(u_curveLut, vec2(rgb.r, 0.5)).r;
    float cg = texture(u_curveLut, vec2(rgb.g, 0.5)).g;
    float cb = texture(u_curveLut, vec2(rgb.b, 0.5)).b;
    rgb.r = texture(u_curveLut, vec2(cr, 0.5)).a;
    rgb.g = texture(u_curveLut, vec2(cg, 0.5)).a;
    rgb.b = texture(u_curveLut, vec2(cb, 0.5)).a;
  }

  // 11. 8-Channel HSL Color Mixer
  if (u_hasHsl == 1) {
    vec3 hsl = rgb2hsl(rgb);
    if (hsl.y > 0.02) {
      float dh = 0.0;
      float ds = 0.0;
      float dl = 0.0;
      for (int i = 0; i < 8; i++) {
        float dist = abs(hsl.x - HSL_CENTERS[i]);
        if (dist > 180.0) dist = 360.0 - dist;
        float w = max(0.0, 1.0 - dist / 42.0);
        dh += u_hsl[i].x * 35.0 * w;
        ds += u_hsl[i].y * w;
        dl += u_hsl[i].z * 0.35 * w;
      }
      rgb = hsl2rgb(vec3(hsl.x + dh, clamp(hsl.y * (1.0 + ds), 0.0, 1.0), clamp(hsl.z + dl, 0.0, 1.0)));
    }
  }

  // 11a. Point Color (Targeted Hue / Saturation / Luminance shift)
  if (u_hasPointColor == 1) {
    vec3 pcHsl = rgb2hsl(rgb);
    vec3 tgtHsl = rgb2hsl(u_pcTargetRgb);
    float range01 = clamp(u_pcShift.w, 0.1, 1.0);
    float hueSpan = 16.0 + range01 * 56.0;
    float satSpan = 0.22 + range01 * 0.55;
    float lumSpan = 0.30 + range01 * 0.65;
    float dHue = abs(pcHsl.x - tgtHsl.x);
    if (dHue > 180.0) dHue = 360.0 - dHue;
    float wHue = tgtHsl.y < 0.08 ? 1.0 : 1.0 - smoothstep(hueSpan * 0.25, hueSpan, dHue);
    float wSat = 1.0 - smoothstep(satSpan * 0.3, satSpan, abs(pcHsl.y - tgtHsl.y));
    float wLum = 1.0 - smoothstep(lumSpan * 0.35, lumSpan, abs(pcHsl.z - tgtHsl.z));
    float wPc = clamp(wHue * wSat * wLum, 0.0, 1.0);
    if (wPc > 0.001) {
      float nextH = pcHsl.x + u_pcShift.x * wPc;
      float nextS = clamp(
        pcHsl.y * (1.0 + u_pcShift.y * wPc) + (u_pcShift.y > 0.0 ? u_pcShift.y * 0.12 * wPc : 0.0),
        0.0,
        1.0
      );
      float nextL = clamp(pcHsl.z + u_pcShift.z * 0.38 * wPc, 0.0, 1.0);
      rgb = hsl2rgb(vec3(nextH, nextS, nextL));
    }
  }

  // 11b. 3-Way Color Grading (Shadows / Midtones / Highlights)
  if (u_hasColorGrading == 1) {
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)) + u_cgBlendBalance.y, 0.0, 1.0);
    float b = u_cgBlendBalance.x;
    float wSh = 1.0 - smoothstep(0.0, 0.5 + b * 0.4, lum);
    float wHi = smoothstep(0.5 - b * 0.4, 1.0, lum);
    float wMid = clamp(1.0 - abs(lum - 0.5) * (2.2 - b * 0.8), 0.0, 1.0);
    rgb += u_cgShadows.rgb * wSh + u_cgMidtones.rgb * wMid + u_cgHighlights.rgb * wHi;
    rgb += vec3(u_cgShadows.a * wSh + u_cgMidtones.a * wMid + u_cgHighlights.a * wHi);
    rgb = clamp(rgb, 0.0, 1.0);
  }

  // 12. Vibrance (+ Dehaze vibrancy)
  float effVib = u_vibrance + u_dehaze * 0.22;
  if (abs(effVib) > 0.0001) {
    float maxC = max(rgb.r, max(rgb.g, rgb.b));
    float minC = min(rgb.r, min(rgb.g, rgb.b));
    float boost = effVib * (1.0 - (maxC - minC)) * 0.9;
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + boost));
  }

  // 13. Saturation
  if (abs(u_saturation) > 0.0001) {
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(lum), rgb, max(0.0, 1.0 + u_saturation));
  }

  // 13b. Non-destructive Local Adjustment Masks (Radial, Linear, Sky, Subject, Background, Luminance, Color, Brush)
  if (u_maskCount > 0) {
    for (int i = 0; i < 8; i++) {
      if (i >= u_maskCount) break;
      float mw = computeLocalMaskWeight(i, uv, clamp(rgb, 0.0, 1.0));
      if (mw <= 0.002) continue;
      vec4 aA = u_maskAdjA[i]; // temp, tint, exposureEV, contrast
      vec4 aB = u_maskAdjB[i]; // highlights, shadows, whites, blacks
      vec4 aC = u_maskAdjC[i]; // texture, clarity, dehaze, sharpness
      vec4 aD = u_maskAdjD[i]; // hueDeg, saturation, 0, 0
      vec3 mRgb = rgb;

      if (abs(aA.z) > 0.001) {
        mRgb *= exp2(aA.z);
      }
      if (abs(aC.z) > 0.001) {
        mRgb -= aC.z * 0.06;
      }
      if (abs(aA.x) > 0.001 || abs(aA.y) > 0.001) {
        mRgb.r += aA.x * 0.16 + aA.y * 0.06;
        mRgb.g -= aA.y * 0.12;
        mRgb.b -= aA.x * 0.16 - aA.y * 0.06;
      }
      float mlum = dot(clamp(mRgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
      mRgb += aB.x * 0.35 * smoothstep(0.45, 1.0, mlum);
      mRgb += aB.y * 0.35 * (1.0 - smoothstep(0.0, 0.55, mlum));
      mRgb += aB.z * 0.25 * smoothstep(0.7, 1.0, mlum);
      mRgb += aB.w * 0.25 * (1.0 - smoothstep(0.0, 0.3, mlum));

      float mContrast = aA.w + aC.z * 0.35 + aC.y * 0.2 + aC.x * 0.12 + aC.w * 0.12;
      if (abs(mContrast) > 0.001) {
        float c = mContrast * 1.35;
        float cf = (1.0 + c) / max(0.05, 1.0 - c * 0.55);
        mRgb = (mRgb - 0.5) * cf + 0.5;
      }
      mRgb = clamp(mRgb, 0.0, 1.0);
      if (abs(aD.x) > 0.1) {
        vec3 mHsl = rgb2hsl(mRgb);
        mRgb = hsl2rgb(vec3(mHsl.x + aD.x, mHsl.y, mHsl.z));
      }
      if (abs(aD.y) > 0.001) {
        float l2 = dot(mRgb, vec3(0.2126, 0.7152, 0.0722));
        mRgb = mix(vec3(l2), mRgb, max(0.0, 1.0 + aD.y));
      }
      rgb = mix(rgb, clamp(mRgb, 0.0, 1.0), mw);
    }
  }

  // 14. Glow / Bloom
  if (u_glow > 0.001) {
    float lum = dot(clamp(rgb, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
    float bloom = smoothstep(0.45, 1.0, lum) * u_glow * 0.45;
    rgb = 1.0 - (1.0 - clamp(rgb, 0.0, 1.0)) * (1.0 - bloom);
  }

  // 15. Sepia
  if (u_sepia > 0.001) {
    vec3 sep = vec3(
      dot(rgb, vec3(0.393, 0.769, 0.189)),
      dot(rgb, vec3(0.349, 0.686, 0.168)),
      dot(rgb, vec3(0.272, 0.534, 0.131))
    );
    rgb = mix(rgb, clamp(sep, 0.0, 1.0), u_sepia);
  }

  // 16. Grayscale
  if (u_grayscale > 0.001) {
    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(rgb, vec3(lum), u_grayscale);
  }

  // 17. Duotone
  if (u_duotone > 0.001) {
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    vec3 duo = mix(u_duotoneDark, u_duotoneLight, lum);
    rgb = mix(rgb, duo, u_duotone);
  }

  // 18. Invert
  if (u_invert > 0.001) {
    rgb = mix(rgb, 1.0 - rgb, u_invert);
  }

  // 19. Halftone dot screen
  if (u_halftone > 0.001) {
    vec2 cell = fract(gl_FragCoord.xy / 6.0) * 2.0 - 1.0;
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    float dotVal = length(cell) < sqrt(1.0 - lum) * 1.15 ? 0.08 : 0.96;
    rgb = mix(rgb, vec3(dotVal), u_halftone);
  }

  // 20. Fade
  if (u_fade > 0.0001) {
    float floorVal = u_fade * 0.22;
    rgb = rgb * (1.0 - floorVal) + floorVal;
  }

  // 21. Vignette (Amount, Midpoint, Roundness, Feather)
  if (abs(u_vignette) > 0.0001) {
    vec2 centered = v_uv * 2.0 - 1.0;
    float radial = length(centered);
    float boxD = max(abs(centered.x), abs(centered.y));
    float roundness = u_vignetteParams.y;
    float dist = roundness < 0.0 ? mix(radial, boxD, -roundness) : radial * (1.0 + roundness * 0.15);
    float mid = u_vignetteParams.x;
    float feather = max(0.12, u_vignetteParams.z);
    float vig = smoothstep(mid, mid + feather, dist) * u_vignette * 0.85;
    rgb *= clamp(1.0 - vig, 0.08, 1.45);
  }

  // 22. Film Grain (Amount, Size, Roughness)
  if (u_grain > 0.0001) {
    float gSize = max(1.0, u_grainParams.x);
    float gRough = 0.75 + u_grainParams.y * 0.5;
    vec2 gCoord = floor(gl_FragCoord.xy / gSize);
    rgb += hash12(gCoord) * u_grain * 0.12 * gRough;
  }

  rgb = clamp(rgb, 0.0, 1.0);

  // 23. Optional 3D .cube LUT lookup
  if (u_hasLut == 1 && u_lutIntensity > 0.0001 && u_lutSize >= 2.0) {
    vec3 denom = max(u_lutDomainMax - u_lutDomainMin, vec3(0.0001));
    vec3 norm = clamp((rgb - u_lutDomainMin) / denom, 0.0, 1.0);
    float scale = (u_lutSize - 1.0) / u_lutSize;
    float offset = 0.5 / u_lutSize;
    vec3 lutColor = texture(u_lut, norm * scale + offset).rgb;
    rgb = mix(rgb, lutColor, clamp(u_lutIntensity, 0.0, 1.0));
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), tex.a);
}
`;

function getSourceDimensions(
  src: HTMLImageElement | HTMLCanvasElement,
): { width: number; height: number } {
  if (src instanceof HTMLImageElement) {
    return {
      width: Math.max(1, src.naturalWidth || src.width),
      height: Math.max(1, src.naturalHeight || src.height),
    };
  }
  return {
    width: Math.max(1, src.width),
    height: Math.max(1, src.height),
  };
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function packCubeLutToUint8(lut: CubeLutData): Uint8Array {
  const count = lut.size * lut.size * lut.size * 3;
  const bytes = new Uint8Array(count);
  const src = lut.table;
  for (let i = 0; i < count; i++) {
    const v = src[i] ?? 0;
    bytes[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
  return bytes;
}

function wheelToVec4(w?: ColorWheelValue): [number, number, number, number] {
  if (!w || (w.sat === 0 && w.lum === 0)) return [0, 0, 0, 0];
  const h = (((w.hue % 360) + 360) % 360) / 360;
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const r = hue2rgb(0, 1, h + 1 / 3);
  const g = hue2rgb(0, 1, h);
  const b = hue2rgb(0, 1, h - 1 / 3);
  const s = (w.sat / 100) * 0.26;
  return [(r - 0.5) * s, (g - 0.5) * s, (b - 0.5) * s, (w.lum / 100) * 0.18];
}

function maskKindToInt(kind: PhotoLocalMask['kind']): number {
  switch (kind) {
    case 'radial':
      return 0;
    case 'linear':
      return 1;
    case 'sky':
      return 2;
    case 'subject':
      return 3;
    case 'background':
      return 4;
    case 'luminance':
      return 5;
    case 'color':
      return 6;
    case 'brush':
    case 'object':
    case 'face':
    case 'eyes':
    case 'skin-body':
    case 'hair':
    case 'clothes':
      return 7;
  }
}

function rasterizeBrushMasksToRgba(brushMasks: PhotoLocalMask[], size = 256): Uint8Array {
  const bytes = new Uint8Array(size * size * 4);
  if (brushMasks.length === 0) return bytes;
  const count = Math.min(4, brushMasks.length);
  for (let ch = 0; ch < count; ch++) {
    const mask = brushMasks[ch];
    if (
      mask.alphaGrid &&
      mask.alphaGrid.w > 0 &&
      mask.alphaGrid.h > 0 &&
      mask.alphaGrid.data.length >= mask.alphaGrid.w * mask.alphaGrid.h
    ) {
      const { w: gw, h: gh, data: gdata } = mask.alphaGrid;
      for (let y = 0; y < size; y++) {
        const gy = (y / (size - 1)) * (gh - 1);
        const y0 = Math.floor(gy);
        const y1 = Math.min(gh - 1, y0 + 1);
        const fy = gy - y0;
        for (let x = 0; x < size; x++) {
          const gx = (x / (size - 1)) * (gw - 1);
          const x0 = Math.floor(gx);
          const x1 = Math.min(gw - 1, x0 + 1);
          const fx = gx - x0;
          const v00 = gdata[y0 * gw + x0] ?? 0;
          const v10 = gdata[y0 * gw + x1] ?? 0;
          const v01 = gdata[y1 * gw + x0] ?? 0;
          const v11 = gdata[y1 * gw + x1] ?? 0;
          const top = v00 + (v10 - v00) * fx;
          const bot = v01 + (v11 - v01) * fx;
          bytes[(y * size + x) * 4 + ch] = Math.round(top + (bot - top) * fy);
        }
      }
      continue;
    }
    const strokes = mask.strokes ?? [];
    if (strokes.length === 0) continue;
    const feather = Math.max(0.05, mask.feather / 100);
    const inner = Math.max(0, 1 - feather);
    for (let y = 0; y < size; y++) {
      const v = y / (size - 1);
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        let w = 0;
        for (let s = 0; s < strokes.length; s++) {
          const st = strokes[s];
          const d = Math.hypot(u - st.x, v - st.y) / Math.max(0.008, st.r);
          if (d >= 1) continue;
          const t = Math.max(0, Math.min(1, (d - inner) / Math.max(0.001, 1 - inner)));
          const sw = 1 - t * t * (3 - 2 * t);
          if (st.erase) w = Math.max(0, w - sw);
          else w = Math.max(w, sw);
        }
        bytes[(y * size + x) * 4 + ch] = Math.round(Math.max(0, Math.min(1, w)) * 255);
      }
    }
  }
  return bytes;
}

export const DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE = 2560;

export function computeCappedDimensions(
  rawWidth: number,
  rawHeight: number,
  maxEdge: number,
): { width: number; height: number; scaled: boolean } {
  const w = Math.max(1, Math.round(rawWidth));
  const h = Math.max(1, Math.round(rawHeight));
  const limit = Math.max(64, Math.floor(maxEdge));
  const longest = Math.max(w, h);
  if (longest <= limit) {
    return { width: w, height: h, scaled: false };
  }
  const scale = limit / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scaled: true,
  };
}

function downsampleToProxyCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  targetW: number,
  targetH: number,
  reuseCanvas?: HTMLCanvasElement | null,
): HTMLCanvasElement | null {
  try {
    const proxy = reuseCanvas ?? document.createElement('canvas');
    if (proxy.width !== targetW) proxy.width = targetW;
    if (proxy.height !== targetH) proxy.height = targetH;
    const ctx = proxy.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(source, 0, 0, targetW, targetH);
    return proxy;
  } catch {
    return null;
  }
}

export interface ProcessGradeOptions {
  /** Cap longest edge for interactive preview (defaults to Math.min(2560, gl.MAX_TEXTURE_SIZE)). */
  maxEdge?: number;
}

export class WebGL2AdjustmentRenderer {
  readonly id = 'webgl2-lightcraft-shader';
  readonly backend = 'webgl2' as const;

  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private imageTexture: WebGLTexture | null = null;
  private lutTexture: WebGLTexture | null = null;
  private curveTexture: WebGLTexture | null = null;
  private brushMaskTexture: WebGLTexture | null = null;
  private proxyCanvas: HTMLCanvasElement | null = null;
  private uploadedLutKey: string | null = null;
  private uploadedCurveKey: string | null = null;
  private uploadedBrushKey: string | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private maxTextureSize = 4096;
  private contextLost = false;
  private initialized = false;
  private supported: boolean | null = null;

  isSupported(): boolean {
    if (this.contextLost) return false;
    if (this.supported !== null) return this.supported;
    if (typeof document === 'undefined') {
      this.supported = false;
      return false;
    }
    this.ensureInit();
    return Boolean(this.supported && !this.contextLost);
  }

  getMaxTextureSize(): number {
    if (typeof document !== 'undefined' && !this.initialized) {
      this.ensureInit();
    }
    return this.maxTextureSize;
  }

  getSafePreviewMaxEdge(cap = DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE): number {
    return Math.max(512, Math.min(cap, this.getMaxTextureSize()));
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.initialized = false;
    this.supported = null;
    this.uploadedLutKey = null;
    this.uploadedCurveKey = null;
    this.uploadedBrushKey = null;
  };

  private ensureInit(): boolean {
    if (this.contextLost) return false;
    if (this.initialized) {
      if (this.gl && !this.gl.isContextLost() && this.program) {
        return true;
      }
      if (this.gl && this.gl.isContextLost()) {
        this.contextLost = true;
        return false;
      }
      return false;
    }
    this.initialized = true;

    try {
      const canvas = document.createElement('canvas');
      canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

      const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
      });
      if (!gl || gl.isContextLost()) {
        this.supported = false;
        return false;
      }

      const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
      const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || maxTex;
      const vpDims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
      const maxVp =
        vpDims && vpDims.length >= 2
          ? Math.min(Number(vpDims[0]) || maxTex, Number(vpDims[1]) || maxTex)
          : maxTex;
      this.maxTextureSize = Math.max(1024, Math.min(maxTex, maxRb, maxVp));

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        this.supported = false;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        this.supported = false;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        this.supported = false;
        return false;
      }

      const imageTexture = gl.createTexture();
      const lutTexture = gl.createTexture();
      const curveTexture = gl.createTexture();
      const brushMaskTexture = gl.createTexture();
      if (!imageTexture || !lutTexture || !curveTexture || !brushMaskTexture) {
        this.supported = false;
        return false;
      }

      // Source image texture
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      // 1D Tone Curve LUT texture (256x1 RGBA)
      gl.bindTexture(gl.TEXTURE_2D, curveTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const identityCurve = buildToneCurveTextureBytes(undefined);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        identityCurve,
      );

      // Brush mask texture (2x2 empty placeholder)
      gl.bindTexture(gl.TEXTURE_2D, brushMaskTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        2,
        2,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(16),
      );

      // Dummy 2x2x2 identity 3D LUT texture
      gl.bindTexture(gl.TEXTURE_3D, lutTexture);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const identity2 = new Uint8Array([
        0, 0, 0, 255, 0, 0,
        0, 255, 0, 255, 255, 0,
        0, 0, 255, 255, 0, 255,
        0, 255, 255, 255, 255, 255,
      ]);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGB8,
        2,
        2,
        2,
        0,
        gl.RGB,
        gl.UNSIGNED_BYTE,
        identity2,
      );

      const uniformNames = [
        'u_image',
        'u_lut',
        'u_curveLut',
        'u_brushMaskTex',
        'u_texelSize',
        'u_resolution',
        'u_hasLut',
        'u_lutSize',
        'u_lutIntensity',
        'u_lutDomainMin',
        'u_lutDomainMax',
        'u_hasCurve',
        'u_hasHsl',
        'u_hasColorGrading',
        'u_hasPointColor',
        'u_pcTargetRgb',
        'u_pcShift',
        'u_exposure',
        'u_contrast',
        'u_highlights',
        'u_shadows',
        'u_whites',
        'u_blacks',
        'u_temperature',
        'u_tint',
        'u_vibrance',
        'u_saturation',
        'u_fade',
        'u_dehaze',
        'u_texture',
        'u_clarity',
        'u_sharpen',
        'u_sharpenRadius',
        'u_sharpenDetail',
        'u_sharpenMasking',
        'u_noiseReduction',
        'u_colorNoiseReduction',
        'u_levelsBlack',
        'u_levelsMid',
        'u_levelsWhite',
        'u_hsl',
        'u_cgShadows',
        'u_cgMidtones',
        'u_cgHighlights',
        'u_cgBlendBalance',
        'u_vignette',
        'u_vignetteParams',
        'u_grain',
        'u_grainParams',
        'u_motionBlur',
        'u_glow',
        'u_duotone',
        'u_duotoneDark',
        'u_duotoneLight',
        'u_sepia',
        'u_halftone',
        'u_pixelate',
        'u_invert',
        'u_grayscale',
        'u_chromaticAberration',
        'u_perspectiveV',
        'u_perspectiveH',
        'u_lensDistortion',
        'u_defringe',
        'u_maskCount',
        'u_maskMeta',
        'u_maskGeomA',
        'u_maskGeomB',
        'u_maskAdjA',
        'u_maskAdjB',
        'u_maskAdjC',
        'u_maskAdjD',
      ];
      for (const name of uniformNames) {
        this.uniforms[name] = gl.getUniformLocation(program, name);
      }

      this.canvas = canvas;
      this.gl = gl;
      this.program = program;
      this.imageTexture = imageTexture;
      this.lutTexture = lutTexture;
      this.curveTexture = curveTexture;
      this.brushMaskTexture = brushMaskTexture;
      this.supported = true;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  private uploadLutIfNeeded(lut: CubeLutData, cacheKey: string) {
    if (!this.gl || !this.lutTexture || this.uploadedLutKey === cacheKey) return;
    const gl = this.gl;
    const bytes = packCubeLutToUint8(lut);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGB8,
      lut.size,
      lut.size,
      lut.size,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      bytes,
    );
    this.uploadedLutKey = cacheKey;
  }

  process(
    source: HTMLImageElement | HTMLCanvasElement,
    adjustments: ColorAdjustments,
    targetCanvas?: HTMLCanvasElement,
    activeLut?: ActiveLutState | null,
    localMasks?: PhotoLocalMask[],
    options?: ProcessGradeOptions,
  ): HTMLCanvasElement {
    const rawDims = getSourceDimensions(source);
    const requestedMaxEdge = options?.maxEdge ?? this.getSafePreviewMaxEdge();
    const safeMaxEdge = Math.max(64, Math.min(requestedMaxEdge, this.getMaxTextureSize()));
    const { width, height, scaled } = computeCappedDimensions(
      rawDims.width,
      rawDims.height,
      safeMaxEdge,
    );

    // Downsample oversized photos (e.g. 24–100 MP camera JPEGs) BEFORE uploading to WebGL2 or Canvas2D
    let uploadSource: HTMLImageElement | HTMLCanvasElement = source;
    if (scaled) {
      const proxy = downsampleToProxyCanvas(source, width, height, this.proxyCanvas);
      if (proxy) {
        this.proxyCanvas = proxy;
        uploadSource = proxy;
      }
    }

    const out = targetCanvas ?? document.createElement('canvas');
    if (out.width !== width) out.width = width;
    if (out.height !== height) out.height = height;

    const adj: ColorAdjustments = { ...DEFAULT_ADJUSTMENTS, ...adjustments };
    const cubeLut = activeLut?.cubeLut ?? null;
    const lutIntensity = activeLut ? Math.max(0, Math.min(1, activeLut.intensity / 100)) : 0;

    if (
      !this.ensureInit() ||
      !this.gl ||
      this.gl.isContextLost() ||
      !this.canvas ||
      !this.program ||
      !this.imageTexture ||
      !this.lutTexture ||
      !this.curveTexture ||
      !this.brushMaskTexture
    ) {
      return renderCanvas2DFallback(uploadSource, adj, cubeLut, lutIntensity, out, localMasks, width, height);
    }

    const gl = this.gl;
    try {
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;

      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);

      // Drain any stale GL error flags before texture upload
      while (gl.getError() !== gl.NO_ERROR) {
        // clear prior error queue
      }

      // TEXTURE0: Source image (guaranteed <= safeMaxEdge on longest edge)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.imageTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadSource);
      const texErr = gl.getError();
      if (texErr !== gl.NO_ERROR || gl.isContextLost()) {
        throw new Error(`WebGL2 texImage2D failed (code ${texErr})`);
      }
      gl.uniform1i(this.uniforms.u_image, 0);

      // TEXTURE1: 3D .cube LUT
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
      gl.uniform1i(this.uniforms.u_lut, 1);

      if (cubeLut && lutIntensity > 0.0001) {
        const key = `${activeLut?.id ?? cubeLut.title}:${cubeLut.size}:${cubeLut.table.length}`;
        this.uploadLutIfNeeded(cubeLut, key);
        gl.uniform1i(this.uniforms.u_hasLut, 1);
        gl.uniform1f(this.uniforms.u_lutSize, cubeLut.size);
        gl.uniform1f(this.uniforms.u_lutIntensity, lutIntensity);
        gl.uniform3fv(this.uniforms.u_lutDomainMin, cubeLut.domainMin);
        gl.uniform3fv(this.uniforms.u_lutDomainMax, cubeLut.domainMax);
      } else {
        gl.uniform1i(this.uniforms.u_hasLut, 0);
        gl.uniform1f(this.uniforms.u_lutSize, 2);
        gl.uniform1f(this.uniforms.u_lutIntensity, 0);
        gl.uniform3f(this.uniforms.u_lutDomainMin, 0, 0, 0);
        gl.uniform3f(this.uniforms.u_lutDomainMax, 1, 1, 1);
      }

      // TEXTURE2: 1D Tone Curve LUT
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
      gl.uniform1i(this.uniforms.u_curveLut, 2);
      const hasCurve = !isToneCurveNeutral(adj.toneCurve);
      gl.uniform1i(this.uniforms.u_hasCurve, hasCurve ? 1 : 0);
      if (hasCurve && adj.toneCurve) {
        const curveKey = JSON.stringify(adj.toneCurve);
        if (curveKey !== this.uploadedCurveKey) {
          const bytes = buildToneCurveTextureBytes(adj.toneCurve);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
          this.uploadedCurveKey = curveKey;
        }
      }

      // TEXTURE3: Brush local masks
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.brushMaskTexture);
      gl.uniform1i(this.uniforms.u_brushMaskTex, 3);

      const activeMasks = (localMasks ?? [])
        .filter((m) => m.visible && !isLocalMaskAdjustmentsNeutral(m.adjustments))
        .slice(0, 8);
      const isRasterMask = (m: PhotoLocalMask) =>
        m.kind === 'brush' || Boolean(m.alphaGrid);
      const brushMasks = activeMasks.filter(isRasterMask).slice(0, 4);
      if (brushMasks.length > 0) {
        const brushKey = JSON.stringify(
          brushMasks.map((m) => [
            m.id,
            m.feather,
            m.strokes?.length ?? 0,
            m.strokes?.slice(-1),
            m.alphaGrid ? `${m.alphaGrid.w}x${m.alphaGrid.h}:${m.alphaGrid.data.length}` : null,
          ]),
        );
        if (brushKey !== this.uploadedBrushKey) {
          const bytes = rasterizeBrushMasksToRgba(brushMasks, 256);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
          this.uploadedBrushKey = brushKey;
        }
      }

      // 8-Channel HSL uniform array
      const hasHsl = !isHslNeutral(adj.hsl);
      gl.uniform1i(this.uniforms.u_hasHsl, hasHsl ? 1 : 0);
      if (hasHsl && adj.hsl) {
        const flat = new Float32Array(24);
        HSL_CHANNELS.forEach((ch, idx) => {
          const v = adj.hsl?.[ch.id];
          flat[idx * 3] = (v?.h ?? 0) / 100;
          flat[idx * 3 + 1] = (v?.s ?? 0) / 100;
          flat[idx * 3 + 2] = (v?.l ?? 0) / 100;
        });
        gl.uniform3fv(this.uniforms.u_hsl, flat);
      }

      // 3-Way Color Grading uniforms
      const hasCg = !isColorGradingNeutral(adj.colorGrading);
      gl.uniform1i(this.uniforms.u_hasColorGrading, hasCg ? 1 : 0);
      if (hasCg && adj.colorGrading) {
        const sh = wheelToVec4(adj.colorGrading.shadows);
        const mid = wheelToVec4(adj.colorGrading.midtones);
        const hi = wheelToVec4(adj.colorGrading.highlights);
        gl.uniform4f(this.uniforms.u_cgShadows, sh[0], sh[1], sh[2], sh[3]);
        gl.uniform4f(this.uniforms.u_cgMidtones, mid[0], mid[1], mid[2], mid[3]);
        gl.uniform4f(this.uniforms.u_cgHighlights, hi[0], hi[1], hi[2], hi[3]);
        gl.uniform2f(
          this.uniforms.u_cgBlendBalance,
          0.22 + ((adj.colorGrading.blending ?? 50) / 100) * 0.45,
          ((adj.colorGrading.balance ?? 0) / 100) * 0.25,
        );
      }

      // Point Color uniforms
      const hasPc = !isPointColorNeutral(adj.pointColor);
      gl.uniform1i(this.uniforms.u_hasPointColor, hasPc ? 1 : 0);
      if (hasPc && adj.pointColor) {
        const pc = adj.pointColor;
        gl.uniform3f(
          this.uniforms.u_pcTargetRgb,
          pc.targetRgb[0],
          pc.targetRgb[1],
          pc.targetRgb[2],
        );
        gl.uniform4f(
          this.uniforms.u_pcShift,
          pc.hueShift,
          pc.saturationShift / 100,
          pc.luminanceShift / 100,
          Math.max(10, Math.min(100, pc.range)) / 100,
        );
      }

      // Local Masks uniforms (up to 8)
      gl.uniform1i(this.uniforms.u_maskCount, activeMasks.length);
      if (activeMasks.length > 0) {
        const meta = new Float32Array(32);
        const geomA = new Float32Array(32);
        const geomB = new Float32Array(32);
        const adjA = new Float32Array(32);
        const adjB = new Float32Array(32);
        const adjC = new Float32Array(32);
        const adjD = new Float32Array(32);

        activeMasks.forEach((m, idx) => {
          const o = idx * 4;
          meta[o] = isRasterMask(m) ? 7 : maskKindToInt(m.kind);
          meta[o + 1] = m.inverted ? 1 : 0;
          meta[o + 2] = m.mode === 'subtract' ? 1 : 0;
          meta[o + 3] = m.feather / 100;

          if (isRasterMask(m)) {
            const chIdx = brushMasks.findIndex((bm) => bm.id === m.id);
            geomA[o] = Math.max(0, chIdx);
          } else if (m.kind === 'radial') {
            geomA[o] = m.cx;
            geomA[o + 1] = m.cy;
            geomA[o + 2] = Math.max(0.02, m.rx);
            geomA[o + 3] = Math.max(0.02, m.ry);
          } else if (m.kind === 'linear') {
            geomA[o] = m.x1;
            geomA[o + 1] = m.y1;
            geomA[o + 2] = m.x2;
            geomA[o + 3] = m.y2;
          } else if (m.kind === 'luminance') {
            geomA[o] = m.lumaMin;
            geomA[o + 1] = m.lumaMax;
          } else if (m.kind === 'color') {
            geomA[o] = m.targetColor[0];
            geomA[o + 1] = m.targetColor[1];
            geomA[o + 2] = m.targetColor[2];
            geomA[o + 3] = m.colorRange / 100;
          }

          geomB[o] = (m.rotation * Math.PI) / 180;

          const ma = m.adjustments;
          adjA[o] = ma.temperature / 100;
          adjA[o + 1] = ma.tint / 100;
          adjA[o + 2] = ma.exposure;
          adjA[o + 3] = ma.contrast / 100;

          adjB[o] = ma.highlights / 100;
          adjB[o + 1] = ma.shadows / 100;
          adjB[o + 2] = ma.whites / 100;
          adjB[o + 3] = ma.blacks / 100;

          adjC[o] = ma.texture / 100;
          adjC[o + 1] = ma.clarity / 100;
          adjC[o + 2] = ma.dehaze / 100;
          adjC[o + 3] = ma.sharpness / 100;

          adjD[o] = ma.hue;
          adjD[o + 1] = ma.saturation / 100;
        });

        gl.uniform4fv(this.uniforms.u_maskMeta, meta);
        gl.uniform4fv(this.uniforms.u_maskGeomA, geomA);
        gl.uniform4fv(this.uniforms.u_maskGeomB, geomB);
        gl.uniform4fv(this.uniforms.u_maskAdjA, adjA);
        gl.uniform4fv(this.uniforms.u_maskAdjB, adjB);
        gl.uniform4fv(this.uniforms.u_maskAdjC, adjC);
        gl.uniform4fv(this.uniforms.u_maskAdjD, adjD);
      }

      gl.uniform2f(this.uniforms.u_texelSize, 1 / width, 1 / height);
      gl.uniform2f(this.uniforms.u_resolution, width, height);

      gl.uniform1f(this.uniforms.u_exposure, adj.exposure / 100);
      gl.uniform1f(this.uniforms.u_contrast, adj.contrast / 100);
      gl.uniform1f(this.uniforms.u_highlights, adj.highlights / 100);
      gl.uniform1f(this.uniforms.u_shadows, adj.shadows / 100);
      gl.uniform1f(this.uniforms.u_whites, adj.whites / 100);
      gl.uniform1f(this.uniforms.u_blacks, adj.blacks / 100);
      gl.uniform1f(this.uniforms.u_temperature, adj.temperature / 100);
      gl.uniform1f(this.uniforms.u_tint, adj.tint / 100);
      gl.uniform1f(this.uniforms.u_vibrance, adj.vibrance / 100);
      gl.uniform1f(this.uniforms.u_saturation, adj.saturation / 100);
      gl.uniform1f(this.uniforms.u_fade, adj.fade / 100);
      gl.uniform1f(this.uniforms.u_dehaze, (adj.dehaze ?? 0) / 100);

      gl.uniform1f(this.uniforms.u_texture, (adj.texture ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_clarity, (adj.clarity ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_sharpen, (adj.sharpen ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_sharpenRadius, adj.sharpenRadius ?? 1.5);
      gl.uniform1f(this.uniforms.u_sharpenDetail, (adj.sharpenDetail ?? 25) / 100);
      gl.uniform1f(this.uniforms.u_sharpenMasking, (adj.sharpenMasking ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_noiseReduction, (adj.noiseReduction ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_colorNoiseReduction, (adj.colorNoiseReduction ?? 0) / 100);

      gl.uniform1f(this.uniforms.u_levelsBlack, (adj.levelsBlack ?? 0) / 255);
      gl.uniform1f(this.uniforms.u_levelsMid, adj.levelsMid ?? 1);
      gl.uniform1f(this.uniforms.u_levelsWhite, (adj.levelsWhite ?? 255) / 255);

      gl.uniform1f(this.uniforms.u_vignette, adj.vignette / 100);
      gl.uniform3f(
        this.uniforms.u_vignetteParams,
        0.25 + ((adj.vignetteMidpoint ?? 50) / 100) * 0.65,
        (adj.vignetteRoundness ?? 0) / 100,
        0.2 + ((adj.vignetteFeather ?? 50) / 100) * 0.95,
      );
      gl.uniform1f(this.uniforms.u_grain, adj.grain / 100);
      gl.uniform2f(
        this.uniforms.u_grainParams,
        1 + ((adj.grainSize ?? 25) / 100) * 2.5,
        (adj.grainRoughness ?? 50) / 100,
      );
      gl.uniform1f(this.uniforms.u_motionBlur, adj.motionBlur ?? 0);
      gl.uniform1f(this.uniforms.u_glow, (adj.glow ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_duotone, (adj.duotone ?? 0) / 100);
      const duoDark = hexToRgb01(adj.duotoneDark ?? '#0f172a', [0.06, 0.09, 0.16]);
      const duoLight = hexToRgb01(adj.duotoneLight ?? '#38bdf8', [0.22, 0.74, 0.97]);
      gl.uniform3f(this.uniforms.u_duotoneDark, duoDark[0], duoDark[1], duoDark[2]);
      gl.uniform3f(this.uniforms.u_duotoneLight, duoLight[0], duoLight[1], duoLight[2]);
      gl.uniform1f(this.uniforms.u_sepia, (adj.sepia ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_halftone, (adj.halftone ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_pixelate, (adj.pixelate ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_invert, (adj.invert ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_grayscale, (adj.grayscale ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_chromaticAberration, (adj.chromaticAberration ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_perspectiveV, (adj.perspectiveV ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_perspectiveH, (adj.perspectiveH ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_lensDistortion, (adj.lensDistortion ?? 0) / 100);
      gl.uniform1f(this.uniforms.u_defringe, (adj.defringe ?? 0) / 100);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const drawErr = gl.getError();
      if (drawErr !== gl.NO_ERROR || gl.isContextLost()) {
        throw new Error(`WebGL2 drawArrays failed (code ${drawErr})`);
      }

      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.clearRect(0, 0, width, height);
        outCtx.filter = adj.blur > 0 ? `blur(${adj.blur.toFixed(1)}px)` : 'none';
        outCtx.drawImage(this.canvas, 0, 0, width, height);
        outCtx.filter = 'none';
      }
      return out;
    } catch {
      return renderCanvas2DFallback(uploadSource, adj, cubeLut, lutIntensity, out, localMasks, width, height);
    }
  }

  dispose(): void {
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    }
    if (this.gl && !this.gl.isContextLost()) {
      if (this.imageTexture) this.gl.deleteTexture(this.imageTexture);
      if (this.lutTexture) this.gl.deleteTexture(this.lutTexture);
      if (this.curveTexture) this.gl.deleteTexture(this.curveTexture);
      if (this.brushMaskTexture) this.gl.deleteTexture(this.brushMaskTexture);
      if (this.program) this.gl.deleteProgram(this.program);
    }
    if (this.proxyCanvas) {
      this.proxyCanvas.width = 0;
      this.proxyCanvas.height = 0;
      this.proxyCanvas = null;
    }
    this.imageTexture = null;
    this.lutTexture = null;
    this.curveTexture = null;
    this.brushMaskTexture = null;
    this.program = null;
    this.gl = null;
    this.canvas = null;
    this.uploadedLutKey = null;
    this.uploadedCurveKey = null;
    this.uploadedBrushKey = null;
    this.contextLost = false;
    this.initialized = false;
  }
}

export function applyCubeLutToImageData(
  imageData: ImageData,
  cubeLut: CubeLutData,
  intensity: number,
): void {
  const { data } = imageData;
  const clamped = Math.max(0, Math.min(1, intensity));
  if (clamped <= 0.0001) return;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = sampleCubeLutRgb(
      data[i] / 255,
      data[i + 1] / 255,
      data[i + 2] / 255,
      cubeLut,
      clamped,
    );
    data[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
  }
}

function renderCanvas2DFallback(
  source: HTMLImageElement | HTMLCanvasElement,
  adjustments: ColorAdjustments,
  cubeLut: CubeLutData | null,
  lutIntensity: number,
  out: HTMLCanvasElement,
  localMasks?: PhotoLocalMask[],
  targetWidth?: number,
  targetHeight?: number,
): HTMLCanvasElement {
  const raw = getSourceDimensions(source);
  const capped = computeCappedDimensions(
    targetWidth ?? raw.width,
    targetHeight ?? raw.height,
    DEFAULT_INTERACTIVE_PREVIEW_MAX_EDGE,
  );
  const width = targetWidth ?? capped.width;
  const height = targetHeight ?? capped.height;
  if (out.width !== width) out.width = width;
  if (out.height !== height) out.height = height;

  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  try {
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = adjustments.blur > 0 ? `blur(${adjustments.blur.toFixed(1)}px)` : 'none';
    ctx.drawImage(source, 0, 0, width, height);
    ctx.filter = 'none';
  } catch {
    return out;
  }

  const nonBlur: ColorAdjustments = { ...adjustments, blur: 0 };
  const hasAdj = !isNeutralAdjustments(nonBlur);
  const hasLut = Boolean(cubeLut && lutIntensity > 0.0001);
  const hasMasks = hasActiveLocalMasks(localMasks);
  if (hasAdj || hasLut || hasMasks) {
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      if (hasAdj) applyColorGradingToImageData(imgData, nonBlur);
      if (hasMasks) applyLocalMasksToImageData(imgData, localMasks);
      if (hasLut && cubeLut) {
        applyCubeLutToImageData(imgData, cubeLut, lutIntensity);
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Tainted or OOM Canvas2D fallback: leave cleanly drawn source image intact
    }
  }
  return out;
}

export const webgl2AdjustmentRenderer = new WebGL2AdjustmentRenderer();
