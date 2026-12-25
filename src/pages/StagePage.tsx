import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Sun,
  Moon,
  RotateCcw,
  Grid3x3,
  Play,
  Pause,
  Camera,
  Layers,
  Upload,
  Box,
  Sparkles,
  Video,
  Square,
  Send,
  ChevronDown,
  LayoutTemplate,
  Image as ImageIcon,
  Film,
  HardDrive,
  Download,
  X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import type { StudioHandoffState } from '../utils/studioRouter';

type ShapeKind = 'torusKnot' | 'icosahedron' | 'monolith' | 'sphere';
type LightingPreset = 'daylight' | 'rim' | 'dramatic';
type CameraPreset = 'perspective' | 'front' | 'top' | 'iso';
type StageBackgroundMode = 'light' | 'dark' | 'brand' | 'transparent';

interface StageProjectState {
  shape: ShapeKind;
  lighting: LightingPreset;
  backgroundMode: StageBackgroundMode;
  lightsEnabled: boolean;
  wireframe: boolean;
  showGrid: boolean;
  autoRotate: boolean;
  color: string;
  roughness: number;
  metalness: number;
}

const DEFAULT_STAGE_STATE: StageProjectState = {
  shape: 'torusKnot',
  lighting: 'daylight',
  backgroundMode: 'light',
  lightsEnabled: true,
  wireframe: false,
  showGrid: true,
  autoRotate: true,
  color: '#2563eb',
  roughness: 0.24,
  metalness: 0.35,
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { label: string; pos: [number, number, number] }
> = {
  perspective: { label: '3/4 Hero', pos: [3.6, 2.3, 4.4] },
  front: { label: 'Front', pos: [0, 1.3, 5.2] },
  top: { label: 'Top', pos: [0, 6.2, 0.01] },
  iso: { label: 'Isometric', pos: [4.2, 4.2, 4.2] },
};

const MATERIAL_SWATCHES = [
  { name: 'Cobalt', hex: '#2563eb' },
  { name: 'Slate', hex: '#334155' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Porcelain', hex: '#e2e8f0' },
  { name: 'Amber', hex: '#d97706' },
];

function buildGeometry(kind: ShapeKind): THREE.BufferGeometry {
  switch (kind) {
    case 'torusKnot':
      return new THREE.TorusKnotGeometry(1.05, 0.34, 180, 32);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(1.35, 1);
    case 'monolith':
      return new THREE.BoxGeometry(1.5, 2.1, 0.9, 2, 2, 2);
    case 'sphere':
      return new THREE.SphereGeometry(1.32, 64, 48);
  }
}

function buildBrandGradientTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, colorA || '#2563eb');
    grad.addColorStop(1, colorB || '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

function pickSupportedWebmMime(): string {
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

export default function StagePage() {
  const navigate = useNavigate();
  const { activeKit } = useBrainStore();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const subjectGroupRef = useRef<THREE.Group | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const customModelRef = useRef<THREE.Object3D | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const brandTexRef = useRef<THREE.CanvasTexture | null>(null);
  const lightsRef = useRef<{
    ambient: THREE.AmbientLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    fill: THREE.HemisphereLight;
  } | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const autoRotateRef = useRef(true);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderTimerRef = useRef<number | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const {
    projectName,
    setProjectName,
    data: stageState,
    setData: setStageState,
    saveStatus,
  } = useStudioProject<StageProjectState>({
    toolId: 'stage',
    defaultName: 'Studio 3D Scene',
    initialData: DEFAULT_STAGE_STATE,
    normalize: (raw) => {
      const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<StageProjectState>;
      return {
        ...DEFAULT_STAGE_STATE,
        ...r,
        backgroundMode: r.backgroundMode ?? 'light',
      };
    },
    getSummary: (s) => `${s.shape} · ${s.lighting}`,
  });

  const [fps, setFps] = useState(60);
  const [camCoords, setCamCoords] = useState('3.6, 2.3, 4.4');
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [isRecordingTurntable, setIsRecordingTurntable] = useState(false);
  const [turntableBlob, setTurntableBlob] = useState<Blob | null>(null);
  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const {
    shape,
    lighting,
    backgroundMode = 'light',
    lightsEnabled,
    wireframe,
    showGrid,
    autoRotate,
    color,
    roughness,
    metalness,
  } = stageState;

  const patchState = useCallback(
    (partial: Partial<StageProjectState>) => {
      setStageState((prev) => ({ ...prev, ...partial }));
    },
    [setStageState],
  );

  const stageLocation = useLocation();
  const stageHandoffRef = useRef(false);
  useEffect(() => {
    if (stageHandoffRef.current) return;
    const handoff = stageLocation.state as StudioHandoffState | null;
    if (!handoff) return;
    stageHandoffRef.current = true;
    if (handoff.studioPrompt && handoff.studioStarter === 'prompt') {
      setProjectName(handoff.studioPrompt.trim().slice(0, 40));
    } else if (handoff.studioStarter === 'mockup') {
      setProjectName('3D Hero Mockup');
    }
    if (handoff.brainContext?.primaryColor) {
      setStageState((prev) => ({
        ...prev,
        color: handoff.brainContext?.primaryColor ?? prev.color,
        lighting: handoff.studioStarter === 'mockup' ? 'rim' : prev.lighting,
      }));
    }
  }, [stageLocation.state, setProjectName, setStageState]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f4f7fb');
    sceneRef.current = scene;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(3.6, 2.3, 4.4);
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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.2, 0);
    controls.minDistance = 1.6;
    controls.maxDistance = 18;
    controlsRef.current = controls;

    const ambient = new THREE.AmbientLight('#ffffff', 0.6);
    const fill = new THREE.HemisphereLight('#e0f2fe', '#cbd5e1', 0.85);
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(5, 8, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 25;

    const rim = new THREE.DirectionalLight('#93c5fd', 0.9);
    rim.position.set(-5, 4, -5);

    scene.add(ambient, fill, key, rim);
    lightsRef.current = { ambient, key, rim, fill };

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.55;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(14, 18, '#94a3b8', '#dbe3ee');
    grid.position.y = -1.54;
    scene.add(grid);
    gridRef.current = grid;

    const subjectGroup = new THREE.Group();
    subjectGroup.position.y = 0.2;
    scene.add(subjectGroup);
    subjectGroupRef.current = subjectGroup;

    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2563eb'),
      roughness: 0.24,
      metalness: 0.35,
    });
    materialRef.current = material;

    const mesh = new THREE.Mesh(buildGeometry('torusKnot'), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    subjectGroup.add(mesh);
    meshRef.current = mesh;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let frameCount = 0;
    let lastTime = performance.now();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (autoRotateRef.current && subjectGroupRef.current) {
        subjectGroupRef.current.rotation.y += 0.008;
        if (!customModelRef.current) {
          subjectGroupRef.current.rotation.x += 0.0014;
        }
      }
      controls.update();
      renderer.render(scene, camera);

      frameCount += 1;
      const now = performance.now();
      if (now - lastTime >= 500) {
        setFps(Math.round((frameCount * 1000) / (now - lastTime)));
        setCamCoords(
          `${camera.position.x.toFixed(1)}, ${camera.position.y.toFixed(1)}, ${camera.position.z.toFixed(1)}`,
        );
        frameCount = 0;
        lastTime = now;
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      if (recorderTimerRef.current) {
        window.clearTimeout(recorderTimerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      resizeObserver.disconnect();
      controls.dispose();
      if (customModelRef.current) {
        disposeObject3D(customModelRef.current);
        customModelRef.current = null;
      }
      if (brandTexRef.current) {
        brandTexRef.current.dispose();
        brandTexRef.current = null;
      }
      mesh.geometry.dispose();
      material.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const prev = mesh.geometry;
    mesh.geometry = buildGeometry(shape);
    prev.dispose();
  }, [shape]);

  useEffect(() => {
    const mat = materialRef.current;
    if (!mat) return;
    mat.color.set(color);
    mat.roughness = roughness;
    mat.metalness = metalness;
    mat.wireframe = wireframe;
    mat.needsUpdate = true;

    // Also update wireframe flag on imported custom GLB meshes when toggled
    if (customModelRef.current) {
      customModelRef.current.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh && m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((entry) => {
            if ('wireframe' in entry) {
              (entry as THREE.MeshStandardMaterial).wireframe = wireframe;
            }
          });
        }
      });
    }
  }, [color, roughness, metalness, wireframe]);

  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid && backgroundMode !== 'transparent';
    }
  }, [showGrid, backgroundMode]);

  useEffect(() => {
    const lights = lightsRef.current;
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!lights || !scene || !renderer) return;

    if (!lightsEnabled) {
      lights.ambient.intensity = 0.28;
      lights.fill.intensity = 0.14;
      lights.key.intensity = 0.12;
      lights.rim.intensity = 0.12;
    } else if (lighting === 'daylight') {
      lights.ambient.intensity = 0.65;
      lights.fill.intensity = 0.85;
      lights.key.color.set('#ffffff');
      lights.key.intensity = 1.6;
      lights.rim.color.set('#93c5fd');
      lights.rim.intensity = 0.9;
    } else if (lighting === 'rim') {
      lights.ambient.intensity = 0.3;
      lights.fill.intensity = 0.42;
      lights.key.color.set('#dbeafe');
      lights.key.intensity = 0.9;
      lights.rim.color.set('#38bdf8');
      lights.rim.intensity = 2.4;
    } else {
      lights.ambient.intensity = 0.2;
      lights.fill.intensity = 0.28;
      lights.key.color.set('#fef3c7');
      lights.key.intensity = 2.2;
      lights.rim.color.set('#60a5fa');
      lights.rim.intensity = 1.1;
    }

    if (brandTexRef.current) {
      brandTexRef.current.dispose();
      brandTexRef.current = null;
    }

    if (backgroundMode === 'transparent') {
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
    } else if (backgroundMode === 'dark') {
      renderer.setClearColor(0x0b1120, 1);
      scene.background = new THREE.Color('#0b1120');
    } else if (backgroundMode === 'brand') {
      renderer.setClearColor(0x0f172a, 1);
      const tex = buildBrandGradientTexture(
        activeKit.primaryColor,
        activeKit.secondaryColor,
      );
      brandTexRef.current = tex;
      scene.background = tex;
    } else {
      renderer.setClearColor(0xf4f7fb, 1);
      scene.background = new THREE.Color(
        !lightsEnabled
          ? '#e2e8f0'
          : lighting === 'rim'
            ? '#e8eff8'
            : lighting === 'dramatic'
              ? '#edf2f7'
              : '#f4f7fb',
      );
    }
  }, [
    lighting,
    lightsEnabled,
    backgroundMode,
    activeKit.primaryColor,
    activeKit.secondaryColor,
  ]);

  const applyCameraPreset = (preset: CameraPreset) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const [x, y, z] = CAMERA_PRESETS[preset].pos;
    camera.position.set(x, y, z);
    controls.target.set(0, 0.2, 0);
    controls.update();
  };

  const clearCustomModel = useCallback(() => {
    const group = subjectGroupRef.current;
    if (customModelRef.current && group) {
      group.remove(customModelRef.current);
      disposeObject3D(customModelRef.current);
      customModelRef.current = null;
    }
    if (meshRef.current) {
      meshRef.current.visible = true;
    }
    setCustomModelName(null);
  }, []);

  const handleImportGlbFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
        showToast('Please choose a .glb or .gltf 3D model file.');
        return;
      }
      const group = subjectGroupRef.current;
      if (!group) return;

      try {
        const buffer = await file.arrayBuffer();
        const loader = new GLTFLoader();
        loader.parse(
          buffer,
          '',
          (gltf) => {
            if (customModelRef.current) {
              group.remove(customModelRef.current);
              disposeObject3D(customModelRef.current);
              customModelRef.current = null;
            }
            const root = gltf.scene;
            // Auto-center & normalize bounding box to fit stage (~2.4 units)
            const box = new THREE.Box3().setFromObject(root);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const scale = 2.4 / maxDim;
            root.scale.setScalar(scale);
            root.position.set(
              -center.x * scale,
              -center.y * scale,
              -center.z * scale,
            );
            root.traverse((child) => {
              const m = child as THREE.Mesh;
              if (m.isMesh) {
                m.castShadow = true;
                m.receiveShadow = true;
              }
            });
            group.rotation.set(0, 0, 0);
            group.add(root);
            customModelRef.current = root;
            if (meshRef.current) {
              meshRef.current.visible = false;
            }
            setCustomModelName(file.name);
            setProjectName(file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 40));
            showToast(`Loaded 3D model "${file.name}" (100% client-side WebGL).`);
          },
          () => {
            showToast(`Could not parse "${file.name}". Ensure embedded GLB/GLTF textures.`);
          },
        );
      } catch {
        showToast(`Failed to read "${file.name}".`);
      }
    },
    [setProjectName, showToast],
  );

  const captureRenderBlob = useCallback(async (): Promise<Blob | null> => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return null;
    renderer.render(scene, camera);
    return new Promise<Blob | null>((resolve) =>
      renderer.domElement.toBlob((blob) => resolve(blob), 'image/png'),
    );
  }, []);

  const handleExportRender = async () => {
    const blob = await captureRenderBlob();
    if (!blob) return;
    const slug = (projectName.trim() || 'stage-render')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${slug}.png`;
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exported ${slug}.png${backgroundMode === 'transparent' ? ' (transparent alpha)' : ''}.`);
  };

  const stopTurntableRecording = useCallback(() => {
    if (recorderTimerRef.current) {
      window.clearTimeout(recorderTimerRef.current);
      recorderTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecordingTurntable(false);
  }, []);

  const handleToggleTurntableRecord = useCallback(() => {
    if (isRecordingTurntable) {
      stopTurntableRecording();
      return;
    }
    const renderer = rendererRef.current;
    if (!renderer || typeof MediaRecorder === 'undefined') {
      showToast('Canvas video recording is unavailable in this browser.');
      return;
    }
    const canvas = renderer.domElement;
    if (typeof canvas.captureStream !== 'function') {
      showToast('captureStream() is unavailable in this browser.');
      return;
    }
    patchState({ autoRotate: true });
    recordedChunksRef.current = [];
    const stream = canvas.captureStream(30);
    const mimeType = pickSupportedWebmMime();
    try {
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      rec.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, {
          type: mimeType || 'video/webm',
        });
        if (blob.size > 0) {
          setTurntableBlob(blob);
          showToast('360° Turntable WebM captured! Download or Send to Cut.');
        }
        setIsRecordingTurntable(false);
      };
      recorderRef.current = rec;
      rec.start(200);
      setIsRecordingTurntable(true);
      showToast('Recording 360° Turntable (auto-stops in 4s)…');
      recorderTimerRef.current = window.setTimeout(() => {
        stopTurntableRecording();
      }, 4000);
    } catch {
      showToast('Unable to start MediaRecorder on WebGL canvas.');
    }
  }, [isRecordingTurntable, patchState, showToast, stopTurntableRecording]);

  const handleDownloadTurntable = () => {
    if (!turntableBlob) return;
    const slug = (projectName.trim() || 'stage-turntable')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const url = URL.createObjectURL(turntableBlob);
    const link = document.createElement('a');
    link.download = `${slug}-360.webm`;
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleHandoff = async (
    target: 'canvas' | 'photo' | 'cut-png' | 'cut-video' | 'drive',
  ) => {
    setHandoffMenuOpen(false);
    setHandoffBusy(true);
    try {
      const slug = (projectName.trim() || 'stage-render')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');

      if (target === 'cut-video') {
        if (!turntableBlob) {
          showToast('Record a 360° Turntable clip first.');
          return;
        }
        const id = await createStudioHandoff({
          sourceTool: 'stage',
          targetTool: 'cut',
          mode: 'media',
          name: `${slug}-turntable.webm`,
          blob: turntableBlob,
        });
        navigate(`/cut?handoff=${encodeURIComponent(id)}`);
        return;
      }

      const blob = await captureRenderBlob();
      if (!blob) {
        showToast('Could not capture 3D viewport frame.');
        return;
      }

      if (target === 'drive') {
        const res = await saveBlobToGleedwaveDrive(blob, `${slug}.png`);
        showToast(res.message);
        return;
      }

      if (target === 'canvas') {
        const id = await createStudioHandoff({
          sourceTool: 'stage',
          targetTool: 'canvas',
          mode: 'layer',
          name: `${slug}.png`,
          blob,
        });
        navigate(`/canvas/edit?handoff=${encodeURIComponent(id)}`);
        return;
      }

      if (target === 'photo') {
        const id = await createStudioHandoff({
          sourceTool: 'stage',
          targetTool: 'photo',
          mode: 'replace',
          name: `${slug}.png`,
          blob,
        });
        navigate(`/photo?handoff=${encodeURIComponent(id)}`);
        return;
      }

      const id = await createStudioHandoff({
        sourceTool: 'stage',
        targetTool: 'cut',
        mode: 'media',
        name: `${slug}.png`,
        blob,
      });
      navigate(`/cut?handoff=${encodeURIComponent(id)}`);
    } finally {
      setHandoffBusy(false);
    }
  };

  const brandSwatches = [
    { name: `${activeKit.name} Primary`, hex: activeKit.primaryColor },
    { name: `${activeKit.name} Accent`, hex: activeKit.accentColor },
    { name: `${activeKit.name} Secondary`, hex: activeKit.secondaryColor },
  ];

  return (
    <div className="workspace-page">
      <input
        ref={fileInputRef}
        id="stage-glb-file-input"
        type="file"
        accept=".glb,.gltf"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleImportGlbFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <EditorToolbar
        toolId="stage"
        toolLabel="Stage"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <button
              id="stage-import-glb-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
              title="Import local .glb or .gltf 3D model"
            >
              <Upload size={14} /> Import GLB
            </button>
            <button
              id="stage-record-turntable-btn"
              type="button"
              className={`btn btn-sm ${isRecordingTurntable ? 'btn-active' : ''}`}
              onClick={handleToggleTurntableRecord}
              title="Record a 4-second 360° turntable WebM clip (client-side)"
            >
              {isRecordingTurntable ? <Square size={13} /> : <Video size={14} />}
              {isRecordingTurntable ? 'Stop Rec' : '360° Video'}
            </button>
            <button
              id="stage-toggle-lights"
              type="button"
              className={`btn btn-sm ${lightsEnabled ? 'btn-active' : ''}`}
              onClick={() => patchState({ lightsEnabled: !lightsEnabled })}
            >
              {lightsEnabled ? <Sun size={14} /> : <Moon size={14} />}
              Lights
            </button>
            <button
              id="stage-toggle-rotate"
              type="button"
              className={`btn btn-sm ${autoRotate ? 'btn-active' : ''}`}
              onClick={() => patchState({ autoRotate: !autoRotate })}
            >
              {autoRotate ? <Pause size={14} /> : <Play size={14} />}
              Spin
            </button>
            <button
              id="stage-toggle-grid"
              type="button"
              className={`btn btn-sm ${showGrid ? 'btn-active' : ''}`}
              onClick={() => patchState({ showGrid: !showGrid })}
            >
              <Grid3x3 size={14} /> Grid
            </button>
            <button
              id="stage-reset-camera"
              type="button"
              className="btn btn-sm"
              onClick={() => applyCameraPreset('perspective')}
            >
              <RotateCcw size={14} /> Reset
            </button>

            <div className="studio-handoff-anchor">
              <button
                id="stage-handoff-menu-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() => setHandoffMenuOpen((v) => !v)}
                aria-expanded={handoffMenuOpen}
              >
                <Send size={13} /> Send to <ChevronDown size={12} />
              </button>
              {handoffMenuOpen && (
                <div className="studio-handoff-menu" role="menu">
                  <div className="studio-handoff-head">Cross-App Handoff</div>
                  <button
                    id="stage-send-canvas-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('canvas')}
                  >
                    <LayoutTemplate size={14} />
                    <span>
                      <strong>Send Render to Canvas</strong>
                      <small>Place PNG on artboard (keeps transparency)</small>
                    </span>
                  </button>
                  <button
                    id="stage-send-photo-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('photo')}
                  >
                    <ImageIcon size={14} />
                    <span>
                      <strong>Touch Up in Photo</strong>
                      <small>Grade lighting, grain &amp; watermark</small>
                    </span>
                  </button>
                  <button
                    id="stage-send-cut-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() =>
                      void handleHandoff(turntableBlob ? 'cut-video' : 'cut-png')
                    }
                  >
                    <Film size={14} />
                    <span>
                      <strong>
                        {turntableBlob ? 'Send 360° Turntable to Cut' : 'Send Render to Cut'}
                      </strong>
                      <small>
                        {turntableBlob
                          ? 'Drop captured WebM clip onto timeline'
                          : 'Import 3D still into Cut Media Library'}
                      </small>
                    </span>
                  </button>
                  <div className="studio-handoff-sep" />
                  <button
                    id="stage-save-drive-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('drive')}
                  >
                    <HardDrive size={14} />
                    <span>
                      <strong>Save to Drive</strong>
                      <small>Upload PNG to drive.gleedwave.ai</small>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        }
        exportId="stage-export-btn"
        exportLabel="Export PNG"
        onExport={() => void handleExportRender()}
      />

      <div className="workspace-body">
        <div
          className={`stage-viewport-wrap ${backgroundMode === 'transparent' ? 'stage-checkerboard' : ''} ${dragActive ? 'stage-drag-active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleImportGlbFile(e.dataTransfer.files?.[0]);
          }}
        >
          <div
            ref={hostRef}
            className="stage-canvas-host"
            aria-label="Interactive Three.js 3D viewport"
          />

          <div className="stage-hud">
            <span className="stage-hud-pill mono">{fps} FPS</span>
            <span className="stage-hud-pill mono">Cam ({camCoords})</span>
            {customModelName ? (
              <span className="stage-hud-pill">
                <Box size={11} /> {customModelName}
              </span>
            ) : (
              <span className="stage-hud-pill">Drag to orbit · Drop .GLB/.GLTF</span>
            )}
            {isRecordingTurntable && (
              <span className="stage-hud-pill stage-rec-pill">● REC 360°</span>
            )}
          </div>
        </div>

        <aside className="inspector-panel" aria-label="3D scene controls">
          <section className="inspector-section">
            <h2 className="inspector-title">
              <Box size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              3D Model / GLB Import
            </h2>
            {customModelName ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(37,99,235,0.1)',
                    wordBreak: 'break-all',
                  }}
                >
                  {customModelName}
                </div>
                <button
                  id="stage-clear-glb-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={clearCustomModel}
                >
                  <X size={13} /> Return to Primitive
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} /> Load Local .GLB / .GLTF
              </button>
            )}
            {turntableBlob && (
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  id="stage-download-turntable-btn"
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={handleDownloadTurntable}
                >
                  <Download size={12} /> WebM
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-active"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => void handleHandoff('cut-video')}
                >
                  <Film size={12} /> To Cut
                </button>
              </div>
            )}
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Camera size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Camera Framing
            </h2>
            <div className="segmented-grid">
              {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
                <button
                  key={key}
                  id={`stage-cam-${key}`}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => applyCameraPreset(key)}
                >
                  {CAMERA_PRESETS[key].label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Layers size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Scene Object
            </h2>
            <div className="segmented-grid">
              {(
                [
                  ['torusKnot', 'Torus Knot'],
                  ['icosahedron', 'Geodesic'],
                  ['monolith', 'Monolith'],
                  ['sphere', 'Sphere'],
                ] as [ShapeKind, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`stage-shape-${id}`}
                  type="button"
                  className={`btn btn-sm ${!customModelName && shape === id ? 'btn-active' : ''}`}
                  onClick={() => {
                    if (customModelName) clearCustomModel();
                    patchState({ shape: id });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">Stage Background</h2>
            <div className="segmented-grid">
              {(
                [
                  ['light', 'Studio Light'],
                  ['dark', 'Dark Stage'],
                  ['brand', 'Brand Grad'],
                  ['transparent', 'Transparent'],
                ] as [StageBackgroundMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  id={`stage-bg-${mode}`}
                  type="button"
                  className={`btn btn-sm ${backgroundMode === mode ? 'btn-active' : ''}`}
                  onClick={() => patchState({ backgroundMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">Lighting Rig</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['daylight', 'Daylight'],
                  ['rim', 'Cool Rim'],
                  ['dramatic', 'Warm Key'],
                ] as [LightingPreset, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${lighting === id ? 'btn-active' : ''}`}
                  onClick={() => patchState({ lightsEnabled: true, lighting: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Sparkles size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Brand Kit &amp; Material
            </h2>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {brandSwatches.map((swatch, idx) => (
                <button
                  key={`brand-${idx}-${swatch.hex}`}
                  id={idx === 0 ? 'stage-brand-primary-swatch' : undefined}
                  type="button"
                  title={swatch.name}
                  aria-label={swatch.name}
                  onClick={() => patchState({ color: swatch.hex })}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: swatch.hex,
                    border:
                      color.toLowerCase() === swatch.hex.toLowerCase()
                        ? '2px solid #2563eb'
                        : '1px solid rgba(148, 163, 184, 0.45)',
                    cursor: 'pointer',
                  }}
                />
              ))}
              <span style={{ opacity: 0.35, fontSize: '0.7rem' }}>|</span>
              {MATERIAL_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  aria-label={`Color ${swatch.name}`}
                  onClick={() => patchState({ color: swatch.hex })}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    background: swatch.hex,
                    border:
                      color.toLowerCase() === swatch.hex.toLowerCase()
                        ? '2px solid #0f172a'
                        : '1px solid rgba(148, 163, 184, 0.4)',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>

            <label className="control-row">
              <span className="control-label-row">
                <span>Roughness</span>
                <span className="mono">{roughness.toFixed(2)}</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={roughness}
                onChange={(e) => patchState({ roughness: Number(e.target.value) })}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Metalness</span>
                <span className="mono">{metalness.toFixed(2)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={metalness}
                onChange={(e) => patchState({ metalness: Number(e.target.value) })}
                className="range-input"
              />
            </label>

            <button
              id="stage-wireframe-btn"
              type="button"
              className={`btn btn-sm ${wireframe ? 'btn-active' : ''}`}
              onClick={() => patchState({ wireframe: !wireframe })}
            >
              {wireframe ? 'Wireframe: On' : 'Wireframe: Off'}
            </button>
          </section>
        </aside>
      </div>

      {toast && (
        <div className="studio-handoff-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
