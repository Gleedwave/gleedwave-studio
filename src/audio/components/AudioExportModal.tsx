import { useState } from 'react';
import { CheckCircle2, Download, FolderArchive, Gauge, Loader2, X } from 'lucide-react';
import {
  exportSessionAudio,
  slugifyFilename,
  triggerDownloadBlob,
  type ExportAudioFormat,
  type ExportBitDepth,
  type ExportMp3Bitrate,
  type ExportOggCodec,
  type ExportSampleRate,
} from '../audioExporter';
import {
  LUFS_TARGETS,
  type LoudnessMeasurement,
  type LufsTargetPreset,
} from '../lufsAnalyzer';
import type { AudioStudioProjectState } from '../types';

interface AudioExportModalProps {
  open: boolean;
  sessionTitle: string;
  state: AudioStudioProjectState;
  onClose: () => void;
}

const FORMATS: { id: ExportAudioFormat; label: string; desc: string }[] = [
  { id: 'wav', label: 'WAV', desc: '16/24/32-bit Float' },
  { id: 'mp3', label: 'MP3', desc: '128/192/320 kbps' },
  { id: 'flac', label: 'FLAC', desc: 'Lossless Compressed' },
  { id: 'ogg', label: 'OGG', desc: 'Vorbis / Opus' },
];

const LUFS_PRESET_KEYS: LufsTargetPreset[] = [
  'off',
  'spotify',
  'youtube',
  'podcast',
  'broadcast',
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
  const [mp3Bitrate, setMp3Bitrate] = useState<ExportMp3Bitrate>(320);
  const [oggCodec, setOggCodec] = useState<ExportOggCodec>('vorbis');
  const [lufsTarget, setLufsTarget] = useState<LufsTargetPreset>('spotify');
  const [exportStems, setExportStems] = useState(false);
  const [includeMasterFxOnStems, setIncludeMasterFxOnStems] = useState(false);

  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [doneInfo, setDoneInfo] = useState<{
    filename: string;
    sizeKb: number;
    loudness?: LoudnessMeasurement;
    appliedGainDb?: number;
    stemCount?: number;
  } | null>(null);

  if (!open) return null;

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setDoneInfo(null);
    setProgressPct(5);
    setProgressMsg('Preparing offline audio engine…');

    try {
      const result = await exportSessionAudio(
        state,
        {
          format,
          sampleRate,
          bitDepth,
          mp3Bitrate,
          oggCodec,
          lufsTarget,
          truePeakCeilingDb: -1.0,
          exportStems,
          includeMasterFxOnStems,
        },
        (pct, msg) => {
          setProgressPct(pct);
          setProgressMsg(msg);
        },
      );
      const filename = `${slugifyFilename(sessionTitle)}.${result.ext}`;
      triggerDownloadBlob(result.blob, filename);
      setDoneInfo({
        filename,
        sizeKb: Math.max(1, Math.round(result.blob.size / 1024)),
        loudness: result.loudness,
        appliedGainDb: result.appliedGainDb,
        stemCount: result.stemCount,
      });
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
      <div className="audio-modal-card wide" onClick={(e) => e.stopPropagation()}>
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
                  disabled={busy || exportStems}
                  onClick={() => setFormat(f.id)}
                >
                  <strong>{f.label}</strong>
                  <span>{f.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sample Rate + Format-specific quality */}
          <div className="audio-modal-row-2">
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

            {format === 'wav' || exportStems ? (
              <div className="audio-modal-field">
                <span className="audio-modal-label">Bit Depth</span>
                <div className="audio-seg-tabs">
                  {([16, 24, 32] as ExportBitDepth[]).map((bd) => (
                    <button
                      key={bd}
                      id={`audio-export-bd-${bd}`}
                      type="button"
                      className={`audio-seg-tab ${bitDepth === bd ? 'active' : ''}`}
                      disabled={busy}
                      onClick={() => setBitDepth(bd)}
                    >
                      {bd === 32 ? '32f' : `${bd}-bit`}
                    </button>
                  ))}
                </div>
              </div>
            ) : format === 'mp3' ? (
              <div className="audio-modal-field">
                <span className="audio-modal-label">MP3 Bitrate</span>
                <div className="audio-seg-tabs">
                  {([128, 192, 320] as ExportMp3Bitrate[]).map((br) => (
                    <button
                      key={br}
                      id={`audio-export-mp3-${br}`}
                      type="button"
                      className={`audio-seg-tab ${mp3Bitrate === br ? 'active' : ''}`}
                      disabled={busy}
                      onClick={() => setMp3Bitrate(br)}
                    >
                      {br}k
                    </button>
                  ))}
                </div>
              </div>
            ) : format === 'ogg' ? (
              <div className="audio-modal-field">
                <span className="audio-modal-label">OGG Codec</span>
                <div className="audio-seg-tabs">
                  {(['vorbis', 'opus'] as ExportOggCodec[]).map((codec) => (
                    <button
                      key={codec}
                      id={`audio-export-ogg-${codec}`}
                      type="button"
                      className={`audio-seg-tab ${oggCodec === codec ? 'active' : ''}`}
                      disabled={busy}
                      onClick={() => setOggCodec(codec)}
                    >
                      {codec === 'vorbis' ? 'Vorbis' : 'Opus'}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="audio-modal-field">
                <span className="audio-modal-label">Compression</span>
                <div className="audio-modal-static-pill mono">FLAC Lossless</div>
              </div>
            )}
          </div>

          {/* LUFS Loudness Normalization */}
          <div className="audio-modal-field">
            <div className="audio-modal-label-row">
              <span className="audio-modal-label">
                <Gauge size={13} /> Loudness Normalization (BS.1770 LUFS)
              </span>
              <span className="mono audio-ceiling-tag">True Peak Ceiling: -1.0 dBTP</span>
            </div>
            <div className="audio-lufs-grid">
              {LUFS_PRESET_KEYS.map((key) => (
                <button
                  key={key}
                  id={`audio-export-lufs-${key}`}
                  type="button"
                  className={`audio-lufs-pill ${lufsTarget === key ? 'active' : ''}`}
                  disabled={busy}
                  onClick={() => setLufsTarget(key)}
                >
                  {LUFS_TARGETS[key].shortLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Stem Delivery */}
          <div className="audio-stems-box">
            <label className="audio-stems-check">
              <input
                id="audio-export-stems-toggle"
                type="checkbox"
                checked={exportStems}
                disabled={busy}
                onChange={(e) => setExportStems(e.target.checked)}
              />
              <FolderArchive size={14} />
              <span>Export Individual Stems (.zip)</span>
            </label>
            {exportStems && (
              <label className="audio-stems-subcheck">
                <input
                  id="audio-export-stems-masterfx"
                  type="checkbox"
                  checked={includeMasterFxOnStems}
                  disabled={busy}
                  onChange={(e) => setIncludeMasterFxOnStems(e.target.checked)}
                />
                <span>Include Master EQ &amp; Bus FX on each stem</span>
              </label>
            )}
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

          {doneInfo && !busy && (
            <div id="audio-export-success" className="audio-export-success">
              <CheckCircle2 size={15} />
              <div>
                <div>
                  Exported {doneInfo.filename} ({doneInfo.sizeKb.toLocaleString()} KB)
                  {doneInfo.stemCount ? ` · ${doneInfo.stemCount} stems` : ''}
                </div>
                {doneInfo.loudness && (
                  <div className="mono audio-export-lufs-result">
                    Integrated: {doneInfo.loudness.integratedLufs.toFixed(1)} LUFS · True Peak:{' '}
                    {doneInfo.loudness.truePeakDb.toFixed(1)} dBTP
                    {doneInfo.appliedGainDb
                      ? ` (${doneInfo.appliedGainDb > 0 ? '+' : ''}${doneInfo.appliedGainDb.toFixed(1)} dB norm)`
                      : ''}
                  </div>
                )}
              </div>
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
            <span>
              {busy
                ? 'Exporting…'
                : exportStems
                  ? 'Export Stems (.zip)'
                  : `Export ${format.toUpperCase()}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
