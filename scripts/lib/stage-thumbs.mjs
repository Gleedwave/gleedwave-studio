/**
 * Headless-Chrome thumbnail renderer for the Stage library script.
 *
 * Spins up a throw-away localhost HTTP server that serves a tiny Three.js page
 * (three comes from this repo's node_modules), the staged .glb files, and an
 * upload endpoint. One headless Chrome instance renders every model to a
 * transparent 256×256 WebP and POSTs it back. Nothing leaves the machine and
 * nothing is shipped in dist/ — thumbnails are staged for R2 only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const THUMB_SIZE = 256;

const PAGE_HTML = `<!doctype html>
<meta charset="utf-8">
<title>stage thumbs</title>
<script type="importmap">
{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }
</script>
<canvas id="c" width="${THUMB_SIZE}" height="${THUMB_SIZE}"></canvas>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const SIZE = ${THUMB_SIZE};
const post = (url, body) => fetch(url, { method: 'POST', body });
const jobs = await (await fetch('/jobs.json')).json();

const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('c'),
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const scene = new THREE.Scene();
scene.environment = envTex;
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(3, 5, 4);
scene.add(key);
scene.add(new THREE.HemisphereLight(0xf0f7ff, 0xcbd5e1, 0.5));
const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
const loader = new GLTFLoader();

const parse = (buf) => new Promise((res, rej) => loader.parse(buf, '', res, rej));
const toBlob = () => new Promise((res) => renderer.domElement.toBlob(res, 'image/webp', 0.82));

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose();
      m.dispose();
    }
  });
}

let ok = 0;
let failed = 0;
for (const job of jobs) {
  try {
    const buf = await (await fetch('/glb/' + encodeURIComponent(job.file))).arrayBuffer();
    const gltf = await parse(buf);
    const root = gltf.scene;
    scene.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) throw new Error('empty bounds');
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
    const dir = new THREE.Vector3(1, 0.7, 1.2).normalize();
    camera.position.copy(sphere.center).addScaledVector(dir, dist);
    camera.near = Math.max(dist / 100, 0.001);
    camera.far = dist * 10;
    camera.updateProjectionMatrix();
    camera.lookAt(sphere.center);
    renderer.render(scene, camera);
    const blob = await toBlob();
    if (!blob || blob.size === 0) throw new Error('empty blob');
    await post('/thumb/' + encodeURIComponent(job.id), blob);
    scene.remove(root);
    disposeTree(root);
    ok += 1;
  } catch (err) {
    failed += 1;
    await post('/thumb-fail/' + encodeURIComponent(job.id), String(err && err.message || err));
  }
}
await post('/done', JSON.stringify({ ok, failed }));
document.title = 'done';
</script>`;

function findChrome(explicit) {
  const candidates = [
    explicit,
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * @param {object} opts
 * @param {{id:string,file:string}[]} opts.jobs     file = basename inside glbDir
 * @param {string} opts.glbDir
 * @param {string} opts.outDir                      receives `${id}.webp`
 * @param {string} opts.threeDir                    path to node_modules/three
 * @param {string} [opts.chrome]
 * @param {number} [opts.timeoutMs]
 * @returns {Promise<{ok:Set<string>, failed:Map<string,string>, skipped?:string}>}
 */
export async function renderThumbnails(opts) {
  const { jobs, glbDir, outDir, threeDir, timeoutMs = 20 * 60 * 1000 } = opts;
  const result = { ok: new Set(), failed: new Map() };
  const chrome = findChrome(opts.chrome);
  if (!chrome) return { ...result, skipped: 'Chrome/Chromium not found (set --chrome or CHROME_PATH)' };
  if (!fs.existsSync(path.join(threeDir, 'build/three.module.js'))) {
    return { ...result, skipped: `three not installed at ${threeDir} (run npm ci)` };
  }
  fs.mkdirSync(outDir, { recursive: true });

  let finish;
  const donePromise = new Promise((resolve) => {
    finish = resolve;
  });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = decodeURIComponent(url.pathname);
      if (req.method === 'GET' && p === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE_HTML);
      } else if (req.method === 'GET' && p === '/jobs.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(jobs));
      } else if (req.method === 'GET' && p.startsWith('/three/')) {
        const target = path.resolve(threeDir, p.slice('/three/'.length));
        if (!target.startsWith(path.resolve(threeDir)) || !fs.existsSync(target)) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        fs.createReadStream(target).pipe(res);
      } else if (req.method === 'GET' && p.startsWith('/glb/')) {
        const target = path.resolve(glbDir, path.basename(p));
        if (!target.startsWith(path.resolve(glbDir)) || !fs.existsSync(target)) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'model/gltf-binary' });
        fs.createReadStream(target).pipe(res);
      } else if (req.method === 'POST' && p.startsWith('/thumb/')) {
        const id = path.basename(p);
        const body = await readBody(req);
        fs.writeFileSync(path.join(outDir, `${id}.webp`), body);
        result.ok.add(id);
        res.writeHead(204).end();
      } else if (req.method === 'POST' && p.startsWith('/thumb-fail/')) {
        const id = path.basename(p);
        result.failed.set(id, (await readBody(req)).toString('utf8'));
        res.writeHead(204).end();
      } else if (req.method === 'POST' && p === '/done') {
        await readBody(req);
        res.writeHead(204).end();
        finish('done');
      } else {
        res.writeHead(404).end();
      }
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-thumbs-'));
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--hide-scrollbars',
      '--mute-audio',
      `--user-data-dir=${profile}`,
      `http://127.0.0.1:${port}/`,
    ],
    { stdio: 'ignore' },
  );
  proc.on('exit', () => finish('chrome-exit'));

  const timer = setTimeout(() => finish('timeout'), timeoutMs);
  const reason = await donePromise;
  clearTimeout(timer);
  const exited = new Promise((resolve) => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve();
    else proc.once('exit', resolve);
  });
  proc.kill('SIGKILL');
  await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))]);
  server.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  } catch {
    /* temp profile in os.tmpdir(); leftover files are harmless */
  }

  if (reason !== 'done') {
    return { ...result, skipped: `renderer stopped early (${reason}); ${result.ok.size}/${jobs.length} thumbnails rendered` };
  }
  return result;
}

export { THUMB_SIZE };
