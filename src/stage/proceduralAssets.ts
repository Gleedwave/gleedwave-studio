import * as THREE from 'three';
import type { PrimitiveKind, StageText3DConfig } from './types';

/**
 * Generates a photorealistic procedural studio softbox environment texture
 * using PMREMGenerator. 100% client-side, zero external HDRI downloads, COEP-safe.
 */
export function createStudioEnvironmentTexture(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#1a2234');

  // Ceiling overhead softbox
  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.6), side: THREE.DoubleSide }),
  );
  topPanel.position.set(0, 7.5, 0);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  // Warm key softbox strip (right-front)
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff7ed').multiplyScalar(3.2), side: THREE.DoubleSide }),
  );
  keyPanel.position.set(7.5, 3.2, 4.5);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  // Cool fill softbox strip (left)
  const fillPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 5.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#dbeafe').multiplyScalar(2.1), side: THREE.DoubleSide }),
  );
  fillPanel.position.set(-7.5, 2.4, 2.5);
  fillPanel.lookAt(0, 0, 0);
  envScene.add(fillPanel);

  // Rim kicker strip (back)
  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 3.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#bae6fd').multiplyScalar(2.8), side: THREE.DoubleSide }),
  );
  rimPanel.position.set(-1.5, 4.0, -7.8);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  // Subtle floor bounce card
  const floorCard = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#64748b').multiplyScalar(0.55), side: THREE.DoubleSide }),
  );
  floorCard.position.set(0, -5, 0);
  floorCard.rotation.x = -Math.PI / 2;
  envScene.add(floorCard);

  const rt = pmrem.fromScene(envScene, 0.035);
  // Dispose temporary scene resources
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
  pmrem.dispose();
  return rt.texture;
}

/**
 * Creates a smooth vertical gradient texture for the stage backdrop.
 */
export function createGradientTexture(
  topColor: string,
  bottomColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, topColor || '#f8fafc');
    grad.addColorStop(1, bottomColor || '#dde6f2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const proceduralTextureCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

/**
 * Generates reusable procedural wood-grain or brushed-metal textures.
 */
export function getProceduralMaterialTextures(
  kind: 'brushed' | 'wood',
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const existing = proceduralTextureCache.get(kind);
  if (existing) return existing;

  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (cctx && bctx) {
    if (kind === 'brushed') {
      cctx.fillStyle = '#d4dbe4';
      cctx.fillRect(0, 0, size, size);
      bctx.fillStyle = '#808080';
      bctx.fillRect(0, 0, size, size);

      // Deterministic pseudo-random streaks for brushed anisotropy feel
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 900; i += 1) {
        const y = rand() * size;
        const alpha = 0.04 + rand() * 0.09;
        const shade = rand() > 0.5 ? 255 : 40;
        cctx.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
        cctx.fillRect(0, y, size, 1 + rand() * 1.4);
        bctx.fillStyle = `rgba(${shade},${shade},${shade},${alpha * 1.5})`;
        bctx.fillRect(0, y, size, 1);
      }
    } else {
      // Procedural warm walnut/oak wood grain
      cctx.fillStyle = '#c89b72';
      cctx.fillRect(0, 0, size, size);
      bctx.fillStyle = '#808080';
      bctx.fillRect(0, 0, size, size);

      for (let y = 0; y < size; y += 2) {
        const wave =
          Math.sin(y * 0.045) * 0.5 +
          Math.sin(y * 0.13 + 1.4) * 0.3 +
          Math.sin(y * 0.27) * 0.2;
        const band = Math.floor(175 + wave * 34);
        const r = Math.min(255, Math.max(85, band + 18));
        const g = Math.min(255, Math.max(60, Math.floor(band * 0.72)));
        const b = Math.min(255, Math.max(40, Math.floor(band * 0.48)));
        cctx.fillStyle = `rgb(${r},${g},${b})`;
        cctx.fillRect(0, y, size, 2);

        const bumpVal = Math.floor(128 + wave * 55);
        bctx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        bctx.fillRect(0, y, size, 2);
      }

      // Fine grain fibers
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 420; i += 1) {
        const y = rand() * size;
        cctx.fillStyle = `rgba(68, 36, 16, ${0.06 + rand() * 0.08})`;
        cctx.fillRect(0, y, size, 1);
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  const entry = { map, bump };
  proceduralTextureCache.set(kind, entry);
  return entry;
}

/**
 * Builds a seamless curved studio cyclorama sweep geometry (floor -> curve -> back wall).
 */
export function createCycloramaGeometry(
  width = 16,
  floorDepth = 8,
  wallHeight = 9,
  curveRadius = 3.2,
  curveSegments = 24,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  // Front edge of floor (+Z) to start of curve
  const zFront = floorDepth * 0.55;
  const zCurveCenter = -floorDepth * 0.45 + curveRadius;
  pts.push(new THREE.Vector2(zFront, 0));

  for (let i = 0; i <= curveSegments; i += 1) {
    const t = i / curveSegments;
    const angle = -Math.PI / 2 - t * (Math.PI / 2); // -90deg (bottom) to -180deg (back)
    const z = zCurveCenter + Math.cos(angle) * curveRadius;
    const y = curveRadius + Math.sin(angle) * curveRadius;
    pts.push(new THREE.Vector2(z, y));
  }
  // Top edge of back wall
  pts.push(new THREE.Vector2(zCurveCenter - curveRadius, wallHeight));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const halfW = width / 2;
  const totalV = pts.length - 1;

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const v = i / totalV;
    positions.push(-halfW, p.y, p.x);
    uvs.push(0, v);
    positions.push(halfW, p.y, p.x);
    uvs.push(1, v);
  }

  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, d);
    indices.push(a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Compact 5x7 bitmap glyph map for 100% offline, zero-font-download extruded 3D text
const GLYPHS_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

/**
 * Builds true 3D beveled extruded text geometry completely client-side
 * without loading external JSON font assets (100% COEP-safe & zero network).
 */
export function createExtrudedText3DGeometry(
  config: StageText3DConfig = { text: 'STAGE', depth: 0.28, bevelSize: 0.025 },
): THREE.BufferGeometry {
  const cleanText = (config.text || 'STAGE').toUpperCase().slice(0, 18);
  const cell = 0.095;
  const charAdvance = cell * 6.0;
  const shapes: THREE.Shape[] = [];

  for (let cIdx = 0; cIdx < cleanText.length; cIdx += 1) {
    const ch = cleanText[cIdx];
    const glyph = GLYPHS_5X7[ch] ?? GLYPHS_5X7[' '];
    const baseX = cIdx * charAdvance;

    // Merge contiguous horizontal runs per row for cleaner bevels & fewer vertices
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row];
      let col = 0;
      while (col < line.length) {
        if (line[col] === '1') {
          const startCol = col;
          while (col < line.length && line[col] === '1') {
            col += 1;
          }
          const runLen = col - startCol;
          const x0 = baseX + startCol * cell;
          const y0 = (6 - row) * cell;
          const w = runLen * cell + 0.002;
          const h = cell + 0.002;
          const shape = new THREE.Shape();
          shape.moveTo(x0, y0);
          shape.lineTo(x0 + w, y0);
          shape.lineTo(x0 + w, y0 + h);
          shape.lineTo(x0, y0 + h);
          shape.closePath();
          shapes.push(shape);
        } else {
          col += 1;
        }
      }
    }
  }

  if (shapes.length === 0) {
    const fallback = new THREE.BoxGeometry(1, 0.4, 0.2);
    return fallback;
  }

  const depth = Math.max(0.04, Math.min(1.5, config.depth || 0.28));
  const bevel = Math.max(0, Math.min(0.05, config.bevelSize ?? 0.02));
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: bevel > 0.001,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

export function createPrimitiveGeometry(
  kind: PrimitiveKind,
  text3d?: StageText3DConfig,
  imageAspect = 1.5,
): THREE.BufferGeometry {
  switch (kind) {
    case 'box':
      return new THREE.BoxGeometry(1.2, 1.2, 1.2, 2, 2, 2);
    case 'sphere':
      return new THREE.SphereGeometry(0.85, 64, 48);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.75, 0.75, 1.4, 48, 1);
    case 'cone':
      return new THREE.ConeGeometry(0.82, 1.5, 48, 1);
    case 'torus':
      return new THREE.TorusGeometry(0.75, 0.26, 32, 80);
    case 'torusKnot':
      return new THREE.TorusKnotGeometry(0.82, 0.26, 180, 32);
    case 'plane': {
      const geo = new THREE.PlaneGeometry(2.4, 2.4, 1, 1);
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
    case 'text3d':
      return createExtrudedText3DGeometry(text3d);
    case 'cyclorama':
      return createCycloramaGeometry();
    case 'imagePlane': {
      const h = 1.8;
      const w = Math.max(0.4, Math.min(4.5, h * imageAspect));
      return new THREE.PlaneGeometry(w, h, 1, 1);
    }
  }
}

/**
 * Infinite-feeling subtle fading ground grid with X (red) and Z (blue) axis lines.
 */
export function createInfiniteGroundGrid(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(160, 160, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uGridColor: { value: new THREE.Color('#94a3b8') },
      uMajorColor: { value: new THREE.Color('#64748b') },
      uAxisXColor: { value: new THREE.Color('#ef4444') },
      uAxisZColor: { value: new THREE.Color('#3b82f6') },
      uFadeDist: { value: 36.0 },
      uOpacity: { value: 0.42 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uGridColor;
      uniform vec3 uMajorColor;
      uniform vec3 uAxisXColor;
      uniform vec3 uAxisZColor;
      uniform float uFadeDist;
      uniform float uOpacity;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float scale) {
        vec2 p = coord / scale;
        vec2 grid = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        float line = min(grid.x, grid.y);
        return 1.0 - min(line, 1.0);
      }

      void main() {
        float dist = length(vWorldPos.xz);
        float fade = 1.0 - smoothstep(uFadeDist * 0.28, uFadeDist, dist);
        if (fade <= 0.002) discard;

        float minor = gridLine(vWorldPos.xz, 0.5);
        float major = gridLine(vWorldPos.xz, 2.0);

        vec3 color = mix(uGridColor, uMajorColor, major);
        float alpha = max(minor * 0.35, major * 0.72);

        // Axis highlights
        float xAxis = 1.0 - min(abs(vWorldPos.z) / max(fwidth(vWorldPos.z) * 1.4, 0.004), 1.0);
        float zAxis = 1.0 - min(abs(vWorldPos.x) / max(fwidth(vWorldPos.x) * 1.4, 0.004), 1.0);
        if (xAxis > 0.1) {
          color = mix(color, uAxisXColor, xAxis);
          alpha = max(alpha, xAxis * 0.85);
        }
        if (zAxis > 0.1) {
          color = mix(color, uAxisZColor, zAxis);
          alpha = max(alpha, zAxis * 0.85);
        }

        gl_FragColor = vec4(color, alpha * fade * uOpacity);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.001;
  mesh.renderOrder = -1;
  mesh.name = '__stage_infinite_grid__';
  return mesh;
}
