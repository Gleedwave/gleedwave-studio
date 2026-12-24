import { useState } from 'react';
import { Download, FileJson, Layers, Type, Sparkles } from 'lucide-react';

interface FramePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  previewW: number;
  previewH: number;
}

const FRAME_PRESETS: FramePreset[] = [
  { id: 'square', label: '1080×1080 Social', width: 1080, height: 1080, previewW: 420, previewH: 420 },
  { id: 'slide', label: '1920×1080 Slide', width: 1920, height: 1080, previewW: 540, previewH: 304 },
  { id: 'og', label: '1200×630 OG Card', width: 1200, height: 630, previewW: 520, previewH: 273 },
  { id: 'poster', label: 'A4 Poster', width: 1240, height: 1754, previewW: 340, previewH: 480 },
];

const BACKDROPS = [
  { id: 'ice', label: 'Glacier White', css: 'linear-gradient(145deg, #ffffff 0%, #e0f2fe 100%)', hexA: '#ffffff', hexB: '#e0f2fe' },
  { id: 'mist', label: 'Studio Mist', css: 'linear-gradient(145deg, #f8fafc 0%, #e2e8f0 100%)', hexA: '#f8fafc', hexB: '#e2e8f0' },
  { id: 'mint', label: 'Soft Mineral', css: 'linear-gradient(145deg, #ffffff 0%, #ccfbf1 100%)', hexA: '#ffffff', hexB: '#ccfbf1' },
  { id: 'ink', label: 'Architectural Ink', css: 'linear-gradient(145deg, #0f172a 0%, #1e3a8a 100%)', hexA: '#0f172a', hexB: '#1e3a8a' },
];

export default function CanvasPage() {
  const [presetId, setPresetId] = useState('slide');
  const [backdropId, setBackdropId] = useState('ice');
  const [eyebrow, setEyebrow] = useState('GLEEDWAVE STUDIO · 2026');
  const [headline, setHeadline] = useState('Local-First Creative Design');
  const [subcopy, setSubcopy] = useState(
    'Composable layouts, crisp typography, and OpenDesign-ready vector artboards.',
  );
  const [accent, setAccent] = useState('#2563eb');

  const preset = FRAME_PRESETS.find((p) => p.id === presetId) ?? FRAME_PRESETS[0];
  const backdrop = BACKDROPS.find((b) => b.id === backdropId) ?? BACKDROPS[0];
  const darkSurface = backdrop.id === 'ink';

  const exportSvg = () => {
    const safeTitle = headline.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const safeSub = subcopy.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const safeEyebrow = eyebrow.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const textColor = darkSurface ? '#ffffff' : '#0f172a';
    const subColor = darkSurface ? '#cbd5e1' : '#475569';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${preset.width}" height="${preset.height}" viewBox="0 0 ${preset.width} ${preset.height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${backdrop.hexA}" />
      <stop offset="100%" stop-color="${backdrop.hexB}" />
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)" />
  <circle cx="${preset.width * 0.84}" cy="${preset.height * 0.24}" r="${Math.min(preset.width, preset.height) * 0.18}" fill="${accent}" fill-opacity="0.16" />
  <text x="96" y="160" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="28" font-weight="700" letter-spacing="3" fill="${accent}">${safeEyebrow}</text>
  <text x="96" y="270" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="72" font-weight="700" fill="${textColor}">${safeTitle}</text>
  <text x="96" y="340" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="32" fill="${subColor}">${safeSub}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gleedwave-canvas-${preset.id}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportOpenDesignJson = () => {
    const doc = {
      schema: 'gleedwave.opendesign.shell/v1',
      artboard: {
        name: preset.label,
        width: preset.width,
        height: preset.height,
        backdrop: backdrop.id,
      },
      layers: [
        { id: 'bg', type: 'fill', gradient: [backdrop.hexA, backdrop.hexB] },
        { id: 'eyebrow', type: 'text', text: eyebrow, color: accent },
        { id: 'headline', type: 'text', text: headline },
        { id: 'subcopy', type: 'text', text: subcopy },
      ],
    };
    const blob = new Blob([JSON.stringify(doc, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gleedwave-canvas-${preset.id}.opendesign.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="workspace-page">
      <div className="glass-toolbar">
        <div className="toolbar-left">
          <div className="page-title-group">
            <h1 className="page-h1">Gleedwave Canvas</h1>
            <span className="page-subtitle">Layout &amp; Poster Shell</span>
          </div>
          <span className="chip chip-shell">OpenDesign Integration Ready</span>
          <span className="chip mono">
            {preset.width} × {preset.height}px
          </span>
        </div>

        <div className="toolbar-right">
          <button
            id="canvas-export-json-btn"
            type="button"
            className="btn btn-sm"
            onClick={exportOpenDesignJson}
          >
            <FileJson size={14} /> OpenDesign JSON
          </button>
          <button
            id="canvas-export-svg-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={exportSvg}
          >
            <Download size={14} /> Export SVG
          </button>
        </div>
      </div>

      <div className="workspace-body">
        <div className="artboard-stage">
          <div
            className="artboard-frame"
            style={{
              width: preset.previewW,
              height: preset.previewH,
              background: backdrop.css,
              padding: '32px 30px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              color: darkSurface ? '#ffffff' : '#0f172a',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                right: -36,
                top: -36,
                width: 170,
                height: 170,
                borderRadius: '999px',
                background: accent,
                opacity: darkSurface ? 0.28 : 0.14,
                filter: 'blur(2px)',
              }}
            />

            <div
              style={{
                position: 'relative',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.12em',
                color: darkSurface ? '#93c5fd' : accent,
              }}
            >
              {eyebrow}
            </div>

            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  fontSize: preset.id === 'poster' ? '1.65rem' : '1.5rem',
                  fontWeight: 750,
                  letterSpacing: '-0.03em',
                  lineHeight: 1.12,
                }}
              >
                {headline}
              </div>
              <div
                style={{
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                  color: darkSurface ? '#cbd5e1' : '#475569',
                  maxWidth: '90%',
                }}
              >
                {subcopy}
              </div>
            </div>

            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.72rem',
                opacity: 0.72,
              }}
            >
              <span className="mono">studio.gleedwave.ai</span>
              <span className="mono">
                {preset.width}×{preset.height}
              </span>
            </div>
          </div>
        </div>

        <aside className="inspector-panel" aria-label="Canvas layout controls">
          <section className="inspector-section">
            <h2 className="inspector-title">
              <Layers size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Artboard Preset
            </h2>
            <div className="segmented-grid">
              {FRAME_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`btn btn-sm ${presetId === item.id ? 'btn-active' : ''}`}
                  onClick={() => setPresetId(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Type size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Text Layers
            </h2>
            <label className="control-row">
              <span className="control-label-row">Eyebrow</span>
              <input
                type="text"
                className="text-input"
                value={eyebrow}
                onChange={(e) => setEyebrow(e.target.value)}
              />
            </label>
            <label className="control-row">
              <span className="control-label-row">Headline</span>
              <input
                type="text"
                className="text-input"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
            </label>
            <label className="control-row">
              <span className="control-label-row">Subcopy</span>
              <textarea
                className="text-input"
                rows={3}
                value={subcopy}
                onChange={(e) => setSubcopy(e.target.value)}
              />
            </label>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">
              <Sparkles size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              Surface &amp; Accent
            </h2>
            <div className="segmented-grid">
              {BACKDROPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`btn btn-sm ${backdropId === item.id ? 'btn-active' : ''}`}
                  onClick={() => setBackdropId(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              {['#2563eb', '#0d9488', '#4f46e5', '#0f172a', '#d97706'].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Accent ${hex}`}
                  onClick={() => setAccent(hex)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: hex,
                    border:
                      accent === hex
                        ? '2px solid #0f172a'
                        : '1px solid rgba(15, 23, 42, 0.16)',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
