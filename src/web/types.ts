export type WebTemplateCategory =
  | 'SaaS'
  | 'Agency'
  | 'Portfolio'
  | 'E-Commerce'
  | 'Fintech'
  | 'Restaurant'
  | 'Blog'
  | 'Event';

export const WEB_TEMPLATE_CATEGORIES: readonly ('All' | WebTemplateCategory)[] = [
  'All',
  'SaaS',
  'Agency',
  'Portfolio',
  'E-Commerce',
  'Fintech',
  'Restaurant',
  'Blog',
  'Event',
] as const;

export type WebSectionKind =
  | 'navbar'
  | 'hero'
  | 'features'
  | 'demo'
  | 'testimonials'
  | 'pricing'
  | 'faq'
  | 'cta'
  | 'gallery'
  | 'contact'
  | 'footer';

export type WebBreakpoint = 'desktop' | 'tablet' | 'mobile';
export type WebZoomOption = '50' | '75' | '85' | '100' | 'fit';
export type WebRailTab = 'templates' | 'components' | 'pages' | 'assets' | 'code' | 'ai';
export type WebFillMode = 'solid' | 'linear' | 'radial';
export type WebLayoutMode = 'auto' | 'flex' | 'grid';
export type WebTextTarget = 'heading' | 'body' | 'button' | 'navbar';
export type WebCodeTab = 'html' | 'css' | 'tailwind' | 'react';

export interface WebSectionLayout {
  mode: WebLayoutMode;
  gap: number;
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
  paddingLinked: boolean;
  maxWidth: string;
  minHeight: string;
  alignH: 'left' | 'center' | 'right';
  alignV: 'top' | 'middle' | 'bottom';
  distribute: 'normal' | 'between' | 'around';
}

export interface WebSectionTypography {
  headingFont: string;
  bodyFont: string;
  buttonFont: string;
  headingWeight: number;
  headingSize: number;
  bodySize: number;
  lineHeight: number;
  letterSpacing: number;
  textAlign: 'left' | 'center' | 'right';
  headingColor: string;
  bodyColor: string;
  accentColor: string;
}

export interface WebSectionFill {
  mode: WebFillMode;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  opacity: number;
}

export interface WebSectionEffects {
  backdropBlur: number;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed' | 'none';
  borderColor: string;
  borderRadius: number;
  shadow: 'none' | 'sm' | 'md' | 'lg' | 'glow';
}

export interface WebSectionSpacing {
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
}

export interface WebSectionItem {
  id: string;
  title: string;
  subtitle?: string;
  description: string;
  badge?: string;
  price?: string;
  meta?: string;
  features?: string[];
  imageUrl?: string;
}

export interface WebSectionContent {
  brandName?: string;
  navLinks?: string[];
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  ctaPrimary?: string;
  ctaSecondary?: string;
  imageUrl?: string;
  heroStyle?: 'dashboard' | 'split' | 'editorial' | 'media' | 'centered';
  items?: WebSectionItem[];
  stats?: Array<{ value: string; label: string }>;
  logos?: string[];
  copyright?: string;
}

export interface WebSection {
  id: string;
  name: string;
  kind: WebSectionKind;
  visible: boolean;
  locked: boolean;
  layout: WebSectionLayout;
  typography: WebSectionTypography;
  fill: WebSectionFill;
  effects: WebSectionEffects;
  spacing: WebSectionSpacing;
  content: WebSectionContent;
}

export interface WebPage {
  id: string;
  name: string;
  slug: string;
  sections: WebSection[];
}

export interface WebTemplateCatalogEntry {
  id: string;
  name: string;
  category: WebTemplateCategory;
  tagline: string;
  domain: string;
  theme: 'dark' | 'light';
  accent: string;
  accent2: string;
  bg: string;
  headingFont: string;
  bodyFont: string;
  sectionCount: number;
  templateUrl: string;
  thumbnailUrl: string;
}

export interface WebTemplateSchema {
  id: string;
  name: string;
  category: WebTemplateCategory;
  tagline: string;
  domain: string;
  theme: 'dark' | 'light';
  palette: {
    bg: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    accent2: string;
    border: string;
  };
  fonts: {
    heading: string;
    body: string;
  };
  pages: WebPage[];
}

export interface WebProjectState {
  templateId: string;
  projectTitle: string;
  siteDomain: string;
  siteTheme: 'dark' | 'light';
  pages: WebPage[];
  activePageId: string;
  selectedSectionId: string | null;
  selectedElement: WebTextTarget;
  customCss: string;
}

export function createSectionId(prefix = 'sec'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeWebProjectState(raw: Partial<WebProjectState>): WebProjectState {
  const pages = Array.isArray(raw.pages) && raw.pages.length > 0 ? raw.pages : [];
  const activePageId =
    pages.find((p) => p.id === raw.activePageId)?.id ?? pages[0]?.id ?? 'page-home';
  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0];
  const selectedSectionId =
    activePage?.sections.find((s) => s.id === raw.selectedSectionId)?.id ??
    activePage?.sections[1]?.id ??
    activePage?.sections[0]?.id ??
    null;

  return {
    templateId: raw.templateId || 'nexus-ai',
    projectTitle: raw.projectTitle || 'Untitled SaaS Template',
    siteDomain: raw.siteDomain || 'NexusAI — Scale your workflow',
    siteTheme: raw.siteTheme === 'light' ? 'light' : 'dark',
    pages,
    activePageId,
    selectedSectionId,
    selectedElement: raw.selectedElement || 'heading',
    customCss: typeof raw.customCss === 'string' ? raw.customCss : '',
  };
}
