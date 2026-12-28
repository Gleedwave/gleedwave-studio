import React, { useRef, useState } from 'react';
import {
  CloudSun,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Image as ImageIcon,
  Paintbrush,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Waves,
} from 'lucide-react';
import {
  SKY_PRESETS,
  type SkyPreset,
} from '../../utils/photoAiSegmentation';
import { PHOTO_STARTER_LIBRARY } from '../../photo/photoLibrary';
import type {
  BackgroundGradientConfig,
  ImageLayer,
  LayerMaskData,
  RetouchBrushSettings,
  RetouchTool,
  SkyLayerConfig,
} from './types';

export interface AiMaskSkyControlsProps {
  targetImageLayer: ImageLayer | null;
  skyLayer: ImageLayer | null;
  activeTool: RetouchTool;
  brushSettings: RetouchBrushSettings;
  bgRemovalStatus: string | null;
  skyReplaceStatus: string | null;
  activeAiBackend: string | null;
  transparentBackground: boolean;
  backgroundColor: string;
  backgroundGradient: BackgroundGradientConfig;
  onRemoveBackground: () => void;
  onReplaceSky: (preset?: SkyPreset) => void;
  onUpdateMask: (layerId: string, patch: Partial<LayerMaskData>, recordHistory?: boolean) => void;
  onRemoveMask: (layerId: string) => void;
  onSelectMaskTool: (tool: 'layer-mask-brush' | 'layer-mask-eraser' | 'select') => void;
  onBrushSettingsChange: (patch: Partial<RetouchBrushSettings>) => void;
  onReplaceBackdrop: (
    mode: 'transparent' | 'solid' | 'gradient' | 'stock',
    payload?: { color?: string; color1?: string; color2?: string; stockUrl?: string; stockTitle?: string },
  ) => void;
  onSelectSkyPreset: (preset: SkyPreset) => void;
  onUploadCustomSky: (file: File) => void;
  onPickR2SkyPhoto: (url: string, title: string) => void;
  onUpdateSkyConfig: (patch: Partial<SkyLayerConfig>, recordHistory?: boolean) => void;
  onRemoveSkyLayer: () => void;
}

const SOLID_BACKDROP_SWATCHES = [
  '#ffffff',
  '#0f172a',
  '#e2e8f0',
  '#fef3c7',
  '#dbeafe',
  '#fce7f3',
  '#dcfce7',
  '#1e1b4b',
];

const GRADIENT_BACKDROP_PRESETS = [
  { label: 'Studio Dark', c1: '#0f172a', c2: '#334155' },
  { label: 'Ocean', c1: '#0284c7', c2: '#38bdf8' },
  { label: 'Sunset', c1: '#f97316', c2: '#ec4899' },
  { label: 'Mint', c1: '#0d9488', c2: '#6ee7b7' },
];

const R2_BACKDROP_PICKS = PHOTO_STARTER_LIBRARY.filter(
  (p) =>
    p.category === 'Abstract & Texture' ||
    p.category === 'Product & Studio' ||
    p.category === 'Landscape',
).slice(0, 8);

const R2_SKY_PICKS = PHOTO_STARTER_LIBRARY.filter(
  (p) => p.category === 'Landscape' || p.category === 'Nature & Wildlife' || p.category === 'Abstract & Texture',
).slice(0, 6);

export const AiMaskSkyControls: React.FC<AiMaskSkyControlsProps> = ({
  targetImageLayer,
  skyLayer,
  activeTool,
  brushSettings,
  bgRemovalStatus,
  skyReplaceStatus,
  activeAiBackend,
  transparentBackground,
  backgroundColor,
  backgroundGradient,
  onRemoveBackground,
  onReplaceSky,
  onUpdateMask,
  onRemoveMask,
  onSelectMaskTool,
  onBrushSettingsChange,
  onReplaceBackdrop,
  onSelectSkyPreset,
  onUploadCustomSky,
  onPickR2SkyPhoto,
  onUpdateSkyConfig,
  onRemoveSkyLayer,
}) => {
  const [backdropTab, setBackdropTab] = useState<'transparent' | 'solid' | 'gradient' | 'stock'>(
    transparentBackground ? 'transparent' : backgroundGradient.enabled ? 'gradient' : 'solid',
  );
  const [showR2SkyPicker, setShowR2SkyPicker] = useState(false);
  const customSkyInputRef = useRef<HTMLInputElement | null>(null);

  const mask = targetImageLayer?.mask ?? null;
  const hasCutoutMask = Boolean(mask?.maskDataUrl);
  const skyCfg = skyLayer?.skyConfig ?? null;

  return (
    <div className="photo-ai-tools-stack">
      {/* ============================================================ */}
      {/* 1. AI BACKGROUND REMOVE (BiRefNet-lite 1024 + MODNet)        */}
      {/* ============================================================ */}
      <div className="photo-drawer-section" data-testid="photo-bg-remove-section">
        <div className="photo-section-head-row">
          <span className="photo-section-label">AI Background Remove</span>
          {activeAiBackend && (
            <span className="photo-ai-backend-badge" data-testid="photo-ai-backend-badge">
              {activeAiBackend}
            </span>
          )}
        </div>

        <button
          id="photo-remove-bg-btn"
          type="button"
          className="photo-prop-btn primary full"
          disabled={!targetImageLayer || Boolean(bgRemovalStatus) || Boolean(skyReplaceStatus)}
          onClick={onRemoveBackground}
        >
          <Scissors size={14} />{' '}
          {bgRemovalStatus ? bgRemovalStatus : hasCutoutMask ? 'Re-run Background Remove' : 'Remove Background'}
        </button>

        <p className="photo-mask-hint" style={{ marginTop: 6 }}>
          Non-destructive 8-bit soft alpha Layer Mask (BiRefNet-lite WebGPU / MODNet WASM).
        </p>

        {targetImageLayer && hasCutoutMask && mask && (
          <div className="photo-mask-refine-card" data-testid="photo-bg-mask-controls">
            <div className="photo-section-head-row" style={{ marginBottom: 6 }}>
              <span className="photo-mini-label">
                Layer Mask {mask.modelId ? `· ${mask.modelId.includes('birefnet') ? 'BiRefNet' : 'MODNet'}` : ''}
              </span>
              <div className="photo-inline-btns">
                <button
                  id="photo-mask-toggle-btn"
                  type="button"
                  className={`photo-icon-mini ${!mask.enabled ? 'active' : ''}`}
                  title={mask.enabled ? 'Disable mask (preview original)' : 'Enable mask'}
                  onClick={() => onUpdateMask(targetImageLayer.id, { enabled: !mask.enabled }, true)}
                >
                  {mask.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
                <button
                  id="photo-mask-invert-btn"
                  type="button"
                  className={`photo-icon-mini ${mask.inverted ? 'active' : ''}`}
                  title="Invert layer mask"
                  onClick={() => onUpdateMask(targetImageLayer.id, { inverted: !mask.inverted }, true)}
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  id="photo-mask-remove-btn"
                  type="button"
                  className="photo-icon-mini danger"
                  title="Remove layer mask (restore full photo)"
                  onClick={() => onRemoveMask(targetImageLayer.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {/* Edge Polish Sliders */}
            <label className="photo-slider-row">
              <span>Feather</span>
              <input
                id="photo-mask-feather-slider"
                type="range"
                min={0}
                max={30}
                step={0.5}
                value={mask.feather ?? 0}
                onChange={(e) =>
                  onUpdateMask(targetImageLayer.id, { feather: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateMask(targetImageLayer.id, {}, true)}
              />
              <span className="mono">{(mask.feather ?? 0).toFixed(1)}px</span>
            </label>

            <label className="photo-slider-row">
              <span>Edge Shift</span>
              <input
                id="photo-mask-edge-shift-slider"
                type="range"
                min={-20}
                max={20}
                step={1}
                value={mask.edgeShift ?? 0}
                onChange={(e) =>
                  onUpdateMask(targetImageLayer.id, { edgeShift: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateMask(targetImageLayer.id, {}, true)}
              />
              <span className="mono">{(mask.edgeShift ?? 0) > 0 ? `+${mask.edgeShift}` : (mask.edgeShift ?? 0)}</span>
            </label>

            <label className="photo-slider-row">
              <span>Smooth</span>
              <input
                id="photo-mask-smooth-slider"
                type="range"
                min={0}
                max={20}
                step={1}
                value={mask.smooth ?? 0}
                onChange={(e) =>
                  onUpdateMask(targetImageLayer.id, { smooth: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateMask(targetImageLayer.id, {}, true)}
              />
              <span className="mono">{mask.smooth ?? 0}</span>
            </label>

            <label className="photo-slider-row">
              <span>Decontaminate Fringe</span>
              <input
                id="photo-mask-decontaminate-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={mask.decontaminate ?? 0}
                onChange={(e) =>
                  onUpdateMask(targetImageLayer.id, { decontaminate: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateMask(targetImageLayer.id, {}, true)}
              />
              <span className="mono">{mask.decontaminate ?? 0}%</span>
            </label>

            {/* Brush / Erase Mask Refinement */}
            <div className="photo-mask-brush-bar">
              <button
                id="photo-mask-brush-btn"
                type="button"
                className={`photo-prop-btn ${activeTool === 'layer-mask-brush' ? 'primary' : ''}`}
                onClick={() =>
                  onSelectMaskTool(activeTool === 'layer-mask-brush' ? 'select' : 'layer-mask-brush')
                }
              >
                <Paintbrush size={12} /> Brush (Restore)
              </button>
              <button
                id="photo-mask-erase-btn"
                type="button"
                className={`photo-prop-btn ${activeTool === 'layer-mask-eraser' ? 'primary' : ''}`}
                onClick={() =>
                  onSelectMaskTool(activeTool === 'layer-mask-eraser' ? 'select' : 'layer-mask-eraser')
                }
              >
                <Eraser size={12} /> Erase (Hide)
              </button>
            </div>

            {(activeTool === 'layer-mask-brush' || activeTool === 'layer-mask-eraser') && (
              <label className="photo-slider-row" style={{ marginTop: 6 }}>
                <span>Brush Size</span>
                <input
                  type="range"
                  min={6}
                  max={160}
                  value={brushSettings.size}
                  onChange={(e) => onBrushSettingsChange({ size: Number(e.target.value) })}
                />
                <span className="mono">{brushSettings.size}px</span>
              </label>
            )}

            {/* One-Click Replace Backdrop */}
            <div className="photo-backdrop-box">
              <div className="photo-mini-label" style={{ marginBottom: 6 }}>
                Replace Backdrop
              </div>
              <div className="photo-seg-4">
                <button
                  type="button"
                  className={backdropTab === 'transparent' ? 'active' : ''}
                  onClick={() => {
                    setBackdropTab('transparent');
                    onReplaceBackdrop('transparent');
                  }}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className={backdropTab === 'solid' ? 'active' : ''}
                  onClick={() => {
                    setBackdropTab('solid');
                    onReplaceBackdrop('solid', { color: backgroundColor || '#ffffff' });
                  }}
                >
                  Solid
                </button>
                <button
                  type="button"
                  className={backdropTab === 'gradient' ? 'active' : ''}
                  onClick={() => {
                    setBackdropTab('gradient');
                    onReplaceBackdrop('gradient', {
                      color1: backgroundGradient.color1,
                      color2: backgroundGradient.color2,
                    });
                  }}
                >
                  Gradient
                </button>
                <button
                  type="button"
                  className={backdropTab === 'stock' ? 'active' : ''}
                  onClick={() => setBackdropTab('stock')}
                >
                  R2 Photo
                </button>
              </div>

              {backdropTab === 'solid' && (
                <div className="photo-swatch-strip">
                  {SOLID_BACKDROP_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`photo-swatch-dot ${backgroundColor === hex && !transparentBackground ? 'active' : ''}`}
                      style={{ background: hex }}
                      title={hex}
                      onClick={() => onReplaceBackdrop('solid', { color: hex })}
                    />
                  ))}
                  <input
                    type="color"
                    className="photo-swatch-picker"
                    value={backgroundColor}
                    onChange={(e) => onReplaceBackdrop('solid', { color: e.target.value })}
                    aria-label="Custom backdrop color"
                  />
                </div>
              )}

              {backdropTab === 'gradient' && (
                <div className="photo-grad-strip">
                  {GRADIENT_BACKDROP_PRESETS.map((g) => (
                    <button
                      key={g.label}
                      type="button"
                      className="photo-grad-chip"
                      style={{ background: `linear-gradient(135deg, ${g.c1}, ${g.c2})` }}
                      title={g.label}
                      onClick={() => onReplaceBackdrop('gradient', { color1: g.c1, color2: g.c2 })}
                    >
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {backdropTab === 'stock' && (
                <div className="photo-r2-backdrop-grid">
                  {R2_BACKDROP_PICKS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="photo-r2-mini-thumb"
                      title={`Use "${item.title}" as backdrop`}
                      onClick={() =>
                        onReplaceBackdrop('stock', {
                          stockUrl: item.fullUrl,
                          stockTitle: item.title,
                        })
                      }
                    >
                      <img src={item.thumbUrl} alt={item.title} crossOrigin="anonymous" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* 2. AI SKY REPLACE (SegFormer-B0 ADE20K + Relighting)         */}
      {/* ============================================================ */}
      <div className="photo-drawer-section" data-testid="photo-sky-replace-section">
        <div className="photo-section-head-row">
          <span className="photo-section-label">AI Sky Replace</span>
          {skyLayer && (
            <button
              id="photo-sky-remove-btn"
              type="button"
              className="photo-icon-mini danger"
              title="Remove Sky layer"
              onClick={onRemoveSkyLayer}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>

        <button
          id="photo-sky-replace-btn"
          type="button"
          className="photo-prop-btn primary full"
          disabled={!targetImageLayer || Boolean(skyReplaceStatus) || Boolean(bgRemovalStatus)}
          onClick={() => onReplaceSky()}
        >
          <CloudSun size={14} />{' '}
          {skyReplaceStatus ? skyReplaceStatus : skyLayer ? 'Re-segment Sky' : 'Replace Sky (AI)'}
        </button>

        {/* Built-in High-Res Sky Presets */}
        <div className="photo-sky-preset-grid" data-testid="photo-sky-presets">
          {SKY_PRESETS.map((preset) => {
            const isActive = skyCfg?.presetId === preset.id;
            return (
              <button
                key={preset.id}
                id={`photo-sky-preset-${preset.id}`}
                type="button"
                className={`photo-sky-preset-tile ${isActive ? 'active' : ''}`}
                disabled={!targetImageLayer || Boolean(skyReplaceStatus)}
                onClick={() => {
                  if (skyLayer) {
                    onSelectSkyPreset(preset);
                  } else {
                    onReplaceSky(preset);
                  }
                }}
              >
                <span
                  className="photo-sky-preset-swatch"
                  style={{ background: preset.swatchGradient }}
                />
                <span className="photo-sky-preset-name">{preset.name}</span>
              </button>
            );
          })}
        </div>

        <div className="photo-mask-brush-bar" style={{ marginTop: 6 }}>
          <button
            type="button"
            className="photo-prop-btn"
            disabled={!targetImageLayer}
            onClick={() => customSkyInputRef.current?.click()}
          >
            <Upload size={12} /> Custom Sky
          </button>
          <button
            type="button"
            className={`photo-prop-btn ${showR2SkyPicker ? 'primary' : ''}`}
            disabled={!targetImageLayer}
            onClick={() => setShowR2SkyPicker((v) => !v)}
          >
            <ImageIcon size={12} /> R2 Stock
          </button>
          <input
            ref={customSkyInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadCustomSky(f);
              e.target.value = '';
            }}
          />
        </div>

        {showR2SkyPicker && (
          <div className="photo-r2-backdrop-grid" style={{ marginTop: 6 }}>
            {R2_SKY_PICKS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="photo-r2-mini-thumb"
                title={`Use "${item.title}" as sky`}
                onClick={() => {
                  onPickR2SkyPhoto(item.fullUrl, item.title);
                  setShowR2SkyPicker(false);
                }}
              >
                <img src={item.thumbUrl} alt={item.title} crossOrigin="anonymous" loading="lazy" />
              </button>
            ))}
          </div>
        )}

        {/* Pro Sky Blending & Foreground Match Relighting Controls */}
        {skyLayer && skyCfg && (
          <div className="photo-mask-refine-card" data-testid="photo-sky-controls">
            <div className="photo-mini-label" style={{ marginBottom: 6 }}>
              Sky Edge &amp; Transform
            </div>

            <label className="photo-slider-row">
              <span>Shift Edge</span>
              <input
                id="photo-sky-shift-edge"
                type="range"
                min={-20}
                max={20}
                step={1}
                value={skyCfg.shiftEdge}
                onChange={(e) => onUpdateSkyConfig({ shiftEdge: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.shiftEdge}</span>
            </label>

            <label className="photo-slider-row">
              <span>Fade Edge</span>
              <input
                id="photo-sky-fade-edge"
                type="range"
                min={0}
                max={100}
                step={1}
                value={skyCfg.fadeEdge}
                onChange={(e) => onUpdateSkyConfig({ fadeEdge: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.fadeEdge}%</span>
            </label>

            <label className="photo-slider-row">
              <span>Sky Brightness</span>
              <input
                id="photo-sky-brightness"
                type="range"
                min={-100}
                max={100}
                step={1}
                value={skyCfg.brightness}
                onChange={(e) => onUpdateSkyConfig({ brightness: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.brightness}</span>
            </label>

            <label className="photo-slider-row">
              <span>Sky Temp</span>
              <input
                id="photo-sky-temperature"
                type="range"
                min={-100}
                max={100}
                step={1}
                value={skyCfg.temperature}
                onChange={(e) => onUpdateSkyConfig({ temperature: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.temperature}</span>
            </label>

            <label className="photo-slider-row">
              <span>Sky Scale</span>
              <input
                id="photo-sky-scale"
                type="range"
                min={100}
                max={200}
                step={1}
                value={skyCfg.skyScale}
                onChange={(e) => onUpdateSkyConfig({ skyScale: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.skyScale}%</span>
            </label>

            <label className="photo-slider-row">
              <span>Horizon Pos</span>
              <input
                id="photo-sky-horizon"
                type="range"
                min={-50}
                max={50}
                step={1}
                value={skyCfg.horizonPosition}
                onChange={(e) => onUpdateSkyConfig({ horizonPosition: Number(e.target.value) }, false)}
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.horizonPosition}%</span>
            </label>

            <div className="photo-mask-brush-bar" style={{ marginTop: 4, marginBottom: 8 }}>
              <button
                id="photo-sky-flip"
                type="button"
                className={`photo-prop-btn ${skyCfg.flipHorizontal ? 'primary' : ''}`}
                onClick={() => onUpdateSkyConfig({ flipHorizontal: !skyCfg.flipHorizontal }, true)}
              >
                <FlipHorizontal2 size={12} /> Flip Sky
              </button>
              <button
                id="photo-sky-water-reflection"
                type="button"
                className={`photo-prop-btn ${skyCfg.waterReflection ? 'primary' : ''}`}
                onClick={() => onUpdateSkyConfig({ waterReflection: !skyCfg.waterReflection }, true)}
              >
                <Waves size={12} /> Reflection
              </button>
            </div>

            {skyCfg.waterReflection && (
              <label className="photo-slider-row">
                <span>Refl. Opacity</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={skyCfg.reflectionOpacity}
                  onChange={(e) =>
                    onUpdateSkyConfig({ reflectionOpacity: Number(e.target.value) }, false)
                  }
                  onMouseUp={() => onUpdateSkyConfig({}, true)}
                />
                <span className="mono">{skyCfg.reflectionOpacity}%</span>
              </label>
            )}

            {/* Foreground Match Relighting */}
            <div className="photo-mini-label" style={{ marginTop: 8, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Sparkles size={11} /> Foreground Match
            </div>

            <label className="photo-slider-row">
              <span>Lighting</span>
              <input
                id="photo-sky-fg-lighting"
                type="range"
                min={0}
                max={100}
                step={1}
                value={skyCfg.foregroundLighting}
                onChange={(e) =>
                  onUpdateSkyConfig({ foregroundLighting: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.foregroundLighting}%</span>
            </label>

            <label className="photo-slider-row">
              <span>Color</span>
              <input
                id="photo-sky-fg-color"
                type="range"
                min={0}
                max={100}
                step={1}
                value={skyCfg.foregroundColor}
                onChange={(e) =>
                  onUpdateSkyConfig({ foregroundColor: Number(e.target.value) }, false)
                }
                onMouseUp={() => onUpdateSkyConfig({}, true)}
              />
              <span className="mono">{skyCfg.foregroundColor}%</span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
