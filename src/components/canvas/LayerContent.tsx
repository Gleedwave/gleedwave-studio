import { useId } from 'react';
import {
  buildBackgroundCss,
  buildShapeFillDef,
  buildShapeInnerSvg,
  buildTextureOverlayCss,
} from './shapeSvg';
import type { CanvasLayer, CanvasPageData } from './types';

interface LayerVisualProps {
  layer: CanvasLayer;
  scale?: number;
  editing?: boolean;
  onChangeText?: (next: string) => void;
  onFinishEdit?: () => void;
}

export function LayerVisual({
  layer,
  scale = 1,
  editing = false,
  onChangeText,
  onFinishEdit,
}: LayerVisualProps) {
  const uid = useId().replace(/:/g, '');

  const shadowCss =
    layer.shadow?.enabled
      ? `${layer.shadow.offsetX * scale}px ${layer.shadow.offsetY * scale}px ${layer.shadow.blur * scale}px ${layer.shadow.color}`
      : undefined;

  if (layer.kind === 'shape') {
    const gradId = `shg-${uid}`;
    const { def, fillRef } = buildShapeFillDef(layer, gradId);
    const inner = buildShapeInnerSvg(
      layer.shapeType ?? 'rect',
      layer.w,
      layer.h,
      fillRef,
      layer.stroke ?? 'transparent',
      layer.strokeWidth ?? 0,
      layer.radius ?? 0,
      layer.pathData,
      layer.customSvg,
    );
    const filterParts = [
      shadowCss ? `drop-shadow(${shadowCss})` : '',
      layer.layerBlur && layer.layerBlur > 0 ? `blur(${layer.layerBlur * scale}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const flipTransform =
      layer.flipH || layer.flipV
        ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})`
        : undefined;
    return (
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${layer.w} ${layer.h}`}
        preserveAspectRatio="none"
        style={{
          display: 'block',
          overflow: 'visible',
          filter: filterParts || undefined,
          transform: flipTransform,
        }}
        dangerouslySetInnerHTML={{
          __html: `${def ? `<defs>${def}</defs>` : ''}${inner}`,
        }}
      />
    );
  }

  if (layer.kind === 'image') {
    const f = layer.filters ?? { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    const filterParts = [
      f.brightness !== 100 ? `brightness(${f.brightness}%)` : '',
      f.contrast !== 100 ? `contrast(${f.contrast}%)` : '',
      f.saturation !== 100 ? `saturate(${f.saturation}%)` : '',
      f.blur > 0 ? `blur(${f.blur * scale}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const flipTransform =
      layer.flipH || layer.flipV
        ? `scale(${layer.flipH ? -1 : 1}, ${layer.flipV ? -1 : 1})`
        : undefined;

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: (layer.radius ?? 0) * scale,
          overflow: 'hidden',
          boxShadow: shadowCss,
          background: layer.src ? 'transparent' : 'rgba(148,163,184,0.2)',
        }}
      >
        {layer.src ? (
          <img
            src={layer.src}
            alt={layer.name}
            draggable={false}
            crossOrigin="anonymous"
            style={{
              width: '100%',
              height: '100%',
              objectFit: layer.fit ?? 'cover',
              display: 'block',
              transform: flipTransform,
              filter: filterParts || undefined,
              pointerEvents: 'none',
            }}
          />
        ) : null}
      </div>
    );
  }

  // Text layer
  const fontSize = (layer.fontSize ?? 48) * scale;
  const letterSpacing = (layer.letterSpacing ?? 0) * scale;
  const padX = layer.textBgEnabled ? (layer.textBgPaddingX ?? 20) * scale : 0;
  const padY = layer.textBgEnabled ? (layer.textBgPaddingY ?? 10) * scale : 0;
  const bgRadius = layer.textBgEnabled ? (layer.textBgRadius ?? 16) * scale : 0;
  const outlineW = (layer.textOutlineWidth ?? 0) * scale;

  const textStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    fontFamily: layer.fontFamily,
    fontSize,
    fontWeight: layer.fontWeight ?? 700,
    fontStyle: layer.fontStyle ?? 'normal',
    textDecoration: layer.textDecoration ?? 'none',
    textAlign: layer.textAlign ?? 'left',
    lineHeight: layer.lineHeight ?? 1.18,
    letterSpacing,
    color: layer.color ?? '#0f172a',
    backgroundColor: layer.textBgEnabled ? (layer.textBgColor ?? '#2563eb') : 'transparent',
    borderRadius: bgRadius,
    padding: `${padY}px ${padX}px`,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    overflow: 'visible',
    boxSizing: 'border-box',
    textShadow: shadowCss,
    WebkitTextStroke:
      outlineW > 0 ? `${outlineW}px ${layer.textOutlineColor ?? '#0f172a'}` : undefined,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: layer.textBgEnabled ? 'center' : 'flex-start',
  };

  if (editing && onChangeText) {
    return (
      <textarea
        className="cnv-inline-textarea"
        autoFocus
        value={layer.text ?? ''}
        onChange={(e) => onChangeText(e.target.value)}
        onBlur={() => onFinishEdit?.()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            onFinishEdit?.();
          }
        }}
        style={{
          ...textStyle,
          border: 'none',
          outline: 'none',
          resize: 'none',
          margin: 0,
        }}
      />
    );
  }

  return <div style={textStyle}>{layer.text ?? ''}</div>;
}

interface PageThumbnailProps {
  page: Omit<CanvasPageData, 'id'>;
  maxWidth: number;
  maxHeight: number;
}

export function PageThumbnail({ page, maxWidth, maxHeight }: PageThumbnailProps) {
  const scale = Math.min(maxWidth / page.width, maxHeight / page.height);
  const w = Math.max(24, Math.round(page.width * scale));
  const h = Math.max(18, Math.round(page.height * scale));
  const textureCss = buildTextureOverlayCss(page.background);

  return (
    <div
      className={`cnv-thumb-artboard ${page.background.mode === 'transparent' ? 'cnv-checkerboard' : ''}`}
      style={{
        width: w,
        height: h,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: page.width,
          height: page.height,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background:
            page.background.mode === 'transparent'
              ? undefined
              : buildBackgroundCss(page.background),
          pointerEvents: 'none',
        }}
      >
        {textureCss.opacity > 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              backgroundImage: textureCss.backgroundImage,
              backgroundSize: textureCss.backgroundSize,
              opacity: textureCss.opacity,
            }}
          />
        )}
        {page.layers
          .filter((l) => l.visible)
          .map((layer) => (
            <div
              key={layer.id}
              style={{
                position: 'absolute',
                left: layer.x,
                top: layer.y,
                width: layer.w,
                height: layer.h,
                opacity: layer.opacity,
                transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                pointerEvents: 'none',
              }}
            >
              <LayerVisual layer={layer} scale={1} />
            </div>
          ))}
      </div>
    </div>
  );
}
