import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  RotateCcw,
  SplitSquareHorizontal,
  Sparkles,
  Upload,
  Wand2,
  Layers,
  Pipette,
  SlidersHorizontal,
  Check,
  Plus,
  Film,
  Eye,
} from 'lucide-react';
import { ColorWheel } from './ColorWheel';
import {
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_CURVES,
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_NODES,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_HSL_QUALIFIER,
  type ClipColorGrade,
  type ColorCurvesState,
  type ColorPipelineNode,
  type CurvePoint,
  type HslQualifierState,
  type MediaAsset,
  type ScopeMode,
  type VideoClip,
  type VideoEffectId,
  type VideoMaskShape,
  fmtShortTime,
} from './types';
import {
  RESOLVE_EFFECT_CATALOG,
  RESOLVE_LUT_CATALOG,
  renderGradedThumbnailDataUrl,
  type LutCategoryId,
  type ResolveLutPreset,
} from './libraryCatalog';
import type { SharedColorPreset } from '../lib/colorPresets';

type ColorDeckTab = 'primary' | 'qualifier' | 'curves' | 'chroma';
type CurveChannelId = keyof ColorCurvesState;

interface ColorGradingViewProps {
  viewerNode: React.ReactNode;
  scopeCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  scopeMode: ScopeMode;
  onChangeScopeMode: (mode: ScopeMode) => void;
  splitWipeEnabled: boolean;
  splitWipePos: number;
  onToggleSplitWipe: () => void;
  onChangeSplitWipePos: (pct: number) => void;
  gradingTargetV1: VideoClip | null;
  v1Clips: VideoClip[];
  mediaBin: MediaAsset[];
  sharedColorPresets: SharedColorPreset[];
  onSelectClip: (clip: VideoClip) => void;
  onPatchColor: (clipId: string, patch: Partial<ClipColorGrade>) => void;
  onPatchClip: (clipId: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void;
  onResetAllGrade: (clipId: string) => void;
  onApplyLutPreset: (lut: ResolveLutPreset) => void;
  onApplySharedPreset: (presetId: string | null) => void;
  onChangePresetIntensity: (intensity: number) => void;
  onImportCubeFile: (file: File) => void;
  onToggleEffect: (effectId: VideoEffectId) => void;
  onHoverGradePreview: (grade: ClipColorGrade | null, label?: string | null) => void;
  onHoverEffectPreview: (effectId: VideoEffectId | null, label?: string | null) => void;
}

const LUT_FOLDERS: LutCategoryId[] = [
  'all',
  'Film Looks',
  'Cinema',
  'Log to Rec.709',
  'Vintage',
  'B&W',
  'Social/Pop',
  'My LUTs',
];

const COLOR_FX_IDS: VideoEffectId[] = [
  'glow-halation',
  'film-grain',
  'vignette',
  'chromatic-aberration',
  'sharpen',
  'letterbox-239',
];

const CURVE_TABS: { id: CurveChannelId; label: string; stroke: string }[] = [
  { id: 'yrgb', label: 'YRGB Master', stroke: '#38bdf8' },
  { id: 'hueVsHue', label: 'Hue vs Hue', stroke: '#f472b6' },
  { id: 'hueVsSat', label: 'Hue vs Sat', stroke: '#facc15' },
  { id: 'hueVsLum', label: 'Hue vs Lum', stroke: '#34d399' },
];

const MASK_SHAPES: { id: VideoMaskShape; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
];

function presetToFullGrade(preset: SharedColorPreset): ClipColorGrade {
  const patch = preset.cutGrade ?? {};
  return {
    ...structuredClone(DEFAULT_COLOR_GRADE),
    ...patch,
    lift: { ...DEFAULT_COLOR_GRADE.lift, ...(patch.lift ?? {}) },
    gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(patch.gamma ?? {}) },
    gain: { ...DEFAULT_COLOR_GRADE.gain, ...(patch.gain ?? {}) },
    offset: {
      ...(DEFAULT_COLOR_GRADE.offset ?? { r: 0, g: 0, b: 0, y: 0 }),
      ...(patch.offset ?? {}),
    },
  };
}

export default function ColorGradingView({
  viewerNode,
  scopeCanvasRef,
  videoRef,
  imageRef,
  scopeMode,
  onChangeScopeMode,
  splitWipeEnabled,
  splitWipePos,
  onToggleSplitWipe,
  onChangeSplitWipePos,
  gradingTargetV1,
  v1Clips = [],
  mediaBin = [],
  sharedColorPresets = [],
  onSelectClip,
  onPatchColor,
  onPatchClip,
  onResetAllGrade,
  onApplyLutPreset,
  onApplySharedPreset,
  onChangePresetIntensity,
  onImportCubeFile,
  onToggleEffect,
  onHoverGradePreview,
  onHoverEffectPreview,
}: ColorGradingViewProps) {
  const [lutFolder, setLutFolder] = useState<LutCategoryId>('all');
  const [deckTab, setDeckTab] = useState<ColorDeckTab>('primary');
  const [curveChannel, setCurveChannel] = useState<CurveChannelId>('yrgb');
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [lutThumbs, setLutThumbs] = useState<Record<string, string>>({});
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const curveSvgRef = useRef<SVGSVGElement | null>(null);

  const grade = gradingTargetV1?.color ?? DEFAULT_COLOR_GRADE;
  const curves = grade.curves ?? DEFAULT_COLOR_CURVES;
  const activeCurvePts = curves[curveChannel] ?? DEFAULT_COLOR_CURVES[curveChannel];
  const chroma = grade.chromaKey ?? DEFAULT_CHROMA_KEY;
  const qualifier: HslQualifierState = gradingTargetV1?.hslQualifier ?? DEFAULT_HSL_QUALIFIER;
  const nodes: ColorPipelineNode[] =
    (gradingTargetV1?.colorNodes ?? []).length > 0
      ? (gradingTargetV1?.colorNodes ?? [])
      : DEFAULT_COLOR_NODES;

  const customSharedLuts = useMemo(
    () => sharedColorPresets.filter((p) => !p.isBuiltIn),
    [sharedColorPresets],
  );

  const visibleCatalogLuts = useMemo(() => {
    if (lutFolder === 'My LUTs') return [];
    if (lutFolder === 'all') return RESOLVE_LUT_CATALOG;
    return RESOLVE_LUT_CATALOG.filter((l) => l.category === lutFolder);
  }, [lutFolder]);

  const activeEffectsIds = useMemo(
    () =>
      new Set(
        (gradingTargetV1?.effects ?? [])
          .filter((e) => e.enabled)
          .map((e) => e.id),
      ),
    [gradingTargetV1?.effects],
  );

  const colorFxCatalog = useMemo(
    () => RESOLVE_EFFECT_CATALOG.filter((fx) => COLOR_FX_IDS.includes(fx.id)),
    [],
  );

  const activeAsset = useMemo(
    () =>
      gradingTargetV1
        ? mediaBin.find((a) => a.id === gradingTargetV1.mediaId) ?? null
        : null,
    [gradingTargetV1, mediaBin],
  );
  const activeThumbUrl =
    gradingTargetV1?.kind === 'image'
      ? activeAsset?.url ?? null
      : activeAsset?.thumbnails?.[0] ?? null;

  // Render real visual graded thumbnails for all 18+ LUTs (uses decoded video frame, clip thumbnail, or scenic reference — never blank!)
  const activeClipKey = `${gradingTargetV1?.id ?? 'ref'}:${gradingTargetV1?.mediaId ?? 'none'}:${activeThumbUrl ?? 'scenic'}`;
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const renderAll = (fallbackImg?: HTMLImageElement | null) => {
      if (cancelled) return;
      const sourceEl =
        gradingTargetV1?.kind === 'image' ? imageRef.current : videoRef.current;
      const next: Record<string, string> = {};
      for (const lut of RESOLVE_LUT_CATALOG) {
        next[lut.id] = renderGradedThumbnailDataUrl(sourceEl, lut.grade, fallbackImg);
      }
      for (const custom of customSharedLuts) {
        next[custom.id] = renderGradedThumbnailDataUrl(
          sourceEl,
          presetToFullGrade(custom),
          fallbackImg,
        );
      }
      if (!cancelled) {
        setLutThumbs(next);
      }
    };

    let loadedImg: HTMLImageElement | null = null;
    if (activeThumbUrl) {
      const img = new Image();
      img.onload = () => {
        loadedImg = img;
        renderAll(img);
      };
      img.onerror = () => renderAll(null);
      img.src = activeThumbUrl;
      if (img.complete && img.naturalWidth > 0) loadedImg = img;
      rafId = window.requestAnimationFrame(() => renderAll(loadedImg));
    } else {
      rafId = window.requestAnimationFrame(() => renderAll(null));
    }

    const settleTimer = window.setTimeout(() => renderAll(loadedImg), 260);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
    };
  }, [activeClipKey, activeThumbUrl, gradingTargetV1?.kind, customSharedLuts, videoRef, imageRef]);

  const handleToggleNode = (nodeId: string) => {
    if (!gradingTargetV1) return;
    const nextNodes = nodes.map((n) =>
      n.id === nodeId ? { ...n, enabled: !n.enabled } : n,
    );
    onPatchClip(gradingTargetV1.id, { colorNodes: nextNodes }, true);
  };

  const handleAddSerialNode = () => {
    if (!gradingTargetV1) return;
    const nextIdx = nodes.length + 1;
    const num = String(nextIdx).padStart(2, '0');
    const nextNodes: ColorPipelineNode[] = [
      ...nodes,
      {
        id: `node-${Date.now()}`,
        index: nextIdx,
        label: `${num} Balance`,
        enabled: true,
        kind: 'primaries',
      },
    ];
    onPatchClip(gradingTargetV1.id, { colorNodes: nextNodes }, true);
  };

  const handlePatchQualifier = (patch: Partial<HslQualifierState>) => {
    if (!gradingTargetV1) return;
    onPatchClip(
      gradingTargetV1.id,
      { hslQualifier: { ...qualifier, ...patch } },
      false,
    );
  };

  const updateCurvePoint = (idx: number, clientX: number, clientY: number) => {
    if (!gradingTargetV1 || !curveSvgRef.current) return;
    const rect = curveSvgRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const nextPts: CurvePoint[] = activeCurvePts.map((pt, i) => {
      if (i !== idx) return pt;
      const lockX = idx === 0 ? 0 : idx === activeCurvePts.length - 1 ? 1 : nx;
      return { x: Number(lockX.toFixed(3)), y: Number(ny.toFixed(3)) };
    });
    onPatchColor(gradingTargetV1.id, {
      curves: {
        ...curves,
        [curveChannel]: nextPts,
      },
    });
  };

  const curvePathD = activeCurvePts
    .map((pt, i) => {
      const px = pt.x * 240;
      const py = (1 - pt.y) * 130;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="cut-color-resolve-page" id="cut-color-page">
      {/* ====================================================================
          TOP 3-COLUMN WORKSPACE: LUT Gallery | Program Viewer | Node Pipeline & Color FX
          ==================================================================== */}
      <div className="cut-color-resolve-top">
        {/* TOP-LEFT: CATEGORIZED LIVE LUT GALLERY */}
        <aside
          id="cut-lut-gallery"
          className="cut-lut-gallery-panel"
          aria-label="Categorized LUT Gallery"
          onMouseLeave={() => onHoverGradePreview(null, null)}
        >
          <input
            ref={cubeInputRef}
            type="file"
            accept=".cube"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportCubeFile(file);
              e.target.value = '';
            }}
          />

          <div className="cut-color-panel-head">
            <span className="cut-color-panel-title">
              <Layers size={12} color="#38bdf8" />
              <span>LUT Gallery</span>
            </span>
            <button
              id="color-import-cube-btn"
              type="button"
              className="cut-micro-btn active"
              onClick={() => cubeInputRef.current?.click()}
              title="Import custom 3D .cube LUT into My LUTs"
            >
              <Upload size={10} /> .cube
            </button>
          </div>

          {/* LUT Folder Tabs */}
          <div className="cut-lut-folder-strip" role="tablist" aria-label="LUT Folders">
            {LUT_FOLDERS.map((folder) => (
              <button
                key={folder}
                id={`color-lut-folder-${folder.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                type="button"
                role="tab"
                aria-selected={lutFolder === folder}
                className={`vn-subpill ${lutFolder === folder ? 'active' : ''}`}
                onClick={() => setLutFolder(folder)}
              >
                {folder === 'all' ? 'All (18)' : folder}
              </button>
            ))}
          </div>

          {/* Intensity Bar */}
          <div className="cut-lut-intensity-row">
            <span>Intensity</span>
            <input
              type="range"
              min={0}
              max={100}
              value={gradingTargetV1?.colorPresetIntensity ?? 100}
              disabled={!gradingTargetV1}
              onChange={(e) => onChangePresetIntensity(Number(e.target.value))}
              className="range-input"
              style={{ flex: 1 }}
            />
            <span className="mono">{gradingTargetV1?.colorPresetIntensity ?? 100}%</span>
          </div>

          {/* Live Graded Thumbnail Grid */}
          <div className="cut-lut-thumb-grid">
            {lutFolder === 'My LUTs' ? (
              <>
                {customSharedLuts.length === 0 ? (
                  <div className="cut-my-luts-empty">
                    <Upload size={18} color="#38bdf8" />
                    <div style={{ fontWeight: 650, fontSize: '0.74rem' }}>
                      Import .cube 3D LUTs
                    </div>
                    <div style={{ fontSize: '0.66rem', opacity: 0.72 }}>
                      Imported LUTs stay local and sync automatically with Gleedwave Photo.
                    </div>
                    <button
                      type="button"
                      className="cut-micro-btn active"
                      onClick={() => cubeInputRef.current?.click()}
                    >
                      <Upload size={10} /> Choose .cube File
                    </button>
                  </div>
                ) : (
                  customSharedLuts.map((preset) => {
                    const active = gradingTargetV1?.colorPresetId === preset.id;
                    const thumb = lutThumbs[preset.id];
                    return (
                      <button
                        key={preset.id}
                        id={`color-lut-card-${preset.id}`}
                        type="button"
                        className={`cut-lut-thumb-card ${active ? 'active' : ''}`}
                        onMouseEnter={() =>
                          onHoverGradePreview(presetToFullGrade(preset), preset.name)
                        }
                        onMouseLeave={() => onHoverGradePreview(null, null)}
                        onClick={() => onApplySharedPreset(preset.id)}
                        title={preset.description}
                      >
                        <div className="cut-lut-thumb-img-wrap">
                          {thumb && (
                            <img src={thumb} alt={preset.name} draggable={false} />
                          )}
                          {active && (
                            <span className="resolve-filter-check">
                              <Check size={9} />
                            </span>
                          )}
                        </div>
                        <span className="cut-lut-thumb-label">{preset.name}</span>
                      </button>
                    );
                  })
                )}
              </>
            ) : (
              visibleCatalogLuts.map((lut) => {
                const active = gradingTargetV1?.colorPresetId === lut.id;
                const thumb = lutThumbs[lut.id];
                return (
                  <button
                    key={lut.id}
                    id={`color-lut-card-${lut.id}`}
                    type="button"
                    className={`cut-lut-thumb-card ${active ? 'active' : ''}`}
                    onMouseEnter={() => onHoverGradePreview(lut.grade, lut.name)}
                    onMouseLeave={() => onHoverGradePreview(null, null)}
                    onClick={() => onApplyLutPreset(lut)}
                    title={`${lut.name} (${lut.category}) — ${lut.desc}`}
                  >
                    <div className="cut-lut-thumb-img-wrap">
                      {thumb ? (
                        <img src={thumb} alt={lut.name} draggable={false} />
                      ) : (
                        <div className="cut-lut-thumb-fallback" />
                      )}
                      {active && (
                        <span className="resolve-filter-check">
                          <Check size={9} />
                        </span>
                      )}
                    </div>
                    <span className="cut-lut-thumb-label">{lut.name}</span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* TOP-CENTER: PROGRAM VIEWER */}
        <div className="cut-color-viewer-center">{viewerNode}</div>

        {/* TOP-RIGHT: SERIAL NODE PIPELINE (01 -> 02 -> 03) + COLOR FX */}
        <aside
          id="cut-color-nodes-panel"
          className="cut-color-nodes-panel"
          aria-label="Serial Node Pipeline and Color FX"
          onMouseLeave={() => onHoverEffectPreview(null, null)}
        >
          <div className="cut-color-panel-head">
            <span className="cut-color-panel-title">
              <Sparkles size={12} color="#facc15" />
              <span>Node Pipeline</span>
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                id="color-add-node-btn"
                type="button"
                className="cut-micro-btn"
                disabled={!gradingTargetV1}
                onClick={handleAddSerialNode}
                title="Append a serial correction node"
              >
                <Plus size={10} /> Node
              </button>
              {gradingTargetV1 && (
                <button
                  id="color-reset-all-btn"
                  type="button"
                  className="cut-micro-btn"
                  onClick={() => onResetAllGrade(gradingTargetV1.id)}
                  title="Reset clip color grade"
                >
                  <RotateCcw size={10} /> Reset
                </button>
              )}
            </div>
          </div>

          {/* Serial Node Graph: IN -> 01 -> 02 -> 03 -> OUT */}
          <div className="cut-node-graph-stage" id="cut-serial-node-graph">
            <span className="cut-node-port mono">IN</span>
            <span className="cut-node-wire" />
            {nodes.map((node, idx) => (
              <div key={node.id} className="cut-node-chain-item">
                <button
                  id={`color-node-${node.id}`}
                  type="button"
                  className={`cut-serial-node ${node.enabled ? 'enabled' : 'bypassed'}`}
                  onClick={() => handleToggleNode(node.id)}
                  title={`Click to ${node.enabled ? 'bypass' : 'enable'} ${node.label}`}
                >
                  <span className="cut-serial-node-badge mono">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="cut-serial-node-name">
                    {node.label.replace(/^\d+\s+/, '')}
                  </span>
                  <span className="cut-serial-node-dot" />
                </button>
                <span className="cut-node-wire" />
              </div>
            ))}
            <span className="cut-node-port mono">OUT</span>
          </div>

          {/* Color FX Quick List */}
          <div className="cut-color-fx-section">
            <div className="vn-lib-section-label">
              <span>Color FX &amp; Finishing</span>
              <span className="mono">{colorFxCatalog.length}</span>
            </div>
            <div className="cut-color-fx-list">
              {colorFxCatalog.map((fx) => {
                const applied = activeEffectsIds.has(fx.id);
                return (
                  <button
                    key={fx.id}
                    id={`color-fx-${fx.id}`}
                    type="button"
                    className={`cut-color-fx-row ${applied ? 'active' : ''}`}
                    onMouseEnter={() => onHoverEffectPreview(fx.id, fx.label)}
                    onMouseLeave={() => onHoverEffectPreview(null, null)}
                    onClick={() => onToggleEffect(fx.id)}
                    title={`${fx.label} — ${fx.desc}`}
                  >
                    <span
                      className="cut-color-fx-swatch"
                      style={{ background: fx.swatch }}
                    />
                    <span className="cut-color-fx-label">{fx.label}</span>
                    <span className="cut-color-fx-state mono">
                      {applied ? 'ON' : '+'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* ====================================================================
          MIDDLE STRIP: HORIZONTAL CLIP THUMBNAIL STRIP
          ==================================================================== */}
      <div
        id="cut-color-clip-strip"
        className="cut-color-clip-strip"
        aria-label="Timeline Clips Filmstrip"
      >
        <span className="cut-clip-strip-cap mono">CLIPS ({v1Clips.length})</span>
        {v1Clips.length === 0 ? (
          <span className="cut-clip-strip-empty">
            No V1 clips yet — add a Sample Video on Media or Edit page to grade live.
          </span>
        ) : (
          <div className="cut-clip-strip-list">
            {v1Clips.map((clip, idx) => {
              const asset = mediaBin.find((a) => a.id === clip.mediaId);
              const thumb =
                clip.kind === 'image' ? asset?.url : asset?.thumbnails?.[0];
              const isSelected = gradingTargetV1?.id === clip.id;
              const isGraded =
                Boolean(clip.colorPresetId) ||
                clip.color.exposure !== 0 ||
                clip.color.contrast !== 100 ||
                clip.color.saturation !== 100 ||
                (clip.effects ?? []).some((e) => e.enabled);
              return (
                <button
                  key={clip.id}
                  id={`color-clip-thumb-${idx + 1}`}
                  type="button"
                  className={`cut-clip-strip-card ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectClip(clip)}
                  title={`${clip.name} (${fmtShortTime(clip.duration)})`}
                >
                  <div className="cut-clip-strip-thumb">
                    {thumb ? (
                      <img src={thumb} alt={clip.name} draggable={false} />
                    ) : (
                      <Film size={13} color="#64748b" />
                    )}
                    <span className="cut-clip-strip-idx mono">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    {isGraded && (
                      <span
                        className="cut-clip-graded-dot"
                        title="Color graded"
                      />
                    )}
                  </div>
                  <span className="cut-clip-strip-name">{clip.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ====================================================================
          BOTTOM DOCK: 4 PRIMARIES WHEELS + HSL QUALIFIER + CURVES + LIVE SCOPES
          ==================================================================== */}
      <div className="cut-color-resolve-dock">
        {/* Left/Center Grading Deck */}
        <div className="cut-color-deck-pro">
          <div
            className="cut-color-deck-tabs"
            role="tablist"
            aria-label="Color grading tools"
          >
            {(
              [
                ['primary', 'Primaries Wheels', Sparkles],
                ['qualifier', 'HSL Qualifier', SlidersHorizontal],
                ['curves', 'RGB & Hue Curves', Activity],
                ['chroma', 'Chroma & Masks', Wand2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                id={`color-deck-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={deckTab === id}
                className={`cut-color-deck-tab ${deckTab === id ? 'active' : ''}`}
                onClick={() => setDeckTab(id)}
              >
                <Icon size={12} />
                <span>{label}</span>
              </button>
            ))}

            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                id="color-split-wipe-btn"
                type="button"
                className={`cut-micro-btn ${splitWipeEnabled ? 'active' : ''}`}
                onClick={onToggleSplitWipe}
                title="Compare Before (Original) vs After (Graded) live"
              >
                <SplitSquareHorizontal size={11} /> Before / After
              </button>
              {splitWipeEnabled && (
                <input
                  id="color-split-wipe-slider"
                  type="range"
                  min={5}
                  max={95}
                  value={splitWipePos}
                  onChange={(e) => onChangeSplitWipePos(Number(e.target.value))}
                  className="range-input"
                  style={{ width: 80 }}
                  aria-label="Before and after split wipe position"
                />
              )}
            </div>
          </div>

          {/* 1. PRIMARIES: 4 Color Wheels (Lift / Gamma / Gain / Offset) + Sliders */}
          {deckTab === 'primary' && (
            <div className="cut-color-primary-grid resolve-compact">
              <div className="cut-wheels-row four-wheels">
                <ColorWheel
                  id="wheel-lift"
                  label="Lift"
                  value={grade.lift ?? DEFAULT_COLOR_WHEEL}
                  onChange={(lift) =>
                    gradingTargetV1 && onPatchColor(gradingTargetV1.id, { lift })
                  }
                />
                <ColorWheel
                  id="wheel-gamma"
                  label="Gamma"
                  value={grade.gamma ?? DEFAULT_COLOR_WHEEL}
                  onChange={(gamma) =>
                    gradingTargetV1 && onPatchColor(gradingTargetV1.id, { gamma })
                  }
                />
                <ColorWheel
                  id="wheel-gain"
                  label="Gain"
                  value={grade.gain ?? DEFAULT_COLOR_WHEEL}
                  onChange={(gain) =>
                    gradingTargetV1 && onPatchColor(gradingTargetV1.id, { gain })
                  }
                />
                <ColorWheel
                  id="wheel-offset"
                  label="Offset"
                  value={grade.offset ?? DEFAULT_COLOR_WHEEL}
                  onChange={(offset) =>
                    gradingTargetV1 && onPatchColor(gradingTargetV1.id, { offset })
                  }
                />
              </div>

              <div className="cut-primary-sliders pro-15">
                {(
                  [
                    ['exposure', 'Exposure', -2, 2, 0.05, 'EV'],
                    ['contrast', 'Contrast', 50, 160, 1, '%'],
                    ['pivot', 'Pivot', 15, 85, 1, '%'],
                    ['highlights', 'Highlights', -100, 100, 1, ''],
                    ['shadows', 'Shadows', -100, 100, 1, ''],
                    ['whites', 'Whites', -100, 100, 1, ''],
                    ['blacks', 'Blacks', -100, 100, 1, ''],
                    ['temperature', 'Temp', -100, 100, 1, ''],
                    ['tint', 'Tint', -100, 100, 1, ''],
                    ['saturation', 'Saturation', 0, 200, 1, '%'],
                    ['vibrance', 'Vibrance', -100, 100, 1, ''],
                    ['clarity', 'Clarity', -100, 100, 1, ''],
                    ['sharpen', 'Sharpen', 0, 100, 1, ''],
                    ['vignette', 'Vignette', 0, 100, 1, '%'],
                    ['grain', 'Film Grain', 0, 100, 1, '%'],
                  ] as const
                ).map(([field, label, min, max, step, unit]) => {
                  const rawVal = grade[field];
                  const fallbackVal = DEFAULT_COLOR_GRADE[field] ?? 0;
                  const val = typeof rawVal === 'number' ? rawVal : fallbackVal;
                  return (
                    <label key={field} className="control-row">
                      <span className="control-label-row">
                        <span>{label}</span>
                        <span className="mono">
                          {field === 'exposure' ? val.toFixed(2) : val}
                          {unit}
                        </span>
                      </span>
                      <input
                        id={`color-slider-${field}`}
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={val}
                        disabled={!gradingTargetV1}
                        onChange={(e) =>
                          gradingTargetV1 &&
                          onPatchColor(gradingTargetV1.id, {
                            [field]: Number(e.target.value),
                          })
                        }
                        className="range-input"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. HSL QUALIFIER */}
          {deckTab === 'qualifier' && (
            <div className="cut-hsl-qualifier-panel" id="color-hsl-qualifier-panel">
              <div className="cut-hsl-top-bar">
                <button
                  id="color-hsl-enable-btn"
                  type="button"
                  className={`cut-micro-btn ${qualifier.enabled ? 'active' : ''}`}
                  disabled={!gradingTargetV1}
                  onClick={() =>
                    handlePatchQualifier({ enabled: !qualifier.enabled })
                  }
                >
                  {qualifier.enabled ? 'Qualifier Active' : 'Enable HSL Qualifier'}
                </button>
                <button
                  id="color-hsl-highlight-btn"
                  type="button"
                  className={`cut-micro-btn ${qualifier.highlightMask ? 'active' : ''}`}
                  disabled={!gradingTargetV1 || !qualifier.enabled}
                  onClick={() =>
                    handlePatchQualifier({
                      highlightMask: !qualifier.highlightMask,
                    })
                  }
                  title="Preview isolated matte selection"
                >
                  <Eye size={11} /> Highlight Matte
                </button>
                <button
                  type="button"
                  className="cut-micro-btn"
                  disabled={!gradingTargetV1}
                  onClick={() => handlePatchQualifier({ ...DEFAULT_HSL_QUALIFIER })}
                >
                  <RotateCcw size={10} /> Reset
                </button>
              </div>

              <div className="cut-hsl-grid">
                <label className="control-row">
                  <span className="control-label-row">
                    <span>Hue Center</span>
                    <span className="mono">{qualifier.hueCenter}°</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={qualifier.hueCenter}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        hueCenter: Number(e.target.value),
                      })
                    }
                    className="range-input cut-hue-slider"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Hue Width</span>
                    <span className="mono">±{qualifier.hueWidth}°</span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={120}
                    value={qualifier.hueWidth}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        hueWidth: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Sat Range</span>
                    <span className="mono">
                      {qualifier.satMin}%–{qualifier.satMax}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={qualifier.satMin}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        satMin: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Lum Range</span>
                    <span className="mono">
                      {qualifier.lumMin}%–{qualifier.lumMax}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={qualifier.lumMin}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        lumMin: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Qualified Hue Shift</span>
                    <span className="mono">{qualifier.hueShift}°</span>
                  </span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={qualifier.hueShift}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        hueShift: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Qualified Sat Boost</span>
                    <span className="mono">{qualifier.satBoost}%</span>
                  </span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={qualifier.satBoost}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        satBoost: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Qualified Lum Shift</span>
                    <span className="mono">{qualifier.lumShift}</span>
                  </span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={qualifier.lumShift}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        lumShift: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>

                <label className="control-row">
                  <span className="control-label-row">
                    <span>Matte Softness</span>
                    <span className="mono">{qualifier.softness}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={qualifier.softness}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      handlePatchQualifier({
                        enabled: true,
                        softness: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 3. RGB & HUE CURVES */}
          {deckTab === 'curves' && (
            <div className="cut-curves-panel">
              <div className="cut-curves-sidebar">
                {CURVE_TABS.map((ct) => (
                  <button
                    key={ct.id}
                    id={`color-curve-tab-${ct.id}`}
                    type="button"
                    className={`cut-micro-btn ${curveChannel === ct.id ? 'active' : ''}`}
                    onClick={() => setCurveChannel(ct.id)}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 99,
                        background: ct.stroke,
                        display: 'inline-block',
                      }}
                    />
                    {ct.label}
                  </button>
                ))}
                {gradingTargetV1 && (
                  <button
                    id="color-curve-reset-btn"
                    type="button"
                    className="cut-micro-btn"
                    onClick={() =>
                      onPatchColor(gradingTargetV1.id, {
                        curves: {
                          ...curves,
                          [curveChannel]: DEFAULT_COLOR_CURVES[curveChannel].map(
                            (p) => ({ ...p }),
                          ),
                        },
                      })
                    }
                  >
                    <RotateCcw size={11} /> Reset Curve
                  </button>
                )}
              </div>

              <div className="cut-curve-svg-wrap">
                <svg
                  ref={curveSvgRef}
                  viewBox="0 0 240 130"
                  className="cut-curve-svg"
                  onPointerMove={(e) => {
                    if (draggingIdx !== null) {
                      updateCurvePoint(draggingIdx, e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={() => setDraggingIdx(null)}
                  onPointerLeave={() => setDraggingIdx(null)}
                >
                  {[0.25, 0.5, 0.75].map((f) => (
                    <g key={f}>
                      <line
                        x1={f * 240}
                        y1={0}
                        x2={f * 240}
                        y2={130}
                        stroke="rgba(148,163,184,0.18)"
                        strokeWidth="1"
                      />
                      <line
                        x1={0}
                        y1={f * 130}
                        x2={240}
                        y2={f * 130}
                        stroke="rgba(148,163,184,0.18)"
                        strokeWidth="1"
                      />
                    </g>
                  ))}
                  {curveChannel === 'yrgb' ? (
                    <line
                      x1={0}
                      y1={130}
                      x2={240}
                      y2={0}
                      stroke="rgba(148,163,184,0.3)"
                      strokeDasharray="3 3"
                    />
                  ) : (
                    <line
                      x1={0}
                      y1={65}
                      x2={240}
                      y2={65}
                      stroke="rgba(148,163,184,0.3)"
                      strokeDasharray="3 3"
                    />
                  )}
                  <path
                    d={curvePathD}
                    fill="none"
                    stroke={
                      CURVE_TABS.find((t) => t.id === curveChannel)?.stroke ??
                      '#38bdf8'
                    }
                    strokeWidth="2.2"
                  />
                  {activeCurvePts.map((pt, idx) => (
                    <circle
                      key={idx}
                      cx={pt.x * 240}
                      cy={(1 - pt.y) * 130}
                      r={6}
                      fill="#0f172a"
                      stroke={
                        CURVE_TABS.find((t) => t.id === curveChannel)?.stroke ??
                        '#38bdf8'
                      }
                      strokeWidth="2"
                      style={{ cursor: 'ns-resize' }}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDraggingIdx(idx);
                      }}
                    />
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* 4. CHROMA KEY & MASKS */}
          {deckTab === 'chroma' && (
            <div className="cut-chroma-masks-grid">
              <div className="cut-chroma-box">
                <div className="cut-chroma-box-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Pipette size={12} color="#22c55e" /> Chroma Key
                  </span>
                  <button
                    id="color-chroma-enable-btn"
                    type="button"
                    className={`cut-micro-btn ${chroma.enabled ? 'active' : ''}`}
                    disabled={!gradingTargetV1}
                    onClick={() =>
                      gradingTargetV1 &&
                      onPatchColor(gradingTargetV1.id, {
                        chromaKey: { ...chroma, enabled: !chroma.enabled },
                      })
                    }
                  >
                    {chroma.enabled ? 'Enabled' : 'Enable Key'}
                  </button>
                </div>

                <div className="cut-chroma-controls">
                  <label className="cut-chroma-color-row">
                    <span>Key Color</span>
                    <input
                      type="color"
                      value={chroma.color}
                      disabled={!gradingTargetV1}
                      onChange={(e) =>
                        gradingTargetV1 &&
                        onPatchColor(gradingTargetV1.id, {
                          chromaKey: { ...chroma, enabled: true, color: e.target.value },
                        })
                      }
                    />
                    <span className="mono">{chroma.color.toUpperCase()}</span>
                  </label>
                  <label className="control-row">
                    <span className="control-label-row">
                      <span>Threshold</span>
                      <span className="mono">{chroma.threshold}%</span>
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      value={chroma.threshold}
                      disabled={!gradingTargetV1}
                      onChange={(e) =>
                        gradingTargetV1 &&
                        onPatchColor(gradingTargetV1.id, {
                          chromaKey: {
                            ...chroma,
                            enabled: true,
                            threshold: Number(e.target.value),
                          },
                        })
                      }
                      className="range-input"
                    />
                  </label>
                  <label className="control-row">
                    <span className="control-label-row">
                      <span>Edge Feather</span>
                      <span className="mono">{chroma.feather}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={chroma.feather}
                      disabled={!gradingTargetV1}
                      onChange={(e) =>
                        gradingTargetV1 &&
                        onPatchColor(gradingTargetV1.id, {
                          chromaKey: {
                            ...chroma,
                            enabled: true,
                            feather: Number(e.target.value),
                          },
                        })
                      }
                      className="range-input"
                    />
                  </label>
                </div>
              </div>

              <div className="cut-chroma-box">
                <div className="cut-chroma-box-head">
                  <span>Opacity Mask</span>
                  <button
                    id="color-mask-invert-btn"
                    type="button"
                    className={`cut-micro-btn ${gradingTargetV1?.maskInvert ? 'active' : ''}`}
                    disabled={!gradingTargetV1}
                    onClick={() =>
                      gradingTargetV1 &&
                      onPatchClip(
                        gradingTargetV1.id,
                        { maskInvert: !gradingTargetV1.maskInvert },
                        true,
                      )
                    }
                  >
                    {gradingTargetV1?.maskInvert ? 'Inverted' : 'Invert'}
                  </button>
                </div>
                <div className="cut-mask-shape-pills">
                  {MASK_SHAPES.map((ms) => (
                    <button
                      key={ms.id}
                      id={`color-mask-shape-${ms.id}`}
                      type="button"
                      className={`cut-micro-btn ${(gradingTargetV1?.maskShape ?? 'none') === ms.id ? 'active' : ''}`}
                      disabled={!gradingTargetV1}
                      onClick={() =>
                        gradingTargetV1 &&
                        onPatchClip(gradingTargetV1.id, { maskShape: ms.id }, true)
                      }
                    >
                      {ms.label}
                    </button>
                  ))}
                </div>
                <label className="control-row" style={{ marginTop: 6 }}>
                  <span className="control-label-row">
                    <span>Mask Feather</span>
                    <span className="mono">{gradingTargetV1?.maskFeather ?? 12}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={gradingTargetV1?.maskFeather ?? 12}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchClip(gradingTargetV1.id, {
                        maskFeather: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Bottom-Right: Live Video Scopes (Vectorscope, Waveform, Histogram, RGB Parade) */}
        <aside
          id="cut-color-scopes-dock"
          className="cut-scopes-dock-panel"
          aria-label="Live Video Scopes"
        >
          <div className="cut-color-panel-head">
            <span className="cut-color-panel-title">
              <Activity size={12} color="#38bdf8" />
              <span>Scopes</span>
            </span>
            <div style={{ display: 'flex', gap: 3 }}>
              {(
                [
                  ['vectorscope', 'Vector'],
                  ['waveform', 'Wave'],
                  ['histogram', 'Hist'],
                  ['parade', 'Parade'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`scope-mode-${id}`}
                  type="button"
                  className={`cut-micro-btn ${scopeMode === id ? 'active' : ''}`}
                  onClick={() => onChangeScopeMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="cut-scope-canvas-wrap dock">
            <canvas
              ref={scopeCanvasRef}
              width={296}
              height={162}
              className="cut-scope-canvas"
              aria-label={`Live ${scopeMode} video scope`}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
