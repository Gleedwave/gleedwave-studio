import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, Terminal, Trash2, Cpu } from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';

type EditorTab = 'html' | 'css' | 'js';
type RuntimeMode = 'web' | 'pyodide';

interface ConsoleEntry {
  id: number;
  level: 'log' | 'warn' | 'error';
  message: string;
}

interface CodeProjectState {
  html: string;
  css: string;
  js: string;
}

interface SandboxTemplate extends CodeProjectState {
  id: string;
  label: string;
}

const TEMPLATES: SandboxTemplate[] = [
  {
    id: 'glass-card',
    label: 'Glass Card',
    html: `<main class="card">
  <span class="tag">studio.gleedwave.ai</span>
  <h1>Local-First Sandbox</h1>
  <p>Edit HTML, CSS, or JavaScript on the left to inspect live output inside a sandboxed iframe.</p>
  <button id="pulse-btn">Ping Sandbox (0)</button>
</main>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: radial-gradient(circle at 20% 20%, #e0f2fe, #ffffff 65%);
  color: #0f172a;
}

.card {
  max-width: 360px;
  padding: 28px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 20px 45px -20px rgba(15, 23, 42, 0.2);
}

.tag {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: #2563eb;
}

h1 {
  margin: 10px 0 8px;
  font-size: 22px;
  letter-spacing: -0.02em;
}

p {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.55;
  color: #475569;
}

button {
  padding: 10px 16px;
  border-radius: 10px;
  border: none;
  background: #0f172a;
  color: white;
  font-weight: 600;
  cursor: pointer;
}

button:hover {
  background: #2563eb;
}`,
    js: `let count = 0;
const btn = document.getElementById('pulse-btn');

btn.addEventListener('click', () => {
  count += 1;
  btn.textContent = \`Ping Sandbox (\${count})\`;
  console.log('Button clicked:', count);
});

console.log('Sandbox booted cleanly.');`,
  },
  {
    id: 'wave-canvas',
    label: 'Wave Canvas',
    html: `<canvas id="wave" width="460" height="260"></canvas>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #f8fafc;
}
canvas {
  width: min(92vw, 460px);
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 14px 36px -18px rgba(15, 23, 42, 0.18);
}`,
    js: `const canvas = document.getElementById('wave');
const ctx = canvas.getContext('2d');
let phase = 0;

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let layer = 0; layer < 3; layer++) {
    ctx.beginPath();
    ctx.strokeStyle = layer === 0 ? '#2563eb' : layer === 1 ? '#0ea5e9' : '#94a3b8';
    ctx.lineWidth = 2.4 - layer * 0.5;
    for (let x = 0; x <= canvas.width; x += 4) {
      const y =
        canvas.height / 2 +
        Math.sin(x * 0.02 + phase + layer * 0.9) * (34 - layer * 7) * Math.cos(x * 0.004);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  phase += 0.04;
  requestAnimationFrame(draw);
}

draw();
console.log('Wave animation running.');`,
  },
];

function buildSrcDoc(html: string, css: string, js: string): string {
  const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>${css}</style>
</head>
<body>
${html}
<script>
(function () {
  const emit = (level, args) => {
    try {
      const message = args
        .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
        .join(' ');
      parent.postMessage({ source: 'gleedwave-code-sandbox', level, message }, '*');
    } catch {}
  };
  ['log', 'warn', 'error'].forEach((level) => {
    const orig = console[level];
    console[level] = function (...args) {
      emit(level, args);
      if (orig) orig.apply(console, args);
    };
  });
  window.addEventListener('error', (event) => {
    emit('error', [event.message || 'Runtime error']);
  });
})();
</script>
<script>
try {
${safeJs}
} catch (err) {
  console.error(err && err.message ? err.message : String(err));
}
</script>
</body>
</html>`;
}

export default function CodePage() {
  const {
    projectName,
    setProjectName,
    data: codeState,
    setData: setCodeState,
    saveStatus,
  } = useStudioProject<CodeProjectState>({
    toolId: 'code',
    defaultName: 'Glass Card Sandbox',
    initialData: {
      html: TEMPLATES[0].html,
      css: TEMPLATES[0].css,
      js: TEMPLATES[0].js,
    },
    getSummary: (c) => `${c.html.length + c.css.length + c.js.length} chars`,
  });

  const [runtime, setRuntime] = useState<RuntimeMode>('web');
  const [activeTab, setActiveTab] = useState<EditorTab>('html');
  const [autoRun, setAutoRun] = useState(true);
  const [runNonce, setRunNonce] = useState(0);
  const [appliedCode, setAppliedCode] = useState<CodeProjectState>(codeState);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const didMountRef = useRef(false);

  const { html, css, js } = codeState;

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as
        | { source?: string; level?: 'log' | 'warn' | 'error'; message?: string }
        | undefined;
      if (!data || data.source !== 'gleedwave-code-sandbox') return;
      setLogs((prev) => [
        ...prev.slice(-40),
        {
          id: Date.now() + Math.random(),
          level: data.level ?? 'log',
          message: data.message ?? '',
        },
      ]);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!autoRun) return;
    const timer = window.setTimeout(() => {
      setLogs([]);
      setAppliedCode({ html, css, js });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [html, css, js, autoRun]);

  const srcDoc = useMemo(
    () => buildSrcDoc(appliedCode.html, appliedCode.css, appliedCode.js),
    [appliedCode],
  );

  const handleManualRun = () => {
    setLogs([]);
    setAppliedCode({ html, css, js });
    setRunNonce((n) => n + 1);
  };

  const applyTemplate = (tpl: SandboxTemplate) => {
    const next = { html: tpl.html, css: tpl.css, js: tpl.js };
    setCodeState(next);
    setLogs([]);
    setAppliedCode(next);
    setRunNonce((n) => n + 1);
  };

  const handleExportHtml = () => {
    const doc = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>${projectName}</title>\n<style>\n${css}\n</style>\n</head>\n<body>\n${html}\n<script>\n${js}\n</script>\n</body>\n</html>\n`;
    const slug = (projectName.trim() || 'gleedwave-sandbox')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([doc], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const editorValue = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const setEditorValue = (next: string) => {
    setCodeState((prev) => ({ ...prev, [activeTab]: next }));
  };

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="code"
        toolLabel="Code"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <button
              id="code-runtime-web"
              type="button"
              className={`btn btn-sm ${runtime === 'web' ? 'btn-active' : ''}`}
              onClick={() => setRuntime('web')}
            >
              Web
            </button>
            <button
              id="code-runtime-pyodide"
              type="button"
              className={`btn btn-sm ${runtime === 'pyodide' ? 'btn-active' : ''}`}
              onClick={() => setRuntime('pyodide')}
            >
              <Cpu size={13} /> Pyodide
            </button>
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="btn btn-sm"
                onClick={() => applyTemplate(tpl)}
              >
                {tpl.label}
              </button>
            ))}
            <button
              id="code-autorun-btn"
              type="button"
              className={`btn btn-sm ${autoRun ? 'btn-active' : ''}`}
              onClick={() => setAutoRun((v) => !v)}
            >
              Auto: {autoRun ? 'On' : 'Off'}
            </button>
            <button
              id="code-run-btn"
              type="button"
              className="btn btn-sm btn-primary"
              onClick={handleManualRun}
            >
              <Play size={13} /> Run
            </button>
            <button
              id="code-reset-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => applyTemplate(TEMPLATES[0])}
            >
              <RotateCcw size={13} />
            </button>
          </>
        }
        exportId="code-export-btn"
        exportLabel="Export HTML"
        onExport={handleExportHtml}
      />

      {runtime === 'pyodide' ? (
        <div className="workspace-body-padded">
          <div className="glass-panel" style={{ padding: 24, maxWidth: 720 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Cpu size={20} color="#2563eb" />
              <h2 style={{ margin: 0, fontSize: '1.08rem', letterSpacing: '-0.02em' }}>
                Pyodide / WebAssembly Python Runtime Slot
              </h2>
            </div>
            <p style={{ margin: '0 0 14px', color: '#475569', lineHeight: 1.6, fontSize: '0.9rem' }}>
              This workspace is served with <code>COOP: same-origin</code> and{' '}
              <code>COEP: require-corp</code>, so Pyodide can run in a dedicated
              Web Worker with <code>SharedArrayBuffer</code> support without
              blocking the UI thread.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setRuntime('web')}
            >
              Return to HTML / CSS / JS Sandbox
            </button>
          </div>
        </div>
      ) : (
        <div className="code-split">
          <section className="code-editor-pane" aria-label="Code editor">
            <div className="code-tabs">
              <div className="code-tab-list" role="tablist">
                {(['html', 'css', 'js'] as EditorTab[]).map((tab) => (
                  <button
                    key={tab}
                    id={`code-tab-${tab}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    className={`code-tab ${activeTab === tab ? 'active' : ''}`}
                    onClick={() => setActiveTab(tab)}
                  >
                    {tab.toUpperCase()}
                  </button>
                ))}
              </div>
              <span className="mono" style={{ fontSize: '0.7rem', color: '#64748b' }}>
                sandbox=&quot;allow-scripts&quot;
              </span>
            </div>

            <textarea
              id="code-editor-textarea"
              className="code-textarea"
              value={editorValue}
              onChange={(e) => setEditorValue(e.target.value)}
              spellCheck={false}
              aria-label={`${activeTab.toUpperCase()} source code`}
            />
          </section>

          <section className="code-preview-pane" aria-label="Live preview">
            <div className="code-tabs">
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155' }}>
                Live Preview
              </span>
              <span className="chip chip-live">Sandboxed iframe</span>
            </div>

            <iframe
              key={runNonce}
              title="Gleedwave Code Live Preview"
              className="code-iframe"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
            />

            <div className="code-console">
              <div className="code-console-header">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Terminal size={13} /> Console ({logs.length})
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                  onClick={() => setLogs([])}
                >
                  <Trash2 size={11} /> Clear
                </button>
              </div>
              <div className="code-console-body">
                {logs.length === 0 ? (
                  <span style={{ color: '#94a3b8' }}>
                    Console output from the sandbox will appear here…
                  </span>
                ) : (
                  logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={
                        entry.level === 'error'
                          ? 'console-line-error'
                          : entry.level === 'warn'
                            ? 'console-line-warn'
                            : ''
                      }
                    >
                      <span style={{ opacity: 0.55 }}>[{entry.level}] </span>
                      {entry.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
