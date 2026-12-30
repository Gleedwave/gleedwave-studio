#!/usr/bin/env node
/**
 * Syncs, filters, and deduplicates curated Excalidraw libraries from the
 * official `excalidraw/excalidraw-libraries` repository into
 * `dist-board-libraries/` (lazy-loaded from Cloudflare R2 `gleedwave-studio`
 * bucket at `https://templates.gleedwave.ai/board-libraries/`).
 *
 * Strictly scoped to 6 categories:
 *   - Software Architecture
 *   - Architecture Components
 *   - Software Logos
 *   - Forms
 *   - Data Viz
 *   - Cloud
 *
 * Usage:
 *   node scripts/sync-excalidraw-libraries.mjs           # fetch & write dist-board-libraries/ + public/board-libraries/catalog.json
 *   node scripts/sync-excalidraw-libraries.mjs --upload  # also upload new/changed assets + catalog.json to R2
 *   node scripts/sync-excalidraw-libraries.mjs --force   # re-download even if file already exists locally
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist-board-libraries');
const LIBS_DIR = path.join(OUT_DIR, 'libraries');
const PREVIEWS_DIR = path.join(OUT_DIR, 'previews');
const CATALOG_PATH = path.join(OUT_DIR, 'catalog.json');
const PUBLIC_CATALOG_PATH = path.join(ROOT, 'public', 'board-libraries', 'catalog.json');

const RAW_BASE = 'https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main';
const INDEX_URL = `${RAW_BASE}/libraries.json`;

const BUCKET = process.env.R2_BUCKET || 'gleedwave-studio';
const R2_PREFIX = 'board-libraries';
const PUBLIC_R2_BASE = process.env.R2_PUBLIC_BASE || `https://templates.gleedwave.ai/${R2_PREFIX}`;
const MAX_ASSET_BYTES = 25 * 1024 * 1024; // 25 MiB per-asset cap

const args = process.argv.slice(2);
const SHOULD_UPLOAD = args.includes('--upload');
const FORCE_DOWNLOAD = args.includes('--force');

export const TARGET_CATEGORIES = [
  'Software Architecture',
  'Architecture Components',
  'Software Logos',
  'Forms',
  'Data Viz',
  'Cloud',
];

/**
 * Explicit curated mapping of official `excalidraw/excalidraw-libraries`
 * source paths -> exact target category + clean search tags.
 *
 * Keeping an explicit map alongside keyword heuristics guarantees zero
 * off-topic packs (e.g., floor plans, chickens, RPG tokens) ever slip in,
 * while future runs against updated `libraries.json` can also pick up new
 * relevant packs automatically.
 */
const CURATED_SOURCE_CATEGORY = new Map([
  // 1. Software Architecture
  ['youritjang/software-architecture.excalidrawlib', { category: 'Software Architecture', tags: ['microservices', 'database', 'cache', 'event bus', 'system design'] }],
  ['dmitry-burnyshev/c4-architecture.excalidrawlib', { category: 'Software Architecture', tags: ['c4 model', 'containers', 'context', 'software architecture'] }],
  ['aretecode/system-design-template.excalidrawlib', { category: 'Software Architecture', tags: ['system design', 'template', 'architecture', 'interview'] }],
  ['pratheeshpm/basic-system-design.excalidrawlib', { category: 'Software Architecture', tags: ['system design', 'templates', 'architecture'] }],
  ['corlaez/hexagonal-architecture.excalidrawlib', { category: 'Software Architecture', tags: ['hexagonal', 'ports and adapters', 'clean architecture'] }],
  ['stuc2010/enterprise-integration-patterns.excalidrawlib', { category: 'Software Architecture', tags: ['eip', 'messaging', 'event-driven', 'integration'] }],
  ['cespin/domain-driven-design.excalidrawlib', { category: 'Software Architecture', tags: ['ddd', 'event storming', 'domain-driven'] }],
  ['tylerkron/event-storming.excalidrawlib', { category: 'Software Architecture', tags: ['event storming', 'event-driven', 'ddd'] }],
  ['hartmut-co-uk/kafka-streams-topology-design.excalidrawlib', { category: 'Software Architecture', tags: ['kafka', 'streaming', 'event-driven', 'topology'] }],
  ['BjoernKW/UML-ER-library.excalidrawlib', { category: 'Software Architecture', tags: ['uml', 'er diagram', 'database patterns', 'schema'] }],
  ['jordangeurtsen/uml-deployment-diagram.excalidrawlib', { category: 'Software Architecture', tags: ['uml', 'deployment', 'architecture'] }],
  ['jordangeurtsen/uml-component-diagram.excalidrawlib', { category: 'Software Architecture', tags: ['uml', 'component', 'interfaces'] }],
  ['https-github-com-papacrispy/uml-library-activity-diagram.excalidrawlib', { category: 'Software Architecture', tags: ['uml', 'activity', 'workflow'] }],
  ['dmtwng/archimate-application-layer.excalidrawlib', { category: 'Software Architecture', tags: ['archimate', 'enterprise architecture', 'application'] }],
  ['timothygalvin/excalidraw-archimate-template.excalidrawlib', { category: 'Software Architecture', tags: ['archimate', 'enterprise architecture', 'technology'] }],
  ['patrickcuba/data-vault.excalidrawlib', { category: 'Software Architecture', tags: ['data vault', 'database patterns', 'warehouse'] }],
  ['wmartzh/data-flow.excalidrawlib', { category: 'Software Architecture', tags: ['data flow', 'dfd', 'pipeline'] }],
  ['erlina/data-processing.excalidrawlib', { category: 'Software Architecture', tags: ['data processing', 'etl', 'pipeline'] }],
  ['michelcaradec/cloud-design-patterns.excalidrawlib', { category: 'Software Architecture', tags: ['cloud patterns', 'microservices', 'api gateway', 'resilience'] }],
  ['oehrlis/db-eng.excalidrawlib', { category: 'Software Architecture', tags: ['database', 'replication', 'storage', 'infrastructure'] }],

  // 2. Architecture Components
  ['anna-pastushko/architecture-diagram-components.excalidrawlib', { category: 'Architecture Components', tags: ['servers', 'queues', 'caches', 'load balancers', 'nodes'] }],
  ['rohanp/system-design.excalidrawlib', { category: 'Architecture Components', tags: ['servers', 'load balancer', 'cache', 'queue', 'database'] }],
  ['arach/systems-design-components.excalidrawlib', { category: 'Architecture Components', tags: ['components', 'servers', 'nodes', 'connectors'] }],
  ['niknm/systemdesignicons.excalidrawlib', { category: 'Architecture Components', tags: ['icons', 'servers', 'nodes', 'system design'] }],
  ['coexist/mq.excalidrawlib', { category: 'Architecture Components', tags: ['message queue', 'broker', 'pub/sub', 'mq'] }],
  ['kvchitrapu/data-sources.excalidrawlib', { category: 'Architecture Components', tags: ['apis', 'protocols', 'kafka', 'graphql', 'rest', 'sinks'] }],
  ['jgodoy/racks-and-servers-components.excalidrawlib', { category: 'Architecture Components', tags: ['racks', 'servers', 'datacenter', 'hardware'] }],
  ['mateuszbaransanok/it-icons.excalidrawlib', { category: 'Architecture Components', tags: ['it', 'servers', 'containers', 'nodes'] }],
  ['xxxdeveloper/system-icons.excalidrawlib', { category: 'Architecture Components', tags: ['system', 'servers', 'nodes', 'icons'] }],
  ['dwelle/network-topology-icons.excalidrawlib', { category: 'Architecture Components', tags: ['network', 'routers', 'switches', 'topology', 'connectors'] }],
  ['samu_x86/network-elements.excalidrawlib', { category: 'Architecture Components', tags: ['network', 'firewall', 'router', 'switch'] }],
  ['jgodoy/network-locations.excalidrawlib', { category: 'Architecture Components', tags: ['network', 'edge', 'datacenter', 'branch'] }],
  ['dday987/common-home-network-basics.excalidrawlib', { category: 'Architecture Components', tags: ['switch', 'server', 'homelab', 'network'] }],
  ['chuqbach/data-platform.excalidrawlib', { category: 'Architecture Components', tags: ['data stack', 'storage', 'warehouse', 'components'] }],

  // 3. Software Logos
  ['drwnio/drwnio.excalidrawlib', { category: 'Software Logos', tags: ['docker', 'kubernetes', 'database', 'json', 'dev tools'] }],
  ['pclainchard/it-logos.excalidrawlib', { category: 'Software Logos', tags: ['languages', 'frameworks', 'web', 'databases'] }],
  ['maeddes/technology-logos.excalidrawlib', { category: 'Software Logos', tags: ['cloud-native', 'kubernetes', 'dev tools', 'logos'] }],
  ['mguidoti/it-tools-logos.excalidrawlib', { category: 'Software Logos', tags: ['dev tools', 'ci/cd', 'frameworks', 'logos'] }],
  ['esteevens/logos.excalidrawlib', { category: 'Software Logos', tags: ['linux', 'windows', 'android', 'kong', 'keycloak'] }],
  ['madhusuthanan-b/html-css-js-icons.excalidrawlib', { category: 'Software Logos', tags: ['html', 'css', 'javascript', 'frontend'] }],
  ['madhusuthanan-b/front-end-tech-and-tools.excalidrawlib', { category: 'Software Logos', tags: ['react', 'vue', 'frontend', 'frameworks', 'tools'] }],
  ['farisology/data-science.excalidrawlib', { category: 'Software Logos', tags: ['ai/ml', 'python', 'pandas', 'tensorflow', 'jupyter', 'airflow'] }],
  ['jumpingrivers/r.excalidrawlib', { category: 'Software Logos', tags: ['r', 'rstudio', 'data science', 'language'] }],
  ['ipedrazas/go-icons.excalidrawlib', { category: 'Software Logos', tags: ['golang', 'go', 'language', 'backend'] }],
  ['david-prta/dart-and-flutter-icons.excalidrawlib', { category: 'Software Logos', tags: ['dart', 'flutter', 'mobile', 'framework'] }],
  ['r4z4/elixir.excalidrawlib', { category: 'Software Logos', tags: ['elixir', 'erlang', 'language', 'backend'] }],
  ['marwinburesch/github-icons.excalidrawlib', { category: 'Software Logos', tags: ['git', 'github', 'branch', 'commit', 'ci/cd'] }],
  ['devdaejungyoon/github-actions.excalidrawlib', { category: 'Software Logos', tags: ['github actions', 'ci/cd', 'workflows', 'git'] }],
  ['mikhailredis/redis-grafana.excalidrawlib', { category: 'Software Logos', tags: ['redis', 'grafana', 'prometheus', 'database', 'observability'] }],
  ['alexandertsukanov/elk-stack.excalidrawlib', { category: 'Software Logos', tags: ['elasticsearch', 'logstash', 'kibana', 'observability'] }],
  ['thijsdev/snowflake.excalidrawlib', { category: 'Software Logos', tags: ['snowflake', 'database', 'data warehouse'] }],
  ['https-github-com-patrickcuba/snowflake-iconography.excalidrawlib', { category: 'Software Logos', tags: ['snowflake', 'database', 'sql'] }],
  ['lukethorp/databricks-architecture-icons.excalidrawlib', { category: 'Software Logos', tags: ['databricks', 'spark', 'ai/ml', 'lakehouse'] }],
  ['mattias-fjellstrom/hashicorp.excalidrawlib', { category: 'Software Logos', tags: ['hashicorp', 'terraform', 'vault', 'consul', 'nomad'] }],
  ['zanetworker/red-hat.excalidrawlib', { category: 'Software Logos', tags: ['red hat', 'openshift', 'ansible', 'linux'] }],
  ['jatinkrmalik/atlassian-product-suite.excalidrawlib', { category: 'Software Logos', tags: ['jira', 'confluence', 'bitbucket', 'atlassian'] }],
  ['yuelfei/deep-learning.excalidrawlib', { category: 'Software Logos', tags: ['ai/ml', 'neural networks', 'deep learning'] }],
  ['markopolo123/dev_ops.excalidrawlib', { category: 'Software Logos', tags: ['devops', 'ci/cd', 'terraform', 'vault', 'consul'] }],

  // 4. Forms
  ['g-script/forms.excalidrawlib', { category: 'Forms', tags: ['inputs', 'checkboxes', 'radio', 'toggles', 'buttons', 'auth'] }],
  ['h7y/dropdowns.excalidrawlib', { category: 'Forms', tags: ['dropdowns', 'select', 'menus', 'inputs'] }],
  ['marwinburesch/html-input-elements.excalidrawlib', { category: 'Forms', tags: ['html inputs', 'date picker', 'sliders', 'checkbox', 'validation'] }],
  ['gabrielamacakova/basic-ux-wireframing-elements.excalidrawlib', { category: 'Forms', tags: ['ux', 'inputs', 'buttons', 'toggles', 'wireframe'] }],
  ['spfr/lo-fi-wireframing-kit.excalidrawlib', { category: 'Forms', tags: ['wireframe', 'forms', 'inputs', 'ui controls'] }],
  ['manuelernestog/universal-ui-kit.excalidrawlib', { category: 'Forms', tags: ['ui kit', 'forms', 'inputs', 'modals', 'auth'] }],
  ['excacomp/web-kit.excalidrawlib', { category: 'Forms', tags: ['web', 'forms', 'inputs', 'navigation'] }],
  ['toman/checkmarks.excalidrawlib', { category: 'Forms', tags: ['checkmarks', 'validation', 'status', 'checkbox'] }],

  // 5. Data Viz
  ['dbssticky/data-viz.excalidrawlib', { category: 'Data Viz', tags: ['bar chart', 'line chart', 'pie chart', 'donut', 'scatter', 'data viz'] }],
  ['g-script/charts.excalidrawlib', { category: 'Data Viz', tags: ['bar chart', 'column chart', 'line chart', 'pie chart'] }],
  ['datavizfairy/dashboard-charts.excalidrawlib', { category: 'Data Viz', tags: ['dashboards', 'kpi cards', 'sparklines', 'gauges', 'tables', 'charts'] }],
  ['jakubpawlina/graphs.excalidrawlib', { category: 'Data Viz', tags: ['graphs', 'plots', 'charts', 'visualizations'] }],
  ['https-github-com-sly-dog/ds-visualizations.excalidrawlib', { category: 'Data Viz', tags: ['data science', 'distributions', 'scatter', 'plots'] }],

  // 6. Cloud
  ['cloud/cloud.excalidrawlib', { category: 'Cloud', tags: ['aws', 'gcp', 'azure', 'kubernetes', 'docker', 'cloud'] }],
  ['slobodan/aws-serverless.excalidrawlib', { category: 'Cloud', tags: ['aws', 'lambda', 'serverless', 'api gateway'] }],
  ['stojanovic/aws-serverless-icons-v2.excalidrawlib', { category: 'Cloud', tags: ['aws', 'serverless', 'lambda', 'dynamodb', 'sqs'] }],
  ['husainkhambaty/aws-simple-icons.excalidrawlib', { category: 'Cloud', tags: ['aws', 'ec2', 's3', 'vpc', 'cloud'] }],
  ['narhari-motivaras/aws-architecture-icons.excalidrawlib', { category: 'Cloud', tags: ['aws', 'vpc', 'networking', 'architecture'] }],
  ['clementbosc/gcp-icons.excalidrawlib', { category: 'Cloud', tags: ['gcp', 'google cloud', 'cloud run', 'bigquery', 'gke'] }],
  ['mguidoti/google-icons.excalidrawlib', { category: 'Cloud', tags: ['gcp', 'google cloud', 'workspace', 'cloud'] }],
  ['youritjang/azure-cloud-services.excalidrawlib', { category: 'Cloud', tags: ['azure', 'cloud', 'services', 'microsoft'] }],
  ['7demonsrising/azure-network.excalidrawlib', { category: 'Cloud', tags: ['azure', 'networking', 'vnet', 'vpc', 'load balancer'] }],
  ['7demonsrising/azure-containers.excalidrawlib', { category: 'Cloud', tags: ['azure', 'containers', 'aks', 'docker', 'kubernetes'] }],
  ['7demonsrising/azure-storage.excalidrawlib', { category: 'Cloud', tags: ['azure', 'storage', 'blob', 'cloud'] }],
  ['7demonsrising/azure-compute.excalidrawlib', { category: 'Cloud', tags: ['azure', 'compute', 'vm', 'cloud'] }],
  ['7demonsrising/azure-general.excalidrawlib', { category: 'Cloud', tags: ['azure', 'cloud', 'portal', 'icons'] }],
  ['ubigene/misc-azure-icons.excalidrawlib', { category: 'Cloud', tags: ['azure', 'cloud', 'icons'] }],
  ['rockssk/microsoft-azure-cloud-icons.excalidrawlib', { category: 'Cloud', tags: ['azure', 'microsoft', 'cloud'] }],
  ['mwc360/microsoft-fabric-architecture-icons.excalidrawlib', { category: 'Cloud', tags: ['azure', 'microsoft fabric', 'cloud', 'data'] }],
  ['boemska-nik/kubernetes-icons.excalidrawlib', { category: 'Cloud', tags: ['kubernetes', 'k8s', 'pods', 'containers', 'ingress'] }],
  ['lowess/kubernetes-icons-set.excalidrawlib', { category: 'Cloud', tags: ['kubernetes', 'k8s', 'cluster', 'containers'] }],
  ['martinberger-ch/oracle-cloud-infrastructure-icons.excalidrawlib', { category: 'Cloud', tags: ['oci', 'oracle cloud', 'vpc', 'networking'] }],
  ['odraghi/vmware-architecture-design.excalidrawlib', { category: 'Cloud', tags: ['vmware', 'virtualization', 'cloud', 'infrastructure'] }],
  ['novakkkarel/nsx-t-vmware.excalidrawlib', { category: 'Cloud', tags: ['vmware', 'nsx', 'networking', 'vpc'] }],
]);

function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeSourceFilename(source) {
  return path.basename(String(source || '').trim()).toLowerCase();
}

function slugifyId(source) {
  return String(source || '')
    .replace(/\.excalidrawlib$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function loadExistingCatalog() {
  for (const candidate of [CATALOG_PATH, PUBLIC_CATALOG_PATH]) {
    if (fs.existsSync(candidate)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (Array.isArray(parsed.libraries)) {
          return parsed;
        }
      } catch {
        // ignore corrupt file
      }
    }
  }
  return { version: 1, baseUrl: PUBLIC_R2_BASE, updatedAt: new Date().toISOString(), libraries: [] };
}

function countLibraryItems(parsedLib) {
  if (Array.isArray(parsedLib?.libraryItems)) {
    return parsedLib.libraryItems.length;
  }
  if (Array.isArray(parsedLib?.library)) {
    return parsedLib.library.length;
  }
  return 0;
}

async function fetchBuffer(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'gleedwave-studio-library-sync/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

async function uploadFileToR2(r2Key, localPath, contentType, cacheControl) {
  await execFileAsync(
    'npx',
    [
      '--yes',
      'wrangler',
      'r2',
      'object',
      'put',
      `${BUCKET}/${r2Key}`,
      '--file',
      localPath,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
      '--remote',
    ],
    { maxBuffer: 10 * 1024 * 1024 },
  );
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const current = index++;
      if (current >= items.length) break;
      await worker(items[current], current);
    }
  });
  await Promise.all(runners);
}

async function main() {
  fs.mkdirSync(LIBS_DIR, { recursive: true });
  fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(PUBLIC_CATALOG_PATH), { recursive: true });

  console.log(`Fetching official Excalidraw index: ${INDEX_URL}`);
  const indexBuf = await fetchBuffer(INDEX_URL);
  const rawLibraries = JSON.parse(indexBuf.toString('utf8'));
  console.log(`Found ${rawLibraries.length} total libraries in official index.`);

  const existingCatalog = loadExistingCatalog();
  const existingEntries = Array.isArray(existingCatalog.libraries) ? existingCatalog.libraries : [];

  const seenNormalizedNames = new Set();
  const seenSourcePaths = new Set();
  const seenSourceFilenames = new Set();

  for (const entry of existingEntries) {
    if (entry.name) seenNormalizedNames.add(normalizeName(entry.name));
    if (entry.source) {
      seenSourcePaths.add(entry.source.toLowerCase());
      seenSourceFilenames.add(normalizeSourceFilename(entry.source));
    }
  }

  const newlyAddedEntries = [];
  const uploadedFiles = [];
  const skippedDuplicates = [];
  const skippedOversized = [];

  for (const item of rawLibraries) {
    const source = String(item.source || '').trim();
    const mapping = CURATED_SOURCE_CATEGORY.get(source);
    if (!mapping) continue;

    const cleanName = String(item.name || '').trim();
    const normName = normalizeName(cleanName);
    const normSourcePath = source.toLowerCase();
    const normFilename = normalizeSourceFilename(source);

    if (
      seenNormalizedNames.has(normName) ||
      seenSourcePaths.has(normSourcePath) ||
      seenSourceFilenames.has(normFilename)
    ) {
      skippedDuplicates.push(`${cleanName} (${source})`);
      continue;
    }

    const id = slugifyId(source);
    const libFilename = `${id}.excalidrawlib`;
    const libLocalPath = path.join(LIBS_DIR, libFilename);
    const libRemoteUrl = `${RAW_BASE}/libraries/${source}`;

    let libBuf;
    try {
      if (!FORCE_DOWNLOAD && fs.existsSync(libLocalPath)) {
        libBuf = fs.readFileSync(libLocalPath);
      } else {
        libBuf = await fetchBuffer(libRemoteUrl);
      }
    } catch (err) {
      console.warn(`  [SKIP] Failed to fetch ${source}: ${err.message}`);
      continue;
    }

    if (libBuf.length > MAX_ASSET_BYTES) {
      skippedOversized.push(`${cleanName} (${(libBuf.length / (1024 * 1024)).toFixed(2)} MiB)`);
      continue;
    }

    let parsedLib;
    try {
      parsedLib = JSON.parse(libBuf.toString('utf8'));
    } catch (err) {
      console.warn(`  [SKIP] Invalid JSON in ${source}: ${err.message}`);
      continue;
    }

    const itemCount = countLibraryItems(parsedLib);
    if (itemCount === 0) {
      console.warn(`  [SKIP] Empty library (0 items): ${source}`);
      continue;
    }

    fs.writeFileSync(libLocalPath, libBuf);

    // Optional preview image (hosted in R2 alongside .excalidrawlib for COEP/CORS safety)
    let previewRel = null;
    if (item.preview) {
      const ext = path.extname(item.preview).toLowerCase() || '.png';
      const previewFilename = `${id}${ext}`;
      const previewLocalPath = path.join(PREVIEWS_DIR, previewFilename);
      const previewRemoteUrl = `${RAW_BASE}/libraries/${item.preview}`;
      try {
        let previewBuf;
        if (!FORCE_DOWNLOAD && fs.existsSync(previewLocalPath)) {
          previewBuf = fs.readFileSync(previewLocalPath);
        } else {
          previewBuf = await fetchBuffer(previewRemoteUrl);
        }
        if (previewBuf.length > 0 && previewBuf.length <= MAX_ASSET_BYTES) {
          fs.writeFileSync(previewLocalPath, previewBuf);
          previewRel = `previews/${previewFilename}`;
          uploadedFiles.push({
            localPath: previewLocalPath,
            r2Key: `${R2_PREFIX}/${previewRel}`,
            contentType:
              ext === '.svg'
                ? 'image/svg+xml'
                : ext === '.jpg' || ext === '.jpeg'
                  ? 'image/jpeg'
                  : ext === '.webp'
                    ? 'image/webp'
                    : 'image/png',
            cacheControl: 'public, max-age=31536000, immutable',
          });
        }
      } catch {
        // Preview is optional
      }
    }

    const authors = Array.isArray(item.authors)
      ? item.authors.map((a) => String(a?.name || '').trim()).filter(Boolean)
      : [];
    const author = authors.join(', ') || source.split('/')[0] || 'Excalidraw Community';
    const authorUrl = item.authors?.[0]?.url || `https://github.com/excalidraw/excalidraw-libraries/tree/main/libraries/${source}`;

    const entry = {
      id,
      name: cleanName,
      category: mapping.category,
      tags: mapping.tags,
      author,
      authorUrl,
      description: String(item.description || '').replace(/\s+/g, ' ').trim(),
      itemCount,
      fileBytes: libBuf.length,
      file: `libraries/${libFilename}`,
      url: `${PUBLIC_R2_BASE}/libraries/${libFilename}`,
      preview: previewRel ? `${PUBLIC_R2_BASE}/${previewRel}` : null,
      source,
      license: 'MIT',
      updated: item.updated || item.created || null,
    };

    seenNormalizedNames.add(normName);
    seenSourcePaths.add(normSourcePath);
    seenSourceFilenames.add(normFilename);
    newlyAddedEntries.push(entry);

    uploadedFiles.push({
      localPath: libLocalPath,
      r2Key: `${R2_PREFIX}/libraries/${libFilename}`,
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'public, max-age=31536000, immutable',
    });

    console.log(
      `  [+] [${mapping.category}] ${cleanName} (${itemCount} items, ${(libBuf.length / 1024).toFixed(1)} KB)`,
    );
  }

  const mergedLibraries = [...existingEntries, ...newlyAddedEntries];

  // Category counts summary
  const categoryCounts = {};
  for (const cat of TARGET_CATEGORIES) categoryCounts[cat] = 0;
  for (const lib of mergedLibraries) {
    categoryCounts[lib.category] = (categoryCounts[lib.category] || 0) + 1;
  }

  const catalogPayload = {
    version: 1,
    baseUrl: PUBLIC_R2_BASE,
    updatedAt: new Date().toISOString(),
    totalLibraries: mergedLibraries.length,
    categories: TARGET_CATEGORIES,
    categoryCounts,
    libraries: mergedLibraries,
  };

  const catalogJson = JSON.stringify(catalogPayload, null, 2) + '\n';
  fs.writeFileSync(CATALOG_PATH, catalogJson, 'utf8');
  fs.writeFileSync(PUBLIC_CATALOG_PATH, catalogJson, 'utf8');

  console.log('\n=== Sync Summary ===');
  console.log(`Newly added: ${newlyAddedEntries.length}`);
  console.log(`Existing preserved: ${existingEntries.length}`);
  console.log(`Total in catalog: ${mergedLibraries.length}`);
  console.log(`Duplicates skipped: ${skippedDuplicates.length}`);
  if (skippedOversized.length > 0) {
    console.log(`Oversized (>25 MiB) skipped: ${skippedOversized.join(', ')}`);
  }
  console.log('Category counts:', categoryCounts);
  console.log(`Wrote ${CATALOG_PATH}`);
  console.log(`Wrote ${PUBLIC_CATALOG_PATH}`);

  if (SHOULD_UPLOAD) {
    const uploadQueue = [...uploadedFiles];
    if (uploadQueue.length === 0) {
      for (const lib of mergedLibraries) {
        const libLocalPath = path.join(OUT_DIR, lib.file);
        if (fs.existsSync(libLocalPath)) {
          uploadQueue.push({
            localPath: libLocalPath,
            r2Key: `${R2_PREFIX}/${lib.file}`,
            contentType: 'application/json; charset=utf-8',
            cacheControl: 'public, max-age=31536000, immutable',
          });
        }
        if (lib.preview) {
          const previewBase = path.basename(lib.preview);
          const previewLocalPath = path.join(PREVIEWS_DIR, previewBase);
          if (fs.existsSync(previewLocalPath)) {
            const ext = path.extname(previewBase).toLowerCase();
            uploadQueue.push({
              localPath: previewLocalPath,
              r2Key: `${R2_PREFIX}/previews/${previewBase}`,
              contentType:
                ext === '.svg'
                  ? 'image/svg+xml'
                  : ext === '.jpg' || ext === '.jpeg'
                    ? 'image/jpeg'
                    : ext === '.webp'
                      ? 'image/webp'
                      : 'image/png',
              cacheControl: 'public, max-age=31536000, immutable',
            });
          }
        }
      }
    }

    const hasCreds = Boolean(process.env.CLOUDFLARE_API_TOKEN);
    if (!hasCreds) {
      console.log('\nCLOUDFLARE_API_TOKEN not set in shell. Run these commands to upload to R2:');
      console.log(
        `for f in dist-board-libraries/libraries/*.excalidrawlib; do npx wrangler r2 object put "${BUCKET}/${R2_PREFIX}/libraries/$(basename "$f")" --file "$f" --content-type "application/json; charset=utf-8" --cache-control "public, max-age=31536000, immutable" --remote; done`,
      );
      console.log(
        `for f in dist-board-libraries/previews/*; do npx wrangler r2 object put "${BUCKET}/${R2_PREFIX}/previews/$(basename "$f")" --file "$f" --cache-control "public, max-age=31536000, immutable" --remote; done`,
      );
      console.log(
        `npx wrangler r2 object put "${BUCKET}/${R2_PREFIX}/catalog.json" --file "${CATALOG_PATH}" --content-type "application/json; charset=utf-8" --cache-control "public, max-age=300" --remote`,
      );
      return;
    }

    console.log(`\nUploading ${uploadQueue.length} assets + catalog.json to r2://${BUCKET}/${R2_PREFIX}/ ...`);
    let uploaded = 0;
    await runPool(uploadQueue, 6, async (f) => {
      await uploadFileToR2(f.r2Key, f.localPath, f.contentType, f.cacheControl);
      uploaded += 1;
      if (uploaded % 15 === 0 || uploaded === uploadQueue.length) {
        process.stdout.write(`  Uploaded ${uploaded}/${uploadQueue.length}\n`);
      }
    });
    await uploadFileToR2(
      `${R2_PREFIX}/catalog.json`,
      CATALOG_PATH,
      'application/json; charset=utf-8',
      'public, max-age=300',
    );
    console.log(`Uploaded ${R2_PREFIX}/catalog.json successfully.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
