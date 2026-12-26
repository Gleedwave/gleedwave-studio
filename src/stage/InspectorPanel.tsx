import { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Camera,
  Focus,
  Grid,
  Image as ImageIcon,
  Move3d,
  Paintbrush,
  Palette,
  RotateCcw,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  LIGHTING_PRESETS,
  MATERIAL_PRESETS,
  STUDIO_SWATCHES,
  focalLengthToFov,
  fovToFocalLength,
  type BackgroundType,
  type CameraViewConfig,
  type EnvironmentConfig,
  type LightingPresetId,
  type MaterialPresetId,
  type PbrMapSlot,
  type StageLightConfig,
  type StageMaterialConfig,
  type StageNode,
  type Vec3,
} from './types';
import type { BrandKit } from '../utils/brainStore';
import type { QuickCameraView } from './StageViewport';

export type InspectorTab = 'transform' | 'material' | 'lighting' | 'camera';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  selectedNode: StageNode | null;
  allNodes: StageNode[];
  environment: EnvironmentConfig;
  camera: CameraViewConfig;
  activeKit: BrandKit;
  onUpdateNode: (id: string, updater: (node: StageNode) => StageNode) => void;
  onDropToFloor: () => void;
  onResetTransform: () => void;
  onApplyMaterialPreset: (presetId: MaterialPresetId) => void;
  onUpdateEnvironment: (partial: Partial<EnvironmentConfig>) => void;
  onApplyLightingPreset: (presetId: LightingPresetId) => void;
  onUpdateCamera: (partial: Partial<CameraViewConfig>) => void;
  onQuickView: (view: QuickCameraView) => void;
  onFocusSelected: () => void;
  onUploadTextureMap: (file: File, slot?: PbrMapSlot) => void;
  onPickStockPhoto?: (target: 'texture' | 'backdrop' | 'imagePlane') => void;
  onOpenTexturePaint?: () => void;
}

function Vec3Editor({
  label,
  value,
  step = 0.1,
  unit = '',
  onChange,
}: {
  label: string;
  value: Vec3;
  step?: number;
  unit?: string;
  onChange: (next: Vec3) => void;
}) {
  const axes: ['X', 'Y', 'Z'] = ['X', 'Y', 'Z'];
  return (
    <div className="stage-vec3-block">
      <div className="stage-field-label">
        <span>{label}</span>
        {unit && <span className="stage-unit">{unit}</span>}
      </div>
      <div className="stage-vec3-grid">
        {axes.map((axis, idx) => (
          <label key={axis} className={`stage-axis-input axis-${axis.toLowerCase()}`}>
            <span>{axis}</span>
            <input
              type="number"
              step={step}
              value={Number(value[idx].toFixed(2))}
              onChange={(e) => {
                const num = Number(e.target.value);
                if (!Number.isFinite(num)) return;
                const copy: Vec3 = [...value];
                copy[idx] = num;
                onChange(copy);
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  display,
  onChange,
  id,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (val: number) => void;
  id?: string;
}) {
  return (
    <label className="stage-slider-row">
      <span className="stage-slider-head">
        <span>{label}</span>
        <span className="mono">{display ?? value.toFixed(2)}</span>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-input"
      />
    </label>
  );
}

export function InspectorPanel({
  activeTab,
  onTabChange,
  selectedNode,
  allNodes,
  environment,
  camera,
  activeKit,
  onUpdateNode,
  onDropToFloor,
  onResetTransform,
  onApplyMaterialPreset,
  onUpdateEnvironment,
  onApplyLightingPreset,
  onUpdateCamera,
  onQuickView,
  onFocusSelected,
  onUploadTextureMap,
  onPickStockPhoto,
  onOpenTexturePaint,
}: InspectorPanelProps) {
  const texInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingMapSlot, setPendingMapSlot] = useState<PbrMapSlot>('baseColor');
  const [uniformScale, setUniformScale] = useState(false);

  const triggerMapUpload = (slot: PbrMapSlot) => {
    setPendingMapSlot(slot);
    texInputRef.current?.click();
  };

  const brandSwatches = [
    { name: `${activeKit.name} Primary`, hex: activeKit.primaryColor },
    { name: `${activeKit.name} Accent`, hex: activeKit.accentColor },
    { name: `${activeKit.name} Secondary`, hex: activeKit.secondaryColor },
    { name: `${activeKit.name} Surface`, hex: activeKit.surfaceColor },
  ];

  const patchMaterial = (partial: Partial<StageMaterialConfig>) => {
    if (!selectedNode) return;
    onUpdateNode(selectedNode.id, (n) => ({
      ...n,
      material: {
        ...(n.material ?? {
          color: '#2563eb',
          roughness: 0.25,
          metalness: 0.25,
          clearcoat: 0.1,
          clearcoatRoughness: 0.2,
          opacity: 1,
          transmission: 0,
          ior: 1.5,
          emissive: '#000000',
          emissiveIntensity: 0,
          proceduralTexture: 'none',
        }),
        ...partial,
      },
    }));
  };

  const patchLight = (partial: Partial<StageLightConfig>) => {
    if (!selectedNode || !selectedNode.light) return;
    onUpdateNode(selectedNode.id, (n) => ({
      ...n,
      light: n.light ? { ...n.light, ...partial } : undefined,
    }));
  };

  const cameraNodes = allNodes.filter((n) => n.kind === 'camera');
  const potentialParents = selectedNode
    ? allNodes.filter((n) => n.id !== selectedNode.id && n.parentId !== selectedNode.id)
    : [];

  return (
    <aside className="stage-inspector-panel" aria-label="Scene Inspector">
      <input
        ref={texInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadTextureMap(f, pendingMapSlot);
          e.target.value = '';
        }}
      />

      {/* Tab Bar */}
      <div className="stage-inspector-tabs" role="tablist">
        {(
          [
            ['transform', 'Transform', Move3d],
            ['material', 'Material', Palette],
            ['lighting', 'Lighting', Sun],
            ['camera', 'Camera', Camera],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`stage-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`stage-tab-btn ${activeTab === id ? 'active' : ''}`}
            onClick={() => onTabChange(id)}
          >
            <Icon size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="stage-inspector-body">
        {/* ================= TRANSFORM TAB ================= */}
        {activeTab === 'transform' && (
          <>
            {selectedNode ? (
              <>
                <section className="stage-insp-section">
                  <div className="stage-insp-row-head">
                    <span className="stage-insp-label">Object</span>
                    <span className="stage-kind-badge mono">{selectedNode.primitive ?? selectedNode.kind}</span>
                  </div>
                  <input
                    type="text"
                    className="stage-text-input"
                    value={selectedNode.name}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({ ...n, name: e.target.value }))
                    }
                    aria-label="Selected object name"
                  />

                  <label className="stage-select-row">
                    <span>Parent</span>
                    <select
                      value={selectedNode.parentId ?? ''}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, (n) => ({
                          ...n,
                          parentId: e.target.value || null,
                        }))
                      }
                    >
                      <option value="">Scene Root</option>
                      {potentialParents.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </section>

                <section className="stage-insp-section">
                  <Vec3Editor
                    label="Position"
                    unit="m"
                    step={0.1}
                    value={selectedNode.position}
                    onChange={(position) =>
                      onUpdateNode(selectedNode.id, (n) => ({ ...n, position }))
                    }
                  />
                  <Vec3Editor
                    label="Rotation"
                    unit="deg"
                    step={5}
                    value={selectedNode.rotation}
                    onChange={(rotation) =>
                      onUpdateNode(selectedNode.id, (n) => ({ ...n, rotation }))
                    }
                  />
                  <Vec3Editor
                    label="Scale"
                    step={0.05}
                    value={selectedNode.scale}
                    onChange={(nextScale) => {
                      if (uniformScale) {
                        const changedIdx = nextScale.findIndex(
                          (v, i) => Math.abs(v - selectedNode.scale[i]) > 0.0001,
                        );
                        const factor = changedIdx >= 0 ? nextScale[changedIdx] : nextScale[0];
                        onUpdateNode(selectedNode.id, (n) => ({
                          ...n,
                          scale: [factor, factor, factor],
                        }));
                      } else {
                        onUpdateNode(selectedNode.id, (n) => ({ ...n, scale: nextScale }));
                      }
                    }}
                  />

                  <label className="stage-checkbox-row">
                    <input
                      type="checkbox"
                      checked={uniformScale}
                      onChange={(e) => setUniformScale(e.target.checked)}
                    />
                    <span>Uniform Scale Lock</span>
                  </label>

                  <div className="stage-btn-pair">
                    <button
                      id="stage-drop-to-floor-btn"
                      type="button"
                      className="btn btn-sm"
                      onClick={onDropToFloor}
                    >
                      <ArrowDownToLine size={13} /> Drop to Floor
                    </button>
                    <button
                      id="stage-reset-transform-btn"
                      type="button"
                      className="btn btn-sm"
                      onClick={onResetTransform}
                    >
                      <RotateCcw size={13} /> Reset
                    </button>
                  </div>
                </section>

                {/* Text3D parameters */}
                {selectedNode.primitive === 'text3d' && selectedNode.text3d && (
                  <section className="stage-insp-section">
                    <div className="stage-insp-label">3D Extruded Text</div>
                    <input
                      type="text"
                      className="stage-text-input"
                      maxLength={18}
                      value={selectedNode.text3d.text}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, (n) => ({
                          ...n,
                          text3d: {
                            text: e.target.value,
                            depth: n.text3d?.depth ?? 0.28,
                            bevelSize: n.text3d?.bevelSize ?? 0.025,
                          },
                        }))
                      }
                      placeholder="STAGE"
                    />
                    <SliderRow
                      label="Extrusion Depth"
                      min={0.05}
                      max={1.0}
                      step={0.02}
                      value={selectedNode.text3d.depth}
                      onChange={(depth) =>
                        onUpdateNode(selectedNode.id, (n) => ({
                          ...n,
                          text3d: { ...(n.text3d ?? { text: 'STAGE', bevelSize: 0.025 }), depth },
                        }))
                      }
                    />
                    <SliderRow
                      label="Bevel Size"
                      min={0}
                      max={0.045}
                      step={0.005}
                      value={selectedNode.text3d.bevelSize}
                      onChange={(bevelSize) =>
                        onUpdateNode(selectedNode.id, (n) => ({
                          ...n,
                          text3d: { ...(n.text3d ?? { text: 'STAGE', depth: 0.28 }), bevelSize },
                        }))
                      }
                    />
                  </section>
                )}

                {/* Light Node parameters */}
                {selectedNode.kind === 'light' && selectedNode.light && (
                  <section className="stage-insp-section">
                    <div className="stage-insp-label">Light Properties</div>
                    <div className="stage-color-inline">
                      <span>Light Color</span>
                      <input
                        type="color"
                        value={selectedNode.light.color}
                        onChange={(e) => patchLight({ color: e.target.value })}
                      />
                    </div>
                    <SliderRow
                      label="Intensity"
                      min={0}
                      max={6}
                      step={0.1}
                      value={selectedNode.light.intensity}
                      onChange={(intensity) => patchLight({ intensity })}
                    />
                    {selectedNode.light.lightKind !== 'directional' && (
                      <SliderRow
                        label="Range"
                        min={2}
                        max={40}
                        step={0.5}
                        value={selectedNode.light.distance}
                        onChange={(distance) => patchLight({ distance })}
                      />
                    )}
                    <label className="stage-checkbox-row">
                      <input
                        type="checkbox"
                        checked={selectedNode.light.castShadow}
                        onChange={(e) => patchLight({ castShadow: e.target.checked })}
                      />
                      <span>Cast Soft Shadows</span>
                    </label>
                  </section>
                )}
              </>
            ) : (
              <div className="stage-empty-hint">
                Select an object, light, or camera in the viewport or Outliner to edit transforms.
              </div>
            )}
          </>
        )}

        {/* ================= MATERIAL (PBR) TAB ================= */}
        {activeTab === 'material' && (
          <>
            {selectedNode && (selectedNode.kind === 'primitive' || selectedNode.kind === 'imported') ? (
              <>
                <section className="stage-insp-section">
                  <div className="stage-insp-label">1-Click Material Presets</div>
                  <div className="stage-preset-grid">
                    {MATERIAL_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        id={`stage-mat-preset-${preset.id}`}
                        type="button"
                        className="stage-preset-pill"
                        onClick={() => onApplyMaterialPreset(preset.id)}
                      >
                        <span
                          className="stage-preset-dot"
                          style={{ background: preset.swatch }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="stage-insp-section">
                  <div className="stage-insp-label">Base Color &amp; Brand Kit</div>
                  <div className="stage-color-row">
                    <input
                      id="stage-mat-color-picker"
                      type="color"
                      value={selectedNode.material?.color ?? '#2563eb'}
                      onChange={(e) => patchMaterial({ color: e.target.value })}
                    />
                    <input
                      type="text"
                      className="stage-hex-input mono"
                      value={selectedNode.material?.color ?? '#2563eb'}
                      onChange={(e) => {
                        if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) {
                          patchMaterial({ color: e.target.value });
                        }
                      }}
                    />
                  </div>

                  <div className="stage-swatch-label">Brand Kit ({activeKit.name})</div>
                  <div className="stage-swatch-row">
                    {brandSwatches.map((sw, idx) => (
                      <button
                        key={`${sw.hex}-${idx}`}
                        id={idx === 0 ? 'stage-brand-primary-swatch' : undefined}
                        type="button"
                        className={`stage-swatch-btn ${(selectedNode.material?.color ?? '').toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`}
                        style={{ background: sw.hex }}
                        title={`${sw.name} (${sw.hex})`}
                        aria-label={sw.name}
                        onClick={() => patchMaterial({ color: sw.hex })}
                      />
                    ))}
                  </div>

                  <div className="stage-swatch-label">Studio Palette</div>
                  <div className="stage-swatch-row">
                    {STUDIO_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        className={`stage-swatch-btn round ${(selectedNode.material?.color ?? '').toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`}
                        style={{ background: sw.hex }}
                        title={sw.name}
                        aria-label={sw.name}
                        onClick={() => patchMaterial({ color: sw.hex })}
                      />
                    ))}
                  </div>
                </section>

                <section className="stage-insp-section">
                  <div className="stage-insp-label">PBR Surface</div>
                  <SliderRow
                    id="stage-mat-roughness"
                    label="Roughness"
                    min={0.02}
                    max={1}
                    value={selectedNode.material?.roughness ?? 0.25}
                    onChange={(roughness) => patchMaterial({ roughness })}
                  />
                  <SliderRow
                    id="stage-mat-metalness"
                    label="Metalness"
                    min={0}
                    max={1}
                    value={selectedNode.material?.metalness ?? 0.25}
                    onChange={(metalness) => patchMaterial({ metalness })}
                  />
                  <SliderRow
                    label="Clearcoat"
                    min={0}
                    max={1}
                    value={selectedNode.material?.clearcoat ?? 0.1}
                    onChange={(clearcoat) => patchMaterial({ clearcoat })}
                  />
                  <SliderRow
                    label="Opacity"
                    min={0.08}
                    max={1}
                    value={selectedNode.material?.opacity ?? 1}
                    onChange={(opacity) => patchMaterial({ opacity })}
                  />
                  <SliderRow
                    label="Transmission (Glass)"
                    min={0}
                    max={0.98}
                    value={selectedNode.material?.transmission ?? 0}
                    onChange={(transmission) => patchMaterial({ transmission })}
                  />
                </section>

                <section className="stage-insp-section">
                  <div className="stage-insp-label">Emissive Glow</div>
                  <div className="stage-color-inline">
                    <span>Emissive Color</span>
                    <input
                      type="color"
                      value={selectedNode.material?.emissive ?? '#000000'}
                      onChange={(e) => patchMaterial({ emissive: e.target.value })}
                    />
                  </div>
                  <SliderRow
                    label="Glow Intensity"
                    min={0}
                    max={3}
                    step={0.05}
                    value={selectedNode.material?.emissiveIntensity ?? 0}
                    onChange={(emissiveIntensity) => patchMaterial({ emissiveIntensity })}
                  />
                </section>

                <section className="stage-insp-section">
                  <div className="stage-insp-label">3D Texture Paint &amp; PBR Maps</div>
                  {onOpenTexturePaint && (
                    <button
                      id="stage-open-texture-paint-btn"
                      type="button"
                      className="btn btn-primary btn-sm stage-paint-launch-btn"
                      onClick={onOpenTexturePaint}
                      title="Open Gleedwave Stage 3D Texture Paint (R2 WASM) to paint BaseColor, Normal, Roughness, Metalness, AO & Emissive directly on this mesh"
                    >
                      <Paintbrush size={13} />
                      <span>Paint Textures in 3D</span>
                    </button>
                  )}

                  <div className="stage-btn-pair">
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => triggerMapUpload('baseColor')}
                    >
                      <Upload size={12} /> Upload Map
                    </button>
                    {onPickStockPhoto && (
                      <button
                        id="stage-pick-texture-photo-btn"
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onPickStockPhoto('texture')}
                        title="Apply an open-source stock photo as PBR texture map"
                      >
                        <ImageIcon size={12} /> Pick Photo
                      </button>
                    )}
                  </div>

                  <div className="stage-pbr-slots" aria-label="PBR texture map slots">
                    {(
                      [
                        ['baseColor', 'Base Color', 'textureDataUrl'],
                        ['normal', 'Normal', 'normalMapDataUrl'],
                        ['roughness', 'Roughness', 'roughnessMapDataUrl'],
                        ['metalness', 'Metalness', 'metalnessMapDataUrl'],
                        ['ao', 'AO', 'aoMapDataUrl'],
                        ['emissive', 'Emissive', 'emissiveMapDataUrl'],
                      ] as const
                    ).map(([slot, label, field]) => {
                      const url = selectedNode.material?.[field] ?? null;
                      return (
                        <div key={slot} className={`stage-pbr-slot-row ${url ? 'assigned' : ''}`}>
                          <span className="stage-pbr-slot-thumb">
                            {url ? (
                              <img src={url} alt={`${label} map`} />
                            ) : (
                              <span className="stage-pbr-slot-empty" />
                            )}
                          </span>
                          <span className="stage-pbr-slot-name">{label}</span>
                          <button
                            id={`stage-pbr-slot-upload-${slot}`}
                            type="button"
                            className="stage-pbr-slot-btn"
                            onClick={() => triggerMapUpload(slot)}
                            title={`Upload ${label} map`}
                          >
                            <Upload size={11} />
                          </button>
                          {url && (
                            <button
                              id={`stage-pbr-slot-clear-${slot}`}
                              type="button"
                              className="stage-pbr-slot-btn"
                              onClick={() => patchMaterial({ [field]: null })}
                              title={`Clear ${label} map`}
                              aria-label={`Clear ${label} map`}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {(selectedNode.material?.textureDataUrl ||
                    selectedNode.material?.normalMapDataUrl ||
                    selectedNode.material?.roughnessMapDataUrl ||
                    selectedNode.material?.metalnessMapDataUrl ||
                    selectedNode.material?.aoMapDataUrl ||
                    selectedNode.material?.emissiveMapDataUrl) && (
                    <SliderRow
                      label="Texture Repeat"
                      min={0.5}
                      max={6}
                      step={0.5}
                      value={selectedNode.material.textureRepeat ?? 1}
                      onChange={(textureRepeat) => patchMaterial({ textureRepeat })}
                    />
                  )}
                  {selectedNode.material?.normalMapDataUrl && (
                    <SliderRow
                      label="Normal Strength"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedNode.material.normalScale ?? 1}
                      onChange={(normalScale) => patchMaterial({ normalScale })}
                    />
                  )}
                  {selectedNode.material?.aoMapDataUrl && (
                    <SliderRow
                      label="AO Intensity"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedNode.material.aoMapIntensity ?? 1}
                      onChange={(aoMapIntensity) => patchMaterial({ aoMapIntensity })}
                    />
                  )}
                </section>

                {onPickStockPhoto && (
                  <section className="stage-insp-section">
                    <div className="stage-insp-label">Floating Image Plane</div>
                    <button
                      id="stage-pick-image-plane-btn"
                      type="button"
                      className="btn btn-sm"
                      style={{ width: '100%' }}
                      onClick={() => onPickStockPhoto('imagePlane')}
                      title="Pick a stock photo to add or update a floating 3D Image Plane"
                    >
                      <ImageIcon size={12} /> Pick Photo for Image Plane
                    </button>
                  </section>
                )}
              </>
            ) : (
              <div className="stage-empty-hint">
                Select a 3D primitive or imported model to edit PBR materials and textures.
              </div>
            )}
          </>
        )}

        {/* ================= LIGHTING & ENVIRONMENT TAB ================= */}
        {activeTab === 'lighting' && (
          <>
            <section className="stage-insp-section">
              <div className="stage-insp-label">Studio Lighting Presets</div>
              <div className="stage-lighting-list">
                {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((presetId) => {
                  const p = LIGHTING_PRESETS[presetId];
                  const active = environment.lightingPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      id={`stage-light-preset-${presetId}`}
                      type="button"
                      className={`stage-lighting-card ${active ? 'active' : ''}`}
                      onClick={() => onApplyLightingPreset(presetId)}
                    >
                      <strong>{p.label}</strong>
                      <small>{p.description}</small>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="stage-insp-section">
              <div className="stage-insp-label">HDRI / Procedural Environment</div>
              <SliderRow
                label="Env Rotation"
                min={0}
                max={360}
                step={1}
                value={environment.envRotation}
                display={`${Math.round(environment.envRotation)}°`}
                onChange={(envRotation) => onUpdateEnvironment({ envRotation })}
              />
              <SliderRow
                label="Env Intensity"
                min={0}
                max={3}
                step={0.05}
                value={environment.envIntensity}
                onChange={(envIntensity) => onUpdateEnvironment({ envIntensity })}
              />
              <SliderRow
                label="Exposure"
                min={0.5}
                max={2}
                step={0.05}
                value={environment.exposure}
                onChange={(exposure) => onUpdateEnvironment({ exposure })}
              />
            </section>

            <section className="stage-insp-section">
              <div className="stage-insp-label">Stage Background</div>
              <div className="stage-segmented-2x2">
                {(
                  [
                    ['solid', 'Solid Color'],
                    ['gradient', 'Gradient'],
                    ['transparent', 'Transparent PNG'],
                    ['cyclorama', 'Studio Cyclorama'],
                  ] as [BackgroundType, string][]
                ).map(([bgType, label]) => (
                  <button
                    key={bgType}
                    id={`stage-bg-${bgType}`}
                    type="button"
                    className={`btn btn-sm ${environment.backgroundType === bgType ? 'btn-active' : ''}`}
                    onClick={() => onUpdateEnvironment({ backgroundType: bgType })}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {environment.backgroundType === 'solid' && (
                <div className="stage-color-inline">
                  <span>Background Color</span>
                  <input
                    type="color"
                    value={environment.bgColor}
                    onChange={(e) => onUpdateEnvironment({ bgColor: e.target.value })}
                  />
                </div>
              )}

              {environment.backgroundType === 'gradient' && (
                <>
                  <div className="stage-color-inline">
                    <span>Top Color</span>
                    <input
                      type="color"
                      value={environment.bgGradientTop}
                      onChange={(e) => onUpdateEnvironment({ bgGradientTop: e.target.value })}
                    />
                  </div>
                  <div className="stage-color-inline">
                    <span>Bottom Color</span>
                    <input
                      type="color"
                      value={environment.bgGradientBottom}
                      onChange={(e) => onUpdateEnvironment({ bgGradientBottom: e.target.value })}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onUpdateEnvironment({
                        bgGradientTop: activeKit.primaryColor,
                        bgGradientBottom: activeKit.secondaryColor,
                      })
                    }
                  >
                    Apply Brand Kit Gradient
                  </button>
                </>
              )}

              {environment.backgroundType === 'cyclorama' && (
                <div className="stage-color-inline">
                  <span>Sweep Color</span>
                  <input
                    type="color"
                    value={environment.cycloramaColor}
                    onChange={(e) => onUpdateEnvironment({ cycloramaColor: e.target.value })}
                  />
                </div>
              )}

              {onPickStockPhoto && (
                <div className="stage-btn-pair" style={{ marginTop: 6 }}>
                  <button
                    id="stage-pick-backdrop-photo-btn"
                    type="button"
                    className={`btn btn-sm ${environment.backgroundType === 'image' ? 'btn-active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => onPickStockPhoto('backdrop')}
                    title="Pick a stock photo as the 3D Stage backdrop image"
                  >
                    <ImageIcon size={12} /> Pick Photo (Backdrop)
                  </button>
                  {environment.backgroundType === 'image' && environment.bgImageUrl && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onUpdateEnvironment({
                          backgroundType: 'gradient',
                          bgImageUrl: null,
                        })
                      }
                      title="Clear backdrop image"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}

              {onPickStockPhoto && (
                <button
                  id="stage-lighting-pick-plane-btn"
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%', marginTop: 4 }}
                  onClick={() => onPickStockPhoto('imagePlane')}
                  title="Drop a stock photo into the 3D scene as a floating Image Plane"
                >
                  <ImageIcon size={12} /> Pick Photo (Image Plane)
                </button>
              )}

              <label className="stage-checkbox-row">
                <input
                  type="checkbox"
                  checked={environment.showGrid}
                  onChange={(e) => onUpdateEnvironment({ showGrid: e.target.checked })}
                />
                <span>Show Infinite Ground Grid</span>
              </label>
              <label className="stage-checkbox-row">
                <input
                  type="checkbox"
                  checked={environment.contactShadows}
                  onChange={(e) => onUpdateEnvironment({ contactShadows: e.target.checked })}
                />
                <span>Floor Contact Shadows</span>
              </label>
            </section>
          </>
        )}

        {/* ================= CAMERA TAB ================= */}
        {activeTab === 'camera' && (
          <>
            <section className="stage-insp-section">
              <div className="stage-insp-label">Lens &amp; Framing</div>
              <SliderRow
                id="stage-cam-focal"
                label="Focal Length"
                min={24}
                max={85}
                step={1}
                value={camera.focalLength}
                display={`${Math.round(camera.focalLength)}mm`}
                onChange={(focalLength) =>
                  onUpdateCamera({
                    focalLength,
                    fov: focalLengthToFov(focalLength),
                  })
                }
              />
              <SliderRow
                id="stage-cam-fov"
                label="Field of View"
                min={16}
                max={75}
                step={0.5}
                value={camera.fov}
                display={`${camera.fov.toFixed(1)}°`}
                onChange={(fov) =>
                  onUpdateCamera({
                    fov,
                    focalLength: Math.max(24, Math.min(85, Math.round(fovToFocalLength(fov)))),
                  })
                }
              />

              {cameraNodes.length > 0 && (
                <label className="stage-select-row">
                  <span>Active Camera</span>
                  <select
                    value={camera.activeCameraId ?? ''}
                    onChange={(e) => onUpdateCamera({ activeCameraId: e.target.value || null })}
                  >
                    {cameraNodes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <button
                id="stage-camera-view-toggle"
                type="button"
                className={`btn btn-sm ${camera.cameraViewActive ? 'btn-active' : ''}`}
                onClick={() => onUpdateCamera({ cameraViewActive: !camera.cameraViewActive })}
              >
                <Camera size={13} />
                {camera.cameraViewActive ? 'Exit Camera View (Num 0)' : 'Camera View (Num 0)'}
              </button>
            </section>

            <section className="stage-insp-section">
              <div className="stage-insp-label">Depth of Field (Bokeh)</div>
              <label className="stage-checkbox-row">
                <input
                  id="stage-dof-toggle"
                  type="checkbox"
                  checked={camera.dofEnabled}
                  onChange={(e) => onUpdateCamera({ dofEnabled: e.target.checked })}
                />
                <span>Enable Depth of Field</span>
              </label>

              {camera.dofEnabled && (
                <>
                  <SliderRow
                    label="Focus Distance"
                    min={1}
                    max={18}
                    step={0.1}
                    value={camera.dofFocusDistance}
                    display={`${camera.dofFocusDistance.toFixed(1)}m`}
                    onChange={(dofFocusDistance) => onUpdateCamera({ dofFocusDistance })}
                  />
                  <SliderRow
                    label="Aperture Blur"
                    min={0.0002}
                    max={0.004}
                    step={0.0001}
                    value={camera.dofAperture}
                    display={`f/${Math.max(1.4, (0.0056 / Math.max(0.0002, camera.dofAperture)).toFixed(1) as unknown as number)}`}
                    onChange={(dofAperture) => onUpdateCamera({ dofAperture })}
                  />
                </>
              )}
            </section>

            <section className="stage-insp-section">
              <div className="stage-insp-label">Composition &amp; Quick Views</div>
              <label className="stage-checkbox-row">
                <input
                  id="stage-thirds-toggle"
                  type="checkbox"
                  checked={camera.ruleOfThirds}
                  onChange={(e) => onUpdateCamera({ ruleOfThirds: e.target.checked })}
                />
                <Grid size={12} />
                <span>Rule-of-Thirds Overlay</span>
              </label>

              <div className="stage-segmented-2x2">
                {(
                  [
                    ['hero', '3/4 Hero'],
                    ['front', 'Front'],
                    ['right', 'Side'],
                    ['top', 'Top'],
                  ] as [QuickCameraView, string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onQuickView(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onFocusSelected}
              >
                <Focus size={13} /> Focus Selected (F)
              </button>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
