import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FolderOpen,
  Share2,
  X,
} from 'lucide-react';
import {
  buildExportZipBlob,
  collectProjectFonts,
  generateBaseStylesCss,
  generateReactComponentCode,
  generateSingleFileHtml,
  generateTailwindSnippet,
} from '../codeGenerator';
import {
  saveWebProjectToDrive,
  serializeWebProjectBundle,
  slugifyWebFilename,
  triggerDownloadBlob,
} from '../webPersistence';
import type { WebCodeTab, WebProjectState } from '../types';

interface WebCodeViewModalProps {
  open: boolean;
  onClose: () => void;
  project: WebProjectState;
  onUpdateCustomCss: (css: string) => void;
}

export function WebCodeViewModal({
  open,
  onClose,
  project,
  onUpdateCustomCss,
}: WebCodeViewModalProps) {
  const [tab, setTab] = useState<WebCodeTab>('html');
  const [copied, setCopied] = useState(false);
  const [liveHtmlDraft, setLiveHtmlDraft] = useState('');

  const generated = useMemo(() => {
    const html = generateSingleFileHtml(project);
    const css = generateBaseStylesCss(project);
    const tailwind = generateTailwindSnippet(project);
    const react = generateReactComponentCode(project);
    const fonts = collectProjectFonts(project);
    return { html, css, tailwind, react, fonts };
  }, [project]);

  useEffect(() => {
    if (open) {
      setLiveHtmlDraft(generated.html);
    }
  }, [open, generated.html]);

  if (!open) return null;

  const activeText =
    tab === 'html'
      ? liveHtmlDraft
      : tab === 'css'
        ? generated.css
        : tab === 'tailwind'
          ? generated.tailwind
          : generated.react;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in headless mode
    }
  };

  return (
    <div
      id="web-code-view-modal"
      className="web-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Live Code View"
      onClick={onClose}
    >
      <div className="web-code-modal" onClick={(e) => e.stopPropagation()}>
        <div className="web-modal-header">
          <div className="web-modal-title-row">
            <Code2 size={16} />
            <h3>Code View — {project.projectTitle}</h3>
            <span className="web-font-count-pill">
              Fonts: {generated.fonts.join(', ') || 'System'}
            </span>
          </div>
          <div className="web-modal-head-actions">
            <div className="web-code-tabs" role="tablist">
              {(['html', 'css', 'tailwind', 'react'] as WebCodeTab[]).map((t) => (
                <button
                  key={t}
                  id={`web-code-tab-${t}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  className={`web-code-tab ${tab === t ? 'active' : ''}`}
                  onClick={() => setTab(t)}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" className="web-top-btn" onClick={handleCopy}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              id="web-code-close-btn"
              type="button"
              className="web-icon-btn"
              aria-label="Close Code View"
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="web-code-split">
          <div className="web-code-editor-pane">
            <textarea
              id="web-code-editor-textarea"
              className="web-code-textarea"
              spellCheck={false}
              value={activeText}
              onChange={(e) => {
                if (tab === 'html') setLiveHtmlDraft(e.target.value);
                if (tab === 'css') onUpdateCustomCss(e.target.value);
              }}
            />
          </div>
          <div className="web-code-preview-pane">
            <div className="web-code-preview-bar">Live Isolated Preview (srcDoc)</div>
            <iframe
              title="Live HTML Code Preview"
              className="web-code-iframe"
              sandbox="allow-scripts"
              srcDoc={liveHtmlDraft}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface WebPublishModalProps {
  open: boolean;
  mode: 'publish' | 'share';
  onClose: () => void;
  project: WebProjectState;
  onOpenProjectFile: (file: File) => void;
}

export function WebPublishModal({
  open,
  mode,
  onClose,
  project,
  onOpenProjectFile,
}: WebPublishModalProps) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const slug = slugifyWebFilename(project.projectTitle);
  const fonts = collectProjectFonts(project);

  const handleDownloadHtml = () => {
    const html = generateSingleFileHtml(project);
    triggerDownloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slug}.html`);
    setStatus(`Exported clean single-file ${slug}.html (with ${fonts.length} Google Font link${fonts.length === 1 ? '' : 's'}).`);
  };

  const handleDownloadZip = () => {
    const zipBlob = buildExportZipBlob(project);
    triggerDownloadBlob(zipBlob, `${slug}-bundle.zip`);
    setStatus(`Exported ${slug}-bundle.zip (${project.pages.length} HTML pages + styles.css + gleedwave-web.json).`);
  };

  const handleSaveDrive = async () => {
    setBusy(true);
    try {
      const res = await saveWebProjectToDrive(project);
      setStatus(
        res.savedToDrive
          ? `Saved ${res.filename} to drive.gleedwave.ai.`
          : `Downloaded ${res.filename} locally (ready to upload to drive.gleedwave.ai).`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadJson = () => {
    const { blob, filename } = serializeWebProjectBundle(project);
    triggerDownloadBlob(blob, filename);
    setStatus(`Downloaded ${filename}.`);
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/web?template=${encodeURIComponent(project.templateId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Ignore in headless environments
    }
    setStatus(`Copied share link: ${shareUrl}`);
  };

  return (
    <div
      id="web-publish-modal"
      className="web-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'share' ? 'Share Website' : 'Publish & Export Website'}
      onClick={onClose}
    >
      <div className="web-publish-card" onClick={(e) => e.stopPropagation()}>
        <div className="web-modal-header">
          <div className="web-modal-title-row">
            {mode === 'share' ? <Share2 size={16} /> : <CloudUpload size={16} />}
            <h3>{mode === 'share' ? 'Share Project' : 'Publish & Export Website'}</h3>
          </div>
          <button
            type="button"
            className="web-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <p className="web-modal-sub">
          {project.projectTitle} · {project.pages.length} page
          {project.pages.length === 1 ? '' : 's'} · Fonts:{' '}
          <strong>{fonts.join(', ') || 'System'}</strong>
        </p>

        <div className="web-export-grid">
          <button
            id="web-export-html-btn"
            type="button"
            className="web-export-tile"
            onClick={handleDownloadHtml}
          >
            <FileCode2 size={18} />
            <strong>Single-File HTML</strong>
            <span>Clean standalone .html with Google Fonts</span>
          </button>

          <button
            id="web-export-zip-btn"
            type="button"
            className="web-export-tile"
            onClick={handleDownloadZip}
          >
            <FileArchive size={18} />
            <strong>Download ZIP Bundle</strong>
            <span>Multi-page HTML + styles.css + project JSON</span>
          </button>

          <button
            id="web-export-drive-btn"
            type="button"
            className="web-export-tile"
            disabled={busy}
            onClick={handleSaveDrive}
          >
            <CloudUpload size={18} />
            <strong>Save to Gleedwave Drive</strong>
            <span>Sync .gleedwave-web.json to drive.gleedwave.ai</span>
          </button>

          <button
            id="web-export-json-btn"
            type="button"
            className="web-export-tile"
            onClick={handleDownloadJson}
          >
            <Download size={18} />
            <strong>Download Project File</strong>
            <span>Local .gleedwave-web.json backup</span>
          </button>
        </div>

        <div className="web-publish-footer">
          <button
            type="button"
            className="web-top-btn"
            onClick={handleCopyShareLink}
          >
            <Share2 size={13} />
            <span>Copy Template Link</span>
          </button>

          <label className="web-top-btn" style={{ cursor: 'pointer' }}>
            <FolderOpen size={13} />
            <span>Open .gleedwave-web.json</span>
            <input
              type="file"
              accept=".json,.gleedwave-web.json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onOpenProjectFile(f);
                  onClose();
                }
              }}
            />
          </label>

          <a
            href="https://drive.gleedwave.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="web-top-btn"
          >
            <span>Open Drive</span>
            <ExternalLink size={12} />
          </a>
        </div>

        {status && <div className="web-export-status">{status}</div>}
      </div>
    </div>
  );
}
