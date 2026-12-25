import { useCallback, useEffect, useState } from 'react';

export type BrainHeadingStyle = 'sans' | 'geometric' | 'serif' | 'display';
export type BrainBodyStyle = 'sans' | 'mono' | 'serif';
export type BrainSnippetCategory = 'brand' | 'audience' | 'brief' | 'visual';

export interface BrandKitLogos {
  light?: string; // PNG or SVG data URL for dark backgrounds
  dark?: string; // PNG or SVG data URL for light backgrounds
}

export interface BrandKitFonts {
  heading: string;
  body: string;
}

export interface BrandKit {
  id: string;
  name: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceColor: string;
  textColor: string;
  headingStyle: BrainHeadingStyle;
  bodyStyle: BrainBodyStyle;
  fonts: BrandKitFonts;
  logos: BrandKitLogos;
  watermarkText: string;
  watermarkOpacity: number; // 0.1 .. 1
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
  textColor: string;
  headingStyle: BrainHeadingStyle;
  fonts: BrandKitFonts;
  logos: BrandKitLogos;
  watermarkText: string;
  watermarkOpacity: number;
  aesthetic: string;
  tone: string;
  notes: string;
  snippetTitles: string[];
}

export const BRAND_FONT_CHOICES: { id: string; label: string; family: string }[] = [
  {
    id: 'inter',
    label: 'Modern Sans (Inter / System)',
    family: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'geometric',
    label: 'Geometric Display (Plus Jakarta / Futura)',
    family: '"Plus Jakarta Sans", "Avenir Next", "Century Gothic", sans-serif',
  },
  {
    id: 'serif',
    label: 'Editorial Serif (Georgia)',
    family: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  },
  {
    id: 'impact',
    label: 'Bold Poster (Impact / Condensed)',
    family: 'Impact, "Arial Narrow", "Helvetica Neue", sans-serif',
  },
  {
    id: 'mono',
    label: 'Technical Mono (JetBrains / Menlo)',
    family: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
];

function buildSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_LIGHT_LOGO_DATA_URL = buildSvgDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="84" viewBox="0 0 320 84" fill="none">
    <rect x="4" y="10" width="64" height="64" rx="16" fill="#2563EB"/>
    <path d="M18 46C24 37 31 37 36 42C41 47 48 47 54 38" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M18 33C24 24 31 24 36 29C41 34 48 34 54 25" stroke="#BAE6FD" stroke-width="4" stroke-linecap="round" opacity="0.9"/>
    <text x="84" y="47" fill="#FFFFFF" font-family="Inter, -apple-system, sans-serif" font-weight="800" font-size="28" letter-spacing="-0.6">GLEEDWAVE</text>
    <text x="85" y="66" fill="#93C5FD" font-family="Inter, -apple-system, sans-serif" font-weight="700" font-size="11.5" letter-spacing="3.2">STUDIO</text>
  </svg>`,
);

export const DEFAULT_DARK_LOGO_DATA_URL = buildSvgDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="84" viewBox="0 0 320 84" fill="none">
    <rect x="4" y="10" width="64" height="64" rx="16" fill="#0F172A"/>
    <path d="M18 46C24 37 31 37 36 42C41 47 48 47 54 38" stroke="#38BDF8" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M18 33C24 24 31 24 36 29C41 34 48 34 54 25" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.9"/>
    <text x="84" y="47" fill="#0F172A" font-family="Inter, -apple-system, sans-serif" font-weight="800" font-size="28" letter-spacing="-0.6">GLEEDWAVE</text>
    <text x="85" y="66" fill="#2563EB" font-family="Inter, -apple-system, sans-serif" font-weight="700" font-size="11.5" letter-spacing="3.2">STUDIO</text>
  </svg>`,
);

const EDITORIAL_LIGHT_LOGO_DATA_URL = buildSvgDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="76" viewBox="0 0 300 76" fill="none">
    <rect x="4" y="10" width="56" height="56" rx="28" stroke="#FDE68A" stroke-width="3.5"/>
    <text x="23" y="46" fill="#FAF7F2" font-family="Georgia, serif" font-weight="700" font-size="26">E</text>
    <text x="76" y="44" fill="#FAF7F2" font-family="Georgia, serif" font-weight="700" font-size="25" letter-spacing="1.2">EDITORIAL</text>
    <text x="78" y="61" fill="#FDE68A" font-family="Inter, sans-serif" font-weight="600" font-size="10.5" letter-spacing="3">SAND STUDIO</text>
  </svg>`,
);

const EDITORIAL_DARK_LOGO_DATA_URL = buildSvgDataUrl(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="76" viewBox="0 0 300 76" fill="none">
    <rect x="4" y="10" width="56" height="56" rx="28" stroke="#D97706" stroke-width="3.5"/>
    <text x="23" y="46" fill="#1C1917" font-family="Georgia, serif" font-weight="700" font-size="26">E</text>
    <text x="76" y="44" fill="#1C1917" font-family="Georgia, serif" font-weight="700" font-size="25" letter-spacing="1.2">EDITORIAL</text>
    <text x="78" y="61" fill="#D97706" font-family="Inter, sans-serif" font-weight="600" font-size="10.5" letter-spacing="3">SAND STUDIO</text>
  </svg>`,
);

export function headingStyleToFontFamily(style: BrainHeadingStyle): string {
  switch (style) {
    case 'serif':
      return BRAND_FONT_CHOICES[2].family;
    case 'display':
      return BRAND_FONT_CHOICES[3].family;
    case 'geometric':
      return BRAND_FONT_CHOICES[1].family;
    case 'sans':
    default:
      return BRAND_FONT_CHOICES[0].family;
  }
}

export function bodyStyleToFontFamily(style: BrainBodyStyle): string {
  switch (style) {
    case 'serif':
      return BRAND_FONT_CHOICES[2].family;
    case 'mono':
      return BRAND_FONT_CHOICES[4].family;
    case 'sans':
    default:
      return BRAND_FONT_CHOICES[0].family;
  }
}

export function normalizeBrandKit(raw: unknown, fallback: BrandKit): BrandKit {
  if (!raw || typeof raw !== 'object') return structuredClone(fallback);
  const r = raw as Partial<BrandKit>;
  const headingStyle: BrainHeadingStyle =
    r.headingStyle === 'sans' ||
    r.headingStyle === 'geometric' ||
    r.headingStyle === 'serif' ||
    r.headingStyle === 'display'
      ? r.headingStyle
      : fallback.headingStyle;
  const bodyStyle: BrainBodyStyle =
    r.bodyStyle === 'sans' || r.bodyStyle === 'mono' || r.bodyStyle === 'serif'
      ? r.bodyStyle
      : fallback.bodyStyle;

  const fonts: BrandKitFonts = {
    heading:
      typeof r.fonts?.heading === 'string' && r.fonts.heading.trim()
        ? r.fonts.heading
        : headingStyleToFontFamily(headingStyle),
    body:
      typeof r.fonts?.body === 'string' && r.fonts.body.trim()
        ? r.fonts.body
        : bodyStyleToFontFamily(bodyStyle),
  };

  const logos: BrandKitLogos = {
    light:
      typeof r.logos?.light === 'string'
        ? r.logos.light
        : r.logos === undefined
          ? fallback.logos.light
          : undefined,
    dark:
      typeof r.logos?.dark === 'string'
        ? r.logos.dark
        : r.logos === undefined
          ? fallback.logos.dark
          : undefined,
  };

  return {
    id: typeof r.id === 'string' && r.id ? r.id : fallback.id,
    name: typeof r.name === 'string' && r.name.trim() ? r.name : fallback.name,
    tagline: typeof r.tagline === 'string' ? r.tagline : fallback.tagline,
    primaryColor:
      typeof r.primaryColor === 'string' && r.primaryColor
        ? r.primaryColor
        : fallback.primaryColor,
    secondaryColor:
      typeof r.secondaryColor === 'string' && r.secondaryColor
        ? r.secondaryColor
        : fallback.secondaryColor,
    accentColor:
      typeof r.accentColor === 'string' && r.accentColor
        ? r.accentColor
        : fallback.accentColor,
    surfaceColor:
      typeof r.surfaceColor === 'string' && r.surfaceColor
        ? r.surfaceColor
        : fallback.surfaceColor,
    textColor:
      typeof r.textColor === 'string' && r.textColor
        ? r.textColor
        : fallback.textColor,
    headingStyle,
    bodyStyle,
    fonts,
    logos,
    watermarkText:
      typeof r.watermarkText === 'string'
        ? r.watermarkText
        : fallback.watermarkText,
    watermarkOpacity:
      typeof r.watermarkOpacity === 'number' && Number.isFinite(r.watermarkOpacity)
        ? Math.max(0.1, Math.min(1, r.watermarkOpacity))
        : fallback.watermarkOpacity,
  };
}

const BRAIN_STORAGE_KEY = 'gleedwave_studio_brain_v1';
const BRAIN_CHANGED_EVENT = 'gleedwave:brain-changed';

export const DEFAULT_BRAND_KIT_SEED: BrandKit = {
  id: 'kit-gleedwave-core',
  name: 'Gleedwave Default',
  tagline: 'Crisp ocean-slate clarity with glassy highlights',
  primaryColor: '#2563eb',
  secondaryColor: '#0f172a',
  accentColor: '#38bdf8',
  surfaceColor: '#0b1120',
  textColor: '#f8fafc',
  headingStyle: 'geometric',
  bodyStyle: 'sans',
  fonts: {
    heading: BRAND_FONT_CHOICES[1].family,
    body: BRAND_FONT_CHOICES[0].family,
  },
  logos: {
    light: DEFAULT_LIGHT_LOGO_DATA_URL,
    dark: DEFAULT_DARK_LOGO_DATA_URL,
  },
  watermarkText: 'studio.gleedwave.ai',
  watermarkOpacity: 0.78,
};

export const DEFAULT_BRAIN_STATE: BrainState = {
  version: 2,
  enabled: true,
  activeBrandKitId: 'kit-gleedwave-core',
  brandKits: [
    DEFAULT_BRAND_KIT_SEED,
    {
      id: 'kit-editorial-sand',
      name: 'Editorial Sand',
      tagline: 'Warm minimal print layouts and quiet typography',
      primaryColor: '#1c1917',
      secondaryColor: '#57534e',
      accentColor: '#d97706',
      surfaceColor: '#faf7f2',
      textColor: '#1c1917',
      headingStyle: 'serif',
      bodyStyle: 'sans',
      fonts: {
        heading: BRAND_FONT_CHOICES[2].family,
        body: BRAND_FONT_CHOICES[0].family,
      },
      logos: {
        light: EDITORIAL_LIGHT_LOGO_DATA_URL,
        dark: EDITORIAL_DARK_LOGO_DATA_URL,
      },
      watermarkText: 'EDITORIAL SAND',
      watermarkOpacity: 0.72,
    },
  ],
  palettes: [
    {
      id: 'pal-studio-slate',
      name: 'Studio Cobalt & Ice',
      colors: ['#0b1120', '#1e293b', '#2563eb', '#38bdf8', '#f8fafc'],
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
    const rawKits =
      Array.isArray(parsed.brandKits) && parsed.brandKits.length > 0
        ? parsed.brandKits
        : DEFAULT_BRAIN_STATE.brandKits;
    const brandKits = rawKits.map((k, idx) =>
      normalizeBrandKit(
        k,
        DEFAULT_BRAIN_STATE.brandKits[idx] ?? DEFAULT_BRAND_KIT_SEED,
      ),
    );
    const activeBrandKitId = brandKits.some((k) => k.id === parsed.activeBrandKitId)
      ? (parsed.activeBrandKitId as string)
      : brandKits[0].id;
    return {
      version: 2,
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

export function getActiveBrandKit(state: BrainState = readBrainState()): BrandKit {
  return (
    state.brandKits.find((k) => k.id === state.activeBrandKitId) ??
    state.brandKits[0] ??
    DEFAULT_BRAND_KIT_SEED
  );
}

export function updateBrainState(updater: (prev: BrainState) => BrainState): BrainState {
  const next = updater(readBrainState());
  writeBrainState(next);
  return next;
}

export function getActiveBrainContext(state: BrainState = readBrainState()): ActiveBrainContext | null {
  if (!state.enabled) return null;
  const kit = getActiveBrandKit(state);
  const activeSnippets = state.contextSnippets.filter((s) => s.active);
  return {
    kitName: kit.name,
    primaryColor: kit.primaryColor,
    secondaryColor: kit.secondaryColor,
    accentColor: kit.accentColor,
    surfaceColor: kit.surfaceColor,
    textColor: kit.textColor,
    headingStyle: kit.headingStyle,
    fonts: kit.fonts,
    logos: kit.logos,
    watermarkText: kit.watermarkText,
    watermarkOpacity: kit.watermarkOpacity,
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

  const addBrandKit = useCallback(
    (
      kit: Partial<Omit<BrandKit, 'id'>> & {
        name: string;
      },
    ) => {
      const id = makeBrainId('kit');
      const fullKit = normalizeBrandKit({ ...kit, id }, { ...DEFAULT_BRAND_KIT_SEED, id });
      updateBrainState((prev) => ({
        ...prev,
        activeBrandKitId: id,
        brandKits: [...prev.brandKits, fullKit],
      }));
    },
    [],
  );

  const updateBrandKit = useCallback((id: string, patch: Partial<Omit<BrandKit, 'id'>>) => {
    updateBrainState((prev) => ({
      ...prev,
      brandKits: prev.brandKits.map((kit) => {
        if (kit.id !== id) return kit;
        return {
          ...kit,
          ...patch,
          fonts: patch.fonts ? { ...kit.fonts, ...patch.fonts } : kit.fonts,
          logos: patch.logos ? { ...kit.logos, ...patch.logos } : kit.logos,
        };
      }),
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
      palettes: [
        ...prev.palettes,
        { id: makeBrainId('pal'), name: name.trim() || 'Custom Palette', colors: clean },
      ],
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
          textColor: palette.colors[4] ?? kit.textColor,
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

  const activeKit = getActiveBrandKit(brain);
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
