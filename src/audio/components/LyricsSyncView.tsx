import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Download,
  Film,
  Hand,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AudioEntitlementConfig } from '../audioEntitlements';
import {
  isSectionTagLine,
  lyricsToPlainText,
  parseLyricsFile,
  syncLinesFromPlainText,
} from '../lyricsUtils';
import {
  SECTION_TAGS,
  formatTimecode,
  type LyricLine,
} from '../types';

interface LyricsSyncViewProps {
  lyrics: LyricLine[];
  currentTimeSec: number;
  isPlaying: boolean;
  entitlements: AudioEntitlementConfig;
  aiBusy: boolean;
  onUpdateLyrics: (next: LyricLine[]) => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onDownloadFormat: (format: 'lrc' | 'srt' | 'vtt') => void;
  onSendToCut: () => void;
  onAiAutoSync: () => void;
}

export function LyricsSyncView({
  lyrics,
  currentTimeSec,
  isPlaying,
  entitlements,
  aiBusy,
  onUpdateLyrics,
  onTogglePlay,
  onSeek,
  onDownloadFormat,
  onSendToCut,
  onAiAutoSync,
}: LyricsSyncViewProps) {
  const importRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState(() => lyricsToPlainText(lyrics));
  const [tapCursor, setTapCursor] = useState(0);

  // Sync textarea when lyrics change externally (import / project load)
  useEffect(() => {
    const joined = lyricsToPlainText(lyrics);
    setRawText((prev) => (prev === joined ? prev : joined));
  }, [lyrics]);

  const handleTextChange = (nextText: string) => {
    setRawText(nextText);
    onUpdateLyrics(syncLinesFromPlainText(nextText, lyrics));
  };

  const insertTag = (tag: string) => {
    const next = `${rawText.trimEnd()}\n${tag}\n`;
    handleTextChange(next);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseLyricsFile(file.name, text);
    onUpdateLyrics(parsed);
    setRawText(lyricsToPlainText(parsed));
    setTapCursor(0);
    e.target.value = '';
  };

  const handleTapSync = () => {
    if (lyrics.length === 0) return;
    const idx = Math.min(lyrics.length - 1, tapCursor);
    const now = Number(currentTimeSec.toFixed(2));
    const updated = lyrics.map((line, i) => {
      if (i === idx) {
        return {
          ...line,
          startSec: now,
          endSec: Number((now + 3.2).toFixed(2)),
        };
      }
      if (i === idx - 1 && line.startSec !== null && now > line.startSec + 0.15) {
        return {
          ...line,
          endSec: Number((now - 0.05).toFixed(2)),
        };
      }
      return line;
    });
    onUpdateLyrics(updated);
    setTapCursor(Math.min(lyrics.length - 1, idx + 1));
  };

  const handleResetTimestamps = () => {
    onUpdateLyrics(lyrics.map((l) => ({ ...l, startSec: null, endSec: null })));
    setTapCursor(0);
  };

  // Keyboard shortcut 'T' to tap-sync while in Lyrics & Sync view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleTapSync();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Determine active karaoke line for live preview
  const singableLines = lyrics.filter((l) => !isSectionTagLine(l.text));
  let activeKaraokeIdx = -1;
  for (let i = 0; i < singableLines.length; i += 1) {
    const line = singableLines[i];
    if (line.startSec !== null) {
      const end = line.endSec ?? line.startSec + 3.5;
      if (currentTimeSec >= line.startSec && currentTimeSec <= end) {
        activeKaraokeIdx = i;
        break;
      }
      if (currentTimeSec >= line.startSec) {
        activeKaraokeIdx = i;
      }
    }
  }

  return (
    <section className="as-lyrics-workspace" aria-label="Lyrics and Tap-Sync Studio">
      {/* Left Pane: Editable Lyrics + Tag Bar + Import/Export */}
      <div className="as-lyrics-editor-pane">
        <div className="as-pane-head">
          <div>
            <strong>Lyrics Editor</strong>
            <span>Write lyrics with structural tags or import .lrc / .srt / .vtt</span>
          </div>
          <div className="as-mini-btn-row">
            <input
              ref={importRef}
              id="audio-lyrics-import-input"
              type="file"
              accept=".lrc,.srt,.vtt,.txt"
              onChange={(e) => void handleImportFile(e)}
              style={{ display: 'none' }}
            />
            <button
              id="audio-lyrics-import-btn"
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => importRef.current?.click()}
            >
              <Upload size={12} /> Import
            </button>
            <button
              id="audio-lyrics-export-lrc"
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onDownloadFormat('lrc')}
            >
              <Download size={12} /> .LRC
            </button>
            <button
              id="audio-lyrics-export-srt"
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onDownloadFormat('srt')}
            >
              <Download size={12} /> .SRT
            </button>
            <button
              id="audio-lyrics-export-vtt"
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => onDownloadFormat('vtt')}
            >
              <Download size={12} /> .VTT
            </button>
          </div>
        </div>

        <div className="as-tag-bar">
          {SECTION_TAGS.map((s) => (
            <button
              key={s.type}
              type="button"
              className="as-tag-pill"
              onClick={() => insertTag(s.tag)}
            >
              {s.tag}
            </button>
          ))}
          <button
            id="audio-lyrics-ai-sync-btn"
            type="button"
            className={`as-tag-pill as-tag-ai ${!entitlements.isPaid ? 'locked' : ''}`}
            disabled={aiBusy}
            onClick={onAiAutoSync}
          >
            {entitlements.isPaid ? <Sparkles size={11} /> : <Lock size={10} />}
            <span>AI Auto-Sync</span>
          </button>
        </div>

        <textarea
          id="audio-lyrics-textarea"
          className="as-lyrics-textarea"
          value={rawText}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="[Intro]&#10;Write or paste song lyrics here, one line per phrase…"
        />
      </div>

      {/* Right Pane: Tap-to-Sync + Live Karaoke Highlight Preview */}
      <div className="as-lyrics-sync-pane">
        {/* Live Karaoke Stage Preview */}
        <div className="as-karaoke-stage" aria-label="Live Karaoke Highlight Preview">
          <div className="as-karaoke-top">
            <span className="as-free-pill">Live Karaoke Preview</span>
            <span className="mono" style={{ fontSize: '0.75rem', opacity: 0.78 }}>
              {formatTimecode(currentTimeSec)}
            </span>
          </div>

          <div className="as-karaoke-lines">
            <div className="as-karaoke-prev">
              {activeKaraokeIdx > 0 ? singableLines[activeKaraokeIdx - 1]?.text : ' '}
            </div>
            <div id="audio-karaoke-active-line" className="as-karaoke-current">
              {activeKaraokeIdx >= 0
                ? singableLines[activeKaraokeIdx]?.text
                : singableLines[0]?.text ?? 'Press Play & tap lines below to sync lyrics'}
            </div>
            <div className="as-karaoke-next">
              {activeKaraokeIdx >= 0
                ? singableLines[activeKaraokeIdx + 1]?.text ?? ''
                : singableLines[1]?.text ?? ''}
            </div>
          </div>

          <div className="as-karaoke-controls">
            <button
              type="button"
              className="as-btn as-btn-subtle"
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{isPlaying ? 'Pause' : 'Play Track'}</span>
            </button>

            <button
              id="audio-lyrics-tap-sync-btn"
              type="button"
              className="as-btn as-btn-primary"
              onClick={handleTapSync}
            >
              <Hand size={14} />
              <span>Tap to Sync Line #{Math.min(lyrics.length, tapCursor + 1)} (T)</span>
            </button>

            <button
              type="button"
              className="as-btn as-btn-subtle"
              onClick={handleResetTimestamps}
              title="Clear all synced timestamps"
            >
              <RotateCcw size={13} />
            </button>

            <button
              id="audio-lyrics-send-cut-btn"
              type="button"
              className="as-btn as-btn-subtle"
              onClick={onSendToCut}
            >
              <Film size={13} />
              <span>Send to /cut Captions</span>
            </button>
          </div>
        </div>

        {/* Timestamped Cue Rows */}
        <div className="as-cue-list" role="list" aria-label="Timestamped lyric cues">
          {lyrics.map((line, idx) => {
            const isCursor = idx === tapCursor;
            const isTag = isSectionTagLine(line.text);
            return (
              <div
                key={line.id}
                role="listitem"
                className={`as-cue-row ${isCursor ? 'cursor' : ''} ${isTag ? 'tag-row' : ''}`}
                onClick={() => {
                  setTapCursor(idx);
                  if (line.startSec !== null) onSeek(line.startSec);
                }}
              >
                <span className="as-cue-idx mono">{idx + 1}</span>
                <button
                  type="button"
                  className="as-cue-time mono"
                  onClick={(e) => {
                    e.stopPropagation();
                    const updated = lyrics.map((l, i) =>
                      i === idx
                        ? {
                            ...l,
                            startSec: Number(currentTimeSec.toFixed(2)),
                            endSec: Number((currentTimeSec + 3).toFixed(2)),
                          }
                        : l,
                    );
                    onUpdateLyrics(updated);
                  }}
                  title="Click to stamp current playhead time"
                >
                  {line.startSec !== null ? formatTimecode(line.startSec) : '--:--.--'}
                </button>
                <span className="as-cue-text">{line.text}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
