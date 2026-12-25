import { useCallback, useEffect, useState } from 'react';

export type BrainHeadingStyle = 'sans' | 'geometric' | 'serif' | 'display';
export type BrainBodyStyle = 'sans' | 'mono' | 'serif';
export type BrainSnippetCategory = 'brand' | 'audience' | 'brief' | 'visual';

export interface BrandKit {
  id: string;
  name: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceColor: string;
  headingStyle: BrainHeadingStyle;
  bodyStyle: BrainBodyStyle;
}

export interface ColorPalette {
  id: string;
  name: string;
  colors: string[];
}

export interface StylePreferences {
  aesthetic: string;
  layoutDensity: string;
  motionPace: string;
  defaultAspect: string;
}

export interface BrainContextSnippet {
  id: string;
  title: string;
  category: BrainSnippetCategory;
  body: string;
  active: boolean;
  updatedAt: number;
}

export interface BrainState {
  version: number;
  enabled: boolean;
  activeBrandKitId: string;
  brandKits: BrandKit[];
  palettes: ColorPalette[];
  stylePreferences: StylePreferences;
  tone: string;
  promptNotes: string;
  contextSnippets: BrainContextSnippet[];
  syncEndpoint: string;
  lastSyncedAt: number | null;
}

export interface ActiveBrainContext {
  kitName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceColor: string;
  headingStyle: BrainHeadingStyle;
  aesthetic: string;
  tone: string;
  notes: string;
  snippetTitles: string[];
}

const BRAIN_STORAGE_KEY = 'gleedwave_studio_brain_v1';
const BRAIN_CHANGED_EVENT = 'gleedwave:brain-changed';

export const DEFAULT_BRAIN_STATE: BrainState = {
  version: 1,
  enabled: true,
  activeBrandKitId: 'kit-gleedwave-core',
  brandKits: [
    {
      id: 'kit-gleedwave-core',
      name: 'Gleedwave Core',
      tagline: 'Crisp ocean-slate clarity with glassy highlights',
      primaryColor: '#2563eb',
      secondaryColor: '#0f172a',
      accentColor: '#38bdf8',
      surfaceColor: '#0b1120',
      headingStyle: 'geometric',
      bodyStyle: 'sans',
    },
    {
      id: 'kit-editorial-sand',
      name: 'Editorial Sand',
      tagline: 'Warm minimal print layouts and quiet typography',
      primaryColor: '#1c1917',
      secondaryColor: '#57534e',
      accentColor: '#d97706',
      surfaceColor: '#faf7f2',
      headingStyle: 'serif',
      bodyStyle: 'sans',
    },
  ],
  palettes: [
    {
      id: 'pal-studio-slate',
      name: 'Studio Cobalt & Ice',
      colors: ['#0b1120', '#1e293b', '#2563eb', '#38bdf8', '#e0f2fe'],
    },
    {
      id: 'pal-coastal-teal',
      name: 'Coastal Glass',
      colors: ['#042f2e', '#0f766e', '#14b8a6', '#99f6e4', '#f0fdfa'],
    },
    {
      id: 'pal-warm-editorial',
      name: 'Warm Editorial',
      colors: ['#1c1917', '#44403c', '#d97706', '#fde68a', '#faf7f2'],
    },
  ],
  stylePreferences: {
    aesthetic: 'Minimalist Glass',
    layoutDensity: 'Spacious',
    motionPace: 'Smooth & subtle',
    defaultAspect: '1:1 Social',
  },
  tone: 'Clear, modern, confident, and uncluttered',
  promptNotes:
    'Prefer generous whitespace, strong typographic hierarchy, crisp contrast, and clean focal subjects without noisy clipart.',
  contextSnippets: [
    {
      id: 'ctx-product-launch',
      title: 'Gleedwave Product Visuals',
      category: 'brand',
      body: 'Highlight local-first speed, glassy surfaces, and calm precision across social cards, product teasers, and 3D stage renders.',
      active: true,
      updatedAt: Date.now() - 1000 * 60 * 60 * 3,
    },
    {
      id: 'ctx-social-format',
      title: 'Social Cut & Hook Rhythm',
      category: 'brief',
      body: 'Open with a clean bold headline in the first 1.5s, pair subtle lower-third captions, and end with studio.gleedwave.ai mark.',
      active: true,
      updatedAt: Date.now() - 1000 * 60 * 60 * 24,
    },
    {
      id: 'ctx-creator-audience',
      title: 'Designers & Indie Makers',
      category: 'audience',
      body: 'Speak directly to builders, video creators, and visual designers who value fast browser-native creative tools.',
      active: false,
      updatedAt: Date.now() - 1000 * 60 * 60 * 48,
    },
  ],
  syncEndpoint: 'https://chat.gleedwave.ai/brain',
  lastSyncedAt: null,
};

function makeBrainId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function readBrainState(): BrainState {
  if (typeof window === 'undefined') return DEFAULT_BRAIN_STATE;
  try {
    const raw = window.localStorage.getItem(BRAIN_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAIN_STATE;
    const parsed = JSON.parse(raw) as Partial<BrainState>;
    const brandKits =
      Array.isArray(parsed.brandKits) && parsed.brandKits.length > 0
        ? parsed.brandKits
        : DEFAULT_BRAIN_STATE.brandKits;
    const activeBrandKitId = brandKits.some((k) => k.id === parsed.activeBrandKitId)
      ? (parsed.activeBrandKitId as string)
      : brandKits[0].id;
    return {
      version: 1,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_BRAIN_STATE.enabled,
      activeBrandKitId,
      brandKits,
      palettes:
        Array.isArray(parsed.palettes) && parsed.palettes.length > 0
          ? parsed.palettes
          : DEFAULT_BRAIN_STATE.palettes,
      stylePreferences: {
        ...DEFAULT_BRAIN_STATE.stylePreferences,
        ...(parsed.stylePreferences ?? {}),
      },
      tone: typeof parsed.tone === 'string' ? parsed.tone : DEFAULT_BRAIN_STATE.tone,
      promptNotes:
        typeof parsed.promptNotes === 'string'
          ? parsed.promptNotes
          : DEFAULT_BRAIN_STATE.promptNotes,
      contextSnippets: Array.isArray(parsed.contextSnippets)
        ? parsed.contextSnippets
        : DEFAULT_BRAIN_STATE.contextSnippets,
      syncEndpoint: DEFAULT_BRAIN_STATE.syncEndpoint,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return DEFAULT_BRAIN_STATE;
  }
}

function writeBrainState(next: BrainState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRAIN_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(BRAIN_CHANGED_EVENT));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export function getBrainState(): BrainState {
  return readBrainState();
}

export function updateBrainState(updater: (prev: BrainState) => BrainState): BrainState {
  const next = updater(readBrainState());
  writeBrainState(next);
  return next;
}

export function getActiveBrainContext(state: BrainState = readBrainState()): ActiveBrainContext | null {
  if (!state.enabled) return null;
  const kit =
    state.brandKits.find((k) => k.id === state.activeBrandKitId) ?? state.brandKits[0];
  if (!kit) return null;
  const activeSnippets = state.contextSnippets.filter((s) => s.active);
  return {
    kitName: kit.name,
    primaryColor: kit.primaryColor,
    secondaryColor: kit.secondaryColor,
    accentColor: kit.accentColor,
    surfaceColor: kit.surfaceColor,
    headingStyle: kit.headingStyle,
    aesthetic: state.stylePreferences.aesthetic,
    tone: state.tone,
    notes: state.promptNotes,
    snippetTitles: activeSnippets.map((s) => s.title),
  };
}

export function useBrainStore() {
  const [brain, setBrain] = useState<BrainState>(() => readBrainState());

  useEffect(() => {
    const sync = () => setBrain(readBrainState());
    window.addEventListener(BRAIN_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BRAIN_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setEnabled = useCallback((enabled: boolean) => {
    updateBrainState((prev) => ({ ...prev, enabled }));
  }, []);

  const selectBrandKit = useCallback((id: string) => {
    updateBrainState((prev) => ({ ...prev, activeBrandKitId: id }));
  }, []);

  const addBrandKit = useCallback((kit: Omit<BrandKit, 'id'>) => {
    const id = makeBrainId('kit');
    updateBrainState((prev) => ({
      ...prev,
      activeBrandKitId: id,
      brandKits: [...prev.brandKits, { ...kit, id }],
    }));
  }, []);

  const updateBrandKit = useCallback((id: string, patch: Partial<Omit<BrandKit, 'id'>>) => {
    updateBrainState((prev) => ({
      ...prev,
      brandKits: prev.brandKits.map((kit) => (kit.id === id ? { ...kit, ...patch } : kit)),
    }));
  }, []);

  const deleteBrandKit = useCallback((id: string) => {
    updateBrainState((prev) => {
      if (prev.brandKits.length <= 1) return prev;
      const nextKits = prev.brandKits.filter((k) => k.id !== id);
      return {
        ...prev,
        brandKits: nextKits,
        activeBrandKitId:
          prev.activeBrandKitId === id ? nextKits[0].id : prev.activeBrandKitId,
      };
    });
  }, []);

  const addPalette = useCallback((name: string, colors: string[]) => {
    const clean = colors.filter(Boolean).slice(0, 6);
    if (clean.length === 0) return;
    updateBrainState((prev) => ({
      ...prev,
      palettes: [...prev.palettes, { id: makeBrainId('pal'), name: name.trim() || 'Custom Palette', colors: clean }],
    }));
  }, []);

  const deletePalette = useCallback((id: string) => {
    updateBrainState((prev) => ({
      ...prev,
      palettes: prev.palettes.length > 1 ? prev.palettes.filter((p) => p.id !== id) : prev.palettes,
    }));
  }, []);

  const applyPaletteToActiveKit = useCallback((palette: ColorPalette) => {
    updateBrainState((prev) => ({
      ...prev,
      brandKits: prev.brandKits.map((kit) => {
        if (kit.id !== prev.activeBrandKitId) return kit;
        return {
          ...kit,
          surfaceColor: palette.colors[0] ?? kit.surfaceColor,
          secondaryColor: palette.colors[1] ?? kit.secondaryColor,
          primaryColor: palette.colors[2] ?? kit.primaryColor,
          accentColor: palette.colors[3] ?? palette.colors[2] ?? kit.accentColor,
        };
      }),
    }));
  }, []);

  const updateStylePreferences = useCallback((patch: Partial<StylePreferences>) => {
    updateBrainState((prev) => ({
      ...prev,
      stylePreferences: { ...prev.stylePreferences, ...patch },
    }));
  }, []);

  const updateToneAndNotes = useCallback((patch: { tone?: string; promptNotes?: string }) => {
    updateBrainState((prev) => ({
      ...prev,
      tone: patch.tone ?? prev.tone,
      promptNotes: patch.promptNotes ?? prev.promptNotes,
    }));
  }, []);

  const addContextSnippet = useCallback(
    (title: string, body: string, category: BrainSnippetCategory = 'brief') => {
      if (!title.trim() || !body.trim()) return;
      updateBrainState((prev) => ({
        ...prev,
        contextSnippets: [
          {
            id: makeBrainId('ctx'),
            title: title.trim(),
            body: body.trim(),
            category,
            active: true,
            updatedAt: Date.now(),
          },
          ...prev.contextSnippets,
        ],
      }));
    },
    [],
  );

  const toggleContextSnippet = useCallback((id: string) => {
    updateBrainState((prev) => ({
      ...prev,
      contextSnippets: prev.contextSnippets.map((item) =>
        item.id === id ? { ...item, active: !item.active } : item,
      ),
    }));
  }, []);

  const deleteContextSnippet = useCallback((id: string) => {
    updateBrainState((prev) => ({
      ...prev,
      contextSnippets: prev.contextSnippets.filter((item) => item.id !== id),
    }));
  }, []);

  const markLocalSyncStamp = useCallback(() => {
    updateBrainState((prev) => ({
      ...prev,
      lastSyncedAt: Date.now(),
    }));
  }, []);

  const activeKit =
    brain.brandKits.find((k) => k.id === brain.activeBrandKitId) ?? brain.brandKits[0];
  const activeContext = getActiveBrainContext(brain);

  return {
    brain,
    activeKit,
    activeContext,
    setEnabled,
    selectBrandKit,
    addBrandKit,
    updateBrandKit,
    deleteBrandKit,
    addPalette,
    deletePalette,
    applyPaletteToActiveKit,
    updateStylePreferences,
    updateToneAndNotes,
    addContextSnippet,
    toggleContextSnippet,
    deleteContextSnippet,
    markLocalSyncStamp,
  };
}
