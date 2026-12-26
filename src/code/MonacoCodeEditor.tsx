import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

export type MonacoLanguage = 'html' | 'css' | 'javascript' | 'python' | 'json';

export interface MonacoCursorPosition {
  lineNumber: number;
  column: number;
}

export interface MonacoCodeEditorHandle {
  formatDocument: () => void;
  focus: () => void;
}

interface MonacoCodeEditorProps {
  id?: string;
  value: string;
  language: MonacoLanguage;
  wordWrap?: boolean;
  minimap?: boolean;
  ariaLabel?: string;
  onChange: (nextValue: string) => void;
  onRunShortcut?: () => void;
  onCursorChange?: (pos: MonacoCursorPosition) => void;
}

let monacoConfigured = false;

function ensureMonacoEnvironment() {
  if (monacoConfigured) return;
  monacoConfigured = true;

  const g = self as unknown as {
    MonacoEnvironment?: {
      getWorker: (_moduleId: string, label: string) => Worker;
    };
  };

  g.MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === 'json') return new JsonWorker();
      if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
      if (label === 'typescript' || label === 'javascript') return new TsWorker();
      return new EditorWorker();
    },
  };

  monaco.editor.defineTheme('gleedwave-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: '38bdf8' },
      { token: 'string', foreground: '34d399' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'tag', foreground: '60a5fa' },
      { token: 'attribute.name', foreground: '93c5fd' },
    ],
    colors: {
      'editor.background': '#0b1120',
      'editor.foreground': '#e2e8f0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94a3b8',
      'editor.lineHighlightBackground': '#111c33',
      'editor.selectionBackground': '#1d4ed84d',
      'editorCursor.foreground': '#38bdf8',
      'editorGutter.background': '#0b1120',
    },
  });

  monaco.editor.defineTheme('gleedwave-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: '2563eb' },
      { token: 'string', foreground: '059669' },
      { token: 'number', foreground: 'd97706' },
      { token: 'tag', foreground: '1d4ed8' },
      { token: 'attribute.name', foreground: '0284c7' },
    ],
    colors: {
      'editor.background': '#f8fafc',
      'editor.foreground': '#0f172a',
      'editorLineNumber.foreground': '#94a3b8',
      'editorLineNumber.activeForeground': '#334155',
      'editor.lineHighlightBackground': '#eff6ff',
      'editor.selectionBackground': '#2563eb26',
      'editorCursor.foreground': '#2563eb',
      'editorGutter.background': '#f8fafc',
    },
  });
}

function readStudioTheme(): 'gleedwave-dark' | 'gleedwave-light' {
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'light' ? 'gleedwave-light' : 'gleedwave-dark';
}

export const MonacoCodeEditor = forwardRef<MonacoCodeEditorHandle, MonacoCodeEditorProps>(
  function MonacoCodeEditor(
    {
      id,
      value,
      language,
      wordWrap = true,
      minimap = false,
      ariaLabel,
      onChange,
      onRunShortcut,
      onCursorChange,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
    const applyingExternalRef = useRef(false);

    const onChangeRef = useRef(onChange);
    const onRunRef = useRef(onRunShortcut);
    const onCursorRef = useRef(onCursorChange);
    onChangeRef.current = onChange;
    onRunRef.current = onRunShortcut;
    onCursorRef.current = onCursorChange;

    useImperativeHandle(
      ref,
      () => ({
        formatDocument() {
          const ed = editorRef.current;
          if (!ed) return;
          void ed.getAction('editor.action.formatDocument')?.run();
        },
        focus() {
          editorRef.current?.focus();
        },
      }),
      [],
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      ensureMonacoEnvironment();

      const editor = monaco.editor.create(container, {
        value,
        language,
        theme: readStudioTheme(),
        automaticLayout: true,
        fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 13,
        lineHeight: 21,
        tabSize: 2,
        insertSpaces: true,
        minimap: { enabled: minimap },
        wordWrap: wordWrap ? 'on' : 'off',
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        bracketPairColorization: { enabled: true },
        padding: { top: 12, bottom: 12 },
        ariaLabel: ariaLabel || `${language.toUpperCase()} code editor`,
        renderWhitespace: 'selection',
      });

      editorRef.current = editor;

      const contentSub = editor.onDidChangeModelContent(() => {
        if (applyingExternalRef.current) return;
        onChangeRef.current(editor.getValue());
      });

      const cursorSub = editor.onDidChangeCursorPosition((e) => {
        onCursorRef.current?.({
          lineNumber: e.position.lineNumber,
          column: e.position.column,
        });
      });

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        onRunRef.current?.();
      });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        onRunRef.current?.();
      });

      const themeObserver = new MutationObserver(() => {
        monaco.editor.setTheme(readStudioTheme());
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });

      return () => {
        themeObserver.disconnect();
        contentSub.dispose();
        cursorSub.dispose();
        editor.dispose();
        editorRef.current = null;
      };
      // Create once per mount; value/language/options are updated incrementally below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      const model = editor.getModel();
      if (!model) return;
      if (model.getLanguageId() !== language) {
        monaco.editor.setModelLanguage(model, language);
      }
    }, [language]);

    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (editor.getValue() !== value) {
        applyingExternalRef.current = true;
        try {
          editor.setValue(value);
        } finally {
          applyingExternalRef.current = false;
        }
      }
    }, [value]);

    useEffect(() => {
      editorRef.current?.updateOptions({
        wordWrap: wordWrap ? 'on' : 'off',
        minimap: { enabled: minimap },
        ariaLabel: ariaLabel || `${language.toUpperCase()} code editor`,
      });
    }, [wordWrap, minimap, ariaLabel, language]);

    return (
      <div
        id={id}
        ref={containerRef}
        className="code-monaco-host"
        data-monaco-ready="true"
        data-monaco-language={language}
      />
    );
  },
);
