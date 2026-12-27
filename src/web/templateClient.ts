import rawCatalog from './templateCatalog.json';
import { createInitialDefaultProject } from './sectionPresets';
import {
  normalizeWebProjectState,
  type WebProjectState,
  type WebTemplateCatalogEntry,
  type WebTemplateSchema,
} from './types';

export const WEB_TEMPLATES_CATALOG: WebTemplateCatalogEntry[] =
  rawCatalog as WebTemplateCatalogEntry[];

const schemaCache = new Map<string, WebTemplateSchema>();

export async function fetchWebTemplateSchema(
  entry: WebTemplateCatalogEntry,
): Promise<WebTemplateSchema | null> {
  const cached = schemaCache.get(entry.id);
  if (cached) return cached;

  try {
    const res = await fetch(entry.templateUrl, {
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as WebTemplateSchema;
    if (!data || !Array.isArray(data.pages) || data.pages.length === 0) {
      return null;
    }
    schemaCache.set(entry.id, data);
    return data;
  } catch {
    return null;
  }
}

export function templateSchemaToProjectState(
  schema: WebTemplateSchema,
): WebProjectState {
  const firstPage = schema.pages[0];
  const heroSec =
    firstPage?.sections.find((s) => s.kind === 'hero') ?? firstPage?.sections[0] ?? null;

  return normalizeWebProjectState({
    templateId: schema.id,
    projectTitle: schema.name,
    siteDomain: schema.domain,
    siteTheme: schema.theme,
    pages: JSON.parse(JSON.stringify(schema.pages)) as WebTemplateSchema['pages'],
    activePageId: firstPage?.id ?? 'page-home',
    selectedSectionId: heroSec?.id ?? null,
    selectedElement: 'heading',
    customCss: '',
  });
}

export function buildFallbackProjectForEntry(
  entry: WebTemplateCatalogEntry,
): WebProjectState {
  const base = createInitialDefaultProject();
  base.templateId = entry.id;
  base.projectTitle = entry.name;
  base.siteDomain = entry.domain;
  base.siteTheme = entry.theme;
  for (const page of base.pages) {
    for (const sec of page.sections) {
      sec.typography.headingFont = entry.headingFont;
      sec.typography.bodyFont = entry.bodyFont;
      sec.typography.buttonFont = entry.headingFont;
      sec.typography.accentColor = entry.accent;
      sec.fill.gradientStart = entry.accent;
      sec.fill.gradientEnd = entry.accent2;
      if (sec.kind === 'navbar' || sec.kind === 'footer') {
        sec.content.brandName = entry.name;
      }
      if (sec.kind === 'hero') {
        sec.content.heading = entry.name;
        sec.content.subheading = entry.tagline;
      }
    }
  }
  return base;
}
