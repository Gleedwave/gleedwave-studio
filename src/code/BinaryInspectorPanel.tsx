import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Binary,
  Check,
  Code2,
  Copy,
  FileSearch,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import {
  ensureCodeInspectorWasm,
  inspectBytesWithWasm,
  type CodeInspectionReport,
} from './wasmInspectorBridge';

interface BinaryInspectorPanelProps {
  projectName: string;
  currentBundleHtml: string;
  currentPythonCode: string;
}

const MAX_INSPECT_BYTES = 64 * 1024 * 1024;

/** Builds a minimal valid 64-byte ELF64 x86-64 executable header for instant testing. */
function makeSampleElf64Header(): Uint8Array {
  const buf = new Uint8Array(128);
  // e_ident: \x7fELF, 64-bit, little-endian, version 1, SysV ABI
  buf.set([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00], 0);
  const view = new DataView(buf.buffer);
  view.setUint16(16, 2, true); // ET_EXEC
  view.setUint16(18, 0x3e, true); // EM_X86_64
  view.setUint32(20, 1, true); // EV_CURRENT
  view.setBigUint64(24, 0x401000n, true); // e_entry
  view.setBigUint64(32, 64n, true); // e_phoff
  view.setUint16(52, 64, true); // e_ehsize
  view.setUint16(54, 56, true); // e_phentsize
  view.setUint16(56, 1, true); // e_phnum
  // Single PT_LOAD program header at offset 64
  view.setUint32(64, 1, true); // p_type = PT_LOAD
  view.setUint32(68, 5, true); // p_flags = PF_R | PF_X
  return buf;
}

export function BinaryInspectorPanel({
  projectName,
  currentBundleHtml,
  currentPythonCode,
}: BinaryInspectorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineSource, setEngineSource] = useState<'r2' | 'local' | 'none'>('none');
  const [wasmKiB, setWasmKiB] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<CodeInspectionReport | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);

  const bootEngine = useCallback(async () => {
    setEngineStatus('loading');
    setErrorMsg(null);
    try {
      const loaded = await ensureCodeInspectorWasm();
      setEngineSource(loaded.source);
      setWasmKiB(Math.round(loaded.wasmBytes / 1024));
      setEngineStatus('ready');
    } catch (err) {
      setEngineStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not load Gleedwave Code WASM Inspector.',
      );
    }
  }, []);

  useEffect(() => {
    void bootEngine();
  }, [bootEngine]);

  const runBytes = useCallback(async (name: string, bytes: Uint8Array) => {
    if (bytes.byteLength > MAX_INSPECT_BYTES) {
      setErrorMsg(
        `${name} exceeds the 64 MiB browser inspection cap (${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MiB).`,
      );
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await inspectBytesWithWasm(name, bytes);
      setEngineSource(res.source);
      setWasmKiB(Math.round(res.wasmBytes / 1024));
      setEngineStatus('ready');
      setReport(res.report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Inspection failed.');
    } finally {
      setBusy(false);
    }
  }, []);

  const handleFilePicked = useCallback(
    async (file: File) => {
      const ab = await file.arrayBuffer();
      await runBytes(file.name, new Uint8Array(ab));
    },
    [runBytes],
  );

  const handleInspectSandboxHtml = () => {
    const slug = (projectName.trim() || 'gleedwave-sandbox')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    void runBytes(`${slug}.html`, new TextEncoder().encode(currentBundleHtml));
  };

  const handleInspectPython = () => {
    void runBytes('main.py', new TextEncoder().encode(currentPythonCode));
  };

  const handleInspectSampleElf = () => {
    void runBytes('sample-linux-x86_64.elf', makeSampleElf64Header());
  };

  const copySha256 = async () => {
    if (!report?.sha256) return;
    try {
      await navigator.clipboard.writeText(report.sha256);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const entropyPct = Math.min(100, Math.max(0, ((report?.entropyBitsPerByte ?? 0) / 8) * 100));

  return (
    <div
      id="code-inspector-panel"
      className="code-inspector-shell"
      data-inspector-engine={engineStatus === 'ready' ? 'wasm' : engineStatus}
      data-inspector-source={engineSource}
    >
      <input
        ref={fileInputRef}
        id="code-inspector-file-input"
        type="file"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFilePicked(f);
          e.target.value = '';
        }}
      />

      {/* Left Column: Dropzone & Quick Sandbox Targets */}
      <section className="code-inspector-left" aria-label="Binary and bundle input">
        <div className="code-inspector-brand-card">
          <div className="code-inspector-brand-head">
            <GleedwaveEmblem size={26} />
            <div>
              <h2>Gleedwave Code · Binary &amp; Bundle Inspector</h2>
              <p>
                Local Rust WASM triage for ELF, PE, Mach-O, WebAssembly, ZIP, bundles &amp; source
                files. Files never leave your browser.
              </p>
            </div>
          </div>
          <div className="code-inspector-badges">
            <span className="code-inspector-pill mono">
              <ShieldCheck size={12} />
              {engineStatus === 'ready'
                ? `WASM Ready (${engineSource.toUpperCase()} · ${wasmKiB} KiB)`
                : engineStatus === 'loading'
                  ? 'Loading R2 WASM…'
                  : 'WASM Offline'}
            </span>
            <span className="code-inspector-pill mono">MIT OR Apache-2.0</span>
          </div>
        </div>

        {errorMsg && (
          <div className="code-inspector-alert" role="alert">
            <span>{errorMsg}</span>
            <button type="button" className="btn btn-sm" onClick={() => void bootEngine()}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}

        <div
          id="code-inspector-dropzone"
          className={`code-inspector-dropzone ${dragOver ? 'drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFilePicked(f);
          }}
        >
          <FileSearch size={28} />
          <strong>Drop any binary, archive, WASM, or bundle here</strong>
          <span>ELF · PE/EXE · Mach-O · WASM · ZIP/APK/JAR · Source &amp; Assets</span>
          <button
            id="code-inspector-pick-btn"
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || engineStatus === 'loading'}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy ? <Loader2 size={13} className="spin" /> : <Upload size={13} />}
            <span>Open File…</span>
          </button>
        </div>

        <div className="code-inspector-quick">
          <span className="code-inspector-section-label">Quick Inspect</span>
          <button
            id="code-inspector-current-bundle-btn"
            type="button"
            className="btn btn-sm"
            disabled={busy || engineStatus !== 'ready'}
            onClick={handleInspectSandboxHtml}
          >
            <Code2 size={13} /> Inspect Current Web Bundle (.html)
          </button>
          <button
            id="code-inspector-current-python-btn"
            type="button"
            className="btn btn-sm"
            disabled={busy || engineStatus !== 'ready'}
            onClick={handleInspectPython}
          >
            <Code2 size={13} /> Inspect Current Python Script (main.py)
          </button>
          <button
            id="code-inspector-sample-elf-btn"
            type="button"
            className="btn btn-sm"
            disabled={busy || engineStatus !== 'ready'}
            onClick={handleInspectSampleElf}
          >
            <Binary size={13} /> Inspect Sample ELF64 x86-64 Header
          </button>
        </div>
      </section>

      {/* Right Column: Structured Triage & Hex Dump */}
      <section className="code-inspector-right" aria-label="Inspection results">
        {!report ? (
          <div className="code-inspector-empty">
            <Binary size={34} />
            <h3>No file inspected yet</h3>
            <p>
              Drop a local binary or click <strong>Inspect Current Web Bundle</strong> to run
              magic-byte sniffing, SHA-256 hashing, Shannon entropy analysis, and native ELF / PE /
              Mach-O triage in Rust WebAssembly.
            </p>
          </div>
        ) : (
          <div className="code-inspector-results" id="code-inspector-results">
            <header className="code-inspector-summary-card">
              <div className="code-inspector-summary-top">
                <div>
                  <h3 id="code-inspector-result-name">{report.fileName}</h3>
                  <p id="code-inspector-result-summary">{report.summary}</p>
                </div>
                <span className={`code-confidence-badge conf-${report.confidence}`}>
                  {report.confidence}
                </span>
              </div>

              <div className="code-entropy-bar">
                <div className="code-entropy-head">
                  <span>Shannon Entropy</span>
                  <span className="mono">{report.entropyBitsPerByte.toFixed(2)} / 8.00 bits/byte</span>
                </div>
                <div className="code-entropy-track">
                  <div className="code-entropy-fill" style={{ width: `${entropyPct}%` }} />
                </div>
              </div>
            </header>

            <div className="code-inspector-card">
              <div className="code-inspector-card-head">
                <span>Observed Facts</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copySha256()}
                  title="Copy SHA-256 hash"
                >
                  {copiedSha ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedSha ? 'Copied SHA-256' : 'Copy SHA-256'}</span>
                </button>
              </div>
              <dl className="code-facts-grid">
                {report.facts.map((row) => (
                  <div key={row.label} className="code-fact-row">
                    <dt>{row.label}</dt>
                    <dd className={row.label === 'SHA-256' || row.label === 'Entry point' ? 'mono' : ''}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {report.hexPreview.length > 0 && (
              <div className="code-inspector-card">
                <div className="code-inspector-card-head">
                  <span>Hex Preview (first {Math.min(256, report.sizeBytes)} bytes)</span>
                  <span className="mono">{report.detectedKind}</span>
                </div>
                <pre className="code-hex-dump mono">
                  {report.hexPreview
                    .map((r) => `${r.offset}  ${r.hex.padEnd(48, ' ')}  |${r.ascii}|`)
                    .join('\n')}
                </pre>
              </div>
            )}

            {report.nativeDetails && (
              <details className="code-inspector-card" open>
                <summary className="code-inspector-card-head">
                  <span>Native Binary Triage JSON</span>
                </summary>
                <pre className="code-json-dump mono">
                  {JSON.stringify(report.nativeDetails, null, 2)}
                </pre>
              </details>
            )}

            {report.limitations.length > 0 && (
              <div className="code-inspector-notes">
                {report.limitations.map((note, idx) => (
                  <p key={idx}>{note}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
