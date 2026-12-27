import {
  Box,
  Code2,
  FileText,
  FolderKanban,
  HelpCircle,
  LayoutTemplate,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { WebRailTab } from '../types';

interface WebLeftRailProps {
  activeTab: WebRailTab;
  drawerOpen: boolean;
  onSelectTab: (tab: WebRailTab) => void;
  onOpenShortcuts: () => void;
  onToggleTheme: () => void;
}

const RAIL_ITEMS: { id: WebRailTab; label: string; Icon: typeof LayoutTemplate }[] = [
  { id: 'templates', label: 'Templates', Icon: LayoutTemplate },
  { id: 'components', label: 'Components', Icon: Box },
  { id: 'pages', label: 'Pages', Icon: FileText },
  { id: 'assets', label: 'Assets', Icon: FolderKanban },
  { id: 'code', label: 'Code', Icon: Code2 },
  { id: 'ai', label: 'AI', Icon: Sparkles },
];

export function WebLeftRail({
  activeTab,
  drawerOpen,
  onSelectTab,
  onOpenShortcuts,
  onToggleTheme,
}: WebLeftRailProps) {
  return (
    <nav className="web-left-rail" aria-label="Web Builder Tools">
      <div className="web-rail-primary">
        {RAIL_ITEMS.map((item) => {
          const isActive = drawerOpen && activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`web-rail-${item.id}`}
              type="button"
              className={`web-rail-btn ${isActive ? 'active' : ''}`}
              aria-pressed={isActive}
              title={item.label}
              onClick={() => onSelectTab(item.id)}
            >
              <item.Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="web-rail-footer">
        <button
          id="web-rail-help"
          type="button"
          className="web-rail-mini-btn"
          title="Keyboard shortcuts & help"
          aria-label="Help"
          onClick={onOpenShortcuts}
        >
          <HelpCircle size={16} />
        </button>
        <button
          id="web-rail-settings"
          type="button"
          className="web-rail-mini-btn"
          title="Toggle Dark / Light workspace theme"
          aria-label="Workspace theme settings"
          onClick={onToggleTheme}
        >
          <Settings size={16} />
        </button>
      </div>
    </nav>
  );
}
