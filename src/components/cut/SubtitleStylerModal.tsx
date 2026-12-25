import { useRef, useState } from 'react';
import {
  X,
  Upload,
  Plus,
  Trash2,
  Download,
  Subtitles,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  CAPTION_STYLE_PRESETS,
  SAMPLE_SUBTITLE_CUES,
  cuesToCutTextClips,
  parseSubtitles,
  resolveCaptionPreset,
  serializeSrt,
  serializeVtt,
  type CaptionStylePresetId,
  type SubtitleCue,
} from '../../utils/subtitleUtils';
import type { TextClip } from '../../cut/types';
import { GoogleFontPicker } from '../GoogleFontPicker';

interface SubtitleStylerPanelProps {
  onApplyToCut?: (clips: TextClip[], presetName: string) => void;
  onClose?: () => void;
  standalone?: boolean;
}

export function SubtitleStylerPanel({
  onApplyToCut,
  onClose,
  standalone = false,
}: SubtitleStylerPanelProps) {
  const [cues, setCues] = useState<SubtitleCue[]>(SAMPLE_SUBTITLE_CUES);
  const [presetId, setPresetId] = useState<CaptionStylePresetId>('bold-outline');
  const [captionFont, setCaptionFont] = useState<string>(
    '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  );
  const [activeCueIndex, setActiveCueIndex] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeStyle = resolveCaptionPreset(presetId);
  const previewCue = cues[Math.min(activeCueIndex, Math.max(0, cues.length - 1))];

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseSubtitles(text);
    if (parsed.length === 0) {
      setNotice('Could not parse cues — check SRT or WebVTT timestamps.');
      return;
    }
    setCues(parsed);
    setActiveCueIndex(0);
    setNotice(`Imported ${parsed.length} cues from ${file.name}.`);
  };

  const handleAddCue = () => {
    const lastEnd = cues.length > 0 ? cues[cues.length - 1].end : 0;
    const next: SubtitleCue = {
      id: `cue-${Date.now().toString(36)}`,
      start: Number((lastEnd + 0.2).toFixed(2)),
      end: Number((lastEnd + 2.6).toFixed(2)),
      text: 'New caption line',
    };
    setCues((prev) => [...prev, next]);
    setActiveCueIndex(cues.length);
  };

  const handleDownload = (ext: 'srt' | 'vtt') => {
    const content = ext === 'srt' ? serializeSrt(cues) : serializeVtt(cues);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gleedwave-captions.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePushToCut = () => {
    if (!onApplyToCut || cues.length === 0) return;
    const clips = cuesToCutTextClips(cues, presetId, captionFont);
    onApplyToCut(clips, activeStyle.name);
    setNotice(`Pushed ${clips.length} styled captions to Cut T1 timeline.`);
  };

  return (
    <div className={`sub-styler-shell ${standalone ? 'standalone' : ''}`}>
      <div className="sub-styler-head">
        <div className="sub-styler-title-row">
          <Subtitles size={17} />
          <div>
            <h3>Subtitle &amp; Caption Styler (.srt / .vtt)</h3>
            <p>Import, time, edit, and apply JSON style presets for burned-in Cut captions.</p>
          </div>
        </div>
        <div className="sub-styler-head-actions">
          <input
            ref={fileRef}
            id="subtitle-import-input"
            type="file"
            accept=".srt,.vtt,text/plain,text/vtt"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
          <button
            id="subtitle-import-btn"
            type="button"
            className="brain-ghost-btn"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={13} /> Import .srt / .vtt
          </button>
          <button
            type="button"
            className="brain-ghost-btn"
            onClick={() => handleDownload('srt')}
          >
            <Download size={13} /> .SRT
          </button>
          <button
            type="button"
            className="brain-ghost-btn"
            onClick={() => handleDownload('vtt')}
          >
            <Download size={13} /> .VTT
          </button>
          {onClose && (
            <button
              type="button"
              className="studio-icon-btn"
              onClick={onClose}
              aria-label="Close subtitle styler"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="bk-notice" role="status">
          <Check size={13} /> <span>{notice}</span>
        </div>
      )}

      {/* Style Presets + Live Preview */}
      <div className="sub-styler-top-grid">
        <div className="sub-presets-col">
          <span className="bk-label">Caption Font (Google Fonts)</span>
          <GoogleFontPicker
            id="subtitle-font-picker"
            variant="field"
            ariaLabel="Caption font family"
            value={captionFont}
            weight={activeStyle.bold ? 700 : 400}
            onChange={(stack) => setCaptionFont(stack)}
          />
          <span className="bk-label" style={{ marginTop: 8 }}>
            JSON Caption Style Presets
          </span>
          <div className="sub-presets-grid">
            {CAPTION_STYLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                id={`caption-preset-${preset.id}`}
                type="button"
                className={`sub-preset-card ${presetId === preset.id ? 'active' : ''}`}
                onClick={() => setPresetId(preset.id)}
              >
                <strong>{preset.name}</strong>
                <span>{preset.description}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="sub-preview-stage" aria-label="Live caption preview">
          <span className="sub-preview-tag mono">LIVE BURN-IN PREVIEW · 16:9</span>
          {previewCue && (
            <div
              className={`sub-preview-caption ${activeStyle.outline ? 'outlined' : ''}`}
              style={{
                top: `${activeStyle.yPercent}%`,
                color: activeStyle.color,
                backgroundColor: activeStyle.bgColor,
                fontFamily: captionFont,
                fontWeight: activeStyle.bold ? 800 : 600,
                fontSize: `${Math.max(13, Math.round(activeStyle.fontSize * 0.42))}px`,
              }}
            >
              {previewCue.text}
            </div>
          )}
        </div>
      </div>

      {/* Cue Editor Table */}
      <div className="sub-cues-section">
        <div className="bk-row-head">
          <span className="bk-label">Timed Cues ({cues.length})</span>
          <button
            id="subtitle-add-cue-btn"
            type="button"
            className="brain-ghost-btn"
            onClick={handleAddCue}
          >
            <Plus size={13} /> Add Cue
          </button>
        </div>

        <div className="sub-cues-list">
          {cues.map((cue, idx) => (
            <div
              key={cue.id}
              className={`sub-cue-row ${idx === activeCueIndex ? 'active' : ''}`}
              onClick={() => setActiveCueIndex(idx)}
            >
              <span className="sub-cue-num mono">#{idx + 1}</span>
              <input
                type="number"
                step={0.1}
                min={0}
                className="brain-input mono sub-time-input"
                value={cue.start}
                aria-label={`Cue ${idx + 1} start seconds`}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setCues((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, start: val } : c)),
                  );
                }}
              />
              <span className="muted-inline">→</span>
              <input
                type="number"
                step={0.1}
                min={0.1}
                className="brain-input mono sub-time-input"
                value={cue.end}
                aria-label={`Cue ${idx + 1} end seconds`}
                onChange={(e) => {
                  const val = Math.max(cue.start + 0.2, Number(e.target.value) || 0.5);
                  setCues((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, end: val } : c)),
                  );
                }}
              />
              <input
                type="text"
                className="brain-input sub-text-input"
                value={cue.text}
                aria-label={`Cue ${idx + 1} caption text`}
                onChange={(e) =>
                  setCues((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, text: e.target.value } : c)),
                  )
                }
              />
              <button
                type="button"
                className="studio-icon-btn brain-delete-btn"
                aria-label={`Delete cue ${idx + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setCues((prev) => prev.filter((_, i) => i !== idx));
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {onApplyToCut && (
        <div className="sub-styler-foot">
          <span className="muted-inline" style={{ fontSize: '0.76rem' }}>
            Pushes timed cues onto track T1 so Cut renders burned-in captions client-side.
          </span>
          <button
            id="subtitle-apply-cut-btn"
            type="button"
            className="brain-primary-btn"
            onClick={handlePushToCut}
            disabled={cues.length === 0}
          >
            <Sparkles size={13} /> Push {cues.length} Captions to Cut Timeline
          </button>
        </div>
      )}
    </div>
  );
}
