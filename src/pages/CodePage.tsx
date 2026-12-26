import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  Terminal,
  Trash2,
  Cpu,
  Monitor,
  Tablet,
  Smartphone,
  Sparkles,
  Download,
  HardDrive,
  Loader2,
  Send,
  ChevronDown,
  LayoutTemplate,
  Image as ImageIcon,
  FileSearch,
  WrapText,
  Map as MapIcon,
  Wand2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore, type BrandKit } from '../utils/brainStore';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import type {
  MonacoCodeEditorHandle,
  MonacoCursorPosition,
  MonacoLanguage,
} from '../code/MonacoCodeEditor';
import '../code/code.css';

const MonacoCodeEditor = lazy(() =>
  import('../code/MonacoCodeEditor').then((m) => ({
    default: m.MonacoCodeEditor,
  })),
);

const BinaryInspectorPanel = lazy(() =>
  import('../code/BinaryInspectorPanel').then((m) => ({
    default: m.BinaryInspectorPanel,
  })),
);

type EditorTab = 'html' | 'css' | 'js';
type RuntimeMode = 'web' | 'pyodide' | 'inspector';
type PreviewViewport = 'desktop' | 'tablet' | 'mobile';

interface ConsoleEntry {
  id: number;
  level: 'log' | 'warn' | 'error';
  message: string;
}

interface CodeProjectState {
  html: string;
  css: string;
  js: string;
  pythonCode?: string;
}

interface SandboxTemplate {
  id: string;
  label: string;
  html: string;
  css: string;
  js: string;
}

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout?: (opts: { batched: (msg: string) => void }) => void;
  setStderr?: (opts: { batched: (msg: string) => void }) => void;
}

const DEFAULT_PYTHON_SNIPPET = `# Gleedwave Code — Client-Side Python (Pyodide WASM)
import math, json

def fibonacci(n):
    seq = [0, 1]
    for _ in range(max(0, n - 2)):
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

nums = fibonacci(12)
print("Fibonacci(12):", nums)
print("Golden ratio approx:", round(nums[-1] / nums[-2], 6))
print("JSON summary:", json.dumps({"count": len(nums), "sum": sum(nums), "sqrt_sum": round(math.sqrt(sum(nums)), 3)}))
`;

const PYTHON_SNIPPETS: { id: string; label: string; code: string }[] = [
  {
    id: 'fib',
    label: 'Fibonacci & Stats',
    code: DEFAULT_PYTHON_SNIPPET,
  },
  {
    id: 'palette',
    label: 'Color Contrast',
    code: `# WCAG Contrast Ratio Calculator (Pure Python)
def hex_to_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))

def rel_lum(rgb):
    def chan(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = map(chan, rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def contrast(c1, c2):
    l1, l2 = sorted([rel_lum(hex_to_rgb(c1)), rel_lum(hex_to_rgb(c2))], reverse=True)
    return round((l1 + 0.05) / (l2 + 0.05), 2)

pairs = [("#2563eb", "#ffffff"), ("#0f172a", "#38bdf8"), ("#f8fafc", "#0b1120")]
for a, b in pairs:
    ratio = contrast(a, b)
    grade = "AAA" if ratio >= 7 else ("AA" if ratio >= 4.5 else "Large Only")
    print(f"{a} on {b} -> {ratio}:1 ({grade})")
`,
  },
];

const TEMPLATES: SandboxTemplate[] = [
  {
    id: 'brand-hero',
    label: 'Brand Card',
    html: `<main class="card">
  <span class="tag">studio.gleedwave.ai · Brand Kit Synced</span>
  <h1>Local-First Sandbox</h1>
  <p>Uses live <code>--brand-primary</code>, <code>--brand-accent</code>, and typography variables injected directly from Brain.</p>
  <button id="pulse-btn">Ping Sandbox (0)</button>
</main>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: var(--brand-body-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  background: radial-gradient(circle at 20% 20%, color-mix(in srgb, var(--brand-accent, #38bdf8) 24%, #ffffff), #ffffff 68%);
  color: #0f172a;
}

.card {
  max-width: 380px;
  margin: 16px;
  padding: 28px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 22px 48px -22px rgba(15, 23, 42, 0.22);
}

.tag {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  font-weight: 600;
  color: var(--brand-primary, #2563eb);
}

h1 {
  margin: 10px 0 8px;
  font-family: var(--brand-heading-font, inherit);
  font-size: 24px;
  letter-spacing: -0.025em;
}

p {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.55;
  color: #475569;
}

code {
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(37, 99, 235, 0.09);
  color: var(--brand-primary, #2563eb);
}

button {
  padding: 10px 16px;
  border-radius: 10px;
  border: none;
  background: var(--brand-primary, #2563eb);
  color: white;
  font-weight: 600;
  cursor: pointer;
}

button:hover {
  filter: brightness(1.08);
}`,
    js: `let count = 0;
const btn = document.getElementById('pulse-btn');

btn.addEventListener('click', () => {
  count += 1;
  btn.textContent = \`Ping Sandbox (\${count})\`;
  console.log('Button clicked:', count);
});

console.log('Sandbox booted cleanly with Brand Kit CSS variables.');`,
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
const styles = getComputedStyle(document.documentElement);
const primary = styles.getPropertyValue('--brand-primary').trim() || '#2563eb';
const accent = styles.getPropertyValue('--brand-accent').trim() || '#0ea5e9';
let phase = 0;

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let layer = 0; layer < 3; layer++) {
    ctx.beginPath();
    ctx.strokeStyle = layer === 0 ? primary : layer === 1 ? accent : '#94a3b8';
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

function buildBrandCssVariables(kit: BrandKit): string {
  return `:root {
  --brand-primary: ${kit.primaryColor};
  --brand-secondary: ${kit.secondaryColor};
  --brand-accent: ${kit.accentColor};
  --brand-bg: ${kit.surfaceColor};
  --brand-text: ${kit.textColor};
  --brand-heading-font: ${kit.fonts.heading};
  --brand-body-font: ${kit.fonts.body};
}\n`;
}

function buildSrcDoc(
  html: string,
  css: string,
  js: string,
  brandCss: string,
): string {
  const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>${brandCss}${css}</style>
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

async function renderCodeCardSnapshot(
  title: string,
  codeSnippet: string,
  kit: BrandKit,
  modeLabel: string,
): Promise<Blob | null> {
  const w = 1200;
  const h = 675;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, kit.secondaryColor || '#0f172a');
  grad.addColorStop(1, kit.primaryColor || '#2563eb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Code window card
  ctx.fillStyle = 'rgba(11, 17, 32, 0.92)';
  ctx.beginPath();
  ctx.roundRect(64, 58, w - 128, h - 116, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Window traffic dots
  ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(98 + i * 22, 92, 6, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px ui-monospace, monospace';
  ctx.fillText(`${title}  ·  ${modeLabel}`, 178, 98);

  const lines = codeSnippet.split('\n').slice(0, 14);
  ctx.font = '500 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  lines.forEach((line, idx) => {
    ctx.fillStyle = '#475569';
    ctx.fillText(String(idx + 1).padStart(2, ' '), 90, 152 + idx * 32);
    ctx.fillStyle = idx === 0 ? kit.accentColor || '#38bdf8' : '#e2e8f0';
    ctx.fillText(line.slice(0, 74), 136, 152 + idx * 32);
  });

  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob((blob) => resolve(blob), 'image/png'),
  );
}

export default function CodePage() {
  const navigate = useNavigate();
  const { activeKit } = useBrainStore();

  const {
    projectName,
    setProjectName,
    data: codeState,
    setData: setCodeState,
    saveStatus,
  } = useStudioProject<CodeProjectState>({
    toolId: 'code',
    defaultName: 'Brand Card Sandbox',
    initialData: {
      html: TEMPLATES[0].html,
      css: TEMPLATES[0].css,
      js: TEMPLATES[0].js,
      pythonCode: DEFAULT_PYTHON_SNIPPET,
    },
    normalize: (raw) => {
      const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CodeProjectState>;
      return {
        html: typeof r.html === 'string' ? r.html : TEMPLATES[0].html,
        css: typeof r.css === 'string' ? r.css : TEMPLATES[0].css,
        js: typeof r.js === 'string' ? r.js : TEMPLATES[0].js,
        pythonCode:
          typeof r.pythonCode === 'string'
            ? r.pythonCode
            : DEFAULT_PYTHON_SNIPPET,
      };
    },
    getSummary: (c) => `${c.html.length + c.css.length + c.js.length} chars`,
  });

  const [runtime, setRuntime] = useState<RuntimeMode>('web');
  const [activeTab, setActiveTab] = useState<EditorTab>('html');
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [injectBrandVars, setInjectBrandVars] = useState(true);
  const [autoRun, setAutoRun] = useState(true);
  const [runNonce, setRunNonce] = useState(0);
  const [appliedCode, setAppliedCode] = useState<CodeProjectState>(codeState);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [pyLogs, setPyLogs] = useState<ConsoleEntry[]>([]);
  const [pyStatus, setPyStatus] = useState<'idle' | 'loading' | 'ready' | 'offline'>('idle');
  const [pyRunning, setPyRunning] = useState(false);
  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [wordWrap, setWordWrap] = useState(true);
  const [minimap, setMinimap] = useState(false);
  const [cursorPos, setCursorPos] = useState<MonacoCursorPosition>({ lineNumber: 1, column: 1 });

  const didMountRef = useRef(false);
  const pyodideRef = useRef<PyodideInstance | null>(null);
  const monacoRef = useRef<MonacoCodeEditorHandle | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const { html, css, js, pythonCode = DEFAULT_PYTHON_SNIPPET } = codeState;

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
      setAppliedCode({ html, css, js, pythonCode });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [html, css, js, pythonCode, autoRun]);

  const brandCss = useMemo(
    () => (injectBrandVars ? buildBrandCssVariables(activeKit) : ''),
    [injectBrandVars, activeKit],
  );

  const srcDoc = useMemo(
    () => buildSrcDoc(appliedCode.html, appliedCode.css, appliedCode.js, brandCss),
    [appliedCode, brandCss],
  );

  const handleManualRun = () => {
    setLogs([]);
    setAppliedCode({ html, css, js, pythonCode });
    setRunNonce((n) => n + 1);
  };

  const applyTemplate = (tpl: SandboxTemplate) => {
    const next: CodeProjectState = {
      html: tpl.html,
      css: tpl.css,
      js: tpl.js,
      pythonCode,
    };
    setCodeState(next);
    setLogs([]);
    setAppliedCode(next);
    setRunNonce((n) => n + 1);
  };

  const handleExportHtml = () => {
    const doc = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>${projectName}</title>\n<style>\n${brandCss}${css}\n</style>\n</head>\n<body>\n${html}\n<script>\n${js}\n</script>\n</body>\n</html>\n`;
    const slug = (projectName.trim() || 'gleedwave-sandbox')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([doc], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exported standalone ${slug}.html.`);
  };

  const handleRunPython = async () => {
    setPyRunning(true);
    const appendPy = (level: 'log' | 'warn' | 'error', message: string) => {
      setPyLogs((prev) => [
        ...prev.slice(-60),
        { id: Date.now() + Math.random(), level, message },
      ]);
    };
    setPyLogs([]);

    try {
      let py = pyodideRef.current;
      if (!py) {
        setPyStatus('loading');
        appendPy('log', 'Loading Pyodide WebAssembly runtime on-demand…');
        const pyodideUrl =
          'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs';
        const mod = (await import(/* @vite-ignore */ pyodideUrl)) as {
          loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideInstance>;
        };
        if (!mod || typeof mod.loadPyodide !== 'function') {
          throw new Error('Pyodide module loader unavailable');
        }
        py = await mod.loadPyodide({
          indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
        });
        pyodideRef.current = py;
        setPyStatus('ready');
      }

      if (py.setStdout) {
        py.setStdout({ batched: (msg) => appendPy('log', msg) });
      }
      if (py.setStderr) {
        py.setStderr({ batched: (msg) => appendPy('error', msg) });
      }

      const result = await py.runPythonAsync(pythonCode);
      if (result !== undefined && result !== null) {
        appendPy('log', String(result));
      }
    } catch (err) {
      setPyStatus('offline');
      const msg = err instanceof Error ? err.message : String(err);
      appendPy(
        'warn',
        `Pyodide runtime could not be fetched (${msg}). Verify outbound CDN access or switch back to the offline HTML/CSS/JS sandbox.`,
      );
    } finally {
      setPyRunning(false);
    }
  };

  const handleHandoff = async (target: 'canvas' | 'photo' | 'drive') => {
    setHandoffMenuOpen(false);
    const slug = (projectName.trim() || 'gleedwave-code')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    if (target === 'drive') {
      const doc = `<!doctype html>\n<html lang="en">\n<head><meta charset="UTF-8" /><title>${projectName}</title><style>${brandCss}${css}</style></head>\n<body>${html}<script>${js}</script></body>\n</html>`;
      const blob = new Blob([doc], { type: 'text/html' });
      const res = await saveBlobToGleedwaveDrive(blob, `${slug}.html`);
      showToast(res.message);
      return;
    }

    const snippet =
      runtime === 'pyodide'
        ? pythonCode
        : activeTab === 'html'
          ? html
          : activeTab === 'css'
            ? css
            : js;
    const blob = await renderCodeCardSnapshot(
      projectName || 'Code Sandbox',
      snippet,
      activeKit,
      runtime === 'pyodide' ? 'Python (Pyodide)' : activeTab.toUpperCase(),
    );
    if (!blob) return;

    const id = await createStudioHandoff({
      sourceTool: 'code',
      targetTool: target,
      mode: target === 'canvas' ? 'layer' : 'replace',
      name: `${slug}-card.png`,
      blob,
    });
    navigate(
      target === 'canvas'
        ? `/design/edit?handoff=${encodeURIComponent(id)}`
        : `/photo?handoff=${encodeURIComponent(id)}`,
    );
  };

  const editorValue = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const setEditorValue = (next: string) => {
    setCodeState((prev) => ({ ...prev, [activeTab]: next }));
  };
  const activeMonacoLang: MonacoLanguage =
    activeTab === 'html' ? 'html' : activeTab === 'css' ? 'css' : 'javascript';
  const currentExportDoc = useMemo(
    () =>
      `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>${projectName}</title>\n<style>\n${brandCss}${css}\n</style>\n</head>\n<body>\n${html}\n<script>\n${js}\n</script>\n</body>\n</html>\n`,
    [projectName, brandCss, css, html, js],
  );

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
              <Cpu size={13} /> Python
            </button>
            <button
              id="code-runtime-inspector"
              type="button"
              className={`btn btn-sm ${runtime === 'inspector' ? 'btn-active' : ''}`}
              onClick={() => setRuntime('inspector')}
              title="Inspect binaries, WebAssembly modules, archives, or your current bundle via Rust WASM"
            >
              <FileSearch size={13} /> Inspector
            </button>
            {runtime === 'web' && (
              <>
                <button
                  id="code-brand-css-toggle"
                  type="button"
                  className={`btn btn-sm ${injectBrandVars ? 'btn-active' : ''}`}
                  onClick={() => {
                    setInjectBrandVars((v) => !v);
                    setRunNonce((n) => n + 1);
                  }}
                  title={`Inject Brain Brand Kit CSS vars (${activeKit.name})`}
                >
                  <Sparkles size={13} /> Brand CSS
                </button>
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    id={`code-tpl-${tpl.id}`}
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
                  title="Reset to starter template"
                >
                  <RotateCcw size={13} />
                </button>
              </>
            )}

            <div className="studio-handoff-anchor">
              <button
                id="code-handoff-menu-btn"
                type="button"
                className="btn btn-sm"
                onClick={() => setHandoffMenuOpen((v) => !v)}
                aria-expanded={handoffMenuOpen}
              >
                <Send size={13} /> Send to <ChevronDown size={12} />
              </button>
              {handoffMenuOpen && (
                <div className="studio-handoff-menu" role="menu">
                  <div className="studio-handoff-head">Cross-App Handoff</div>
                  <button
                    id="code-send-canvas-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('canvas')}
                  >
                    <LayoutTemplate size={14} />
                    <span>
                      <strong>Send Code Card to Design</strong>
                      <small>Place branded snippet visual onto artboard</small>
                    </span>
                  </button>
                  <button
                    id="code-send-photo-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('photo')}
                  >
                    <ImageIcon size={14} />
                    <span>
                      <strong>Touch Up Card in Photo</strong>
                      <small>Add filters, grain or watermark</small>
                    </span>
                  </button>
                  <div className="studio-handoff-sep" />
                  <button
                    id="code-save-drive-btn"
                    type="button"
                    className="studio-handoff-item"
                    onClick={() => void handleHandoff('drive')}
                  >
                    <HardDrive size={14} />
                    <span>
                      <strong>Save HTML to Drive</strong>
                      <small>Upload standalone build to drive.gleedwave.ai</small>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        }
        exportId="code-export-btn"
        exportLabel="Export HTML"
        onExport={handleExportHtml}
      />

      {runtime === 'inspector' ? (
        <Suspense
          fallback={
            <div className="code-monaco-fallback">
              <Loader2 size={16} className="spin" /> Loading Gleedwave Code Binary Inspector…
            </div>
          }
        >
          <BinaryInspectorPanel
            projectName={projectName}
            currentBundleHtml={currentExportDoc}
            currentPythonCode={pythonCode}
          />
        </Suspense>
      ) : runtime === 'pyodide' ? (
        <div className="code-split">
          <section className="code-editor-pane" aria-label="Python Pyodide editor">
            <div className="code-tabs">
              <div className="code-tab-list">
                <span className="code-tab active">main.py</span>
                {PYTHON_SNIPPETS.map((snip) => (
                  <button
                    key={snip.id}
                    type="button"
                    className="code-tab"
                    onClick={() =>
                      setCodeState((prev) => ({ ...prev, pythonCode: snip.code }))
                    }
                  >
                    {snip.label}
                  </button>
                ))}
              </div>
              <div className="code-editor-tools">
                <button
                  type="button"
                  className={`code-editor-mini-btn ${wordWrap ? 'active' : ''}`}
                  onClick={() => setWordWrap((v) => !v)}
                  title="Toggle word wrap"
                >
                  <WrapText size={12} /> Wrap
                </button>
                <button
                  id="code-py-run-btn"
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={pyRunning}
                  onClick={() => void handleRunPython()}
                >
                  {pyRunning ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
                  {pyRunning ? 'Running…' : 'Run Python'}
                </button>
              </div>
            </div>
            <div className="code-monaco-wrap">
              <Suspense
                fallback={
                  <div className="code-monaco-fallback">
                    <Loader2 size={15} className="spin" /> Loading Monaco IDE…
                  </div>
                }
              >
                <MonacoCodeEditor
                  ref={monacoRef}
                  id="code-python-monaco"
                  value={pythonCode}
                  language="python"
                  wordWrap={wordWrap}
                  minimap={minimap}
                  ariaLabel="Python source code"
                  onChange={(next) =>
                    setCodeState((prev) => ({ ...prev, pythonCode: next }))
                  }
                  onRunShortcut={() => void handleRunPython()}
                  onCursorChange={setCursorPos}
                />
              </Suspense>
            </div>
            <div className="code-statusbar mono">
              <span className="code-statusbar-group">
                <span>Monaco IDE · Self-Hosted</span>
                <span>Python</span>
              </span>
              <span className="code-statusbar-group">
                <span>
                  Ln {cursorPos.lineNumber}, Col {cursorPos.column}
                </span>
                <span>⌘/Ctrl+Enter Run</span>
              </span>
            </div>
          </section>

          <section className="code-preview-pane" aria-label="Python WASM console">
            <div className="code-tabs">
              <span className="code-pane-title">
                <Cpu size={13} /> Pyodide WebAssembly Runtime (Lazy-Loaded)
              </span>
              <span className="chip mono">
                {pyStatus === 'ready'
                  ? 'Pyodide Ready'
                  : pyStatus === 'loading'
                    ? 'Loading WASM…'
                    : pyStatus === 'offline'
                      ? 'Offline / CDN blocked'
                      : 'On-Demand (0 KB bundle)'}
              </span>
            </div>

            <div className="code-py-output">
              {pyLogs.length === 0 ? (
                <div className="code-py-placeholder">
                  <p>
                    Click <strong>Run Python</strong> to execute pure client-side Python
                    3 via Pyodide WebAssembly (loaded on-demand so the main Studio bundle
                    stays tiny and COOP/COEP-safe).
                  </p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const blob = new Blob([pythonCode], { type: 'text/x-python' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'main.py';
                      a.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                    }}
                  >
                    <Download size={12} /> Download main.py
                  </button>
                </div>
              ) : (
                pyLogs.map((entry) => (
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
                    {entry.message}
                  </div>
                ))
              )}
            </div>
          </section>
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
              <div className="code-editor-tools">
                <button
                  id="code-wrap-toggle"
                  type="button"
                  className={`code-editor-mini-btn ${wordWrap ? 'active' : ''}`}
                  onClick={() => setWordWrap((v) => !v)}
                  title="Toggle word wrap"
                >
                  <WrapText size={12} /> Wrap
                </button>
                <button
                  id="code-minimap-toggle"
                  type="button"
                  className={`code-editor-mini-btn ${minimap ? 'active' : ''}`}
                  onClick={() => setMinimap((v) => !v)}
                  title="Toggle Monaco minimap"
                >
                  <MapIcon size={12} /> Map
                </button>
                <button
                  id="code-format-btn"
                  type="button"
                  className="code-editor-mini-btn"
                  onClick={() => monacoRef.current?.formatDocument()}
                  title="Format active document"
                >
                  <Wand2 size={12} /> Format
                </button>
                <span className="mono code-meta-badge">
                  {injectBrandVars ? `Brand: ${activeKit.name}` : 'sandbox="allow-scripts"'}
                </span>
              </div>
            </div>

            <div className="code-monaco-wrap">
              <Suspense
                fallback={
                  <div className="code-monaco-fallback">
                    <Loader2 size={15} className="spin" /> Loading Monaco IDE…
                  </div>
                }
              >
                <MonacoCodeEditor
                  ref={monacoRef}
                  id="code-editor-monaco"
                  value={editorValue}
                  language={activeMonacoLang}
                  wordWrap={wordWrap}
                  minimap={minimap}
                  ariaLabel={`${activeTab.toUpperCase()} source code`}
                  onChange={setEditorValue}
                  onRunShortcut={handleManualRun}
                  onCursorChange={setCursorPos}
                />
              </Suspense>
            </div>
            <div className="code-statusbar mono">
              <span className="code-statusbar-group">
                <span>Monaco IDE · Self-Hosted</span>
                <span>{activeMonacoLang.toUpperCase()}</span>
              </span>
              <span className="code-statusbar-group">
                <span>
                  Ln {cursorPos.lineNumber}, Col {cursorPos.column}
                </span>
                <span>⌘/Ctrl+Enter Run</span>
              </span>
            </div>
          </section>

          <section className="code-preview-pane" aria-label="Live preview">
            <div className="code-tabs">
              <span className="code-pane-title">Live Preview</span>
              <div className="code-viewport-group" role="group" aria-label="Preview viewport size">
                {(
                  [
                    ['desktop', 'Desktop', Monitor],
                    ['tablet', '768px', Tablet],
                    ['mobile', '390px', Smartphone],
                  ] as const
                ).map(([vp, label, Icon]) => (
                  <button
                    key={vp}
                    id={`code-vp-${vp}`}
                    type="button"
                    className={`code-vp-btn ${viewport === vp ? 'active' : ''}`}
                    onClick={() => setViewport(vp)}
                    title={`Preview at ${label}`}
                  >
                    <Icon size={12} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={`code-iframe-stage vp-${viewport}`}>
              <iframe
                key={runNonce}
                title="Gleedwave Code Live Preview"
                className={`code-iframe vp-${viewport}`}
                sandbox="allow-scripts"
                srcDoc={srcDoc}
              />
            </div>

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

      {toast && (
        <div className="studio-handoff-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
