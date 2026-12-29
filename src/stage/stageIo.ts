import * as THREE from 'three';
import type {
  AspectRatioPreset,
  StageMaterialConfig,
  StageSceneState,
  StillResolution,
  TurntableAspectPreset,
} from './types';
import { ASPECT_RATIO_VALUES, createDefaultMaterial, normalizeStageState } from './types';

export const STAGE_IMPORT_WARN_BYTES = 25 * 1024 * 1024; // 25 MiB
export const STAGE_IMPORT_MAX_BYTES = 100 * 1024 * 1024; // 100 MiB safety cap

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'alphaMap',
  'lightMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularMap',
  'transmissionMap',
  'thicknessMap',
] as const;

// Runtime registry for imported 3D meshes (GLB/GLTF/OBJ/STL) keyed by node ID
const importedObjectRegistry = new Map<string, THREE.Object3D>();

export function registerImportedObject(id: string, object: THREE.Object3D): void {
  const prev = importedObjectRegistry.get(id);
  if (prev && prev !== object) {
    disposeObject3D(prev);
  }
  importedObjectRegistry.set(id, object);
}

export function getImportedObject(id: string): THREE.Object3D | undefined {
  return importedObjectRegistry.get(id);
}

/**
 * Clones an Object3D and also clones its materials so per-node material edits
 * never mutate shared templates or sibling duplicates.
 */
export function cloneObjectWithClonedMaterials(src: THREE.Object3D): THREE.Object3D {
  const cloned = src.clone(true);
  cloned.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => m.clone());
    } else {
      mesh.material = mesh.material.clone();
    }
  });
  return cloned;
}

export function cloneImportedObject(sourceId: string, targetId: string): boolean {
  const src = importedObjectRegistry.get(sourceId);
  if (!src) return false;
  const cloned = cloneObjectWithClonedMaterials(src);
  importedObjectRegistry.set(targetId, cloned);
  return true;
}

export function unregisterImportedObject(id: string): void {
  const existing = importedObjectRegistry.get(id);
  if (existing) {
    disposeObject3D(existing);
    importedObjectRegistry.delete(id);
  }
}

/**
 * Disposes only cloned materials on a runtime imported object instance
 * (leaving shared geometries/textures owned by the registry intact until unregister).
 */
export function disposeClonedMaterialsOnly(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => m.dispose());
  });
}

export function disposeObject3D(obj: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (disposedMats.has(m)) return;
        disposedMats.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const slot of TEXTURE_SLOTS) {
          const tex = rec[slot];
          if (tex instanceof THREE.Texture && !disposedTex.has(tex)) {
            disposedTex.add(tex);
            tex.dispose();
          }
        }
        m.dispose();
      });
    }
  });
}

export function extractMaterialConfigFromObject(obj: THREE.Object3D): StageMaterialConfig {
  let found: THREE.MeshStandardMaterial | null = null;
  obj.traverse((child) => {
    if (found) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (first instanceof THREE.MeshStandardMaterial) {
      found = first;
    }
  });

  if (!found) {
    return {
      ...createDefaultMaterial('#cbd5e1'),
      roughness: 0.45,
      metalness: 0.1,
      clearcoat: 0,
    };
  }

  const mat = found as THREE.MeshStandardMaterial;
  const isPhys = mat instanceof THREE.MeshPhysicalMaterial;
  return {
    ...createDefaultMaterial(`#${mat.color.getHexString()}`),
    roughness: Number.isFinite(mat.roughness) ? Math.max(0, Math.min(1, mat.roughness)) : 0.5,
    metalness: Number.isFinite(mat.metalness) ? Math.max(0, Math.min(1, mat.metalness)) : 0.0,
    clearcoat: isPhys && Number.isFinite(mat.clearcoat) ? mat.clearcoat : 0,
    clearcoatRoughness:
      isPhys && Number.isFinite(mat.clearcoatRoughness) ? mat.clearcoatRoughness : 0.2,
    opacity: Number.isFinite(mat.opacity) ? Math.max(0.05, Math.min(1, mat.opacity)) : 1,
    transmission: isPhys && Number.isFinite(mat.transmission) ? mat.transmission : 0,
    ior: isPhys && Number.isFinite(mat.ior) ? mat.ior : 1.5,
    emissive: mat.emissive ? `#${mat.emissive.getHexString()}` : '#000000',
    emissiveIntensity: Number.isFinite(mat.emissiveIntensity) ? mat.emissiveIntensity : 0,
    proceduralTexture: 'none',
  };
}

function ensureStandardPbrMaterials(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const upgradeMat = (mat: THREE.Material | undefined): THREE.Material => {
      if (!mat) {
        return new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.45,
          metalness: 0.1,
        });
      }
      if (mat instanceof THREE.MeshStandardMaterial) {
        return mat;
      }
      const basic = mat as THREE.MeshBasicMaterial;
      const upgraded = new THREE.MeshStandardMaterial({
        color: basic.color ? basic.color.clone() : new THREE.Color('#cbd5e1'),
        map: basic.map ?? null,
        opacity: Number.isFinite(basic.opacity) ? basic.opacity : 1,
        transparent: Boolean(basic.transparent),
        roughness: 0.55,
        metalness: 0.05,
        side: basic.side,
      });
      mat.dispose();
      return upgraded;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => upgradeMat(m));
    } else {
      mesh.material = upgradeMat(mesh.material);
    }
  });
}

function normalizeImportedMesh(root: THREE.Object3D, targetSize = 2.2): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
    const scale = targetSize / maxDim;
    root.scale.multiplyScalar(scale);
    root.position.set(
      (root.position.x - center.x) * scale,
      (root.position.y - box.min.y) * scale,
      (root.position.z - center.z) * scale,
    );
  }

  ensureStandardPbrMaterials(wrapper);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export interface ImportedMeshPart {
  name: string;
  object: THREE.Group;
  material: StageMaterialConfig;
}

export interface Import3DModelResult {
  object: THREE.Group;
  cleanName: string;
  parts: ImportedMeshPart[];
  material: StageMaterialConfig;
  sizeWarning?: string;
}

function extractPartsFromNormalized(
  wrapper: THREE.Group,
  cleanName: string,
): ImportedMeshPart[] {
  wrapper.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  wrapper.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshes.push(child as THREE.Mesh);
    }
  });

  if (meshes.length === 0) {
    throw new Error('This 3D file contains no renderable mesh geometry.');
  }

  // Single mesh or huge CAD assembly (> 24 parts) stays as one clean node
  if (meshes.length === 1 || meshes.length > 24) {
    return [
      {
        name: cleanName,
        object: wrapper,
        material: extractMaterialConfigFromObject(wrapper),
      },
    ];
  }

  // Multi-mesh GLB/GLTF: extract each mesh into its own normalized part group
  // preserving exact world transform relative to the y=0 centered root.
  const parts: ImportedMeshPart[] = [];
  const usedNames = new Map<string, number>();

  for (let i = 0; i < meshes.length; i += 1) {
    const mesh = meshes[i];
    const baseName =
      (mesh.name || mesh.parent?.name || `${cleanName} Part ${i + 1}`).trim().slice(0, 36) ||
      `Mesh ${i + 1}`;
    const count = (usedNames.get(baseName) ?? 0) + 1;
    usedNames.set(baseName, count);
    const uniqueName = count > 1 ? `${baseName} ${count}` : baseName;

    const worldMatrix = mesh.matrixWorld.clone();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    worldMatrix.decompose(pos, quat, scl);

    const partGroup = new THREE.Group();
    partGroup.name = uniqueName;

    // Detach mesh from original parent and apply baked transform inside partGroup
    mesh.parent?.remove(mesh);
    mesh.position.copy(pos);
    mesh.quaternion.copy(quat);
    mesh.scale.copy(scl);
    mesh.updateMatrixWorld(true);
    partGroup.add(mesh);

    parts.push({
      name: uniqueName,
      object: partGroup,
      material: extractMaterialConfigFromObject(partGroup),
    });
  }

  return parts;
}

/**
 * Lazy-loads GLTFLoader, OBJLoader, or STLLoader on demand to keep initial Stage bundle lean.
 * Enforces a client-side size guard (warn > 25 MiB, reject > 100 MiB) and supports
 * companion local textures/buffers for .gltf files.
 */
export async function import3DModelFile(
  file: File,
  companionFiles: File[] = [],
): Promise<Import3DModelResult> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }
  if (file.size > STAGE_IMPORT_MAX_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `"${file.name}" is ${mb} MiB, which exceeds the 100 MiB browser safety limit.`,
    );
  }

  const sizeWarning =
    file.size > STAGE_IMPORT_WARN_BYTES
      ? `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MiB (> 25 MiB recommended limit for Cloudflare R2 & mobile memory).`
      : undefined;

  const lower = file.name.toLowerCase();
  const cleanName = file.name.replace(/\.(glb|gltf|obj|stl)$/i, '').slice(0, 42) || 'Imported 3D';

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const buffer = await file.arrayBuffer();

    const manager = new THREE.LoadingManager();
    const createdUrls: string[] = [];
    if (companionFiles.length > 0) {
      const fileLookup = new Map<string, File>();
      for (const cf of companionFiles) {
        fileLookup.set(cf.name.toLowerCase(), cf);
      }
      manager.setURLModifier((url) => {
        const cleanKey = decodeURIComponent(url.split('/').pop() || url).toLowerCase();
        const match = fileLookup.get(cleanKey);
        if (match) {
          const objUrl = URL.createObjectURL(match);
          createdUrls.push(objUrl);
          return objUrl;
        }
        return url;
      });
    }

    const loader = new GLTFLoader(manager);
    try {
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(
          buffer,
          '',
          (res) => resolve(res),
          (err) =>
            reject(
              new Error(
                err instanceof Error
                  ? `Could not parse "${file.name}": ${err.message}`
                  : `Could not parse "${file.name}". Ensure it is a valid .glb or .gltf file.`,
              ),
            ),
        );
      });
      const normalized = normalizeImportedMesh(gltf.scene);
      const material = extractMaterialConfigFromObject(normalized);
      const parts = extractPartsFromNormalized(normalized, cleanName);
      return { object: normalized, cleanName, parts, material, sizeWarning };
    } finally {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    }
  }

  if (lower.endsWith('.obj')) {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    const text = await file.text();
    const loader = new OBJLoader();
    const parsed = loader.parse(text);
    const normalized = normalizeImportedMesh(parsed);
    const material = extractMaterialConfigFromObject(normalized);
    const parts = extractPartsFromNormalized(normalized, cleanName);
    return { object: normalized, cleanName, parts, material, sizeWarning };
  }

  if (lower.endsWith('.stl')) {
    const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.35,
      metalness: 0.18,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = cleanName;
    const normalized = normalizeImportedMesh(mesh);
    const material = extractMaterialConfigFromObject(normalized);
    const parts = extractPartsFromNormalized(normalized, cleanName);
    return { object: normalized, cleanName, parts, material, sizeWarning };
  }

  throw new Error(
    `Unsupported 3D file format "${file.name}". Please choose a .glb, .gltf, .obj, or .stl file.`,
  );
}

export function computeTurntableDimensions(aspect: TurntableAspectPreset): {
  width: number;
  height: number;
} {
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  if (aspect === '9:16') return { width: 1080, height: 1920 };
  return { width: 1920, height: 1080 };
}

export async function canEncodeMp4WithWebCodecs(
  width = 1080,
  height = 1080,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof (window as unknown as Record<string, unknown>).VideoEncoder !== 'function') {
    return false;
  }
  try {
    const mb = await import('mediabunny');
    const codec = await mb.getFirstEncodableVideoCodec(['avc'], {
      width,
      height,
      bitrate: 6_000_000,
    });
    return Boolean(codec);
  } catch {
    return false;
  }
}

/**
 * Reads a dropped/uploaded image file into a Data URL + natural aspect ratio.
 */
export async function readImageFileAsDataUrl(
  file: File,
): Promise<{ dataUrl: string; aspect: number; name: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const aspect = await new Promise<number>((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1.5);
    };
    img.onerror = () => resolve(1.5);
    img.src = dataUrl;
  });

  const name = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 36) || 'Image Plane';
  return { dataUrl, aspect, name };
}

/**
 * Lazy-loads GLTFExporter and exports the user's scene group to .glb or .gltf Blob.
 */
export async function exportSceneToGltfBlob(
  sceneRoot: THREE.Object3D,
  binary: boolean,
): Promise<Blob> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(sceneRoot, {
    binary,
    onlyVisible: true,
  });

  if (binary && result instanceof ArrayBuffer) {
    return new Blob([result], { type: 'model/gltf-binary' });
  }
  const json = JSON.stringify(result, null, 2);
  return new Blob([json], { type: 'model/gltf+json' });
}

/**
 * Computes exact output pixel dimensions for 1K, 2K, or 4K renders given an aspect ratio.
 */
export function computeRenderDimensions(
  resolution: StillResolution | '720p' | '1080p',
  aspectRatio: AspectRatioPreset,
  viewportAspect = 16 / 9,
): { width: number; height: number } {
  const targetAspect = ASPECT_RATIO_VALUES[aspectRatio] ?? Math.max(0.4, Math.min(2.6, viewportAspect));

  const longEdge =
    resolution === '4K'
      ? 3840
      : resolution === '2K'
        ? 2048
        : resolution === '1K'
          ? 1024
          : resolution === '1080p'
            ? 1920
            : 1280;

  let width: number;
  let height: number;
  if (targetAspect >= 1) {
    width = longEdge;
    height = Math.round(longEdge / targetAspect);
  } else {
    height = longEdge;
    width = Math.round(longEdge * targetAspect);
  }
  // Ensure even dimensions for H.264 compatibility
  width = Math.max(2, Math.floor(width / 2) * 2);
  height = Math.max(2, Math.floor(height / 2) * 2);
  return { width, height };
}

/**
 * Encodes an array of JPEG frame Uint8Arrays into an H.264 MP4 Blob
 * using the existing self-hosted chunked ffmpeg.wasm pipeline.
 */
export async function encodeFramesToMp4(options: {
  frames: Uint8Array[];
  fps: number;
  onStatus?: (msg: string) => void;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const { loadSelfHostedFfmpeg } = await import('../cut/ffmpegExport');
  const ffmpeg = await loadSelfHostedFfmpeg(
    (msg) => options.onStatus?.(msg),
    (pct) => options.onProgress?.(Math.round(pct * 0.25)),
    () => {},
  );

  const frameNames: string[] = [];
  for (let i = 0; i < options.frames.length; i += 1) {
    const name = `st_${String(i).padStart(4, '0')}.jpg`;
    await ffmpeg.writeFile(name, options.frames[i]);
    frameNames.push(name);
    if (i % 10 === 0 || i === options.frames.length - 1) {
      options.onProgress?.(25 + Math.round(((i + 1) / options.frames.length) * 35));
    }
  }

  options.onStatus?.('Encoding H.264 MP4 locally via ffmpeg.wasm…');
  options.onProgress?.(65);

  const outName = 'stage-render.mp4';
  const exitCode = await ffmpeg.exec([
    '-framerate',
    String(options.fps),
    '-i',
    'st_%04d.jpg',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-preset',
    'ultrafast',
    '-crf',
    '22',
    outName,
  ]);

  if (exitCode !== 0) {
    throw new Error(`FFmpeg exited with code ${exitCode}`);
  }

  const rawOut = await ffmpeg.readFile(outName);
  const rawBytes =
    rawOut instanceof Uint8Array
      ? rawOut
      : new TextEncoder().encode(String(rawOut));
  const safeCopy = new Uint8Array(rawBytes.byteLength);
  safeCopy.set(rawBytes);

  for (const name of frameNames) {
    await ffmpeg.deleteFile(name).catch(() => {});
  }
  await ffmpeg.deleteFile(outName).catch(() => {});

  options.onProgress?.(100);
  options.onStatus?.('MP4 video ready.');
  return new Blob([safeCopy.buffer], { type: 'video/mp4' });
}

export function pickSupportedWebmMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ============================================================================
// Local Scene Snapshots (OPFS with IndexedDB fallback)
// ============================================================================

export interface StageSceneSnapshotMeta {
  id: string;
  name: string;
  savedAt: number;
  nodeCount: number;
  storage: 'opfs' | 'indexeddb';
}

interface StageSceneSnapshotRecord extends StageSceneSnapshotMeta {
  state: StageSceneState;
}

const SNAPSHOT_DB_NAME = 'gleedwave_stage_snapshots_v1';
const SNAPSHOT_STORE = 'snapshots';

function openSnapshotDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SNAPSHOT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getOpfsStageDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle('gleedwave-stage-scenes', { create: true });
  } catch {
    return null;
  }
}

export async function saveStageSnapshot(
  name: string,
  state: StageSceneState,
): Promise<StageSceneSnapshotMeta> {
  const id = `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const cleanName = name.trim() || 'Stage Scene';
  const savedAt = Date.now();
  const nodeCount = state.nodes.length;

  const opfsDir = await getOpfsStageDir();
  if (opfsDir) {
    try {
      const record: StageSceneSnapshotRecord = {
        id,
        name: cleanName,
        savedAt,
        nodeCount,
        storage: 'opfs',
        state,
      };
      const fileHandle = await opfsDir.getFileHandle(`${id}.json`, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(record));
      await writable.close();
      return { id, name: cleanName, savedAt, nodeCount, storage: 'opfs' };
    } catch {
      // Fall through to IndexedDB
    }
  }

  const record: StageSceneSnapshotRecord = {
    id,
    name: cleanName,
    savedAt,
    nodeCount,
    storage: 'indexeddb',
    state,
  };
  const db = await openSnapshotDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
        tx.objectStore(SNAPSHOT_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return { id, name: cleanName, savedAt, nodeCount, storage: 'indexeddb' };
}

export async function listStageSnapshots(): Promise<StageSceneSnapshotMeta[]> {
  const results: StageSceneSnapshotMeta[] = [];

  const opfsDir = await getOpfsStageDir();
  if (opfsDir) {
    try {
      const entriesFn = (opfsDir as unknown as {
        values?: () => AsyncIterable<FileSystemHandle>;
      }).values;
      if (typeof entriesFn === 'function') {
        for await (const handle of entriesFn.call(opfsDir)) {
          if (handle.kind === 'file' && handle.name.endsWith('.json')) {
            const fh = handle as FileSystemFileHandle;
            const file = await fh.getFile();
            const parsed = JSON.parse(await file.text()) as StageSceneSnapshotRecord;
            if (parsed?.id && parsed?.state) {
              results.push({
                id: parsed.id,
                name: parsed.name,
                savedAt: parsed.savedAt,
                nodeCount: parsed.nodeCount ?? parsed.state.nodes.length,
                storage: 'opfs',
              });
            }
          }
        }
      }
    } catch {
      // Ignore OPFS iteration errors
    }
  }

  const db = await openSnapshotDb();
  if (db) {
    const idbItems = await new Promise<StageSceneSnapshotMeta[]>((resolve) => {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
        const req = tx.objectStore(SNAPSHOT_STORE).getAll();
        req.onsuccess = () => {
          const rows = (req.result as StageSceneSnapshotRecord[] | undefined) ?? [];
          resolve(
            rows.map((r) => ({
              id: r.id,
              name: r.name,
              savedAt: r.savedAt,
              nodeCount: r.nodeCount ?? r.state.nodes.length,
              storage: 'indexeddb',
            })),
          );
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    for (const item of idbItems) {
      if (!results.some((r) => r.id === item.id)) {
        results.push(item);
      }
    }
  }

  return results.sort((a, b) => b.savedAt - a.savedAt);
}

export async function loadStageSnapshot(
  id: string,
): Promise<{ name: string; state: StageSceneState } | null> {
  const opfsDir = await getOpfsStageDir();
  if (opfsDir) {
    try {
      const fh = await opfsDir.getFileHandle(`${id}.json`);
      const file = await fh.getFile();
      const parsed = JSON.parse(await file.text()) as StageSceneSnapshotRecord;
      if (parsed?.state) {
        return { name: parsed.name, state: normalizeStageState(parsed.state) };
      }
    } catch {
      // Fall through to IndexedDB
    }
  }

  const db = await openSnapshotDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
        const req = tx.objectStore(SNAPSHOT_STORE).get(id);
        req.onsuccess = () => {
          const r = req.result as StageSceneSnapshotRecord | undefined;
          resolve(r ? { name: r.name, state: normalizeStageState(r.state) } : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return null;
}

export async function deleteStageSnapshot(id: string): Promise<void> {
  const opfsDir = await getOpfsStageDir();
  if (opfsDir) {
    try {
      await opfsDir.removeEntry(`${id}.json`);
    } catch {
      // Ignore
    }
  }
  const db = await openSnapshotDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
        tx.objectStore(SNAPSHOT_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export function exportSceneToJsonBlob(name: string, state: StageSceneState): Blob {
  return new Blob(
    [
      JSON.stringify(
        {
          format: 'gleedwave-stage-scene',
          version: 2,
          name,
          exportedAt: new Date().toISOString(),
          scene: state,
        },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  );
}

export async function parseSceneJsonFile(
  file: File,
): Promise<{ name: string; state: StageSceneState }> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { name?: string; scene?: unknown };
  const rawScene = parsed.scene ?? parsed;
  const state = normalizeStageState(rawScene);
  const name =
    (typeof parsed.name === 'string' && parsed.name.trim()) ||
    file.name.replace(/\.json$/i, '') ||
    'Imported Scene';
  return { name, state };
}
