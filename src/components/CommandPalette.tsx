import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutGrid,
  ArrowUpRight,
  Clock,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { STUDIO_TOOLS, ECOSYSTEM_LINKS } from '../data/studioTools';
import { ToolIcon } from './ToolIcon';
import {
  listRecentProjects,
  subscribeRecentProjects,
  formatRelativeTime,
  type StudioProjectSummary,
} from '../utils/projectStore';

import { getProjectRoute } from '../utils/studioRouter';
import { WEB_TEMPLATES_CATALOG } from '../web/templateClient';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Workspace' | 'Recent Projects' | 'R2 Templates' | 'Gleedwave Ecosystem';
  label: string;
  subtitle: string;
  keywords: string;
  toolId?: string;
  externalHref?: string;
  internalPath?: string;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentProjects, setRecentProjects] = useState<StudioProjectSummary[]>(
    () => listRecentProjects(),
  );

  useEffect(() => {
    return subscribeRecentProjects(() => {
      setRecentProjects(listRecentProjects());
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const toolItems: PaletteItem[] = [
      {
        id: 'route-home',
        group: 'Workspace',
        label: 'Studio Home',
        subtitle: 'Minimalist workspace & prompt launcher',
        keywords: 'home dashboard overview projects',
        internalPath: '/',
      },
      {
        id: 'route-brand-kit',
        group: 'Workspace',
        label: 'Brand Kit',
        subtitle: 'Shared brand colors, typography & assets',
        keywords: 'brand kit palette fonts colors logo',
        internalPath: '/brand-kit',
      },
      {
        id: 'route-brain',
        group: 'Workspace',
        label: 'Brain',
        subtitle: 'Brand kits, palettes, style rules & project context',
        keywords: 'brain brand kit palette tone prompt context memory',
        internalPath: '/brain',
      },
      ...STUDIO_TOOLS.map((tool) => ({
        id: `route-${tool.id}`,
        group: 'Workspace' as const,
        label: tool.name,
        subtitle: `${tool.category} · ${tool.tagline}`,
        keywords: `${tool.name} ${tool.shortName} ${tool.category} ${tool.engine} ${tool.path}${tool.id === 'canvas' ? ' canvas design' : ''}`,
        toolId: tool.id,
        internalPath: tool.path,
      })),
    ];

    const projectItems: PaletteItem[] = recentProjects.slice(0, 8).map((proj) => {
      const tool = STUDIO_TOOLS.find((t) => t.id === proj.toolId);
      return {
        id: `proj-${proj.id}`,
        group: 'Recent Projects',
        label: proj.name,
        subtitle: `${tool?.shortName ?? proj.toolId} · ${formatRelativeTime(proj.updatedAt)}`,
        keywords: `${proj.name} ${proj.toolId} ${proj.summary ?? ''} recent project`,
        toolId: proj.toolId,
        internalPath: getProjectRoute(proj),
      };
    });

    const templateItems: PaletteItem[] = WEB_TEMPLATES_CATALOG.map((tpl) => ({
      id: `web-tpl-${tpl.id}`,
      group: 'R2 Templates',
      label: tpl.name,
      subtitle: `${tpl.category} · ${tpl.theme === 'dark' ? 'Dark' : 'Light'} · ${tpl.tagline}`,
      keywords: `${tpl.name} ${tpl.category} ${tpl.theme} ${tpl.tagline} template web r2`,
      toolId: 'web',
      internalPath: `/web?template=${encodeURIComponent(tpl.id)}`,
    }));

    const ecoItems: PaletteItem[] = ECOSYSTEM_LINKS.map((link) => ({
      id: `eco-${link.domain}`,
      group: 'Gleedwave Ecosystem',
      label: `Gleedwave ${link.label}`,
      subtitle: link.domain,
      keywords: `${link.label} ${link.domain} ${link.href} external`,
      externalHref: link.href,
    }));

    return [...toolItems, ...projectItems, ...templateItems, ...ecoItems];
  }, [recentProjects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [allItems, query]);

  const safeIndex =
    filtered.length === 0 ? 0 : Math.min(selectedIndex, filtered.length - 1);

  const runItem = (item: PaletteItem) => {
    onClose();
    setQuery('');
    setSelectedIndex(0);
    if (item.externalHref) {
      window.open(item.externalHref, '_blank', 'noopener,noreferrer');
    } else if (item.internalPath) {
      navigate(item.internalPath);
    }
  };

  if (!open) return null;

  const grouped = new Map<PaletteItem['group'], PaletteItem[]>();
  for (const item of filtered) {
    const bucket = grouped.get(item.group) ?? [];
    bucket.push(item);
    grouped.set(item.group, bucket);
  }

  let runningIndex = -1;

  return (
    <div
      id="command-palette-backdrop"
      className="modal-backdrop palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={() => {
        onClose();
        setQuery('');
      }}
    >
      <div
        className="glass-panel palette-card"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
            setQuery('');
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filtered.length > 0) {
              setSelectedIndex((prev) => (prev + 1) % filtered.length);
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (filtered.length > 0) {
              setSelectedIndex((prev) =>
                prev <= 0 ? filtered.length - 1 : prev - 1,
              );
            }
          } else if (e.key === 'Enter') {
            const target = filtered[safeIndex];
            if (target) {
              e.preventDefault();
              runItem(target);
            }
          }
        }}
      >
        <div className="palette-input-row">
          <Search size={17} color="#64748b" />
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            className="palette-input"
            placeholder="Jump to a tool, recent project, or Gleedwave app…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
          />
          <button
            type="button"
            className="btn btn-icon btn-sm"
            aria-label="Close command palette"
            onClick={() => {
              onClose();
              setQuery('');
            }}
          >
            <X size={14} />
          </button>
        </div>

        <div className="palette-results" role="listbox">
          {filtered.length === 0 ? (
            <div className="palette-empty">
              No matching tools, projects, or apps for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            Array.from(grouped.entries()).map(([groupName, items]) => (
              <div key={groupName} className="palette-group">
                <div className="palette-group-label">{groupName}</div>
                {items.map((item) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      id={`palette-item-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`palette-item ${isActive ? 'active' : ''}`}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => runItem(item)}
                    >
                      <span className="palette-item-icon">
                        {item.group === 'Recent Projects' ? (
                          <Clock size={15} />
                        ) : item.toolId ? (
                          <ToolIcon toolId={item.toolId} size={15} />
                        ) : item.externalHref ? (
                          <ArrowUpRight size={15} />
                        ) : (
                          <LayoutGrid size={15} />
                        )}
                      </span>
                      <span className="palette-item-text">
                        <span className="palette-item-title">{item.label}</span>
                        <span className="palette-item-sub">{item.subtitle}</span>
                      </span>
                      {item.externalHref ? (
                        <span className="palette-item-hint">External</span>
                      ) : isActive ? (
                        <CornerDownLeft size={13} color="#2563eb" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="palette-footer">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> navigate · <kbd>↵</kbd> open · <kbd>Esc</kbd> close
          </span>
          <span className="mono">studio.gleedwave.ai</span>
        </div>
      </div>
    </div>
  );
}
