import { useState } from 'react';
import {
  Wand2,
  X,
  AlertCircle,
  Loader2,
  Sparkles,
  Check,
} from 'lucide-react';

export interface MermaidInsertPayload {
  elements: readonly Record<string, unknown>[];
  files?: Record<string, Record<string, unknown>>;
  sketchStyle: boolean;
  templateLabel?: string;
}

interface BoardMermaidPanelProps {
  open: boolean;
  onInsert: (payload: MermaidInsertPayload) => void;
  onClose: () => void;
}

interface MermaidTemplate {
  id: string;
  label: string;
  code: string;
}

const MERMAID_TEMPLATES: MermaidTemplate[] = [
  {
    id: 'flowchart',
    label: 'Flowchart',
    code: `flowchart TD
  A[User Request] --> B{Authenticated?}
  B -->|Yes| C[Load Workspace]
  B -->|No| D[Sign In Page]
  C --> E[Render Board Canvas]
  D --> A`,
  },
  {
    id: 'sequence',
    label: 'Sequence',
    code: `sequenceDiagram
  participant User
  participant Browser
  participant EdgeAPI
  participant R2 as Cloudflare R2
  User->>Browser: Click Share Link
  Browser->>EdgeAPI: Request Snapshot
  EdgeAPI->>R2: Fetch Pack / State
  R2-->>Browser: Return Compressed JSON`,
  },
  {
    id: 'er',
    label: 'ER Diagram',
    code: `erDiagram
  WORKSPACE ||--o{ BOARD : contains
  BOARD ||--o{ ELEMENT : renders
  USER ||--o{ WORKSPACE : owns
  BOARD {
    string id
    string title
    boolean readOnly
  }`,
  },
  {
    id: 'cloud',
    label: 'Cloud Architecture',
    code: `flowchart LR
  Client[Browser Client] --> CDN[Cloudflare Edge]
  CDN --> Pages[Gleedwave Studio SPA]
  CDN --> Worker[Studio API Worker]
  Worker --> R2[(R2 Asset Bucket)]
  Worker --> D1[(D1 Database)]`,
  },
];

export function BoardMermaidPanel({
  open,
  onInsert,
  onClose,
}: BoardMermaidPanelProps) {
  const [activeTemplateId, setActiveTemplateId] = useState<string>('flowchart');
  const [code, setCode] = useState<string>(MERMAID_TEMPLATES[0].code);
  const [sketchStyle, setSketchStyle] = useState<boolean>(true);
  const [converting, setConverting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [justInserted, setJustInserted] = useState<boolean>(false);

  if (!open) return null;

  const handleSelectTemplate = (tpl: MermaidTemplate) => {
    setActiveTemplateId(tpl.id);
    setCode(tpl.code);
    setErrorMsg(null);
  };

  const handleConvertAndInsert = async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      setErrorMsg('Please enter Mermaid diagram syntax before inserting.');
      return;
    }

    setConverting(true);
    setErrorMsg(null);
    try {
      const { parseMermaidToExcalidraw } = await import(
        '@excalidraw/mermaid-to-excalidraw'
      );
      const result = await parseMermaidToExcalidraw(trimmed, {
        themeVariables: {
          fontSize: '18px',
        },
      });

      const rawElements = Array.isArray(result.elements)
        ? (result.elements as unknown as Record<string, unknown>[])
        : [];
      if (rawElements.length === 0) {
        setErrorMsg('No elements were produced from this Mermaid diagram.');
        return;
      }

      const tpl = MERMAID_TEMPLATES.find((t) => t.id === activeTemplateId);
      onInsert({
        elements: rawElements,
        files: result.files as unknown as
          | Record<string, Record<string, unknown>>
          | undefined,
        sketchStyle,
        templateLabel: tpl?.label,
      });

      setJustInserted(true);
      window.setTimeout(() => setJustInserted(false), 1800);
    } catch (err: unknown) {
      const raw =
        err instanceof Error
          ? err.message
          : 'Invalid Mermaid syntax. Please check your diagram definition.';
      // Keep error clean and concise for inline feedback
      const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 220);
      setErrorMsg(clean || 'Syntax error in Mermaid diagram.');
    } finally {
      setConverting(false);
    }
  };

  return (
    <aside
      id="board-mermaid-panel"
      className="ex-mermaid-panel"
      aria-label="Mermaid to Board converter"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Mobile bottom-sheet handle */}
      <div className="ex-library-sheet-handle" aria-hidden="true">
        <span />
      </div>

      {/* Header */}
      <div className="ex-mermaid-head">
        <div className="ex-mermaid-title">
          <Wand2 size={15} className="ex-mermaid-title-icon" />
          <span>Mermaid to Board</span>
        </div>
        <button
          id="board-mermaid-close-btn"
          type="button"
          className="ex-icon-sm"
          onClick={onClose}
          aria-label="Close Mermaid to Board"
          title="Close"
        >
          <X size={15} />
        </button>
      </div>

      {/* Starter Template Chips */}
      <div className="ex-mermaid-templates" role="group" aria-label="Starter templates">
        {MERMAID_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            id={`board-mermaid-tpl-${tpl.id}`}
            type="button"
            className={`ex-mermaid-tpl-chip ${activeTemplateId === tpl.id ? 'active' : ''}`}
            onClick={() => handleSelectTemplate(tpl)}
          >
            {tpl.label}
          </button>
        ))}
      </div>

      {/* Dark Monospace Editor */}
      <div className="ex-mermaid-editor-wrap">
        <textarea
          id="board-mermaid-editor"
          className="ex-mermaid-editor"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          spellCheck={false}
          aria-label="Mermaid diagram code"
          placeholder="flowchart TD&#10;  A[Start] --> B[End]"
        />
      </div>

      {/* Inline Syntax Error Feedback */}
      {errorMsg && (
        <div id="board-mermaid-error" className="ex-mermaid-error" role="alert">
          <AlertCircle size={14} className="ex-mermaid-error-icon" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Footer Controls */}
      <div className="ex-mermaid-footer">
        <label className="ex-mermaid-sketch-toggle" htmlFor="board-mermaid-sketch-checkbox">
          <input
            id="board-mermaid-sketch-checkbox"
            type="checkbox"
            checked={sketchStyle}
            onChange={(e) => setSketchStyle(e.target.checked)}
          />
          <span>Excalidraw hand-drawn style</span>
        </label>

        <button
          id="board-mermaid-insert-btn"
          type="button"
          className="ex-mermaid-insert-btn"
          disabled={converting}
          onClick={() => void handleConvertAndInsert()}
        >
          {converting ? (
            <>
              <Loader2 size={14} className="ex-spin" />
              <span>Converting…</span>
            </>
          ) : justInserted ? (
            <>
              <Check size={14} />
              <span>Inserted!</span>
            </>
          ) : (
            <>
              <Sparkles size={14} />
              <span>Insert to Board</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
