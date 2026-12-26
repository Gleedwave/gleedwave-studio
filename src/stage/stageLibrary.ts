import * as THREE from 'three';
import type {
  EnvironmentConfig,
  LightKind,
  PrimitiveKind,
  SceneNodeKind,
  StageLightConfig,
  StageMaterialConfig,
  Vec3,
} from './types';

/**
 * Stage 3D Library — remote CC0 catalog served from Cloudflare R2
 * (https://templates.gleedwave.ai/stage/) plus built-in offline fallbacks.
 *
 * Every remote request is CORS-mode, credential-less (`crossOrigin="anonymous"`
 * semantics) so it works under the app's COEP: require-corp isolation.
 * Binary assets live in R2 only — never in dist/.
 */

const CANONICAL_BASE = 'https://templates.gleedwave.ai/stage';

export const STAGE_ASSETS_BASE: string =
  (import.meta.env.VITE_STAGE_ASSETS_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  CANONICAL_BASE;

/** Custom drag-and-drop payload type used by library cards → viewport. */
export const STAGE_ASSET_MIME = 'application/x-gleedwave-stage-asset';

/** JSON payload carried under {@link STAGE_ASSET_MIME} while dragging a library card. */
export interface StageAssetDropPayload {
  type: 'model';
  model: LibraryModel;
}

export const LIBRARY_CORS_MODE = 'anonymous' as const;

// ───────────────────────────── Manifest types ─────────────────────────────

export interface LibraryModel {
  id: string;
  name: string;
  category: string;
  tags: string[];
  url: string;
  thumbUrl?: string;
  sizeBytes: number;
  license: 'CC0';
  source: string;
  kit?: string;
}

export interface ModelsIndex {
  schema: number;
  generatedAt: string;
  counts: { models: number };
  categories: { name: string; count: number }[];
  groups: Record<string, LibraryModel[]>;
}

export interface LibraryHdri {
  id: string;
  name: string;
  category: string;
  tags: string[];
  url: string;
  thumbUrl?: string;
  sizeBytes: number;
  resolution: string;
  license: 'CC0';
  source: string;
}

export interface HdrisIndex {
  schema: number;
  counts: { hdris: number };
  hdris: LibraryHdri[];
}

type SceneNodeTemplate = {
  name: string;
  kind: Extract<SceneNodeKind, 'primitive' | 'light'>;
  primitive?: PrimitiveKind;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  material?: Partial<StageMaterialConfig>;
  light?: StageLightConfig;
};

export interface StarterSceneProp {
  modelId: string;
  name: string;
  url: string;
  sizeBytes?: number;
  position: Vec3;
  rotation: Vec3;
  /** Target largest dimension in world units. */
  size: number;
}

export interface StarterScene {
  id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  environment?: Partial<EnvironmentConfig>;
  nodes: SceneNodeTemplate[];
  props: StarterSceneProp[];
}

export interface ScenesIndex {
  schema: number;
  counts: { scenes: number };
  scenes: StarterScene[];
}

// ───────────────────────────── URL helpers ─────────────────────────────

/**
 * Manifests bake the canonical public base. If the app is pointed at another
 * bucket origin (VITE_STAGE_ASSETS_BASE_URL — staging, local verification),
 * rebase absolute canonical URLs onto it.
 */
export function resolveStageAssetUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith(CANONICAL_BASE) && STAGE_ASSETS_BASE !== CANONICAL_BASE) {
    return STAGE_ASSETS_BASE + url.slice(CANONICAL_BASE.length);
  }
  if (/^https?:\/\//i.test(url) || url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  return `${STAGE_ASSETS_BASE}/${url.replace(/^\/+/, '')}`;
}

// ───────────────────────────── Fetching ─────────────────────────────

const FETCH_TIMEOUT_MS = 9000;

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    window.clearTimeout(timer);
  }
}

const manifestCache = new Map<string, Promise<unknown>>();

function loadManifest<T>(name: string): Promise<T> {
  let pending = manifestCache.get(name);
  if (!pending) {
    pending = fetchWithTimeout(`${STAGE_ASSETS_BASE}/${name}`)
      .then((r) => r.json())
      .catch((err) => {
        manifestCache.delete(name); // allow retry after a failure
        throw err;
      });
    manifestCache.set(name, pending);
  }
  return pending as Promise<T>;
}

export function fetchModelsIndex(): Promise<ModelsIndex> {
  return loadManifest<ModelsIndex>('models-index.json');
}
export function fetchHdrisIndex(): Promise<HdrisIndex> {
  return loadManifest<HdrisIndex>('hdris-index.json');
}
export function fetchScenesIndex(): Promise<ScenesIndex> {
  return loadManifest<ScenesIndex>('scenes-index.json');
}

export function flattenModels(index: ModelsIndex): LibraryModel[] {
  const out: LibraryModel[] = [];
  for (const list of Object.values(index.groups)) out.push(...list);
  return out;
}

// ───────────────────────────── Remote loading ─────────────────────────────

const bufferCache = new Map<string, Promise<ArrayBuffer>>();

function fetchBuffer(url: string): Promise<ArrayBuffer> {
  let pending = bufferCache.get(url);
  if (!pending) {
    pending = fetchWithTimeout(url, 30000)
      .then((r) => r.arrayBuffer())
      .catch((err) => {
        bufferCache.delete(url);
        throw err;
      });
    bufferCache.set(url, pending);
    if (bufferCache.size > 40) {
      const oldest = bufferCache.keys().next().value;
      if (oldest !== undefined) bufferCache.delete(oldest);
    }
  }
  return pending;
}

function normalizeLibraryMesh(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = 2.0 / Math.max(size.x, size.y, size.z, 0.001);
    root.scale.multiplyScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  }
  wrapper.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return wrapper;
}

/**
 * Fetches a library .glb (CORS, no credentials) and parses it with the
 * lazy-loaded GLTFLoader. The mesh is normalised to 2 world units, sitting on y = 0.
 */
export async function loadLibraryModel(url: string): Promise<THREE.Group> {
  const [{ GLTFLoader }, buffer] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    fetchBuffer(url),
  ]);
  const loader = new GLTFLoader();
  loader.setCrossOrigin(LIBRARY_CORS_MODE);
  loader.setWithCredentials(false);
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    // Copy: parse may detach/transfer the buffer and the cache is reused for repeat inserts.
    loader.parse(buffer.slice(0), '', resolve, reject);
  });
  return normalizeLibraryMesh(gltf.scene);
}

/** Loads a Poly Haven .hdr as a PMREM-filtered environment texture. */
export async function loadHdriEnvironment(
  url: string,
  renderer: THREE.WebGLRenderer,
): Promise<{ envMap: THREE.Texture; source: THREE.Texture }> {
  const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js');
  const loader = new HDRLoader();
  loader.setCrossOrigin(LIBRARY_CORS_MODE);
  loader.setWithCredentials(false);
  const equirect = await loader.loadAsync(url);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(equirect);
  pmrem.dispose();
  return { envMap: rt.texture, source: equirect };
}

// ───────────────────────────── Placement defaults ─────────────────────────────

/** Target largest dimension (world units) when a model is inserted without a scene layout. */
const DEFAULT_SIZE_BY_CATEGORY: Record<string, number> = {
  Furniture: 1.6,
  Electronics: 1.0,
  'Food & Drink': 0.5,
  Nature: 1.8,
  'Architecture/City': 2.6,
  Vehicles: 1.8,
  'Props/Packaging': 0.9,
  'Geometric/Podiums': 1.2,
  'Characters/Simple': 1.3,
};

export function defaultInsertSize(category: string): number {
  return DEFAULT_SIZE_BY_CATEGORY[category] ?? 1.4;
}

// ───────────────────────────── Offline fallback scenes ─────────────────────────────

const prim = (
  name: string,
  primitive: PrimitiveKind,
  position: Vec3,
  scale: Vec3,
  material: Partial<StageMaterialConfig>,
  rotation: Vec3 = [0, 0, 0],
): SceneNodeTemplate => ({ name, kind: 'primitive', primitive, position, rotation, scale, material });

const lightNode = (
  name: string,
  lightKind: LightKind,
  position: Vec3,
  rotation: Vec3,
  intensity: number,
  color = '#ffffff',
  castShadow = true,
): SceneNodeTemplate => ({
  name,
  kind: 'light',
  position,
  rotation,
  scale: [1, 1, 1],
  light: { lightKind, color, intensity, distance: 18, angle: Math.PI / 4, penumbra: 0.55, castShadow },
});

const softRig = (key = 1.7): SceneNodeTemplate[] => [
  lightNode('Key Softbox', 'area', [3.6, 4.8, 3.8], [-45, 35, 0], key),
  lightNode('Fill Light', 'point', [-3.8, 2.6, 2.4], [0, 0, 0], 0.9, '#e0f2fe', false),
  lightNode('Rim Light', 'spot', [-2.4, 3.6, -3.4], [-35, -140, 0], 1.4),
];

/**
 * Procedural-only starter scenes bundled with the app so "Starter Scenes" keeps
 * working when R2 is unreachable. R2's scenes-index.json supersedes these.
 */
export const BUILTIN_STARTER_SCENES: StarterScene[] = [
  {
    id: 'product-hero-podium',
    name: 'Product Hero Podium',
    description: 'Classic plinth with a chrome hero shape, soft key and rim light.',
    category: 'Product',
    tags: ['product', 'podium', 'hero', 'clean'],
    environment: { backgroundType: 'gradient', bgGradientTop: '#f8fafc', bgGradientBottom: '#dde6f2', lightingPreset: 'studio-softbox' },
    nodes: [
      prim('Display Plinth', 'cylinder', [0, 0.18, 0], [1.55, 0.36, 1.55], { color: '#e2e8f0', roughness: 0.38, metalness: 0.08, clearcoat: 0.25 }),
      prim('Hero Sculpture', 'torusKnot', [0, 1.38, 0], [0.82, 0.82, 0.82], { color: '#2563eb', roughness: 0.18, metalness: 0.6, clearcoat: 0.5 }, [0, 22, 0]),
      prim('Frosted Orb', 'sphere', [1.55, 0.46, 0.65], [0.46, 0.46, 0.46], { color: '#bae6fd', roughness: 0.16, metalness: 0, clearcoat: 0.7, transmission: 0.86, opacity: 0.9 }),
      ...softRig(),
    ],
    props: [],
  },
  {
    id: 'cosmetics-trio-pedestals',
    name: 'Cosmetics Trio Pedestals',
    description: 'Three stepped pastel pedestals with pearl spheres on a warm cyclorama.',
    category: 'Product',
    tags: ['cosmetics', 'beauty', 'pedestal', 'pastel'],
    environment: { backgroundType: 'cyclorama', cycloramaColor: '#fde7e4', lightingPreset: 'product-clean-white' },
    nodes: [
      prim('Pedestal Low', 'cylinder', [-1.5, 0.25, 0.2], [0.9, 0.36, 0.9], { color: '#fbcfe8', roughness: 0.5, metalness: 0 }),
      prim('Pedestal Mid', 'cylinder', [0, 0.45, -0.2], [0.9, 0.64, 0.9], { color: '#fed7aa', roughness: 0.5, metalness: 0 }),
      prim('Pedestal High', 'cylinder', [1.5, 0.7, 0.2], [0.9, 1, 0.9], { color: '#ddd6fe', roughness: 0.5, metalness: 0 }),
      prim('Pearl A', 'sphere', [-1.5, 0.8, 0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
      prim('Pearl B', 'sphere', [0, 1.2, -0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
      prim('Pearl C', 'sphere', [1.5, 1.7, 0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
      ...softRig(1.9),
    ],
    props: [],
  },
  {
    id: 'geometric-still-life',
    name: 'Geometric Still Life',
    description: 'Minimal arrangement of box, cone, torus and sphere in muted tones.',
    category: 'Abstract',
    tags: ['geometric', 'minimal', 'still life', 'shapes'],
    environment: { backgroundType: 'solid', bgColor: '#e7e5e4', lightingPreset: 'product-clean-white' },
    nodes: [
      prim('Floor', 'plane', [0, 0.002, 0], [2.6, 1, 2.6], { color: '#f5f5f4', roughness: 0.85, metalness: 0, clearcoat: 0 }),
      prim('Block', 'box', [-1.1, 0.6, 0], [1, 1, 1], { color: '#78716c', roughness: 0.7, metalness: 0 }, [0, 18, 0]),
      prim('Cone', 'cone', [0.2, 0.75, -0.6], [0.8, 1, 0.8], { color: '#d97706', roughness: 0.45, metalness: 0.05 }),
      prim('Ring', 'torus', [1.2, 0.8, 0.5], [0.8, 0.8, 0.8], { color: '#0f766e', roughness: 0.3, metalness: 0.2 }, [75, 0, 0]),
      prim('Ball', 'sphere', [-0.2, 0.43, 1.0], [0.5, 0.5, 0.5], { color: '#fafaf9', roughness: 0.25, metalness: 0, clearcoat: 0.6 }),
      ...softRig(1.6),
    ],
    props: [],
  },
  {
    id: 'neon-dark-stage',
    name: 'Neon Dark Stage',
    description: 'Dark moody set with glowing rings and cyan/magenta spotlights.',
    category: 'Abstract',
    tags: ['neon', 'dark', 'glow', 'tech'],
    environment: { backgroundType: 'solid', bgColor: '#05060d', lightingPreset: 'dark-moody', envIntensity: 0.45, exposure: 1.1, showGrid: true },
    nodes: [
      prim('Stage Disc', 'cylinder', [0, 0.06, 0], [2, 0.12, 2], { color: '#111827', roughness: 0.25, metalness: 0.7 }),
      prim('Neon Ring Cyan', 'torus', [0, 1.1, 0], [1.2, 1.2, 1.2], { color: '#22d3ee', emissive: '#22d3ee', emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 }, [90, 0, 0]),
      prim('Neon Ring Magenta', 'torus', [0, 1.1, 0], [0.8, 0.8, 0.8], { color: '#f472b6', emissive: '#f472b6', emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 }, [90, 0, 0]),
      prim('Core Orb', 'sphere', [0, 1.1, 0], [0.32, 0.32, 0.32], { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.6, roughness: 0.2, metalness: 0 }),
      lightNode('Cyan Spot', 'spot', [-3, 3.6, 2.2], [-40, -50, 0], 2.6, '#22d3ee'),
      lightNode('Magenta Spot', 'spot', [3, 3.6, 2.2], [-40, 50, 0], 2.6, '#f472b6'),
    ],
    props: [],
  },
  {
    id: 'glass-spheres-showcase',
    name: 'Glass Spheres Showcase',
    description: 'Transmissive glass orbs of varying size catching golden-hour light.',
    category: 'Abstract',
    tags: ['glass', 'spheres', 'golden hour', 'materials'],
    environment: { backgroundType: 'gradient', bgGradientTop: '#fde68a', bgGradientBottom: '#fb923c', lightingPreset: 'golden-hour' },
    nodes: [
      prim('Floor', 'plane', [0, 0.002, 0], [2.6, 1, 2.6], { color: '#fef3c7', roughness: 0.4, metalness: 0, clearcoat: 0 }),
      prim('Orb Large', 'sphere', [-0.9, 0.85, 0], [1, 1, 1], { color: '#e0f2fe', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.95, opacity: 0.9, ior: 1.52 }),
      prim('Orb Medium', 'sphere', [0.8, 0.55, 0.4], [0.64, 0.64, 0.64], { color: '#fde68a', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.9, opacity: 0.9, ior: 1.45 }),
      prim('Orb Small', 'sphere', [0.1, 0.3, 1.1], [0.35, 0.35, 0.35], { color: '#fecaca', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.9, opacity: 0.9, ior: 1.6 }),
      lightNode('Sun', 'directional', [4, 3.2, 3], [-30, 55, 0], 2.4, '#ffd9a0'),
      lightNode('Sky Fill', 'point', [-3, 2.4, 3], [0, 0, 0], 0.8, '#bfdbfe', false),
    ],
    props: [],
  },
];
