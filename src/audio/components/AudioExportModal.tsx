import { useState } from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import {
  exportSessionAudio,
  slugifyFilename,
  triggerDownloadBlob,
  type ExportAudioFormat,
  type ExportBitDepth,
  type ExportSampleRate,
} from '../audioExporter';
import type { AudioStudioProjectState } from '../types';

interface AudioExportModalProps {
  open: boolean;
  sessionTitle: string;
  state: AudioStudioProjectState;
  onClose: () => void;
}

const FORMATS: { id: ExportAudioFormat; label: string; desc: string }[] = [
  { id: 'wav', label: 'WAV', desc: 'Uncompressed PCM / Float' },
  { id: 'mp3', label: 'MP3', desc: '256 kbps Stereo' },
  { id: 'flac', label: 'FLAC', desc: 'Lossless Compressed' },
  { id: 'ogg', label: 'OGG', desc: 'Vorbis Quality 6' },
];

export function AudioExportModal({
  open,
  sessionTitle,
  state,
  onClose,
}: AudioExportModalProps) {
  const [format, setFormat] = useState<ExportAudioFormat>('wav');
  const [sampleRate, setSampleRate] = useState<ExportSampleRate>(48000);
  const [bitDepth, setBitDepth] = useState<ExportBitDepth>(24);
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [doneSizeKb, setDoneSizeKb] = useState<number | null>(null);

  if (!open) return null;

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setDoneSizeKb(null);
    setProgressPct(5);
    setProgressMsg('Preparing offline audio engine…');

    try {
      const { blob, ext } = await exportSessionAudio(
        state,
        { format, sampleRate, bitDepth },
        (pct, msg) => {
          setProgressPct(pct);
          setProgressMsg(msg);
        },
      );
      const filename = `${slugifyFilename(sessionTitle)}.${ext}`;
      triggerDownloadBlob(blob, filename);
      setDoneSizeKb(Math.max(1, Math.round(blob.size / 1024)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      id="audio-export-modal"
      className="audio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Export Audio"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className="audio-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="audio-modal-head">
          <h3>Export Session</h3>
          <button
            id="audio-export-close-btn"
            type="button"
            className="audio-mini-close-btn"
            disabled={busy}
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={15} />
          </button>
        </div>

        <div className="audio-modal-body">
          {/* Format */}
          <div className="audio-modal-field">
            <span className="audio-modal-label">Format</span>
            <div className="audio-format-grid">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  id={`audio-export-fmt-${f.id}`}
                  type="button"
                  className={`audio-format-pill ${format === f.id ? 'active' : ''}`}
                  disabled={busy}
                  onClick={() => setFormat(f.id)}
                >
                  <strong>{f.label}</strong>
                  <span>{f.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sample Rate */}
          <div className="audio-modal-field">
            <span className="audio-modal-label">Sample Rate</span>
            <div className="audio-seg-tabs">
              {([44100, 48000] as ExportSampleRate[]).map((sr) => (
                <button
                  key={sr}
                  id={`audio-export-sr-${sr}`}
                  type="button"
                  className={`audio-seg-tab ${sampleRate === sr ? 'active' : ''}`}
                  disabled={busy}
                  onClick={() => setSampleRate(sr)}
                >
                  {sr === 44100 ? '44.1 kHz' : '48 kHz'}
                </button>
              ))}
            </div>
          </div>

          {/* Bit Depth */}
          <div className="audio-modal-field">
            <span className="audio-modal-label">Bit Depth</span>
            <div className="audio-seg-tabs">
              {([16, 24, 32] as ExportBitDepth[]).map((bd) => (
                <button
                  key={bd}
                  id={`audio-export-bd-${bd}`}
                  type="button"
                  className={`audio-seg-tab ${bitDepth === bd ? 'active' : ''}`}
                  disabled={busy || format !== 'wav'}
                  onClick={() => setBitDepth(bd)}
                >
                  {bd === 32 ? '32-bit float' : `${bd}-bit`}
                </button>
              ))}
            </div>
          </div>

          {/* Progress */}
          {(busy || progressPct > 0) && (
            <div className="audio-export-progress">
              <div className="audio-export-progress-head">
                <span>{progressMsg}</span>
                <span className="mono">{progressPct}%</span>
              </div>
              <div className="audio-export-bar">
                <div className="audio-export-bar-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          )}

          {doneSizeKb !== null && !busy && (
            <div id="audio-export-success" className="audio-export-success">
              <CheckCircle2 size={15} />
              <span>
                Exported {slugifyFilename(sessionTitle)}.{format} ({doneSizeKb.toLocaleString()} KB)
              </span>
            </div>
          )}

          {error && <div className="audio-error-banner">{error}</div>}
        </div>

        <div className="audio-modal-foot">
          <button
            type="button"
            className="audio-secondary-btn"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            id="audio-export-start-btn"
            type="button"
            className="audio-export-btn"
            disabled={busy}
            onClick={() => void handleExport()}
          >
            {busy ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            <span>{busy ? 'Exporting…' : `Export ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
