import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  ASPECT_RATIO_VALUES,
  LIGHTING_PRESETS,
  type PbrMapSlot,
  type ShadingMode,
  type StageMaterialConfig,
  type StageNode,
  type StageSceneState,
  type StillRenderOptions,
  type TransformMode,
  type TransformSpace,
  type Vec3,
  type VideoExportOptions,
  type VideoExportResult,
} from './types';
import {
  createCycloramaGeometry,
  createGradientTexture,
  createInfiniteGroundGrid,
  createPrimitiveGeometry,
  createStudioEnvironmentTexture,
  getProceduralMaterialTextures,
} from './proceduralAssets';
import {
  cloneObjectWithClonedMaterials,
  computeRenderDimensions,
  computeTurntableDimensions,
  disposeClonedMaterialsOnly,
  disposeObject3D,
  exportSceneToGltfBlob,
  getImportedObject,
  pickSupportedWebmMime,
} from './stageIo';
import { evaluateStageAnimation } from './animationEngine';
import { STAGE_ASSET_MIME, loadHdriEnvironment, type StageAssetDropPayload } from './stageLibrary';

export type QuickCameraView = 'hero' | 'front' | 'back' | 'right' | 'left' | 'top' | 'iso';

export interface StageViewportHandle {
  captureStill: (options: StillRenderOptions) => Promise<Blob | null>;
  captureQuickPng: (transparent?: boolean) => Promise<Blob | null>;
  exportVideo: (
    options: VideoExportOptions,
    callbacks: {
      onStatus: (msg: string) => void;
      onProgress: (pct: number) => void;
      onFrame?: (current: number, total: number) => void;
      signal?: AbortSignal;
    },
  ) => Promise<VideoExportResult>;
  exportGltf: (binary: boolean) => Promise<Blob>;
  exportNodeGltf: (nodeId: string) => Promise<Blob | null>;
  setQuickView: (view: QuickCameraView) => void;
  focusSelected: () => void;
  focusNodes: (ids: string[], smooth?: boolean) => void;
  computeDropToFloorPositions: () => Map<string, Vec3>;
}

interface StageViewportProps {
  sceneState: StageSceneState;
  selectedIds: string[];
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  snapEnabled: boolean;
  isPlaying: boolean;
  currentTime: number;
  onTimeUpdate: (t: number) => void;
  onStopPlayback: () => void;
  onSelectNodes: (ids: string[]) => void;
  onCommitTransforms: (updates: Map<string, { position: Vec3; rotation: Vec3; scale: Vec3 }>) => void;
  onDropFiles: (files: FileList) => void;
  onDropLibraryAsset?: (payload: StageAssetDropPayload, position: Vec3 | null) => void;
  onToggleCameraView: () => void;
}

interface CachedPbrTexture {
  url: string;
  texture: THREE.Texture;
}

interface RuntimeNodeEntry {
  nodeId: string;
  kind: StageNode['kind'];
  primitive?: StageNode['primitive'];
  lightKind?: string;
  importSignature?: string;
  textSignature?: string;
  imageSignature?: string;
  object: THREE.Object3D;
  mesh?: THREE.Mesh;
  material?: THREE.MeshPhysicalMaterial;
  customTextureUrl?: string | null;
  customTexture?: THREE.Texture | null;
  pbrMaps?: Partial<Record<PbrMapSlot, CachedPbrTexture>>;
}

interface DofPipeline {
  composer: {
    render: () => void;
    setSize: (w: number, h: number) => void;
    dispose: () => void;
  };
  bokehPass: {
    uniforms: Record<string, { value: number }>;
  };
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function buildLightObject(node: StageNode): THREE.Group {
  const group = new THREE.Group();
  const cfg = node.light ?? {
    lightKind: 'point' as const,
    color: '#ffffff',
    intensity: 2,
    distance: 18,
    angle: Math.PI / 4,
    penumbra: 0.5,
    castShadow: true,
  };

  let light: THREE.Light;
  if (cfg.lightKind === 'directional') {
    const dl = new THREE.DirectionalLight(cfg.color, cfg.intensity);
    dl.castShadow = cfg.castShadow;
    dl.shadow.mapSize.set(1024, 1024);
    dl.shadow.bias = -0.0004;
    light = dl;
  } else if (cfg.lightKind === 'spot') {
    const sl = new THREE.SpotLight(cfg.color, cfg.intensity * 6, cfg.distance, cfg.angle, cfg.penumbra, 1.5);
    sl.castShadow = cfg.castShadow;
    sl.shadow.mapSize.set(1024, 1024);
    sl.shadow.bias = -0.0005;
    const target = new THREE.Object3D();
    target.position.set(0, -3, 0);
    group.add(target);
    sl.target = target;
    light = sl;
  } else if (cfg.lightKind === 'area') {
    // Softbox key light simulated with wide soft SpotLight + glowing softbox emitter panel
    const sl = new THREE.SpotLight(cfg.color, cfg.intensity * 5.5, cfg.distance, Math.PI / 2.6, 0.85, 1.3);
    sl.castShadow = cfg.castShadow;
    sl.shadow.mapSize.set(1024, 1024);
    sl.shadow.bias = -0.0005;
    const target = new THREE.Object3D();
    target.position.set(0, -3, 0);
    group.add(target);
    sl.target = target;
    light = sl;
  } else {
    const pl = new THREE.PointLight(cfg.color, cfg.intensity * 4.5, cfg.distance, 1.6);
    pl.castShadow = cfg.castShadow;
    pl.shadow.mapSize.set(512, 512);
    pl.shadow.bias = -0.0006;
    light = pl;
  }
  light.name = '__light_source__';
  group.add(light);

  // Subtle editor-only visual fixture gizmo (hidden during renders)
  const helperGroup = new THREE.Group();
  helperGroup.name = '__stage_editor_helper__';
  const bulbMat = new THREE.MeshBasicMaterial({ color: cfg.color, wireframe: cfg.lightKind !== 'area' });
  const bulbGeo =
    cfg.lightKind === 'area'
      ? new THREE.BoxGeometry(0.95, 0.08, 0.65)
      : cfg.lightKind === 'spot'
        ? new THREE.ConeGeometry(0.24, 0.42, 12)
        : new THREE.OctahedronGeometry(0.22, 0);
  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  bulb.userData.stageNodeId = node.id;
  helperGroup.add(bulb);
  group.add(helperGroup);

  return group;
}

function buildCameraGizmoObject(node: StageNode): THREE.Group {
  const group = new THREE.Group();
  const helperGroup = new THREE.Group();
  helperGroup.name = '__stage_editor_helper__';

  const bodyMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', wireframe: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.46), bodyMat);
  body.userData.stageNodeId = node.id;
  helperGroup.add(body);

  const lens = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.4, 4),
    bodyMat,
  );
  lens.rotation.x = Math.PI / 2;
  lens.rotation.z = Math.PI / 4;
  lens.position.z = -0.4;
  lens.userData.stageNodeId = node.id;
  helperGroup.add(lens);

  group.add(helperGroup);
  return group;
}

function disposeEntryPbrMaps(entry: RuntimeNodeEntry): void {
  if (entry.customTexture) {
    entry.customTexture.dispose();
    entry.customTexture = null;
  }
  entry.customTextureUrl = null;
  if (entry.pbrMaps) {
    for (const cached of Object.values(entry.pbrMaps)) {
      cached?.texture.dispose();
    }
    entry.pbrMaps = undefined;
  }
}

function syncPbrSlotTexture(
  entry: RuntimeNodeEntry,
  slot: PbrMapSlot,
  desiredUrl: string | null | undefined,
  srgb: boolean,
  repeat: number,
): THREE.Texture | null {
  const url = desiredUrl || null;
  const cache = entry.pbrMaps ?? (entry.pbrMaps = {});
  const existing = cache[slot];

  if (!url) {
    if (existing) {
      existing.texture.dispose();
      delete cache[slot];
    }
    return null;
  }

  if (existing && existing.url === url) {
    existing.texture.repeat.set(repeat, repeat);
    return existing.texture;
  }

  if (existing) {
    existing.texture.dispose();
  }

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const tex = loader.load(url);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  if (slot === 'ao') {
    // Allow AO maps to sample UV0 on primitives and single-UV GLBs automatically
    tex.channel = 0;
  }
  cache[slot] = { url, texture: tex };
  return tex;
}

function applyMaterialProps(
  mat: THREE.MeshPhysicalMaterial,
  cfg: StageMaterialConfig,
  shading: ShadingMode,
  entry: RuntimeNodeEntry,
  imageDataUrl?: string,
) {
  if (shading === 'solid') {
    mat.color.set('#cbd5e1');
    mat.roughness = 0.58;
    mat.metalness = 0.05;
    mat.clearcoat = 0;
    mat.opacity = 1;
    mat.transparent = false;
    mat.transmission = 0;
    mat.emissive.set('#000000');
    mat.emissiveIntensity = 0;
    mat.wireframe = false;
    mat.map = null;
    mat.bumpMap = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.metalnessMap = null;
    mat.aoMap = null;
    mat.emissiveMap = null;
    mat.needsUpdate = true;
    return;
  }

  const rep = Math.max(0.25, cfg.textureRepeat ?? 1);
  const baseColorTex = syncPbrSlotTexture(
    entry,
    'baseColor',
    imageDataUrl || cfg.textureDataUrl || null,
    true,
    rep,
  );
  const normalTex = syncPbrSlotTexture(entry, 'normal', cfg.normalMapDataUrl, false, rep);
  const roughnessTex = syncPbrSlotTexture(entry, 'roughness', cfg.roughnessMapDataUrl, false, rep);
  const metalnessTex = syncPbrSlotTexture(entry, 'metalness', cfg.metalnessMapDataUrl, false, rep);
  const aoTex = syncPbrSlotTexture(entry, 'ao', cfg.aoMapDataUrl, false, rep);
  const emissiveTex = syncPbrSlotTexture(entry, 'emissive', cfg.emissiveMapDataUrl, true, rep);

  mat.color.set(cfg.color || '#2563eb');
  // When a roughness/metalness map is assigned, Three.js multiplies the scalar by the map;
  // keep user sliders authoritative while letting painted maps drive micro-variation.
  mat.roughness = roughnessTex ? Math.max(cfg.roughness, 0.02) : cfg.roughness;
  mat.metalness = metalnessTex ? Math.max(cfg.metalness, 0.01) : cfg.metalness;
  mat.clearcoat = cfg.clearcoat;
  mat.clearcoatRoughness = cfg.clearcoatRoughness;
  mat.opacity = cfg.opacity;
  mat.transmission = cfg.transmission;
  mat.ior = cfg.ior || 1.5;
  mat.thickness = cfg.transmission > 0.05 ? 0.65 : 0;
  mat.transparent = cfg.opacity < 0.99 || cfg.transmission > 0.05;
  mat.emissive.set(emissiveTex && (!cfg.emissive || cfg.emissive === '#000000') ? '#ffffff' : cfg.emissive || '#000000');
  mat.emissiveIntensity = emissiveTex && cfg.emissiveIntensity === 0 ? 1 : cfg.emissiveIntensity;
  mat.wireframe = shading === 'wireframe';

  if (baseColorTex) {
    mat.map = baseColorTex;
    mat.bumpMap = null;
  } else if (cfg.proceduralTexture === 'brushed' || cfg.proceduralTexture === 'wood') {
    const proc = getProceduralMaterialTextures(cfg.proceduralTexture);
    mat.map = proc.map;
    mat.bumpMap = normalTex ? null : proc.bump;
    mat.bumpScale = cfg.proceduralTexture === 'wood' ? 0.03 : 0.015;
  } else {
    mat.map = null;
    mat.bumpMap = null;
  }

  mat.normalMap = normalTex;
  const nScale = cfg.normalScale ?? 1;
  mat.normalScale.set(nScale, nScale);
  mat.roughnessMap = roughnessTex;
  mat.metalnessMap = metalnessTex;
  mat.aoMap = aoTex;
  mat.aoMapIntensity = cfg.aoMapIntensity ?? 1;
  mat.emissiveMap = emissiveTex;

  mat.needsUpdate = true;
}

export const StageViewport = forwardRef<StageViewportHandle, StageViewportProps>(
  function StageViewport(
    {
      sceneState,
      selectedIds,
      transformMode,
      transformSpace,
      snapEnabled,
      isPlaying,
      currentTime,
      onTimeUpdate,
      onStopPlayback,
      onSelectNodes,
      onCommitTransforms,
      onDropFiles,
      onDropLibraryAsset,
      onToggleCameraView,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const transformControlsRef = useRef<TransformControls | null>(null);
    const transformHelperRef = useRef<THREE.Object3D | null>(null);
    const turntableRootRef = useRef<THREE.Group | null>(null);
    const fixedRootRef = useRef<THREE.Group | null>(null);
    const gridRef = useRef<THREE.Mesh | null>(null);
    const shadowFloorRef = useRef<THREE.Mesh | null>(null);
    const studioCycloramaRef = useRef<THREE.Mesh | null>(null);
    const selectionBoxRef = useRef<THREE.BoxHelper | null>(null);
    const multiPivotRef = useRef<THREE.Group | null>(null);
    const envTexRef = useRef<THREE.Texture | null>(null);
    const hdriCacheRef = useRef<{ url: string; env: THREE.Texture; source: THREE.Texture } | null>(null);
    const hdriWantedRef = useRef('');
    const latestEnvRef = useRef<StageSceneState['environment'] | null>(null);
    const bgGradTexRef = useRef<THREE.CanvasTexture | null>(null);
    const bgImageTexRef = useRef<THREE.Texture | null>(null);
    const dofRef = useRef<DofPipeline | null>(null);
    const dofLoadingRef = useRef(false);

    const studioLightsRef = useRef<{
      ambient: THREE.AmbientLight;
      hemi: THREE.HemisphereLight;
      key: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
    } | null>(null);

    const runtimeNodesRef = useRef<Map<string, RuntimeNodeEntry>>(new Map());
    const sceneStateRef = useRef(sceneState);
    const selectedIdsRef = useRef(selectedIds);
    const isPlayingRef = useRef(isPlaying);
    const currentTimeRef = useRef(currentTime);
    const callbacksRef = useRef({
      onTimeUpdate,
      onStopPlayback,
      onSelectNodes,
      onCommitTransforms,
    });
    const savedFreeCameraRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
    const animBaseCameraRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
    const isExportingRef = useRef(false);
    const cameraAnimRef = useRef<{
      startTime: number;
      durationMs: number;
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
    } | null>(null);
    const multiDragStartRef = useRef<{
      pivotPos: THREE.Vector3;
      pivotQuat: THREE.Quaternion;
      pivotScale: THREE.Vector3;
      children: Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }>;
    } | null>(null);

    const [fps, setFps] = useState(60);
    const [dragActive, setDragActive] = useState(false);
    const [gizmoReadout, setGizmoReadout] = useState<string | null>(null);
    const [viewAngles, setViewAngles] = useState({ az: 38, el: 22 });

    useEffect(() => {
      callbacksRef.current = {
        onTimeUpdate,
        onStopPlayback,
        onSelectNodes,
        onCommitTransforms,
      };
    }, [onTimeUpdate, onStopPlayback, onSelectNodes, onCommitTransforms]);

    useEffect(() => {
      sceneStateRef.current = sceneState;
    }, [sceneState]);

    useEffect(() => {
      selectedIdsRef.current = selectedIds;
    }, [selectedIds]);

    useEffect(() => {
      isPlayingRef.current = isPlaying;
      if (isPlaying && cameraRef.current && controlsRef.current) {
        animBaseCameraRef.current = {
          pos: cameraRef.current.position.clone(),
          target: controlsRef.current.target.clone(),
        };
      }
    }, [isPlaying]);

    useEffect(() => {
      currentTimeRef.current = currentTime;
    }, [currentTime]);

    // Apply animation frame at time tSec directly to live Three.js objects
    const applyAnimationAtTime = useCallback((tSec: number) => {
      const state = sceneStateRef.current;
      const turntableRoot = turntableRootRef.current;
      const evaluated = evaluateStageAnimation(state.nodes, state.animation, tSec);

      if (turntableRoot) {
        turntableRoot.rotation.y = evaluated.turntableAngleRad;
      }

      for (const node of state.nodes) {
        const entry = runtimeNodesRef.current.get(node.id);
        if (!entry) continue;
        const override = evaluated.nodeTransforms.get(node.id);
        if (override) {
          entry.object.position.set(override.position[0], override.position[1], override.position[2]);
          entry.object.rotation.set(
            override.rotation[0] * DEG2RAD,
            override.rotation[1] * DEG2RAD,
            override.rotation[2] * DEG2RAD,
          );
          entry.object.scale.set(override.scale[0], override.scale[1], override.scale[2]);
        } else {
          entry.object.position.set(node.position[0], node.position[1], node.position[2]);
          entry.object.rotation.set(
            node.rotation[0] * DEG2RAD,
            node.rotation[1] * DEG2RAD,
            node.rotation[2] * DEG2RAD,
          );
          entry.object.scale.set(node.scale[0], node.scale[1], node.scale[2]);
        }
      }

      if (evaluated.cameraOverride && cameraRef.current && controlsRef.current) {
        const base = animBaseCameraRef.current ?? {
          pos: new THREE.Vector3(3.8, 2.35, 4.7),
          target: new THREE.Vector3(0, 1.0, 0),
        };
        const offset = base.pos.clone().sub(base.target);
        const angle = evaluated.cameraOverride.orbitAngleDeltaRad ?? 0;
        const distScale = evaluated.cameraOverride.distanceScale ?? 1;
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        offset.multiplyScalar(distScale);
        cameraRef.current.position.copy(base.target).add(offset);
        cameraRef.current.lookAt(base.target);
        controlsRef.current.target.copy(base.target);
      }
    }, []);

    // Initialize WebGLRenderer, Scene, Camera, OrbitControls, TransformControls
    useEffect(() => {
      const container = hostRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      sceneRef.current = scene;

      const width = container.clientWidth || 800;
      const height = container.clientHeight || 560;

      const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 200);
      camera.position.set(3.8, 2.35, 4.7);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.style.touchAction = 'none';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Procedural PMREM studio environment
      const envTex = createStudioEnvironmentTexture(renderer);
      envTexRef.current = envTex;
      scene.environment = envTex;

      // Orbit controls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.target.set(0, 1.0, 0);
      controls.minDistance = 0.8;
      controls.maxDistance = 42;
      const onControlsStart = () => {
        cameraAnimRef.current = null;
      };
      controls.addEventListener('start', onControlsStart);
      controlsRef.current = controls;

      // Studio light rig
      const ambient = new THREE.AmbientLight('#ffffff', 0.45);
      const hemi = new THREE.HemisphereLight('#f0f7ff', '#cbd5e1', 0.7);
      const key = new THREE.DirectionalLight('#ffffff', 2.1);
      key.position.set(4.5, 7.2, 5.2);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 30;
      key.shadow.camera.left = -7;
      key.shadow.camera.right = 7;
      key.shadow.camera.top = 7;
      key.shadow.camera.bottom = -7;
      key.shadow.bias = -0.0004;

      const fill = new THREE.DirectionalLight('#dbeafe', 0.9);
      fill.position.set(-5.5, 4.0, 3.2);

      const rim = new THREE.DirectionalLight('#93c5fd', 1.15);
      rim.position.set(-3.2, 5.0, -5.5);

      scene.add(ambient, hemi, key, fill, rim);
      studioLightsRef.current = { ambient, hemi, key, fill, rim };

      // Infinite subtle ground grid
      const grid = createInfiniteGroundGrid();
      scene.add(grid);
      gridRef.current = grid;

      // Soft contact shadow receiver floor
      const floorGeo = new THREE.PlaneGeometry(40, 40);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.ShadowMaterial({ opacity: 0.22 });
      const shadowFloor = new THREE.Mesh(floorGeo, floorMat);
      shadowFloor.position.y = 0.0;
      shadowFloor.receiveShadow = true;
      shadowFloor.name = '__stage_shadow_floor__';
      scene.add(shadowFloor);
      shadowFloorRef.current = shadowFloor;

      // Built-in studio cyclorama backdrop (toggled by env.backgroundType === 'cyclorama')
      const cycGeo = createCycloramaGeometry(22, 12, 12, 3.8, 28);
      const cycMat = new THREE.MeshStandardMaterial({
        color: '#eef2f7',
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      const cycMesh = new THREE.Mesh(cycGeo, cycMat);
      cycMesh.receiveShadow = true;
      cycMesh.visible = false;
      cycMesh.name = '__stage_studio_cyclorama__';
      scene.add(cycMesh);
      studioCycloramaRef.current = cycMesh;

      // Scene content roots
      const turntableRoot = new THREE.Group();
      turntableRoot.name = '__stage_turntable_root__';
      scene.add(turntableRoot);
      turntableRootRef.current = turntableRoot;

      const fixedRoot = new THREE.Group();
      fixedRoot.name = '__stage_fixed_root__';
      scene.add(fixedRoot);
      fixedRootRef.current = fixedRoot;

      // Multi-select pivot group
      const multiPivot = new THREE.Group();
      multiPivot.name = '__stage_multi_pivot__';
      scene.add(multiPivot);
      multiPivotRef.current = multiPivot;

      // Selection bounding box helper
      const selBox = new THREE.BoxHelper(new THREE.Object3D(), 0x38bdf8);
      selBox.visible = false;
      selBox.name = '__stage_selection_box__';
      scene.add(selBox);
      selectionBoxRef.current = selBox;

      // TransformControls (Three.js r188 uses getHelper()!)
      const tc = new TransformControls(camera, renderer.domElement);
      tc.setSize(0.85);
      const tcHelper = tc.getHelper();
      tcHelper.name = '__stage_transform_gizmo__';
      scene.add(tcHelper);
      transformControlsRef.current = tc;
      transformHelperRef.current = tcHelper;

      const onDraggingChanged = (event: { value: unknown }) => {
        const dragging = Boolean(event.value);
        controls.enabled = !dragging && !sceneStateRef.current.camera.cameraViewActive;

        if (dragging) {
          // Capture multi-select initial state if attached to multiPivot
          if (tc.object === multiPivotRef.current && selectedIdsRef.current.length > 1) {
            const children = new Map<
              string,
              { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }
            >();
            for (const id of selectedIdsRef.current) {
              const entry = runtimeNodesRef.current.get(id);
              if (entry) {
                children.set(id, {
                  pos: entry.object.position.clone(),
                  quat: entry.object.quaternion.clone(),
                  scale: entry.object.scale.clone(),
                });
              }
            }
            multiDragStartRef.current = {
              pivotPos: multiPivot.position.clone(),
              pivotQuat: multiPivot.quaternion.clone(),
              pivotScale: multiPivot.scale.clone(),
              children,
            };
          } else {
            multiDragStartRef.current = null;
          }
        } else {
          // Drag finished: commit transforms to state
          setGizmoReadout(null);
          const updates = new Map<string, { position: Vec3; rotation: Vec3; scale: Vec3 }>();
          for (const id of selectedIdsRef.current) {
            const entry = runtimeNodesRef.current.get(id);
            if (!entry) continue;
            updates.set(id, {
              position: [
                round3(entry.object.position.x),
                round3(entry.object.position.y),
                round3(entry.object.position.z),
              ],
              rotation: [
                round3(entry.object.rotation.x * RAD2DEG),
                round3(entry.object.rotation.y * RAD2DEG),
                round3(entry.object.rotation.z * RAD2DEG),
              ],
              scale: [
                round3(entry.object.scale.x),
                round3(entry.object.scale.y),
                round3(entry.object.scale.z),
              ],
            });
          }
          multiDragStartRef.current = null;
          if (updates.size > 0) {
            callbacksRef.current.onCommitTransforms(updates);
          }
        }
      };

      const onObjectChange = () => {
        if (!tc.object) return;

        // Propagate multi-select pivot delta
        if (tc.object === multiPivot && multiDragStartRef.current) {
          const snap = multiDragStartRef.current;
          const deltaPos = multiPivot.position.clone().sub(snap.pivotPos);
          const deltaQuat = multiPivot.quaternion.clone().multiply(snap.pivotQuat.clone().invert());
          const deltaScale = new THREE.Vector3(
            multiPivot.scale.x / (snap.pivotScale.x || 1),
            multiPivot.scale.y / (snap.pivotScale.y || 1),
            multiPivot.scale.z / (snap.pivotScale.z || 1),
          );
          for (const [id, init] of snap.children.entries()) {
            const entry = runtimeNodesRef.current.get(id);
            if (!entry) continue;
            const rel = init.pos.clone().sub(snap.pivotPos);
            rel.multiply(deltaScale).applyQuaternion(deltaQuat);
            entry.object.position.copy(snap.pivotPos).add(deltaPos).add(rel);
            entry.object.quaternion.copy(deltaQuat).multiply(init.quat);
            entry.object.scale.set(
              init.scale.x * deltaScale.x,
              init.scale.y * deltaScale.y,
              init.scale.z * deltaScale.z,
            );
          }
        }

        if (tc.dragging) {
          const obj = tc.object;
          const mode = tc.mode;
          if (mode === 'translate') {
            setGizmoReadout(
              `Move  X ${obj.position.x.toFixed(2)}  Y ${obj.position.y.toFixed(2)}  Z ${obj.position.z.toFixed(2)}`,
            );
          } else if (mode === 'rotate') {
            setGizmoReadout(
              `Rotate  X ${(obj.rotation.x * RAD2DEG).toFixed(1)}°  Y ${(obj.rotation.y * RAD2DEG).toFixed(1)}°  Z ${(obj.rotation.z * RAD2DEG).toFixed(1)}°`,
            );
          } else if (mode === 'scale') {
            setGizmoReadout(
              `Scale  X ${obj.scale.x.toFixed(2)}  Y ${obj.scale.y.toFixed(2)}  Z ${obj.scale.z.toFixed(2)}`,
            );
          }
        }

        if (selectionBoxRef.current && selectionBoxRef.current.visible) {
          selectionBoxRef.current.update();
        }
      };

      tc.addEventListener('dragging-changed', onDraggingChanged);
      tc.addEventListener('objectChange', onObjectChange);

      // Raycast click-to-select (supports Shift+Click multi-select)
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let pointerDownPos = { x: 0, y: 0 };

      const onPointerDown = (ev: PointerEvent) => {
        pointerDownPos = { x: ev.clientX, y: ev.clientY };
      };

      const onPointerUp = (ev: PointerEvent) => {
        if (ev.button !== 0 || tc.dragging) return;
        const dx = ev.clientX - pointerDownPos.x;
        const dy = ev.clientY - pointerDownPos.y;
        if (Math.hypot(dx, dy) > 5) return; // Was an orbit drag

        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        const pickables: THREE.Object3D[] = [];
        for (const node of sceneStateRef.current.nodes) {
          if (!node.visible || node.locked) continue;
          const entry = runtimeNodesRef.current.get(node.id);
          if (entry) pickables.push(entry.object);
        }

        const hits = raycaster.intersectObjects(pickables, true);
        let hitNodeId: string | null = null;
        for (const hit of hits) {
          let cur: THREE.Object3D | null = hit.object;
          while (cur) {
            if (typeof cur.userData?.stageNodeId === 'string') {
              hitNodeId = cur.userData.stageNodeId;
              break;
            }
            cur = cur.parent;
          }
          if (hitNodeId) break;
        }

        if (hitNodeId) {
          if (ev.shiftKey) {
            const cur = selectedIdsRef.current;
            const next = cur.includes(hitNodeId)
              ? cur.filter((id) => id !== hitNodeId)
              : [...cur, hitNodeId];
            callbacksRef.current.onSelectNodes(next);
          } else {
            callbacksRef.current.onSelectNodes([hitNodeId]);
          }
        } else if (!ev.shiftKey) {
          callbacksRef.current.onSelectNodes([]);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // ResizeObserver
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(1, entry.contentRect.width);
          const h = Math.max(1, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          dofRef.current?.composer.setSize(w, h);
        }
      });
      resizeObserver.observe(container);

      // Animation loop
      let rafId = 0;
      let frameCount = 0;
      let lastFpsTime = performance.now();
      let lastFrameTime = performance.now();
      let lastUiTimeSync = 0;

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        if (isExportingRef.current) return;
        const now = performance.now();
        const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        const st = sceneStateRef.current;

        if (cameraAnimRef.current && !isPlayingRef.current) {
          const anim = cameraAnimRef.current;
          const t = Math.min(1, (now - anim.startTime) / anim.durationMs);
          // Smooth cubic ease-out
          const eased = 1 - Math.pow(1 - t, 3);
          camera.position.lerpVectors(anim.fromPos, anim.toPos, eased);
          controls.target.lerpVectors(anim.fromTarget, anim.toTarget, eased);
          controls.update();
          if (t >= 1) {
            cameraAnimRef.current = null;
          }
        } else if (isPlayingRef.current) {
          const dur = Math.max(0.5, st.animation.duration || 6);
          let nextT = currentTimeRef.current + dt;
          if (nextT >= dur) {
            if (st.animation.loop) {
              nextT = nextT % dur;
            } else {
              nextT = dur;
              callbacksRef.current.onStopPlayback();
            }
          }
          currentTimeRef.current = nextT;
          applyAnimationAtTime(nextT);
          if (now - lastUiTimeSync > 55) {
            callbacksRef.current.onTimeUpdate(nextT);
            lastUiTimeSync = now;
          }
        } else if (st.camera.cameraViewActive && st.camera.activeCameraId) {
          const camNode = st.nodes.find((n) => n.id === st.camera.activeCameraId);
          if (camNode && camNode.camera) {
            camera.position.set(camNode.position[0], camNode.position[1], camNode.position[2]);
            camera.lookAt(
              camNode.camera.lookAt[0],
              camNode.camera.lookAt[1],
              camNode.camera.lookAt[2],
            );
          }
        } else {
          controls.update();
        }

        if (selectionBoxRef.current && selectionBoxRef.current.visible) {
          selectionBoxRef.current.update();
        }

        // Render via DOF EffectComposer if active and background is opaque
        if (
          st.camera.dofEnabled &&
          st.environment.backgroundType !== 'transparent' &&
          dofRef.current
        ) {
          dofRef.current.bokehPass.uniforms.focus.value = st.camera.dofFocusDistance;
          dofRef.current.bokehPass.uniforms.aperture.value = st.camera.dofAperture;
          dofRef.current.composer.render();
        } else {
          renderer.render(scene, camera);
        }

        frameCount += 1;
        if (now - lastFpsTime >= 450) {
          setFps(Math.round((frameCount * 1000) / (now - lastFpsTime)));
          const dir = camera.position.clone().sub(controls.target);
          const az = Math.round(Math.atan2(dir.x, dir.z) * RAD2DEG);
          const el = Math.round(
            Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * RAD2DEG,
          );
          setViewAngles({ az, el });
          frameCount = 0;
          lastFpsTime = now;
        }
      };
      animate();

      return () => {
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        controls.removeEventListener('start', onControlsStart);
        tc.removeEventListener('dragging-changed', onDraggingChanged);
        tc.removeEventListener('objectChange', onObjectChange);
        tc.dispose();
        controls.dispose();
        dofRef.current?.composer.dispose();
        dofRef.current = null;
        if (envTexRef.current) {
          envTexRef.current.dispose();
          envTexRef.current = null;
        }
        if (bgGradTexRef.current) {
          bgGradTexRef.current.dispose();
          bgGradTexRef.current = null;
        }
        if (bgImageTexRef.current) {
          bgImageTexRef.current.dispose();
          bgImageTexRef.current = null;
        }
        for (const entry of runtimeNodesRef.current.values()) {
          disposeEntryPbrMaps(entry);
          if (entry.kind === 'imported') {
            disposeClonedMaterialsOnly(entry.object);
          } else {
            disposeObject3D(entry.object);
          }
        }
        runtimeNodesRef.current.clear();
        grid.geometry.dispose();
        (grid.material as THREE.Material).dispose();
        floorGeo.dispose();
        floorMat.dispose();
        cycGeo.dispose();
        cycMat.dispose();
        renderer.dispose();
        rendererRef.current = null;
      };
    }, [applyAnimationAtTime]);

    // Sync sceneState.nodes -> Three.js scene graph
    useEffect(() => {
      const turntableRoot = turntableRootRef.current;
      const fixedRoot = fixedRootRef.current;
      if (!turntableRoot || !fixedRoot) return;

      const map = runtimeNodesRef.current;
      const aliveIds = new Set(sceneState.nodes.map((n) => n.id));

      // Remove deleted nodes
      for (const [id, entry] of map.entries()) {
        if (!aliveIds.has(id)) {
          entry.object.parent?.remove(entry.object);
          disposeEntryPbrMaps(entry);
          if (entry.kind === 'imported') {
            disposeClonedMaterialsOnly(entry.object);
          } else {
            disposeObject3D(entry.object);
          }
          map.delete(id);
        }
      }

      // Create or update nodes
      for (const node of sceneState.nodes) {
        let entry = map.get(node.id);
        const textSig = node.text3d
          ? `${node.text3d.text}|${node.text3d.depth}|${node.text3d.bevelSize}`
          : '';
        const imgSig = `${node.imageDataUrl ?? ''}|${node.imageAspect ?? 1.5}`;
        const lightKind = node.light?.lightKind;

        const importSig = `${node.libraryUrl ?? ''}|${node.importedRev ?? 0}`;

        const needsRebuild =
          !entry ||
          entry.kind !== node.kind ||
          entry.primitive !== node.primitive ||
          entry.lightKind !== lightKind ||
          (node.kind === 'imported' && entry.importSignature !== importSig) ||
          (node.primitive === 'text3d' && entry.textSignature !== textSig) ||
          (node.primitive === 'imagePlane' && entry.imageSignature !== imgSig);

        if (needsRebuild) {
          if (entry) {
            entry.object.parent?.remove(entry.object);
            disposeEntryPbrMaps(entry);
            if (entry.kind === 'imported') {
              disposeClonedMaterialsOnly(entry.object);
            } else {
              disposeObject3D(entry.object);
            }
          }

          if (node.kind === 'primitive') {
            const prim = node.primitive ?? 'box';
            const geo = createPrimitiveGeometry(prim, node.text3d, node.imageAspect);
            const mat = new THREE.MeshPhysicalMaterial({
              side: prim === 'plane' || prim === 'cyclorama' || prim === 'imagePlane'
                ? THREE.DoubleSide
                : THREE.FrontSide,
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.castShadow = prim !== 'cyclorama';
            mesh.receiveShadow = true;
            mesh.userData.stageNodeId = node.id;
            entry = {
              nodeId: node.id,
              kind: 'primitive',
              primitive: prim,
              textSignature: textSig,
              imageSignature: imgSig,
              object: mesh,
              mesh,
              material: mat,
            };
          } else if (node.kind === 'imported') {
            const imported = getImportedObject(node.id);
            const root = imported ? cloneObjectWithClonedMaterials(imported) : new THREE.Group();
            root.userData.stageNodeId = node.id;
            root.traverse((child) => {
              child.userData.stageNodeId = node.id;
            });
            entry = {
              nodeId: node.id,
              kind: 'imported',
              importSignature: importSig,
              object: root,
            };
          } else if (node.kind === 'light') {
            const lightGroup = buildLightObject(node);
            lightGroup.userData.stageNodeId = node.id;
            entry = {
              nodeId: node.id,
              kind: 'light',
              lightKind,
              object: lightGroup,
            };
          } else if (node.kind === 'camera') {
            const camGroup = buildCameraGizmoObject(node);
            camGroup.userData.stageNodeId = node.id;
            entry = {
              nodeId: node.id,
              kind: 'camera',
              object: camGroup,
            };
          } else {
            const grp = new THREE.Group();
            grp.userData.stageNodeId = node.id;
            entry = {
              nodeId: node.id,
              kind: 'group',
              object: grp,
            };
          }
          map.set(node.id, entry);
        }

        if (!entry) continue;

        // Sync properties
        entry.object.name = node.name;
        entry.object.visible =
          node.visible &&
          !(node.kind === 'camera' && sceneState.camera.cameraViewActive && sceneState.camera.activeCameraId === node.id);

        if (!isPlayingRef.current) {
          entry.object.position.set(node.position[0], node.position[1], node.position[2]);
          entry.object.rotation.set(
            node.rotation[0] * DEG2RAD,
            node.rotation[1] * DEG2RAD,
            node.rotation[2] * DEG2RAD,
          );
          entry.object.scale.set(node.scale[0], node.scale[1], node.scale[2]);
        }

        // Material updates
        if (entry.material && node.material) {
          applyMaterialProps(
            entry.material,
            node.material,
            sceneState.shading,
            entry,
            node.imageDataUrl,
          );
        } else if (entry.kind === 'imported') {
          const cfg = node.material;
          const rep = Math.max(0.25, cfg?.textureRepeat ?? 1);
          const paintedBase = cfg
            ? syncPbrSlotTexture(entry, 'baseColor', cfg.textureDataUrl, true, rep)
            : null;
          const paintedNormal = cfg
            ? syncPbrSlotTexture(entry, 'normal', cfg.normalMapDataUrl, false, rep)
            : null;
          const paintedRoughness = cfg
            ? syncPbrSlotTexture(entry, 'roughness', cfg.roughnessMapDataUrl, false, rep)
            : null;
          const paintedMetalness = cfg
            ? syncPbrSlotTexture(entry, 'metalness', cfg.metalnessMapDataUrl, false, rep)
            : null;
          const paintedAo = cfg
            ? syncPbrSlotTexture(entry, 'ao', cfg.aoMapDataUrl, false, rep)
            : null;
          const paintedEmissive = cfg
            ? syncPbrSlotTexture(entry, 'emissive', cfg.emissiveMapDataUrl, true, rep)
            : null;

          entry.object.traverse((child) => {
            const m = child as THREE.Mesh;
            if (!m.isMesh || !m.material) return;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const matItem of mats) {
              if (!(matItem instanceof THREE.MeshStandardMaterial)) continue;

              // Snapshot embedded GLB textures once so we can restore them after solid/clay shading
              if (!matItem.userData.__origMapsCaptured) {
                matItem.userData.__origMapsCaptured = true;
                matItem.userData.__origMap = matItem.map;
                matItem.userData.__origNormalMap = matItem.normalMap;
                matItem.userData.__origRoughnessMap = matItem.roughnessMap;
                matItem.userData.__origMetalnessMap = matItem.metalnessMap;
                matItem.userData.__origAoMap = matItem.aoMap;
                matItem.userData.__origEmissiveMap = matItem.emissiveMap;
              }

              if (sceneState.shading === 'solid') {
                matItem.color.set('#cbd5e1');
                matItem.roughness = 0.58;
                matItem.metalness = 0.05;
                matItem.opacity = 1;
                matItem.transparent = false;
                matItem.emissive.set('#000000');
                matItem.emissiveIntensity = 0;
                matItem.wireframe = false;
                matItem.map = null;
                matItem.normalMap = null;
                matItem.roughnessMap = null;
                matItem.metalnessMap = null;
                matItem.aoMap = null;
                matItem.emissiveMap = null;
                matItem.needsUpdate = true;
                continue;
              }

              matItem.wireframe = sceneState.shading === 'wireframe';

              if (cfg) {
                matItem.color.set(cfg.color || '#ffffff');
                matItem.roughness = cfg.roughness;
                matItem.metalness = cfg.metalness;
                matItem.opacity = cfg.opacity;
                matItem.transparent = cfg.opacity < 0.99 || cfg.transmission > 0.05;
                matItem.emissive.set(
                  paintedEmissive && (!cfg.emissive || cfg.emissive === '#000000')
                    ? '#ffffff'
                    : cfg.emissive || '#000000',
                );
                matItem.emissiveIntensity =
                  paintedEmissive && cfg.emissiveIntensity === 0 ? 1 : cfg.emissiveIntensity;

                if (matItem instanceof THREE.MeshPhysicalMaterial) {
                  matItem.clearcoat = cfg.clearcoat;
                  matItem.clearcoatRoughness = cfg.clearcoatRoughness;
                  matItem.transmission = cfg.transmission;
                  matItem.ior = cfg.ior || 1.5;
                }

                matItem.map = paintedBase ?? (matItem.userData.__origMap as THREE.Texture | null) ?? null;
                matItem.normalMap =
                  paintedNormal ?? (matItem.userData.__origNormalMap as THREE.Texture | null) ?? null;
                if (matItem.normalMap) {
                  const ns = cfg.normalScale ?? 1;
                  matItem.normalScale.set(ns, ns);
                }
                matItem.roughnessMap =
                  paintedRoughness ?? (matItem.userData.__origRoughnessMap as THREE.Texture | null) ?? null;
                matItem.metalnessMap =
                  paintedMetalness ?? (matItem.userData.__origMetalnessMap as THREE.Texture | null) ?? null;
                matItem.aoMap =
                  paintedAo ?? (matItem.userData.__origAoMap as THREE.Texture | null) ?? null;
                if (matItem.aoMap) {
                  matItem.aoMapIntensity = cfg.aoMapIntensity ?? 1;
                }
                matItem.emissiveMap =
                  paintedEmissive ?? (matItem.userData.__origEmissiveMap as THREE.Texture | null) ?? null;
                matItem.needsUpdate = true;
              }
            }
          });
        }

        // Light dynamic updates
        if (entry.kind === 'light' && node.light) {
          const lightObj = entry.object.getObjectByName('__light_source__') as THREE.Light | undefined;
          if (lightObj) {
            lightObj.color.set(node.light.color);
            if (lightObj instanceof THREE.DirectionalLight) {
              lightObj.intensity = node.light.intensity;
              lightObj.castShadow = node.light.castShadow;
            } else if (lightObj instanceof THREE.SpotLight) {
              lightObj.intensity = node.light.intensity * (node.light.lightKind === 'area' ? 5.5 : 6);
              lightObj.distance = node.light.distance;
              lightObj.angle = node.light.angle;
              lightObj.penumbra = node.light.penumbra;
              lightObj.castShadow = node.light.castShadow;
            } else if (lightObj instanceof THREE.PointLight) {
              lightObj.intensity = node.light.intensity * 4.5;
              lightObj.distance = node.light.distance;
              lightObj.castShadow = node.light.castShadow;
            }
          }
        }
      }

      // Sync parent-child hierarchy (safely avoiding cycles)
      for (const node of sceneState.nodes) {
        const entry = map.get(node.id);
        if (!entry) continue;

        let desiredParent: THREE.Object3D =
          node.kind === 'camera' || node.primitive === 'cyclorama'
            ? fixedRoot
            : turntableRoot;

        if (node.parentId && node.parentId !== node.id) {
          const parentEntry = map.get(node.parentId);
          if (parentEntry) {
            // Check for cycle
            let walk: THREE.Object3D | null = parentEntry.object;
            let cyclic = false;
            while (walk) {
              if (walk === entry.object) {
                cyclic = true;
                break;
              }
              walk = walk.parent;
            }
            if (!cyclic) {
              desiredParent = parentEntry.object;
            }
          }
        }

        if (entry.object.parent !== desiredParent) {
          desiredParent.add(entry.object);
        }
      }
    }, [sceneState.nodes, sceneState.shading, sceneState.camera.cameraViewActive, sceneState.camera.activeCameraId]);

    // Sync scrubbed timeline frame when paused
    useEffect(() => {
      if (!isPlaying) {
        applyAnimationAtTime(currentTime);
      }
    }, [currentTime, isPlaying, sceneState.animation, applyAnimationAtTime]);

    // Sync lighting preset, HDRI rotation/intensity, background type, grid & contact shadows
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      const lights = studioLightsRef.current;
      const grid = gridRef.current;
      const shadowFloor = shadowFloorRef.current;
      const cyc = studioCycloramaRef.current;
      if (!scene || !renderer || !lights || !grid || !shadowFloor || !cyc) return;

      const env = sceneState.environment;
      const preset = LIGHTING_PRESETS[env.lightingPreset] ?? LIGHTING_PRESETS['studio-softbox'];

      lights.ambient.color.set(preset.ambientColor);
      lights.ambient.intensity = preset.ambientIntensity;
      lights.hemi.color.set(preset.hemiSky);
      lights.hemi.groundColor.set(preset.hemiGround);
      lights.hemi.intensity = preset.hemiIntensity;
      lights.key.color.set(preset.keyColor);
      lights.key.intensity = preset.keyIntensity;
      lights.key.position.set(preset.keyPos[0], preset.keyPos[1], preset.keyPos[2]);
      lights.fill.color.set(preset.fillColor);
      lights.fill.intensity = preset.fillIntensity;
      lights.fill.position.set(preset.fillPos[0], preset.fillPos[1], preset.fillPos[2]);
      lights.rim.color.set(preset.rimColor);
      lights.rim.intensity = preset.rimIntensity;
      lights.rim.position.set(preset.rimPos[0], preset.rimPos[1], preset.rimPos[2]);

      scene.environmentIntensity = env.envIntensity;
      scene.environmentRotation.set(0, env.envRotation * DEG2RAD, 0);
      renderer.toneMappingExposure = env.exposure;

      if (bgGradTexRef.current) {
        bgGradTexRef.current.dispose();
        bgGradTexRef.current = null;
      }
      if (bgImageTexRef.current) {
        bgImageTexRef.current.dispose();
        bgImageTexRef.current = null;
      }

      if (env.backgroundType === 'transparent') {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
        cyc.visible = false;
      } else if (env.backgroundType === 'image' && env.bgImageUrl) {
        const loader = new THREE.TextureLoader();
        loader.setCrossOrigin('anonymous');
        const tex = loader.load(env.bgImageUrl);
        tex.colorSpace = THREE.SRGBColorSpace;
        bgImageTexRef.current = tex;
        scene.background = tex;
        renderer.setClearColor(new THREE.Color(env.bgColor || '#0f172a'), 1);
        cyc.visible = false;
      } else if (env.backgroundType === 'solid') {
        const col = new THREE.Color(env.bgColor || '#0f172a');
        scene.background = col;
        renderer.setClearColor(col, 1);
        cyc.visible = false;
      } else if (env.backgroundType === 'cyclorama') {
        const col = new THREE.Color(env.cycloramaColor || '#eef2f7');
        scene.background = col;
        renderer.setClearColor(col, 1);
        (cyc.material as THREE.MeshStandardMaterial).color.copy(col);
        cyc.visible = true;
      } else {
        const gradTex = createGradientTexture(env.bgGradientTop, env.bgGradientBottom);
        bgGradTexRef.current = gradTex;
        scene.background = gradTex;
        renderer.setClearColor(new THREE.Color(env.bgGradientBottom || '#dde6f2'), 1);
        cyc.visible = false;
      }

      grid.visible = env.showGrid && env.backgroundType !== 'transparent';
      shadowFloor.visible = env.contactShadows && !cyc.visible;
    }, [sceneState.environment]);

    // Optional remote HDRI (R2). Declared after the effect above so it can override scene.background.
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      if (!scene || !renderer) return;
      const env = sceneState.environment;
      const url = env.hdriUrl ?? '';
      hdriWantedRef.current = url;

      const apply = (cached: { url: string; env: THREE.Texture; source: THREE.Texture }) => {
        const latest = latestEnvRef.current;
        scene.environment = cached.env;
        if (latest?.hdriBackground) {
          scene.background = cached.source;
          scene.backgroundRotation.set(0, (latest.envRotation ?? 0) * DEG2RAD, 0);
          scene.backgroundIntensity = latest.envIntensity ?? 1;
        }
      };
      latestEnvRef.current = env;

      if (!url) {
        if (hdriCacheRef.current) {
          hdriCacheRef.current.env.dispose();
          hdriCacheRef.current.source.dispose();
          hdriCacheRef.current = null;
        }
        scene.environment = envTexRef.current;
        return;
      }
      if (hdriCacheRef.current?.url === url) {
        apply(hdriCacheRef.current);
        return;
      }
      void loadHdriEnvironment(url, renderer)
        .then(({ envMap, source }) => {
          if (hdriWantedRef.current !== url || rendererRef.current !== renderer) {
            envMap.dispose();
            source.dispose();
            return;
          }
          if (hdriCacheRef.current) {
            hdriCacheRef.current.env.dispose();
            hdriCacheRef.current.source.dispose();
          }
          hdriCacheRef.current = { url, env: envMap, source };
          apply(hdriCacheRef.current);
        })
        .catch(() => {
          // Offline / blocked: keep the procedural studio environment.
          if (hdriWantedRef.current === url) scene.environment = envTexRef.current;
        });
    }, [sceneState.environment]);

    useEffect(
      () => () => {
        hdriCacheRef.current?.env.dispose();
        hdriCacheRef.current?.source.dispose();
        hdriCacheRef.current = null;
      },
      [],
    );

    // Sync Camera focalLength/FOV, Camera View (Numpad 0), and lazy-loaded DOF pipeline
    useEffect(() => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      if (!camera || !controls || !renderer || !scene) return;

      const camCfg = sceneState.camera;
      camera.fov = camCfg.fov;
      camera.updateProjectionMatrix();

      if (camCfg.cameraViewActive && camCfg.activeCameraId) {
        if (!savedFreeCameraRef.current) {
          savedFreeCameraRef.current = {
            pos: camera.position.clone(),
            target: controls.target.clone(),
          };
        }
        const camNode = sceneState.nodes.find((n) => n.id === camCfg.activeCameraId);
        if (camNode && camNode.camera) {
          camera.position.set(camNode.position[0], camNode.position[1], camNode.position[2]);
          camera.fov = camNode.camera.fov || camCfg.fov;
          camera.updateProjectionMatrix();
          controls.target.set(
            camNode.camera.lookAt[0],
            camNode.camera.lookAt[1],
            camNode.camera.lookAt[2],
          );
          camera.lookAt(controls.target);
        }
        controls.enabled = false;
      } else {
        if (savedFreeCameraRef.current) {
          camera.position.copy(savedFreeCameraRef.current.pos);
          controls.target.copy(savedFreeCameraRef.current.target);
          savedFreeCameraRef.current = null;
          controls.update();
        }
        controls.enabled = true;
      }

      // Lazy-load Three.js EffectComposer + BokehPass only when DOF is enabled
      if (camCfg.dofEnabled && !dofRef.current && !dofLoadingRef.current) {
        dofLoadingRef.current = true;
        void Promise.all([
          import('three/examples/jsm/postprocessing/EffectComposer.js'),
          import('three/examples/jsm/postprocessing/RenderPass.js'),
          import('three/examples/jsm/postprocessing/BokehPass.js'),
          import('three/examples/jsm/postprocessing/OutputPass.js'),
        ])
          .then(([{ EffectComposer }, { RenderPass }, { BokehPass }, { OutputPass }]) => {
            if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;
            const composer = new EffectComposer(rendererRef.current);
            composer.addPass(new RenderPass(sceneRef.current, cameraRef.current));
            const bokehPass = new BokehPass(sceneRef.current, cameraRef.current, {
              focus: sceneStateRef.current.camera.dofFocusDistance,
              aperture: sceneStateRef.current.camera.dofAperture,
              maxblur: 0.012,
            });
            composer.addPass(bokehPass);
            composer.addPass(new OutputPass());
            const size = rendererRef.current.getSize(new THREE.Vector2());
            composer.setSize(size.x, size.y);
            dofRef.current = {
              composer,
              bokehPass: bokehPass as unknown as DofPipeline['bokehPass'],
            };
          })
          .catch(() => {
            // Gracefully ignore if WebGL float render targets are unsupported
          })
          .finally(() => {
            dofLoadingRef.current = false;
          });
      }
    }, [sceneState.camera, sceneState.nodes]);

    // Sync TransformControls attachment, mode, space, snap & Selection BoxHelper
    useEffect(() => {
      const tc = transformControlsRef.current;
      const selBox = selectionBoxRef.current;
      const multiPivot = multiPivotRef.current;
      if (!tc || !selBox || !multiPivot) return;

      const unlockedSelected = selectedIds
        .map((id) => ({
          node: sceneState.nodes.find((n) => n.id === id),
          entry: runtimeNodesRef.current.get(id),
        }))
        .filter((x) => x.node && x.entry && !x.node.locked && x.node.visible);

      if (unlockedSelected.length === 0 || transformMode === 'select' || isPlaying) {
        tc.detach();
      } else {
        tc.setMode(transformMode);
        tc.setSpace(transformSpace);
        tc.setTranslationSnap(snapEnabled ? 0.25 : null);
        tc.setRotationSnap(snapEnabled ? 15 * DEG2RAD : null);
        tc.setScaleSnap(snapEnabled ? 0.1 : null);

        if (unlockedSelected.length === 1 && unlockedSelected[0].entry) {
          tc.attach(unlockedSelected[0].entry.object);
        } else {
          // Place multi-select pivot at centroid
          const centroid = new THREE.Vector3();
          for (const item of unlockedSelected) {
            if (item.entry) centroid.add(item.entry.object.position);
          }
          centroid.divideScalar(unlockedSelected.length);
          multiPivot.position.copy(centroid);
          multiPivot.rotation.set(0, 0, 0);
          multiPivot.scale.set(1, 1, 1);
          tc.attach(multiPivot);
        }
      }

      // Highlight primary selected object with subtle BoxHelper
      const firstSelected = selectedIds
        .map((id) => runtimeNodesRef.current.get(id))
        .find((e) => Boolean(e && e.object.visible));
      if (firstSelected && !isPlaying) {
        selBox.setFromObject(firstSelected.object);
        selBox.visible = true;
      } else {
        selBox.visible = false;
      }
    }, [selectedIds, transformMode, transformSpace, snapEnabled, sceneState.nodes, isPlaying]);

    // Helper: temporarily hide all editor-only helpers/gizmos during still/video renders
    const setEditorHelpersVisible = useCallback((visible: boolean) => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (transformHelperRef.current) {
        transformHelperRef.current.visible = visible;
      }
      if (selectionBoxRef.current) {
        selectionBoxRef.current.visible = visible && selectedIdsRef.current.length > 0;
      }
      if (gridRef.current) {
        gridRef.current.visible =
          visible &&
          sceneStateRef.current.environment.showGrid &&
          sceneStateRef.current.environment.backgroundType !== 'transparent';
      }
      scene.traverse((obj) => {
        if (obj.name === '__stage_editor_helper__') {
          obj.visible = visible;
        }
      });
    }, []);

    // Quick camera presets
    const setQuickView = useCallback((view: QuickCameraView) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      const target = controls.target.clone();
      const dist = Math.max(3.5, camera.position.distanceTo(target));
      const presets: Record<QuickCameraView, [number, number, number]> = {
        hero: [3.8, 2.35, 4.7],
        front: [0, target.y, dist],
        back: [0, target.y, -dist],
        right: [dist, target.y, 0],
        left: [-dist, target.y, 0],
        top: [0, target.y + dist, 0.01],
        iso: [dist * 0.62, target.y + dist * 0.62, dist * 0.62],
      };
      const [x, y, z] = presets[view];
      camera.position.set(x, y, z);
      if (view === 'hero') {
        controls.target.set(0, 1.0, 0);
      }
      controls.update();
    }, []);

    // Focus specific node IDs (or active selection / whole stage), optionally smoothly animated
    const focusNodes = useCallback(
      (ids: string[], smooth = false) => {
        const run = (retriesLeft: number) => {
          const camera = cameraRef.current;
          const controls = controlsRef.current;
          if (!camera || !controls) return;

          const box = new THREE.Box3();
          if (ids.length > 0) {
            for (const id of ids) {
              const entry = runtimeNodesRef.current.get(id);
              if (entry) {
                entry.object.updateWorldMatrix(true, true);
                box.expandByObject(entry.object);
              }
            }
          } else if (turntableRootRef.current) {
            turntableRootRef.current.updateWorldMatrix(true, true);
            box.expandByObject(turntableRootRef.current);
          }

          if (box.isEmpty()) {
            if (retriesLeft > 0) {
              requestAnimationFrame(() => run(retriesLeft - 1));
              return;
            }
            setQuickView('hero');
            return;
          }

          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const radius = Math.max(size.length() * 0.5, 0.6);
          const fovRad = camera.fov * DEG2RAD;
          const dist = Math.max(2.4, (radius / Math.sin(fovRad / 2)) * 1.4);

          const dir = camera.position.clone().sub(controls.target);
          if (dir.lengthSq() < 0.001) dir.set(0.65, 0.38, 0.8);
          dir.normalize().multiplyScalar(dist);

          const targetPos = center.clone().add(dir);
          if (smooth) {
            cameraAnimRef.current = {
              startTime: performance.now(),
              durationMs: 420,
              fromPos: camera.position.clone(),
              toPos: targetPos,
              fromTarget: controls.target.clone(),
              toTarget: center,
            };
          } else {
            cameraAnimRef.current = null;
            controls.target.copy(center);
            camera.position.copy(targetPos);
            controls.update();
          }
        };
        run(3);
      },
      [setQuickView],
    );

    // Focus selected (F)
    const focusSelected = useCallback(() => {
      focusNodes(selectedIdsRef.current, true);
    }, [focusNodes]);

    // Imperative ref handle for high-res still render, video export, GLB export, drop-to-floor
    useImperativeHandle(
      ref,
      () => ({
        captureStill: async (options: StillRenderOptions): Promise<Blob | null> => {
          const renderer = rendererRef.current;
          const scene = sceneRef.current;
          const camera = cameraRef.current;
          if (!renderer || !scene || !camera) return null;

          const prevSize = renderer.getSize(new THREE.Vector2());
          const prevPixelRatio = renderer.getPixelRatio();
          const prevAspect = camera.aspect;
          const prevBg = scene.background;
          const prevCycVisible = studioCycloramaRef.current?.visible ?? false;
          const prevClearAlpha = renderer.getClearAlpha();
          const prevClearColor = renderer.getClearColor(new THREE.Color());

          const { width: rawW, height: rawH } = computeRenderDimensions(
            options.resolution,
            options.aspectRatio,
            prevSize.x / Math.max(1, prevSize.y),
          );
          // Clamp safely to GPU max renderbuffer size (keeps headless SwiftShader safe)
          const maxTex = Math.min(4096, renderer.capabilities.maxTextureSize || 2048);
          const scale = Math.min(1, maxTex / Math.max(rawW, rawH));
          const targetW = Math.max(2, Math.floor((rawW * scale) / 2) * 2);
          const targetH = Math.max(2, Math.floor((rawH * scale) / 2) * 2);

          try {
            setEditorHelpersVisible(false);
            if (options.transparent) {
              scene.background = null;
              renderer.setClearColor(0x000000, 0);
              if (studioCycloramaRef.current) studioCycloramaRef.current.visible = false;
            }

            renderer.setPixelRatio(1);
            renderer.setSize(targetW, targetH, false);
            camera.aspect = targetW / targetH;
            camera.updateProjectionMatrix();
            renderer.render(scene, camera);

            const mime =
              options.format === 'jpeg'
                ? 'image/jpeg'
                : options.format === 'webp'
                  ? 'image/webp'
                  : 'image/png';

            return await new Promise<Blob | null>((resolve) =>
              renderer.domElement.toBlob(
                (blob) => resolve(blob),
                mime,
                options.format === 'png' ? undefined : options.quality,
              ),
            );
          } finally {
            scene.background = prevBg;
            renderer.setClearColor(prevClearColor, prevClearAlpha);
            if (studioCycloramaRef.current) {
              studioCycloramaRef.current.visible = prevCycVisible;
            }
            renderer.setPixelRatio(prevPixelRatio);
            renderer.setSize(prevSize.x, prevSize.y, false);
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
            setEditorHelpersVisible(true);
            renderer.render(scene, camera);
          }
        },

        captureQuickPng: async (transparent = false): Promise<Blob | null> => {
          const renderer = rendererRef.current;
          const scene = sceneRef.current;
          const camera = cameraRef.current;
          if (!renderer || !scene || !camera) return null;

          const prevBg = scene.background;
          const prevCyc = studioCycloramaRef.current?.visible ?? false;
          const prevAlpha = renderer.getClearAlpha();
          const prevClear = renderer.getClearColor(new THREE.Color());

          try {
            setEditorHelpersVisible(false);
            if (transparent) {
              scene.background = null;
              renderer.setClearColor(0x000000, 0);
              if (studioCycloramaRef.current) studioCycloramaRef.current.visible = false;
            }
            renderer.render(scene, camera);
            return await new Promise<Blob | null>((resolve) =>
              renderer.domElement.toBlob((blob) => resolve(blob), 'image/png'),
            );
          } finally {
            scene.background = prevBg;
            renderer.setClearColor(prevClear, prevAlpha);
            if (studioCycloramaRef.current) studioCycloramaRef.current.visible = prevCyc;
            setEditorHelpersVisible(true);
            renderer.render(scene, camera);
          }
        },

        exportVideo: async (
          options: VideoExportOptions,
          callbacks: {
            onStatus: (msg: string) => void;
            onProgress: (pct: number) => void;
            onFrame?: (current: number, total: number) => void;
            signal?: AbortSignal;
          },
        ): Promise<VideoExportResult> => {
          const renderer = rendererRef.current;
          const scene = sceneRef.current;
          const camera = cameraRef.current;
          const controls = controlsRef.current;
          if (!renderer || !scene || !camera || !controls) {
            throw new Error('3D viewport is not initialized');
          }

          const signal = callbacks.signal;
          const checkAborted = () => {
            if (signal?.aborted) {
              throw new DOMException('Turntable export canceled.', 'AbortError');
            }
          };

          const prevSize = renderer.getSize(new THREE.Vector2());
          const prevPixelRatio = renderer.getPixelRatio();
          const prevAspect = camera.aspect;
          const prevCamPos = camera.position.clone();
          const prevTarget = controls.target.clone();
          const prevTime = currentTimeRef.current;
          const prevBg = scene.background;
          const prevCycVisible = studioCycloramaRef.current?.visible ?? false;
          const prevClearAlpha = renderer.getClearAlpha();
          const prevClearColor = renderer.getClearColor(new THREE.Color());
          const prevShadowFloorVisible = shadowFloorRef.current?.visible ?? true;

          animBaseCameraRef.current = { pos: prevCamPos.clone(), target: prevTarget.clone() };
          cameraAnimRef.current = null;
          isExportingRef.current = true;

          // Compute exact target dimensions
          const rawDims = options.turntable
            ? computeTurntableDimensions(options.turntable.aspect)
            : computeRenderDimensions(
                options.resolution,
                options.aspectRatio,
                prevSize.x / Math.max(1, prevSize.y),
              );
          const maxTex = Math.min(2048, renderer.capabilities.maxTextureSize || 2048);
          const dimScale = Math.min(1, maxTex / Math.max(rawDims.width, rawDims.height));
          const width = Math.max(2, Math.floor((rawDims.width * dimScale) / 2) * 2);
          const height = Math.max(2, Math.floor((rawDims.height * dimScale) / 2) * 2);

          // Compute active subject center for deterministic 360° turntable orbit
          const subjectBox = new THREE.Box3();
          const selIds = selectedIdsRef.current;
          if (selIds.length > 0) {
            for (const id of selIds) {
              const entry = runtimeNodesRef.current.get(id);
              if (entry && entry.kind !== 'camera' && entry.kind !== 'light' && entry.object.visible) {
                entry.object.updateWorldMatrix(true, true);
                subjectBox.expandByObject(entry.object);
              }
            }
          }
          if (subjectBox.isEmpty() && turntableRootRef.current) {
            turntableRootRef.current.updateWorldMatrix(true, true);
            subjectBox.expandByObject(turntableRootRef.current);
          }
          const subjectCenter = subjectBox.isEmpty()
            ? prevTarget.clone()
            : subjectBox.getCenter(new THREE.Vector3());

          const baseOffset = prevCamPos.clone().sub(subjectCenter);
          if (baseOffset.lengthSq() < 0.25) {
            baseOffset.set(3.4, 2.0, 4.2);
          }
          const yAxis = new THREE.Vector3(0, 1, 0);
          const rotatedOffset = new THREE.Vector3();

          try {
            checkAborted();
            setEditorHelpersVisible(false);

            // Apply turntable background mode if specified
            const tt = options.turntable;
            const wantsTransparent = tt?.backgroundMode === 'transparent';
            if (tt) {
              if (tt.backgroundMode === 'transparent') {
                scene.background = null;
                renderer.setClearColor(0x000000, 0);
                if (studioCycloramaRef.current) studioCycloramaRef.current.visible = false;
                if (shadowFloorRef.current) shadowFloorRef.current.visible = false;
              } else if (tt.backgroundMode === 'solid') {
                const col = new THREE.Color(tt.backgroundColor || '#14171f');
                scene.background = col;
                renderer.setClearColor(col, 1);
                if (studioCycloramaRef.current) studioCycloramaRef.current.visible = false;
              } else {
                // studio-dark
                const col = new THREE.Color('#14171f');
                scene.background = col;
                renderer.setClearColor(col, 1);
                if (studioCycloramaRef.current) studioCycloramaRef.current.visible = false;
              }
            }

            renderer.setPixelRatio(1);
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();

            const duration = Math.max(1, Math.min(10, options.duration));
            const fps = options.fps;
            const totalFrames = Math.max(12, Math.round(duration * fps));
            const dirSign = tt?.direction === 'ccw' ? 1 : -1;

            const renderFrameAtIndex = (frameIdx: number) => {
              if (tt) {
                // Exact normalized 0 -> 2π seamless orbit (frame totalFrames wraps to frame 0)
                const norm = frameIdx / totalFrames;
                const angle = norm * Math.PI * 2 * dirSign;
                rotatedOffset.copy(baseOffset).applyAxisAngle(yAxis, angle);
                camera.position.copy(subjectCenter).add(rotatedOffset);
                camera.lookAt(subjectCenter);
              } else {
                applyAnimationAtTime(frameIdx / fps);
              }
              renderer.render(scene, camera);
            };

            let useMp4WebCodecs = options.format === 'mp4';
            let fallbackNote: string | undefined;

            if (useMp4WebCodecs) {
              const hasVideoEncoder =
                typeof window !== 'undefined' &&
                typeof (window as unknown as Record<string, unknown>).VideoEncoder === 'function';
              let mbModule: typeof import('mediabunny') | null = null;
              let avcCodec: import('mediabunny').VideoCodec | null = null;

              if (hasVideoEncoder) {
                try {
                  mbModule = await import('mediabunny');
                  avcCodec = await mbModule.getFirstEncodableVideoCodec(['avc'], {
                    width,
                    height,
                    bitrate: 8_000_000,
                  });
                } catch {
                  avcCodec = null;
                }
              }

              if (mbModule && avcCodec) {
                callbacks.onStatus(
                  `Encoding MP4 (${width}×${height} @ ${fps}fps via WebCodecs)…`,
                );
                if (wantsTransparent) {
                  // MP4 H.264 does not carry an alpha channel; composite onto dark studio backdrop
                  const col = new THREE.Color('#14171f');
                  scene.background = col;
                  renderer.setClearColor(col, 1);
                  fallbackNote =
                    'MP4 (H.264) does not support transparency — rendered with Studio Dark background. Choose WebM for alpha transparency.';
                }

                const stagingCanvas = document.createElement('canvas');
                stagingCanvas.width = width;
                stagingCanvas.height = height;
                const stagingCtx = stagingCanvas.getContext('2d');
                if (!stagingCtx) {
                  throw new Error('2D staging canvas unavailable for MP4 export.');
                }

                const format = new mbModule.Mp4OutputFormat({ fastStart: 'in-memory' });
                const target = new mbModule.BufferTarget();
                const output = new mbModule.Output({ format, target });
                const videoSource = new mbModule.CanvasSource(stagingCanvas, {
                  codec: avcCodec,
                  bitrate: 8_000_000,
                  hardwareAcceleration: 'prefer-hardware',
                  keyFrameInterval: 2,
                });
                output.addVideoTrack(videoSource, { frameRate: fps });
                await output.start();

                const frameDur = 1 / fps;
                for (let i = 0; i < totalFrames; i += 1) {
                  checkAborted();
                  renderFrameAtIndex(i);
                  stagingCtx.clearRect(0, 0, width, height);
                  stagingCtx.drawImage(renderer.domElement, 0, 0, width, height);
                  await videoSource.add(i * frameDur, frameDur);

                  callbacks.onFrame?.(i + 1, totalFrames);
                  if (i % 3 === 0 || i === totalFrames - 1) {
                    callbacks.onProgress(Math.min(95, Math.round(((i + 1) / totalFrames) * 94)));
                    callbacks.onStatus(
                      `Encoding MP4 frame ${i + 1}/${totalFrames} (${width}×${height})…`,
                    );
                    await new Promise((r) => window.setTimeout(r, 0));
                  }
                }

                checkAborted();
                videoSource.close();
                callbacks.onStatus('Finalizing MP4 container…');
                await output.finalize();
                const buf = target.buffer;
                if (!buf || buf.byteLength === 0) {
                  throw new Error('MP4 encoder produced an empty file.');
                }
                callbacks.onProgress(100);
                callbacks.onStatus('MP4 turntable ready.');
                return {
                  blob: new Blob([buf], { type: 'video/mp4' }),
                  actualFormat: 'mp4',
                  mimeType: 'video/mp4',
                  width,
                  height,
                  duration,
                  fps,
                  fallbackNote,
                };
              }

              // Graceful fallback to WebM when WebCodecs H.264 MP4 is unavailable
              useMp4WebCodecs = false;
              fallbackNote =
                'This browser lacks client-side MP4 (WebCodecs H.264) encoding — automatically exported as WebM instead.';
            }

            // WebM recording directly from WebGL canvas via captureStream(fps) + MediaRecorder
            // (avoids synchronous 2D glReadPixels readback overhead on mobile/software GPUs).
            if (
              typeof MediaRecorder === 'undefined' ||
              typeof renderer.domElement.captureStream !== 'function'
            ) {
              throw new Error('WebM canvas recording is unavailable in this browser.');
            }

            const preferredCandidates = wantsTransparent
              ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
              : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
            const mimeType =
              preferredCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ??
              pickSupportedWebmMime();

            const stream = renderer.domElement.captureStream(fps);
            const chunks: Blob[] = [];
            const recorder = mimeType
              ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_500_000 })
              : new MediaRecorder(stream);

            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) chunks.push(ev.data);
            };

            const stopped = new Promise<Blob>((resolve, reject) => {
              recorder.onstop = () => {
                resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
              };
              recorder.onerror = () =>
                reject(new Error('MediaRecorder failed while recording WebM.'));
            });

            callbacks.onStatus(
              fallbackNote
                ? 'MP4 unavailable — recording WebM turntable…'
                : `Recording WebM turntable (${width}×${height} @ ${fps}fps)…`,
            );

            // Render initial frame before starting MediaRecorder
            renderFrameAtIndex(0);
            recorder.start();

            const targetFrameMs = Math.max(12, Math.round((1000 / fps) * 0.55));
            let webmBlob: Blob;
            try {
              for (let i = 0; i < totalFrames; i += 1) {
                checkAborted();
                const frameStart = performance.now();
                renderFrameAtIndex(i);
                callbacks.onFrame?.(i + 1, totalFrames);
                if (i % 2 === 0 || i === totalFrames - 1) {
                  callbacks.onProgress(Math.min(95, Math.round(((i + 1) / totalFrames) * 95)));
                  callbacks.onStatus(`Recording frame ${i + 1}/${totalFrames}…`);
                }
                const elapsed = performance.now() - frameStart;
                const delay = Math.max(0, Math.round(targetFrameMs - elapsed));
                // Wait for compositor commit so WebGL captureStream captures the rendered frame
                await new Promise<void>((r) =>
                  requestAnimationFrame(() => {
                    if (delay > 0) window.setTimeout(r, delay);
                    else r();
                  }),
                );
              }

              if (recorder.state === 'recording') {
                recorder.stop();
              }
              webmBlob = await stopped;
            } catch (err) {
              if (recorder.state !== 'inactive') {
                try {
                  recorder.stop();
                } catch {
                  // Ignore
                }
              }
              throw err;
            } finally {
              stream.getTracks().forEach((t) => t.stop());
            }

            checkAborted();
            if (webmBlob.size === 0) {
              throw new Error('WebM recorder produced an empty video.');
            }
            callbacks.onProgress(100);
            callbacks.onStatus('WebM turntable ready.');
            return {
              blob: webmBlob,
              actualFormat: 'webm',
              mimeType: mimeType || 'video/webm',
              width,
              height,
              duration,
              fps,
              fallbackNote,
            };
          } finally {
            isExportingRef.current = false;
            camera.position.copy(prevCamPos);
            controls.target.copy(prevTarget);
            controls.update();
            scene.background = prevBg;
            renderer.setClearColor(prevClearColor, prevClearAlpha);
            if (studioCycloramaRef.current) {
              studioCycloramaRef.current.visible = prevCycVisible;
            }
            if (shadowFloorRef.current) {
              shadowFloorRef.current.visible = prevShadowFloorVisible;
            }
            if (!options.turntable) {
              applyAnimationAtTime(prevTime);
            }
            renderer.setPixelRatio(prevPixelRatio);
            renderer.setSize(prevSize.x, prevSize.y, false);
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
            setEditorHelpersVisible(true);
            renderer.render(scene, camera);
          }
        },

        exportGltf: async (binary: boolean): Promise<Blob> => {
          const root = turntableRootRef.current;
          if (!root) throw new Error('Scene not ready');
          setEditorHelpersVisible(false);
          try {
            return await exportSceneToGltfBlob(root, binary);
          } finally {
            setEditorHelpersVisible(true);
          }
        },

        exportNodeGltf: async (nodeId: string): Promise<Blob | null> => {
          const entry = runtimeNodesRef.current.get(nodeId);
          if (!entry) return null;
          const clone = entry.object.clone(true);
          clone.position.set(0, 0, 0);
          clone.rotation.set(0, 0, 0);
          clone.scale.set(1, 1, 1);
          clone.updateMatrixWorld(true);
          return exportSceneToGltfBlob(clone, true);
        },

        setQuickView,
        focusSelected,
        focusNodes,

        computeDropToFloorPositions: (): Map<string, Vec3> => {
          const result = new Map<string, Vec3>();
          for (const id of selectedIdsRef.current) {
            const entry = runtimeNodesRef.current.get(id);
            if (!entry) continue;
            entry.object.updateWorldMatrix(true, true);
            const box = new THREE.Box3().setFromObject(entry.object);
            if (!box.isEmpty()) {
              const dy = -box.min.y;
              result.set(id, [
                round3(entry.object.position.x),
                round3(entry.object.position.y + dy),
                round3(entry.object.position.z),
              ]);
            }
          }
          return result;
        },
      }),
      [applyAnimationAtTime, focusNodes, focusSelected, setEditorHelpersVisible, setQuickView],
    );

    // Project a client-space point onto the y=0 ground plane (for drag-to-viewport placement).
    const projectClientPointToGround = (clientX: number, clientY: number): Vec3 | null => {
      const camera = cameraRef.current;
      const host = hostRef.current;
      if (!camera || !host) return null;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -(((clientY - rect.top) / rect.height) * 2 - 1),
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (!hit || !Number.isFinite(hit.x) || Math.hypot(hit.x, hit.z) > 60) return null;
      return [hit.x, 0, hit.z];
    };

    // Compute Aspect Ratio letterbox overlay dimensions (percentage inset)
    const aspectValue = ASPECT_RATIO_VALUES[sceneState.aspectRatio];

    return (
      <div
        className={`stage-viewport-wrap ${sceneState.environment.backgroundType === 'transparent' ? 'stage-checkerboard' : ''} ${dragActive ? 'stage-drag-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onDropFiles(e.dataTransfer.files);
            return;
          }
          const raw = e.dataTransfer.getData(STAGE_ASSET_MIME);
          if (raw && onDropLibraryAsset) {
            try {
              onDropLibraryAsset(JSON.parse(raw), projectClientPointToGround(e.clientX, e.clientY));
            } catch {
              /* ignore malformed payloads */
            }
          }
        }}
      >
        <div
          ref={hostRef}
          className="stage-canvas-host"
          aria-label="Interactive Three.js 3D studio viewport"
        />

        {/* Aspect Ratio Frame & Rule-of-Thirds Overlay */}
        {(aspectValue !== null || sceneState.camera.ruleOfThirds) && (
          <div className="stage-frame-overlay" aria-hidden="true">
            <div
              className={`stage-frame-box ${aspectValue !== null ? 'has-aspect' : ''}`}
              style={
                aspectValue !== null
                  ? { aspectRatio: String(aspectValue) }
                  : { width: '100%', height: '100%' }
              }
            >
              {aspectValue !== null && (
                <span className="stage-frame-badge mono">
                  {sceneState.aspectRatio}
                </span>
              )}
              {sceneState.camera.ruleOfThirds && (
                <div className="stage-thirds-grid">
                  <span className="third-v v1" />
                  <span className="third-v v2" />
                  <span className="third-h h1" />
                  <span className="third-h h2" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Quick-View Axis Gizmo (Top-Right of Viewport) */}
        <div className="stage-view-gizmo" aria-label="Quick camera views">
          <div className="stage-view-gizmo-axes" title={`Azimuth ${viewAngles.az}° · Elevation ${viewAngles.el}°`}>
            <span className="axis-dot axis-x">X</span>
            <span className="axis-dot axis-y">Y</span>
            <span className="axis-dot axis-z">Z</span>
          </div>
          <div className="stage-view-gizmo-btns">
            <button type="button" onClick={() => setQuickView('front')} title="Front View">F</button>
            <button type="button" onClick={() => setQuickView('right')} title="Right Side View">R</button>
            <button type="button" onClick={() => setQuickView('top')} title="Top View">T</button>
            <button type="button" onClick={() => setQuickView('hero')} title="3/4 Perspective">3D</button>
            <button
              type="button"
              className={sceneState.camera.cameraViewActive ? 'active' : ''}
              onClick={onToggleCameraView}
              title="Toggle Camera View (Numpad 0)"
            >
              Cam
            </button>
          </div>
        </div>

        {/* Live Transform Numeric Readout */}
        {gizmoReadout && (
          <div className="stage-live-readout mono" role="status">
            {gizmoReadout}
          </div>
        )}

        {/* Drag-and-drop Overlay Hint */}
        {dragActive && (
          <div className="stage-drop-overlay">
            <div className="stage-drop-card">
              Drop <strong>.GLB / .GLTF / .OBJ / .STL</strong> models or <strong>.PNG / .JPG</strong> image planes
            </div>
          </div>
        )}

        {/* Bottom-left Viewport HUD */}
        <div className="stage-hud">
          <span className="stage-hud-pill mono">{fps} FPS</span>
          <span className="stage-hud-pill mono">{sceneState.camera.focalLength}mm</span>
          {sceneState.camera.cameraViewActive && (
            <span className="stage-hud-pill stage-cam-pill">Camera View (Num 0)</span>
          )}
          <span className="stage-hud-pill">
            {selectedIds.length > 0
              ? `${selectedIds.length} selected · G/R/S · F focus`
              : 'Orbit · Shift+Click multi · Drop GLB/OBJ/STL/PNG'}
          </span>
        </div>
      </div>
    );
  },
);
