import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { preloadGoogleFonts } from '../lib/googleFonts';
import { runAiSectionPrompt } from '../web/aiSectionEngine';
import { collectProjectFonts } from '../web/codeGenerator';
import { WebCanvasStage } from '../web/components/WebCanvasStage';
import { WebInspectorPanel } from '../web/components/WebInspectorPanel';
import { WebLeftDrawer } from '../web/components/WebLeftDrawer';
import { WebLeftRail } from '../web/components/WebLeftRail';
import { WebCodeViewModal, WebPublishModal } from '../web/components/WebModals';
import { WebTopBar } from '../web/components/WebTopBar';
import {
  WEB_COMPONENT_PRESETS,
  createInitialDefaultProject,
} from '../web/sectionPresets';
import {
  WEB_TEMPLATES_CATALOG,
  buildFallbackProjectForEntry,
  fetchWebTemplateSchema,
  templateSchemaToProjectState,
} from '../web/templateClient';
import {
  createSectionId,
  type WebBreakpoint,
  type WebPage,
  type WebProjectState,
  type WebRailTab,
  type WebSection,
  type WebTemplateCatalogEntry,
  type WebTextTarget,
  type WebZoomOption,
} from '../web/types';
import {
  loadActiveWebSessionFromIdb,
  parseWebProjectFile,
  saveActiveWebSessionToIdb,
} from '../web/webPersistence';
import '../web/webBuilder.css';

const THEME_STORAGE_KEY = 'gleedwave_web_theme_v1';

export default function WebPage() {
  const [searchParams] = useSearchParams();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [project, setProject] = useState<WebProjectState>(() =>
    createInitialDefaultProject(),
  );
  const [past, setPast] = useState<WebProjectState[]>([]);
  const [future, setFuture] = useState<WebProjectState[]>([]);

  const [breakpoint, setBreakpoint] = useState<WebBreakpoint>('desktop');
  const [zoom, setZoom] = useState<WebZoomOption>('85');
  const [railTab, setRailTab] = useState<WebRailTab>('templates');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true,
  );
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const [codeViewOpen, setCodeViewOpen] = useState(false);
  const [publishModal, setPublishModal] = useState<'publish' | 'share' | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState('Saved');

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiToast, setAiToast] = useState<string | null>(null);
  const [aiHistory, setAiHistory] = useState<string[]>([]);

  const projectRef = useRef(project);
  projectRef.current = project;

  useEffect(() => {
    document.title = `${project.projectTitle} — Gleedwave Web`;
  }, [project.projectTitle]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const commitProject = useCallback(
    (updater: (prev: WebProjectState) => WebProjectState, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (recordHistory) {
          setPast((p) => [...p.slice(-39), prev]);
          setFuture([]);
        }
        setSaveStatus('Unsaved…');
        return next;
      });
    },
    [],
  );

  // Hydrate from IndexedDB or `?template=<id>` on mount
  useEffect(() => {
    let active = true;
    const requestedTpl = searchParams.get('template');
    void (async () => {
      if (requestedTpl) {
        const found = WEB_TEMPLATES_CATALOG.find((t) => t.id === requestedTpl);
        if (found) {
          const schema = await fetchWebTemplateSchema(found);
          if (!active) return;
          setProject(
            schema
              ? templateSchemaToProjectState(schema)
              : buildFallbackProjectForEntry(found),
          );
          return;
        }
      }
      const restored = await loadActiveWebSessionFromIdb();
      if (active && restored?.state) {
        setProject(restored.state);
        setSaveStatus('Restored');
      }
    })();
    return () => {
      active = false;
    };
  }, [searchParams]);

  // Preload active Google Fonts COEP-safely whenever project fonts change
  const usedFonts = useMemo(() => collectProjectFonts(project), [project]);
  useEffect(() => {
    preloadGoogleFonts(usedFonts);
  }, [usedFonts]);

  // IndexedDB 30-second auto-save interval + debounced save on edits
  useEffect(() => {
    const id = window.setInterval(() => {
      void saveActiveWebSessionToIdb(projectRef.current).then((ok) => {
        if (ok) setSaveStatus('Auto-saved');
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void saveActiveWebSessionToIdb(project).then((ok) => {
        if (ok) setSaveStatus('Saved');
      });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [project]);

  // Keyboard shortcuts (Undo / Redo)
  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [projectRef.current, ...f.slice(0, 39)]);
      setProject(previous);
      return prevPast.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-39), projectRef.current]);
      setProject(next);
      return prevFuture.slice(1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullScreen) {
        e.preventDefault();
        setFullScreen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isField) return;
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFullScreen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, fullScreen]);

  const activePage: WebPage = useMemo(
    () =>
      project.pages.find((p) => p.id === project.activePageId) ??
      project.pages[0],
    [project.pages, project.activePageId],
  );

  const selectedSection: WebSection | null = useMemo(
    () =>
      activePage?.sections.find((s) => s.id === project.selectedSectionId) ??
      activePage?.sections[0] ??
      null,
    [activePage, project.selectedSectionId],
  );

  const showToast = useCallback((msg: string) => {
    setAiToast(msg);
    window.setTimeout(() => setAiToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const updateActivePageSections = useCallback(
    (updater: (sections: WebSection[]) => WebSection[]) => {
      commitProject((prev) => ({
        ...prev,
        pages: prev.pages.map((pg) =>
          pg.id === prev.activePageId
            ? { ...pg, sections: updater(pg.sections) }
            : pg,
        ),
      }));
    },
    [commitProject],
  );

  const handleSelectTemplate = useCallback(
    async (entry: WebTemplateCatalogEntry) => {
      setLoadingTemplateId(entry.id);
      try {
        const schema = await fetchWebTemplateSchema(entry);
        const nextState = schema
          ? templateSchemaToProjectState(schema)
          : buildFallbackProjectForEntry(entry);
        commitProject(() => nextState);
        showToast(`Loaded "${entry.name}" (${nextState.pages[0]?.sections.length ?? 0} sections)`);
        if (window.innerWidth <= 768) setDrawerOpen(false);
      } finally {
        setLoadingTemplateId(null);
      }
    },
    [commitProject, showToast],
  );

  const handleInsertComponent = useCallback(
    (presetId: string) => {
      const preset =
        WEB_COMPONENT_PRESETS.find((p) => p.id === presetId) ??
        WEB_COMPONENT_PRESETS[2];
      const ref = selectedSection;
      const newSec = preset.build(
        ref
          ? {
              bg: ref.fill.solidColor,
              surface: ref.fill.solidColor,
              text: ref.typography.headingColor,
              muted: ref.typography.bodyColor,
              accent: ref.typography.accentColor,
              accent2: ref.fill.gradientEnd || ref.typography.accentColor,
              border: ref.effects.borderColor,
              headingFont: ref.typography.headingFont,
              bodyFont: ref.typography.bodyFont,
            }
          : undefined,
      );
      commitProject((prev) => ({
        ...prev,
        selectedSectionId: newSec.id,
        pages: prev.pages.map((pg) => {
          if (pg.id !== prev.activePageId) return pg;
          const footerIdx = pg.sections.findIndex((s) => s.kind === 'footer');
          const nextSections = [...pg.sections];
          if (footerIdx >= 0 && newSec.kind !== 'footer') {
            nextSections.splice(footerIdx, 0, newSec);
          } else {
            nextSections.push(newSec);
          }
          return { ...pg, sections: nextSections };
        }),
      }));
      showToast(`Inserted ${preset.name}`);
    },
    [commitProject, selectedSection, showToast],
  );

  const handleReorderSections = useCallback(
    (fromIdx: number, toIdx: number) => {
      updateActivePageSections((secs) => {
        if (
          fromIdx < 0 ||
          toIdx < 0 ||
          fromIdx >= secs.length ||
          toIdx >= secs.length
        ) {
          return secs;
        }
        const copy = [...secs];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return copy;
      });
    },
    [updateActivePageSections],
  );

  const handleRunAi = useCallback(
    async (mode: 'generate' | 'edit', promptOverride?: string) => {
      const text = (promptOverride ?? aiPrompt).trim();
      if (!text) return;
      setAiBusy(true);
      try {
        const res = await runAiSectionPrompt({
          mode,
          prompt: text,
          selectedSection,
        });

        if (res.mode === 'edit' && selectedSection) {
          updateActivePageSections((secs) =>
            secs.map((s) => (s.id === selectedSection.id ? res.section : s)),
          );
        } else {
          commitProject((prev) => ({
            ...prev,
            selectedSectionId: res.section.id,
            pages: prev.pages.map((pg) => {
              if (pg.id !== prev.activePageId) return pg;
              const selIdx = pg.sections.findIndex(
                (s) => s.id === prev.selectedSectionId,
              );
              const footerIdx = pg.sections.findIndex((s) => s.kind === 'footer');
              const insertAt =
                selIdx >= 0
                  ? Math.min(selIdx + 1, footerIdx >= 0 ? footerIdx : pg.sections.length)
                  : footerIdx >= 0
                    ? footerIdx
                    : pg.sections.length;
              const copy = [...pg.sections];
              copy.splice(insertAt, 0, res.section);
              return { ...pg, sections: copy };
            }),
          }));
        }

        setAiHistory((h) => [text, ...h.slice(0, 11)]);
        setAiPrompt('');
        showToast(res.summary);
      } finally {
        setAiBusy(false);
      }
    },
    [aiPrompt, commitProject, selectedSection, showToast, updateActivePageSections],
  );

  const handleOpenProjectFile = useCallback(
    async (file: File) => {
      const parsed = await parseWebProjectFile(file);
      if (parsed) {
        commitProject(() => parsed);
        showToast(`Opened "${parsed.projectTitle}"`);
      } else {
        showToast('Invalid .gleedwave-web.json file');
      }
    },
    [commitProject, showToast],
  );

  const handleSelectRailTab = useCallback(
    (tab: WebRailTab) => {
      if (drawerOpen && railTab === tab) {
        setDrawerOpen(false);
      } else {
        setRailTab(tab);
        setDrawerOpen(true);
        setMobileInspectorOpen(false);
      }
    },
    [drawerOpen, railTab],
  );

  return (
    <div
      id="gleedwave-web-workspace"
      className={`web-ws ${theme} ${fullScreen ? 'is-fullscreen' : ''}`}
      data-theme={theme}
    >
      {!fullScreen && (
        <WebTopBar
          projectTitle={project.projectTitle}
          onChangeTitle={(title) =>
            commitProject((p) => ({ ...p, projectTitle: title }), false)
          }
          breakpoint={breakpoint}
          onChangeBreakpoint={setBreakpoint}
          zoom={zoom}
          onChangeZoom={setZoom}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          codeViewOpen={codeViewOpen}
          onToggleCodeView={() => setCodeViewOpen((v) => !v)}
          fullScreen={fullScreen}
          onToggleFullScreen={() => setFullScreen((v) => !v)}
          onOpenShare={() => setPublishModal('share')}
          onOpenPublish={() => setPublishModal('publish')}
          onOpenProjectFile={handleOpenProjectFile}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          saveStatus={saveStatus}
          onToggleMobileInspector={() => {
            setMobileInspectorOpen((v) => !v);
            setDrawerOpen(false);
          }}
        />
      )}

      {fullScreen && (
        <button
          id="web-exit-fullscreen-pill"
          type="button"
          className="web-exit-fullscreen-pill"
          onClick={() => setFullScreen(false)}
          aria-label="Exit full screen preview"
        >
          <span>Exit Full Screen</span>
          <kbd>Esc</kbd>
        </button>
      )}

      <div className="web-main-shell">
        {!fullScreen && (
          <WebLeftRail
            activeTab={railTab}
            drawerOpen={drawerOpen}
            onSelectTab={handleSelectRailTab}
            onOpenShortcuts={() =>
              showToast('Shortcuts: F Full Screen · Double-click text to edit · Ctrl+Z Undo')
            }
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          />
        )}

        {!fullScreen && (
          <WebLeftDrawer
          open={drawerOpen}
          activeTab={railTab}
          onClose={() => setDrawerOpen(false)}
          activeTemplateId={project.templateId}
          loadingTemplateId={loadingTemplateId}
          onSelectTemplate={handleSelectTemplate}
          pages={project.pages}
          activePage={activePage}
          selectedSectionId={selectedSection?.id ?? null}
          onSelectSection={(id) =>
            commitProject((p) => ({ ...p, selectedSectionId: id }), false)
          }
          onReorderSections={handleReorderSections}
          onToggleSectionVisible={(id) =>
            updateActivePageSections((secs) =>
              secs.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
            )
          }
          onToggleSectionLock={(id) =>
            updateActivePageSections((secs) =>
              secs.map((s) => (s.id === id ? { ...s, locked: !s.locked } : s)),
            )
          }
          onDuplicateSection={(id) =>
            updateActivePageSections((secs) => {
              const idx = secs.findIndex((s) => s.id === id);
              if (idx < 0) return secs;
              const clone: WebSection = {
                ...(JSON.parse(JSON.stringify(secs[idx])) as WebSection),
                id: createSectionId(secs[idx].kind),
                name: `${secs[idx].name} Copy`,
              };
              const next = [...secs];
              next.splice(idx + 1, 0, clone);
              return next;
            })
          }
          onDeleteSection={(id) =>
            updateActivePageSections((secs) =>
              secs.length > 1 ? secs.filter((s) => s.id !== id) : secs,
            )
          }
          onInsertComponent={handleInsertComponent}
          onSelectPage={(pageId) =>
            commitProject(
              (p) => {
                const pg = p.pages.find((x) => x.id === pageId);
                return {
                  ...p,
                  activePageId: pageId,
                  selectedSectionId: pg?.sections[1]?.id ?? pg?.sections[0]?.id ?? null,
                };
              },
              false,
            )
          }
          onAddPage={() => {
            const num = project.pages.length + 1;
            const newPageId = createSectionId('page');
            const newPage: WebPage = {
              id: newPageId,
              name: `Page ${num}`,
              slug: `/page-${num}`,
              sections: [
                WEB_COMPONENT_PRESETS[0].build(),
                WEB_COMPONENT_PRESETS[1].build(),
                WEB_COMPONENT_PRESETS[9].build(),
              ],
            };
            commitProject((p) => ({
              ...p,
              pages: [...p.pages, newPage],
              activePageId: newPageId,
              selectedSectionId: newPage.sections[1].id,
            }));
          }}
          onRenamePage={(pageId, name) =>
            commitProject((p) => ({
              ...p,
              pages: p.pages.map((pg) =>
                pg.id === pageId
                  ? {
                      ...pg,
                      name,
                      slug:
                        pg.slug === '/'
                          ? '/'
                          : `/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page'}`,
                    }
                  : pg,
              ),
            }))
          }
          onDuplicatePage={(pageId) =>
            commitProject((p) => {
              const target = p.pages.find((x) => x.id === pageId);
              if (!target) return p;
              const cloned: WebPage = {
                ...(JSON.parse(JSON.stringify(target)) as WebPage),
                id: createSectionId('page'),
                name: `${target.name} Copy`,
                slug: `${target.slug === '/' ? '/home' : target.slug}-copy`,
              };
              return { ...p, pages: [...p.pages, cloned], activePageId: cloned.id };
            })
          }
          onDeletePage={(pageId) =>
            commitProject((p) => {
              if (p.pages.length <= 1) return p;
              const nextPages = p.pages.filter((x) => x.id !== pageId);
              const nextActive =
                p.activePageId === pageId ? nextPages[0].id : p.activePageId;
              return { ...p, pages: nextPages, activePageId: nextActive };
            })
          }
          onReorderPages={(fromIdx, toIdx) =>
            commitProject((p) => {
              const copy = [...p.pages];
              const [moved] = copy.splice(fromIdx, 1);
              copy.splice(toIdx, 0, moved);
              return { ...p, pages: copy };
            })
          }
          onApplyAssetImage={(url, label) => {
            if (!selectedSection) return;
            updateActivePageSections((secs) =>
              secs.map((s) =>
                s.id === selectedSection.id
                  ? { ...s, content: { ...s.content, imageUrl: url } }
                  : s,
              ),
            );
            showToast(`Applied "${label}" to ${selectedSection.name}`);
          }}
          customCss={project.customCss}
          onChangeCustomCss={(css) =>
            commitProject((p) => ({ ...p, customCss: css }), false)
          }
          onOpenCodeView={() => setCodeViewOpen(true)}
          aiHistory={aiHistory}
          onQuickAiPrompt={(prompt) => {
            setAiPrompt(prompt);
            void handleRunAi('generate', prompt);
          }}
        />
        )}

        <WebCanvasStage
          siteDomain={project.siteDomain}
          siteTheme={project.siteTheme}
          page={activePage}
          breakpoint={breakpoint}
          zoom={fullScreen ? '100' : zoom}
          fullScreen={fullScreen}
          selectedSectionId={selectedSection?.id ?? null}
          onSelectSection={(id, el?: WebTextTarget) =>
            commitProject(
              (p) => ({
                ...p,
                selectedSectionId: id,
                selectedElement: el ?? p.selectedElement,
              }),
              false,
            )
          }
          onUpdateSectionContent={(sectionId, patch) =>
            updateActivePageSections((secs) =>
              secs.map((s) =>
                s.id === sectionId
                  ? { ...s, content: { ...s.content, ...patch } }
                  : s,
              ),
            )
          }
          aiPrompt={aiPrompt}
          onChangeAiPrompt={setAiPrompt}
          aiBusy={aiBusy}
          aiToast={aiToast}
          onRunAi={(mode) => void handleRunAi(mode)}
          customCss={project.customCss}
        />

        {!fullScreen && (
          <WebInspectorPanel
            section={selectedSection}
            selectedElement={project.selectedElement}
            onSelectElement={(el) =>
              commitProject((p) => ({ ...p, selectedElement: el }), false)
            }
            onUpdateSection={(updater) => {
              if (!selectedSection) return;
              updateActivePageSections((secs) =>
                secs.map((s) => (s.id === selectedSection.id ? updater(s) : s)),
              );
            }}
            mobileOpen={mobileInspectorOpen}
            onCloseMobile={() => setMobileInspectorOpen(false)}
          />
        )}
      </div>

      <WebCodeViewModal
        open={codeViewOpen}
        onClose={() => setCodeViewOpen(false)}
        project={project}
        onUpdateCustomCss={(css) =>
          commitProject((p) => ({ ...p, customCss: css }), false)
        }
      />

      <WebPublishModal
        open={publishModal !== null}
        mode={publishModal ?? 'publish'}
        onClose={() => setPublishModal(null)}
        project={project}
        onOpenProjectFile={handleOpenProjectFile}
      />
    </div>
  );
}
