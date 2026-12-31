import { useMemo } from 'react';

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function computeElementsBounds(elements: readonly Record<string, unknown>[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    if (!el || el.isDeleted) continue;
    const x = Number(el.x ?? 0);
    const y = Number(el.y ?? 0);
    const pts = el.points as [number, number][] | undefined;

    if (Array.isArray(pts) && pts.length > 0) {
      for (const p of pts) {
        if (!Array.isArray(p) || p.length < 2) continue;
        const px = x + Number(p[0] ?? 0);
        const py = y + Number(p[1] ?? 0);
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      continue;
    }

    const w = Number(el.width ?? 80);
    const h = Number(el.height ?? 50);
    const x1 = Math.min(x, x + w);
    const x2 = Math.max(x, x + w);
    const y1 = Math.min(y, y + h);
    const y2 = Math.max(y, y + h);
    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { minX: 0, minY: 0, maxX: 120, maxY: 80 };
  }
  return {
    minX,
    minY,
    maxX: Math.max(maxX, minX + 8),
    maxY: Math.max(maxY, minY + 8),
  };
}

function buildPolylinePath(x: number, y: number, points: [number, number][]): string {
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(x + Number(p[0] ?? 0)).toFixed(1)},${(y + Number(p[1] ?? 0)).toFixed(1)}`)
    .join(' ');
}

/**
 * Lightweight, zero-CORS inline SVG renderer for Excalidraw library items and Quick Blocks.
 * Renders shapes, arrows, lines, freedraw paths, frames, and text labels cleanly at thumbnail scale.
 */
export function ExcalidrawElementsThumbnail({
  elements,
  className = 'ex-thumb-svg',
}: {
  elements: readonly Record<string, unknown>[];
  className?: string;
}) {
  const { viewBox, strokeScale, rendered } = useMemo(() => {
    const visible = elements.filter((e) => e && !e.isDeleted);
    const b = computeElementsBounds(visible);
    const rawW = Math.max(12, b.maxX - b.minX);
    const rawH = Math.max(12, b.maxY - b.minY);
    const pad = Math.max(rawW, rawH) * 0.12 + 4;
    const vb = `${(b.minX - pad).toFixed(1)} ${(b.minY - pad).toFixed(1)} ${(rawW + pad * 2).toFixed(1)} ${(rawH + pad * 2).toFixed(1)}`;
    const scale = Math.max(1, Math.max(rawW, rawH) / 96);
    return { viewBox: vb, strokeScale: scale, rendered: visible.slice(0, 60) };
  }, [elements]);

  return (
    <svg
      viewBox={viewBox}
      className={className}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {rendered.map((el, idx) => {
        const type = String(el.type ?? 'rectangle');
        const x = Number(el.x ?? 0);
        const y = Number(el.y ?? 0);
        const w = Number(el.width ?? 80);
        const h = Number(el.height ?? 50);
        const strokeRaw = String(el.strokeColor ?? '#1e293b');
        const stroke = strokeRaw === 'transparent' ? 'none' : strokeRaw;
        const bgRaw = String(el.backgroundColor ?? 'transparent');
        const fill = bgRaw === 'transparent' || !bgRaw ? 'none' : bgRaw;
        const opacity = Math.max(0.15, Math.min(1, Number(el.opacity ?? 100) / 100));
        const sw = Math.max(1.2, Number(el.strokeWidth ?? 2)) * Math.min(2.2, strokeScale * 0.85);
        const dash =
          el.strokeStyle === 'dashed'
            ? `${sw * 3} ${sw * 2}`
            : el.strokeStyle === 'dotted'
              ? `${sw} ${sw * 2}`
              : undefined;
        const label = el.label as { text?: string; strokeColor?: string } | undefined;

        if (type === 'rectangle' || type === 'frame') {
          const rx = type === 'frame' ? 4 : el.roundness ? Math.min(Math.abs(w), Math.abs(h)) * 0.14 : 0;
          const drawX = w < 0 ? x + w : x;
          const drawY = h < 0 ? y + h : y;
          const absW = Math.abs(w);
          const absH = Math.abs(h);
          return (
            <g key={idx} opacity={opacity}>
              <rect
                x={drawX}
                y={drawY}
                width={absW}
                height={absH}
                rx={rx}
                fill={type === 'frame' ? 'rgba(148,163,184,0.08)' : fill}
                stroke={type === 'frame' ? '#64748b' : stroke}
                strokeWidth={sw}
                strokeDasharray={type === 'frame' ? `${sw * 3} ${sw * 2}` : dash}
              />
              {label?.text && (
                <text
                  x={drawX + absW / 2}
                  y={drawY + absH / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={label.strokeColor || '#1e293b'}
                  fontSize={Math.max(10, Math.min(absH * 0.32, 22 * strokeScale * 0.55))}
                  fontWeight={600}
                >
                  {label.text.split('\n')[0]?.slice(0, 14)}
                </text>
              )}
            </g>
          );
        }

        if (type === 'ellipse') {
          return (
            <g key={idx} opacity={opacity}>
              <ellipse
                cx={x + w / 2}
                cy={y + h / 2}
                rx={Math.abs(w) / 2}
                ry={Math.abs(h) / 2}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw}
                strokeDasharray={dash}
              />
              {label?.text && (
                <text
                  x={x + w / 2}
                  y={y + h / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={label.strokeColor || '#1e293b'}
                  fontSize={Math.max(10, Math.min(Math.abs(h) * 0.3, 20 * strokeScale * 0.55))}
                  fontWeight={600}
                >
                  {label.text.split('\n')[0]?.slice(0, 12)}
                </text>
              )}
            </g>
          );
        }

        if (type === 'diamond') {
          const cx = x + w / 2;
          const cy = y + h / 2;
          const pts = `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
          return (
            <g key={idx} opacity={opacity}>
              <polygon
                points={pts}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw}
                strokeDasharray={dash}
              />
              {label?.text && (
                <text
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={label.strokeColor || '#1e293b'}
                  fontSize={Math.max(9, Math.min(Math.abs(h) * 0.24, 18 * strokeScale * 0.5))}
                  fontWeight={600}
                >
                  {label.text.split('\n')[0]?.slice(0, 10)}
                </text>
              )}
            </g>
          );
        }

        if (type === 'line' || type === 'arrow' || type === 'freedraw') {
          const pts = el.points as [number, number][] | undefined;
          const d =
            Array.isArray(pts) && pts.length >= 2
              ? buildPolylinePath(x, y, pts)
              : `M${x},${y} L${x + w},${y + h}`;
          const endX =
            Array.isArray(pts) && pts.length >= 2 ? x + Number(pts[pts.length - 1][0] ?? 0) : x + w;
          const endY =
            Array.isArray(pts) && pts.length >= 2 ? y + Number(pts[pts.length - 1][1] ?? 0) : y + h;
          const prevX =
            Array.isArray(pts) && pts.length >= 2 ? x + Number(pts[pts.length - 2][0] ?? 0) : x;
          const prevY =
            Array.isArray(pts) && pts.length >= 2 ? y + Number(pts[pts.length - 2][1] ?? 0) : y;
          const ang = Math.atan2(endY - prevY, endX - prevX);
          const head = sw * 3.6;

          return (
            <g key={idx} opacity={opacity}>
              <path
                d={d}
                fill={type === 'line' && fill !== 'none' ? fill : 'none'}
                stroke={stroke === 'none' ? '#1e293b' : stroke}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={dash}
              />
              {type === 'arrow' && (
                <path
                  d={`M${(endX - head * Math.cos(ang - 0.52)).toFixed(1)},${(endY - head * Math.sin(ang - 0.52)).toFixed(1)} L${endX.toFixed(1)},${endY.toFixed(1)} L${(endX - head * Math.cos(ang + 0.52)).toFixed(1)},${(endY - head * Math.sin(ang + 0.52)).toFixed(1)}`}
                  fill="none"
                  stroke={stroke === 'none' ? '#1e293b' : stroke}
                  strokeWidth={sw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </g>
          );
        }

        if (type === 'text') {
          const text = String(el.text ?? el.originalText ?? '').split('\n')[0] ?? '';
          const fs = Math.max(10, Number(el.fontSize ?? 18));
          return (
            <text
              key={idx}
              x={x + Math.max(0, w) * 0.5}
              y={y + Math.max(fs, h) * 0.55}
              textAnchor="middle"
              dominantBaseline="central"
              fill={stroke === 'none' ? '#1e293b' : stroke}
              fontSize={fs}
              opacity={opacity}
            >
              {text.slice(0, 16)}
            </text>
          );
        }

        return null;
      })}
    </svg>
  );
}
