import * as THREE from 'three';
import type {
  AspectRatioPreset,
  StageSceneState,
  StillResolution,
} from './types';
import { ASPECT_RATIO_VALUES, normalizeStageState } from './types';

// Runtime registry for imported 3D meshes (GLB/GLTF/OBJ/STL) keyed by node ID
const importedObjectRegistry = new Map<string, THREE.Object3D>();

export function registerImportedObject(id: string, object: THREE.Object3D): void {
  importedObjectRegistry.set(id, object);
}

export function getImportedObject(id: string): THREE.Object3D | undefined {
  return importedObjectRegistry.get(id);
}

export function cloneImportedObject(sourceId: string, targetId: string): boolean {
  const src = importedObjectRegistry.get(sourceId);
  if (!src) return false;
  const cloned = src.clone(true);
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

export function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if ('map' in m && m.map && m.map instanceof THREE.Texture) {
          m.map.dispose();
        }
        m.dispose();
      });
    }
  });
}

function normalizeImportedMesh(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 2.0 / maxDim;
    root.scale.multiplyScalar(scale);
    root.position.set(
      -center.x * scale,
      -box.min.y * scale,
      -center.z * scale,
    );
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
 * Lazy-loads GLTFLoader, OBJLoader, or STLLoader on demand to keep initial Stage bundle lean.
 */
export async function import3DModelFile(
  file: File,
): Promise<{ object: THREE.Group; cleanName: string }> {
  const lower = file.name.toLowerCase();
  const cleanName = file.name.replace(/\.(glb|gltf|obj|stl)$/i, '').slice(0, 42) || 'Imported 3D';

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', resolve, reject);
    });
    return { object: normalizeImportedMesh(gltf.scene), cleanName };
  }

  if (lower.endsWith('.obj')) {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    const text = await file.text();
    const loader = new OBJLoader();
    const parsed = loader.parse(text);
    const defaultMat = new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      roughness: 0.35,
      metalness: 0.15,
    });
    parsed.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh && !m.material) {
        m.material = defaultMat.clone();
      }
    });
    defaultMat.dispose();
    return { object: normalizeImportedMesh(parsed), cleanName };
  }

  if (lower.endsWith('.stl')) {
    const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const material = new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      roughness: 0.32,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(geometry, material);
    return { object: normalizeImportedMesh(mesh), cleanName };
  }

  throw new Error(`Unsupported 3D file format: ${file.name}`);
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
