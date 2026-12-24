import { useState, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Type,
  Square,
  Circle,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileCode2,
  Palette,
  Layers,
  LayoutTemplate,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';

type LayerKind = 'text' | 'rect' | 'circle';
type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
type BackgroundMode = 'solid' | 'gradient';

interface CanvasLayer {
  id: string;
  kind: LayerKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  fontSize?: number;
  fontWeight?: number;
  color: string;
  background?: string;
  radius?: number;
  opacity: number;
}

interface CanvasProjectState {
  templateId: string;
  width: number;
  height: number;
  bgMode: BackgroundMode;
  bgColorA: string;
  bgColorB: string;
  bgAngle: number;
  layers: CanvasLayer[];
}

interface StarterTemplate {
  id: string;
  name: string;
  state: CanvasProjectState;
}

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'youtube-thumbnail',
    name: 'YouTube Thumbnail',
    state: {
      templateId: 'youtube-thumbnail',
      width: 1280,
      height: 720,
      bgMode: 'gradient',
      bgColorA: '#0f172a',
      bgColorB: '#1d4ed8',
      bgAngle: 135,
      layers: [
        {
          id: 'yt-orb',
          kind: 'circle',
          label: 'Accent Orb',
          x: 840,
          y: -90,
          w: 520,
          h: 520,
          color: '#38bdf8',
          opacity: 0.28,
        },
        {
          id: 'yt-badge',
          kind: 'rect',
          label: 'Episode Pill',
          x: 84,
          y: 96,
          w: 310,
          h: 58,
          color: '#ffffff',
          background: '#2563eb',
          radius: 999,
          opacity: 0.95,
        },
        {
          id: 'yt-badge-text',
          kind: 'text',
          label: 'Badge Label',
          x: 112,
          y: 109,
          w: 270,
          h: 40,
          text: 'NEW RELEASE · 2026',
          fontSize: 22,
          fontWeight: 700,
          color: '#ffffff',
          opacity: 1,
        },
        {
          id: 'yt-title',
          kind: 'text',
          label: 'Headline',
          x: 84,
          y: 196,
          w: 790,
          h: 260,
          text: 'Build Fast.\nShip Local-First.',
          fontSize: 96,
          fontWeight: 800,
          color: '#ffffff',
          opacity: 1,
        },
        {
          id: 'yt-sub',
          kind: 'text',
          label: 'Subtitle',
          x: 86,
          y: 486,
          w: 680,
          h: 88,
          text: 'Zero-backend creative workflows right in the browser.',
          fontSize: 32,
          fontWeight: 500,
          color: '#cbd5e1',
          opacity: 0.95,
        },
      ],
    },
  },
  {
    id: 'social-post',
    name: 'Social Post',
    state: {
      templateId: 'social-post',
      width: 1080,
      height: 1080,
      bgMode: 'gradient',
      bgColorA: '#ffffff',
      bgColorB: '#dbeafe',
      bgAngle: 145,
      layers: [
        {
          id: 'sp-orb',
          kind: 'circle',
          label: 'Soft Halo',
          x: 620,
          y: 70,
          w: 420,
          h: 420,
          color: '#60a5fa',
          opacity: 0.25,
        },
        {
          id: 'sp-card',
          kind: 'rect',
          label: 'Glass Panel',
          x: 96,
          y: 130,
          w: 888,
          h: 820,
          color: '#ffffff',
          background: '#ffffff',
          radius: 44,
          opacity: 0.86,
        },
        {
          id: 'sp-kicker',
          kind: 'text',
          label: 'Kicker',
          x: 164,
          y: 215,
          w: 640,
          h: 48,
          text: 'STUDIO.GLEEDWAVE.AI',
          fontSize: 28,
          fontWeight: 700,
          color: '#2563eb',
          opacity: 1,
        },
        {
          id: 'sp-title',
          kind: 'text',
          label: 'Main Copy',
          x: 164,
          y: 300,
          w: 740,
          h: 320,
          text: 'Design, cut, and\ncompose locally.',
          fontSize: 82,
          fontWeight: 800,
          color: '#0f172a',
          opacity: 1,
        },
        {
          id: 'sp-footer',
          kind: 'text',
          label: 'Caption',
          x: 164,
          y: 780,
          w: 720,
          h: 80,
          text: '7 browser-native creative tools · COOP/COEP ready',
          fontSize: 30,
          fontWeight: 500,
          color: '#475569',
          opacity: 1,
        },
      ],
    },
  },
  {
    id: 'slide-cover',
    name: 'Slide Cover',
    state: {
      templateId: 'slide-cover',
      width: 1920,
      height: 1080,
      bgMode: 'gradient',
      bgColorA: '#f8fafc',
      bgColorB: '#e0f2fe',
      bgAngle: 120,
      layers: [
        {
          id: 'sl-orb',
          kind: 'circle',
          label: 'Azure Glow',
          x: 1280,
          y: 120,
          w: 580,
          h: 580,
          color: '#2563eb',
          opacity: 0.14,
        },
        {
          id: 'sl-accent',
          kind: 'rect',
          label: 'Accent Bar',
          x: 150,
          y: 220,
          w: 110,
          h: 14,
          color: '#2563eb',
          background: '#2563eb',
          radius: 99,
          opacity: 1,
        },
        {
          id: 'sl-title',
          kind: 'text',
          label: 'Deck Title',
          x: 150,
          y: 280,
          w: 1260,
          h: 280,
          text: 'Gleedwave Studio\nProduct Architecture',
          fontSize: 108,
          fontWeight: 800,
          color: '#0f172a',
          opacity: 1,
        },
        {
          id: 'sl-meta',
          kind: 'text',
          label: 'Presenter Note',
          x: 150,
          y: 650,
          w: 1080,
          h: 96,
          text: 'Static edge delivery · WebAssembly · Zero GPU server cost',
          fontSize: 40,
          fontWeight: 500,
          color: '#475569',
          opacity: 1,
        },
      ],
    },
  },
  {
    id: 'app-icon',
    name: 'App Icon',
    state: {
      templateId: 'app-icon',
      width: 1024,
      height: 1024,
      bgMode: 'gradient',
      bgColorA: '#0f172a',
      bgColorB: '#2563eb',
      bgAngle: 140,
      layers: [
        {
          id: 'ai-halo',
          kind: 'circle',
          label: 'Inner Glow',
          x: 212,
          y: 180,
          w: 600,
          h: 600,
          color: '#60a5fa',
          opacity: 0.25,
        },
        {
          id: 'ai-plate',
          kind: 'rect',
          label: 'Glass Tile',
          x: 172,
          y: 172,
          w: 680,
          h: 680,
          color: '#ffffff',
          background: '#ffffff',
          radius: 170,
          opacity: 0.16,
        },
        {
          id: 'ai-mark',
          kind: 'text',
          label: 'Monogram',
          x: 262,
          y: 332,
          w: 500,
          h: 360,
          text: 'GW',
          fontSize: 270,
          fontWeight: 800,
          color: '#ffffff',
          opacity: 0.98,
        },
      ],
    },
  },
];

const GRADIENT_PRESETS = [
  { label: 'Glacier', a: '#ffffff', b: '#dbeafe', angle: 145 },
  { label: 'Cobalt Ink', a: '#0f172a', b: '#1d4ed8', angle: 135 },
  { label: 'Mineral', a: '#ffffff', b: '#ccfbf1', angle: 140 },
  { label: 'Sunrise', a: '#fff7ed', b: '#fed7aa', angle: 130 },
];

function computePreviewScale(width: number, height: number): number {
  const maxW = 640;
  const maxH = 440;
  return Math.min(maxW / width, maxH / height, 1);
}

interface DragSession {
  mode: 'move' | ResizeCorner;
  layerId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

export default function CanvasPage() {
  const {
    projectName,
    setProjectName,
    data: doc,
    setData: setDoc,
    saveStatus,
  } = useStudioProject<CanvasProjectState>({
    toolId: 'canvas',
    defaultName: 'Slide Cover Design',
    initialData: STARTER_TEMPLATES[2].state,
    getSummary: (d) => `${d.width}×${d.height} · ${d.layers.length} layers`,
  });

  const [selectedId, setSelectedId] = useState<string | null>(
    doc.layers[doc.layers.length - 1]?.id ?? null,
  );
  const dragRef = useRef<DragSession | null>(null);

  const scale = computePreviewScale(doc.width, doc.height);
  const previewW = Math.round(doc.width * scale);
  const previewH = Math.round(doc.height * scale);

  const selectedLayer =
    doc.layers.find((l) => l.id === selectedId) ?? doc.layers[doc.layers.length - 1] ?? null;

  const updateLayer = (id: string, patch: Partial<CanvasLayer>) => {
    setDoc((prev) => ({
      ...prev,
      layers: prev.layers.map((layer) =>
        layer.id === id ? { ...layer, ...patch } : layer,
      ),
    }));
  };

  const handleApplyTemplate = (tpl: StarterTemplate) => {
    setDoc(structuredClone(tpl.state));
    setSelectedId(tpl.state.layers[tpl.state.layers.length - 1]?.id ?? null);
    setProjectName(tpl.name);
  };

  const handleAddLayer = (kind: LayerKind) => {
    const id = `${kind}-${Date.now().toString(36)}`;
    const newLayer: CanvasLayer =
      kind === 'text'
        ? {
            id,
            kind: 'text',
            label: 'Text Layer',
            x: Math.round(doc.width * 0.14),
            y: Math.round(doc.height * 0.36),
            w: Math.round(doc.width * 0.48),
            h: 110,
            text: 'New Headline',
            fontSize: Math.max(40, Math.round(doc.width * 0.048)),
            fontWeight: 700,
            color: doc.bgColorA === '#0f172a' ? '#ffffff' : '#0f172a',
            opacity: 1,
          }
        : kind === 'rect'
          ? {
              id,
              kind: 'rect',
              label: 'Glass Card',
              x: Math.round(doc.width * 0.2),
              y: Math.round(doc.height * 0.22),
              w: Math.round(doc.width * 0.38),
              h: Math.round(doc.height * 0.32),
              color: '#ffffff',
              background: '#2563eb',
              radius: 28,
              opacity: 0.2,
            }
          : {
              id,
              kind: 'circle',
              label: 'Accent Orb',
              x: Math.round(doc.width * 0.55),
              y: Math.round(doc.height * 0.18),
              w: Math.round(Math.min(doc.width, doc.height) * 0.32),
              h: Math.round(Math.min(doc.width, doc.height) * 0.32),
              color: '#0ea5e9',
              opacity: 0.28,
            };

    setDoc((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
    setSelectedId(id);
  };

  const handleDuplicateSelected = () => {
    if (!selectedLayer) return;
    const copy: CanvasLayer = {
      ...selectedLayer,
      id: `${selectedLayer.kind}-${Date.now().toString(36)}`,
      label: `${selectedLayer.label} Copy`,
      x: selectedLayer.x + 28,
      y: selectedLayer.y + 28,
    };
    setDoc((prev) => ({ ...prev, layers: [...prev.layers, copy] }));
    setSelectedId(copy.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedLayer) return;
    setDoc((prev) => ({
      ...prev,
      layers: prev.layers.filter((l) => l.id !== selectedLayer.id),
    }));
    setSelectedId(null);
  };

  const handleReorder = (direction: 'up' | 'down') => {
    if (!selectedLayer) return;
    setDoc((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === selectedLayer.id);
      if (idx === -1) return prev;
      const target = direction === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= prev.layers.length) return prev;
      const copy = [...prev.layers];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return { ...prev, layers: copy };
    });
  };

  const startPointerInteraction = (
    e: ReactPointerEvent<HTMLElement>,
    layer: CanvasLayer,
    mode: 'move' | ResizeCorner,
  ) => {
    e.stopPropagation();
    setSelectedId(layer.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      layerId: layer.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: layer.x,
      origY: layer.y,
      origW: layer.w,
      origH: layer.h,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = Math.round((e.clientX - drag.startClientX) / scale);
    const dy = Math.round((e.clientY - drag.startClientY) / scale);

    if (drag.mode === 'move') {
      updateLayer(drag.layerId, {
        x: drag.origX + dx,
        y: drag.origY + dy,
      });
      return;
    }

    const minSize = 40;
    let nextX = drag.origX;
    let nextY = drag.origY;
    let nextW = drag.origW;
    let nextH = drag.origH;

    if (drag.mode === 'se' || drag.mode === 'ne') {
      nextW = Math.max(minSize, drag.origW + dx);
    }
    if (drag.mode === 'sw' || drag.mode === 'nw') {
      nextW = Math.max(minSize, drag.origW - dx);
      nextX = drag.origX + (drag.origW - nextW);
    }
    if (drag.mode === 'se' || drag.mode === 'sw') {
      nextH = Math.max(minSize, drag.origH + dy);
    }
    if (drag.mode === 'ne' || drag.mode === 'nw') {
      nextH = Math.max(minSize, drag.origH - dy);
      nextY = drag.origY + (drag.origH - nextH);
    }

    updateLayer(drag.layerId, {
      x: nextX,
      y: nextY,
      w: nextW,
      h: nextH,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const exportPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = doc.width;
    canvas.height = doc.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (doc.bgMode === 'solid') {
      ctx.fillStyle = doc.bgColorA;
      ctx.fillRect(0, 0, doc.width, doc.height);
    } else {
      const rad = ((doc.bgAngle - 90) * Math.PI) / 180;
      const cx = doc.width / 2;
      const cy = doc.height / 2;
      const r = Math.hypot(doc.width, doc.height) / 2;
      const grad = ctx.createLinearGradient(
        cx - Math.cos(rad) * r,
        cy - Math.sin(rad) * r,
        cx + Math.cos(rad) * r,
        cy + Math.sin(rad) * r,
      );
      grad.addColorStop(0, doc.bgColorA);
      grad.addColorStop(1, doc.bgColorB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, doc.width, doc.height);
    }

    for (const layer of doc.layers) {
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      if (layer.kind === 'rect') {
        ctx.fillStyle = layer.background ?? layer.color;
        const rad = Math.min(layer.radius ?? 0, layer.w / 2, layer.h / 2);
        ctx.beginPath();
        ctx.roundRect(layer.x, layer.y, layer.w, layer.h, rad);
        ctx.fill();
      } else if (layer.kind === 'circle') {
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.ellipse(
          layer.x + layer.w / 2,
          layer.y + layer.h / 2,
          layer.w / 2,
          layer.h / 2,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (layer.kind === 'text') {
        const size = layer.fontSize ?? 48;
        const weight = layer.fontWeight ?? 700;
        ctx.fillStyle = layer.color;
        ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textBaseline = 'top';
        const lines = (layer.text ?? '').split('\n');
        lines.forEach((line, idx) => {
          ctx.fillText(line, layer.x, layer.y + idx * size * 1.16, layer.w);
        });
      }
      ctx.restore();
    }

    const slug = (projectName.trim() || 'gleedwave-canvas')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const a = document.createElement('a');
    a.download = `${slug}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  const exportSvg = () => {
    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rad = ((doc.bgAngle - 90) * Math.PI) / 180;
    const x1 = 50 - Math.cos(rad) * 50;
    const y1 = 50 - Math.sin(rad) * 50;
    const x2 = 50 + Math.cos(rad) * 50;
    const y2 = 50 + Math.sin(rad) * 50;

    const layerMarkup = doc.layers
      .map((l) => {
        if (l.kind === 'rect') {
          return `  <rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.radius ?? 0}" fill="${l.background ?? l.color}" fill-opacity="${l.opacity}" />`;
        }
        if (l.kind === 'circle') {
          return `  <ellipse cx="${l.x + l.w / 2}" cy="${l.y + l.h / 2}" rx="${l.w / 2}" ry="${l.h / 2}" fill="${l.color}" fill-opacity="${l.opacity}" />`;
        }
        const size = l.fontSize ?? 48;
        const lines = (l.text ?? '').split('\n');
        const tspans = lines
          .map(
            (line, i) =>
              `<tspan x="${l.x}" dy="${i === 0 ? size : size * 1.16}">${escapeXml(line)}</tspan>`,
          )
          .join('');
        return `  <text x="${l.x}" y="${l.y}" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="${size}" font-weight="${l.fontWeight ?? 700}" fill="${l.color}" fill-opacity="${l.opacity}">${tspans}</text>`;
      })
      .join('\n');

    const bgDef =
      doc.bgMode === 'solid'
        ? `<rect width="100%" height="100%" fill="${doc.bgColorA}" />`
        : `<defs><linearGradient id="bg" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%"><stop offset="0%" stop-color="${doc.bgColorA}" /><stop offset="100%" stop-color="${doc.bgColorB}" /></linearGradient></defs>\n  <rect width="100%" height="100%" fill="url(#bg)" />`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">\n  ${bgDef}\n${layerMarkup}\n</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const slug = (projectName.trim() || 'gleedwave-canvas')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bgCss =
    doc.bgMode === 'solid'
      ? doc.bgColorA
      : `linear-gradient(${doc.bgAngle}deg, ${doc.bgColorA} 0%, ${doc.bgColorB} 100%)`;

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="canvas"
        toolLabel="Canvas"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        badge={
          <span className="chip mono">
            {doc.width}×{doc.height}
          </span>
        }
        actions={
          <>
            <button
              id="canvas-add-text-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => handleAddLayer('text')}
            >
              <Type size={13} /> Text
            </button>
            <button
              id="canvas-add-rect-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => handleAddLayer('rect')}
            >
              <Square size={13} /> Card
            </button>
            <button
              id="canvas-add-circle-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => handleAddLayer('circle')}
            >
              <Circle size={13} /> Orb
            </button>
            <button
              id="canvas-export-svg-btn"
              type="button"
              className="btn btn-sm"
              onClick={exportSvg}
            >
              <FileCode2 size={13} /> SVG
            </button>
          </>
        }
        exportId="canvas-export-png-btn"
        exportLabel="Export PNG"
        onExport={exportPng}
      />

      <div className="workspace-body">
        <div
          className="artboard-stage"
          onPointerDown={() => setSelectedId(null)}
        >
          <div
            id="canvas-artboard"
            className="artboard-frame"
            style={{
              width: previewW,
              height: previewH,
              background: bgCss,
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            {doc.layers.map((layer) => {
              const isSelected = selectedLayer?.id === layer.id;
              return (
                <div
                  key={layer.id}
                  className={`canvas-layer-node ${isSelected ? 'selected' : ''}`}
                  onPointerDown={(e) => startPointerInteraction(e, layer, 'move')}
                  style={{
                    left: layer.x * scale,
                    top: layer.y * scale,
                    width: layer.w * scale,
                    height: layer.h * scale,
                    opacity: layer.opacity,
                    borderRadius:
                      layer.kind === 'circle'
                        ? '9999px'
                        : layer.kind === 'rect'
                          ? (layer.radius ?? 0) * scale
                          : 0,
                    background:
                      layer.kind === 'rect'
                        ? (layer.background ?? layer.color)
                        : layer.kind === 'circle'
                          ? layer.color
                          : 'transparent',
                    color: layer.color,
                    fontSize: layer.kind === 'text' ? (layer.fontSize ?? 48) * scale : undefined,
                    fontWeight: layer.kind === 'text' ? (layer.fontWeight ?? 700) : undefined,
                    lineHeight: 1.15,
                    letterSpacing: '-0.02em',
                    whiteSpace: 'pre-wrap',
                    overflow: 'visible',
                  }}
                >
                  {layer.kind === 'text' ? layer.text : null}

                  {isSelected &&
                    (['nw', 'ne', 'sw', 'se'] as ResizeCorner[]).map((corner) => (
                      <span
                        key={corner}
                        className={`resize-handle ${corner}`}
                        onPointerDown={(e) =>
                          startPointerInteraction(e, layer, corner)
                        }
                      />
                    ))}
                </div>
              );
            })}
          </div>
        </div>

        <aside className="inspector-panel" aria-label="Canvas inspector">
          <section className="inspector-section">
            <h2 className="inspector-title">
              <LayoutTemplate size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Starter Templates
            </h2>
            <div className="segmented-grid">
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  id={`canvas-tpl-${tpl.id}`}
                  type="button"
                  className={`btn btn-sm ${doc.templateId === tpl.id ? 'btn-active' : ''}`}
                  onClick={() => handleApplyTemplate(tpl)}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Palette size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Background
            </h2>
            <div className="segmented-grid">
              <button
                type="button"
                className={`btn btn-sm ${doc.bgMode === 'solid' ? 'btn-active' : ''}`}
                onClick={() => setDoc((prev) => ({ ...prev, bgMode: 'solid' }))}
              >
                Solid Color
              </button>
              <button
                type="button"
                className={`btn btn-sm ${doc.bgMode === 'gradient' ? 'btn-active' : ''}`}
                onClick={() => setDoc((prev) => ({ ...prev, bgMode: 'gradient' }))}
              >
                Gradient
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {GRADIENT_PRESETS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setDoc((prev) => ({
                      ...prev,
                      bgMode: 'gradient',
                      bgColorA: g.a,
                      bgColorB: g.b,
                      bgAngle: g.angle,
                    }))
                  }
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                <span>{doc.bgMode === 'solid' ? 'Color' : 'Start'}</span>
                <input
                  type="color"
                  value={doc.bgColorA}
                  onChange={(e) =>
                    setDoc((prev) => ({ ...prev, bgColorA: e.target.value }))
                  }
                />
              </label>
              {doc.bgMode === 'gradient' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                  <span>End</span>
                  <input
                    type="color"
                    value={doc.bgColorB}
                    onChange={(e) =>
                      setDoc((prev) => ({ ...prev, bgColorB: e.target.value }))
                    }
                  />
                </label>
              )}
            </div>

            {doc.bgMode === 'gradient' && (
              <label className="control-row">
                <span className="control-label-row">
                  <span>Gradient Angle</span>
                  <span className="mono">{doc.bgAngle}°</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={doc.bgAngle}
                  onChange={(e) =>
                    setDoc((prev) => ({ ...prev, bgAngle: Number(e.target.value) }))
                  }
                  className="range-input"
                />
              </label>
            )}
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Layers size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Layers ({doc.layers.length})
            </h2>
            <div className="layer-list">
              {[...doc.layers].reverse().map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  className={`layer-row ${selectedLayer?.id === layer.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(layer.id)}
                >
                  {layer.kind === 'text' ? (
                    <Type size={13} />
                  ) : layer.kind === 'rect' ? (
                    <Square size={13} />
                  ) : (
                    <Circle size={13} />
                  )}
                  <span className="layer-row-title">{layer.label}</span>
                </button>
              ))}
            </div>
          </section>

          {selectedLayer && (
            <section className="inspector-section">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <h2 className="inspector-title">Selected Layer</h2>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    title="Bring forward"
                    onClick={() => handleReorder('up')}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    title="Send backward"
                    onClick={() => handleReorder('down')}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    title="Duplicate layer"
                    onClick={handleDuplicateSelected}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    title="Delete layer"
                    onClick={handleDeleteSelected}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {selectedLayer.kind === 'text' && (
                <>
                  <label className="control-row">
                    <span className="control-label-row">Text Content</span>
                    <textarea
                      className="text-input"
                      rows={2}
                      value={selectedLayer.text ?? ''}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { text: e.target.value })
                      }
                    />
                  </label>
                  <label className="control-row">
                    <span className="control-label-row">
                      <span>Font Size</span>
                      <span className="mono">{selectedLayer.fontSize ?? 48}px</span>
                    </span>
                    <input
                      type="range"
                      min={18}
                      max={300}
                      value={selectedLayer.fontSize ?? 48}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, {
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="range-input"
                    />
                  </label>
                </>
              )}

              {selectedLayer.kind === 'rect' && (
                <label className="control-row">
                  <span className="control-label-row">
                    <span>Corner Radius</span>
                    <span className="mono">{selectedLayer.radius ?? 0}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={220}
                    value={selectedLayer.radius ?? 0}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, {
                        radius: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem' }}>
                  <span>Fill</span>
                  <input
                    type="color"
                    value={
                      selectedLayer.kind === 'rect'
                        ? (selectedLayer.background ?? selectedLayer.color)
                        : selectedLayer.color
                    }
                    onChange={(e) =>
                      updateLayer(
                        selectedLayer.id,
                        selectedLayer.kind === 'rect'
                          ? { background: e.target.value, color: e.target.value }
                          : { color: e.target.value },
                      )
                    }
                  />
                </label>
                <span className="mono" style={{ fontSize: '0.7rem', color: '#64748b' }}>
                  {Math.round(selectedLayer.x)},{Math.round(selectedLayer.y)} ·{' '}
                  {Math.round(selectedLayer.w)}×{Math.round(selectedLayer.h)}
                </span>
              </div>

              <label className="control-row">
                <span className="control-label-row">
                  <span>Opacity</span>
                  <span className="mono">{Math.round(selectedLayer.opacity * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={selectedLayer.opacity}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, {
                      opacity: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
