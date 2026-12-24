import type { ReactNode } from 'react';
import { Check, Loader2, Download } from 'lucide-react';
import { ToolIcon } from './ToolIcon';
import type { SaveStatus } from '../utils/projectStore';

interface EditorToolbarProps {
  toolId: string;
  toolLabel: string;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  saveStatus?: SaveStatus;
  badge?: ReactNode;
  actions?: ReactNode;
  exportLabel?: string;
  onExport?: () => void;
  exportDisabled?: boolean;
  exportId?: string;
}

export function EditorToolbar({
  toolId,
  toolLabel,
  projectName,
  onProjectNameChange,
  saveStatus = 'idle',
  badge,
  actions,
  exportLabel = 'Export',
  onExport,
  exportDisabled = false,
  exportId,
}: EditorToolbarProps) {
  return (
    <div className="glass-toolbar editor-toolbar-compact">
      <div className="toolbar-left">
        <div className="editor-title-cluster">
          <span className="editor-tool-pill" title={toolLabel}>
            <ToolIcon toolId={toolId} size={14} color="#2563eb" />
            <span>{toolLabel}</span>
          </span>
          <span className="editor-slash" aria-hidden="true">
            /
          </span>
          <input
            id={`project-name-${toolId}`}
            type="text"
            className="project-name-input"
            value={projectName}
            onChange={(e) => onProjectNameChange(e.target.value)}
            aria-label={`${toolLabel} project name`}
            placeholder="Untitled Project"
          />
        </div>

        {saveStatus === 'saving' && (
          <span className="save-pill">
            <Loader2 size={11} className="spin" /> Saving…
          </span>
        )}
        {saveStatus === 'saved' && (
          <span className="save-pill saved">
            <Check size={11} /> Saved
          </span>
        )}
        {badge}
      </div>

      <div className="toolbar-right">
        {actions}
        {onExport && (
          <button
            id={exportId ?? `${toolId}-export-btn`}
            type="button"
            className="btn btn-sm btn-accent"
            onClick={onExport}
            disabled={exportDisabled}
          >
            <Download size={14} /> {exportLabel}
          </button>
        )}
      </div>
    </div>
  );
}
