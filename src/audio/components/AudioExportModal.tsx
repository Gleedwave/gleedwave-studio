import { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileAudio,
  FileText,
  Film,
  FolderArchive,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import {
  downloadLyricsFormat,
  exportMixdownEncoded,
  exportMixdownWav,
  exportStemsZip,
  slugifyFilename,
  triggerDownloadBlob,
} from '../audioExporter';
import type { AudioStudioProjectState } from '../types';

interface AudioExportModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  state: AudioStudioProjectState;
  onSendToCut: () => Promise<void>;
  onDesignCoverArt: () => Promise<void>;
  onSaveToDrive: () => Promise<void>;
}

export function AudioExportModal({
  open,
  onClose,
  projectName,
  state,
  onSendToCut,
  onDesignCoverArt,
  onSaveToDrive,
}: AudioExportModalProps) {
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const slug = slugifyFilename(projectName, 'gleedwave-track');

  const runExport = async (label: string, task: () => Promise<void>) => {
    setBusyLabel(label);
    setErrorMsg(null);
    setProgressPct(10);
    try {
      await task();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `${label} failed.`);
    } finally {
      setBusyLabel(null);
    }
  };

  return (
    <div
      className="as-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-export-modal-title"
      onClick={onClose}
    >
      <div className="as-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="as-modal-head">
          <div>
            <h3 id="audio-export-modal-title">Export &amp; Studio Handoffs</h3>
            <span>
              {projectName} · {state.bpm} BPM · {state.musicalKey}
            </span>
          </div>
          <button
            id="audio-export-close-btn"
            type="button"
            className="as-icon-btn"
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="as-export-grid">
          <button
            id="audio-export-wav-btn"
            type="button"
            className="as-export-card"
            disabled={Boolean(busyLabel)}
            onClick={() =>
              void runExport('WAV', async () => {
                const wav = await exportMixdownWav(state, (pct, msg) => {
                  setProgressPct(pct);
                  setStatusMessage(msg);
                });
                triggerDownloadBlob(wav, `${slug}.wav`);
                setStatusMessage(`Downloaded ${slug}.wav (16-bit lossless PCM).`);
              })
            }
          >
            <FileAudio size={18} />
            <div>
              <strong>Mixdown WAV (Lossless)</strong>
              <span>16-bit 44.1 kHz master with all Web Audio FX</span>
            </div>
            <Download size={14} />
          </button>

          <button
            id="audio-export-mp3-btn"
            type="button"
            className="as-export-card"
            disabled={Boolean(busyLabel)}
            onClick={() =>
              void runExport('MP3', async () => {
                const mp3 = await exportMixdownEncoded(state, 'mp3', (pct, msg) => {
                  setProgressPct(pct);
                  setStatusMessage(msg);
                });
                triggerDownloadBlob(mp3, `${slug}.mp3`);
                setStatusMessage(`Downloaded ${slug}.mp3 (192 kbps via ffmpeg.wasm).`);
              })
            }
          >
            <FileAudio size={18} />
            <div>
              <strong>Mixdown MP3 (192 kbps)</strong>
              <span>Client-side encoding via self-hosted ffmpeg.wasm</span>
            </div>
            <Download size={14} />
          </button>

          <button
            id="audio-export-webm-btn"
            type="button"
            className="as-export-card"
            disabled={Boolean(busyLabel)}
            onClick={() =>
              void runExport('WebM', async () => {
                const webm = await exportMixdownEncoded(state, 'webm', (pct, msg) => {
                  setProgressPct(pct);
                  setStatusMessage(msg);
                });
                triggerDownloadBlob(webm, `${slug}.webm`);
                setStatusMessage(`Downloaded ${slug}.webm (Opus audio).`);
              })
            }
          >
            <FileAudio size={18} />
            <div>
              <strong>WebM Audio (Opus)</strong>
              <span>Compact web-ready stereo stream</span>
            </div>
            <Download size={14} />
          </button>

          <button
            id="audio-export-stems-btn"
            type="button"
            className="as-export-card"
            disabled={Boolean(busyLabel)}
            onClick={() =>
              void runExport('Stems ZIP', async () => {
                const zip = await exportStemsZip(state, projectName, (pct, msg) => {
                  setProgressPct(pct);
                  setStatusMessage(msg);
                });
                triggerDownloadBlob(zip, `${slug}-stems.zip`);
                setStatusMessage(`Downloaded ${slug}-stems.zip (one WAV per track).`);
              })
            }
          >
            <FolderArchive size={18} />
            <div>
              <strong>Stems Bundle (.zip)</strong>
              <span>Separate WAV per track + synced .srt lyrics</span>
            </div>
            <Download size={14} />
          </button>
        </div>

        {/* Lyrics Export Row */}
        <div className="as-export-lyrics-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileText size={14} />
            <strong>Synced Lyrics</strong>
          </div>
          <div className="as-mini-btn-row">
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => {
                downloadLyricsFormat(state, projectName, 'lrc');
                setStatusMessage(`Downloaded ${slug}.lrc`);
              }}
            >
              Download .LRC
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => {
                downloadLyricsFormat(state, projectName, 'srt');
                setStatusMessage(`Downloaded ${slug}.srt`);
              }}
            >
              Download .SRT
            </button>
            <button
              type="button"
              className="as-btn as-btn-xs"
              onClick={() => {
                downloadLyricsFormat(state, projectName, 'vtt');
                setStatusMessage(`Downloaded ${slug}.vtt`);
              }}
            >
              Download .VTT
            </button>
          </div>
        </div>

        {/* Cross-Suite Studio Handoffs */}
        <div className="as-modal-handoffs">
          <div className="as-subhead">Studio Handoffs</div>
          <div className="as-handoff-btn-grid">
            <button
              id="audio-modal-handoff-cut"
              type="button"
              className="as-btn as-btn-primary"
              disabled={Boolean(busyLabel)}
              onClick={() =>
                void runExport('Send to /cut', async () => {
                  await onSendToCut();
                })
              }
            >
              <Film size={14} />
              <span>Send Track + Lyrics → /cut</span>
            </button>
            <button
              id="audio-modal-handoff-design"
              type="button"
              className="as-btn as-btn-subtle"
              disabled={Boolean(busyLabel)}
              onClick={() =>
                void runExport('Design Cover Art', async () => {
                  await onDesignCoverArt();
                })
              }
            >
              <ImageIcon size={14} />
              <span>Design Cover Art → /design</span>
            </button>
            <button
              id="audio-modal-handoff-drive"
              type="button"
              className="as-btn as-btn-subtle"
              disabled={Boolean(busyLabel)}
              onClick={() =>
                void runExport('Save to Drive', async () => {
                  await onSaveToDrive();
                })
              }
            >
              <CloudUpload size={14} />
              <span>Save to drive.gleedwave.ai</span>
            </button>
          </div>
        </div>

        {(busyLabel || statusMessage || errorMsg) && (
          <div
            className={`as-export-status ${errorMsg ? 'error' : ''}`}
            role="status"
          >
            {busyLabel ? (
              <>
                <Loader2 size={14} className="spin" />
                <span>
                  {statusMessage ?? `Processing ${busyLabel}…`} ({progressPct}%)
                </span>
              </>
            ) : errorMsg ? (
              <span>{errorMsg}</span>
            ) : (
              <>
                <CheckCircle2 size={14} />
                <span>{statusMessage}</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
