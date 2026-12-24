import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Sun,
  Moon,
  RotateCcw,
  Grid3x3,
  Play,
  Pause,
  Camera,
  Layers,
} from 'lucide-react';

type ShapeKind = 'torusKnot' | 'icosahedron' | 'monolith' | 'sphere';
type LightingPreset = 'daylight' | 'rim' | 'dramatic';
type CameraPreset = 'perspective' | 'front' | 'top' | 'iso';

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

export default function StagePage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const lightsRef = useRef<{
    ambient: THREE.AmbientLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    fill: THREE.HemisphereLight;
  } | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const autoRotateRef = useRef(true);

  const [shape, setShape] = useState<ShapeKind>('torusKnot');
  const [lighting, setLighting] = useState<LightingPreset>('daylight');
  const [lightsEnabled, setLightsEnabled] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [color, setColor] = useState('#2563eb');
  const [roughness, setRoughness] = useState(0.24);
  const [metalness, setMetalness] = useState(0.35);
  const [fps, setFps] = useState(60);
  const [camCoords, setCamCoords] = useState('3.6, 2.3, 4.4');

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

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.2, 0);
    controls.minDistance = 2;
    controls.maxDistance = 16;
    controlsRef.current = controls;

    // Studio lighting rig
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

    // Shadow-catching studio floor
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

    // Main hero mesh
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2563eb'),
      roughness: 0.24,
      metalness: 0.35,
    });
    materialRef.current = material;

    const mesh = new THREE.Mesh(buildGeometry('torusKnot'), material);
    mesh.position.y = 0.2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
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
      if (autoRotateRef.current && meshRef.current) {
        meshRef.current.rotation.y += 0.0055;
        meshRef.current.rotation.x += 0.0018;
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
      resizeObserver.disconnect();
      controls.dispose();
      mesh.geometry.dispose();
      material.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      renderer.dispose();
    };
  }, []);

  // Update geometry
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const prev = mesh.geometry;
    mesh.geometry = buildGeometry(shape);
    prev.dispose();
  }, [shape]);

  // Update material
  useEffect(() => {
    const mat = materialRef.current;
    if (!mat) return;
    mat.color.set(color);
    mat.roughness = roughness;
    mat.metalness = metalness;
    mat.wireframe = wireframe;
    mat.needsUpdate = true;
  }, [color, roughness, metalness, wireframe]);

  // Update grid visibility
  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid;
    }
  }, [showGrid]);

  // Update lighting rig
  useEffect(() => {
    const lights = lightsRef.current;
    const scene = sceneRef.current;
    if (!lights || !scene) return;

    if (!lightsEnabled) {
      lights.ambient.intensity = 0.25;
      lights.fill.intensity = 0.12;
      lights.key.intensity = 0.1;
      lights.rim.intensity = 0.1;
      scene.background = new THREE.Color('#e2e8f0');
      return;
    }

    if (lighting === 'daylight') {
      lights.ambient.intensity = 0.65;
      lights.fill.intensity = 0.85;
      lights.key.color.set('#ffffff');
      lights.key.intensity = 1.6;
      lights.rim.color.set('#93c5fd');
      lights.rim.intensity = 0.9;
      scene.background = new THREE.Color('#f4f7fb');
    } else if (lighting === 'rim') {
      lights.ambient.intensity = 0.28;
      lights.fill.intensity = 0.4;
      lights.key.color.set('#dbeafe');
      lights.key.intensity = 0.85;
      lights.rim.color.set('#38bdf8');
      lights.rim.intensity = 2.4;
      scene.background = new THREE.Color('#e8eff8');
    } else {
      lights.ambient.intensity = 0.18;
      lights.fill.intensity = 0.25;
      lights.key.color.set('#fef3c7');
      lights.key.intensity = 2.2;
      lights.rim.color.set('#60a5fa');
      lights.rim.intensity = 1.1;
      scene.background = new THREE.Color('#edf2f7');
    }
  }, [lighting, lightsEnabled]);

  const applyCameraPreset = (preset: CameraPreset) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const [x, y, z] = CAMERA_PRESETS[preset].pos;
    camera.position.set(x, y, z);
    controls.target.set(0, 0.2, 0);
    controls.update();
  };

  return (
    <div className="workspace-page">
      <div className="glass-toolbar">
        <div className="toolbar-left">
          <div className="page-title-group">
            <h1 className="page-h1">Gleedwave Stage</h1>
            <span className="page-subtitle">WebGL 3D Viewport</span>
          </div>
          <span className="chip chip-live">Three.js · Local GPU</span>
        </div>

        <div className="toolbar-right">
          <button
            id="stage-toggle-lights"
            type="button"
            className={`btn btn-sm ${lightsEnabled ? 'btn-active' : ''}`}
            onClick={() => setLightsEnabled((v) => !v)}
          >
            {lightsEnabled ? <Sun size={14} /> : <Moon size={14} />}
            {lightsEnabled ? 'Studio Lights On' : 'Low Ambient'}
          </button>
          <button
            id="stage-toggle-rotate"
            type="button"
            className={`btn btn-sm ${autoRotate ? 'btn-active' : ''}`}
            onClick={() => setAutoRotate((v) => !v)}
          >
            {autoRotate ? <Pause size={14} /> : <Play size={14} />}
            Turntable
          </button>
          <button
            id="stage-toggle-grid"
            type="button"
            className={`btn btn-sm ${showGrid ? 'btn-active' : ''}`}
            onClick={() => setShowGrid((v) => !v)}
          >
            <Grid3x3 size={14} /> Floor Grid
          </button>
          <button
            id="stage-reset-camera"
            type="button"
            className="btn btn-sm"
            onClick={() => applyCameraPreset('perspective')}
          >
            <RotateCcw size={14} /> Reset Camera
          </button>
        </div>
      </div>

      <div className="workspace-body">
        <div className="stage-viewport-wrap">
          <div
            ref={hostRef}
            className="stage-canvas-host"
            aria-label="Interactive Three.js 3D viewport"
          />

          <div className="stage-hud">
            <span className="stage-hud-pill mono">{fps} FPS</span>
            <span className="stage-hud-pill mono">Cam ({camCoords})</span>
            <span className="stage-hud-pill">Drag to orbit · Scroll to zoom</span>
          </div>
        </div>

        <aside className="inspector-panel" aria-label="3D scene controls">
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
                  className={`btn btn-sm ${shape === id ? 'btn-active' : ''}`}
                  onClick={() => setShape(id)}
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
                  onClick={() => {
                    setLightsEnabled(true);
                    setLighting(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">Surface Material</h2>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {MATERIAL_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  aria-label={`Color ${swatch.name}`}
                  onClick={() => setColor(swatch.hex)}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    background: swatch.hex,
                    border:
                      color === swatch.hex
                        ? '2px solid #0f172a'
                        : '1px solid rgba(15, 23, 42, 0.18)',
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
                onChange={(e) => setRoughness(Number(e.target.value))}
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
                onChange={(e) => setMetalness(Number(e.target.value))}
                className="range-input"
              />
            </label>

            <button
              id="stage-wireframe-btn"
              type="button"
              className={`btn btn-sm ${wireframe ? 'btn-active' : ''}`}
              onClick={() => setWireframe((v) => !v)}
            >
              {wireframe ? 'Wireframe: On' : 'Wireframe: Off'}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
