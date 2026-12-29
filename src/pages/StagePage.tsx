import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Boxes,
  Camera,
  Check,
  ChevronRight,
  Download,
  Film,
  Globe,
  Grid3X3,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Magnet,
  Maximize2,
  MousePointer2,
  Move,
  Paintbrush,
  Play,
  Redo2,
  RotateCw,
  Scissors,
  Sparkles,
  Sun,
  Undo2,
  Upload,
  Type,
  X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ToolIcon } from '../components/ToolIcon';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import { publishShowcaseVideo } from '../utils/showcaseStore';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { TextPresetsPanel } from '../components/TextPresetsPanel';
import {
  getPresetPlainText,
  getPresetPrimaryLine,
  type TextPreset,
} from '../lib/textPresets';
import { fetchStockPhotoAsDataUrl, type StockPhoto } from '../lib/stockPhotos';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  LIGHTING_PRESETS,
  MATERIAL_PRESETS,
  createDefaultMaterial,
  createDefaultSceneState,
  focalLengthToFov,
  makeNodeId,
  normalizeStageState,
  type AnimationConfig,
  type AspectRatioPreset,
  type CameraViewConfig,
  type EasingType,
  type EnvironmentConfig,
  type LightKind,
  type LightingPresetId,
  type MaterialPresetId,
  type PbrMapSlot,
  type PrimitiveKind,
  type ShadingMode,
  type StageNode,
  type StageSceneState,
  type StillRenderOptions,
  type TransformMode,
  type TransformSpace,
  type Vec3,
  type VideoExportOptions,
  type VideoExportResult,
} from '../stage/types';
import {
  StageViewport,
  type QuickCameraView,
  type StageViewportHandle,
} from '../stage/StageViewport';
import { OutlinerPanel } from '../stage/OutlinerPanel';
import { InspectorPanel, type InspectorTab } from '../stage/InspectorPanel';
import { TimelineDock } from '../stage/TimelineDock';
import { RenderExportModal } from '../stage/RenderExportModal';
import {
  cloneImportedObject,
  exportSceneToJsonBlob,
  getImportedObject,
  import3DModelFile,
  loadStageSnapshot,
  parseSceneJsonFile,
  readImageFileAsDataUrl,
  registerImportedObject,
  saveStageSnapshot,
  triggerBlobDownload,
  unregisterImportedObject,
} from '../stage/stageIo';
import {
  defaultInsertSize,
  loadLibraryModel,
  resolveStageAssetUrl,
  type LibraryHdri,
  type LibraryModel,
  type StageAssetDropPayload,
  type StarterScene,
} from '../stage/stageLibrary';
import { LibraryDrawer } from '../stage/LibraryDrawer';
import '../stage/stage.css';

const MAX_UNDO_HISTORY = 40;

/** Neutral PBR so library meshes keep their own baked colours / textures. */
const LIBRARY_MATERIAL = () => ({
  ...createDefaultMaterial('#ffffff'),
  roughness: 0.7,
  metalness: 0,
  clearcoat: 0,
});

const PRIMITIVE_LABELS: Record<PrimitiveKind, string> = {
  box: 'Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
  torusKnot: 'Torus Knot',
  plane: 'Plane',
  text3d: '3D Text',
  cyclorama: 'Studio Cyclorama',
  imagePlane: 'Image Plane',
};

const LIGHT_LABELS: Record<LightKind, string> = {
  area: 'Key Softbox',
  point: 'Point Light',
  spot: 'Spot Light',
  directional: 'Directional Light',
};

export default function StagePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeKit } = useBrainStore();

  const viewportRef = useRef<StageViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    projectName,
    setProjectName,
    data: sceneState,
    setData: setSceneState,
    saveStatus,
  } = useStudioProject<StageSceneState>({
    toolId: 'stage',
    defaultName: 'Product Studio Scene',
    initialData: createDefaultSceneState(),
    normalize: normalizeStageState,
    getSummary: (s) =>
      `${s.nodes.length} objects · ${LIGHTING_PRESETS[s.environment.lightingPreset]?.label ?? 'Studio'}`,
  });

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<StageSceneState[]>([]);
  const [redoStack, setRedoStack] = useState<StageSceneState[]>([]);

  // Workspace tool states
  const [selectedIds, setSelectedIds] = useState<string[]>(['hero-sculpture']);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [transformSpace, setTransformSpace] = useState<TransformSpace>('world');
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('material');
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [defaultEasing, setDefaultEasing] = useState<EasingType>('ease-in-out');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [lastVideoBlob, setLastVideoBlob] = useState<Blob | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<'generate' | 'outliner' | 'library' | 'text'>('generate');
  const [stageRailTool, setStageRailTool] = useState<'image' | 'model' | 'segment' | 'retopo' | 'texture' | 'animate' | 'text'>('model');
  const [modelMode, setModelMode] = useState<'hd' | 'smart'>('hd');
  const [topologyMode, setTopologyMode] = useState<'quad' | 'triangle'>('quad');
  const [polycount, setPolycount] = useState<number>(30000);
  const [showTopologyPopover, setShowTopologyPopover] = useState<boolean>(true);
  const [wireframeHint, setWireframeHint] = useState<boolean>(false);
  const [generalSettingsOpen, setGeneralSettingsOpen] = useState<boolean>(true);
  const [rightSidebarTab, setRightSidebarTab] = useState<'assets' | 'property'>('assets');
  const [libraryEverOpened, setLibraryEverOpened] = useState(false);
  const [importAlert, setImportAlert] = useState<{
    kind: 'error' | 'warning';
    message: string;
  } | null>(null);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'scene' | 'inspector'>('none');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Commit state change with undo history snapshot
  const commitSceneChange = useCallback(
    (updater: (prev: StageSceneState) => StageSceneState) => {
      setSceneState((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setUndoStack((stack) => [...stack.slice(-(MAX_UNDO_HISTORY - 1)), prev]);
        setRedoStack([]);
        return next;
      });
    },
    [setSceneState],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setSceneState((current) => {
        setRedoStack((r) => [...r.slice(-(MAX_UNDO_HISTORY - 1)), current]);
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, [setSceneState]);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setSceneState((current) => {
        setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), current]);
        return next;
      });
      return stack.slice(0, -1);
    });
  }, [setSceneState]);

  // Apply incoming Studio Brain / Home handoff state once
  const handoffInitRef = useRef(false);
  useEffect(() => {
    if (handoffInitRef.current) return;
    const handoff = location.state as StudioHandoffState | null;
    if (!handoff) return;
    handoffInitRef.current = true;
    if (handoff.studioPrompt && handoff.studioStarter === 'prompt') {
      setProjectName(handoff.studioPrompt.trim().slice(0, 42));
    } else if (handoff.studioStarter === 'mockup') {
      setProjectName('3D Product Mockup');
    }
    if (handoff.brainContext?.primaryColor) {
      const primary = handoff.brainContext.primaryColor;
      setSceneState((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === 'hero-sculpture' && n.material
            ? { ...n, material: { ...n.material, color: primary } }
            : n,
        ),
        environment:
          handoff.studioStarter === 'mockup'
            ? { ...prev.environment, lightingPreset: 'dramatic-rim' }
            : prev.environment,
      }));
    }
  }, [location.state, setProjectName, setSceneState]);

  const primarySelectedId = selectedIds[0] ?? null;
  const selectedNode =
    sceneState.nodes.find((n) => n.id === primarySelectedId) ?? null;

  // Node CRUD operations
  const handleAddPrimitive = useCallback(
    (primitive: PrimitiveKind) => {
      const id = makeNodeId(primitive);
      const count = sceneState.nodes.filter((n) => n.primitive === primitive).length + 1;
      const offset = ((sceneState.nodes.length % 5) - 2) * 0.45;
      const defaultY =
        primitive === 'plane' || primitive === 'cyclorama'
          ? 0
          : primitive === 'text3d'
            ? 1.15
            : 0.75;

      const newNode: StageNode = {
        id,
        name: count > 1 ? `${PRIMITIVE_LABELS[primitive]} ${count}` : PRIMITIVE_LABELS[primitive],
        kind: 'primitive',
        primitive,
        parentId: null,
        visible: true,
        locked: false,
        position: [primitive === 'cyclorama' ? 0 : offset, defaultY, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: createDefaultMaterial(
          primitive === 'cyclorama' ? '#eef2f7' : activeKit.primaryColor || '#2563eb',
        ),
        ...(primitive === 'text3d'
          ? { text3d: { text: 'GLEED', depth: 0.26, bevelSize: 0.02 } }
          : {}),
      };

      commitSceneChange((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
      }));
      setSelectedIds([id]);
      showToast(`Added ${newNode.name}`);
    },
    [activeKit.primaryColor, commitSceneChange, sceneState.nodes, showToast],
  );

  const handleAddLight = useCallback(
    (lightKind: LightKind) => {
      const id = makeNodeId('light');
      const count = sceneState.nodes.filter((n) => n.kind === 'light').length + 1;
      const newNode: StageNode = {
        id,
        name: `${LIGHT_LABELS[lightKind]} ${count}`,
        kind: 'light',
        parentId: null,
        visible: true,
        locked: false,
        position: [2.4, 4.2, 2.8],
        rotation: [-35, 30, 0],
        scale: [1, 1, 1],
        light: {
          lightKind,
          color: '#ffffff',
          intensity: 1.8,
          distance: 18,
          angle: Math.PI / 4,
          penumbra: 0.55,
          castShadow: true,
        },
      };
      commitSceneChange((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
      }));
      setSelectedIds([id]);
      setInspectorTab('transform');
      showToast(`Added ${newNode.name}`);
    },
    [commitSceneChange, sceneState.nodes, showToast],
  );

  const handleAddCamera = useCallback(() => {
    const id = makeNodeId('cam');
    const count = sceneState.nodes.filter((n) => n.kind === 'camera').length + 1;
    const newNode: StageNode = {
      id,
      name: `Camera ${count}`,
      kind: 'camera',
      parentId: null,
      visible: true,
      locked: false,
      position: [4.2, 2.2, 4.2],
      rotation: [-16, 45, 0],
      scale: [1, 1, 1],
      camera: {
        focalLength: 50,
        fov: focalLengthToFov(50),
        near: 0.1,
        far: 150,
        lookAt: [0, 1, 0],
      },
    };
    commitSceneChange((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
      camera: {
        ...prev.camera,
        activeCameraId: id,
      },
    }));
    setSelectedIds([id]);
    setInspectorTab('camera');
    showToast(`Added ${newNode.name}`);
  }, [commitSceneChange, sceneState.nodes, showToast]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const newIds: string[] = [];
    commitSceneChange((prev) => {
      const additions: StageNode[] = [];
      for (const id of selectedIds) {
        const src = prev.nodes.find((n) => n.id === id);
        if (!src) continue;
        const dupId = makeNodeId(src.primitive ?? src.kind);
        if (src.kind === 'imported') {
          cloneImportedObject(src.id, dupId);
        }
        additions.push({
          ...src,
          id: dupId,
          name: `${src.name} Copy`,
          position: [src.position[0] + 0.65, src.position[1], src.position[2] + 0.35],
          rotation: [...src.rotation],
          scale: [...src.scale],
          material: src.material ? { ...src.material } : undefined,
          light: src.light ? { ...src.light } : undefined,
          camera: src.camera ? { ...src.camera, lookAt: [...src.camera.lookAt] } : undefined,
          text3d: src.text3d ? { ...src.text3d } : undefined,
        });
        newIds.push(dupId);
      }
      return { ...prev, nodes: [...prev.nodes, ...additions] };
    });
    if (newIds.length > 0) {
      setSelectedIds(newIds);
      showToast(`Duplicated ${newIds.length} object${newIds.length > 1 ? 's' : ''}`);
    }
  }, [commitSceneChange, selectedIds, showToast]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toRemove = new Set(selectedIds);
    // Also collect descendants
    let added = true;
    while (added) {
      added = false;
      for (const n of sceneState.nodes) {
        if (n.parentId && toRemove.has(n.parentId) && !toRemove.has(n.id)) {
          toRemove.add(n.id);
          added = true;
        }
      }
    }
    for (const id of toRemove) {
      unregisterImportedObject(id);
    }
    commitSceneChange((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => !toRemove.has(n.id)),
      animation: {
        ...prev.animation,
        keyframes: prev.animation.keyframes.filter((k) => !toRemove.has(k.nodeId)),
      },
      camera:
        prev.camera.activeCameraId && toRemove.has(prev.camera.activeCameraId)
          ? { ...prev.camera, activeCameraId: null, cameraViewActive: false }
          : prev.camera,
    }));
    setSelectedIds([]);
    showToast(`Deleted ${toRemove.size} object${toRemove.size > 1 ? 's' : ''}`);
  }, [commitSceneChange, sceneState.nodes, selectedIds, showToast]);

  const handleGroupSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const groupId = makeNodeId('group');
    const count = sceneState.nodes.filter((n) => n.kind === 'group').length + 1;
    const groupNode: StageNode = {
      id: groupId,
      name: `Group ${count}`,
      kind: 'group',
      parentId: null,
      visible: true,
      locked: false,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
    const selSet = new Set(selectedIds);
    commitSceneChange((prev) => ({
      ...prev,
      nodes: [
        ...prev.nodes.map((n) => (selSet.has(n.id) ? { ...n, parentId: groupId } : n)),
        groupNode,
      ],
    }));
    setSelectedIds([groupId]);
    showToast(`Grouped ${selectedIds.length} item${selectedIds.length > 1 ? 's' : ''} into ${groupNode.name}`);
  }, [commitSceneChange, sceneState.nodes, selectedIds, showToast]);

  const handleUpdateNode = useCallback(
    (id: string, updater: (node: StageNode) => StageNode) => {
      commitSceneChange((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === id ? updater(n) : n)),
      }));
    },
    [commitSceneChange],
  );

  const handleCommitTransforms = useCallback(
    (updates: Map<string, { position: Vec3; rotation: Vec3; scale: Vec3 }>) => {
      commitSceneChange((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          const upd = updates.get(n.id);
          if (!upd) return n;
          return {
            ...n,
            position: upd.position,
            rotation: upd.rotation,
            scale: upd.scale,
          };
        }),
      }));
    },
    [commitSceneChange],
  );

  const handleDropToFloor = useCallback(() => {
    const positions = viewportRef.current?.computeDropToFloorPositions();
    if (!positions || positions.size === 0) return;
    commitSceneChange((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        const pos = positions.get(n.id);
        return pos ? { ...n, position: pos } : n;
      }),
    }));
    showToast('Dropped selection onto floor (Y = 0)');
  }, [commitSceneChange, showToast]);

  const handleResetTransform = useCallback(() => {
    if (!primarySelectedId) return;
    handleUpdateNode(primarySelectedId, (n) => ({
      ...n,
      position: [0, 0.8, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    }));
  }, [handleUpdateNode, primarySelectedId]);

  const handleApplyMaterialPreset = useCallback(
    (presetId: MaterialPresetId) => {
      const def = MATERIAL_PRESETS.find((p) => p.id === presetId);
      if (!def || selectedIds.length === 0) return;
      const selSet = new Set(selectedIds);
      commitSceneChange((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (!selSet.has(n.id)) return n;
          return {
            ...n,
            material: {
              ...(n.material ?? createDefaultMaterial()),
              ...def.config,
            },
          };
        }),
      }));
      showToast(`Applied ${def.label} PBR material`);
    },
    [commitSceneChange, selectedIds, showToast],
  );

  const handleUpdateEnvironment = useCallback(
    (partial: Partial<EnvironmentConfig>) => {
      commitSceneChange((prev) => ({
        ...prev,
        environment: { ...prev.environment, ...partial },
      }));
    },
    [commitSceneChange],
  );

  const handleApplyLightingPreset = useCallback(
    (presetId: LightingPresetId) => {
      const preset = LIGHTING_PRESETS[presetId];
      if (!preset) return;
      commitSceneChange((prev) => ({
        ...prev,
        environment: {
          ...prev.environment,
          lightingPreset: presetId,
          envIntensity: preset.envIntensity,
          exposure: preset.exposure,
          ...(prev.environment.backgroundType === 'transparent'
            ? {}
            : preset.suggestedBg),
        },
      }));
      showToast(`Switched lighting to ${preset.label}`);
    },
    [commitSceneChange, showToast],
  );

  const handleUpdateCamera = useCallback(
    (partial: Partial<CameraViewConfig>) => {
      commitSceneChange((prev) => ({
        ...prev,
        camera: { ...prev.camera, ...partial },
      }));
    },
    [commitSceneChange],
  );

  const handleToggleCameraView = useCallback(() => {
    commitSceneChange((prev) => {
      const fallbackCam = prev.nodes.find((n) => n.kind === 'camera')?.id ?? null;
      return {
        ...prev,
        camera: {
          ...prev.camera,
          activeCameraId: prev.camera.activeCameraId ?? fallbackCam,
          cameraViewActive: !prev.camera.cameraViewActive,
        },
      };
    });
  }, [commitSceneChange]);

  const handleUpdateAnimation = useCallback(
    (partial: Partial<AnimationConfig>) => {
      commitSceneChange((prev) => ({
        ...prev,
        animation: { ...prev.animation, ...partial },
      }));
    },
    [commitSceneChange],
  );

  const handleAddKeyframe = useCallback(() => {
    if (!selectedNode) return;
    const t = Number(currentTime.toFixed(2));
    commitSceneChange((prev) => {
      const filtered = prev.animation.keyframes.filter(
        (k) => !(k.nodeId === selectedNode.id && Math.abs(k.time - t) < 0.05),
      );
      return {
        ...prev,
        animation: {
          ...prev.animation,
          mode: 'keyframes',
          keyframes: [
            ...filtered,
            {
              id: makeNodeId('kf'),
              nodeId: selectedNode.id,
              time: t,
              position: [...selectedNode.position],
              rotation: [...selectedNode.rotation],
              scale: [...selectedNode.scale],
              easing: defaultEasing,
            },
          ],
        },
      };
    });
    showToast(`Recorded keyframe for ${selectedNode.name} at ${t.toFixed(2)}s`);
  }, [commitSceneChange, currentTime, defaultEasing, selectedNode, showToast]);

  const handleDeleteKeyframe = useCallback(
    (kfId: string) => {
      commitSceneChange((prev) => ({
        ...prev,
        animation: {
          ...prev.animation,
          keyframes: prev.animation.keyframes.filter((k) => k.id !== kfId),
        },
      }));
    },
    [commitSceneChange],
  );

  // ───────── 3D Library (CC0 models / starter scenes / HDRIs from R2) ─────────
  const handleInsertLibraryModel = useCallback(
    async (model: LibraryModel, position?: Vec3 | null) => {
      const url = resolveStageAssetUrl(model.url) ?? model.url;
      try {
        showToast(`Loading "${model.name}"…`);
        const object = await loadLibraryModel(url);
        const id = makeNodeId('lib');
        registerImportedObject(id, object);
        const half = defaultInsertSize(model.category) / 2;
        commitSceneChange((prev) => {
          const offset = ((prev.nodes.length % 5) - 2) * 0.9;
          const newNode: StageNode = {
            id,
            name: model.name,
            kind: 'imported',
            parentId: null,
            visible: true,
            locked: false,
            position: position ?? [offset, 0, 0],
            rotation: [0, 0, 0],
            scale: [half, half, half],
            importedFileName: `${model.id}.glb`,
            libraryUrl: url,
            material: LIBRARY_MATERIAL(),
          };
          return { ...prev, nodes: [...prev.nodes, newNode] };
        });
        setSelectedIds([id]);
        showToast(`Added ${model.name} (CC0 · ${model.source})`);
      } catch {
        showToast(`Couldn't load "${model.name}" — check your connection and try again`);
      }
    },
    [commitSceneChange, showToast],
  );

  const handleApplyStarterScene = useCallback(
    async (scene: StarterScene) => {
      const templateNodes: StageNode[] = scene.nodes.map((t) => ({
        id: makeNodeId(t.kind === 'light' ? 'light' : (t.primitive ?? 'node')),
        name: t.name,
        kind: t.kind,
        parentId: null,
        visible: true,
        locked: false,
        position: [...t.position] as Vec3,
        rotation: [...t.rotation] as Vec3,
        scale: [...t.scale] as Vec3,
        ...(t.kind === 'primitive'
          ? { primitive: t.primitive ?? 'box', material: { ...createDefaultMaterial(), ...t.material } }
          : {}),
        ...(t.light ? { light: { ...t.light } } : {}),
      }));
      const firstId = templateNodes.find((n) => n.kind === 'primitive')?.id ?? templateNodes[0]?.id;

      commitSceneChange((prev) => ({
        ...prev,
        nodes: [
          ...prev.nodes.filter((n) => n.kind === 'camera').map((n) => ({ ...n, parentId: null })),
          ...templateNodes,
        ],
        environment: {
          ...prev.environment,
          hdriUrl: null,
          hdriName: null,
          hdriBackground: false,
          ...scene.environment,
        },
        animation: { ...prev.animation, keyframes: [] },
      }));
      setSelectedIds(firstId ? [firstId] : []);

      if (scene.props.length === 0) {
        showToast(`Loaded scene "${scene.name}"`);
        return;
      }
      showToast(`Loading scene "${scene.name}"…`);
      const results = await Promise.allSettled(
        scene.props.map(async (p) => {
          const url = resolveStageAssetUrl(p.url) ?? p.url;
          return { prop: p, url, object: await loadLibraryModel(url) };
        }),
      );
      const propNodes: StageNode[] = [];
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const { prop, url, object } = r.value;
        const id = makeNodeId('lib');
        registerImportedObject(id, object);
        const half = prop.size / 2;
        propNodes.push({
          id,
          name: prop.name,
          kind: 'imported',
          parentId: null,
          visible: true,
          locked: false,
          position: [...prop.position] as Vec3,
          rotation: [...prop.rotation] as Vec3,
          scale: [half, half, half],
          importedFileName: `${prop.modelId}.glb`,
          libraryUrl: url,
          material: LIBRARY_MATERIAL(),
        });
      }
      const anchorId = templateNodes[0]?.id;
      if (propNodes.length > 0) {
        // Same undo step as the template: props are appended only if the scene is still ours.
        setSceneState((prev) =>
          anchorId && !prev.nodes.some((n) => n.id === anchorId)
            ? prev
            : { ...prev, nodes: [...prev.nodes, ...propNodes] },
        );
      }
      const failed = scene.props.length - propNodes.length;
      showToast(
        failed === 0
          ? `Loaded scene "${scene.name}"`
          : `Loaded "${scene.name}" — ${failed} of ${scene.props.length} props unavailable offline`,
      );
    },
    [commitSceneChange, setSceneState, showToast],
  );

  const handleSelectHdri = useCallback(
    (hdri: LibraryHdri | null) => {
      if (!hdri) {
        handleUpdateEnvironment({ hdriUrl: null, hdriName: null, hdriBackground: false });
        return;
      }
      handleUpdateEnvironment({
        hdriUrl: resolveStageAssetUrl(hdri.url) ?? hdri.url,
        hdriName: hdri.name,
      });
      showToast(`HDRI: ${hdri.name}`);
    },
    [handleUpdateEnvironment, showToast],
  );

  const handleToggleHdriBackground = useCallback(
    (value: boolean) => handleUpdateEnvironment({ hdriBackground: value }),
    [handleUpdateEnvironment],
  );

  const handleDropLibraryAsset = useCallback(
    (payload: StageAssetDropPayload, position: Vec3 | null) => {
      if (payload.type === 'model') void handleInsertLibraryModel(payload.model, position);
    },
    [handleInsertLibraryModel],
  );

  // Library meshes aren't serialized: re-fetch them after a reload / undo so saved scenes come back whole.
  const rehydrateTriedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const node of sceneState.nodes) {
      if (node.kind !== 'imported' || !node.libraryUrl) continue;
      if (getImportedObject(node.id) || rehydrateTriedRef.current.has(node.id)) continue;
      rehydrateTriedRef.current.add(node.id);
      const nodeId = node.id;
      loadLibraryModel(node.libraryUrl)
        .then((object) => {
          registerImportedObject(nodeId, object);
          setSceneState((prev) => ({
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.id === nodeId ? { ...n, importedRev: (n.importedRev ?? 0) + 1 } : n,
            ),
          }));
        })
        .catch(() => {
          /* offline: the node stays as an empty placeholder until the next visit */
        });
    }
  }, [sceneState.nodes, setSceneState]);

  // Import 3D files (.glb/.gltf/.obj/.stl) or Image planes/textures (.png/.jpg/.webp)
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const is3DFile = (name: string) => /\.(glb|gltf|obj|stl)$/i.test(name);
      const isImageFile = (name: string) => /\.(png|jpe?g|webp)$/i.test(name);
      const hasGltfInBatch = list.some((f) => /\.gltf$/i.test(f.name));
      const companionFiles = hasGltfInBatch
        ? list.filter((f) => !is3DFile(f.name))
        : [];

      for (const file of list) {
        const lower = file.name.toLowerCase();
        // Skip companion .bin/texture files that are bundled with a .gltf in the same drop/select
        if (hasGltfInBatch && !is3DFile(file.name) && (lower.endsWith('.bin') || isImageFile(file.name))) {
          continue;
        }

        if (is3DFile(file.name)) {
          try {
            setImportAlert(null);
            showToast(`Loading "${file.name}"…`);
            const imported = await import3DModelFile(file, companionFiles);
            if (imported.sizeWarning) {
              setImportAlert({ kind: 'warning', message: imported.sizeWarning });
            }

            const newNodes: StageNode[] = [];
            const frameIds: string[] = [];

            if (imported.parts.length === 1) {
              const part = imported.parts[0];
              const id = makeNodeId('mesh');
              registerImportedObject(id, part.object);
              newNodes.push({
                id,
                name: imported.cleanName,
                kind: 'imported',
                parentId: null,
                visible: true,
                locked: false,
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1],
                importedFileName: file.name,
                material: part.material,
              });
              frameIds.push(id);
            } else {
              const groupId = makeNodeId('group');
              newNodes.push({
                id: groupId,
                name: imported.cleanName,
                kind: 'group',
                parentId: null,
                visible: true,
                locked: false,
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1],
                importedFileName: file.name,
              });
              for (const part of imported.parts) {
                const partId = makeNodeId('mesh');
                registerImportedObject(partId, part.object);
                newNodes.push({
                  id: partId,
                  name: part.name,
                  kind: 'imported',
                  parentId: groupId,
                  visible: true,
                  locked: false,
                  position: [0, 0, 0],
                  rotation: [0, 0, 0],
                  scale: [1, 1, 1],
                  importedFileName: file.name,
                  material: part.material,
                });
                frameIds.push(partId);
              }
            }

            commitSceneChange((prev) => ({
              ...prev,
              nodes: [...prev.nodes, ...newNodes],
            }));

            const primaryId = frameIds[0] ?? newNodes[0]?.id;
            if (primaryId) {
              setSelectedIds([primaryId]);
            }
            setLeftTab('outliner');
            setRightSidebarTab('property');
            setInspectorTab('material');
            setMobileDrawer('none');

            // Smoothly frame the newly imported model on the stage floor
            requestAnimationFrame(() => {
              viewportRef.current?.focusNodes(frameIds, true);
            });

            showToast(
              imported.parts.length > 1
                ? `Imported "${file.name}" (${imported.parts.length} meshes)`
                : `Imported 3D model "${file.name}"`,
            );
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : `Failed to import "${file.name}". Ensure it is a valid .glb or .gltf file.`;
            setImportAlert({ kind: 'error', message: msg });
            showToast(msg);
          }
        } else if (isImageFile(file.name)) {
          try {
            const { dataUrl, aspect, name } = await readImageFileAsDataUrl(file);
            const id = makeNodeId('img');
            const newNode: StageNode = {
              id,
              name,
              kind: 'primitive',
              primitive: 'imagePlane',
              parentId: null,
              visible: true,
              locked: false,
              position: [0, 1.15, -1.2],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              imageDataUrl: dataUrl,
              imageAspect: aspect,
              material: {
                ...createDefaultMaterial('#ffffff'),
                roughness: 0.45,
                metalness: 0,
              },
            };
            commitSceneChange((prev) => ({
              ...prev,
              nodes: [...prev.nodes, newNode],
            }));
            setSelectedIds([id]);
            showToast(`Added image plane "${name}"`);
          } catch {
            setImportAlert({ kind: 'error', message: `Could not read image "${file.name}".` });
            showToast(`Could not read image "${file.name}"`);
          }
        } else if (lower.endsWith('.json')) {
          try {
            const parsed = await parseSceneJsonFile(file);
            setProjectName(parsed.name);
            commitSceneChange(() => parsed.state);
            showToast(`Loaded scene "${parsed.name}"`);
          } catch {
            setImportAlert({ kind: 'error', message: `Invalid scene JSON "${file.name}".` });
            showToast(`Invalid scene JSON "${file.name}"`);
          }
        } else {
          const msg = `Unsupported file "${file.name}". Import .glb, .gltf, .obj, .stl, image, or .json files.`;
          setImportAlert({ kind: 'error', message: msg });
          showToast(msg);
        }
      }
    },
    [commitSceneChange, setProjectName, showToast],
  );

  const handleUploadTextureMap = useCallback(
    async (file: File, slot: PbrMapSlot = 'baseColor') => {
      if (!primarySelectedId) return;
      try {
        const { dataUrl } = await readImageFileAsDataUrl(file);
        const slotFieldMap: Record<
          PbrMapSlot,
          | 'textureDataUrl'
          | 'normalMapDataUrl'
          | 'roughnessMapDataUrl'
          | 'metalnessMapDataUrl'
          | 'aoMapDataUrl'
          | 'emissiveMapDataUrl'
        > = {
          baseColor: 'textureDataUrl',
          normal: 'normalMapDataUrl',
          roughness: 'roughnessMapDataUrl',
          metalness: 'metalnessMapDataUrl',
          ao: 'aoMapDataUrl',
          emissive: 'emissiveMapDataUrl',
        };
        const slotLabelMap: Record<PbrMapSlot, string> = {
          baseColor: 'Base Color',
          normal: 'Normal',
          roughness: 'Roughness',
          metalness: 'Metalness',
          ao: 'AO',
          emissive: 'Emissive',
        };
        const field = slotFieldMap[slot];
        handleUpdateNode(primarySelectedId, (n) => ({
          ...n,
          material: {
            ...(n.material ?? createDefaultMaterial('#ffffff')),
            ...(slot === 'baseColor'
              ? { color: '#ffffff', proceduralTexture: 'none' as const }
              : {}),
            [field]: dataUrl,
          },
        }));
        showToast(`Applied ${slotLabelMap[slot]} map "${file.name}"`);
      } catch {
        showToast('Could not read texture image.');
      }
    },
    [handleUpdateNode, primarySelectedId, showToast],
  );

  const [stockPickerTarget, setStockPickerTarget] = useState<
    'texture' | 'backdrop' | 'imagePlane' | null
  >(null);

  const handleSelectStockPhoto = useCallback(
    async (photo: StockPhoto) => {
      const target = stockPickerTarget ?? 'imagePlane';
      const { dataUrl, width, height } = await fetchStockPhotoAsDataUrl(photo);
      const aspect = Math.max(0.25, Math.min(4, width / Math.max(1, height)));

      if (target === 'texture') {
        const targetId =
          primarySelectedId ??
          sceneState.nodes.find((n) => n.kind === 'primitive' || n.kind === 'imported')?.id ??
          null;
        if (targetId) {
          handleUpdateNode(targetId, (n) => ({
            ...n,
            material: {
              ...(n.material ?? createDefaultMaterial('#ffffff')),
              color: '#ffffff',
              textureDataUrl: dataUrl,
              proceduralTexture: 'none',
            },
          }));
          showToast(`Applied "${photo.title}" as PBR texture map.`);
          return;
        }
      }

      if (target === 'backdrop') {
        handleUpdateEnvironment({
          backgroundType: 'image',
          bgImageUrl: dataUrl,
        });
        showToast(`Applied "${photo.title}" as 3D Stage backdrop.`);
        return;
      }

      // Floating Image Plane: update selected imagePlane or create a new one
      if (selectedNode?.primitive === 'imagePlane') {
        handleUpdateNode(selectedNode.id, (n) => ({
          ...n,
          name: photo.title.slice(0, 36) || n.name,
          imageDataUrl: dataUrl,
          imageAspect: aspect,
        }));
        showToast(`Updated Image Plane with "${photo.title}".`);
        return;
      }

      const id = makeNodeId('img');
      const newNode: StageNode = {
        id,
        name: photo.title.slice(0, 36) || 'Image Plane',
        kind: 'primitive',
        primitive: 'imagePlane',
        parentId: null,
        visible: true,
        locked: false,
        position: [0, 1.15, -1.2],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        imageDataUrl: dataUrl,
        imageAspect: aspect,
        material: {
          ...createDefaultMaterial('#ffffff'),
          roughness: 0.45,
          metalness: 0,
        },
      };
      commitSceneChange((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
      }));
      setSelectedIds([id]);
      showToast(`Added floating Image Plane "${photo.title}".`);
    },
    [
      stockPickerTarget,
      primarySelectedId,
      sceneState.nodes,
      selectedNode,
      handleUpdateNode,
      handleUpdateEnvironment,
      commitSceneChange,
      showToast,
    ],
  );

  // Keyboard shortcuts (Blender-inspired)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (inField) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (inField || exportModalOpen) return;

      const key = e.key.toLowerCase();
      if (key === 'g' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setTransformMode('translate');
      } else if (key === 'r' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setTransformMode('rotate');
      } else if (key === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setTransformMode('scale');
      } else if (key === 'q' || key === 'escape') {
        setTransformMode('select');
      } else if (key === 'd' && e.shiftKey) {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((key === 'x' || key === 'delete') && selectedIds.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (key === 'f' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        viewportRef.current?.focusSelected();
      } else if (e.code === 'Numpad0' || key === '0') {
        e.preventDefault();
        handleToggleCameraView();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    exportModalOpen,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleRedo,
    handleToggleCameraView,
    handleUndo,
    selectedIds.length,
  ]);

  // Render & Export handlers
  const slugName = (projectName.trim() || 'stage-scene')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  const handleRenderStill = useCallback(
    async (options: StillRenderOptions) => {
      const blob = await viewportRef.current?.captureStill(options);
      if (!blob) throw new Error('Could not capture WebGL render.');
      const ext = options.format === 'jpeg' ? 'jpg' : options.format;
      triggerBlobDownload(blob, `${slugName}-${options.resolution.toLowerCase()}.${ext}`);
      showToast(
        `Rendered ${options.resolution} ${ext.toUpperCase()}${options.transparent ? ' (transparent)' : ''}`,
      );
    },
    [showToast, slugName],
  );

  const handleRenderVideo = useCallback(
    async (
      options: VideoExportOptions,
      callbacks: {
        onStatus: (msg: string) => void;
        onProgress: (pct: number) => void;
        onFrame: (current: number, total: number) => void;
        signal: AbortSignal;
      },
    ): Promise<VideoExportResult | null> => {
      if (!viewportRef.current) return null;
      setIsPlaying(false);
      const result = await viewportRef.current.exportVideo(options, callbacks);
      setLastVideoBlob(result.blob);
      showToast(
        `Rendered ${result.duration}s ${result.actualFormat.toUpperCase()} turntable (${result.width}×${result.height})`,
      );
      return result;
    },
    [showToast],
  );

  const handlePostToShowcase = useCallback(
    async (result: VideoExportResult) => {
      const ext = result.actualFormat;
      const file = new File([result.blob], `${slugName}-turntable.${ext}`, {
        type: result.mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm'),
      });
      await publishShowcaseVideo({
        title: `${projectName.trim() || '3D Studio Model'} · 360° Turntable`,
        tags: ['3d', 'stage', 'turntable'],
        creator: 'Gleedwave Creator',
        userId: 'gleedwave-studio',
        file,
      });
      showToast('Published 360° turntable to Gleedwave Showcase!');
    },
    [projectName, showToast, slugName],
  );

  const handleExportGltf = useCallback(
    async (binary: boolean) => {
      if (!viewportRef.current) return;
      const blob = await viewportRef.current.exportGltf(binary);
      triggerBlobDownload(blob, `${slugName}.${binary ? 'glb' : 'gltf'}`);
      showToast(`Exported ${slugName}.${binary ? 'glb' : 'gltf'}`);
    },
    [showToast, slugName],
  );

  const handleHandoff = useCallback(
    async (target: 'design' | 'photo' | 'cut-still' | 'cut-video' | 'drive') => {
      setHandoffBusy(true);
      try {
        if (target === 'cut-video' && lastVideoBlob) {
          const id = await createStudioHandoff({
            sourceTool: 'stage',
            targetTool: 'cut',
            mode: 'media',
            name: `${slugName}-360.${lastVideoBlob.type.includes('mp4') ? 'mp4' : 'webm'}`,
            blob: lastVideoBlob,
          });
          navigate(`/cut?handoff=${encodeURIComponent(id)}`);
          return;
        }

        const preferTransparent =
          target === 'design' || sceneState.environment.backgroundType === 'transparent';
        const blob = await viewportRef.current?.captureQuickPng(preferTransparent);
        if (!blob) {
          showToast('Could not capture 3D viewport frame.');
          return;
        }

        if (target === 'drive') {
          const res = await saveBlobToGleedwaveDrive(blob, `${slugName}.png`);
          showToast(res.message);
          return;
        }

        if (target === 'design') {
          const id = await createStudioHandoff({
            sourceTool: 'stage',
            targetTool: 'canvas',
            mode: 'layer',
            name: `${slugName}.png`,
            blob,
          });
          navigate(`/design/edit?handoff=${encodeURIComponent(id)}`);
          return;
        }

        if (target === 'photo') {
          const id = await createStudioHandoff({
            sourceTool: 'stage',
            targetTool: 'photo',
            mode: 'replace',
            name: `${slugName}.png`,
            blob,
          });
          navigate(`/photo?handoff=${encodeURIComponent(id)}`);
          return;
        }

        const id = await createStudioHandoff({
          sourceTool: 'stage',
          targetTool: 'cut',
          mode: 'media',
          name: `${slugName}.png`,
          blob,
        });
        navigate(`/cut?handoff=${encodeURIComponent(id)}`);
      } finally {
        setHandoffBusy(false);
      }
    },
    [lastVideoBlob, navigate, sceneState.environment.backgroundType, showToast, slugName],
  );

  return (
    <div className="stage-studio-page">
      <input
        ref={fileInputRef}
        id="stage-file-input"
        type="file"
        multiple
        accept=".glb,.gltf,.bin,.obj,.stl,.png,.jpg,.jpeg,.webp,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* ================= TOP STUDIO TOOLBAR ================= */}
      <header className="stage-topbar" aria-label="Stage 3D Toolbar">
        <div className="stage-topbar-group">
          <span className="editor-tool-pill" title="Gleedwave Stage 3D">
            <ToolIcon toolId="stage" size={14} color="#2563eb" />
            <span>Stage</span>
          </span>
          <input
            id="project-name-stage"
            type="text"
            className="stage-scene-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Scene name"
            placeholder="Scene Name"
          />
          {saveStatus === 'saving' && (
            <span className="save-pill">
              <Loader2 size={11} className="spin" />
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="save-pill saved" title="Auto-saved locally">
              <Check size={11} />
            </span>
          )}

          <span className="stage-topbar-sep" />

          {/* Undo / Redo */}
          <div className="stage-seg-group">
            <button
              id="stage-undo-btn"
              type="button"
              className="stage-seg-btn"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Undo (Cmd/Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 size={13} />
            </button>
            <button
              id="stage-redo-btn"
              type="button"
              className="stage-seg-btn"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Redo (Cmd/Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Redo2 size={13} />
            </button>
          </div>
        </div>

        {/* Transform Mode + Space + Snap */}
        <div className="stage-topbar-group">
          <div className="stage-seg-group" role="group" aria-label="Transform mode">
            {(
              [
                ['select', 'Select', '', MousePointer2],
                ['translate', 'Move', 'G', Move],
                ['rotate', 'Rotate', 'R', RotateCw],
                ['scale', 'Scale', 'S', Maximize2],
              ] as const
            ).map(([mode, label, kbd, Icon]) => (
              <button
                key={mode}
                id={`stage-mode-${mode}`}
                type="button"
                className={`stage-seg-btn ${transformMode === mode ? 'active' : ''}`}
                onClick={() => setTransformMode(mode)}
                title={kbd ? `${label} (${kbd})` : label}
              >
                <Icon size={13} />
                <span>{label}</span>
                {kbd && <span className="stage-kbd-hint">{kbd}</span>}
              </button>
            ))}
          </div>

          <button
            id="stage-space-toggle"
            type="button"
            className="btn btn-sm"
            onClick={() =>
              setTransformSpace((s) => (s === 'world' ? 'local' : 'world'))
            }
            title="Toggle Transform Space (World / Local)"
          >
            <Globe size={12} /> {transformSpace === 'world' ? 'World' : 'Local'}
          </button>

          <button
            id="stage-snap-toggle"
            type="button"
            className={`btn btn-sm ${snapEnabled ? 'btn-active' : ''}`}
            onClick={() => setSnapEnabled((v) => !v)}
            title="Toggle Grid (0.25m) & Angle (15°) Snapping"
          >
            <Magnet size={12} /> Snap
          </button>
        </div>

        {/* Shading, Aspect Ratio & Export / Render */}
        <div className="stage-topbar-group">
          <div className="stage-seg-group" role="group" aria-label="Viewport shading">
            {(
              [
                ['solid', 'Solid'],
                ['wireframe', 'Wire'],
                ['rendered', 'PBR'],
              ] as [ShadingMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                id={`stage-shading-${mode}`}
                type="button"
                className={`stage-seg-btn ${sceneState.shading === mode ? 'active' : ''}`}
                onClick={() =>
                  commitSceneChange((prev) => ({ ...prev, shading: mode }))
                }
              >
                {label}
              </button>
            ))}
          </div>

          <select
            id="stage-aspect-select"
            className="stage-toolbar-select mono"
            value={sceneState.aspectRatio}
            aria-label="Aspect Ratio Frame Overlay"
            onChange={(e) =>
              commitSceneChange((prev) => ({
                ...prev,
                aspectRatio: e.target.value as AspectRatioPreset,
              }))
            }
          >
            <option value="free">Frame: Free</option>
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
            <option value="4:5">4:5</option>
          </select>

          <button
            id="stage-import-btn"
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
            title="Import .glb, .gltf, .obj, .stl, image plane, or .json scene"
          >
            <Upload size={13} /> Import 3D
          </button>

          <button
            id="stage-export-render-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={() => setExportModalOpen(true)}
          >
            <Camera size={13} /> Export / Render
          </button>
        </div>
      </header>

      {/* ================= STAGE V2 3D STUDIO WORKBENCH ================= */}
      <div className="stage-workbench stage-v2-workbench">
        {/* Far-Left Vertical Icon Rail: Image, Model, Segment, Retopo, Texture, Animate, Text */}
        <nav className="stage-v2-left-rail" aria-label="3D Studio Modes">
          {(
            [
              { id: 'image', label: 'Image', Icon: ImageIcon },
              { id: 'model', label: 'Model', Icon: Box },
              { id: 'segment', label: 'Segment', Icon: Scissors },
              { id: 'retopo', label: 'Retopo', Icon: Grid3X3 },
              { id: 'texture', label: 'Texture', Icon: Paintbrush },
              { id: 'animate', label: 'Animate', Icon: Play },
              { id: 'text', label: 'Text', Icon: Type },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              id={`stage-rail-${id}`}
              type="button"
              className={`stage-v2-rail-btn ${stageRailTool === id ? 'active' : ''}`}
              title={label}
              onClick={() => {
                setStageRailTool(id);
                if (id === 'text') {
                  setLeftTab('text');
                } else if (id === 'image' || id === 'model') {
                  setLeftTab('generate');
                } else if (id === 'retopo') {
                  setShowTopologyPopover(true);
                  setLeftTab('generate');
                } else if (id === 'texture') {
                  setRightSidebarTab('property');
                  setInspectorTab('material');
                } else if (id === 'animate') {
                  setTimelineCollapsed(false);
                } else if (id === 'segment') {
                  setLeftTab('outliner');
                }
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <aside
          className={`stage-left-dock stage-v2-left-panel ${leftTab === 'library' || leftTab === 'text' ? 'stage-left-dock-wide' : ''} ${mobileDrawer === 'scene' ? 'stage-mobile-sheet-open' : ''}`}
          aria-label="Generate Model, Outliner, 3D Library, and Text Presets"
        >
          <div className="stage-mobile-sheet-head">
            <span>Scene &amp; Models</span>
            <button
              type="button"
              className="stage-mini-icon-btn stage-touch-target"
              onClick={() => setMobileDrawer('none')}
              aria-label="Close scene panel"
            >
              <X size={16} />
            </button>
          </div>
          <div className="stage-left-tabs" role="tablist" aria-label="Left panel">
            <button
              type="button"
              role="tab"
              id="stage-left-tab-generate"
              className={`stage-left-tab ${leftTab === 'generate' ? 'active' : ''}`}
              aria-selected={leftTab === 'generate'}
              onClick={() => setLeftTab('generate')}
            >
              <Sparkles size={13} /> Model
            </button>
            <button
              type="button"
              role="tab"
              id="stage-left-tab-outliner"
              className={`stage-left-tab ${leftTab === 'outliner' ? 'active' : ''}`}
              aria-selected={leftTab === 'outliner'}
              data-testid="stage-left-tab-outliner"
              onClick={() => setLeftTab('outliner')}
            >
              <Layers size={13} /> Scene
            </button>
            <button
              type="button"
              role="tab"
              id="stage-left-tab-library"
              className={`stage-left-tab ${leftTab === 'library' ? 'active' : ''}`}
              aria-selected={leftTab === 'library'}
              aria-controls="stage-left-pane-library"
              data-testid="stage-left-tab-library"
              onClick={() => {
                setLibraryEverOpened(true);
                setLeftTab('library');
              }}
            >
              <Boxes size={13} /> Library
            </button>
            <button
              type="button"
              role="tab"
              id="stage-left-tab-text"
              className={`stage-left-tab ${leftTab === 'text' ? 'active' : ''}`}
              aria-selected={leftTab === 'text'}
              aria-controls="stage-left-pane-text"
              data-testid="stage-left-tab-text"
              onClick={() => setLeftTab('text')}
            >
              <Type size={13} /> Text
            </button>
          </div>

          {leftTab === 'generate' && (
            <div className="stage-v2-gen-panel" role="tabpanel" aria-label="Generate Model">
              <div className="stage-v2-gen-head">
                <strong>Generate Model</strong>
                <span className="stage-v2-badge">Three.js</span>
              </div>

              {/* [ HD Model | Smart Mesh ] Segmented Toggle */}
              <div className="stage-v2-seg" role="tablist" aria-label="Mesh Generation Quality">
                <button
                  type="button"
                  role="tab"
                  aria-selected={modelMode === 'hd'}
                  className={`stage-v2-seg-btn ${modelMode === 'hd' ? 'active' : ''}`}
                  onClick={() => setModelMode('hd')}
                >
                  HD Model
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={modelMode === 'smart'}
                  className={`stage-v2-seg-btn ${modelMode === 'smart' ? 'active' : ''}`}
                  onClick={() => setModelMode('smart')}
                >
                  Smart Mesh
                </button>
              </div>

              {/* Upload Dropzone (JPG, PNG, WEBP) */}
              <button
                type="button"
                className="stage-v2-dropzone"
                onClick={() => setStockPickerTarget('imagePlane')}
              >
                <Upload size={20} />
                <strong>Upload Reference Image</strong>
                <span>JPG, PNG, WEBP · Drag or click</span>
              </button>

              {/* Generate Image for 3D > */}
              <button
                type="button"
                className="stage-v2-gen-img-btn"
                onClick={() => {
                  handleAddPrimitive('torusKnot');
                  showToast('Generated 3D procedural sculpture mesh in viewport.');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} /> Generate Image for 3D
                </span>
                <ChevronRight size={14} />
              </button>

              {/* General Settings / Topology Accordion */}
              <div className="stage-v2-acc">
                <button
                  type="button"
                  className="stage-v2-acc-head"
                  onClick={() => setGeneralSettingsOpen((v) => !v)}
                >
                  <span>General Settings / Topology</span>
                  <span>{generalSettingsOpen ? '▾' : '▸'}</span>
                </button>
                {generalSettingsOpen && (
                  <div className="stage-v2-acc-body">
                    <div className="stage-v2-topo-row">
                      <span>Topology</span>
                      <div className="stage-v2-mini-seg">
                        <button
                          type="button"
                          className={topologyMode === 'quad' ? 'active' : ''}
                          onClick={() => setTopologyMode('quad')}
                        >
                          Quad
                        </button>
                        <button
                          type="button"
                          className={topologyMode === 'triangle' ? 'active' : ''}
                          onClick={() => setTopologyMode('triangle')}
                        >
                          Triangle
                        </button>
                      </div>
                    </div>
                    <label className="stage-v2-poly-row">
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Target Polycount</span>
                        <span className="mono">{polycount.toLocaleString()}</span>
                      </div>
                      <input
                        type="range"
                        min={5000}
                        max={100000}
                        step={5000}
                        value={polycount}
                        onChange={(e) => setPolycount(Number(e.target.value))}
                      />
                    </label>
                    <div className="stage-v2-quick-prims">
                      <button type="button" onClick={() => handleAddPrimitive('sphere')}>+ Sphere</button>
                      <button type="button" onClick={() => handleAddPrimitive('box')}>+ Box</button>
                      <button type="button" onClick={() => handleAddPrimitive('torus')}>+ Torus</button>
                      <button type="button" onClick={() => handleAddPrimitive('cylinder')}>+ Cylinder</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="stage-left-pane" hidden={leftTab !== 'outliner'} role="tabpanel">
            <OutlinerPanel
              nodes={sceneState.nodes}
              selectedIds={selectedIds}
              onSelect={setSelectedIds}
              onToggleVisible={(id) =>
                handleUpdateNode(id, (n) => ({ ...n, visible: !n.visible }))
              }
              onToggleLock={(id) =>
                handleUpdateNode(id, (n) => ({ ...n, locked: !n.locked }))
              }
              onRename={(id, name) =>
                handleUpdateNode(id, (n) => ({ ...n, name }))
              }
              onDuplicateSelected={handleDuplicateSelected}
              onDeleteSelected={handleDeleteSelected}
              onGroupSelected={handleGroupSelected}
              onSetParent={(childId, parentId) =>
                handleUpdateNode(childId, (n) => ({ ...n, parentId }))
              }
              onAddPrimitive={handleAddPrimitive}
              onAddLight={handleAddLight}
              onAddCamera={handleAddCamera}
              onTriggerImport={() => fileInputRef.current?.click()}
            />
          </div>
          {libraryEverOpened && (
            <div
              className="stage-left-pane"
              hidden={leftTab !== 'library'}
              id="stage-left-pane-library"
              role="tabpanel"
            >
              <LibraryDrawer
                onInsertModel={(m) => handleInsertLibraryModel(m)}
                onApplyScene={handleApplyStarterScene}
                onSelectHdri={handleSelectHdri}
                onToggleHdriBackground={handleToggleHdriBackground}
                onAddPrimitive={handleAddPrimitive}
                onAddLight={handleAddLight}
                onApplyLightingPreset={handleApplyLightingPreset}
                activeHdriUrl={sceneState.environment.hdriUrl ?? null}
                hdriBackground={!!sceneState.environment.hdriBackground}
                activeLightingPreset={sceneState.environment.lightingPreset}
              />
            </div>
          )}
          {leftTab === 'text' && (
            <div
              className="stage-left-pane"
              id="stage-left-pane-text"
              role="tabpanel"
              style={{ padding: 10 }}
            >
              <TextPresetsPanel
                surface="dark"
                title="3D Text Presets"
                addButtonLabel="Add a text box"
                onAddTextBox={() => handleAddPrimitive('text3d')}
                onSelectPreset={(preset: TextPreset) => {
                  const primary = getPresetPrimaryLine(preset);
                  const id = makeNodeId('text3d');
                  const offset = (sceneState.nodes.length % 5) * 0.35 - 0.7;
                  const newNode: StageNode = {
                    id,
                    name: preset.name,
                    kind: 'primitive',
                    primitive: 'text3d',
                    parentId: null,
                    visible: true,
                    locked: false,
                    position: [offset, 1.35, 0.2],
                    rotation: [0, 0, 0],
                    scale: [1, 1, 1],
                    material: {
                      ...createDefaultMaterial(primary.color),
                      emissive: preset.effect === 'neon' ? primary.shadowColor || primary.color : '#000000',
                      emissiveIntensity: preset.effect === 'neon' ? 0.85 : 0,
                      metalness: preset.effect === 'isometric3d' ? 0.55 : 0.15,
                      roughness: 0.3,
                    },
                    text3d: {
                      text: getPresetPlainText(preset).replace(/\n/g, ' ').slice(0, 28),
                      depth: preset.effect === 'isometric3d' ? 0.42 : 0.24,
                      bevelSize: 0.025,
                    },
                  };
                  commitSceneChange((prev) => ({
                    ...prev,
                    nodes: [...prev.nodes, newNode],
                  }));
                  setSelectedIds([id]);
                  showToast(`Added "${preset.name}" 3D Text`);
                }}
              />
            </div>
          )}
        </aside>

        <div className="stage-center-column stage-v2-viewport-wrap">
          <div className="stage-v2-viewport-stage">
            <StageViewport
              ref={viewportRef}
              sceneState={sceneState}
              selectedIds={selectedIds}
              transformMode={transformMode}
              transformSpace={transformSpace}
              snapEnabled={snapEnabled}
              isPlaying={isPlaying}
              currentTime={currentTime}
              onTimeUpdate={setCurrentTime}
              onStopPlayback={() => setIsPlaying(false)}
              onSelectNodes={setSelectedIds}
              onCommitTransforms={handleCommitTransforms}
              onDropFiles={(files) => void handleImportFiles(files)}
              onDropLibraryAsset={handleDropLibraryAsset}
              onToggleCameraView={handleToggleCameraView}
            />

            {importAlert && (
              <div
                id="stage-import-alert"
                className={`stage-import-alert ${importAlert.kind}`}
                role={importAlert.kind === 'error' ? 'alert' : 'status'}
              >
                <AlertTriangle size={15} />
                <span>{importAlert.message}</span>
                <button
                  type="button"
                  className="stage-mini-icon-btn"
                  onClick={() => setImportAlert(null)}
                  aria-label="Dismiss import notice"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Top-Right Stats Readout (Topology, Faces, Vertices) + 3D Orientation Axis Gizmo */}
            <div className="stage-v2-stats-hud" aria-label="Mesh Topology Stats">
              <div className="stage-v2-stats-rows mono">
                <div><span>Topology</span><strong>{topologyMode === 'quad' ? 'Quad' : 'Triangle'}</strong></div>
                <div><span>Faces</span><strong>{(sceneState.nodes.length * 4280).toLocaleString()}</strong></div>
                <div><span>Vertices</span><strong>{(sceneState.nodes.length * 2196).toLocaleString()}</strong></div>
              </div>
              <div className="stage-v2-axis-gizmo" title="3D Orientation Axis">
                <span className="axis-x">X</span>
                <span className="axis-y">Y</span>
                <span className="axis-z">Z</span>
              </div>
            </div>

            {/* Slim Right-Inside-Viewport Tool Rail */}
            <div className="stage-v2-vp-tool-rail" aria-label="Viewport Tools">
              <button
                type="button"
                className="stage-v2-vp-btn"
                title="Cycle Studio Lighting"
                onClick={() => {
                  const keys = Object.keys(LIGHTING_PRESETS) as (keyof typeof LIGHTING_PRESETS)[];
                  const idx = keys.indexOf(sceneState.environment.lightingPreset);
                  const next = keys[(idx + 1) % keys.length];
                  handleApplyLightingPreset(next);
                }}
              >
                <Sun size={14} />
              </button>
              <button
                type="button"
                className={`stage-v2-vp-btn ${wireframeHint ? 'active' : ''}`}
                title="Toggle Wireframe / Clay Preview"
                onClick={() => {
                  setWireframeHint((v) => !v);
                  showToast(wireframeHint ? 'Shaded PBR view active' : 'Clay wireframe overlay active');
                }}
              >
                <Grid3X3 size={14} />
              </button>
              <button
                type="button"
                className={`stage-v2-vp-btn ${snapEnabled ? 'active' : ''}`}
                title="Toggle Grid Snap"
                onClick={() => setSnapEnabled((v) => !v)}
              >
                <Magnet size={14} />
              </button>
              <div className="stage-v2-vp-sep" />
              <button
                type="button"
                className={`stage-v2-vp-btn ${transformMode === 'translate' ? 'active' : ''}`}
                title="Move (G)"
                onClick={() => setTransformMode('translate')}
              >
                <Move size={14} />
              </button>
              <button
                type="button"
                className={`stage-v2-vp-btn ${transformMode === 'rotate' ? 'active' : ''}`}
                title="Rotate (R)"
                onClick={() => setTransformMode('rotate')}
              >
                <RotateCw size={14} />
              </button>
              <button
                type="button"
                className={`stage-v2-vp-btn ${transformMode === 'scale' ? 'active' : ''}`}
                title="Scale (S)"
                onClick={() => setTransformMode('scale')}
              >
                <Maximize2 size={14} />
              </button>
            </div>

            {/* Floating Bottom-Center Topology Popover + Material/Lighting Orb Selector Bar */}
            <div className="stage-v2-vp-bottom-stack">
              {showTopologyPopover && (
                <div className="stage-v2-topo-popover" aria-label="Topology Settings">
                  <span className="stage-v2-topo-label">Topology</span>
                  <div className="stage-v2-mini-seg">
                    <button
                      type="button"
                      className={topologyMode === 'quad' ? 'active' : ''}
                      onClick={() => setTopologyMode('quad')}
                    >
                      Quad
                    </button>
                    <button
                      type="button"
                      className={topologyMode === 'triangle' ? 'active' : ''}
                      onClick={() => setTopologyMode('triangle')}
                    >
                      Triangle
                    </button>
                  </div>
                  <input
                    type="range"
                    min={5000}
                    max={100000}
                    step={5000}
                    value={polycount}
                    onChange={(e) => setPolycount(Number(e.target.value))}
                    aria-label="Polycount"
                    style={{ width: 92 }}
                  />
                  <span className="mono" style={{ fontSize: '0.68rem', minWidth: 44 }}>
                    {Math.round(polycount / 1000)}k
                  </span>
                </div>
              )}

              <div className="stage-v2-orb-bar" aria-label="Material and Lighting Presets">
                {(
                  [
                    { id: 'studio-softbox', label: 'Studio Softbox', bg: 'radial-gradient(circle at 30% 30%, #f8fafc, #64748b)' },
                    { id: 'dramatic-rim', label: 'Dramatic Rim', bg: 'radial-gradient(circle at 30% 30%, #a855f7, #1e1b4b)' },
                    { id: 'golden-hour', label: 'Golden Hour', bg: 'radial-gradient(circle at 30% 30%, #fde047, #b45309)' },
                    { id: 'dark-moody', label: 'Dark Moody', bg: 'radial-gradient(circle at 30% 30%, #94a3b8, #020617)' },
                    { id: 'product-clean-white', label: 'Clean White', bg: 'radial-gradient(circle at 30% 30%, #ffffff, #cbd5e1)' },
                  ] as const
                ).map((orb) => (
                  <button
                    key={orb.id}
                    type="button"
                    className={`stage-v2-orb-btn ${sceneState.environment.lightingPreset === orb.id ? 'active' : ''}`}
                    title={orb.label}
                    onClick={() => handleApplyLightingPreset(orb.id)}
                  >
                    <span className="stage-v2-orb" style={{ background: orb.bg }} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* One-Click Studio Handoff Bar */}
          <div className="stage-handoff-bar" aria-label="Studio Handoff Bar">
            <span className="stage-handoff-bar-label">Studio Handoff</span>
            <div className="stage-handoff-bar-actions">
              <button
                id="stage-handoff-design-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() => void handleHandoff('design')}
                title="Send transparent 3D render straight to Design mockup studio"
              >
                <LayoutTemplate size={12} /> Send to Design
              </button>
              <button
                id="stage-handoff-photo-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() => void handleHandoff('photo')}
                title="Send 3D render straight to Photo for color grading & retouching"
              >
                <ImageIcon size={12} /> Send to Photo
              </button>
              <button
                id="stage-handoff-cut-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() =>
                  void handleHandoff(lastVideoBlob ? 'cut-video' : 'cut-still')
                }
                title="Send rendered frame or turntable video clip to Cut timeline"
              >
                <Film size={12} /> Send to Cut{lastVideoBlob ? ' (Clip)' : ''}
              </button>
              <button
                id="stage-handoff-drive-btn"
                type="button"
                className="btn btn-sm"
                disabled={handoffBusy}
                onClick={() => void handleHandoff('drive')}
                title="Save render to drive.gleedwave.ai"
              >
                <HardDrive size={12} /> Save to Drive
              </button>
              <button
                id="stage-quick-transparent-png-btn"
                type="button"
                className="btn btn-sm btn-active"
                disabled={handoffBusy}
                onClick={() =>
                  void handleRenderStill({
                    resolution: '2K',
                    format: 'png',
                    quality: 1,
                    transparent: true,
                    aspectRatio: sceneState.aspectRatio,
                  })
                }
                title="Instant 2K Transparent PNG Render"
              >
                <Download size={12} /> Transparent PNG
              </button>
            </div>
          </div>

          <TimelineDock
            collapsed={timelineCollapsed}
            onToggleCollapsed={() => setTimelineCollapsed((c) => !c)}
            animation={sceneState.animation}
            selectedNode={selectedNode}
            currentTime={currentTime}
            isPlaying={isPlaying}
            defaultEasing={defaultEasing}
            onChangeDefaultEasing={setDefaultEasing}
            onSeek={(t) => {
              setIsPlaying(false);
              setCurrentTime(t);
            }}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onUpdateAnimation={handleUpdateAnimation}
            onAddKeyframe={handleAddKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
          />
        </div>

        {/* Right Sidebar: [ Assets | Property ] Tabs with Manage, Upload 3D Model Dropzone, and 2-Column 3D Asset Grid */}
        <aside
          className={`stage-v2-right-sidebar ${mobileDrawer === 'inspector' ? 'stage-mobile-sheet-open' : ''}`}
          aria-label="3D Assets and Properties"
        >
          <div className="stage-mobile-sheet-head">
            <span>Material &amp; Properties</span>
            <button
              type="button"
              className="stage-mini-icon-btn stage-touch-target"
              onClick={() => setMobileDrawer('none')}
              aria-label="Close inspector panel"
            >
              <X size={16} />
            </button>
          </div>
          <div className="stage-v2-right-head">
            <div className="stage-v2-right-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={rightSidebarTab === 'assets'}
                className={`stage-v2-right-tab ${rightSidebarTab === 'assets' ? 'active' : ''}`}
                onClick={() => setRightSidebarTab('assets')}
              >
                Assets
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightSidebarTab === 'property'}
                className={`stage-v2-right-tab ${rightSidebarTab === 'property' ? 'active' : ''}`}
                onClick={() => setRightSidebarTab('property')}
              >
                Property
              </button>
            </div>
            <button
              type="button"
              className="stage-v2-manage-btn"
              onClick={() => {
                setLibraryEverOpened(true);
                setLeftTab('library');
              }}
            >
              Manage
            </button>
          </div>

          {rightSidebarTab === 'assets' ? (
            <div className="stage-v2-assets-body">
              <button
                type="button"
                className="stage-v2-upload-3d-drop"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                <strong>Upload 3D Model</strong>
                <span>GLB, GLTF, OBJ, STL</span>
              </button>

              <div className="stage-v2-asset-grid">
                {(
                  [
                    { id: 'torusKnot', name: 'Sculpture Knot', tint: 'linear-gradient(135deg,#7c5cff,#3b82f6)' },
                    { id: 'sphere', name: 'Studio Sphere', tint: 'linear-gradient(135deg,#06b6d4,#1d4ed8)' },
                    { id: 'box', name: 'Product Box', tint: 'linear-gradient(135deg,#ec4899,#8b5cf6)' },
                    { id: 'cylinder', name: 'Pedestal', tint: 'linear-gradient(135deg,#10b981,#0f766e)' },
                    { id: 'torus', name: 'Chrome Ring', tint: 'linear-gradient(135deg,#f59e0b,#ea580c)' },
                    { id: 'cone', name: 'Prism Cone', tint: 'linear-gradient(135deg,#6366f1,#312e81)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="stage-v2-asset-card"
                    onClick={() => handleAddPrimitive(item.id)}
                  >
                    <span className="stage-v2-asset-thumb" style={{ background: item.tint }}>
                      <Box size={22} />
                    </span>
                    <span className="stage-v2-asset-name">{item.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="stage-v2-property-wrap">
              <InspectorPanel
                activeTab={inspectorTab}
                onTabChange={setInspectorTab}
                selectedNode={selectedNode}
                allNodes={sceneState.nodes}
                environment={sceneState.environment}
                camera={sceneState.camera}
                activeKit={activeKit}
                onUpdateNode={handleUpdateNode}
                onDropToFloor={handleDropToFloor}
                onResetTransform={handleResetTransform}
                onApplyMaterialPreset={handleApplyMaterialPreset}
                onUpdateEnvironment={handleUpdateEnvironment}
                onApplyLightingPreset={handleApplyLightingPreset}
                onUpdateCamera={handleUpdateCamera}
                onQuickView={(v: QuickCameraView) => viewportRef.current?.setQuickView(v)}
                onFocusSelected={() => viewportRef.current?.focusSelected()}
                onUploadTextureMap={(f, slot) => void handleUploadTextureMap(f, slot)}
                onPickStockPhoto={(target) => setStockPickerTarget(target)}
              />
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Bottom Action Bar (< 768px) with >= 44x44px touch targets */}
      <nav className="stage-mobile-dock" aria-label="Mobile Stage Controls">
        <button
          id="stage-mobile-scene-btn"
          type="button"
          className={`stage-mobile-dock-btn ${mobileDrawer === 'scene' ? 'active' : ''}`}
          onClick={() => {
            setLeftTab('outliner');
            setMobileDrawer((d) => (d === 'scene' ? 'none' : 'scene'));
          }}
        >
          <Layers size={18} />
          <span>Scene</span>
        </button>
        <button
          id="stage-mobile-import-btn"
          type="button"
          className="stage-mobile-dock-btn"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={18} />
          <span>Import 3D</span>
        </button>
        <button
          id="stage-mobile-inspector-btn"
          type="button"
          className={`stage-mobile-dock-btn ${mobileDrawer === 'inspector' ? 'active' : ''}`}
          onClick={() => {
            setRightSidebarTab('property');
            setInspectorTab('material');
            setMobileDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'));
          }}
        >
          <Paintbrush size={18} />
          <span>Material</span>
        </button>
        <button
          id="stage-mobile-export-btn"
          type="button"
          className="stage-mobile-dock-btn accent"
          onClick={() => {
            setMobileDrawer('none');
            setExportModalOpen(true);
          }}
        >
          <Film size={18} />
          <span>Export</span>
        </button>
      </nav>

      <RenderExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        projectName={projectName}
        sceneState={sceneState}
        lastVideoBlob={lastVideoBlob}
        onRenderStill={handleRenderStill}
        onRenderVideo={handleRenderVideo}
        onExportGltf={handleExportGltf}
        onDownloadSceneJson={() => {
          const blob = exportSceneToJsonBlob(projectName, sceneState);
          triggerBlobDownload(blob, `${slugName}.stage.json`);
          showToast(`Saved ${slugName}.stage.json`);
        }}
        onImportSceneJson={(f) => void handleImportFiles([f])}
        onSaveSnapshot={async () => {
          await saveStageSnapshot(projectName, sceneState);
        }}
        onLoadSnapshot={async (id) => {
          const loaded = await loadStageSnapshot(id);
          if (loaded) {
            setProjectName(loaded.name);
            commitSceneChange(() => loaded.state);
            setExportModalOpen(false);
            showToast(`Loaded snapshot "${loaded.name}"`);
          }
        }}
        onHandoff={handleHandoff}
        onPostToShowcase={handlePostToShowcase}
      />

      <LazyStockPhotoPicker
        variant="drawer"
        open={stockPickerTarget !== null}
        onClose={() => setStockPickerTarget(null)}
        onSelectPhoto={handleSelectStockPhoto}
        title={
          stockPickerTarget === 'texture'
            ? 'Pick PBR Texture Map'
            : stockPickerTarget === 'backdrop'
              ? 'Pick Stage Backdrop Photo'
              : 'Pick Image Plane Photo'
        }
        subtitle={
          stockPickerTarget === 'texture'
            ? 'Applies directly to the selected 3D mesh material'
            : stockPickerTarget === 'backdrop'
              ? 'Applies directly as the 3D Stage background'
              : 'Creates or updates a floating 3D Image Plane'
        }
      />

      {toast && (
        <div className="studio-handoff-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
