#!/usr/bin/env node
/**
 * Generates 24 polished, responsive, ready-to-edit website templates as
 * structured JSON schemas + crisp SVG thumbnail previews, uploads them to
 * `r2://gleedwave-studio/web/starter-templates/` (served via
 * `https://templates.gleedwave.ai/web/starter-templates/`), and writes the
 * lightweight catalog index `src/web/templateCatalog.json`.
 *
 * Zero template JSON payloads are bundled in `dist/`.
 *
 * Usage:
 *   node scripts/upload-web-templates-r2.mjs --upload
 *   node scripts/upload-web-templates-r2.mjs --dry-run
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const UPLOAD = args.includes('--upload') && !DRY_RUN;
const BUCKET = process.env.R2_BUCKET || 'gleedwave-studio';
const R2_PREFIX = 'web/starter-templates';
const PUBLIC_BASE = `https://templates.gleedwave.ai/${R2_PREFIX}`;

// Reuse existing R2 photo library URLs for crisp COEP-safe imagery
const PHOTO_BASE = 'https://templates.gleedwave.ai/photo/starter-library';
const photoUrl = (slug) => `${PHOTO_BASE}/${slug}.jpg`;

function makeTypography(t, overrides = {}) {
  return {
    headingFont: t.headingFont,
    bodyFont: t.bodyFont,
    buttonFont: t.headingFont,
    headingWeight: 700,
    headingSize: 52,
    bodySize: 16,
    lineHeight: 1.2,
    letterSpacing: -0.02,
    textAlign: 'left',
    headingColor: t.text,
    bodyColor: t.muted,
    accentColor: t.accent,
    ...overrides,
  };
}

function makeLayout(overrides = {}) {
  return {
    mode: 'auto',
    gap: 24,
    paddingTop: 72,
    paddingRight: 48,
    paddingBottom: 72,
    paddingLeft: 48,
    paddingLinked: false,
    maxWidth: '1200px',
    minHeight: 'auto',
    alignH: 'left',
    alignV: 'middle',
    distribute: 'normal',
    ...overrides,
  };
}

function makeFill(t, overrides = {}) {
  return {
    mode: 'solid',
    solidColor: t.bg,
    gradientStart: t.accent,
    gradientEnd: t.accent2,
    gradientAngle: 135,
    opacity: 100,
    ...overrides,
  };
}

function makeEffects(t, overrides = {}) {
  return {
    backdropBlur: 0,
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: t.border,
    borderRadius: 0,
    shadow: 'none',
    ...overrides,
  };
}

function makeSpacing(overrides = {}) {
  return {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    ...overrides,
  };
}

const TEMPLATE_SPECS = [
  // ===================== SaaS & AI (5) =====================
  {
    id: 'nexus-ai',
    name: 'NexusAI',
    category: 'SaaS',
    tagline: 'Dark SaaS Hero + Interactive Demo + Pricing',
    domain: 'NexusAI — Scale your workflow',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    bg: '#090b12',
    surface: '#111522',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#7C3AED',
    accent2: '#3B82F6',
    border: '#232734',
    navLinks: ['Home', 'Products', 'Enterprise', 'Pricing'],
    eyebrow: 'AI WORKFLOW ENGINE v4.2',
    heading: 'Deploy Intelligence. Automate Anything.',
    subheading: 'Build autonomous multi-agent pipelines, monitor real-time inference telemetry, and ship production AI workflows in minutes.',
    ctaPrimary: 'Start Free Trial',
    ctaSecondary: 'Watch Demo',
    heroStyle: 'dashboard',
    features: [
      { title: 'Zero-Latency Routing', description: 'Automatically balance prompts across 40+ foundation models with instant failover.', badge: '99.99% SLA' },
      { title: 'Visual Node Canvas', description: 'Compose retrieval, tool calls, and human-in-the-loop approvals without glue code.', badge: 'Drag & Drop' },
      { title: 'SOC 2 Guardrails', description: 'Built-in PII redaction, prompt-injection shields, and audit trails out of the box.', badge: 'Enterprise' },
    ],
    demoTitle: 'Interactive Demo',
    demoSub: 'Inspect live agent traces, latency percentiles, and token throughput in one unified command center.',
    testimonials: [
      { title: 'Elena Rostova', subtitle: 'VP Engineering, Vektor', description: 'NexusAI cut our agent orchestration latency by 64% and eliminated three custom microservices.' },
      { title: 'Marcus Chen', subtitle: 'CTO, Lumina Labs', description: 'We went from prototype to 2M daily automated workflows in under two weeks.' },
      { title: 'Priya Nair', subtitle: 'Head of AI, Kinetix', description: 'The built-in evaluation suite and live trace replay saved our ML team hundreds of hours.' },
    ],
    pricing: [
      { title: 'Starter', price: '$29/mo', badge: 'Solo Builders', description: 'Everything to prototype and ship your first AI workflows.', features: ['50k agent runs/mo', '12 model providers', 'Live trace debugger', 'Community support'] },
      { title: 'Pro', price: '$99/mo', badge: 'Most Popular', description: 'Built for growing product teams running production workloads.', features: ['500k agent runs/mo', 'Custom fine-tuned models', 'SOC 2 audit logs', 'Priority Slack channel'] },
      { title: 'Enterprise', price: 'Custom', badge: 'Scale', description: 'Dedicated VPC deployment, custom SLAs, and forward-deployed engineers.', features: ['Unlimited runs', 'BYO Cloud / VPC', 'SSO & SAML 2.0', '24/7 dedicated SRE'] },
    ],
    faq: [
      { title: 'Can I bring my own API keys?', description: 'Yes. Connect OpenAI, Anthropic, Gemini, or self-hosted vLLM endpoints with zero markup.' },
      { title: 'How is data privacy handled?', description: 'Zero data retention by default, encrypted at rest with AES-256 and SOC 2 Type II certified.' },
      { title: 'Can I export workflows as code?', description: 'Every visual workflow compiles cleanly to TypeScript or Python SDKs with one click.' },
    ],
    logos: ['VEKTOR', 'LUMINA', 'KINETIX', 'SYNTHESIS', 'ORBITAL'],
  },
  {
    id: 'cloudpulse',
    name: 'CloudPulse',
    category: 'SaaS',
    tagline: 'DevOps / Analytics Dashboard Landing',
    domain: 'CloudPulse — Full-Stack Observability',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    bg: '#070b14',
    surface: '#0f172a',
    text: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#06B6D4',
    accent2: '#2563EB',
    border: '#1e293b',
    navLinks: ['Platform', 'Metrics', 'Traces', 'Pricing'],
    eyebrow: 'REAL-TIME TELEMETRY',
    heading: 'See Every Millisecond Across Your Cloud.',
    subheading: 'Unified logs, OpenTelemetry traces, and eBPF kernel profiling with sub-second query speed at petabyte scale.',
    ctaPrimary: 'Deploy Agent',
    ctaSecondary: 'Live Sandbox',
    heroStyle: 'dashboard',
    features: [
      { title: 'eBPF Auto-Instrumentation', description: 'Zero code changes required. Capture HTTP, gRPC, and Postgres spans at the kernel level.', badge: 'Zero Config' },
      { title: 'Sub-Second Log Search', description: 'Columnar compression lets you grep 100 TB of JSON logs in under 400ms.', badge: '10x Faster' },
      { title: 'Smart Anomaly Alerts', description: 'Correlate deploys, p99 spikes, and error budgets before customers notice.', badge: 'AI Triage' },
    ],
    demoTitle: 'Live Telemetry Explorer',
    demoSub: 'Stream cluster health, p99 latency histograms, and distributed flamegraphs in real time.',
    testimonials: [
      { title: 'Devon Brooks', subtitle: 'Principal SRE, Hyperion', description: 'CloudPulse replaced four legacy monitoring tools and halved our observability bill.' },
      { title: 'Sora Takahashi', subtitle: 'Staff Infra, MeshGrid', description: 'Finding a memory leak in our Go worker fleet took 90 seconds with eBPF flamegraphs.' },
    ],
    pricing: [
      { title: 'Developer', price: '$0/mo', badge: 'Free Forever', description: 'For side projects and early staging clusters.', features: ['50 GB ingestion/mo', '7-day retention', '3 team seats', 'Slack alerts'] },
      { title: 'Scale', price: '$149/mo', badge: 'Best Value', description: 'High-cardinality metrics and distributed tracing.', features: ['1 TB ingestion/mo', '30-day retention', 'Unlimited seats', 'PagerDuty & Opsgenie'] },
      { title: 'Enterprise', price: 'Custom', badge: 'Dedicated', description: 'Multi-region clusters and 365-day compliance retention.', features: ['Custom volume', 'HIPAA / FedRAMP', 'PrivateLink', 'Dedicated TAM'] },
    ],
    logos: ['HYPERION', 'MESHGRID', 'KUBERNET', 'DATALINK', 'COREOPS'],
  },
  {
    id: 'flowsync',
    name: 'FlowSync',
    category: 'SaaS',
    tagline: 'Minimal Light SaaS Automation',
    domain: 'FlowSync — Calm Team Automation',
    theme: 'light',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    bg: '#ffffff',
    surface: '#f8fafc',
    text: '#0f172a',
    muted: '#475569',
    accent: '#4F46E5',
    accent2: '#0EA5E9',
    border: '#e2e8f0',
    navLinks: ['Features', 'Integrations', 'Templates', 'Pricing'],
    eyebrow: 'WORKFLOW AUTOMATION',
    heading: 'Connect Your Tools. Reclaim 12 Hours a Week.',
    subheading: 'Design crisp, reliable automations between Slack, Linear, Notion, and HubSpot with zero brittle webhooks.',
    ctaPrimary: 'Get Started Free',
    ctaSecondary: 'Explore Templates',
    heroStyle: 'split',
    features: [
      { title: '300+ Native Connectors', description: 'OAuth-managed integrations with automatic token refresh and rate-limit retries.', badge: 'Plug & Play' },
      { title: 'Branching & Delays', description: 'Add conditional logic, schedules, and approval steps in a clean visual builder.', badge: 'Logic' },
      { title: 'Versioned Rollbacks', description: 'Every workflow edit is snapshot-versioned so you can diff and revert safely.', badge: 'Safe' },
    ],
    testimonials: [
      { title: 'Hannah Lind', subtitle: 'COO, Northbound', description: 'FlowSync automated our entire client onboarding pipeline in one afternoon.' },
      { title: 'Lucas Meyer', subtitle: 'Ops Lead, Canary', description: 'Finally an automation platform that feels as calm and fast as Linear.' },
    ],
    pricing: [
      { title: 'Starter', price: '$19/mo', badge: 'Teams', description: 'Automate core team workflows effortlessly.', features: ['10,000 tasks/mo', 'Unlimited flows', '5-min sync', 'Email support'] },
      { title: 'Business', price: '$69/mo', badge: 'Popular', description: 'Instant webhooks, SSO, and custom JS steps.', features: ['100,000 tasks/mo', 'Instant triggers', 'Custom code steps', 'Audit history'] },
    ],
    logos: ['NORTHBOUND', 'CANARY', 'LINEAR', 'NOTION', 'STRIPE'],
  },
  {
    id: 'promptlab',
    name: 'PromptLab',
    category: 'SaaS',
    tagline: 'AI Tool Waitlist + Demo Grid',
    domain: 'PromptLab — Prompt Engineering IDE',
    theme: 'dark',
    headingFont: 'Syne',
    bodyFont: 'DM Sans',
    bg: '#0b0914',
    surface: '#161226',
    text: '#faf5ff',
    muted: '#c4b5fd',
    accent: '#A855F7',
    accent2: '#EC4899',
    border: '#2e244d',
    navLinks: ['Playground', 'Evals', 'Benchmarks', 'Early Access'],
    eyebrow: 'PROMPT IDE · PRIVATE BETA',
    heading: 'Test Prompts Across 30 Models Side-by-Side.',
    subheading: 'Version-control system prompts, run regression evals on real datasets, and ship deterministic AI features with confidence.',
    ctaPrimary: 'Join Waitlist',
    ctaSecondary: 'Try Live Grid',
    heroStyle: 'dashboard',
    features: [
      { title: 'Matrix Playground', description: 'Compare GPT, Claude, Gemini, and Llama outputs in a single synchronized grid.', badge: '30+ Models' },
      { title: 'Dataset Regression', description: 'Score hallucinations, JSON validity, and latency on every PR automatically.', badge: 'CI/CD' },
      { title: 'Cost Optimizer', description: 'Discover smaller models that hit 99% quality at 1/10th the token spend.', badge: 'Save 80%' },
    ],
    demoTitle: 'Multi-Model Eval Grid',
    demoSub: 'Run 500 golden test cases across 6 models and inspect diff scores instantaneously.',
    logos: ['ANTHROPIC', 'COHERE', 'MISTRAL', 'PERPLEXITY', 'MODAL'],
  },
  {
    id: 'dataforge',
    name: 'DataForge',
    category: 'SaaS',
    tagline: 'Enterprise B2B SaaS',
    domain: 'DataForge — Modern Lakehouse SQL',
    theme: 'light',
    headingFont: 'Manrope',
    bodyFont: 'Inter',
    bg: '#f8fafc',
    surface: '#ffffff',
    text: '#0f172a',
    muted: '#475569',
    accent: '#0F766E',
    accent2: '#0284C7',
    border: '#cbd5e1',
    navLinks: ['Lakehouse', 'Governance', 'Customers', 'Enterprise'],
    eyebrow: 'ENTERPRISE DATA PLATFORM',
    heading: 'Unify Warehouse Speed With Lakehouse Scale.',
    subheading: 'Query Apache Iceberg tables directly on object storage with zero ETL duplication, fine-grained RBAC, and predictable compute.',
    ctaPrimary: 'Request Demo',
    ctaSecondary: 'Read Benchmarks',
    heroStyle: 'split',
    features: [
      { title: 'Open Iceberg Native', description: 'Zero vendor lock-in. Keep data in your own R2 or S3 buckets with ACID transactions.', badge: 'Open Format' },
      { title: 'Elastic SQL Compute', description: 'Spin up isolated BI and ML warehouses in 200ms and scale to zero when idle.', badge: 'Serverless' },
      { title: 'Row-Level Governance', description: 'Enforce column masking and lineage policies across every BI tool automatically.', badge: 'ISO 27001' },
    ],
    pricing: [
      { title: 'Growth', price: '$490/mo', badge: 'Mid-Market', description: 'Predictable compute credits with zero egress fees.', features: ['Up to 50 TB Iceberg', '10 concurrent warehouses', 'dbt & Looker native', '99.9% SLA'] },
      { title: 'Enterprise', price: 'Custom', badge: 'Global', description: 'Multi-cloud replication, BYOK encryption, and 24/7 support.', features: ['Unlimited storage', 'PrivateLink & VPC', 'HIPAA / SOC 2', 'Dedicated architect'] },
    ],
    logos: ['ACME CORP', 'STRATOS', 'VERIDIAN', 'APEX GLOBAL', 'HELIOS'],
  },

  // ===================== Agency & Studio (4) =====================
  {
    id: 'obsidian-studio',
    name: 'Obsidian Studio',
    category: 'Agency',
    tagline: 'Bold Dark Creative Agency',
    domain: 'Obsidian Studio — Brand & Digital',
    theme: 'dark',
    headingFont: 'Syne',
    bodyFont: 'DM Sans',
    bg: '#08080a',
    surface: '#121216',
    text: '#fafafa',
    muted: '#a1a1aa',
    accent: '#F43F5E',
    accent2: '#FB923C',
    border: '#27272a',
    navLinks: ['Work', 'Capabilities', 'Studio', 'Contact'],
    eyebrow: 'CREATIVE DIRECTION · NYC / TOKYO',
    heading: 'We Craft Unforgettable Digital Flagships.',
    subheading: 'Obsidian is an independent design and engineering partner shaping category-defining brands, interactive launches, and spatial web experiences.',
    ctaPrimary: 'Start a Project',
    ctaSecondary: 'View Selected Work',
    heroStyle: 'editorial',
    features: [
      { title: 'Brand Identity Systems', description: 'Visual languages, custom typography, and motion guidelines built to scale.', badge: '01' },
      { title: 'Flagship Web Experiences', description: 'Award-winning WebGL, editorial layouts, and sub-second commerce builds.', badge: '02' },
      { title: 'Product Design Sprints', description: 'Zero-to-one interfaces and design systems for ambitious technology founders.', badge: '03' },
    ],
    testimonials: [
      { title: 'Claire Vance', subtitle: 'CMO, Solis Audio', description: 'Obsidian transformed our product launch into a 4.2x conversion breakthrough.' },
      { title: 'Kenji Sato', subtitle: 'Founder, Kumo AI', description: 'Rare combination of razor-sharp art direction and rock-solid frontend engineering.' },
    ],
    logos: ['SOLIS', 'KUMO AI', 'POLESTAR', 'AETHER', 'MONOLITH'],
  },
  {
    id: 'northstar-digital',
    name: 'Northstar Digital',
    category: 'Agency',
    tagline: 'Clean Editorial Branding Agency',
    domain: 'Northstar Digital — Strategy & Brand',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    bg: '#faf8f5',
    surface: '#ffffff',
    text: '#1c1917',
    muted: '#57534e',
    accent: '#B45309',
    accent2: '#0F766E',
    border: '#e7e5e4',
    navLinks: ['Case Studies', 'Approach', 'Journal', 'Inquire'],
    eyebrow: 'BRAND STRATEGY & EDITORIAL DESIGN',
    heading: 'Clarity That Turns Ambition Into Iconography.',
    subheading: 'We partner with founders and cultural institutions to articulate sharp narratives, timeless visual identities, and calm digital flagships.',
    ctaPrimary: 'Book Discovery Call',
    ctaSecondary: 'Explore Archive',
    heroStyle: 'editorial',
    features: [
      { title: 'Narrative Positioning', description: 'Category strategy, messaging architecture, and executive voice workshops.', badge: 'Strategy' },
      { title: 'Editorial Identity', description: 'Bespoke wordmarks, print collateral, and typographic systems with longevity.', badge: 'Identity' },
      { title: 'Digital Flagships', description: 'Accessible, fast, and story-driven websites engineered for editorial grace.', badge: 'Digital' },
    ],
    testimonials: [
      { title: 'Isabelle Moreau', subtitle: 'Director, Atelier Nord', description: 'Every detail felt considered. Our rebrand elevated every press and investor conversation.' },
    ],
    logos: ['ATELIER NORD', 'KINSHIP', 'VERDANT', 'MONOGRAPH', 'CEREAL'],
  },
  {
    id: 'motioncraft',
    name: 'MotionCraft',
    category: 'Agency',
    tagline: 'Video & 3D Production House',
    domain: 'MotionCraft — 3D & Film Studio',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    bg: '#09090f',
    surface: '#131320',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#38BDF8',
    accent2: '#818CF8',
    border: '#1e293b',
    navLinks: ['Showreel', '3D Films', 'Pipeline', 'Book Shoot'],
    eyebrow: '3D CINEMA & LAUNCH FILMS',
    heading: 'Cinematic 3D Films That Stop The Scroll.',
    subheading: 'From hardware reveal trailers to real-time Unreal and Houdini simulations, we direct high-impact launch visuals for tech leaders.',
    ctaPrimary: 'Play 2027 Reel',
    ctaSecondary: 'Request Treatment',
    heroStyle: 'media',
    heroImage: photoUrl('abstract-01'),
    features: [
      { title: 'Hardware Reveal Trailers', description: 'Photorealistic CAD-to-cinema lighting, macro lens choreography, and sound design.', badge: '4K 60fps' },
      { title: 'Interactive WebGL Assets', description: 'Optimized GLB/USDZ scenes ready for product configurators and hero canvases.', badge: 'Real-Time' },
      { title: 'Motion Systems', description: 'Reusable After Effects and Rive kinetic libraries for your entire product suite.', badge: 'Scalable' },
    ],
    logos: ['ARCADE', 'VOLTA', 'SONOS', 'NOTHING', 'RIVIAN'],
  },
  {
    id: 'pixelgrid',
    name: 'PixelGrid',
    category: 'Agency',
    tagline: 'Product Design Studio',
    domain: 'PixelGrid — Product & Design Systems',
    theme: 'light',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    bg: '#ffffff',
    surface: '#f4f4f5',
    text: '#09090b',
    muted: '#52525b',
    accent: '#2563EB',
    accent2: '#7C3AED',
    border: '#e4e4e7',
    navLinks: ['Work', 'Design Systems', 'Retainers', 'Contact'],
    eyebrow: 'PRODUCT DESIGN STUDIO',
    heading: 'Interfaces Engineered Down To The Sub-Pixel.',
    subheading: 'Senior product designers and design engineers embedded directly with your team to ship world-class apps and tokenized design systems.',
    ctaPrimary: 'See Retainer Plans',
    ctaSecondary: 'Browse Case Studies',
    heroStyle: 'split',
    features: [
      { title: '0 → 1 Product UI', description: 'High-craft web, desktop, and mobile interfaces prototyped in real code.', badge: 'Craft' },
      { title: 'Tokenized Design Systems', description: 'Figma libraries paired 1:1 with accessible React & Tailwind components.', badge: 'Tokens' },
      { title: 'Conversion Audits', description: 'Data-backed UX teardowns that lift onboarding activation within 30 days.', badge: 'Growth' },
    ],
    pricing: [
      { title: 'Sprint', price: '$8,500', badge: '2 Weeks', description: 'Rapid redesign of your core landing page or onboarding flow.', features: ['Dedicated Staff Designer', 'Interactive prototype', 'Production CSS/React handoff'] },
      { title: 'Embedded Partner', price: '$14k/mo', badge: 'Ongoing', description: 'Continuous product design & design-system engineering.', features: ['Async Slack + weekly syncs', 'Unlimited design requests', 'React component PRs'] },
    ],
    logos: ['RAYCAST', 'VERCEL', 'FIGMA', 'STRIPE', 'LOOM'],
  },

  // ===================== Portfolio & Personal (4) =====================
  {
    id: 'minimal-dev',
    name: 'Minimal Dev',
    category: 'Portfolio',
    tagline: 'Dark Software Engineer Portfolio',
    domain: 'Alex Rivera — Staff Systems Engineer',
    theme: 'dark',
    headingFont: 'JetBrains Mono',
    bodyFont: 'Inter',
    bg: '#0a0c10',
    surface: '#12161f',
    text: '#e2e8f0',
    muted: '#94a3b8',
    accent: '#10B981',
    accent2: '#06B6D4',
    border: '#1e293b',
    navLinks: ['Projects', 'Writing', 'Open Source', 'Resume'],
    eyebrow: '$ whoami — distributed systems & compilers',
    heading: 'Building Fast, Local-First Developer Tools.',
    subheading: 'Staff engineer obsessed with WebAssembly, Rust storage engines, and sub-16ms browser interfaces. Previously at Cloudflare & Linear.',
    ctaPrimary: 'Explore Projects',
    ctaSecondary: 'Read Technical Blog',
    heroStyle: 'editorial',
    features: [
      { title: 'TinyDB WASM', description: 'Zero-dependency SQLite-compatible embedded engine running inside SharedArrayBuffer workers.', badge: '4.8k ★' },
      { title: 'FluxDiff CLI', description: 'Syntax-aware structural code diff viewer written in Rust with tree-sitter grammars.', badge: '2.1k ★' },
      { title: 'EdgeTrace', description: 'Distributed OpenTelemetry collector compiled to 180 KB Cloudflare Workers.', badge: '1.4k ★' },
    ],
    logos: ['RUST', 'TYPESCRIPT', 'WEBASSEMBLY', 'CLOUDFLARE', 'POSTGRES'],
  },
  {
    id: 'lens-and-light',
    name: 'Lens & Light',
    category: 'Portfolio',
    tagline: 'Photography Gallery Portfolio',
    domain: 'Maya Lin — Editorial & Fine Art Photography',
    theme: 'dark',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    bg: '#0c0b0a',
    surface: '#161412',
    text: '#f5f5f4',
    muted: '#a8a29e',
    accent: '#D97706',
    accent2: '#F59E0B',
    border: '#292524',
    navLinks: ['Series', 'Editorial', 'Prints', 'Contact'],
    eyebrow: 'FINE ART & EDITORIAL PHOTOGRAPHY',
    heading: 'Quiet Moments Framed In Natural Light.',
    subheading: 'Documentary portraits, architectural studies, and limited-edition archival pigment prints shot on medium format across Kyoto, Lisbon, and Reykjavik.',
    ctaPrimary: 'View Exhibitions',
    ctaSecondary: 'Order Archival Prints',
    heroStyle: 'media',
    heroImage: photoUrl('landscape-01'),
    features: [
      { title: 'Nordic Silence (2026)', description: '18 medium-format plates exploring winter twilight along the Icelandic coast.', badge: 'Series 01' },
      { title: 'Kyoto Monoliths', description: 'Brutalist concrete and cedar shadow studies photographed at dawn.', badge: 'Series 02' },
      { title: 'Human Portraits', description: 'Intimate natural-light commissions for Monocle, Kinfolk, and Aperture.', badge: 'Editorial' },
    ],
    logos: ['APERTURE', 'KINFOLK', 'MONOCLE', 'LEICA', 'MAGNUM'],
  },
  {
    id: 'architect-co',
    name: 'Architect Co.',
    category: 'Portfolio',
    tagline: 'Clean Architectural Showcase',
    domain: 'Kengo & Partners — Architecture',
    theme: 'light',
    headingFont: 'Space Grotesk',
    bodyFont: 'DM Sans',
    bg: '#f7f6f3',
    surface: '#ffffff',
    text: '#18181b',
    muted: '#52525b',
    accent: '#18181b',
    accent2: '#52525b',
    border: '#d4d4d8',
    navLinks: ['Projects', 'Practice', 'Monographs', 'Studio'],
    eyebrow: 'ARCHITECTURE · ZURICH / COPENHAGEN',
    heading: 'Timeless Timber, Stone & Daylight Spaces.',
    subheading: 'An architectural practice dedicated to passive-solar civic buildings, serene timber pavilions, and adaptive cultural reuse.',
    ctaPrimary: 'Selected Works',
    ctaSecondary: 'Studio Profile',
    heroStyle: 'media',
    heroImage: photoUrl('architecture-01'),
    features: [
      { title: 'Fjord Timber Pavilion', description: 'Cross-laminated Nordic spruce cultural hall cantilevered over Oslo harbor.', badge: '2026 · Built' },
      { title: 'Courtyard Residence 09', description: 'Monolithic rammed-earth residence sculpted around a central moss garden.', badge: '2025 · Built' },
      { title: 'Civic Library Annex', description: 'Daylight-harvesting glass atrium restoring a 1920s brick textile mill.', badge: '2027 · Active' },
    ],
    logos: ['ARCHDAILY', 'DEZEEN', 'RIBA', 'PRITZKER', 'DOMUS'],
  },
  {
    id: 'creator-bio',
    name: 'Creator Bio',
    category: 'Portfolio',
    tagline: 'Link-in-Bio + Newsletter Hub',
    domain: 'Nora Vale — Designer & Writer',
    theme: 'dark',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    bg: '#0c0a14',
    surface: '#171326',
    text: '#f8fafc',
    muted: '#a5b4fc',
    accent: '#8B5CF6',
    accent2: '#EC4899',
    border: '#2e254d',
    navLinks: ['Newsletter', 'Courses', 'Tools', 'Sponsor'],
    eyebrow: '48,000+ WEEKLY READERS',
    heading: 'Design Craft, Indie Products & Creative Systems.',
    subheading: 'Hey, I’m Nora. Every Sunday I share actionable teardowns on UI craft, solo-founder revenue, and the tools I use to ship faster.',
    ctaPrimary: 'Subscribe Free',
    ctaSecondary: 'Browse Starter Kits',
    heroStyle: 'centered',
    features: [
      { title: 'Weekly Design Teardowns', description: '5-minute visual essays dissecting the best interfaces on the web.', badge: 'Free' },
      { title: 'UI Mastery Course', description: '6 hours of hands-on lessons covering typography, grids, and micro-interactions.', badge: '$129' },
      { title: 'Creator Resource Vault', description: 'My curated Notion OS, Figma token kits, and camera gear list.', badge: 'Updated' },
    ],
    logos: ['SUBSTACK', 'YOUTUBE', 'FIGMA', 'NOTION', 'X / SOCIAL'],
  },

  // ===================== E-Commerce & Product (4) =====================
  {
    id: 'kicks-store',
    name: 'Kicks Store',
    category: 'E-Commerce',
    tagline: 'Streetwear / Sneaker Drop Storefront',
    domain: 'KICKS LAB — Limited Footwear Drops',
    theme: 'dark',
    headingFont: 'Syne',
    bodyFont: 'Inter',
    bg: '#09090b',
    surface: '#18181b',
    text: '#fafafa',
    muted: '#a1a1aa',
    accent: '#EF4444',
    accent2: '#F97316',
    border: '#27272a',
    navLinks: ['Drops', 'Archive', 'Lookbook', 'Bag (2)'],
    eyebrow: 'DROP 014 · LIMITED 500 PAIRS',
    heading: 'AERO-X CARBON RUNNER. BUILT FOR THE STREETS.',
    subheading: 'Engineered knit upper, dual-density supercritical foam, and full-length carbon plate. Numbered edition shipping worldwide.',
    ctaPrimary: 'Shop Drop — $220',
    ctaSecondary: 'Explore Lookbook',
    heroStyle: 'media',
    heroImage: photoUrl('product-01'),
    features: [
      { title: 'Aero-X Obsidian', description: 'Triple-black ballistic mesh with reflective 3M heel cage.', badge: '$220' },
      { title: 'Aero-X Solar Flare', description: 'Infrared gradient midsole with translucent outsole traction.', badge: '$240' },
      { title: 'Stride Low Chalk', description: 'Full-grain Italian nubuck everyday court silhouette.', badge: '$185' },
    ],
    testimonials: [
      { title: 'Jordan K.', subtitle: 'Verified Buyer', description: 'Lightest daily runner in my rotation. Packaging and build quality are insane.' },
      { title: 'Talia M.', subtitle: 'Sneaker Collector', description: 'True to size, crazy bounce, and the reflective hits look unreal at night.' },
    ],
    logos: ['HYPEBEAST', 'HIGHXTAR', 'COMPLEX', 'HIGHSNOBIETY', 'GQ'],
  },
  {
    id: 'audiogear',
    name: 'AudioGear',
    category: 'E-Commerce',
    tagline: 'Hardware Product Launch Page',
    domain: 'SONIC ONE — Reference Planar Headphones',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    bg: '#0a0b0e',
    surface: '#14161c',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#F59E0B',
    accent2: '#EA580C',
    border: '#272933',
    navLinks: ['Overview', 'Acoustics', 'Specs', 'Pre-Order'],
    eyebrow: 'INTRODUCING SONIC ONE',
    heading: 'Studio Reference Sound. Zero Wires.',
    subheading: 'Custom 50mm planar magnetic drivers, CNC-machined aerospace aluminum yokes, and 60-hour lossless spatial playback.',
    ctaPrimary: 'Pre-Order — $499',
    ctaSecondary: 'Explore Acoustics',
    heroStyle: 'media',
    heroImage: photoUrl('product-02'),
    features: [
      { title: '50mm Planar Drivers', description: 'Ultra-thin 2-micron diaphragm delivers 5Hz–45kHz clarity with <0.05% distortion.', badge: 'Hi-Res' },
      { title: 'Adaptive Hybrid ANC', description: '8 beamforming microphones cancel up to 46dB of cabin and studio noise.', badge: '-46 dB' },
      { title: '60-Hour Battery', description: 'USB-C lossless DAC mode plus 10-minute rapid charge for 8 hours of listening.', badge: '60h' },
    ],
    logos: ['WHAT HI-FI', 'THE VERGE', 'SOUND ON SOUND', 'WIRED', 'TAPE OP'],
  },
  {
    id: 'botanica',
    name: 'Botanica',
    category: 'E-Commerce',
    tagline: 'Minimal Organic Skincare Shop',
    domain: 'Botanica — Botanical Skincare Rituals',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    bg: '#f7f5f0',
    surface: '#ffffff',
    text: '#1c241e',
    muted: '#526056',
    accent: '#2F6F4E',
    accent2: '#65A30D',
    border: '#e2ded5',
    navLinks: ['Shop All', 'Rituals', 'Ingredients', 'Journal'],
    eyebrow: 'CERTIFIED ORGANIC · SMALL BATCH',
    heading: 'Cold-Pressed Botanicals For Radiant Skin.',
    subheading: 'Clinically tested plant actives formulated without silicones or synthetic fragrance. Refillable violet glass made in Provence.',
    ctaPrimary: 'Shop Best Sellers',
    ctaSecondary: 'Take Skin Quiz',
    heroStyle: 'media',
    heroImage: photoUrl('nature-01'),
    features: [
      { title: 'Dew Barrier Serum', description: 'Squalane, sea buckthorn, and 5% niacinamide for glass-skin hydration.', badge: '$64' },
      { title: 'Cedar Cleansing Balm', description: 'Melts SPF and makeup effortlessly while calming sensitive skin.', badge: '$48' },
      { title: 'Cloud Matcha Cream', description: 'Whipped ceramide moisturizer infused with antioxidant green tea.', badge: '$58' },
    ],
    testimonials: [
      { title: 'Camille D.', subtitle: 'Verified Customer', description: 'My redness vanished in ten days and the glass bottle looks gorgeous on my vanity.' },
    ],
    logos: ['VOGUE', 'ALLURE', 'GOOP', 'BYRDIE', 'WALLPAPER*'],
  },
  {
    id: 'brew-roasters',
    name: 'Brew Roasters',
    category: 'E-Commerce',
    tagline: 'Specialty Coffee Subscription',
    domain: 'Brew Roasters — Single-Origin Coffee',
    theme: 'light',
    headingFont: 'Fraunces',
    bodyFont: 'DM Sans',
    bg: '#fbf7f2',
    surface: '#ffffff',
    text: '#231710',
    muted: '#6b4f3e',
    accent: '#B45309',
    accent2: '#9A3412',
    border: '#e7d9c9',
    navLinks: ['Roasts', 'Subscribe', 'Brew Guides', 'Cafes'],
    eyebrow: 'ROASTED TO ORDER IN PORTLAND',
    heading: 'Direct-Trade Micro-Lots Delivered Peak Fresh.',
    subheading: 'Traceable single-origin coffees roasted every Tuesday on a vintage Probat and shipped within 24 hours of peak degas.',
    ctaPrimary: 'Start Subscription',
    ctaSecondary: 'Shop Single Origins',
    heroStyle: 'media',
    heroImage: photoUrl('food-01'),
    features: [
      { title: 'Ethiopia Yirgacheffe', description: 'Washed heirloom · Tasting notes of jasmine, bergamot, and white peach.', badge: '$21' },
      { title: 'Colombia Huila Pink Bourbon', description: 'Honey process · Notes of blood orange, panela, and silky cocoa.', badge: '$23' },
      { title: 'House Espresso Blend', description: 'Balanced dark chocolate, toasted hazelnut, and syrupy crema.', badge: '$19' },
    ],
    pricing: [
      { title: '1 Bag / Bi-Weekly', price: '$18/bag', badge: 'Save 15%', description: 'Rotating single-origin filter roasts with tasting cards.', features: ['Free US shipping', 'Pause or skip anytime', 'Whole bean or ground'] },
      { title: '2 Bags / Bi-Weekly', price: '$34/ship', badge: 'Best Value', description: 'For households and studio espresso bars.', features: ['Priority micro-lot access', 'Free shipping', 'Complimentary tote'] },
    ],
    logos: ['SPRUDGE', 'PERFECT DAILY GRIND', 'BON APPETIT', 'GEAR PATROL', 'KIN'],
  },

  // ===================== Fintech & Startup (3) =====================
  {
    id: 'fintech-dark',
    name: 'Fintech Dark',
    category: 'Fintech',
    tagline: 'Crypto/Banking Card Launch',
    domain: 'AURA CARD — Global Metal Treasury',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    bg: '#07090f',
    surface: '#111524',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#6366F1',
    accent2: '#22D3EE',
    border: '#1f2937',
    navLinks: ['Metal Card', 'Treasury', 'Yield', 'Security'],
    eyebrow: 'GLOBAL MULTI-CURRENCY TREASURY',
    heading: 'One Metal Card. 150 Currencies. Zero FX Fees.',
    subheading: 'Issue instant virtual and tungsten corporate cards, earn 4.9% APY on idle USD & USDC treasury, and close books in real time.',
    ctaPrimary: 'Claim Metal Card',
    ctaSecondary: 'Explore Treasury',
    heroStyle: 'dashboard',
    features: [
      { title: 'Instant Virtual Cards', description: 'Spin up merchant-locked cards with per-transaction limits in two seconds.', badge: 'Unlimited' },
      { title: '4.90% Treasury Yield', description: 'Backed 100% by short-duration US Treasury Bills with same-day liquidity.', badge: '4.90% APY' },
      { title: 'Hardware-Grade Security', description: 'MPC custody, biometric approvals, and real-time fraud anomaly scoring.', badge: 'SOC 2' },
    ],
    testimonials: [
      { title: 'Liam O’Connor', subtitle: 'CFO, Stride Robotics', description: 'Aura saved us $42,000 in wire and FX fees in our first quarter alone.' },
    ],
    logos: ['VISA INFINITE', 'FDIC INSURED', 'SOC 2 TYPE II', 'STRIPE', 'NETSUITE'],
  },
  {
    id: 'payflow',
    name: 'PayFlow',
    category: 'Fintech',
    tagline: 'Clean Light Payment Infrastructure',
    domain: 'PayFlow — Global Checkout APIs',
    theme: 'light',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    bg: '#ffffff',
    surface: '#f8fafc',
    text: '#0f172a',
    muted: '#475569',
    accent: '#0284C7',
    accent2: '#10B981',
    border: '#e2e8f0',
    navLinks: ['Payments', 'Billing', 'Developers', 'Pricing'],
    eyebrow: 'PAYMENTS INFRASTRUCTURE',
    heading: 'Accept Global Payments With 7 Lines of Code.',
    subheading: 'Boost authorization rates by 3.8% with smart network tokens, local payment methods in 90+ countries, and instant payouts.',
    ctaPrimary: 'Start Integrating',
    ctaSecondary: 'Read API Docs',
    heroStyle: 'split',
    features: [
      { title: 'One-Click Checkout', description: 'Apple Pay, Google Pay, SEPA, Pix, and cards in a drop-in UI element.', badge: '+3.8% Auth' },
      { title: 'Usage-Based Billing', description: 'Metered subscriptions, proration, and automated dunning built natively.', badge: 'SaaS Ready' },
      { title: 'Radar Fraud Shield', description: 'Machine-learning risk scoring trained on 1B+ global transactions.', badge: '0.02% Chargeback' },
    ],
    pricing: [
      { title: 'Standard', price: '2.6% + 20¢', badge: 'Pay As You Go', description: 'Transparent pricing with zero monthly platform fees.', features: ['All global cards & wallets', 'Fraud protection included', 'Next-day payouts'] },
      { title: 'Enterprise', price: 'IC++ Custom', badge: 'High Volume', description: 'Interchange-plus pricing for $1M+ monthly volume.', features: ['Dedicated solutions engineer', 'Custom payout schedules', '99.999% uptime SLA'] },
    ],
    logos: ['SHOPIFY', 'LINEAR', 'FIGMA', 'NOTION', 'VERCEL'],
  },
  {
    id: 'vault-capital',
    name: 'Vault Capital',
    category: 'Fintech',
    tagline: 'Modern Venture Fund Site',
    domain: 'Vault Capital — Seed to Series B',
    theme: 'dark',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    bg: '#0b0e11',
    surface: '#13181e',
    text: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#10B981',
    accent2: '#34D399',
    border: '#1f2937',
    navLinks: ['Thesis', 'Portfolio', 'Team', 'Pitch Us'],
    eyebrow: 'FUND IV · $420M AUM',
    heading: 'Backing Technical Founders Building Enduring Infrastructure.',
    subheading: 'We lead Seed and Series A rounds in AI systems, developer infrastructure, robotics, and climate hardware across San Francisco and London.',
    ctaPrimary: 'Explore Portfolio',
    ctaSecondary: 'Read Investment Thesis',
    heroStyle: 'editorial',
    features: [
      { title: '$1M – $12M Initial Checks', description: 'High-conviction lead partner from the first prototype to global scale.', badge: 'Seed / A' },
      { title: 'Operator Network', description: 'Direct access to 200+ Fortune 500 CISOs, CTOs, and founding recruiters.', badge: 'Network' },
      { title: 'Long-Term Alignment', description: '15-year fund structure designed to support generational deep-tech outcomes.', badge: 'Patient' },
    ],
    logos: ['HYPERION', 'NEXUS AI', 'QUANTUM', 'VORTEX', 'TERRA'],
  },

  // ===================== Local, Event & Editorial (4) =====================
  {
    id: 'table-and-ember',
    name: 'Table & Ember',
    category: 'Restaurant',
    tagline: 'Restaurant Menu + Reservations',
    domain: 'Table & Ember — Wood-Fired Kitchen',
    theme: 'dark',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    bg: '#120f0d',
    surface: '#1c1714',
    text: '#faf6f0',
    muted: '#b8a99a',
    accent: '#D97706',
    accent2: '#B45309',
    border: '#2e2620',
    navLinks: ['Menu', 'Tasting', 'Wine Cellar', 'Reserve'],
    eyebrow: 'WOOD-FIRED HEARTH · SAN FRANCISCO',
    heading: 'Seasonal California Produce Kissed By White Oak.',
    subheading: 'An intimate 42-seat dining room celebrating live-fire cooking, biodynamic coastal wines, and hand-milled heritage grains.',
    ctaPrimary: 'Reserve a Table',
    ctaSecondary: 'View Tonight’s Menu',
    heroStyle: 'media',
    heroImage: photoUrl('food-02'),
    features: [
      { title: 'Hearth-Roasted Hokkaido Scallop', description: 'Brown butter dashi, charred Meyer lemon, and crispy sea lettuce.', badge: '$28' },
      { title: 'Dry-Aged Duck Breast', description: 'Black mission fig glaze, smoked parsnip purée, and wild thyme jus.', badge: '$46' },
      { title: 'Smoked Honey Basque Cheesecake', description: 'Caramelized top, roasted apricot compote, and flaky sea salt.', badge: '$16' },
    ],
    testimonials: [
      { title: 'SF Chronicle', subtitle: 'Top 100 Restaurants', description: 'Every dish carries the unmistakable restraint and warmth of a master hearth kitchen.' },
    ],
    logos: ['MICHELIN GUIDE', 'EATER SF', 'BON APPETIT', 'RESY', 'JAMES BEARD'],
  },
  {
    id: 'summit-2027',
    name: 'Summit 2027',
    category: 'Event',
    tagline: 'Tech Conference + Speakers + Tickets',
    domain: 'SUMMIT 2027 — AI & Design Systems Conf',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    bg: '#080914',
    surface: '#111428',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#6366F1',
    accent2: '#EC4899',
    border: '#23284d',
    navLinks: ['Speakers', 'Schedule', 'Workshops', 'Get Tickets'],
    eyebrow: 'OCTOBER 14–16, 2027 · SAN FRANCISCO',
    heading: 'Where Frontier AI Meets Craft & Design.',
    subheading: 'Three days of live keynotes, hands-on engineering workshops, and 2,500+ builders shaping the next decade of software.',
    ctaPrimary: 'Reserve Early Pass',
    ctaSecondary: 'View 40+ Speakers',
    heroStyle: 'centered',
    features: [
      { title: 'Dr. Maya Patel', description: 'Chief Scientist, Orbital AI — Keynote: Reasoning Models at the Edge.', badge: 'Day 1 · 10am' },
      { title: 'Jonas Lindholm', description: 'VP Design, Linear — Talk: Sub-16ms Interfaces & Calm Software.', badge: 'Day 2 · 11am' },
      { title: 'Amara Okafor', description: 'Principal Engineer, Cloudflare — Workshop: Zero-Latency WASM.', badge: 'Day 3 · 2pm' },
    ],
    pricing: [
      { title: 'Builder Pass', price: '$349', badge: 'Early Bird', description: 'Full access to all mainstage talks and expo floor.', features: ['All 3 days of keynotes', 'After-party access', 'HD talk recordings'] },
      { title: 'Workshop + VIP', price: '$699', badge: 'Limited', description: 'Hands-on labs, speaker dinner, and front-row seating.', features: ['2 hands-on workshops', 'Speaker lounge & dinner', 'Priority check-in'] },
    ],
    logos: ['CLOUDFLARE', 'VERCEL', 'FIGMA', 'LINEAR', 'RAYCAST'],
  },
  {
    id: 'journal-press',
    name: 'Journal Press',
    category: 'Blog',
    tagline: 'Modern Magazine / Blog Layout',
    domain: 'THE JOURNAL — Essays on Tech & Culture',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    bg: '#ffffff',
    surface: '#f8fafc',
    text: '#0f172a',
    muted: '#475569',
    accent: '#E11D48',
    accent2: '#7C3AED',
    border: '#e2e8f0',
    navLinks: ['Essays', 'Design', 'Engineering', 'Subscribe'],
    eyebrow: 'ISSUE 42 · WINTER EDITION',
    heading: 'Long-Form Essays On Software Craft & Visual Culture.',
    subheading: 'Independent reporting, deep technical retrospectives, and interviews with the designers and engineers building tomorrow’s tools.',
    ctaPrimary: 'Read Cover Story',
    ctaSecondary: 'Subscribe Weekly',
    heroStyle: 'editorial',
    features: [
      { title: 'Why Local-First Apps Feel Magical', description: 'Inside the architecture of CRDTs, IndexedDB, and zero-spinner creative suites.', badge: '12 min read' },
      { title: 'The Renaissance of Variable Typography', description: 'How optical sizing and fluid axes are transforming editorial web layouts.', badge: '8 min read' },
      { title: 'Inside WebGPU Compute Shaders', description: 'Bringing real-time color grading and 3D lighting directly into the browser.', badge: '15 min read' },
    ],
    logos: ['LONGREADS', 'HACKER NEWS', 'DENSE DISCOVERY', 'SUBSTACK', 'ARENA'],
  },
  {
    id: 'launchpad',
    name: 'LaunchPad',
    category: 'Event',
    tagline: 'Coming Soon / Product Hunt Teaser',
    domain: 'LaunchPad — Private Beta Countdown',
    theme: 'dark',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    bg: '#090a11',
    surface: '#121524',
    text: '#f8fafc',
    muted: '#94a3b8',
    accent: '#8B5CF6',
    accent2: '#06B6D4',
    border: '#232842',
    navLinks: ['Preview', 'Roadmap', 'Changelog', 'Join Beta'],
    eyebrow: 'LAUNCHING ON PRODUCT HUNT · 14 DAYS',
    heading: 'Something Ridiculously Fast Is About To Ship.',
    subheading: 'Join 18,400+ makers on the early-access list. Lock in founding member perks, lifetime 40% discount, and Day-1 invite codes.',
    ctaPrimary: 'Claim Early Invite',
    ctaSecondary: 'View Live Roadmap',
    heroStyle: 'centered',
    features: [
      { title: 'Instant Multiplayer', description: 'Real-time cursor presence and conflict-free editing out of the box.', badge: 'Q1 2027' },
      { title: 'One-Click Publish', description: 'Deploy static bundles globally to 300+ edge locations in under 2 seconds.', badge: 'Q1 2027' },
      { title: 'Founding Member Perks', description: 'First 1,000 signups unlock Pro tier free for 6 months + custom badge.', badge: 'Limited' },
    ],
    logos: ['PRODUCT HUNT', 'Y COMBINATOR', 'INDIE HACKERS', 'BETALIST', 'GITHUB'],
  },
];

function buildSectionsForTemplate(t) {
  const sections = [];

  // 1. Navbar
  sections.push({
    id: `${t.id}-navbar`,
    name: 'Navbar',
    kind: 'navbar',
    visible: true,
    locked: false,
    layout: makeLayout({ paddingTop: 18, paddingBottom: 18, paddingLeft: 40, paddingRight: 40, gap: 20 }),
    typography: makeTypography(t, { headingSize: 18, bodySize: 14, headingWeight: 700 }),
    fill: makeFill(t, { mode: 'solid', solidColor: t.bg, opacity: 96 }),
    effects: makeEffects(t, { backdropBlur: 12, borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      brandName: t.name,
      navLinks: t.navLinks,
      ctaPrimary: t.ctaPrimary,
      ctaSecondary: 'Log in',
    },
  });

  // 2. Hero Section
  const heroFill =
    t.theme === 'dark'
      ? makeFill(t, {
          mode: 'linear',
          solidColor: t.bg,
          gradientStart: t.accent,
          gradientEnd: t.accent2,
          gradientAngle: 135,
          opacity: 100,
        })
      : makeFill(t, {
          mode: 'solid',
          solidColor: t.bg,
          gradientStart: t.accent,
          gradientEnd: t.accent2,
          gradientAngle: 135,
          opacity: 100,
        });

  sections.push({
    id: `${t.id}-hero`,
    name: 'Hero Section',
    kind: 'hero',
    visible: true,
    locked: false,
    layout: makeLayout({
      paddingTop: 80,
      paddingBottom: 80,
      paddingLeft: 48,
      paddingRight: 48,
      gap: 24,
      alignH: t.heroStyle === 'centered' ? 'center' : 'left',
    }),
    typography: makeTypography(t, {
      headingSize: 56,
      bodySize: 17,
      lineHeight: 1.12,
      textAlign: t.heroStyle === 'centered' ? 'center' : 'left',
    }),
    fill: heroFill,
    effects: makeEffects(t, { backdropBlur: 16, borderWidth: 0, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      eyebrow: t.eyebrow,
      heading: t.heading,
      subheading: t.subheading,
      ctaPrimary: t.ctaPrimary,
      ctaSecondary: t.ctaSecondary,
      imageUrl: t.heroImage || '',
      heroStyle: t.heroStyle,
      logos: t.logos || [],
    },
  });

  // 3. Feature Grid
  sections.push({
    id: `${t.id}-features`,
    name: 'Feature Grid',
    kind: 'features',
    visible: true,
    locked: false,
    layout: makeLayout({ mode: 'grid', paddingTop: 72, paddingBottom: 72, gap: 24 }),
    typography: makeTypography(t, { headingSize: 34, bodySize: 15, textAlign: 'center' }),
    fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
    effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      eyebrow: 'CAPABILITIES',
      heading: t.category === 'E-Commerce' || t.category === 'Restaurant' ? 'Featured Collection' : `Built for ${t.category} Excellence`,
      subheading: t.tagline,
      items: t.features.map((f, idx) => ({
        id: `${t.id}-feat-${idx + 1}`,
        title: f.title,
        description: f.description,
        badge: f.badge,
      })),
    },
  });

  // 4. Interactive Demo (for SaaS/Fintech or Showcase)
  if (t.demoTitle) {
    sections.push({
      id: `${t.id}-demo`,
      name: 'Interactive Demo',
      kind: 'demo',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 68, paddingBottom: 68, gap: 24, alignH: 'center' }),
      typography: makeTypography(t, { headingSize: 36, bodySize: 16, textAlign: 'center' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border, borderRadius: 0 }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'LIVE PREVIEW',
        heading: t.demoTitle,
        subheading: t.demoSub,
        stats: [
          { value: '99.98%', label: 'Uptime SLA' },
          { value: '14ms', label: 'Global p95' },
          { value: '2.4M+', label: 'Daily Events' },
          { value: 'SOC 2', label: 'Type II Ready' },
        ],
      },
    });
  }

  // 5. Testimonials
  if (t.testimonials && t.testimonials.length > 0) {
    sections.push({
      id: `${t.id}-testimonials`,
      name: 'Testimonials',
      kind: 'testimonials',
      visible: true,
      locked: false,
      layout: makeLayout({ mode: 'grid', paddingTop: 68, paddingBottom: 68, gap: 24 }),
      typography: makeTypography(t, { headingSize: 32, bodySize: 15, textAlign: 'center' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'TRUSTED BY LEADERS',
        heading: 'Loved by Modern Teams',
        subheading: 'Real stories from customers shipping faster every day.',
        logos: t.logos || [],
        items: t.testimonials.map((tm, idx) => ({
          id: `${t.id}-tm-${idx + 1}`,
          title: tm.title,
          subtitle: tm.subtitle,
          description: tm.description,
        })),
      },
    });
  }

  // 6. Pricing
  if (t.pricing && t.pricing.length > 0) {
    sections.push({
      id: `${t.id}-pricing`,
      name: 'Pricing',
      kind: 'pricing',
      visible: true,
      locked: false,
      layout: makeLayout({ mode: 'grid', paddingTop: 72, paddingBottom: 72, gap: 24 }),
      typography: makeTypography(t, { headingSize: 36, bodySize: 15, textAlign: 'center' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'SIMPLE PRICING',
        heading: 'Transparent Plans That Scale With You',
        subheading: 'Start free, upgrade when you need dedicated scale.',
        items: t.pricing.map((p, idx) => ({
          id: `${t.id}-price-${idx + 1}`,
          title: p.title,
          price: p.price,
          badge: p.badge,
          description: p.description,
          features: p.features,
        })),
      },
    });
  }

  // 7. FAQ or CTA
  if (t.faq && t.faq.length > 0) {
    sections.push({
      id: `${t.id}-faq`,
      name: 'FAQ',
      kind: 'faq',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 16 }),
      typography: makeTypography(t, { headingSize: 32, bodySize: 15, textAlign: 'left' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'QUESTIONS',
        heading: 'Frequently Asked Questions',
        subheading: 'Everything you need to know before getting started.',
        items: t.faq.map((q, idx) => ({
          id: `${t.id}-faq-${idx + 1}`,
          title: q.title,
          description: q.description,
        })),
      },
    });
  } else {
    sections.push({
      id: `${t.id}-cta`,
      name: 'CTA Banner',
      kind: 'cta',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 72, paddingBottom: 72, gap: 20, alignH: 'center' }),
      typography: makeTypography(t, { headingSize: 38, bodySize: 16, textAlign: 'center' }),
      fill: makeFill(t, {
        mode: 'linear',
        solidColor: t.surface,
        gradientStart: t.accent,
        gradientEnd: t.accent2,
        gradientAngle: 120,
      }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'GET STARTED',
        heading: `Ready to Experience ${t.name}?`,
        subheading: t.tagline,
        ctaPrimary: t.ctaPrimary,
        ctaSecondary: t.ctaSecondary,
      },
    });
  }

  // 8. Footer
  sections.push({
    id: `${t.id}-footer`,
    name: 'Footer',
    kind: 'footer',
    visible: true,
    locked: false,
    layout: makeLayout({ paddingTop: 44, paddingBottom: 44, gap: 16 }),
    typography: makeTypography(t, { headingSize: 16, bodySize: 13 }),
    fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
    effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      brandName: t.name,
      navLinks: [...t.navLinks, 'Privacy', 'Terms'],
      copyright: `© 2027 ${t.name}. All rights reserved. Built with Gleedwave Web.`,
    },
  });

  return sections;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderThumbnailSvg(t) {
  const isDark = t.theme === 'dark';
  const cardBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)';
  const lineCol = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
  const shortHeading = t.heading.length > 30 ? `${t.heading.slice(0, 29)}…` : t.heading;
  const shortTag = t.tagline.length > 36 ? `${t.tagline.slice(0, 35)}…` : t.tagline;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200" fill="none">
  <defs>
    <linearGradient id="g-${t.id}" x1="0" y1="0" x2="320" y2="140" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${t.accent}" stop-opacity="${isDark ? '0.45' : '0.16'}"/>
      <stop offset="100%" stop-color="${t.accent2}" stop-opacity="${isDark ? '0.28' : '0.06'}"/>
    </linearGradient>
    <linearGradient id="btn-${t.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${t.accent}"/>
      <stop offset="100%" stop-color="${t.accent2}"/>
    </linearGradient>
  </defs>
  <rect width="320" height="200" rx="8" fill="${t.bg}"/>
  <rect x="0.5" y="0.5" width="319" height="199" rx="7.5" stroke="${t.border}"/>
  <!-- Mini Navbar -->
  <rect x="0" y="0" width="320" height="24" fill="${t.surface}"/>
  <circle cx="14" cy="12" r="4" fill="url(#btn-${t.id})"/>
  <text x="24" y="15" font-family="system-ui, -apple-system, sans-serif" font-size="8.5" font-weight="700" fill="${t.text}">${escapeXml(t.name)}</text>
  <rect x="160" y="10" width="22" height="4" rx="2" fill="${lineCol}"/>
  <rect x="190" y="10" width="22" height="4" rx="2" fill="${lineCol}"/>
  <rect x="220" y="10" width="22" height="4" rx="2" fill="${lineCol}"/>
  <rect x="266" y="7" width="40" height="10" rx="4" fill="url(#btn-${t.id})"/>
  <!-- Hero Area -->
  <rect x="12" y="32" width="296" height="94" rx="8" fill="url(#g-${t.id})" stroke="${t.border}" stroke-width="0.75"/>
  <rect x="24" y="44" width="66" height="10" rx="5" fill="${t.accent}" fill-opacity="0.22"/>
  <text x="30" y="51.5" font-family="system-ui, sans-serif" font-size="6" font-weight="700" fill="${t.accent}">${escapeXml(t.category.toUpperCase())}</text>
  <text x="24" y="70" font-family="system-ui, -apple-system, sans-serif" font-size="11.5" font-weight="800" fill="${t.text}">${escapeXml(shortHeading)}</text>
  <text x="24" y="84" font-family="system-ui, sans-serif" font-size="7.5" fill="${t.muted}">${escapeXml(shortTag)}</text>
  <rect x="24" y="96" width="62" height="16" rx="4" fill="url(#btn-${t.id})"/>
  <rect x="94" y="96" width="52" height="16" rx="4" fill="${cardBg}" stroke="${t.border}" stroke-width="0.75"/>
  <!-- Mini Mockup Card on Right -->
  <rect x="206" y="44" width="90" height="70" rx="6" fill="${t.surface}" stroke="${t.border}" stroke-width="0.75"/>
  <rect x="214" y="53" width="38" height="5" rx="2.5" fill="${t.accent}" fill-opacity="0.8"/>
  <rect x="214" y="64" width="72" height="4" rx="2" fill="${lineCol}"/>
  <rect x="214" y="73" width="58" height="4" rx="2" fill="${lineCol}"/>
  <rect x="214" y="86" width="32" height="20" rx="4" fill="${t.accent}" fill-opacity="0.2"/>
  <rect x="252" y="86" width="34" height="20" rx="4" fill="${t.accent2}" fill-opacity="0.22"/>
  <!-- Feature Cards Row -->
  <rect x="12" y="136" width="93" height="52" rx="6" fill="${t.surface}" stroke="${t.border}" stroke-width="0.75"/>
  <rect x="20" y="145" width="14" height="14" rx="4" fill="${t.accent}" fill-opacity="0.25"/>
  <rect x="20" y="165" width="58" height="5" rx="2" fill="${t.text}" fill-opacity="0.75"/>
  <rect x="20" y="175" width="74" height="4" rx="2" fill="${lineCol}"/>

  <rect x="113.5" y="136" width="93" height="52" rx="6" fill="${t.surface}" stroke="${t.border}" stroke-width="0.75"/>
  <rect x="121.5" y="145" width="14" height="14" rx="4" fill="${t.accent2}" fill-opacity="0.25"/>
  <rect x="121.5" y="165" width="54" height="5" rx="2" fill="${t.text}" fill-opacity="0.75"/>
  <rect x="121.5" y="175" width="72" height="4" rx="2" fill="${lineCol}"/>

  <rect x="215" y="136" width="93" height="52" rx="6" fill="${t.surface}" stroke="${t.border}" stroke-width="0.75"/>
  <rect x="223" y="145" width="14" height="14" rx="4" fill="${t.accent}" fill-opacity="0.25"/>
  <rect x="223" y="165" width="60" height="5" rx="2" fill="${t.text}" fill-opacity="0.75"/>
  <rect x="223" y="175" width="70" height="4" rx="2" fill="${lineCol}"/>
</svg>
`;
}

function uploadToR2(r2Key, localFile, contentType, cacheControl) {
  execFileSync(
    'npx',
    [
      '--yes',
      'wrangler',
      'r2',
      'object',
      'put',
      `${BUCKET}/${r2Key}`,
      '--file',
      localFile,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
      '--remote',
    ],
    { stdio: 'pipe' },
  );
}

async function main() {
  if (TEMPLATE_SPECS.length !== 24) {
    throw new Error(`Expected 24 templates, got ${TEMPLATE_SPECS.length}`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gleedwave-web-tpl-'));
  const catalog = [];
  let totalBytes = 0;

  for (let i = 0; i < TEMPLATE_SPECS.length; i += 1) {
    const t = TEMPLATE_SPECS[i];
    const sections = buildSectionsForTemplate(t);
    const fullSchema = {
      id: t.id,
      name: t.name,
      category: t.category,
      tagline: t.tagline,
      domain: t.domain,
      theme: t.theme,
      palette: {
        bg: t.bg,
        surface: t.surface,
        text: t.text,
        muted: t.muted,
        accent: t.accent,
        accent2: t.accent2,
        border: t.border,
      },
      fonts: {
        heading: t.headingFont,
        body: t.bodyFont,
      },
      pages: [
        {
          id: 'page-home',
          name: 'Home',
          slug: '/',
          sections,
        },
        {
          id: 'page-about',
          name: 'About',
          slug: '/about',
          sections: [
            sections[0],
            {
              ...sections[1],
              id: `${t.id}-about-hero`,
              name: 'About Hero',
              content: {
                ...sections[1].content,
                eyebrow: `ABOUT ${t.name.toUpperCase()}`,
                heading: `The Team Behind ${t.name}.`,
                subheading: `We started ${t.name} to set a new standard in ${t.category} with relentless attention to craft, speed, and clarity.`,
              },
            },
            sections[sections.length - 1],
          ],
        },
      ],
    };

    const jsonStr = JSON.stringify(fullSchema, null, 2) + '\n';
    const svgStr = renderThumbnailSvg(t);

    const jsonPath = path.join(tmpDir, `${t.id}.json`);
    const svgPath = path.join(tmpDir, `${t.id}.svg`);
    fs.writeFileSync(jsonPath, jsonStr, 'utf8');
    fs.writeFileSync(svgPath, svgStr, 'utf8');

    totalBytes += Buffer.byteLength(jsonStr) + Buffer.byteLength(svgStr);

    const jsonKey = `${R2_PREFIX}/${t.id}.json`;
    const thumbKey = `${R2_PREFIX}/thumbs/${t.id}.svg`;

    if (UPLOAD) {
      uploadToR2(jsonKey, jsonPath, 'application/json; charset=utf-8', 'public, max-age=300');
      uploadToR2(thumbKey, svgPath, 'image/svg+xml; charset=utf-8', 'public, max-age=86400');
      process.stdout.write(`  [${i + 1}/24] Uploaded ${t.id} (json + svg)\n`);
    }

    catalog.push({
      id: t.id,
      name: t.name,
      category: t.category,
      tagline: t.tagline,
      domain: t.domain,
      theme: t.theme,
      accent: t.accent,
      accent2: t.accent2,
      bg: t.bg,
      headingFont: t.headingFont,
      bodyFont: t.bodyFont,
      sectionCount: sections.length,
      templateUrl: `${PUBLIC_BASE}/${t.id}.json`,
      thumbnailUrl: `${PUBLIC_BASE}/thumbs/${t.id}.svg`,
    });
  }

  const outDir = path.join(ROOT, 'src/web');
  fs.mkdirSync(outDir, { recursive: true });
  const outCatalogPath = path.join(outDir, 'templateCatalog.json');
  fs.writeFileSync(outCatalogPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');

  if (UPLOAD) {
    const manifestTmp = path.join(tmpDir, 'manifest.json');
    fs.writeFileSync(manifestTmp, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
    uploadToR2(
      `${R2_PREFIX}/manifest.json`,
      manifestTmp,
      'application/json; charset=utf-8',
      'public, max-age=300',
    );
    console.log(`Uploaded ${R2_PREFIX}/manifest.json`);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(
    `Done: ${catalog.length} website templates (${(totalBytes / 1024).toFixed(1)} KB total on R2) -> ${outCatalogPath}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
