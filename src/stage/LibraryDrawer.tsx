import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Boxes,
  Circle,
  Cone,
  Cylinder,
  Layers,
  LayoutTemplate,
  Lightbulb,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  Sun,
  Type,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BUILTIN_STARTER_SCENES,
  STAGE_ASSET_MIME,
  fetchHdrisIndex,
  fetchModelsIndex,
  fetchScenesIndex,
  flattenModels,
  resolveStageAssetUrl,
  type LibraryHdri,
  type LibraryModel,
  type StarterScene,
} from './stageLibrary';
import {
  LIGHTING_PRESETS,
  type LightKind,
  type LightingPresetId,
  type PrimitiveKind,
} from './types';

type LibraryTab = 'models' | 'scenes' | 'lighting' | 'primitives';
type LoadState = 'loading' | 'ready' | 'offline';

export interface LibraryDrawerProps {
  onInsertModel: (model: LibraryModel) => void | Promise<void>;
  onApplyScene: (scene: StarterScene) => void | Promise<void>;
  onSelectHdri: (hdri: LibraryHdri | null) => void;
  onToggleHdriBackground: (value: boolean) => void;
  onAddPrimitive: (primitive: PrimitiveKind) => void;
  onAddLight: (kind: LightKind) => void;
  onApplyLightingPreset: (id: LightingPresetId) => void;
  activeHdriUrl: string | null | undefined;
  hdriBackground: boolean;
  activeLightingPreset: LightingPresetId;
}

const PAGE_SIZE = 48;

const PRIMITIVES: { kind: PrimitiveKind; label: string; icon: typeof Box }[] = [
  { kind: 'box', label: 'Box', icon: Box },
  { kind: 'sphere', label: 'Sphere', icon: Circle },
  { kind: 'cylinder', label: 'Cylinder', icon: Cylinder },
  { kind: 'cone', label: 'Cone', icon: Cone },
  { kind: 'torus', label: 'Torus', icon: Shapes },
  { kind: 'torusKnot', label: 'Torus Knot', icon: Sparkles },
  { kind: 'plane', label: 'Plane', icon: Layers },
  { kind: 'text3d', label: '3D Text', icon: Type },
  { kind: 'cyclorama', label: 'Cyclorama', icon: LayoutTemplate },
];

const LIGHTS: { kind: LightKind; label: string }[] = [
  { kind: 'area', label: 'Key Softbox' },
  { kind: 'point', label: 'Point Light' },
  { kind: 'spot', label: 'Spot Light' },
  { kind: 'directional', label: 'Directional' },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const Thumb = memo(function Thumb({ src, alt, fallback }: { src?: string; alt: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="stage-lib-thumb-fallback" aria-hidden="true">
        {fallback}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      crossOrigin="anonymous"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
});

const ModelCard = memo(function ModelCard({
  model,
  onInsert,
}: {
  model: LibraryModel;
  onInsert: (m: LibraryModel) => void;
}) {
  const url = resolveStageAssetUrl(model.url) ?? model.url;
  return (
    <button
      type="button"
      className="stage-lib-card"
      data-testid="library-model-card"
      title={`${model.name} — ${model.source} · ${model.kit ?? model.category} · CC0`}
      draggable
      onClick={() => onInsert(model)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData(
          STAGE_ASSET_MIME,
          JSON.stringify({ type: 'model', model: { ...model, url } }),
        );
        e.dataTransfer.setData('text/plain', model.name);
      }}
    >
      <span className="stage-lib-thumb">
        <Thumb
          src={resolveStageAssetUrl(model.thumbUrl)}
          alt=""
          fallback={model.name.slice(0, 1)}
        />
      </span>
      <span className="stage-lib-card-name">{model.name}</span>
      <span className="stage-lib-card-meta mono">
        {model.source} · {formatBytes(model.sizeBytes)}
      </span>
    </button>
  );
});

export function LibraryDrawer(props: LibraryDrawerProps) {
  const {
    onInsertModel,
    onApplyScene,
    onSelectHdri,
    onToggleHdriBackground,
    onAddPrimitive,
    onAddLight,
    onApplyLightingPreset,
    activeHdriUrl,
    hdriBackground,
    activeLightingPreset,
  } = props;

  const [tab, setTab] = useState<LibraryTab>('models');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [models, setModels] = useState<LibraryModel[]>([]);
  const [categories, setCategories] = useState<{ name: string; count: number }[]>([]);
  const [scenes, setScenes] = useState<StarterScene[]>(BUILTIN_STARTER_SCENES);
  const [hdris, setHdris] = useState<LibraryHdri[]>([]);
  const [modelsState, setModelsState] = useState<LoadState>('loading');
  const [scenesState, setScenesState] = useState<LoadState>('loading');
  const [hdrisState, setHdrisState] = useState<LoadState>('loading');
  const deferredQuery = useDeferredValue(query);
  // Paging resets automatically when the result set (query / category / tab) changes.
  const [paging, setPaging] = useState({ key: '', count: PAGE_SIZE });
  const resultKey = `${deferredQuery}|${category}|${tab}`;
  const visible = paging.key === resultKey ? paging.count : PAGE_SIZE;
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(() => {
    setModelsState('loading');
    setScenesState('loading');
    setHdrisState('loading');
    fetchModelsIndex()
      .then((idx) => {
        setModels(flattenModels(idx));
        setCategories(idx.categories);
        setModelsState('ready');
      })
      .catch(() => setModelsState('offline'));
    fetchScenesIndex()
      .then((idx) => {
        if (Array.isArray(idx.scenes) && idx.scenes.length > 0) setScenes(idx.scenes);
        setScenesState('ready');
      })
      .catch(() => {
        setScenes(BUILTIN_STARTER_SCENES);
        setScenesState('offline');
      });
    fetchHdrisIndex()
      .then((idx) => {
        setHdris(idx.hdris ?? []);
        setHdrisState('ready');
      })
      .catch(() => setHdrisState('offline'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredModels = useMemo(() => {
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return models.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (terms.length === 0) return true;
      const hay = `${m.name} ${m.category} ${m.kit ?? ''} ${m.source} ${m.tags.join(' ')}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [models, deferredQuery, category]);

  const filteredScenes = useMemo(() => {
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return scenes;
    return scenes.filter((s) => {
      const hay = `${s.name} ${s.description} ${s.category} ${s.tags.join(' ')}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [scenes, deferredQuery]);

  const filteredHdris = useMemo(() => {
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return hdris;
    return hdris.filter((h) =>
      terms.every((t) => `${h.name} ${h.category} ${h.tags.join(' ')}`.toLowerCase().includes(t)),
    );
  }, [hdris, deferredQuery]);

  // Infinite scroll sentinel for the model grid
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || tab !== 'models') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPaging((p) => {
            const cur = p.key === resultKey ? p.count : PAGE_SIZE;
            return cur < filteredModels.length ? { key: resultKey, count: cur + PAGE_SIZE } : p;
          });
        }
      },
      { rootMargin: '240px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [tab, filteredModels.length, modelsState, visible, resultKey]);

  const handleInsert = useCallback((m: LibraryModel) => void onInsertModel(m), [onInsertModel]);

  const offline = modelsState === 'offline';
  const placeholder =
    tab === 'models'
      ? 'Search models, tags, packs…'
      : tab === 'scenes'
        ? 'Search starter scenes…'
        : tab === 'lighting'
          ? 'Search HDRIs…'
          : 'Search primitives…';

  const tabs: { id: LibraryTab; label: string; count: number | null; icon: typeof Box }[] = [
    { id: 'models', label: 'Models', count: modelsState === 'ready' ? models.length : null, icon: Boxes },
    { id: 'scenes', label: 'Starter Scenes', count: scenes.length, icon: LayoutTemplate },
    { id: 'lighting', label: 'Lighting / HDRIs', count: hdris.length + Object.keys(LIGHTING_PRESETS).length, icon: Sun },
    { id: 'primitives', label: 'Primitives', count: PRIMITIVES.length + LIGHTS.length, icon: Shapes },
  ];

  const primTerms = deferredQuery.trim().toLowerCase();
  const filteredPrims = PRIMITIVES.filter((p) => !primTerms || p.label.toLowerCase().includes(primTerms));
  const filteredLights = LIGHTS.filter((l) => !primTerms || l.label.toLowerCase().includes(primTerms));

  return (
    <section className="stage-lib" aria-label="3D Library" data-testid="stage-3d-library">
      <div className="stage-lib-tabs" role="tablist" aria-label="3D Library sections">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`stage-lib-tab ${tab === t.id ? 'active' : ''}`}
              data-testid={`library-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              title={t.label}
            >
              <Icon size={13} />
              <span className="stage-lib-tab-label">{t.label}</span>
              {t.count !== null && (
                <span className="stage-lib-badge" data-testid={`library-count-${t.id}`}>
                  {t.count.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="stage-lib-search">
        <Search size={13} className="stage-lib-search-icon" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label="Search 3D library"
          data-testid="library-search"
        />
        {query && (
          <button type="button" className="stage-lib-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
            <X size={12} />
          </button>
        )}
      </div>

      {(offline || scenesState === 'offline') && (
        <div className="stage-lib-banner" role="status" data-testid="library-offline-banner">
          <WifiOff size={13} />
          <span>
            Asset library unreachable — built-in primitives &amp; starter scenes still work.
          </span>
          <button type="button" className="stage-lib-retry" onClick={load}>
            <RefreshCw size={11} /> Retry
          </button>
        </div>
      )}

      {tab === 'models' && (
        <>
          <div className="stage-lib-pills" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`stage-lib-pill ${category === 'All' ? 'active' : ''}`}
              onClick={() => setCategory('All')}
              data-testid="library-pill-all"
            >
              All <b>{models.length.toLocaleString()}</b>
            </button>
            {categories.map((c) => (
              <button
                key={c.name}
                type="button"
                className={`stage-lib-pill ${category === c.name ? 'active' : ''}`}
                onClick={() => setCategory(c.name)}
                data-testid="library-pill"
              >
                {c.name} <b>{c.count.toLocaleString()}</b>
              </button>
            ))}
          </div>
          <div className="stage-lib-scroll" data-testid="library-model-scroll">
            {modelsState === 'loading' && <div className="stage-lib-empty">Loading CC0 model library…</div>}
            {offline && (
              <div className="stage-lib-empty">
                <WifiOff size={18} />
                <p>The cloud model library can’t be reached right now.</p>
                <p className="stage-lib-hint">Use the Primitives or Starter Scenes tabs — they work fully offline.</p>
                <button type="button" className="btn btn-sm btn-accent" onClick={() => setTab('primitives')}>
                  Open Primitives
                </button>
              </div>
            )}
            {modelsState === 'ready' && (
              <>
                <div className="stage-lib-result-count mono" data-testid="library-result-count">
                  {filteredModels.length.toLocaleString()} model{filteredModels.length === 1 ? '' : 's'}
                  {category !== 'All' ? ` · ${category}` : ''}
                </div>
                <div className="stage-lib-grid">
                  {filteredModels.slice(0, visible).map((m) => (
                    <ModelCard key={m.id} model={m} onInsert={handleInsert} />
                  ))}
                </div>
                {filteredModels.length === 0 && <div className="stage-lib-empty">No models match “{query}”.</div>}
                <div ref={sentinelRef} className="stage-lib-sentinel" aria-hidden="true" />
              </>
            )}
          </div>
        </>
      )}

      {tab === 'scenes' && (
        <div className="stage-lib-scroll">
          <div className="stage-lib-result-count mono">
            {filteredScenes.length} starter scene{filteredScenes.length === 1 ? '' : 's'}
            {scenesState === 'offline' ? ' · built-in' : ''}
          </div>
          <div className="stage-lib-scene-list">
            {filteredScenes.map((s) => (
              <button
                key={s.id}
                type="button"
                className="stage-lib-scene"
                data-testid="library-scene-card"
                onClick={() => void onApplyScene(s)}
              >
                <span className="stage-lib-scene-swatch" aria-hidden="true">
                  <span style={{ background: s.environment?.bgGradientTop ?? s.environment?.bgColor ?? s.environment?.cycloramaColor ?? '#e2e8f0' }} />
                  <span style={{ background: s.environment?.bgGradientBottom ?? s.environment?.bgColor ?? s.environment?.cycloramaColor ?? '#cbd5e1' }} />
                </span>
                <span className="stage-lib-scene-body">
                  <span className="stage-lib-card-name">{s.name}</span>
                  <span className="stage-lib-scene-desc">{s.description}</span>
                  <span className="stage-lib-card-meta mono">
                    {s.category} · {s.nodes.length} objects{s.props.length ? ` + ${s.props.length} CC0 props` : ''}
                  </span>
                </span>
              </button>
            ))}
            {filteredScenes.length === 0 && <div className="stage-lib-empty">No scenes match “{query}”.</div>}
          </div>
        </div>
      )}

      {tab === 'lighting' && (
        <div className="stage-lib-scroll">
          <div className="stage-lib-section-label">Studio lighting presets</div>
          <div className="stage-lib-chip-grid">
            {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[])
              .filter((id) => !primTerms || LIGHTING_PRESETS[id].label.toLowerCase().includes(primTerms))
              .map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`stage-lib-chip ${activeLightingPreset === id && !activeHdriUrl ? 'active' : ''}`}
                  onClick={() => {
                    onSelectHdri(null);
                    onApplyLightingPreset(id);
                  }}
                >
                  <Lightbulb size={13} />
                  {LIGHTING_PRESETS[id].label}
                </button>
              ))}
          </div>

          <div className="stage-lib-section-label">
            Poly Haven HDRIs <span className="stage-lib-badge">{hdris.length}</span>
          </div>
          {hdrisState === 'loading' && <div className="stage-lib-empty">Loading HDRIs…</div>}
          {hdrisState === 'offline' && (
            <div className="stage-lib-empty">
              <p>HDRIs are offline. Built-in studio presets above still light the scene.</p>
            </div>
          )}
          {hdrisState === 'ready' && (
            <>
              <div className="stage-lib-hdri-grid">
                {filteredHdris.map((h) => {
                  const url = resolveStageAssetUrl(h.url) ?? h.url;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      className={`stage-lib-hdri ${activeHdriUrl === url ? 'active' : ''}`}
                      data-testid="library-hdri-card"
                      title={`${h.name} — Poly Haven · CC0 · ${formatBytes(h.sizeBytes)}`}
                      onClick={() => onSelectHdri({ ...h, url })}
                    >
                      <span className="stage-lib-thumb stage-lib-thumb-wide">
                        <Thumb src={resolveStageAssetUrl(h.thumbUrl)} alt="" fallback="HDR" />
                      </span>
                      <span className="stage-lib-card-name">{h.name}</span>
                      <span className="stage-lib-card-meta mono">
                        {h.category} · {formatBytes(h.sizeBytes)}
                      </span>
                    </button>
                  );
                })}
              </div>
              {activeHdriUrl && (
                <div className="stage-lib-hdri-controls">
                  <label className="stage-lib-check">
                    <input
                      type="checkbox"
                      checked={hdriBackground}
                      onChange={(e) => onToggleHdriBackground(e.target.checked)}
                    />
                    Show HDRI as background
                  </label>
                  <button type="button" className="btn btn-sm" onClick={() => onSelectHdri(null)}>
                    Clear HDRI
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'primitives' && (
        <div className="stage-lib-scroll">
          <div className="stage-lib-section-label">Procedural primitives</div>
          <div className="stage-lib-chip-grid">
            {filteredPrims.map(({ kind, label, icon: Icon }) => (
              <button
                key={kind}
                type="button"
                className="stage-lib-chip"
                data-testid="library-primitive"
                onClick={() => onAddPrimitive(kind)}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>
          <div className="stage-lib-section-label">Lights</div>
          <div className="stage-lib-chip-grid">
            {filteredLights.map(({ kind, label }) => (
              <button key={kind} type="button" className="stage-lib-chip" onClick={() => onAddLight(kind)}>
                <Lightbulb size={13} />
                {label}
              </button>
            ))}
          </div>
          {filteredPrims.length === 0 && filteredLights.length === 0 && (
            <div className="stage-lib-empty">No primitives match “{query}”.</div>
          )}
        </div>
      )}

      <div className="stage-lib-foot mono">
        Models: Kenney &amp; Quaternius · HDRIs: Poly Haven · all CC0
      </div>
    </section>
  );
}
