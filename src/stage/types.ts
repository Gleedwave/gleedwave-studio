export type TransformMode = 'select' | 'translate' | 'rotate' | 'scale';
export type TransformSpace = 'world' | 'local';
export type ShadingMode = 'solid' | 'wireframe' | 'rendered';
export type AspectRatioPreset = 'free' | '16:9' | '9:16' | '1:1' | '4:5';

export type PrimitiveKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'torusKnot'
  | 'plane'
  | 'text3d'
  | 'cyclorama'
  | 'imagePlane';

export type LightKind = 'area' | 'point' | 'spot' | 'directional';

export type SceneNodeKind =
  | 'primitive'
  | 'group'
  | 'imported'
  | 'light'
  | 'camera';

export type Vec3 = [number, number, number];

export type MaterialPresetId =
  | 'matte-plastic'
  | 'brushed-metal'
  | 'chrome'
  | 'frosted-glass'
  | 'ceramic'
  | 'wood';

export type PbrMapSlot =
  | 'baseColor'
  | 'normal'
  | 'roughness'
  | 'metalness'
  | 'ao'
  | 'emissive';

export interface StageMaterialConfig {
  color: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  opacity: number;
  transmission: number;
  ior: number;
  emissive: string;
  emissiveIntensity: number;
  /** BaseColor / Albedo texture map (sRGB) */
  textureDataUrl?: string | null;
  /** Tangent-space Normal map (linear) */
  normalMapDataUrl?: string | null;
  normalScale?: number;
  /** Linear Roughness map */
  roughnessMapDataUrl?: string | null;
  /** Linear Metalness map */
  metalnessMapDataUrl?: string | null;
  /** Ambient Occlusion map (linear, UV0) */
  aoMapDataUrl?: string | null;
  aoMapIntensity?: number;
  /** Emissive color map (sRGB) */
  emissiveMapDataUrl?: string | null;
  textureRepeat?: number;
  proceduralTexture?: 'none' | 'brushed' | 'wood';
}

export interface StageLightConfig {
  lightKind: LightKind;
  color: string;
  intensity: number;
  distance: number;
  angle: number; // radians for spot
  penumbra: number;
  castShadow: boolean;
}

export interface StageCameraNodeConfig {
  focalLength: number; // 24..85mm
  fov: number;
  near: number;
  far: number;
  lookAt: Vec3;
}

export interface StageText3DConfig {
  text: string;
  depth: number;
  bevelSize: number;
}

export interface StageNode {
  id: string;
  name: string;
  kind: SceneNodeKind;
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  position: Vec3;
  rotation: Vec3; // degrees in UI/serialized state
  scale: Vec3;
  primitive?: PrimitiveKind;
  material?: StageMaterialConfig;
  light?: StageLightConfig;
  camera?: StageCameraNodeConfig;
  text3d?: StageText3DConfig;
  /** File metadata for imported meshes (geometry lives in runtime cache) */
  importedFileName?: string;
  /**
   * Remote CC0 library model (R2) this imported node was created from. Lets the
   * mesh be re-fetched after a reload, since geometry itself isn't serialized.
   */
  libraryUrl?: string;
  /** Bumped when a library mesh finishes (re)loading so the viewport rebuilds the node. */
  importedRev?: number;
  /** Optional image data URL for image planes */
  imageDataUrl?: string;
  imageAspect?: number;
}

export type LightingPresetId =
  | 'studio-softbox'
  | 'dramatic-rim'
  | 'golden-hour'
  | 'product-clean-white'
  | 'dark-moody';

export type BackgroundType =
  | 'solid'
  | 'gradient'
  | 'transparent'
  | 'cyclorama'
  | 'image';

export interface EnvironmentConfig {
  lightingPreset: LightingPresetId;
  envRotation: number; // 0..360 deg
  envIntensity: number; // 0..3
  exposure: number; // 0.5..2.0
  backgroundType: BackgroundType;
  bgColor: string;
  bgGradientTop: string;
  bgGradientBottom: string;
  cycloramaColor: string;
  bgImageUrl?: string | null;
  showGrid: boolean;
  contactShadows: boolean;
  /** Remote CC0 Poly Haven 1K HDRI (R2). Unset → built-in procedural studio environment. */
  hdriUrl?: string | null;
  hdriName?: string | null;
  /** Also draw the HDRI as the scene background. */
  hdriBackground?: boolean;
}

export interface CameraViewConfig {
  focalLength: number; // 24..85mm
  fov: number; // synced with focalLength (35mm sensor: 24mm height)
  dofEnabled: boolean;
  dofAperture: number; // 0.0002 .. 0.005
  dofFocusDistance: number; // 1 .. 20
  ruleOfThirds: boolean;
  activeCameraId: string | null;
  cameraViewActive: boolean;
}

export type AnimationPresetMode =
  | 'keyframes'
  | 'turntable-360'
  | 'camera-orbit'
  | 'camera-push-in'
  | 'object-float-spin';

export type EasingType = 'linear' | 'ease-in-out';

export interface StageKeyframe {
  id: string;
  nodeId: string;
  time: number; // seconds, 0..duration
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
  easing: EasingType;
}

export interface AnimationConfig {
  mode: AnimationPresetMode;
  duration: number; // seconds (default 6, max 10)
  fps: 24 | 30 | 60;
  loop: boolean;
  keyframes: StageKeyframe[];
}

export interface StageSceneState {
  schemaVersion: number;
  nodes: StageNode[];
  environment: EnvironmentConfig;
  camera: CameraViewConfig;
  shading: ShadingMode;
  aspectRatio: AspectRatioPreset;
  animation: AnimationConfig;
}

export type StillResolution = '1K' | '2K' | '4K';
export type StillFormat = 'png' | 'jpeg' | 'webp';

export interface StillRenderOptions {
  resolution: StillResolution;
  format: StillFormat;
  quality: number; // 0.1..1
  transparent: boolean;
  aspectRatio: AspectRatioPreset;
}

export type TurntableAspectPreset = '1:1' | '9:16' | '16:9';
export type TurntableBackgroundMode = 'studio-dark' | 'transparent' | 'solid';
export type TurntableDirection = 'cw' | 'ccw';

export interface TurntableExportConfig {
  aspect: TurntableAspectPreset;
  backgroundMode: TurntableBackgroundMode;
  backgroundColor: string;
  direction: TurntableDirection;
}

export interface VideoExportOptions {
  format: 'webm' | 'mp4';
  fps: 24 | 30 | 60;
  duration: number;
  resolution: '720p' | '1080p';
  aspectRatio: AspectRatioPreset;
  turntable?: TurntableExportConfig;
}

export interface VideoExportResult {
  blob: Blob;
  actualFormat: 'webm' | 'mp4';
  mimeType: string;
  width: number;
  height: number;
  duration: number;
  fps: number;
  fallbackNote?: string;
}

export interface MaterialPresetDefinition {
  id: MaterialPresetId;
  label: string;
  swatch: string;
  config: Partial<StageMaterialConfig>;
}

export const MATERIAL_PRESETS: MaterialPresetDefinition[] = [
  {
    id: 'matte-plastic',
    label: 'Matte Plastic',
    swatch: '#3b82f6',
    config: {
      roughness: 0.62,
      metalness: 0.02,
      clearcoat: 0.05,
      clearcoatRoughness: 0.4,
      opacity: 1,
      transmission: 0,
      ior: 1.46,
      emissiveIntensity: 0,
      proceduralTexture: 'none',
    },
  },
  {
    id: 'brushed-metal',
    label: 'Brushed Metal',
    swatch: '#94a3b8',
    config: {
      color: '#cbd5e1',
      roughness: 0.3,
      metalness: 0.92,
      clearcoat: 0.15,
      clearcoatRoughness: 0.25,
      opacity: 1,
      transmission: 0,
      ior: 1.5,
      emissiveIntensity: 0,
      proceduralTexture: 'brushed',
    },
  },
  {
    id: 'chrome',
    label: 'Chrome',
    swatch: '#e2e8f0',
    config: {
      color: '#f1f5f9',
      roughness: 0.05,
      metalness: 1.0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.05,
      opacity: 1,
      transmission: 0,
      ior: 1.5,
      emissiveIntensity: 0,
      proceduralTexture: 'none',
    },
  },
  {
    id: 'frosted-glass',
    label: 'Frosted Glass',
    swatch: '#bae6fd',
    config: {
      color: '#e0f2fe',
      roughness: 0.18,
      metalness: 0.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.1,
      opacity: 0.88,
      transmission: 0.88,
      ior: 1.52,
      emissiveIntensity: 0,
      proceduralTexture: 'none',
    },
  },
  {
    id: 'ceramic',
    label: 'Ceramic',
    swatch: '#f8fafc',
    config: {
      color: '#f8fafc',
      roughness: 0.14,
      metalness: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      opacity: 1,
      transmission: 0,
      ior: 1.5,
      emissiveIntensity: 0,
      proceduralTexture: 'none',
    },
  },
  {
    id: 'wood',
    label: 'Wood',
    swatch: '#92400e',
    config: {
      color: '#b47449',
      roughness: 0.66,
      metalness: 0.0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.35,
      opacity: 1,
      transmission: 0,
      ior: 1.5,
      emissiveIntensity: 0,
      proceduralTexture: 'wood',
    },
  },
];

export interface LightingPresetDefinition {
  id: LightingPresetId;
  label: string;
  description: string;
  ambientColor: string;
  ambientIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: Vec3;
  fillColor: string;
  fillIntensity: number;
  fillPos: Vec3;
  rimColor: string;
  rimIntensity: number;
  rimPos: Vec3;
  envIntensity: number;
  exposure: number;
  suggestedBg: {
    backgroundType: BackgroundType;
    bgColor: string;
    bgGradientTop: string;
    bgGradientBottom: string;
    cycloramaColor: string;
  };
}

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetDefinition> = {
  'studio-softbox': {
    id: 'studio-softbox',
    label: 'Studio Softbox',
    description: 'Balanced diffused three-point product studio rig',
    ambientColor: '#ffffff',
    ambientIntensity: 0.45,
    hemiSky: '#f0f7ff',
    hemiGround: '#cbd5e1',
    hemiIntensity: 0.7,
    keyColor: '#ffffff',
    keyIntensity: 2.1,
    keyPos: [4.5, 7.2, 5.2],
    fillColor: '#dbeafe',
    fillIntensity: 0.9,
    fillPos: [-5.5, 4.0, 3.2],
    rimColor: '#93c5fd',
    rimIntensity: 1.15,
    rimPos: [-3.2, 5.0, -5.5],
    envIntensity: 1.15,
    exposure: 1.05,
    suggestedBg: {
      backgroundType: 'gradient',
      bgColor: '#eef2f7',
      bgGradientTop: '#f8fafc',
      bgGradientBottom: '#dde6f2',
      cycloramaColor: '#eef2f7',
    },
  },
  'dramatic-rim': {
    id: 'dramatic-rim',
    label: 'Dramatic Rim',
    description: 'High-contrast cyan/blue edge kickers with sculpted key',
    ambientColor: '#94a3b8',
    ambientIntensity: 0.2,
    hemiSky: '#38bdf8',
    hemiGround: '#0f172a',
    hemiIntensity: 0.35,
    keyColor: '#e0f2fe',
    keyIntensity: 1.4,
    keyPos: [3.8, 5.6, 3.8],
    fillColor: '#1d4ed8',
    fillIntensity: 0.55,
    fillPos: [-4.8, 2.6, 2.2],
    rimColor: '#38bdf8',
    rimIntensity: 3.1,
    rimPos: [-3.5, 4.8, -5.0],
    envIntensity: 0.85,
    exposure: 1.1,
    suggestedBg: {
      backgroundType: 'gradient',
      bgColor: '#0b1120',
      bgGradientTop: '#141e33',
      bgGradientBottom: '#070b14',
      cycloramaColor: '#111827',
    },
  },
  'golden-hour': {
    id: 'golden-hour',
    label: 'Golden Hour',
    description: 'Warm sunset key with soft twilight sky fill',
    ambientColor: '#fef3c7',
    ambientIntensity: 0.35,
    hemiSky: '#fed7aa',
    hemiGround: '#475569',
    hemiIntensity: 0.65,
    keyColor: '#fbbf24',
    keyIntensity: 2.6,
    keyPos: [6.8, 3.8, 4.2],
    fillColor: '#93c5fd',
    fillIntensity: 0.7,
    fillPos: [-5.2, 4.2, 2.0],
    rimColor: '#fb923c',
    rimIntensity: 1.65,
    rimPos: [-4.2, 3.2, -5.2],
    envIntensity: 1.0,
    exposure: 1.08,
    suggestedBg: {
      backgroundType: 'gradient',
      bgColor: '#29211d',
      bgGradientTop: '#3c2a21',
      bgGradientBottom: '#161318',
      cycloramaColor: '#f5ebe0',
    },
  },
  'product-clean-white': {
    id: 'product-clean-white',
    label: 'Product Clean White',
    description: 'Bright e-commerce high-key wrap lighting on clean white',
    ambientColor: '#ffffff',
    ambientIntensity: 0.72,
    hemiSky: '#ffffff',
    hemiGround: '#e2e8f0',
    hemiIntensity: 0.95,
    keyColor: '#ffffff',
    keyIntensity: 2.0,
    keyPos: [4.0, 8.2, 5.0],
    fillColor: '#ffffff',
    fillIntensity: 1.25,
    fillPos: [-5.0, 5.2, 4.5],
    rimColor: '#f8fafc',
    rimIntensity: 0.9,
    rimPos: [0, 6.0, -6.0],
    envIntensity: 1.35,
    exposure: 1.12,
    suggestedBg: {
      backgroundType: 'cyclorama',
      bgColor: '#ffffff',
      bgGradientTop: '#ffffff',
      bgGradientBottom: '#f1f5f9',
      cycloramaColor: '#f8fafc',
    },
  },
  'dark-moody': {
    id: 'dark-moody',
    label: 'Dark Moody',
    description: 'Low-key luxury spotlighting with specular highlights',
    ambientColor: '#64748b',
    ambientIntensity: 0.14,
    hemiSky: '#334155',
    hemiGround: '#020617',
    hemiIntensity: 0.25,
    keyColor: '#fef9c3',
    keyIntensity: 2.45,
    keyPos: [3.2, 7.2, 3.4],
    fillColor: '#6366f1',
    fillIntensity: 0.35,
    fillPos: [-5.5, 2.2, 2.0],
    rimColor: '#a855f7',
    rimIntensity: 1.8,
    rimPos: [-3.0, 4.5, -5.2],
    envIntensity: 0.65,
    exposure: 1.05,
    suggestedBg: {
      backgroundType: 'solid',
      bgColor: '#090c14',
      bgGradientTop: '#111827',
      bgGradientBottom: '#030712',
      cycloramaColor: '#0f172a',
    },
  },
};

export const STUDIO_SWATCHES = [
  { name: 'Cobalt', hex: '#2563eb' },
  { name: 'Slate', hex: '#334155' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Porcelain', hex: '#e2e8f0' },
  { name: 'Amber', hex: '#d97706' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Obsidian', hex: '#111827' },
];

export const ASPECT_RATIO_VALUES: Record<AspectRatioPreset, number | null> = {
  free: null,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
};

export function focalLengthToFov(focalLengthMm: number): number {
  const clamped = Math.max(12, Math.min(200, focalLengthMm));
  // 35mm full-frame sensor height = 24mm
  return Number(((2 * Math.atan(24 / (2 * clamped)) * 180) / Math.PI).toFixed(1));
}

export function fovToFocalLength(fovDeg: number): number {
  const clamped = Math.max(10, Math.min(120, fovDeg));
  const rad = (clamped * Math.PI) / 180;
  return Number((24 / (2 * Math.tan(rad / 2))).toFixed(1));
}

export function createDefaultMaterial(color = '#2563eb'): StageMaterialConfig {
  return {
    color,
    roughness: 0.22,
    metalness: 0.25,
    clearcoat: 0.15,
    clearcoatRoughness: 0.18,
    opacity: 1,
    transmission: 0,
    ior: 1.5,
    emissive: '#000000',
    emissiveIntensity: 0,
    textureDataUrl: null,
    textureRepeat: 1,
    proceduralTexture: 'none',
  };
}

export function makeNodeId(prefix = 'node'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultSceneState(): StageSceneState {
  return {
    schemaVersion: 2,
    nodes: [
      {
        id: 'hero-pedestal',
        name: 'Display Plinth',
        kind: 'primitive',
        primitive: 'cylinder',
        parentId: null,
        visible: true,
        locked: false,
        position: [0, 0.18, 0],
        rotation: [0, 0, 0],
        scale: [1.55, 0.36, 1.55],
        material: {
          ...createDefaultMaterial('#e2e8f0'),
          roughness: 0.38,
          metalness: 0.08,
          clearcoat: 0.25,
        },
      },
      {
        id: 'hero-sculpture',
        name: 'Hero Sculpture',
        kind: 'primitive',
        primitive: 'torusKnot',
        parentId: null,
        visible: true,
        locked: false,
        position: [0, 1.38, 0],
        rotation: [0, 22, 0],
        scale: [0.82, 0.82, 0.82],
        material: {
          ...createDefaultMaterial('#2563eb'),
          roughness: 0.18,
          metalness: 0.45,
          clearcoat: 0.45,
          clearcoatRoughness: 0.12,
        },
      },
      {
        id: 'accent-orb',
        name: 'Frosted Orb',
        kind: 'primitive',
        primitive: 'sphere',
        parentId: null,
        visible: true,
        locked: false,
        position: [1.55, 0.46, 0.65],
        rotation: [0, 0, 0],
        scale: [0.46, 0.46, 0.46],
        material: {
          ...createDefaultMaterial('#bae6fd'),
          roughness: 0.16,
          metalness: 0.0,
          clearcoat: 0.7,
          opacity: 0.9,
          transmission: 0.86,
          ior: 1.52,
        },
      },
      {
        id: 'key-light-1',
        name: 'Key Softbox',
        kind: 'light',
        parentId: null,
        visible: true,
        locked: false,
        position: [3.6, 4.8, 3.8],
        rotation: [-45, 35, 0],
        scale: [1, 1, 1],
        light: {
          lightKind: 'area',
          color: '#ffffff',
          intensity: 1.6,
          distance: 18,
          angle: Math.PI / 4,
          penumbra: 0.5,
          castShadow: true,
        },
      },
      {
        id: 'studio-cam-1',
        name: 'Studio Camera',
        kind: 'camera',
        parentId: null,
        visible: true,
        locked: false,
        position: [3.8, 2.35, 4.7],
        rotation: [-14, 38, 0],
        scale: [1, 1, 1],
        camera: {
          focalLength: 38,
          fov: focalLengthToFov(38),
          near: 0.1,
          far: 150,
          lookAt: [0, 1.0, 0],
        },
      },
    ],
    environment: {
      lightingPreset: 'studio-softbox',
      envRotation: 0,
      envIntensity: 1.15,
      exposure: 1.05,
      backgroundType: 'gradient',
      bgColor: '#eef2f7',
      bgGradientTop: '#f8fafc',
      bgGradientBottom: '#dde6f2',
      cycloramaColor: '#eef2f7',
      showGrid: true,
      contactShadows: true,
    },
    camera: {
      focalLength: 38,
      fov: focalLengthToFov(38),
      dofEnabled: false,
      dofAperture: 0.0012,
      dofFocusDistance: 5.8,
      ruleOfThirds: false,
      activeCameraId: 'studio-cam-1',
      cameraViewActive: false,
    },
    shading: 'rendered',
    aspectRatio: 'free',
    animation: {
      mode: 'turntable-360',
      duration: 6,
      fps: 30,
      loop: true,
      keyframes: [],
    },
  };
}

export function normalizeStageState(raw: unknown): StageSceneState {
  const defaults = createDefaultSceneState();
  if (!raw || typeof raw !== 'object') return defaults;
  const r = raw as Partial<StageSceneState>;
  if (r.schemaVersion !== 2 || !Array.isArray(r.nodes) || r.nodes.length === 0) {
    // Gracefully migrate legacy v1 stage state (single shape/color)
    const legacy = raw as {
      color?: string;
      roughness?: number;
      metalness?: number;
      backgroundMode?: string;
    };
    if (typeof legacy.color === 'string') {
      const migrated = createDefaultSceneState();
      const hero = migrated.nodes.find((n) => n.id === 'hero-sculpture');
      if (hero && hero.material) {
        hero.material.color = legacy.color;
        if (typeof legacy.roughness === 'number') {
          hero.material.roughness = legacy.roughness;
        }
        if (typeof legacy.metalness === 'number') {
          hero.material.metalness = legacy.metalness;
        }
      }
      if (legacy.backgroundMode === 'transparent') {
        migrated.environment.backgroundType = 'transparent';
      } else if (legacy.backgroundMode === 'dark') {
        migrated.environment.lightingPreset = 'dark-moody';
        migrated.environment.backgroundType = 'solid';
        migrated.environment.bgColor = '#090c14';
      }
      return migrated;
    }
    return defaults;
  }

  return {
    schemaVersion: 2,
    nodes: r.nodes.map((node) => ({
      ...node,
      parentId: node.parentId ?? null,
      visible: node.visible !== false,
      locked: Boolean(node.locked),
      position: Array.isArray(node.position) && node.position.length === 3 ? node.position : [0, 0, 0],
      rotation: Array.isArray(node.rotation) && node.rotation.length === 3 ? node.rotation : [0, 0, 0],
      scale: Array.isArray(node.scale) && node.scale.length === 3 ? node.scale : [1, 1, 1],
    })),
    environment: {
      ...defaults.environment,
      ...(r.environment ?? {}),
    },
    camera: {
      ...defaults.camera,
      ...(r.camera ?? {}),
    },
    shading: r.shading ?? defaults.shading,
    aspectRatio: r.aspectRatio ?? defaults.aspectRatio,
    animation: {
      ...defaults.animation,
      ...(r.animation ?? {}),
      keyframes: Array.isArray(r.animation?.keyframes) ? r.animation.keyframes : [],
    },
  };
}
