#!/usr/bin/env node
/**
 * Generates 24 modern, Figma/Linear/Lovable-grade responsive website templates
 * as structured JSON schemas + crisp 16:9 (640x360) SVG thumbnail previews,
 * uploads them to `r2://gleedwave-studio/web/starter-templates/` (served via
 * `https://templates.gleedwave.ai/web/starter-templates/`), and writes the
 * lightweight catalog index `src/web/templateCatalog.json`.
 *
 * Mix (24 total, 12 Dark + 12 Light):
 *  - 6 SaaS / AI Landing Pages
 *  - 4 Dashboards & Web Apps
 *  - 4 Portfolios & Agencies
 *  - 4 E-Commerce & Product Launches
 *  - 3 Docs / Changelog / Blog
 *  - 3 Link-in-Bio / Event / Waitlist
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

function makeTypography(t, overrides = {}) {
  return {
    headingFont: t.headingFont,
    bodyFont: t.bodyFont,
    buttonFont: t.headingFont,
    headingWeight: 700,
    headingSize: 50,
    bodySize: 15,
    lineHeight: 1.12,
    letterSpacing: -0.03,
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
    gap: 20,
    paddingTop: 64,
    paddingRight: 48,
    paddingBottom: 64,
    paddingLeft: 48,
    paddingLinked: false,
    maxWidth: '1160px',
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
    gradientEnd: t.accent,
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

const DARK = {
  bg: '#09090b',
  surface: '#111115',
  text: '#fafafa',
  muted: '#a1a1aa',
  border: '#1f2430',
};

const LIGHT = {
  bg: '#fafafa',
  surface: '#ffffff',
  text: '#09090b',
  muted: '#52525b',
  border: '#e4e4e7',
};

const TEMPLATE_SPECS = [
  // ===================== 1. SaaS / AI Landing Pages (6) =====================
  {
    id: 'linear-flow',
    name: 'LinearFlow',
    category: 'SaaS',
    tagline: 'Linear-style dark SaaS hero, bento features, pricing & FAQ',
    domain: 'linearflow.app — Issue & Sprint Workspace',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Features', 'Method', 'Customers', 'Pricing'],
    eyebrow: 'RELEASE 4.2 · NOW AVAILABLE',
    heading: 'Plan and ship software at the speed of thought.',
    subheading: 'Streamline issues, sprints, and AI-assisted roadmaps in a keyboard-first workspace built for high-velocity product teams.',
    ctaPrimary: 'Start building',
    ctaSecondary: 'Watch 2m demo',
    heroStyle: 'dashboard',
    features: [
      { title: 'Sub-50ms interactions', description: 'Local-first sync engine keeps every cycle, view, and filter instant across 100k+ issues.', badge: 'Sync Engine' },
      { title: 'Automated triage', description: 'AI classifies incoming bug reports, suggests owners, and links duplicate PRs automatically.', badge: 'AI Triage' },
      { title: 'Cycles & roadmaps', description: 'Track velocity with real-time burnup curves and zero-friction GitHub & Linear webhooks.', badge: 'Workflows' },
    ],
    stats: [
      { value: '14ms', label: 'Median sync latency' },
      { value: '99.99%', label: 'Uptime SLA' },
      { value: '42k+', label: 'Engineering teams' },
    ],
    pricing: [
      { title: 'Starter', price: '$0', description: 'For solo builders and small prototypes.', badge: 'Free', features: ['Unlimited issues', '2 active teams', 'GitHub sync'] },
      { title: 'Pro', price: '$12/mo', description: 'For fast-moving product engineering teams.', badge: 'Popular', features: ['Unlimited teams', 'AI Triage & Roadmaps', 'Priority SLA'] },
      { title: 'Enterprise', price: '$29/mo', description: 'Advanced security, SAML SSO, and audit logs.', badge: 'Scale', features: ['SAML SSO & SCIM', 'Dedicated region', '24/7 support'] },
    ],
    faq: [
      { title: 'How fast is the migration from Jira or GitHub Issues?', description: 'Our one-click importer migrates issues, labels, assignees, and attachments in under 3 minutes.' },
      { title: 'Does LinearFlow work offline?', description: 'Yes. Every edit is queued locally in IndexedDB and synced automatically when you reconnect.' },
    ],
  },
  {
    id: 'lovable-craft',
    name: 'LovableCraft',
    category: 'SaaS',
    tagline: 'Clean light AI app builder landing with bento & pricing',
    domain: 'lovablecraft.dev — Prompt to Production',
    theme: 'light',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#2563eb',
    accent2: '#1d4ed8',
    navLinks: ['Product', 'Templates', 'Changelog', 'Pricing'],
    eyebrow: 'AI FULL-STACK BUILDER',
    heading: 'Idea to production web app in a single prompt.',
    subheading: 'Generate clean React, Tailwind, and edge APIs with live visual editing, instant previews, and one-click custom domains.',
    ctaPrimary: 'Start free',
    ctaSecondary: 'Explore gallery',
    heroStyle: 'dashboard',
    features: [
      { title: 'Visual + Code Sync', description: 'Click any heading, card, or token to edit directly while keeping clean Git-ready TypeScript.', badge: 'Bi-Directional' },
      { title: 'Component Bento', description: 'Drop in accessible navbars, pricing tables, and dashboards built on hairline borders.', badge: 'Design System' },
      { title: 'Edge Deployments', description: 'Publish globally in 4 seconds with automatic SSL, preview URLs, and instant rollbacks.', badge: 'Edge CDN' },
    ],
    stats: [
      { value: '4.2s', label: 'Average deploy time' },
      { value: '180k', label: 'Apps shipped' },
      { value: '100%', label: 'Owned React code' },
    ],
    pricing: [
      { title: 'Hobby', price: '$0', description: 'Build and preview unlimited public projects.', badge: 'Free', features: ['50 AI generations/mo', 'Community templates', 'Static export'] },
      { title: 'Pro', price: '$20/mo', description: 'Custom domains, private repos, and team seats.', badge: 'Recommended', features: ['Unlimited generations', 'GitHub two-way sync', 'Custom domains'] },
      { title: 'Team', price: '$49/mo', description: 'Shared design systems and role-based access.', badge: 'Org', features: ['Shared component kit', 'SSO authentication', 'Dedicated builds'] },
    ],
    faq: [
      { title: 'Can I export the code and host it anywhere?', description: 'Yes. Every project exports standard Vite + React + CSS with zero vendor lock-in.' },
      { title: 'Does it support dark and light themes?', description: 'Every starter ships with balanced CSS variables and accessible contrast out of the box.' },
    ],
  },
  {
    id: 'verve-ai',
    name: 'Verve AI',
    category: 'SaaS',
    tagline: 'Dark emerald AI agent runtime, evals & telemetry',
    domain: 'verve.ai — Autonomous Agent Runtime',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#10b981',
    accent2: '#059669',
    navLinks: ['Runtime', 'Evaluations', 'Docs', 'Pricing'],
    eyebrow: 'AGENT TELEMETRY v3',
    heading: 'Deterministic infrastructure for AI agents.',
    subheading: 'Run multi-step tool pipelines with sandboxed execution, live trace replay, and automated regression evals before every deploy.',
    ctaPrimary: 'Deploy an agent',
    ctaSecondary: 'Read architecture',
    heroStyle: 'dashboard',
    features: [
      { title: 'Live Trace Replay', description: 'Inspect every prompt, tool payload, and token latency percentile in real time.', badge: 'Observability' },
      { title: 'Automated Evals', description: 'Block regressions in CI with deterministic graders and golden dataset replays.', badge: 'CI/CD' },
      { title: 'Multi-Model Router', description: 'Route tasks across frontier and open-weights models with sub-second failover.', badge: 'Routing' },
    ],
    stats: [
      { value: '12ms', label: 'Router overhead' },
      { value: '8.4B', label: 'Monthly traces' },
      { value: 'SOC 2', label: 'Type II certified' },
    ],
    pricing: [
      { title: 'Developer', price: '$0', description: '100k traces/month and full local SDK.', badge: 'Free', features: ['100k monthly traces', '7-day retention', 'TypeScript & Python SDK'] },
      { title: 'Growth', price: '$79/mo', description: 'Production evals and multi-region routing.', badge: 'Popular', features: ['5M monthly traces', '90-day retention', 'CI eval gates'] },
      { title: 'Enterprise', price: 'Custom', description: 'VPC deployment, HIPAA BAA, and dedicated SLA.', badge: 'VPC', features: ['Private VPC runner', 'Unlimited retention', 'Dedicated Slack'] },
    ],
    faq: [
      { title: 'Which model providers are supported?', description: 'Verve works natively with Gemini, OpenAI, Anthropic, and any OpenAI-compatible self-hosted endpoint.' },
      { title: 'How is sensitive prompt data handled?', description: 'Automatic PII redaction strips emails, keys, and tokens before logs leave your boundary.' },
    ],
  },
  {
    id: 'calmsync',
    name: 'CalmSync',
    category: 'SaaS',
    tagline: 'Minimal light SaaS for async specs & team alignment',
    domain: 'calmsync.io — Calm Team Alignment',
    theme: 'light',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#4f46e5',
    accent2: '#4338ca',
    navLinks: ['Workspace', 'Templates', 'Security', 'Pricing'],
    eyebrow: 'ASYNC PRODUCT OPS',
    heading: 'Fewer meetings. Clearer product decisions.',
    subheading: 'Write crisp product specs, capture structured feedback, and ship weekly updates everyone actually reads.',
    ctaPrimary: 'Create workspace',
    ctaSecondary: 'See examples',
    heroStyle: 'centered',
    features: [
      { title: 'Structured RFCs', description: 'Standardize decision docs with clear owners, deadlines, and inline sign-off pills.', badge: 'Specs' },
      { title: 'Weekly Digests', description: 'Roll up shipped PRs, Figma links, and milestones into one clean Friday brief.', badge: 'Updates' },
      { title: 'Instant Search', description: 'Find any past decision, metric, or architecture note in milliseconds with ⌘K.', badge: 'Knowledge' },
    ],
    stats: [
      { value: '6.5h', label: 'Meetings saved weekly' },
      { value: '94%', label: 'Team read rate' },
      { value: '12k', label: 'Distributed teams' },
    ],
    pricing: [
      { title: 'Free', price: '$0', description: 'Up to 10 members with unlimited docs.', badge: 'Free', features: ['Unlimited specs', 'Slack notifications', '30-day history'] },
      { title: 'Standard', price: '$10/mo', description: 'Unlimited members, digests, and guest links.', badge: 'Popular', features: ['Unlimited history', 'Custom templates', 'Guest permissions'] },
      { title: 'Plus', price: '$18/mo', description: 'SSO, analytics, and workspace governance.', badge: 'Teams', features: ['SAML SSO', 'Audit exports', 'Priority support'] },
    ],
    faq: [
      { title: 'Can we import Markdown or Notion pages?', description: 'Yes, drag and drop Markdown folders or connect Notion for a clean one-time import.' },
      { title: 'Is guest sharing free?', description: 'Share read-only or comment-only links with external clients and advisors at no extra cost.' },
    ],
  },
  {
    id: 'vector-ops',
    name: 'VectorOps',
    category: 'SaaS',
    tagline: 'Dark edge compute & developer platform landing',
    domain: 'vectorops.cloud — Global Edge Compute',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#0ea5e9',
    accent2: '#0284c7',
    navLinks: ['Edge', 'Storage', 'Benchmarks', 'Pricing'],
    eyebrow: '310 GLOBAL EDGE LOCATIONS',
    heading: 'Zero cold starts. Infinite horizontal scale.',
    subheading: 'Run TypeScript, Rust, and WebAssembly workloads within 25ms of every user on Earth with built-in KV and object storage.',
    ctaPrimary: 'Deploy in 10s',
    ctaSecondary: 'View benchmarks',
    heroStyle: 'docs',
    features: [
      { title: 'V8 Isolate Runtime', description: 'Sub-millisecond startup times with automatic memory isolation and zero container bloat.', badge: '< 1ms Boot' },
      { title: 'Global R2 Storage', description: 'Zero-egress object storage co-located with your compute workers worldwide.', badge: 'Zero Egress' },
      { title: 'Instant Rollbacks', description: 'Immutable deployments let you revert any production release in under 500ms.', badge: 'Atomic' },
    ],
    stats: [
      { value: '0.4ms', label: 'Cold start p50' },
      { value: '310+', label: 'Edge PoPs' },
      { value: '$0', label: 'Egress fees' },
    ],
    pricing: [
      { title: 'Free', price: '$0', description: '100,000 requests/day across all edge regions.', badge: 'Free', features: ['100k req/day', '10 GB storage', 'Preview URLs'] },
      { title: 'Pro', price: '$15/mo', description: '10M requests included with metered burst.', badge: 'Popular', features: ['10M req/mo', 'Real-time logs', 'Custom domains'] },
      { title: 'Scale', price: '$99/mo', description: 'Dedicated routing and custom compliance.', badge: 'Enterprise', features: ['100M req/mo', '99.99% SLA', '24/7 engineering'] },
    ],
    faq: [
      { title: 'Do I need Dockerfiles or Kubernetes YAML?', description: 'No. Push your repo or run a single CLI command and VectorOps compiles and distributes globally.' },
      { title: 'How does billing scale on traffic spikes?', description: 'You only pay for active CPU milliseconds—idle traffic costs nothing.' },
    ],
  },
  {
    id: 'clearledger',
    name: 'ClearLedger',
    category: 'SaaS',
    tagline: 'Crisp light B2B treasury & usage billing SaaS',
    domain: 'clearledger.co — Modern Revenue & Treasury',
    theme: 'light',
    headingFont: 'Manrope',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#0f766e',
    accent2: '#0d9488',
    navLinks: ['Billing', 'Treasury', 'Compliance', 'Pricing'],
    eyebrow: 'AUTOMATED FINOPS',
    heading: 'Real-time billing and treasury for modern SaaS.',
    subheading: 'Meter API usage, automate enterprise invoicing, and reconcile multi-currency payouts in one auditable ledger.',
    ctaPrimary: 'Request access',
    ctaSecondary: 'Explore sandbox',
    heroStyle: 'dashboard',
    features: [
      { title: 'Usage-Based Metering', description: 'Ingest millions of billing events per second with idempotent deduplication.', badge: 'Real-Time' },
      { title: 'Automated RevRec', description: 'ASC 606 compliant revenue recognition schedules generated on every invoice.', badge: 'Accounting' },
      { title: 'Global Tax & VAT', description: 'Automatic tax calculation and filing across 135+ jurisdictions out of the box.', badge: 'Compliance' },
    ],
    stats: [
      { value: '$14B+', label: 'Annualized volume' },
      { value: '135', label: 'Currencies' },
      { value: '99.999%', label: 'Ledger accuracy' },
    ],
    pricing: [
      { title: 'Launch', price: '$0', description: 'Free up to $25k monthly billed volume.', badge: 'Free', features: ['Subscriptions & seats', 'Hosted checkout', 'Stripe sync'] },
      { title: 'Scale', price: '$149/mo', description: 'Usage metering, custom contracts, and NetSuite.', badge: 'Popular', features: ['Usage metering', 'RevRec exports', 'Multi-entity'] },
      { title: 'Enterprise', price: 'Custom', description: 'Dedicated financial solutions architect.', badge: 'Custom', features: ['Custom SLA', 'Audit trails', 'Dedicated support'] },
    ],
    faq: [
      { title: 'Does ClearLedger replace Stripe?', description: 'ClearLedger sits on top of Stripe, Adyen, or ACH rails to power complex metering and accounting.' },
      { title: 'How long does integration take?', description: 'Most teams ship metered billing in an afternoon using our typed SDK and webhook simulator.' },
    ],
  },

  // ===================== 2. Dashboards & Web Apps (4) =====================
  {
    id: 'pulse-metrics',
    name: 'PulseMetrics',
    category: 'Dashboard',
    tagline: 'Dark SaaS analytics shell with sidebar, KPIs & cohort table',
    domain: 'app.pulsemetrics.io — Revenue & Product Analytics',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Overview', 'Cohorts', 'Funnels', 'Settings'],
    eyebrow: 'LIVE WORKSPACE · Q4 TELEMETRY',
    heading: 'Revenue & Retention Command Center',
    subheading: 'Monitor MRR expansion, net dollar retention, and real-time active seats with sub-second SQL rollups.',
    ctaPrimary: 'Export CSV',
    ctaSecondary: 'New report',
    heroStyle: 'dashboard',
    features: [
      { title: '$148,920 MRR', description: '+18.4% vs last 30 days · 98.2% gross retention across Pro & Enterprise.', badge: '+18.4%' },
      { title: '12,480 Active Seats', description: '4,120 daily active builders · 68% weekly feature adoption.', badge: '+9.2%' },
      { title: '1.8% Net Churn', description: 'Down 0.6 pts after automated onboarding checklists rolled out.', badge: '-0.6 pts' },
    ],
    stats: [
      { value: '$1.78M', label: 'Annual Run Rate' },
      { value: '124%', label: 'Net Dollar Retention' },
      { value: '19ms', label: 'Query p95' },
    ],
    testimonials: [
      { title: 'Acme Cloud · Enterprise', subtitle: '420 seats · Renewed Dec 2026', description: '$18,400/mo · Active · Health score 96/100' },
      { title: 'Vektor AI · Pro Annual', subtitle: '115 seats · Expanded +30 seats', description: '$4,850/mo · Active · Health score 92/100' },
      { title: 'Northstar Ops · Scale', subtitle: '84 seats · Trial converting', description: '$2,940/mo · Active · Health score 88/100' },
    ],
  },
  {
    id: 'finops-desk',
    name: 'FinOps Desk',
    category: 'Dashboard',
    tagline: 'Light cloud spend & infrastructure cost dashboard',
    domain: 'finops.desk.app — Cloud Cost Intelligence',
    theme: 'light',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#0f766e',
    accent2: '#0d9488',
    navLinks: ['Summary', 'Clusters', 'Budgets', 'Alerts'],
    eyebrow: 'CLOUD SPEND MONITOR',
    heading: 'Infrastructure Cost & Budget Control',
    subheading: 'Track GPU, compute, and R2 storage spend across AWS, GCP, and Cloudflare with anomaly alerts before invoices spike.',
    ctaPrimary: 'Set budget alert',
    ctaSecondary: 'Download PDF',
    heroStyle: 'dashboard',
    features: [
      { title: '$24,310 Monthly Spend', description: 'Under $28,000 budget by 13.1% after spot-instance rightsizing.', badge: 'On Track' },
      { title: '$6,420 Potential Savings', description: '14 idle preview environments and 3 unattached volumes detected.', badge: 'Actionable' },
      { title: '99.4% Tag Coverage', description: 'All production workloads attributed by service, team, and environment.', badge: 'Healthy' },
    ],
    stats: [
      { value: '13.1%', label: 'Under budget' },
      { value: '42', label: 'Active clusters' },
      { value: '0', label: 'Critical anomalies' },
    ],
    testimonials: [
      { title: 'prod-inference-us-east', subtitle: 'GPU Pool · 8x H100', description: '$11,240/mo · 84% utilization · Optimal' },
      { title: 'edge-workers-global', subtitle: 'Cloudflare Workers + R2', description: '$1,890/mo · 410M req · Zero egress' },
      { title: 'staging-preview-k8s', subtitle: 'GKE Autopilot · 12 nodes', description: '$2,150/mo · Scale-to-zero recommended' },
    ],
  },
  {
    id: 'deploy-hub',
    name: 'DeployHub',
    category: 'Dashboard',
    tagline: 'Dark CI/CD deployments, build logs & edge status app',
    domain: 'deployhub.dev — Edge Releases Console',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#0ea5e9',
    accent2: '#0284c7',
    navLinks: ['Deployments', 'Logs', 'Domains', 'Env Vars'],
    eyebrow: 'PRODUCTION · MAIN BRANCH',
    heading: 'Edge Deployments & Build Telemetry',
    subheading: 'Inspect live commit builds, edge cache hit ratios, and instant zero-downtime rollbacks from one clean console.',
    ctaPrimary: 'Trigger deploy',
    ctaSecondary: 'Tail live logs',
    heroStyle: 'dashboard',
    features: [
      { title: 'dpl_9f4a2c · Ready', description: 'feat: studio home redesign · Deployed to 310 PoPs in 18s.', badge: 'Live' },
      { title: '98.7% Cache Hit Rate', description: 'Static assets and R2 templates served directly from edge cache.', badge: 'Optimal' },
      { title: '0.01% Error Rate', description: '14.2M requests served in the last 24h with 0 5xx incidents.', badge: 'Healthy' },
    ],
    stats: [
      { value: '18s', label: 'Median build time' },
      { value: '310', label: 'Active edge regions' },
      { value: '100%', label: 'SSL & COEP valid' },
    ],
    testimonials: [
      { title: 'studio.gleedwave.ai', subtitle: 'Production · v2.14.0', description: 'SHA 8c91d4a · 18.2s build · Passed all Playwright checks' },
      { title: 'preview-pr-412.gleedwave.dev', subtitle: 'Preview · feature/web-v2', description: 'SHA 3a11b0e · 16.9s build · Ready for review' },
      { title: 'templates.gleedwave.ai', subtitle: 'R2 CDN · 24 templates', description: 'Cache-Control 300s · CORS + CORP verified' },
    ],
  },
  {
    id: 'pipeline-crm',
    name: 'Pipeline CRM',
    category: 'Dashboard',
    tagline: 'Light B2B sales pipeline, accounts & deal table UI',
    domain: 'app.pipelinecrm.co — Deal Workspace',
    theme: 'light',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#4f46e5',
    accent2: '#4338ca',
    navLinks: ['Pipeline', 'Accounts', 'Tasks', 'Forecast'],
    eyebrow: 'Q1 REVENUE PIPELINE',
    heading: 'Modern Deal & Customer Workspace',
    subheading: 'Keep every enterprise opportunity, renewal date, and stakeholder note organized in a fast, spreadsheet-free CRM.',
    ctaPrimary: '+ New deal',
    ctaSecondary: 'Import contacts',
    heroStyle: 'dashboard',
    features: [
      { title: '$842,000 Weighted', description: '28 active opportunities across Proposal and Security Review.', badge: 'Q1 Target 112%' },
      { title: '21 Days Avg Cycle', description: 'Down 6 days with shared buyer rooms and live security packs.', badge: 'Faster Close' },
      { title: '34% Win Rate', description: 'Highest conversion in Developer Tools and Design Systems.', badge: '+4.1% QoQ' },
    ],
    stats: [
      { value: '$1.42M', label: 'Open pipeline' },
      { value: '28', label: 'Active deals' },
      { value: '96%', label: 'Renewal rate' },
    ],
    testimonials: [
      { title: 'Kinetix Robotics', subtitle: 'Security Review · Est. Close Jan 14', description: '$120,000 ARR · Owner: Maya Lin · 85% probability' },
      { title: 'Lumina Health', subtitle: 'Proposal Sent · Est. Close Jan 22', description: '$64,000 ARR · Owner: Alex Park · 70% probability' },
      { title: 'Solstice FinTech', subtitle: 'Discovery · Est. Close Feb 04', description: '$48,000 ARR · Owner: Elena Cruz · 45% probability' },
    ],
  },

  // ===================== 3. Portfolios & Agencies (4) =====================
  {
    id: 'mono-atelier',
    name: 'Mono Atelier',
    category: 'Portfolio',
    tagline: 'Minimal Swiss editorial design studio & case studies',
    domain: 'monoatelier.studio — Design & Identity',
    theme: 'light',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#18181b',
    accent2: '#3f3f46',
    navLinks: ['Work', 'Practice', 'Journal', 'Contact'],
    eyebrow: 'ZURICH · NEW YORK',
    heading: 'Quietly iconic digital products and brand systems.',
    subheading: 'We partner with founders from seed to IPO to craft typographic identities, design systems, and flagship web experiences.',
    ctaPrimary: 'Start a project',
    ctaSecondary: 'Selected work',
    heroStyle: 'editorial',
    features: [
      { title: 'Aether OS — Brand & UI', description: 'Complete visual language, icon system, and launch site for a spatial computing startup.', badge: '2026 · Identity' },
      { title: 'Kanso Audio — Flagship', description: 'Minimalist hardware storytelling and bespoke e-commerce experience.', badge: '2026 · Web' },
      { title: 'Veridian Bank — System', description: 'Multi-platform Figma and React token library powering 40+ product surfaces.', badge: '2025 · Systems' },
    ],
    testimonials: [
      { title: 'Claire Moreau', subtitle: 'Co-Founder, Aether OS', description: 'Mono Atelier distilled three years of technical research into a brand that felt inevitable on day one.' },
      { title: 'David Park', subtitle: 'VP Design, Veridian', description: 'Their component architecture cut our frontend handoff time in half across six squads.' },
      { title: 'Hanna Lind', subtitle: 'Founder, Kanso', description: 'Conversion jumped 38% the week our new flagship launch page went live.' },
    ],
    contactTitle: 'Accepting two new partners for Q1.',
    contactSub: 'Share your timeline, goals, and product link—we reply within 24 hours.',
  },
  {
    id: 'kuro-studio',
    name: 'Kuro Studio',
    category: 'Portfolio',
    tagline: 'Sleek dark product design agency with hairline bento',
    domain: 'kuro.studio — Product & Web Agency',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Case Studies', 'Capabilities', 'About', 'Inquire'],
    eyebrow: 'PRODUCT DESIGN AGENCY',
    heading: 'We design interfaces people remember.',
    subheading: 'Senior product designers and frontend engineers embedded with ambitious AI, developer tool, and fintech teams.',
    ctaPrimary: 'Book intro call',
    ctaSecondary: 'View reel',
    heroStyle: 'editorial',
    features: [
      { title: 'LinearFlow — Web App', description: 'Re-architected the core workspace navigation, command palette, and dark mode tokens.', badge: 'Product UI' },
      { title: 'Verve AI — Launch Site', description: 'Interactive telemetry visualizers and conversion-focused developer landing pages.', badge: 'Marketing' },
      { title: 'PulseMetrics — Charts', description: 'Custom low-latency canvas visualizations and tabular data tables.', badge: 'Data Viz' },
    ],
    testimonials: [
      { title: 'Marcus Vance', subtitle: 'CEO, LinearFlow', description: 'Kuro operates like a founding design team—zero fluff, shipping Figma and production PRs every week.' },
      { title: 'Priya Nair', subtitle: 'CTO, Verve AI', description: 'Our developer signups doubled within 30 days of launching the new docs and homepage.' },
      { title: 'Tomás Rivera', subtitle: 'Founder, PulseMetrics', description: 'Best craft-to-velocity ratio of any studio we have ever worked with.' },
    ],
    contactTitle: 'Let’s build your next release.',
    contactSub: 'Fixed-scope sprints or embedded design engineering retainers.',
  },
  {
    id: 'soren-lind',
    name: 'Soren Lind',
    category: 'Portfolio',
    tagline: 'Clean light personal portfolio for staff product designer',
    domain: 'sorenlind.design — Staff Product Designer',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#b45309',
    accent2: '#92400e',
    navLinks: ['Index', 'Selected Work', 'Writing', 'Email'],
    eyebrow: 'STAFF DESIGNER · COPENHAGEN',
    heading: 'Designing calm, tactile tools for creative work.',
    subheading: 'Previously leading design systems at Figma & Linear. Focused on canvas editors, typography, and local-first creative software.',
    ctaPrimary: 'Get in touch',
    ctaSecondary: 'Read CV',
    heroStyle: 'centered',
    features: [
      { title: 'Canvas Inspector v3', description: 'Redesigned property controls for 2M+ daily designers with 40% fewer clicks.', badge: 'Case Study' },
      { title: 'Variable Font Engine', description: 'Interactive optical-size and weight axes directly inside browser design tools.', badge: 'Typography' },
      { title: 'Spatial Audio Timeline', description: 'Multi-track waveform scrubber with keyboard-first precision editing.', badge: 'Interaction' },
    ],
    contactTitle: 'Available for select advisory roles.',
    contactSub: 'Helping design-led startups with product critiques, hiring, and v1 architecture.',
  },
  {
    id: 'forma-lab',
    name: 'Forma Lab',
    category: 'Portfolio',
    tagline: 'Dark design-engineering lab & interactive systems',
    domain: 'formalab.dev — Design Engineering',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#10b981',
    accent2: '#059669',
    navLinks: ['Experiments', 'Systems', 'Open Source', 'Contact'],
    eyebrow: 'DESIGN ENGINEERING LAB',
    heading: 'Where interface craft meets 120fps code.',
    subheading: 'We prototype WebGPU shaders, micro-interactions, and production React component libraries for technical brands.',
    ctaPrimary: 'Collaborate',
    ctaSecondary: 'GitHub',
    heroStyle: 'editorial',
    features: [
      { title: 'Hairline UI Kit', description: 'Zero-runtime CSS primitives with accessible keyboard focus and tabular figures.', badge: 'Open Source' },
      { title: 'WebGPU Motion Engine', description: 'Spring-physics canvas transitions running smoothly at 120Hz on mobile & desktop.', badge: 'WebGPU' },
      { title: 'Interactive Docs', description: 'Live sandboxes and copy-ready code previews embedded in developer portals.', badge: 'DX' },
    ],
    contactTitle: 'Have an ambitious interface challenge?',
    contactSub: 'Tell us what you are building and we will send a tailored sprint plan.',
  },

  // ===================== 4. E-Commerce & Product Launches (4) =====================
  {
    id: 'kanso-audio',
    name: 'Kanso Audio',
    category: 'E-Commerce',
    tagline: 'Minimal light hardware launch with specs & cart preview',
    domain: 'kansoaudio.com — Reference Studio Headphones',
    theme: 'light',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#18181b',
    accent2: '#27272a',
    navLinks: ['Studio One', 'Acoustics', 'Specs', 'Bag (1)'],
    eyebrow: 'NEW RELEASE · STUDIO ONE',
    heading: 'Pure acoustic clarity. Machined for life.',
    subheading: '45mm beryllium-coated planar drivers, anodized aluminum yokes, and 60-hour lossless USB-C audio—engineered in Tokyo.',
    ctaPrimary: 'Pre-order — $449',
    ctaSecondary: 'Compare specs',
    heroStyle: 'commerce',
    features: [
      { title: 'Planar Magnetic 45mm', description: 'Ultra-low 0.08% THD across 5Hz–50kHz for studio mastering accuracy.', badge: 'Acoustics' },
      { title: 'Replaceable Everything', description: 'Magnetic lambskin earpads, modular headband, and user-serviceable battery.', badge: 'Modular' },
      { title: '60h Lossless Battery', description: 'USB-C 24-bit/192kHz DAC built right in, plus low-latency Bluetooth 5.4.', badge: '60 Hours' },
    ],
    pricing: [
      { title: 'Studio One · Silver', price: '$449', description: 'Bead-blasted natural aluminum with charcoal cushions.', badge: 'In Stock', features: ['Headphones + hard case', 'Braided USB-C & 3.5mm cable', '3-year warranty'] },
      { title: 'Studio One · Obsidian', price: '$449', description: 'Matte anodized black finish with stealth hardware.', badge: 'Popular', features: ['Headphones + hard case', 'Braided USB-C & 3.5mm cable', '3-year warranty'] },
      { title: 'Reference Bundle', price: '$529', description: 'Includes balanced 4.4mm cable & desktop aluminum stand.', badge: 'Save $40', features: ['Balanced 4.4mm cable', 'CNC desktop stand', 'Priority shipping'] },
    ],
  },
  {
    id: 'aether-key',
    name: 'Aether Key',
    category: 'E-Commerce',
    tagline: 'Dark machined keyboard product launch & minimal cart',
    domain: 'aetherkey.co — 75% CNC Mechanical Keyboard',
    theme: 'dark',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Aether 75', 'Switches', 'Keycaps', 'Cart (1)'],
    eyebrow: 'BATCH 04 · SHIPPING JAN',
    heading: 'CNC 6063 aluminum. Tuned for deep focus.',
    subheading: 'Gasket-mounted 75% mechanical keyboard with hot-swap Hall-effect switches, rotary encoder, and QMK/VIA firmware.',
    ctaPrimary: 'Configure — $289',
    ctaSecondary: 'Sound test',
    heroStyle: 'commerce',
    features: [
      { title: 'Gasket Leaf-Spring', description: 'Poron acoustic foam stack delivers a clean, muted marbly typing profile.', badge: 'Acoustics' },
      { title: '8000Hz Polling', description: 'Zero-latency wired USB-C or tri-mode wireless with 4000mAh battery.', badge: '8K Hz' },
      { title: 'Open QMK / VIA', description: 'Remap layers, macros, and rotary knob actions directly from your browser.', badge: 'Programmable' },
    ],
    pricing: [
      { title: 'Barebones Kit', price: '$219', description: 'CNC aluminum case, PCB, plate, and stabilizers.', badge: 'Custom', features: ['6063 CNC enclosure', 'Hot-swap PCB', 'Coiled USB-C cable'] },
      { title: 'Fully Assembled', price: '$289', description: 'Factory-lubed tactile or linear switches + PBT keycaps.', badge: 'Best Seller', features: ['Ready out of box', 'Double-shot PBT caps', '2-year warranty'] },
      { title: 'Founders Edition', price: '$349', description: 'Brass weight, extra switch pack, and travel case.', badge: 'Limited', features: ['PVD brass weight', 'Custom artisan cap', 'Hard shell case'] },
    ],
  },
  {
    id: 'solis-roast',
    name: 'Solis Coffee',
    category: 'E-Commerce',
    tagline: 'Light editorial specialty coffee store & subscriptions',
    domain: 'solisroast.com — Small-Batch Single Origin',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#b45309',
    accent2: '#92400e',
    navLinks: ['Single Origin', 'Subscriptions', 'Brew Guide', 'Bag'],
    eyebrow: 'ROASTED WEEKLY IN PORTLAND',
    heading: 'Traceable harvests, roasted for clarity.',
    subheading: 'Direct-trade washed and natural micro-lots roasted every Tuesday and shipped within 24 hours of peak rest.',
    ctaPrimary: 'Shop coffees',
    ctaSecondary: 'Start subscription',
    heroStyle: 'commerce',
    features: [
      { title: 'Ethiopia Guji · $22', description: 'Washed heirloom · Bergamot, white peach, and jasmine tea finish.', badge: 'Light Roast' },
      { title: 'Colombia Huila · $24', description: 'Pink Bourbon · Blood orange, panela sweetness, silky body.', badge: 'Filter' },
      { title: 'Solis Espresso · $20', description: 'Seasonal blend · Dark cocoa, toasted hazelnut, syrupy crema.', badge: 'Espresso' },
    ],
    pricing: [
      { title: 'Single Bag', price: '$21/mo', description: 'One 340g seasonal roast delivered monthly.', badge: 'Flexible', features: ['Free shipping', 'Roaster tasting notes', 'Skip anytime'] },
      { title: 'Bi-Weekly Duo', price: '$38/mo', description: 'Two rotating single-origin bags every two weeks.', badge: 'Popular', features: ['15% subscriber savings', 'Early micro-lot access', 'Brew recipe cards'] },
      { title: 'Studio Office', price: '$96/mo', description: 'Five 340g bags for creative teams and studios.', badge: 'Team', features: ['Custom grind options', 'Priority roast slot', 'Dedicated support'] },
    ],
  },
  {
    id: 'nord-desk',
    name: 'Nord Desk',
    category: 'E-Commerce',
    tagline: 'Dark architectural desk lighting & workspace hardware',
    domain: 'norddesk.co — Architectural Desk Objects',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#0ea5e9',
    accent2: '#0284c7',
    navLinks: ['Lighting', 'Stands', 'Bundles', 'Cart'],
    eyebrow: 'ARCHITECTURAL WORKSPACE',
    heading: 'Precision objects for calm, clutter-free desks.',
    subheading: 'CRI 98+ asymmetric task lighting, solid walnut shelves, and magnetic cable management built to last decades.',
    ctaPrimary: 'Explore collection',
    ctaSecondary: 'Desk setups',
    heroStyle: 'commerce',
    features: [
      { title: 'Halo Bar Pro · $189', description: 'Zero screen glare asymmetric optics with wireless puck dimmer.', badge: 'CRI 98+' },
      { title: 'Monolith Shelf · $249', description: 'Solid American walnut with powder-coated steel legs and hidden tray.', badge: 'Handcrafted' },
      { title: 'MagDock 3-in-1 · $129', description: 'Weighted matte steel Qi2 charger for phone, watch, and earbuds.', badge: 'Qi2 15W' },
    ],
    stats: [
      { value: 'CRI 98', label: 'Color accuracy' },
      { value: '10 yr', label: 'Hardware warranty' },
      { value: '4.9/5', label: '3,400+ reviews' },
    ],
  },

  // ===================== 5. Docs / Changelog / Blog (3) =====================
  {
    id: 'axiom-docs',
    name: 'Axiom Docs',
    category: 'Docs',
    tagline: 'Dark two-column developer documentation & crisp code cards',
    domain: 'docs.axiom.dev — SDK & API Reference',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Quickstart', 'SDK Reference', 'Webhooks', 'Changelog'],
    eyebrow: 'DOCUMENTATION · v3.4',
    heading: 'Ship your first edge integration in 5 minutes.',
    subheading: 'Type-safe TypeScript, Python, and Go SDKs with zero-config local emulators, deterministic retries, and instant API keys.',
    ctaPrimary: 'Quickstart guide',
    ctaSecondary: 'API Reference',
    heroStyle: 'docs',
    features: [
      { title: '1. Install the SDK', description: 'npm install @axiom/sdk — Zero peer dependencies, full ESM & edge runtime support.', badge: 'Step 01' },
      { title: '2. Initialize Client', description: 'Pass your scoped API token via environment variables with automatic retry backoff.', badge: 'Step 02' },
      { title: '3. Stream Responses', description: 'Built-in Server-Sent Events and WebSocket helpers with end-to-end TypeScript inference.', badge: 'Step 03' },
    ],
    faq: [
      { title: 'Does Axiom work in Cloudflare Workers and Deno?', description: 'Yes. The SDK uses standard Fetch and Web Streams APIs with zero Node-only polyfills.' },
      { title: 'How are webhook signatures verified?', description: 'Use axiom.webhooks.verify(payload, header, secret) for constant-time HMAC-SHA256 verification.' },
    ],
  },
  {
    id: 'ship-log',
    name: 'ShipLog',
    category: 'Docs',
    tagline: 'Light product changelog & engineering release timeline',
    domain: 'changelog.shiplog.app — Product Releases',
    theme: 'light',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#4f46e5',
    accent2: '#4338ca',
    navLinks: ['Changelog', 'Roadmap', 'RSS', 'Subscribe'],
    eyebrow: 'RELEASE TIMELINE · DEC 2026',
    heading: 'Every improvement, shipped weekly.',
    subheading: 'Follow our latest engine upgrades, design system refinements, and developer API additions.',
    ctaPrimary: 'Subscribe to updates',
    ctaSecondary: 'View roadmap',
    heroStyle: 'docs',
    features: [
      { title: 'v2.14 — WebGPU Pipeline', description: 'Hardware-accelerated canvas filters and 4x faster real-time timeline scrubbing across desktop browsers.', badge: 'Dec 28, 2026' },
      { title: 'v2.13 — Global ⌘K Search', description: 'Instant fuzzy search across recent projects, apps, and R2 starter templates with keyboard navigation.', badge: 'Dec 14, 2026' },
      { title: 'v2.12 — Clean Code Export', description: 'One-click React + Tailwind and semantic HTML/ZIP export with self-hosted font loading.', badge: 'Dec 01, 2026' },
    ],
    stats: [
      { value: '52', label: 'Weekly releases' },
      { value: '340+', label: 'Features shipped' },
      { value: '0', label: 'Breaking changes' },
    ],
  },
  {
    id: 'craft-journal',
    name: 'Craft Journal',
    category: 'Docs',
    tagline: 'Light editorial engineering blog & essays',
    domain: 'journal.craft.dev — Essays on Interfaces',
    theme: 'light',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#0f766e',
    accent2: '#0d9488',
    navLinks: ['Essays', 'Design', 'Engineering', 'Newsletter'],
    eyebrow: 'CRAFT JOURNAL · ISSUE 48',
    heading: 'Notes on speed, typography, and humane software.',
    subheading: 'Long-form essays and interactive breakdowns written by designers and systems engineers.',
    ctaPrimary: 'Read latest issue',
    ctaSecondary: 'Browse archive',
    heroStyle: 'editorial',
    features: [
      { title: 'Why 1px Hairlines Matter', description: 'How subtle border contrast replaces heavy shadows to create calm, legible dark interfaces.', badge: '6 min read' },
      { title: 'Local-First Media Engines', description: 'Running FFmpeg, WebGPU, and Canvas 2D under COOP/COEP without touching a server.', badge: '9 min read' },
      { title: 'Tabular Numbers in UI', description: 'Preventing layout jitter in live dashboards, pricing tables, and video timecodes.', badge: '4 min read' },
    ],
    contactTitle: 'One thoughtful essay every Sunday.',
    contactSub: 'Join 28,000+ designers and engineers. No spam, unsubscribe in one click.',
  },

  // ===================== 6. Link-in-Bio / Event / Waitlist (3) =====================
  {
    id: 'orbit-waitlist',
    name: 'Orbit Early Access',
    category: 'Waitlist',
    tagline: 'Dark centered mobile-first AI waitlist & countdown',
    domain: 'orbit.ai — Private Beta Waitlist',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#2563eb',
    accent2: '#3b82f6',
    navLinks: ['Manifesto', 'Preview', 'FAQ'],
    eyebrow: 'PRIVATE BETA · WAVE 03',
    heading: 'The calmest workspace for your entire life.',
    subheading: 'Join 18,400+ builders waiting for Orbit—a local-first calendar, notes, and focus companion launching in Q1.',
    ctaPrimary: 'Join waitlist',
    ctaSecondary: 'Read manifesto',
    heroStyle: 'waitlist',
    stats: [
      { value: '14d', label: 'Until Wave 03' },
      { value: '18,420', label: 'Builders in queue' },
      { value: '100%', label: 'Local-first privacy' },
    ],
    features: [
      { title: 'Zero Cloud Lock-In', description: 'Your notes and schedule stay encrypted on your device with optional peer sync.', badge: 'Private' },
      { title: 'Instant ⌘K Capture', description: 'Log tasks, links, and meeting notes in 200ms from anywhere.', badge: 'Fast' },
      { title: 'Founding Member Perk', description: 'Wave 03 invites lock in 50% off Pro forever.', badge: 'Early Access' },
    ],
    contactTitle: 'Reserve your handle.',
    contactSub: 'Enter your email to get your Wave 03 invite link.',
  },
  {
    id: 'summit-2027',
    name: 'Craft Summit 2027',
    category: 'Waitlist',
    tagline: 'Light design & engineering conference event & tickets',
    domain: 'craftsummit.co — San Francisco · May 14',
    theme: 'light',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    ...LIGHT,
    accent: '#e11d48',
    accent2: '#be123c',
    navLinks: ['Speakers', 'Schedule', 'Venue', 'Tickets'],
    eyebrow: 'MAY 14–15, 2027 · SAN FRANCISCO',
    heading: 'Where design systems and frontend craft collide.',
    subheading: 'Two days of live workshops, deep-dive talks, and hallway conversations with 600 builders shipping the next web.',
    ctaPrimary: 'Reserve ticket',
    ctaSecondary: 'View speakers',
    heroStyle: 'waitlist',
    stats: [
      { value: '24', label: 'Speakers' },
      { value: '600', label: 'Attendees' },
      { value: '2 Days', label: 'Workshops & Talks' },
    ],
    pricing: [
      { title: 'Livestream', price: '$0', description: 'HD stream of all main-stage talks + Discord Q&A.', badge: 'Free', features: ['All main-stage keynotes', 'Live Q&A channels', 'Instant VOD access'] },
      { title: 'In-Person', price: '$349', description: 'Full 2-day pass at Fort Mason, lunch & afterparty.', badge: 'Early Bird', features: ['Main stage + tracks', 'Catered lunch & coffee', 'Evening social'] },
      { title: 'Workshop + Pass', price: '$549', description: 'Includes hands-on WebGPU & Design Systems workshop.', badge: 'Limited', features: ['Everything in Pass', 'Small-group workshop', 'Speaker dinner'] },
    ],
  },
  {
    id: 'maya-links',
    name: 'Maya Lin · Links',
    category: 'Waitlist',
    tagline: 'Dark centered mobile-first creator & founder link hub',
    domain: 'mayalin.co — Designer, Founder & Writer',
    theme: 'dark',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    ...DARK,
    accent: '#10b981',
    accent2: '#059669',
    navLinks: ['Links', 'Newsletter', 'Work'],
    eyebrow: '@MAYALIN · SAN FRANCISCO',
    heading: 'Maya Lin',
    subheading: 'Design engineer building local-first creative tools. Writing weekly notes on interfaces, typography, and indie software.',
    ctaPrimary: 'Subscribe to newsletter',
    ctaSecondary: 'Book 1:1 critique',
    heroStyle: 'waitlist',
    features: [
      { title: 'Gleedwave Studio', description: 'Local-first creative suite for design, video, audio, and web.', badge: 'Featured' },
      { title: 'Interface Craft Course', description: '12 hands-on modules on dark mode, hairlines, and micro-interactions.', badge: 'New' },
      { title: 'Sunday Design Notes', description: 'Weekly 3-minute breakdown of one great UI detail. 24k readers.', badge: 'Newsletter' },
    ],
    contactTitle: 'Stay in the loop.',
    contactSub: 'Get new essays and open-source Figma kits straight to your inbox.',
  },
];

function buildSectionsForTemplate(t) {
  const sections = [];
  const isDark = t.theme === 'dark';
  const navBg = isDark ? 'rgba(9, 9, 11, 0.82)' : 'rgba(250, 250, 250, 0.84)';

  // 1. Frosted Sticky Navbar
  sections.push({
    id: `${t.id}-navbar`,
    name: 'Navbar',
    kind: 'navbar',
    visible: true,
    locked: false,
    layout: makeLayout({
      paddingTop: 14,
      paddingRight: 40,
      paddingBottom: 14,
      paddingLeft: 40,
      gap: 16,
      distribute: 'between',
    }),
    typography: makeTypography(t, { headingSize: 16, bodySize: 13 }),
    fill: makeFill(t, { mode: 'solid', solidColor: navBg }),
    effects: makeEffects(t, { backdropBlur: 12, borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      brandName: t.name,
      navLinks: t.navLinks,
      ctaSecondary: 'Sign in',
      ctaPrimary: t.ctaPrimary,
    },
  });

  // 2. Hero Section
  const isCentered = t.heroStyle === 'centered' || t.heroStyle === 'waitlist';
  sections.push({
    id: `${t.id}-hero`,
    name: 'Hero Section',
    kind: 'hero',
    visible: true,
    locked: false,
    layout: makeLayout({
      paddingTop: isCentered ? 88 : 72,
      paddingBottom: isCentered ? 76 : 68,
      gap: 32,
      alignH: isCentered ? 'center' : 'left',
    }),
    typography: makeTypography(t, {
      headingSize: isCentered ? 54 : 48,
      bodySize: 16,
      textAlign: isCentered ? 'center' : 'left',
    }),
    fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
    effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      eyebrow: t.eyebrow,
      heading: t.heading,
      subheading: t.subheading,
      ctaPrimary: t.ctaPrimary,
      ctaSecondary: t.ctaSecondary,
      heroStyle: t.heroStyle,
    },
  });

  // 3. Bento Features / KPIs / Case Studies / Products
  if (t.features && t.features.length > 0) {
    const featHeading =
      t.category === 'Dashboard'
        ? 'Live Workspace KPIs'
        : t.category === 'Portfolio'
          ? 'Selected Case Studies'
          : t.category === 'E-Commerce'
            ? 'Engineered in Every Detail'
            : t.category === 'Docs'
              ? 'Built for Developer Velocity'
              : t.category === 'Waitlist'
                ? 'What You Get'
                : 'Built for Modern Teams';

    sections.push({
      id: `${t.id}-features`,
      name: t.category === 'Dashboard' ? 'KPI Grid' : 'Bento Features',
      kind: 'features',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 20 }),
      typography: makeTypography(t, { headingSize: 32, bodySize: 15 }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: t.category.toUpperCase(),
        heading: featHeading,
        subheading: t.tagline,
        items: t.features.map((f, idx) => ({
          id: `${t.id}-feat-${idx + 1}`,
          title: f.title,
          description: f.description,
          badge: f.badge,
        })),
      },
    });
  }

  // 4. Stats / Demo Strip
  if (t.stats && t.stats.length > 0) {
    sections.push({
      id: `${t.id}-stats`,
      name: 'Metrics Strip',
      kind: 'demo',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 56, paddingBottom: 56, gap: 20, alignH: 'center' }),
      typography: makeTypography(t, { headingSize: 30, bodySize: 15, textAlign: 'center' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'BY THE NUMBERS',
        heading: `${t.name} in Production`,
        subheading: 'Verified performance metrics updated continuously.',
        stats: t.stats,
      },
    });
  }

  // 5. Testimonials / Active Rows
  if (t.testimonials && t.testimonials.length > 0) {
    sections.push({
      id: `${t.id}-testimonials`,
      name: t.category === 'Dashboard' ? 'Active Records' : 'Testimonials',
      kind: 'testimonials',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 20 }),
      typography: makeTypography(t, { headingSize: 30, bodySize: 14 }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: t.category === 'Dashboard' ? 'RECENT ACTIVITY' : 'CUSTOMERS',
        heading: t.category === 'Dashboard' ? 'Active Accounts & Deployments' : 'Trusted by Craft-Obsessed Teams',
        logos: t.category === 'Dashboard' ? undefined : ['Linear', 'Vercel', 'Raycast', 'Stripe', 'Figma'],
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
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 20 }),
      typography: makeTypography(t, { headingSize: 32, bodySize: 14 }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'TRANSPARENT PRICING',
        heading: 'Simple plans that scale with you',
        subheading: 'Start free, upgrade when your team is ready. Cancel anytime.',
        items: t.pricing.map((p, idx) => ({
          id: `${t.id}-price-${idx + 1}`,
          title: p.title,
          price: p.price,
          description: p.description,
          badge: p.badge,
          features: p.features,
        })),
      },
    });
  }

  // 7. FAQ
  if (t.faq && t.faq.length > 0) {
    sections.push({
      id: `${t.id}-faq`,
      name: 'FAQ',
      kind: 'faq',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 56, paddingBottom: 56, gap: 16 }),
      typography: makeTypography(t, { headingSize: 28, bodySize: 14 }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        heading: 'Frequently Asked Questions',
        subheading: 'Quick answers about setup, billing, and security.',
        items: t.faq.map((q, idx) => ({
          id: `${t.id}-faq-${idx + 1}`,
          title: q.title,
          description: q.description,
        })),
      },
    });
  }

  // 8. Contact or Final CTA
  if (t.contactTitle) {
    sections.push({
      id: `${t.id}-contact`,
      name: 'Contact / Capture',
      kind: 'contact',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 24 }),
      typography: makeTypography(t, { headingSize: 30, bodySize: 15 }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'GET IN TOUCH',
        heading: t.contactTitle,
        subheading: t.contactSub || t.tagline,
        ctaPrimary: t.ctaPrimary,
      },
    });
  } else {
    sections.push({
      id: `${t.id}-cta`,
      name: 'Final CTA',
      kind: 'cta',
      visible: true,
      locked: false,
      layout: makeLayout({ paddingTop: 64, paddingBottom: 64, gap: 16, alignH: 'center' }),
      typography: makeTypography(t, { headingSize: 34, bodySize: 15, textAlign: 'center' }),
      fill: makeFill(t, { mode: 'solid', solidColor: t.surface }),
      effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
      spacing: makeSpacing(),
      content: {
        eyebrow: 'GET STARTED',
        heading: `Start with ${t.name} today.`,
        subheading: t.tagline,
        ctaPrimary: t.ctaPrimary,
        ctaSecondary: t.ctaSecondary,
      },
    });
  }

  // 9. Footer
  sections.push({
    id: `${t.id}-footer`,
    name: 'Footer',
    kind: 'footer',
    visible: true,
    locked: false,
    layout: makeLayout({ paddingTop: 36, paddingBottom: 36, gap: 16 }),
    typography: makeTypography(t, { headingSize: 15, bodySize: 13 }),
    fill: makeFill(t, { mode: 'solid', solidColor: t.bg }),
    effects: makeEffects(t, { borderWidth: 1, borderColor: t.border }),
    spacing: makeSpacing(),
    content: {
      brandName: t.name,
      navLinks: [...t.navLinks, 'Privacy', 'Terms'],
      copyright: `© 2027 ${t.name}. Built with Gleedwave Studio.`,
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

/**
 * Generates crisp 16:9 (640x360) aspect-video SVG thumbnails tailored to each
 * template's category, palette (dark/light), hairline borders, and UI mockup.
 */
function renderThumbnailSvg(t) {
  const isDark = t.theme === 'dark';
  const cardBg = isDark ? '#111115' : '#ffffff';
  const subtleBg = isDark ? '#16161c' : '#f4f4f5';
  const lineStrong = isDark ? 'rgba(250,250,250,0.78)' : 'rgba(9,9,11,0.82)';
  const lineMuted = isDark ? 'rgba(161,161,170,0.34)' : 'rgba(82,82,91,0.24)';
  const shortHeading = t.heading.length > 34 ? `${t.heading.slice(0, 33)}…` : t.heading;
  const shortTag = t.tagline.length > 48 ? `${t.tagline.slice(0, 47)}…` : t.tagline;

  // Common 16:9 frame + frosted top navbar (unless Dashboard uses sidebar layout)
  const topNav = `
    <rect x="0" y="0" width="640" height="40" fill="${cardBg}" fill-opacity="0.92"/>
    <line x1="0" y1="40" x2="640" y2="40" stroke="${t.border}" stroke-width="1"/>
    <rect x="20" y="14" width="12" height="12" rx="3.5" fill="${t.accent}"/>
    <text x="40" y="24" font-family="Inter, system-ui, sans-serif" font-size="11.5" font-weight="700" letter-spacing="-0.02em" fill="${t.text}">${escapeXml(t.name)}</text>
    <rect x="250" y="17" width="36" height="6" rx="3" fill="${lineMuted}"/>
    <rect x="298" y="17" width="36" height="6" rx="3" fill="${lineMuted}"/>
    <rect x="346" y="17" width="36" height="6" rx="3" fill="${lineMuted}"/>
    <rect x="556" y="11" width="64" height="18" rx="6" fill="${t.accent}"/>
    <rect x="570" y="18" width="36" height="4" rx="2" fill="#ffffff" fill-opacity="0.9"/>
  `;

  let body = '';

  if (t.category === 'Dashboard') {
    body = `
      <!-- Left Sidebar Shell -->
      <rect x="0" y="0" width="132" height="360" fill="${cardBg}"/>
      <line x1="132" y1="0" x2="132" y2="360" stroke="${t.border}" stroke-width="1"/>
      <rect x="18" y="18" width="12" height="12" rx="3.5" fill="${t.accent}"/>
      <text x="36" y="28" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700" fill="${t.text}">${escapeXml(t.name)}</text>
      <rect x="14" y="50" width="104" height="24" rx="6" fill="${t.accent}" fill-opacity="0.16" stroke="${t.accent}" stroke-opacity="0.4"/>
      <rect x="24" y="59" width="54" height="5" rx="2.5" fill="${t.accent}"/>
      <rect x="24" y="88" width="64" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="24" y="112" width="50" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="24" y="136" width="70" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="24" y="160" width="56" height="5" rx="2.5" fill="${lineMuted}"/>
      <!-- Top Bar -->
      <line x1="132" y1="44" x2="640" y2="44" stroke="${t.border}" stroke-width="1"/>
      <text x="152" y="27" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="600" fill="${t.text}">${escapeXml(t.heading.slice(0, 32))}</text>
      <rect x="556" y="13" width="64" height="18" rx="6" fill="${t.accent}"/>
      <!-- 3 KPI Cards -->
      <rect x="152" y="60" width="146" height="68" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="164" y="74" width="54" height="5" rx="2.5" fill="${lineMuted}"/>
      <text x="164" y="102" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="700" fill="${t.text}">${escapeXml((t.stats?.[0]?.value) || '$148k')}</text>
      <rect x="252" y="72" width="34" height="14" rx="7" fill="${t.accent}" fill-opacity="0.16"/>
      <rect x="312" y="60" width="146" height="68" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="324" y="74" width="58" height="5" rx="2.5" fill="${lineMuted}"/>
      <text x="324" y="102" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="700" fill="${t.text}">${escapeXml((t.stats?.[1]?.value) || '124%')}</text>
      <rect x="472" y="60" width="148" height="68" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="484" y="74" width="52" height="5" rx="2.5" fill="${lineMuted}"/>
      <text x="484" y="102" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="700" fill="${t.text}">${escapeXml((t.stats?.[2]?.value) || '19ms')}</text>
      <!-- Chart + Clean Table -->
      <rect x="152" y="142" width="468" height="106" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <path d="M172 226 Q230 212 280 192 T396 178 T510 164 T600 154" fill="none" stroke="${t.accent}" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M172 226 Q230 212 280 192 T396 178 T510 164 T600 154 L600 236 L172 236 Z" fill="${t.accent}" fill-opacity="0.12"/>
      <!-- Table Rows -->
      <rect x="152" y="262" width="468" height="82" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <line x1="152" y1="290" x2="620" y2="290" stroke="${t.border}"/>
      <line x1="152" y1="317" x2="620" y2="317" stroke="${t.border}"/>
      <rect x="168" y="273" width="90" height="5" rx="2.5" fill="${lineStrong}"/>
      <rect x="546" y="272" width="56" height="8" rx="4" fill="${t.accent}" fill-opacity="0.22"/>
      <rect x="168" y="301" width="110" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="546" y="299" width="56" height="8" rx="4" fill="${subtleBg}"/>
      <rect x="168" y="328" width="84" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="546" y="326" width="56" height="8" rx="4" fill="${subtleBg}"/>
    `;
  } else if (t.category === 'Portfolio') {
    body = `
      ${topNav}
      <!-- Minimal Editorial Hero -->
      <text x="36" y="84" font-family="Inter, system-ui, sans-serif" font-size="9" font-weight="600" letter-spacing="0.08em" fill="${t.accent}">${escapeXml(t.eyebrow)}</text>
      <text x="36" y="114" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700" letter-spacing="-0.03em" fill="${t.text}">${escapeXml(shortHeading)}</text>
      <text x="36" y="136" font-family="Inter, system-ui, sans-serif" font-size="10.5" fill="${t.muted}">${escapeXml(shortTag)}</text>
      <!-- 2x1 Editorial Case Study Grid -->
      <rect x="36" y="158" width="276" height="176" rx="12" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="50" y="172" width="248" height="106" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <circle cx="174" cy="225" r="28" fill="${t.accent}" fill-opacity="0.16" stroke="${t.accent}" stroke-opacity="0.45"/>
      <rect x="50" y="292" width="132" height="7" rx="3.5" fill="${lineStrong}"/>
      <rect x="50" y="307" width="184" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="328" y="158" width="276" height="176" rx="12" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="342" y="172" width="248" height="106" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <rect x="376" y="196" width="180" height="58" rx="6" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="392" y="214" width="76" height="6" rx="3" fill="${t.accent}"/>
      <rect x="392" y="228" width="120" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="342" y="292" width="120" height="7" rx="3.5" fill="${lineStrong}"/>
      <rect x="342" y="307" width="168" height="5" rx="2.5" fill="${lineMuted}"/>
    `;
  } else if (t.category === 'E-Commerce') {
    body = `
      ${topNav}
      <!-- Product Showcase + Minimal Cart Drawer -->
      <rect x="28" y="58" width="388" height="178" rx="12" fill="${cardBg}" stroke="${t.border}"/>
      <text x="48" y="88" font-family="Inter, system-ui, sans-serif" font-size="8.5" font-weight="600" letter-spacing="0.08em" fill="${t.accent}">${escapeXml(t.eyebrow)}</text>
      <text x="48" y="114" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="700" letter-spacing="-0.03em" fill="${t.text}">${escapeXml(t.name)}</text>
      <text x="48" y="134" font-family="Inter, system-ui, sans-serif" font-size="10" fill="${t.muted}">${escapeXml(shortTag.slice(0, 38))}</text>
      <rect x="48" y="156" width="108" height="28" rx="7" fill="${t.accent}"/>
      <rect x="66" y="168" width="72" height="5" rx="2.5" fill="#ffffff"/>
      <rect x="256" y="76" width="140" height="142" rx="10" fill="${subtleBg}" stroke="${t.border}"/>
      <circle cx="326" cy="147" r="40" fill="${t.accent}" fill-opacity="0.16" stroke="${t.accent}" stroke-opacity="0.45"/>
      <!-- Minimal Cart Preview on Right -->
      <rect x="432" y="58" width="180" height="278" rx="12" fill="${cardBg}" stroke="${t.border}"/>
      <text x="448" y="84" font-family="Inter, system-ui, sans-serif" font-size="10.5" font-weight="700" fill="${t.text}">Your Bag (1)</text>
      <line x1="432" y1="98" x2="612" y2="98" stroke="${t.border}"/>
      <rect x="448" y="114" width="44" height="44" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <rect x="502" y="122" width="84" height="6" rx="3" fill="${lineStrong}"/>
      <rect x="502" y="136" width="54" height="5" rx="2.5" fill="${lineMuted}"/>
      <line x1="448" y1="264" x2="596" y2="264" stroke="${t.border}"/>
      <rect x="448" y="280" width="148" height="32" rx="8" fill="${t.accent}"/>
      <rect x="492" y="294" width="60" height="5" rx="2.5" fill="#ffffff"/>
      <!-- Bottom 3 Product Cards -->
      <rect x="28" y="250" width="122" height="86" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="40" y="264" width="98" height="38" rx="6" fill="${subtleBg}"/>
      <rect x="40" y="312" width="68" height="5" rx="2.5" fill="${lineStrong}"/>
      <rect x="161" y="250" width="122" height="86" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="173" y="264" width="98" height="38" rx="6" fill="${subtleBg}"/>
      <rect x="173" y="312" width="64" height="5" rx="2.5" fill="${lineStrong}"/>
      <rect x="294" y="250" width="122" height="86" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="306" y="264" width="98" height="38" rx="6" fill="${subtleBg}"/>
      <rect x="306" y="312" width="72" height="5" rx="2.5" fill="${lineStrong}"/>
    `;
  } else if (t.category === 'Docs') {
    body = `
      ${topNav}
      <!-- Two-Column Docs Sidebar + Prose + Crisp Code Card -->
      <rect x="0" y="40" width="152" height="320" fill="${cardBg}"/>
      <line x1="152" y1="40" x2="152" y2="360" stroke="${t.border}"/>
      <rect x="20" y="64" width="68" height="6" rx="3" fill="${t.accent}"/>
      <rect x="20" y="86" width="94" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="20" y="106" width="82" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="20" y="126" width="102" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="20" y="160" width="60" height="5" rx="2.5" fill="${lineStrong}"/>
      <rect x="20" y="180" width="88" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="20" y="200" width="74" height="5" rx="2.5" fill="${lineMuted}"/>
      <!-- Main Prose -->
      <text x="180" y="76" font-family="Inter, system-ui, sans-serif" font-size="9" font-weight="600" letter-spacing="0.06em" fill="${t.accent}">${escapeXml(t.eyebrow)}</text>
      <text x="180" y="104" font-family="Inter, system-ui, sans-serif" font-size="19" font-weight="700" letter-spacing="-0.03em" fill="${t.text}">${escapeXml(shortHeading)}</text>
      <rect x="180" y="120" width="400" height="6" rx="3" fill="${lineMuted}"/>
      <rect x="180" y="134" width="340" height="6" rx="3" fill="${lineMuted}"/>
      <!-- Crisp Code Block Card -->
      <rect x="180" y="160" width="428" height="122" rx="10" fill="${isDark ? '#0c0c10' : '#18181b'}" stroke="${t.border}"/>
      <circle cx="198" cy="178" r="3.5" fill="#52525b"/>
      <circle cx="210" cy="178" r="3.5" fill="#52525b"/>
      <circle cx="222" cy="178" r="3.5" fill="#52525b"/>
      <line x1="180" y1="192" x2="608" y2="192" stroke="#27272a"/>
      <text x="196" y="216" font-family="monospace" font-size="10.5" fill="#93c5fd">import { createClient } from '@axiom/sdk'</text>
      <text x="196" y="238" font-family="monospace" font-size="10.5" fill="#e4e4e7">const client = createClient({ region: 'edge' })</text>
      <text x="196" y="260" font-family="monospace" font-size="10.5" fill="#34d399">await client.deploy({ instant: true })</text>
      <!-- Release Timeline Badges -->
      <rect x="180" y="298" width="206" height="44" rx="8" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="194" y="313" width="60" height="5" rx="2.5" fill="${t.accent}"/>
      <rect x="194" y="325" width="132" height="4" rx="2" fill="${lineMuted}"/>
      <rect x="402" y="298" width="206" height="44" rx="8" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="416" y="313" width="64" height="5" rx="2.5" fill="${lineStrong}"/>
      <rect x="416" y="325" width="128" height="4" rx="2" fill="${lineMuted}"/>
    `;
  } else if (t.category === 'Waitlist') {
    body = `
      ${topNav}
      <!-- Centered Mobile-First Card with Countdown & Email Capture -->
      <circle cx="320" cy="150" r="140" fill="${t.accent}" fill-opacity="${isDark ? '0.12' : '0.07'}"/>
      <rect x="148" y="64" width="344" height="266" rx="16" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="260" y="88" width="120" height="20" rx="10" fill="${t.accent}" fill-opacity="0.14"/>
      <text x="320" y="101.5" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="8.5" font-weight="700" fill="${t.accent}">${escapeXml(t.category.toUpperCase())}</text>
      <text x="320" y="138" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="19" font-weight="700" letter-spacing="-0.03em" fill="${t.text}">${escapeXml(t.name)}</text>
      <text x="320" y="160" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="${t.muted}">${escapeXml(shortTag.slice(0, 44))}</text>
      <!-- Countdown / Stat Pills -->
      <rect x="176" y="182" width="88" height="46" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <text x="220" y="206" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(t.stats?.[0]?.value || '14d')}</text>
      <rect x="276" y="182" width="88" height="46" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <text x="320" y="206" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(t.stats?.[1]?.value || '18k')}</text>
      <rect x="376" y="182" width="88" height="46" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <text x="420" y="206" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700" fill="${t.text}">${escapeXml(t.stats?.[2]?.value || 'Q1')}</text>
      <!-- Email Capture Row -->
      <rect x="176" y="248" width="194" height="34" rx="8" fill="${subtleBg}" stroke="${t.border}"/>
      <rect x="190" y="263" width="96" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="378" y="248" width="86" height="34" rx="8" fill="${t.accent}"/>
      <rect x="398" y="263" width="46" height="5" rx="2.5" fill="#ffffff"/>
    `;
  } else {
    // SaaS / AI Landing Page: Linear/Lovable Hero + Mini Dashboard + 3-Col Bento
    body = `
      ${topNav}
      <!-- Subtle radial accent glow -->
      <ellipse cx="480" cy="128" rx="150" ry="74" fill="${t.accent}" fill-opacity="${isDark ? '0.14' : '0.07'}"/>
      <!-- Left Hero Copy -->
      <rect x="28" y="64" width="112" height="18" rx="9" fill="${t.accent}" fill-opacity="0.14"/>
      <text x="38" y="76" font-family="Inter, system-ui, sans-serif" font-size="8" font-weight="700" fill="${t.accent}">${escapeXml(t.eyebrow.slice(0, 20))}</text>
      <text x="28" y="108" font-family="Inter, system-ui, sans-serif" font-size="19" font-weight="700" letter-spacing="-0.03em" fill="${t.text}">${escapeXml(shortHeading.slice(0, 26))}</text>
      <text x="28" y="128" font-family="Inter, system-ui, sans-serif" font-size="10" fill="${t.muted}">${escapeXml(shortTag.slice(0, 42))}</text>
      <rect x="28" y="148" width="94" height="28" rx="7" fill="${t.accent}"/>
      <rect x="46" y="160" width="58" height="4.5" rx="2.25" fill="#ffffff"/>
      <rect x="132" y="148" width="84" height="28" rx="7" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="150" y="160" width="48" height="4.5" rx="2.25" fill="${lineMuted}"/>
      <!-- Right Mini UI Window Mockup -->
      <rect x="356" y="58" width="256" height="142" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <circle cx="372" cy="72" r="3" fill="${lineMuted}"/>
      <circle cx="383" cy="72" r="3" fill="${lineMuted}"/>
      <circle cx="394" cy="72" r="3" fill="${lineMuted}"/>
      <line x1="356" y1="84" x2="612" y2="84" stroke="${t.border}"/>
      <rect x="372" y="96" width="64" height="5" rx="2.5" fill="${t.accent}"/>
      <path d="M372 174 Q420 160 458 140 T532 126 T596 106" fill="none" stroke="${t.accent}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M372 174 Q420 160 458 140 T532 126 T596 106 L596 184 L372 184 Z" fill="${t.accent}" fill-opacity="0.14"/>
      <!-- 3-Column Bento Grid -->
      <rect x="28" y="218" width="186" height="120" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="42" y="234" width="24" height="24" rx="6" fill="${t.accent}" fill-opacity="0.16"/>
      <rect x="42" y="272" width="104" height="6.5" rx="3" fill="${lineStrong}"/>
      <rect x="42" y="288" width="146" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="42" y="300" width="122" height="5" rx="2.5" fill="${lineMuted}"/>

      <rect x="227" y="218" width="186" height="120" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="241" y="234" width="24" height="24" rx="6" fill="${t.accent}" fill-opacity="0.16"/>
      <rect x="241" y="272" width="96" height="6.5" rx="3" fill="${lineStrong}"/>
      <rect x="241" y="288" width="148" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="241" y="300" width="118" height="5" rx="2.5" fill="${lineMuted}"/>

      <rect x="426" y="218" width="186" height="120" rx="10" fill="${cardBg}" stroke="${t.border}"/>
      <rect x="440" y="234" width="24" height="24" rx="6" fill="${t.accent}" fill-opacity="0.16"/>
      <rect x="440" y="272" width="110" height="6.5" rx="3" fill="${lineStrong}"/>
      <rect x="440" y="288" width="140" height="5" rx="2.5" fill="${lineMuted}"/>
      <rect x="440" y="300" width="126" height="5" rx="2.5" fill="${lineMuted}"/>
    `;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" fill="none">
  <rect width="640" height="360" fill="${t.bg}"/>
  ${body}
  <rect x="0.5" y="0.5" width="639" height="359" stroke="${t.border}"/>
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
                heading: `Built with craft at ${t.name}.`,
                subheading: `Setting a new standard in ${t.category} with speed, clarity, and hairline precision.`,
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
      process.stdout.write(`  [${i + 1}/24] Uploaded ${t.id} (${t.category}, ${t.theme})\n`);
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
