import { useEffect, useRef } from 'react';
import type { PhotoLocalMask } from './types';

interface MaskCanvasOverlayProps {
  mask: PhotoLocalMask;
  left: number;
  top: number;
  width: number;
  height: number;
  onBeginEdit: () => void;
  onUpdateMask: (id: string, patch: Partial<PhotoLocalMask>, recordHistory?: boolean) => void;
}

type DragMode =
  | 'radial-center'
  | 'radial-rx'
  | 'radial-ry'
  | 'radial-rotate'
  | 'linear-start'
  | 'linear-end'
  | 'linear-center';

export function MaskCanvasOverlay({
  mask,
  left,
  top,
  width,
  height,
  onBeginEdit,
  onUpdateMask,
}: MaskCanvasOverlayProps) {
  const dragRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    init: PhotoLocalMask;
  } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dxNorm = (e.clientX - drag.startClientX) / Math.max(1, width);
      const dyNorm = (e.clientY - drag.startClientY) / Math.max(1, height);
      const m = drag.init;

      if (drag.mode === 'radial-center') {
        onUpdateMask(
          m.id,
          {
            cx: Math.max(0.02, Math.min(0.98, Number((m.cx + dxNorm).toFixed(4)))),
            cy: Math.max(0.02, Math.min(0.98, Number((m.cy + dyNorm).toFixed(4)))),
          },
          false,
        );
      } else if (drag.mode === 'radial-rx') {
        const rad = (m.rotation * Math.PI) / 180;
        const proj = dxNorm * Math.cos(rad) + dyNorm * Math.sin(rad);
        onUpdateMask(
          m.id,
          { rx: Math.max(0.04, Math.min(0.95, Number((m.rx + proj).toFixed(4)))) },
          false,
        );
      } else if (drag.mode === 'radial-ry') {
        const rad = (m.rotation * Math.PI) / 180;
        const proj = -dxNorm * Math.sin(rad) + dyNorm * Math.cos(rad);
        onUpdateMask(
          m.id,
          { ry: Math.max(0.04, Math.min(0.95, Number((m.ry + proj).toFixed(4)))) },
          false,
        );
      } else if (drag.mode === 'radial-rotate') {
        const centerClientX =
          drag.startClientX - (m.rx * Math.cos(((m.rotation - 135) * Math.PI) / 180)) * width;
        const centerClientY =
          drag.startClientY - (m.ry * Math.sin(((m.rotation - 135) * Math.PI) / 180)) * height;
        const ang =
          (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * 180) / Math.PI + 135;
        onUpdateMask(m.id, { rotation: Math.round(((ang + 540) % 360) - 180) }, false);
      } else if (drag.mode === 'linear-start') {
        onUpdateMask(
          m.id,
          {
            x1: Math.max(0, Math.min(1, Number((m.x1 + dxNorm).toFixed(4)))),
            y1: Math.max(0, Math.min(1, Number((m.y1 + dyNorm).toFixed(4)))),
          },
          false,
        );
      } else if (drag.mode === 'linear-end') {
        onUpdateMask(
          m.id,
          {
            x2: Math.max(0, Math.min(1, Number((m.x2 + dxNorm).toFixed(4)))),
            y2: Math.max(0, Math.min(1, Number((m.y2 + dyNorm).toFixed(4)))),
          },
          false,
        );
      } else if (drag.mode === 'linear-center') {
        onUpdateMask(
          m.id,
          {
            x1: Math.max(0, Math.min(1, Number((m.x1 + dxNorm).toFixed(4)))),
            y1: Math.max(0, Math.min(1, Number((m.y1 + dyNorm).toFixed(4)))),
            x2: Math.max(0, Math.min(1, Number((m.x2 + dxNorm).toFixed(4)))),
            y2: Math.max(0, Math.min(1, Number((m.y2 + dyNorm).toFixed(4)))),
          },
          false,
        );
      }
    };

    const onUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [width, height, onUpdateMask]);

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onBeginEdit();
    dragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      init: mask,
    };
  };

  if (width <= 0 || height <= 0) return null;

  const isInverted = mask.inverted !== (mask.mode === 'subtract');

  return (
    <div
      className="photo-mask-overlay-layer"
      data-testid="photo-mask-canvas-overlay"
      data-mask-kind={mask.kind}
      style={{ left, top, width, height }}
    >
      {/* RADIAL GRADIENT RUBYLITH OVERLAY */}
      {mask.kind === 'radial' && (() => {
        const cxPx = mask.cx * width;
        const cyPx = mask.cy * height;
        const rxPx = mask.rx * width;
        const ryPx = mask.ry * height;
        const featherFactor = Math.max(0.15, 1 - mask.feather / 120);
        const rad = (mask.rotation * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);

        // Handle positions in overlay pixel space
        const rxHandleX = cxPx + rxPx * cosA;
        const rxHandleY = cyPx + rxPx * sinA;
        const ryHandleX = cxPx - ryPx * sinA;
        const ryHandleY = cyPx + ryPx * cosA;
        const rotAng = ((mask.rotation - 135) * Math.PI) / 180;
        const rotHandleX = cxPx + rxPx * Math.cos(rotAng);
        const rotHandleY = cyPx + ryPx * Math.sin(rotAng);

        return (
          <>
            <svg className="photo-mask-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
              <defs>
                <radialGradient id={`ruby-rad-${mask.id}`}>
                  <stop offset="0%" stopColor="rgba(239, 68, 68, 0.44)" />
                  <stop offset={`${Math.round(featherFactor * 100)}%`} stopColor="rgba(239, 68, 68, 0.34)" />
                  <stop offset="100%" stopColor="rgba(239, 68, 68, 0.04)" />
                </radialGradient>
                {isInverted && (
                  <mask id={`ruby-inv-${mask.id}`}>
                    <rect width={width} height={height} fill="white" />
                    <ellipse
                      cx={cxPx}
                      cy={cyPx}
                      rx={rxPx}
                      ry={ryPx}
                      transform={`rotate(${mask.rotation} ${cxPx} ${cyPx})`}
                      fill="black"
                    />
                  </mask>
                )}
              </defs>

              {isInverted ? (
                <rect
                  width={width}
                  height={height}
                  fill="rgba(239, 68, 68, 0.34)"
                  mask={`url(#ruby-inv-${mask.id})`}
                />
              ) : (
                <ellipse
                  cx={cxPx}
                  cy={cyPx}
                  rx={rxPx}
                  ry={ryPx}
                  transform={`rotate(${mask.rotation} ${cxPx} ${cyPx})`}
                  fill={`url(#ruby-rad-${mask.id})`}
                />
              )}

              {/* Outer crisp white ring */}
              <ellipse
                cx={cxPx}
                cy={cyPx}
                rx={rxPx}
                ry={ryPx}
                transform={`rotate(${mask.rotation} ${cxPx} ${cyPx})`}
                fill="none"
                stroke="rgba(255, 255, 255, 0.9)"
                strokeWidth={1.35}
              />

              {/* Inner dashed feather ring */}
              <ellipse
                cx={cxPx}
                cy={cyPx}
                rx={Math.max(4, rxPx * featherFactor)}
                ry={Math.max(4, ryPx * featherFactor)}
                transform={`rotate(${mask.rotation} ${cxPx} ${cyPx})`}
                fill="none"
                stroke="rgba(255, 255, 255, 0.45)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
            </svg>

            {/* Draggable Center Pin (blue pin like Screenshot 2) */}
            <div
              className="photo-mask-pin primary"
              data-mask-handle="center"
              style={{ left: cxPx, top: cyPx }}
              onPointerDown={(e) => startDrag('radial-center', e)}
              title="Drag to move Radial Mask"
            />

            {/* Draggable Resize X Handle */}
            <div
              className="photo-mask-pin handle"
              data-mask-handle="rx"
              style={{ left: rxHandleX, top: rxHandleY }}
              onPointerDown={(e) => startDrag('radial-rx', e)}
              title="Drag to resize horizontal radius"
            />

            {/* Draggable Resize Y Handle */}
            <div
              className="photo-mask-pin handle"
              data-mask-handle="ry"
              style={{ left: ryHandleX, top: ryHandleY }}
              onPointerDown={(e) => startDrag('radial-ry', e)}
              title="Drag to resize vertical radius"
            />

            {/* Draggable Rotation Handle (upper-left white circle like Screenshot 2) */}
            <div
              className="photo-mask-pin rotate"
              data-mask-handle="rotate"
              style={{ left: rotHandleX, top: rotHandleY }}
              onPointerDown={(e) => startDrag('radial-rotate', e)}
              title="Drag to rotate Radial Mask"
            />
          </>
        );
      })()}

      {/* LINEAR GRADIENT RUBYLITH OVERLAY */}
      {mask.kind === 'linear' && (() => {
        const x1Px = mask.x1 * width;
        const y1Px = mask.y1 * height;
        const x2Px = mask.x2 * width;
        const y2Px = mask.y2 * height;
        const mxPx = (x1Px + x2Px) / 2;
        const myPx = (y1Px + y2Px) / 2;
        const dx = x2Px - x1Px;
        const dy = y2Px - y1Px;
        const len = Math.max(1, Math.hypot(dx, dy));
        const px = (-dy / len) * Math.max(width, height);
        const py = (dx / len) * Math.max(width, height);

        return (
          <>
            <svg className="photo-mask-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
              <defs>
                <linearGradient
                  id={`ruby-lin-${mask.id}`}
                  gradientUnits="userSpaceOnUse"
                  x1={x1Px}
                  y1={y1Px}
                  x2={x2Px}
                  y2={y2Px}
                >
                  <stop
                    offset="0%"
                    stopColor={isInverted ? 'rgba(239, 68, 68, 0.0)' : 'rgba(239, 68, 68, 0.44)'}
                  />
                  <stop
                    offset="100%"
                    stopColor={isInverted ? 'rgba(239, 68, 68, 0.44)' : 'rgba(239, 68, 68, 0.0)'}
                  />
                </linearGradient>
              </defs>

              <rect width={width} height={height} fill={`url(#ruby-lin-${mask.id})`} />

              {/* Three parallel Lightroom gradient guide lines */}
              <line
                x1={x1Px - px}
                y1={y1Px - py}
                x2={x1Px + px}
                y2={y1Px + py}
                stroke="rgba(255, 255, 255, 0.65)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <line
                x1={mxPx - px}
                y1={myPx - py}
                x2={mxPx + px}
                y2={myPx + py}
                stroke="rgba(255, 255, 255, 0.85)"
                strokeWidth={1.2}
              />
              <line
                x1={x2Px - px}
                y1={y2Px - py}
                x2={x2Px + px}
                y2={y2Px + py}
                stroke="rgba(255, 255, 255, 0.65)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <line
                x1={x1Px}
                y1={y1Px}
                x2={x2Px}
                y2={y2Px}
                stroke="rgba(255, 255, 255, 0.9)"
                strokeWidth={1.25}
              />
            </svg>

            <div
              className="photo-mask-pin handle"
              data-mask-handle="linear-start"
              style={{ left: x1Px, top: y1Px }}
              onPointerDown={(e) => startDrag('linear-start', e)}
              title="Drag gradient start"
            />
            <div
              className="photo-mask-pin primary"
              data-mask-handle="center"
              style={{ left: mxPx, top: myPx }}
              onPointerDown={(e) => startDrag('linear-center', e)}
              title="Drag to move Linear Gradient"
            />
            <div
              className="photo-mask-pin handle"
              data-mask-handle="linear-end"
              style={{ left: x2Px, top: y2Px }}
              onPointerDown={(e) => startDrag('linear-end', e)}
              title="Drag gradient end"
            />
          </>
        );
      })()}

      {/* SKY / SUBJECT / BACKGROUND / BRUSH RUBYLITH PREVIEW */}
      {mask.kind === 'sky' && (
        <svg className="photo-mask-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <defs>
            <linearGradient id={`ruby-sky-${mask.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isInverted ? 'rgba(239,68,68,0)' : 'rgba(239,68,68,0.42)'} />
              <stop offset="65%" stopColor={isInverted ? 'rgba(239,68,68,0.42)' : 'rgba(239,68,68,0)'} />
            </linearGradient>
          </defs>
          <rect width={width} height={height} fill={`url(#ruby-sky-${mask.id})`} />
        </svg>
      )}

      {(mask.kind === 'subject' || mask.kind === 'background') && (
        <svg className="photo-mask-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <defs>
            <radialGradient id={`ruby-subj-${mask.id}`}>
              <stop offset="0%" stopColor="rgba(239,68,68,0.42)" />
              <stop offset="100%" stopColor="rgba(239,68,68,0)" />
            </radialGradient>
            <mask id={`ruby-bg-${mask.id}`}>
              <rect width={width} height={height} fill="white" />
              <ellipse cx={width * 0.5} cy={height * 0.5} rx={width * 0.32} ry={height * 0.38} fill="black" />
            </mask>
          </defs>
          {(mask.kind === 'background') !== isInverted ? (
            <rect width={width} height={height} fill="rgba(239,68,68,0.34)" mask={`url(#ruby-bg-${mask.id})`} />
          ) : (
            <ellipse
              cx={width * 0.5}
              cy={height * 0.5}
              rx={width * 0.32}
              ry={height * 0.38}
              fill={`url(#ruby-subj-${mask.id})`}
              stroke="rgba(255,255,255,0.75)"
              strokeDasharray="4 4"
            />
          )}
        </svg>
      )}

      {mask.kind === 'brush' && (mask.strokes?.length ?? 0) > 0 && (
        <svg className="photo-mask-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {(mask.strokes ?? []).map((st, idx) => (
            <circle
              key={idx}
              cx={st.x * width}
              cy={st.y * height}
              r={Math.max(4, st.r * Math.min(width, height))}
              fill={st.erase ? 'rgba(0,0,0,0)' : 'rgba(239, 68, 68, 0.36)'}
            />
          ))}
        </svg>
      )}

      {mask.alphaGrid && mask.alphaGrid.w > 0 && mask.alphaGrid.h > 0 && (
        <AlphaGridRubylithCanvas
          alphaGrid={mask.alphaGrid}
          inverted={isInverted}
          width={width}
          height={height}
        />
      )}
    </div>
  );
}

function AlphaGridRubylithCanvas({
  alphaGrid,
  inverted,
  width,
  height,
}: {
  alphaGrid: { w: number; h: number; data: number[] };
  inverted: boolean;
  width: number;
  height: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = alphaGrid.w;
    c.height = alphaGrid.h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(alphaGrid.w, alphaGrid.h);
    const out = img.data;
    const src = alphaGrid.data;
    for (let i = 0; i < alphaGrid.w * alphaGrid.h; i++) {
      const raw = src[i] ?? 0;
      const a = inverted ? 255 - raw : raw;
      out[i * 4] = 244;
      out[i * 4 + 1] = 63;
      out[i * 4 + 2] = 94;
      out[i * 4 + 3] = Math.round(a * 0.42);
    }
    ctx.putImageData(img, 0, 0);
  }, [alphaGrid, inverted]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width,
        height,
        pointerEvents: 'none',
        imageRendering: 'auto',
      }}
    />
  );
}
