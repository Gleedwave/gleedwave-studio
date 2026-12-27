import { WEB_COMPONENT_PRESETS } from './sectionPresets';
import { createSectionId, type WebSection } from './types';

export interface AiSectionActionResult {
  mode: 'generate' | 'edit';
  summary: string;
  section: WebSection;
  source: 'remote-ai' | 'local-engine';
}

function extractPalette(reference?: WebSection | null) {
  if (!reference) return undefined;
  return {
    bg: reference.fill.solidColor,
    surface: reference.fill.solidColor,
    text: reference.typography.headingColor,
    muted: reference.typography.bodyColor,
    accent: reference.typography.accentColor,
    accent2: reference.fill.gradientEnd || reference.typography.accentColor,
    border: reference.effects.borderColor,
    headingFont: reference.typography.headingFont,
    bodyFont: reference.typography.bodyFont,
  };
}

function detectColorHint(prompt: string): { accent?: string; accent2?: string; bg?: string; text?: string } {
  const p = prompt.toLowerCase();
  if (/\b(emerald|green|mint|eco|botanical)\b/.test(p)) {
    return { accent: '#10B981', accent2: '#059669' };
  }
  if (/\b(rose|pink|crimson|red|coral)\b/.test(p)) {
    return { accent: '#F43F5E', accent2: '#EC4899' };
  }
  if (/\b(amber|gold|orange|warm|sunset)\b/.test(p)) {
    return { accent: '#F59E0B', accent2: '#EA580C' };
  }
  if (/\b(cyan|teal|ocean|sky|blue)\b/.test(p)) {
    return { accent: '#06B6D4', accent2: '#2563EB' };
  }
  if (/\b(violet|purple|indigo|obsidian|neon)\b/.test(p)) {
    return { accent: '#7C3AED', accent2: '#3B82F6' };
  }
  return {};
}

function buildDeterministicSection(prompt: string, reference?: WebSection | null): WebSection {
  const p = prompt.trim();
  const lower = p.toLowerCase();
  const basePalette = extractPalette(reference);
  const colorHint = detectColorHint(lower);
  const palette = { ...basePalette, ...colorHint };

  let presetId = 'preset-bento';
  if (/\b(testimonial|review|quote|marquee|logo|social proof|customer)\b/.test(lower)) {
    presetId = 'preset-testimonials';
  } else if (/\b(pricing|plan|tier|subscription|billing|cost)\b/.test(lower)) {
    presetId = 'preset-pricing';
  } else if (/\b(faq|question|accordion|help)\b/.test(lower)) {
    presetId = 'preset-faq';
  } else if (/\b(contact|form|waitlist|newsletter|signup|email|subscribe)\b/.test(lower)) {
    presetId = 'preset-contact';
  } else if (/\b(cta|banner|call to action|launch|download)\b/.test(lower)) {
    presetId = 'preset-cta';
  } else if (/\b(demo|dashboard|metric|stat|analytics|preview|chart)\b/.test(lower)) {
    presetId = 'preset-demo';
  } else if (/\b(hero|header|above the fold|headline)\b/.test(lower)) {
    presetId = 'preset-hero';
  } else if (/\b(nav|navbar|menu|topbar)\b/.test(lower)) {
    presetId = 'preset-navbar';
  } else if (/\b(footer|copyright)\b/.test(lower)) {
    presetId = 'preset-footer';
  }

  const preset =
    WEB_COMPONENT_PRESETS.find((pr) => pr.id === presetId) ?? WEB_COMPONENT_PRESETS[2];
  const section = preset.build(palette);
  section.id = createSectionId('ai');

  // Customize copy using prompt context
  const cleanTitle = p.replace(/^(add|create|build|generate|make)\s+(a|an|the)?\s*/i, '').trim();
  if (cleanTitle.length > 4) {
    const titleCase = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
    section.name = titleCase.length > 26 ? `${titleCase.slice(0, 25)}…` : titleCase;
    if (section.kind === 'testimonials' && /logo|marquee/i.test(lower)) {
      section.content.heading = 'Loved by Industry-Leading Teams';
      section.content.eyebrow = 'CUSTOMER STORIES & LOGOS';
      section.content.logos = ['STRIPE', 'VERCEL', 'LINEAR', 'RAYCAST', 'CLOUDFLARE', 'FIGMA'];
    } else if (section.kind === 'cta') {
      section.content.heading = titleCase.length < 56 ? titleCase : section.content.heading;
    } else if (section.kind === 'hero') {
      section.content.heading = titleCase.length < 64 ? titleCase : section.content.heading;
    }
  }

  if (/\b(gradient|glow)\b/.test(lower)) {
    section.fill.mode = 'linear';
    section.effects.shadow = 'glow';
  } else if (/\b(light|white|clean)\b/.test(lower)) {
    section.fill.mode = 'solid';
    section.fill.solidColor = '#ffffff';
    section.typography.headingColor = '#0f172a';
    section.typography.bodyColor = '#475569';
  } else if (/\b(dark|obsidian|black)\b/.test(lower)) {
    section.fill.mode = 'solid';
    section.fill.solidColor = '#090b12';
    section.typography.headingColor = '#f8fafc';
    section.typography.bodyColor = '#94a3b8';
  }

  return section;
}

function editDeterministicSection(prompt: string, target: WebSection): WebSection {
  const lower = prompt.toLowerCase();
  const next: WebSection = JSON.parse(JSON.stringify(target)) as WebSection;
  const colorHint = detectColorHint(lower);

  if (colorHint.accent) {
    next.typography.accentColor = colorHint.accent;
    next.fill.gradientStart = colorHint.accent;
  }
  if (colorHint.accent2) {
    next.fill.gradientEnd = colorHint.accent2;
  }
  if (/\b(gradient|linear)\b/.test(lower)) {
    next.fill.mode = 'linear';
  } else if (/\b(radial|spotlight)\b/.test(lower)) {
    next.fill.mode = 'radial';
  } else if (/\b(solid)\b/.test(lower)) {
    next.fill.mode = 'solid';
  }
  if (/\b(center|centered)\b/.test(lower)) {
    next.typography.textAlign = 'center';
    next.layout.alignH = 'center';
  } else if (/\b(left)\b/.test(lower)) {
    next.typography.textAlign = 'left';
    next.layout.alignH = 'left';
  }
  if (/\b(light|white)\b/.test(lower)) {
    next.fill.mode = 'solid';
    next.fill.solidColor = '#ffffff';
    next.typography.headingColor = '#0f172a';
    next.typography.bodyColor = '#475569';
  } else if (/\b(dark|obsidian|midnight)\b/.test(lower)) {
    next.fill.solidColor = '#090b12';
    next.typography.headingColor = '#f8fafc';
    next.typography.bodyColor = '#94a3b8';
  }
  if (/\b(bigger|larger|bold|huge)\b/.test(lower)) {
    next.typography.headingSize = Math.min(84, next.typography.headingSize + 8);
    next.typography.headingWeight = 800;
  }
  if (/\b(blur|glass|glassmorphism)\b/.test(lower)) {
    next.effects.backdropBlur = 20;
  }
  if (/\b(rounded|pill|radius)\b/.test(lower)) {
    next.effects.borderRadius = 20;
  }

  // Quoted headline replacement e.g. 'change headline to "Ship 10x Faster"'
  const quoted = prompt.match(/["“]([^"”]{3,90})["”]/);
  if (quoted && quoted[1]) {
    next.content.heading = quoted[1];
  } else if (!colorHint.accent && !/\b(center|left|dark|light|gradient|blur|bigger|rounded)\b/.test(lower)) {
    const clean = prompt.replace(/^(edit|update|change|make)\s+(this\s+)?(section\s+)?/i, '').trim();
    if (clean.length > 3) {
      next.content.subheading = clean;
    }
  }

  return next;
}

export async function runAiSectionPrompt(options: {
  mode: 'generate' | 'edit';
  prompt: string;
  selectedSection: WebSection | null;
}): Promise<AiSectionActionResult> {
  const endpoint = (import.meta.env.VITE_GLEEDWAVE_AI_URL as string | undefined)?.trim();

  if (endpoint) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'web-builder-section',
          mode: options.mode,
          prompt: options.prompt,
          selectedSection: options.selectedSection,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { section?: WebSection; summary?: string };
        if (data.section && data.section.id && data.section.kind) {
          return {
            mode: options.mode,
            summary: data.summary || `AI ${options.mode === 'generate' ? 'generated' : 'updated'} ${data.section.name}`,
            section: data.section,
            source: 'remote-ai',
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic open-source section engine
    }
  }

  if (options.mode === 'edit' && options.selectedSection) {
    const updated = editDeterministicSection(options.prompt, options.selectedSection);
    return {
      mode: 'edit',
      summary: `Updated "${updated.name}"`,
      section: updated,
      source: 'local-engine',
    };
  }

  const generated = buildDeterministicSection(options.prompt, options.selectedSection);
  return {
    mode: 'generate',
    summary: `Added "${generated.name}" section`,
    section: generated,
    source: 'local-engine',
  };
}
