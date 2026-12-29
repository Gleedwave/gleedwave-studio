import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Image as ImageIcon, Trash2, Upload, X } from 'lucide-react';
import { scalePhotoAdjustments, type SharedColorPreset } from '../../lib/colorPresets';
import {
  DEFAULT_ADJUSTMENTS,
  type ImageLayer,
} from './types';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';

interface EffectsPanelProps {
  targetLayer: ImageLayer | null;
  presets: SharedColorPreset[];
  showBefore: boolean;
  onBeginEdit: () => void;
  onApplyPreset: (preset: SharedColorPreset) => void;
  onHoverPreset?: (preset: SharedColorPreset | null) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const THUMB_W = 144;
const THUMB_H = 92;

export function EffectsPanel({
  targetLayer,
  presets,
  showBefore,
  onBeginEdit,
  onApplyPreset,
  onHoverPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
}: EffectsPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const handleCubeInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportCubeFile(file);
  };

  // Generate real live preview thumbnails rendered directly from the currently loaded photo
  useEffect(() => {
    if (!targetLayer?.src) {
      setThumbMap({});
      return;
    }

    let cancelled = false;

    loadHtmlImage(targetLayer.src)
      .then((img) => {
        if (cancelled) return;
        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = THUMB_W;
        baseCanvas.height = THUMB_H;
        const bctx = baseCanvas.getContext('2d');
        if (!bctx) return;

        // Center-crop cover fit into thumbnail canvas
        const iw = Math.max(1, img.naturalWidth || img.width);
        const ih = Math.max(1, img.naturalHeight || img.height);
        const scale = Math.max(THUMB_W / iw, THUMB_H / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (THUMB_W - dw) / 2;
        const dy = (THUMB_H - dh) / 2;
        bctx.drawImage(img, dx, dy, dw, dh);

        const processor = getColorGradingProcessor();
        const workCanvas = document.createElement('canvas');
        workCanvas.width = THUMB_W;
        workCanvas.height = THUMB_H;

        const nextThumbs: Record<string, string> = {};
        for (const preset of presets) {
          if (cancelled) return;
          try {
            const adj = preset.cubeLut
              ? { ...DEFAULT_ADJUSTMENTS }
              : { ...DEFAULT_ADJUSTMENTS, ...scalePhotoAdjustments(preset.photoAdjustments, 100) };
            const lutState = preset.cubeLut
              ? { id: preset.id, name: preset.name, intensity: 100, cubeLut: preset.cubeLut }
              : null;
            const graded = processor.process(baseCanvas, adj, workCanvas, lutState);
            nextThumbs[preset.id] = graded.toDataURL('image/jpeg', 0.82);
          } catch {
            // Fallback to ungraded base thumb if tainted
            try {
              nextThumbs[preset.id] = baseCanvas.toDataURL('image/jpeg', 0.8);
            } catch {
              // ignore
            }
          }
        }
        if (!cancelled) {
          setThumbMap(nextThumbs);
        }
      })
      .catch(() => {
        if (!cancelled) setThumbMap({});
      });

    return () => {
      cancelled = true;
    };
  }, [targetLayer?.src, presets]);

  // Clear hover preview on unmount
  useEffect(() => {
    return () => {
      onHoverPreset?.(null);
    };
  }, [onHoverPreset]);

  if (!targetLayer) {
    return (
      <div className="photo-empty-state">
        <ImageIcon size={20} />
        <strong>No Image Layer</strong>
        <span>Import a photo to preview and apply Presets &amp; 3D LUTs.</span>
      </div>
    );
  }

  const activeLut = targetLayer.activeLut ?? null;

  return (
    <div data-testid="photo-presets-panel">
      <input
        ref={cubeInputRef}
        id="photo-cube-lut-input"
        type="file"
        accept=".cube,text/plain"
        onChange={handleCubeInputChange}
        style={{ display: 'none' }}
      />

      {/* Presets & Client-Side .cube LUT Import (Live Photo Thumbnails Only) */}
      <div className="photo-drawer-section">
        <div className="photo-section-head-row">
          <span className="photo-section-label">Presets &amp; 3D LUTs</span>
          <button
            id="photo-import-cube-btn"
            type="button"
            className="photo-cube-import-btn"
            onClick={() => cubeInputRef.current?.click()}
            title="Load a local .cube 3D LUT file (100% client-side)"
          >
            <Upload size={11} /> Load .cube
          </button>
        </div>

        {activeLut && (
          <div className="photo-active-lut-card" data-testid="photo-preset-intensity-card">
            <div className="photo-section-head-row">
              <span className="photo-active-lut-name">
                <strong>{activeLut.name}</strong>
                {activeLut.cubeLut && (
                  <em className="mono">{activeLut.cubeLut.size}³ LUT</em>
                )}
              </span>
              <button
                type="button"
                className="photo-row-btn"
                onClick={onClearActiveLut}
                title="Clear active preset"
                aria-label="Clear active preset"
              >
                <X size={12} />
              </button>
            </div>
            <div className="photo-slider-row">
              <div className="photo-slider-head">
                <span>Intensity</span>
                <span className="photo-slider-val mono">{activeLut.intensity}%</span>
              </div>
              <input
                id="photo-lut-intensity"
                type="range"
                min={0}
                max={100}
                value={activeLut.intensity}
                disabled={showBefore}
                onPointerDown={onBeginEdit}
                onChange={(e) => onChangeLutIntensity(Number(e.target.value))}
                className="photo-range"
              />
            </div>
          </div>
        )}

        <div
          className="photo-preset-live-grid"
          data-testid="photo-preset-live-grid"
          onMouseLeave={() => {
            setHoveredId(null);
            onHoverPreset?.(null);
          }}
        >
          {presets.map((preset) => {
            const isActive = activeLut?.id === preset.id;
            const isHovered = hoveredId === preset.id;
            const isCustom = !preset.isBuiltIn;
            const thumbUrl = thumbMap[preset.id];
            return (
              <div
                key={preset.id}
                className={`photo-preset-card-wrap ${isActive ? 'active' : ''} ${isHovered ? 'hovered' : ''}`}
              >
                <button
                  id={`photo-preset-${preset.id}`}
                  type="button"
                  className={`photo-preset-live-card ${isActive ? 'active' : ''}`}
                  onMouseEnter={() => {
                    setHoveredId(preset.id);
                    onHoverPreset?.(preset);
                  }}
                  onFocus={() => {
                    setHoveredId(preset.id);
                    onHoverPreset?.(preset);
                  }}
                  onBlur={() => {
                    setHoveredId((cur) => (cur === preset.id ? null : cur));
                    onHoverPreset?.(null);
                  }}
                  onClick={() => {
                    setHoveredId(null);
                    onHoverPreset?.(null);
                    onApplyPreset(preset);
                  }}
                  title={preset.description || preset.name}
                >
                  <span className="photo-preset-live-thumb">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={`${preset.name} live preview`}
                        draggable={false}
                      />
                    ) : (
                      <img
                        src={targetLayer.src}
                        alt={`${preset.name} preview`}
                        crossOrigin={
                          targetLayer.src.startsWith('data:') || targetLayer.src.startsWith('blob:')
                            ? undefined
                            : 'anonymous'
                        }
                        draggable={false}
                      />
                    )}
                    {preset.cubeLut && <em className="photo-preset-lut-badge mono">3D LUT</em>}
                    {isActive && (
                      <span className="photo-preset-active-badge" aria-hidden="true">
                        <Check size={10} />
                      </span>
                    )}
                  </span>
                  <span className="photo-preset-live-label">{preset.name}</span>
                </button>
                {isCustom && (
                  <button
                    type="button"
                    className="photo-preset-card-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomPreset(preset.id);
                    }}
                    title={`Delete "${preset.name}"`}
                    aria-label={`Delete ${preset.name}`}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

