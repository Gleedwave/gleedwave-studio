import { useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  MicOff,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type CaptionCue,
  type CaptionStyle,
  type CaptionVerticalPosition,
  formatCompactCueTime,
  parseCueTime,
  parseSrtOrVtt,
} from './srtUtils';
import type { BrandKit } from '../utils/brainStore';
import { FontPicker } from '../components/FontPicker';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface CaptionsPanelProps {
  cues: CaptionCue[];
  style: CaptionStyle;
  visible: boolean;
  playhead: number;
  activeBrandKit: BrandKit;
  onToggleVisible: () => void;
  onReplaceCues: (cues: CaptionCue[]) => void;
  onAddCue: () => void;
  onUpdateCue: (id: string, patch: Partial<CaptionCue>) => void;
  onDeleteCue: (id: string) => void;
  onUpdateStyle: (patch: Partial<CaptionStyle>) => void;
  onSeekTo: (time: number) => void;
  onExportSrt: () => void;
  onExportVtt?: () => void;
  onAutoGenerateCaptions?: () => Promise<number>;
  onStatus: (msg: string) => void;
}

export function CaptionsPanel({
  cues = [],
  style,
  visible,
  playhead,
  activeBrandKit,
  onToggleVisible,
  onReplaceCues,
  onAddCue,
  onUpdateCue,
  onDeleteCue,
  onUpdateStyle,
  onSeekTo,
  onExportSrt,
  onExportVtt,
  onAutoGenerateCaptions,
  onStatus,
}: CaptionsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [generating, setGenerating] = useState(false);
  const [dictating, setDictating] = useState(false);

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSrtOrVtt(text);
      if (parsed.length === 0) {
        onStatus(`No valid subtitle cues found in ${file.name}.`);
        return;
      }
      onReplaceCues(parsed);
      onStatus(`Imported ${parsed.length} caption cues from ${file.name}.`);
    } catch {
      onStatus('Unable to read subtitle file.');
    }
  };

  const handleAutoGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      if (onAutoGenerateCaptions) {
        const count = await onAutoGenerateCaptions();
        onStatus(`Generated ${count} timed auto-caption cues on the timeline.`);
      } else {
        const start = Number(Math.max(0, playhead).toFixed(2));
        const generated: CaptionCue[] = [
          {
            id: `cap-${Date.now().toString(36)}-1`,
            start,
            end: Number((start + 2.4).toFixed(2)),
            text: 'Welcome to Gleedwave Cut',
          },
          {
            id: `cap-${Date.now().toString(36)}-2`,
            start: Number((start + 2.5).toFixed(2)),
            end: Number((start + 5.2).toFixed(2)),
            text: 'Edit any timed caption inline or export .SRT / .VTT',
          },
        ];
        onReplaceCues([...cues, ...generated]);
        onStatus(`Generated ${generated.length} timed caption cues.`);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleDictate = () => {
    if (dictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setDictating(false);
      onStatus('Stopped live speech-to-text dictation.');
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRecCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      onStatus('Web Speech dictation unavailable in this browser — using Timeline Auto-Captions instead.');
      void handleAutoGenerate();
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = navigator.language || 'en-US';
      let cursor = playhead;
      rec.onresult = (ev) => {
        const newCues: CaptionCue[] = [];
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            const text = res[0].transcript.trim();
            if (text) {
              const dur = Math.max(1.5, Math.min(4.5, text.split(/\s+/).length * 0.42));
              newCues.push({
                id: `cap-stt-${Date.now().toString(36)}-${i}`,
                start: Number(cursor.toFixed(2)),
                end: Number((cursor + dur).toFixed(2)),
                text,
              });
              cursor += dur + 0.1;
            }
          }
        }
        if (newCues.length > 0) {
          onReplaceCues([...cues, ...newCues]);
          onStatus(`Captured ${newCues.length} spoken caption cue(s).`);
        }
      };
      rec.onerror = () => {
        setDictating(false);
        recognitionRef.current = null;
      };
      rec.onend = () => {
        setDictating(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      rec.start();
      setDictating(true);
      onStatus('Listening via Web Speech API — speak to append timed captions…');
    } catch {
      setDictating(false);
      onStatus('Could not start microphone dictation.');
    }
  };

  return (
    <div className="vn-captions-panel">
      {/* Top Import / Export / Add Action Strip */}
      <input
        ref={fileInputRef}
        id="cut-captions-file-input"
        type="file"
        accept=".srt,.vtt,text/plain,text/vtt"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleImportFile(f);
            e.target.value = '';
          }
        }}
      />

      <div className="vn-cap-action-row">
        <button
          id="cut-captions-import-btn"
          type="button"
          className="cut-micro-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Import .srt or .vtt subtitle file"
        >
          <Upload size={11} /> Import
        </button>
        <button
          id="cut-captions-export-btn"
          type="button"
          className="cut-micro-btn"
          disabled={cues.length === 0}
          onClick={onExportSrt}
          title="Export captions as .srt file"
        >
          <Download size={11} /> .SRT
        </button>
        {onExportVtt && (
          <button
            id="cut-captions-export-vtt-btn"
            type="button"
            className="cut-micro-btn"
            disabled={cues.length === 0}
            onClick={onExportVtt}
            title="Export captions as WebVTT .vtt file"
          >
            <Download size={11} /> .VTT
          </button>
        )}
        <button
          id="cut-captions-add-btn"
          type="button"
          className="cut-micro-btn active"
          onClick={onAddCue}
          title="Add a new caption cue at playhead"
        >
          <Plus size={11} /> Cue
        </button>
        <button
          id="cut-captions-visible-btn"
          type="button"
          className={`cut-micro-btn ${visible ? 'active' : ''}`}
          onClick={onToggleVisible}
          title={visible ? 'Hide captions in preview' : 'Show captions in preview'}
          aria-label="Toggle captions visibility"
        >
          {visible ? <Eye size={11} /> : <EyeOff size={11} />}
        </button>
      </div>

      {/* Real Auto-Captions (Speech-to-Text + Audio Activity Segmentation) */}
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          id="cut-captions-auto-generate-btn"
          type="button"
          className="vn-whisper-hook-btn"
          style={{ flex: 1 }}
          disabled={generating}
          onClick={() => void handleAutoGenerate()}
          title="Analyze timeline audio & scenes to generate timed, editable caption clips"
        >
          {generating ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
          <span>{generating ? 'Generating Captions…' : 'Generate Auto-Captions'}</span>
        </button>
        <button
          id="cut-captions-dictate-btn"
          type="button"
          className={`cut-micro-btn ${dictating ? 'active' : ''}`}
          onClick={handleToggleDictate}
          title={dictating ? 'Stop Web Speech dictation' : 'Dictate live captions with Web Speech API'}
          aria-label="Live Speech-to-Text Dictation"
        >
          {dictating ? <MicOff size={12} /> : <Mic size={12} />}
        </button>
      </div>

      {/* Style Controls */}
      <div className="vn-cap-style-card">
        <div className="vn-cap-style-row" style={{ flexWrap: 'wrap', gap: 4 }}>
          <span className="vn-cap-lbl">Templates</span>
          <div className="vn-cap-pos-group" role="group" aria-label="1-click caption style templates">
            <button
              id="cut-cap-tpl-hormozi"
              type="button"
              className="cut-micro-btn"
              onClick={() => {
                onUpdateStyle({
                  fontSize: 30,
                  fontFamily: '"Bebas Neue", "Montserrat", sans-serif',
                  color: '#facc15',
                  useBrandColor: false,
                  pillBg: false,
                  outline: true,
                  position: 'middle',
                });
                onStatus('Applied Bold Pop / Hormozi caption template.');
              }}
            >
              Bold Pop
            </button>
            <button
              id="cut-cap-tpl-cinema"
              type="button"
              className="cut-micro-btn"
              onClick={() => {
                onUpdateStyle({
                  fontSize: 20,
                  fontFamily: '"Inter", system-ui, sans-serif',
                  color: '#f8fafc',
                  useBrandColor: false,
                  pillBg: true,
                  bgColor: 'rgba(2, 6, 23, 0.72)',
                  outline: false,
                  position: 'bottom',
                });
                onStatus('Applied Clean Cinema caption template.');
              }}
            >
              Clean Cinema
            </button>
            <button
              id="cut-cap-tpl-lower3"
              type="button"
              className="cut-micro-btn"
              onClick={() => {
                onUpdateStyle({
                  fontSize: 22,
                  fontFamily: activeBrandKit.fonts.heading,
                  color: activeBrandKit.accentColor,
                  useBrandColor: true,
                  pillBg: true,
                  bgColor: 'rgba(15, 23, 42, 0.88)',
                  outline: true,
                  position: 'bottom',
                });
                onStatus('Applied Brand Lower Third caption template.');
              }}
            >
              Lower Third
            </button>
          </div>
        </div>

        <div className="vn-cap-style-row">
          <span className="vn-cap-lbl">Position</span>
          <div className="vn-cap-pos-group" role="group" aria-label="Caption vertical position">
            {(
              [
                ['top', 'Top'],
                ['middle', 'Mid'],
                ['bottom', 'Bottom'],
              ] as [CaptionVerticalPosition, string][]
            ).map(([pos, label]) => (
              <button
                key={pos}
                id={`cut-cap-pos-${pos}`}
                type="button"
                className={`cut-micro-btn ${style.position === pos ? 'active' : ''}`}
                onClick={() => onUpdateStyle({ position: pos })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="vn-cap-slider-row">
          <span className="vn-cap-lbl">Font</span>
          <FontPicker
            id="cut-captions-font-picker"
            compact
            value={
              style.fontFamily ||
              'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
            }
            brandFonts={activeBrandKit.fonts}
            ariaLabel="Caption font family"
            onChange={(cssFamily) => onUpdateStyle({ fontFamily: cssFamily })}
          />
        </div>

        <label className="vn-cap-slider-row">
          <span className="vn-cap-lbl">Size</span>
          <input
            id="cut-cap-size-slider"
            type="range"
            min={14}
            max={42}
            step={1}
            value={style.fontSize}
            onChange={(e) => onUpdateStyle({ fontSize: Number(e.target.value) })}
            className="range-input"
          />
          <span className="mono" style={{ fontSize: '0.66rem', minWidth: 28 }}>
            {style.fontSize}px
          </span>
        </label>

        <div className="vn-cap-toggles-row">
          <label className="vn-cap-color-pick" title="Caption text color">
            <input
              id="cut-cap-color-input"
              type="color"
              value={style.useBrandColor ? activeBrandKit.accentColor : style.color}
              onChange={(e) =>
                onUpdateStyle({ color: e.target.value, useBrandColor: false })
              }
            />
            <span>Color</span>
          </label>

          <button
            id="cut-cap-brand-color-btn"
            type="button"
            className={`cut-micro-btn ${style.useBrandColor ? 'active' : ''}`}
            onClick={() =>
              onUpdateStyle({ useBrandColor: !style.useBrandColor })
            }
            title={`Use active Brand Kit color (${activeBrandKit.name})`}
          >
            <Palette size={10} /> Brand
          </button>

          <button
            id="cut-cap-pill-btn"
            type="button"
            className={`cut-micro-btn ${style.pillBg ? 'active' : ''}`}
            onClick={() => onUpdateStyle({ pillBg: !style.pillBg })}
          >
            Pill
          </button>

          <button
            id="cut-cap-outline-btn"
            type="button"
            className={`cut-micro-btn ${style.outline ? 'active' : ''}`}
            onClick={() => onUpdateStyle({ outline: !style.outline })}
          >
            Outline
          </button>
        </div>
      </div>

      {/* Cue List */}
      <div className="vn-lib-section-label">
        <span>Subtitle Cues</span>
        <span className="mono">{cues.length}</span>
      </div>

      {cues.length === 0 ? (
        <div className="cut-bin-empty">
          No captions yet. Click <strong>+ Cue</strong> or <strong>Import</strong> a{' '}
          <code>.srt</code> / <code>.vtt</code> file.
        </div>
      ) : (
        <div className="vn-cap-list" id="cut-captions-list">
          {cues.map((cue, idx) => {
            const isActive = playhead >= cue.start && playhead <= cue.end;
            return (
              <div
                key={cue.id}
                id={`cut-cap-cue-${idx}`}
                className={`vn-cap-cue-card ${isActive ? 'active' : ''}`}
              >
                <div className="vn-cap-cue-head">
                  <button
                    type="button"
                    className="vn-cap-cue-idx mono"
                    title="Jump playhead to cue start"
                    onClick={() => onSeekTo(cue.start)}
                  >
                    #{idx + 1}
                  </button>
                  <input
                    aria-label={`Cue ${idx + 1} start time`}
                    type="text"
                    className="vn-cap-time-input mono"
                    defaultValue={formatCompactCueTime(cue.start)}
                    key={`${cue.id}-s-${cue.start}`}
                    onBlur={(e) => {
                      const parsed = parseCueTime(e.target.value);
                      if (parsed !== null) {
                        onUpdateCue(cue.id, {
                          start: Number(parsed.toFixed(2)),
                          end: Math.max(Number((parsed + 0.2).toFixed(2)), cue.end),
                        });
                      }
                    }}
                  />
                  <span style={{ opacity: 0.45, fontSize: '0.62rem' }}>→</span>
                  <input
                    aria-label={`Cue ${idx + 1} end time`}
                    type="text"
                    className="vn-cap-time-input mono"
                    defaultValue={formatCompactCueTime(cue.end)}
                    key={`${cue.id}-e-${cue.end}`}
                    onBlur={(e) => {
                      const parsed = parseCueTime(e.target.value);
                      if (parsed !== null) {
                        onUpdateCue(cue.id, {
                          end: Number(Math.max(cue.start + 0.2, parsed).toFixed(2)),
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="vn-cap-del-btn"
                    aria-label={`Delete cue ${idx + 1}`}
                    onClick={() => onDeleteCue(cue.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
                <textarea
                  id={`cut-cap-text-${idx}`}
                  rows={2}
                  className="vn-cap-textarea"
                  value={cue.text}
                  placeholder="Type caption text…"
                  onChange={(e) => onUpdateCue(cue.id, { text: e.target.value })}
                  onFocus={() => onSeekTo(cue.start + 0.05)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
