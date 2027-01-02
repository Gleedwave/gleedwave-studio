import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronRight,
  Diamond,
  RotateCcw,
  Underline,
  Wand2,
} from 'lucide-react';
import type { TextClip } from './types';

export interface ResolveTitleInspectorProps {
  clip: TextClip;
  onPatchT1: (id: string, patch: Partial<TextClip>, recordHistory?: boolean) => void;
  onRecordHistory?: () => void;
}

const FONT_FAMILIES = [
  { label: 'Inter', value: 'Inter, sans-serif' },
  { label: 'Open Sans', value: '"Open Sans", Inter, sans-serif' },
  { label: 'Space Grotesk', value: '"Space Grotesk", sans-serif' },
  { label: 'Playfair Display', value: '"Playfair Display", serif' },
  { label: 'Bebas Neue', value: '"Bebas Neue", sans-serif' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", monospace' },
];

const FONT_WEIGHTS = [
  { label: 'Regular', value: 400 },
  { label: 'Medium', value: 500 },
  { label: 'Semibold', value: 600 },
  { label: 'Bold', value: 700 },
  { label: 'Extrabold', value: 800 },
  { label: 'Black', value: 900 },
];

export const ResolveTitleInspector: React.FC<ResolveTitleInspectorProps> = ({
  clip,
  onPatchT1,
  onRecordHistory,
}) => {
  const [topSeg, setTopSeg] = useState<'title' | 'settings'>('title');
  const [subTab, setSubTab] = useState<
    'text' | 'layout' | 'transform' | 'shading' | 'image' | 'settings'
  >('text');
  const [textExpanded, setTextExpanded] = useState(true);
  const [titleEnabled, setTitleEnabled] = useState(true);
  const [direction, setDirection] = useState<'Automatic' | 'Horizontal' | 'Vertical'>('Automatic');
  const [lineDirection, setLineDirection] = useState<'Automatic' | 'Top to Bottom' | 'Bottom to Top'>('Automatic');
  const [writeOnEnd, setWriteOnEnd] = useState(1.0);

  const normalizedSize = Number((clip.fontSize / 600).toFixed(2));
  const tracking = clip.letterSpacing ?? 1.0;
  const lineSpacing = clip.lineHeight ?? 1.0;
  const vAnchorVal = Number((((clip.posY ?? 50) - 50) / 50).toFixed(1));
  const hAnchorVal = Number((((clip.posX ?? 50) - 50) / 50).toFixed(1));

  return (
    <div className="r21-title-insp" data-testid="resolve-title-inspector">
      {/* Segmented Sub-Tab Row: Title | Settings */}
      <div className="r21-seg-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={topSeg === 'title'}
          className={`r21-seg-tab ${topSeg === 'title' ? 'active' : ''}`}
          onClick={() => setTopSeg('title')}
        >
          Title
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={topSeg === 'settings'}
          className={`r21-seg-tab ${topSeg === 'settings' ? 'active' : ''}`}
          onClick={() => setTopSeg('settings')}
        >
          Settings
        </button>
      </div>

      {topSeg === 'title' ? (
        <>
          {/* Preset Header Row with Red Toggle Dot + Reset */}
          <div className="r21-title-preset-bar">
            <div className="r21-title-preset-left">
              <button
                type="button"
                className={`r21-dot-toggle ${titleEnabled ? 'on' : ''}`}
                aria-pressed={titleEnabled}
                aria-label="Toggle Title Visibility"
                onClick={() => {
                  const next = !titleEnabled;
                  setTitleEnabled(next);
                  onPatchT1(clip.id, { opacity: next ? 1 : 0 }, true);
                }}
              />
              <span className="r21-title-preset-name">
                {clip.text.split('\n')[0].slice(0, 18) || 'Title'}
              </span>
            </div>
            <div className="r21-title-preset-actions">
              <Wand2 size={12} style={{ opacity: 0.7 }} />
              <button
                type="button"
                className="r21-icon-reset"
                title="Reset Title Style"
                aria-label="Reset Title Style"
                onClick={() =>
                  onPatchT1(
                    clip.id,
                    {
                      fontSize: 48,
                      fontWeight: 700,
                      color: '#ffffff',
                      letterSpacing: 0,
                      lineHeight: 1.15,
                      posX: 50,
                      posY: 50,
                      align: 'center',
                      italic: false,
                      underline: false,
                      textCase: 'none',
                    },
                    true,
                  )
                }
              >
                <RotateCcw size={11} />
              </button>
            </div>
          </div>

          {/* Nested Underline Tabs: Text | Layout | Transform | Shading | Image | Settings */}
          <div className="r21-sub-tabs" role="tablist">
            {(
              [
                ['text', 'Text'],
                ['layout', 'Layout'],
                ['transform', 'Transform'],
                ['shading', 'Shading'],
                ['image', 'Image'],
                ['settings', 'Settings'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={subTab === id}
                className={`r21-sub-tab ${subTab === id ? 'active' : ''}`}
                onClick={() => setSubTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {subTab === 'text' && (
            <div className="r21-title-section">
              <button
                type="button"
                className="r21-collapse-head"
                onClick={() => setTextExpanded((v) => !v)}
              >
                {textExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>Text</span>
              </button>

              {textExpanded && (
                <div className="r21-title-fields">
                  {/* Multiline Text Input Box */}
                  <div className="r21-textarea-row">
                    <textarea
                      data-testid="title-inspector-textarea"
                      className="r21-textarea"
                      rows={3}
                      value={clip.text}
                      onFocus={() => onRecordHistory?.()}
                      onChange={(e) => onPatchT1(clip.id, { text: e.target.value }, false)}
                    />
                    <span className="r21-kf-diamond" title="Keyframe">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Font Family */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Font</span>
                    <select
                      aria-label="Font Family"
                      className="r21-select"
                      value={clip.fontFamily}
                      onChange={(e) => onPatchT1(clip.id, { fontFamily: e.target.value }, true)}
                    >
                      {FONT_FAMILIES.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <span className="r21-kf-spacer" />
                  </div>

                  {/* Font Weight */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label" />
                    <select
                      aria-label="Font Weight"
                      className="r21-select"
                      value={clip.fontWeight}
                      onChange={(e) =>
                        onPatchT1(clip.id, { fontWeight: Number(e.target.value) }, true)
                      }
                    >
                      {FONT_WEIGHTS.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Color */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Color</span>
                    <div className="r21-color-row">
                      <input
                        type="color"
                        aria-label="Title Color"
                        className="r21-color-input"
                        value={clip.color.startsWith('#') ? clip.color : '#ffffff'}
                        onPointerDown={() => onRecordHistory?.()}
                        onChange={(e) => onPatchT1(clip.id, { color: e.target.value }, false)}
                      />
                      <span className="r21-mono-readout">{clip.color}</span>
                    </div>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Size */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Size</span>
                    <input
                      type="range"
                      min={16}
                      max={140}
                      step={1}
                      aria-label="Title Size"
                      className="r21-slider"
                      value={clip.fontSize}
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) =>
                        onPatchT1(clip.id, { fontSize: Number(e.target.value) }, false)
                      }
                    />
                    <span className="r21-num-box">{normalizedSize.toFixed(2)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Tracking */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Tracking</span>
                    <input
                      type="range"
                      min={-4}
                      max={20}
                      step={0.5}
                      aria-label="Title Tracking"
                      className="r21-slider"
                      value={tracking}
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) =>
                        onPatchT1(clip.id, { letterSpacing: Number(e.target.value) }, false)
                      }
                    />
                    <span className="r21-num-box">{tracking.toFixed(1)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Line Spacing */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Line Spacing</span>
                    <input
                      type="range"
                      min={0.7}
                      max={2.4}
                      step={0.05}
                      aria-label="Line Spacing"
                      className="r21-slider"
                      value={lineSpacing}
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) =>
                        onPatchT1(clip.id, { lineHeight: Number(e.target.value) }, false)
                      }
                    />
                    <span className="r21-num-box">{lineSpacing.toFixed(1)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* V Anchor */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">V Anchor</span>
                    <div className="r21-btn-group">
                      {([
                        ['Top', 18],
                        ['Center', 50],
                        ['Bottom', 84],
                      ] as const).map(([lbl, val]) => (
                        <button
                          key={lbl}
                          type="button"
                          className={`r21-mini-ico-btn ${Math.abs((clip.posY ?? 50) - val) < 12 ? 'active' : ''}`}
                          title={`Vertical Anchor: ${lbl}`}
                          onClick={() => onPatchT1(clip.id, { posY: val }, true)}
                        >
                          {lbl[0]}
                        </button>
                      ))}
                    </div>
                    <span className="r21-kf-spacer" />
                  </div>

                  <div className="r21-prop-row">
                    <span className="r21-prop-label">V Pos</span>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={1}
                      aria-label="Vertical Position"
                      className="r21-slider"
                      value={clip.posY ?? 50}
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) => onPatchT1(clip.id, { posY: Number(e.target.value) }, false)}
                    />
                    <span className="r21-num-box">{vAnchorVal.toFixed(1)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* H Anchor & Align */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">H Anchor</span>
                    <div className="r21-btn-group">
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${clip.align === 'left' ? 'active' : ''}`}
                        title="Align Left"
                        onClick={() => onPatchT1(clip.id, { align: 'left', posX: 24 }, true)}
                      >
                        <AlignLeft size={11} />
                      </button>
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${!clip.align || clip.align === 'center' ? 'active' : ''}`}
                        title="Align Center"
                        onClick={() => onPatchT1(clip.id, { align: 'center', posX: 50 }, true)}
                      >
                        <AlignCenter size={11} />
                      </button>
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${clip.align === 'right' ? 'active' : ''}`}
                        title="Align Right"
                        onClick={() => onPatchT1(clip.id, { align: 'right', posX: 76 }, true)}
                      >
                        <AlignRight size={11} />
                      </button>
                    </div>
                    <span className="r21-kf-spacer" />
                  </div>

                  <div className="r21-prop-row">
                    <span className="r21-prop-label">H Pos</span>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={1}
                      aria-label="Horizontal Position"
                      className="r21-slider"
                      value={clip.posX ?? 50}
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) => onPatchT1(clip.id, { posX: Number(e.target.value) }, false)}
                    />
                    <span className="r21-num-box">{hAnchorVal.toFixed(1)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Direction */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Direction</span>
                    <select
                      aria-label="Text Direction"
                      className="r21-select"
                      value={direction}
                      onChange={(e) => setDirection(e.target.value as typeof direction)}
                    >
                      <option value="Automatic">Automatic</option>
                      <option value="Horizontal">Horizontal</option>
                      <option value="Vertical">Vertical</option>
                    </select>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Line Direction */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Line Dir.</span>
                    <select
                      aria-label="Line Direction"
                      className="r21-select"
                      value={lineDirection}
                      onChange={(e) => setLineDirection(e.target.value as typeof lineDirection)}
                    >
                      <option value="Automatic">Automatic</option>
                      <option value="Top to Bottom">Top to Bottom</option>
                      <option value="Bottom to Top">Bottom to Top</option>
                    </select>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Emphasis */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Emphasis</span>
                    <div className="r21-btn-group">
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${clip.underline ? 'active' : ''}`}
                        title="Underline"
                        onClick={() => onPatchT1(clip.id, { underline: !clip.underline }, true)}
                      >
                        <Underline size={11} />
                      </button>
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${clip.italic ? 'active' : ''}`}
                        title="Italic"
                        onClick={() => onPatchT1(clip.id, { italic: !clip.italic }, true)}
                      >
                        <span style={{ fontStyle: 'italic', fontWeight: 700, fontSize: 11 }}>I</span>
                      </button>
                      <button
                        type="button"
                        className={`r21-mini-ico-btn ${clip.textCase === 'upper' ? 'active' : ''}`}
                        title="All Caps"
                        onClick={() =>
                          onPatchT1(
                            clip.id,
                            { textCase: clip.textCase === 'upper' ? 'none' : 'upper' },
                            true,
                          )
                        }
                      >
                        <span style={{ fontSize: 9.5, fontWeight: 700 }}>TT</span>
                      </button>
                    </div>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>

                  {/* Write On */}
                  <div className="r21-prop-row">
                    <span className="r21-prop-label">Write On</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      aria-label="Write On End"
                      className="r21-slider"
                      value={writeOnEnd}
                      onChange={(e) => setWriteOnEnd(Number(e.target.value))}
                    />
                    <span className="r21-num-box">{writeOnEnd.toFixed(1)}</span>
                    <span className="r21-kf-diamond">
                      <Diamond size={8} />
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {subTab !== 'text' && (
            <div className="r21-title-section">
              <div className="r21-title-fields">
                <div className="r21-prop-row">
                  <span className="r21-prop-label">Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    className="r21-slider"
                    value={Math.round((clip.opacity ?? 1) * 100)}
                    onPointerDown={() => onRecordHistory?.()}
                    onChange={(e) =>
                      onPatchT1(clip.id, { opacity: Number(e.target.value) / 100 }, false)
                    }
                  />
                  <span className="r21-num-box">{Math.round((clip.opacity ?? 1) * 100)}%</span>
                </div>
                <div className="r21-prop-row">
                  <span className="r21-prop-label">Rotation</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    className="r21-slider"
                    value={clip.rotation ?? 0}
                    onPointerDown={() => onRecordHistory?.()}
                    onChange={(e) =>
                      onPatchT1(clip.id, { rotation: Number(e.target.value) }, false)
                    }
                  />
                  <span className="r21-num-box">{clip.rotation ?? 0}°</span>
                </div>
                <div className="r21-prop-row">
                  <span className="r21-prop-label">BG Color</span>
                  <input
                    type="color"
                    className="r21-color-input"
                    value={clip.bgColor && clip.bgColor.startsWith('#') ? clip.bgColor : '#000000'}
                    onPointerDown={() => onRecordHistory?.()}
                    onChange={(e) => onPatchT1(clip.id, { bgColor: e.target.value }, false)}
                  />
                  <button
                    type="button"
                    className="cut-desk-mini-btn"
                    onClick={() => onPatchT1(clip.id, { bgColor: 'transparent' }, true)}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="r21-title-section">
          <div className="r21-title-fields">
            <div className="r21-prop-row">
              <span className="r21-prop-label">Duration</span>
              <input
                type="number"
                min={0.5}
                max={120}
                step={0.5}
                className="r21-num-input"
                value={Number(clip.duration.toFixed(2))}
                onChange={(e) =>
                  onPatchT1(
                    clip.id,
                    { duration: Math.max(0.5, Number(e.target.value) || 3) },
                    true,
                  )
                }
              />
              <span className="r21-mono-readout">sec</span>
            </div>
            <div className="r21-prop-row">
              <span className="r21-prop-label">Animation</span>
              <select
                className="r21-select"
                value={clip.animation}
                onChange={(e) =>
                  onPatchT1(
                    clip.id,
                    { animation: e.target.value as TextClip['animation'] },
                    true,
                  )
                }
              >
                <option value="none">None</option>
                <option value="fade">Fade</option>
                <option value="pop">Pop</option>
                <option value="slide">Slide</option>
                <option value="typewriter">Typewriter</option>
                <option value="glitch">Glitch</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
