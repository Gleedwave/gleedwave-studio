#!/usr/bin/env node
/**
 * Headless Chromium smoke test for /audio in Gleedwave Studio.
 * Uses Node 22 native WebSocket + Chrome DevTools Protocol against /usr/bin/google-chrome.
 *
 * Verifies Desktop (1440x900) and Mobile (390x844) in Dark and Light modes:
 *  - window.crossOriginIsolated === true
 *  - 64px desktop rail, mobile bottom tab bar, 0px horizontal overflow, 0 console errors
 *  - Recording/Punch-In UI, Take Lanes, clip fade handles, Warp/Stretch/Pitch/Auto-Tune
 *  - Automation lane toggle + adding envelope points
 *  - Send/Bus routing, Mixer buses, and Sidechain Compressor selector
 *  - R2 Sound Library (36 clips, category filtering, CORS/COEP-clean preview fetch)
 *  - Export modal (WAV/MP3/FLAC/OGG, LUFS target normalization, Stem Zip generation)
 *  - 6-band Pro EQ
 *  - IndexedDB auto-save & reload persistence
 */

import { spawn } from 'node:child_process';

const TARGET_URL = process.argv[2] || 'http://localhost:4173/audio';
const PORT = 9229;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdp(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error('Timed out waiting for Chrome DevTools Protocol');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];

    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });

    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params.type === 'error') {
          this.consoleErrors.push(
            (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '),
          );
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.text || 'Uncaught exception');
      } else if (msg.method === 'Network.loadingFailed') {
        if (!msg.params.canceled) {
          this.failedRequests.push(`${msg.params.errorText} (${msg.params.type})`);
        }
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'JS eval error');
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function run() {
  const chrome = spawn(
    '/usr/bin/google-chrome',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--autoplay-policy=no-user-gesture-required',
      `--remote-debugging-port=${PORT}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  try {
    const wsUrl = await waitForCdp(PORT);
    const cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const results = {};

    // 1. Desktop Dark Mode (1440x900)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: TARGET_URL });
    await sleep(2200);

    results.crossOriginIsolated = await cdp.evalJs('window.crossOriginIsolated === true');
    results.desktopDark = await cdp.evalJs(`(() => {
      const root = document.querySelector('#audio-studio-root');
      const rail = document.querySelector('#audio-icon-rail');
      return {
        theme: root?.getAttribute('data-theme'),
        railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : 0,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        hasFadeHandle: !!document.querySelector('#audio-fade-in-clip-vocal-1'),
        hasWarpToggle: !!document.querySelector('#audio-clip-warp-toggle'),
        hasPitchSlider: !!document.querySelector('#audio-clip-pitch-slider'),
        hasAutoTuneToggle: !!document.querySelector('#audio-clip-autotune-toggle'),
        hasSendSlider: !!document.querySelector('#audio-send-slider-bus-reverb'),
        hasLufsReadout: !!document.querySelector('#audio-master-lufs-readout'),
      };
    })()`);

    // Test Warp, Pitch & Auto-Tune state mutation
    results.warpAndPitchMutation = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-clip-warp-toggle')?.click();
      document.querySelector('#audio-clip-autotune-toggle')?.click();
      await new Promise(r => setTimeout(r, 150));
      return {
        warpText: document.querySelector('#audio-clip-warp-toggle')?.textContent?.trim(),
        autoTuneText: document.querySelector('#audio-clip-autotune-toggle')?.textContent?.trim(),
      };
    })()`);

    // Test Automation Lane toggle & adding keyframe point
    results.automationTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-track-auto-trk-vocal')?.click();
      await new Promise(r => setTimeout(r, 150));
      const svg = document.querySelector('#audio-auto-lane-trk-vocal');
      const before = svg ? svg.querySelectorAll('circle.audio-auto-point').length : -1;
      if (svg) {
        const rect = svg.getBoundingClientRect();
        svg.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, clientX: rect.left + 120, clientY: rect.top + 24, pointerId: 1
        }));
        svg.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, clientX: rect.left + 120, clientY: rect.top + 24, pointerId: 1
        }));
      }
      await new Promise(r => setTimeout(r, 150));
      const after = svg ? svg.querySelectorAll('circle.audio-auto-point').length : -1;
      return { opened: !!svg, before, after, added: after > before };
    })()`);

    // Test Take Lanes & Comping
    results.takesTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-track-takes-trk-vocal')?.click();
      await new Promise(r => setTimeout(r, 150));
      const before = document.querySelectorAll('[id^="audio-take-lane-"]').length;
      document.querySelector('#audio-add-take-trk-vocal')?.click();
      await new Promise(r => setTimeout(r, 150));
      const after = document.querySelectorAll('[id^="audio-take-lane-"]').length;
      document.querySelector('#audio-build-comp-trk-vocal')?.click();
      await new Promise(r => setTimeout(r, 150));
      return { before, after, addedTake: after > before };
    })()`);

    // Test Record / Punch-In Drawer
    results.recordPunchTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-rail-tab-record')?.click();
      await new Promise(r => setTimeout(r, 150));
      const beforeText = document.querySelector('#audio-punch-toggle')?.textContent?.trim();
      document.querySelector('#audio-punch-toggle')?.click();
      await new Promise(r => setTimeout(r, 120));
      const afterText = document.querySelector('#audio-punch-toggle')?.textContent?.trim();
      return { drawerOpen: !!document.querySelector('#audio-record-drawer'), beforeText, afterText };
    })()`);

    // Test Effects Drawer + Sidechain Compressor selector + AudioWorklet/IR loader
    results.effectsSidechainTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-rail-tab-effects')?.click();
      await new Promise(r => setTimeout(r, 150));
      const sel = document.querySelector('#audio-fx-sidechain-select');
      const hasPluginBtn = !!document.querySelector('#audio-load-plugin-btn');
      const optionCount = sel ? sel.querySelectorAll('option').length : 0;
      return { drawerOpen: !!document.querySelector('#audio-effects-drawer'), optionCount, hasPluginBtn };
    })()`);

    // Test Mixer View + Bus Returns
    results.mixerBusesTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-rail-tab-mixer')?.click();
      await new Promise(r => setTimeout(r, 150));
      return {
        mixerOpen: !!document.querySelector('#audio-mixer-view'),
        busCount: document.querySelectorAll('[id^="audio-mixer-bus-"]').length,
      };
    })()`);

    // Test 6-band Pro EQ intact
    results.proEqTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-rail-tab-eq')?.click();
      await new Promise(r => setTimeout(r, 200));
      const hasCanvas = !!document.querySelector('.audio-eq-canvas, canvas');
      return { eqActive: document.querySelector('#audio-rail-tab-eq')?.classList.contains('active'), hasCanvas };
    })()`);

    // Test R2 Open-Source Sound Library (36 clips, category filtering, CORS preview fetch)
    results.r2LibraryTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-rail-tab-library')?.click();
      await new Promise(r => setTimeout(r, 200));
      const totalClips = document.querySelectorAll('[id^="audio-r2-clip-"]').length;
      document.querySelector('#audio-lib-cat-drums-beats')?.click();
      await new Promise(r => setTimeout(r, 120));
      const drumsClips = document.querySelectorAll('[id^="audio-r2-clip-"]').length;
      // Preview play + verify real CORS fetch to templates.gleedwave.ai
      document.querySelector('#audio-r2-play-boom-bap-120')?.click();
      const fetchRes = await fetch('https://templates.gleedwave.ai/audio/starter-library/boom-bap-120.mp3', { mode: 'cors', credentials: 'omit' });
      const buf = await fetchRes.arrayBuffer();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('#audio-r2-play-boom-bap-120')?.click();
      return { totalClips, drumsClips, r2HttpStatus: fetchRes.status, r2Bytes: buf.byteLength };
    })()`);

    // Test Export Modal (WAV/MP3/FLAC/OGG, LUFS targets, Stem Zip generation)
    results.exportModalTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-export-btn')?.click();
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 100));
        if (document.querySelector('#audio-export-fmt-wav')) break;
      }
      const formats = ['wav','mp3','flac','ogg'].filter(f => !!document.querySelector('#audio-export-fmt-' + f));
      const lufsTargets = ['off','spotify','youtube','podcast','broadcast'].filter(l => !!document.querySelector('#audio-export-lufs-' + l));
      // Test WAV + Spotify -14 LUFS normalization
      document.querySelector('#audio-export-lufs-spotify')?.click();
      await new Promise(r => setTimeout(r, 100));
      document.querySelector('#audio-export-start-btn')?.click();
      let wavSuccess = '';
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 250));
        const el = document.querySelector('#audio-export-success');
        if (el) { wavSuccess = el.textContent?.trim() || ''; break; }
      }
      // Test Stems (.zip) generation
      document.querySelector('#audio-export-stems-toggle')?.click();
      await new Promise(r => setTimeout(r, 100));
      document.querySelector('#audio-export-start-btn')?.click();
      let stemsSuccess = '';
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 250));
        const el = document.querySelector('#audio-export-success');
        if (el && el.textContent?.includes('stems.zip')) { stemsSuccess = el.textContent?.trim() || ''; break; }
      }
      document.querySelector('#audio-export-close-btn')?.click();
      return { formats, lufsTargets, wavSuccess, stemsSuccess };
    })()`);

    // Test IndexedDB Save & Reload Persistence + TopBar Project Menu
    results.persistenceTest = await cdp.evalJs(`(async () => {
      document.querySelector('#audio-logo-menu-btn')?.click();
      await new Promise(r => setTimeout(r, 120));
      const hasSaveProj = !!document.querySelector('#audio-menu-save-project');
      const hasOpenProj = !!document.querySelector('#audio-menu-open-project');
      document.querySelector('#audio-logo-menu-btn')?.click();
      const input = document.querySelector('#audio-session-title-input');
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, 'Pro DAW Smoke Session');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      document.querySelector('#audio-save-btn')?.click();
      await new Promise(r => setTimeout(r, 350));
      return { hasSaveProj, hasOpenProj };
    })()`);

    // Reload page and verify session title persisted via IndexedDB
    await cdp.send('Page.reload', { ignoreCache: false });
    await sleep(1800);
    results.reloadRestoredTitle = await cdp.evalJs(
      `document.querySelector('#audio-session-title-input')?.value || ''`,
    );

    // 2. Desktop Light Mode (1440x900)
    await cdp.evalJs(`document.querySelector('#audio-theme-toggle')?.click()`);
    await sleep(200);
    results.desktopLight = await cdp.evalJs(`(() => ({
      theme: document.querySelector('#audio-studio-root')?.getAttribute('data-theme'),
      overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }))()`);

    // 3. Mobile Light & Dark Mode (390x844)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(300);
    results.mobileLight = await cdp.evalJs(`(() => {
      const rail = document.querySelector('#audio-icon-rail');
      const rect = rail?.getBoundingClientRect();
      return {
        theme: document.querySelector('#audio-studio-root')?.getAttribute('data-theme'),
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        mobileBottomBarY: rect ? Math.round(rect.top) : 0,
      };
    })()`);

    await cdp.evalJs(`document.querySelector('#audio-theme-toggle')?.click()`);
    await sleep(200);
    results.mobileDark = await cdp.evalJs(`(() => ({
      theme: document.querySelector('#audio-studio-root')?.getAttribute('data-theme'),
      overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }))()`);

    results.consoleErrors = cdp.consoleErrors;
    results.pageErrors = cdp.pageErrors;
    results.failedRequests = cdp.failedRequests;

    console.log(JSON.stringify(results, null, 2));
    cdp.close();
  } finally {
    chrome.kill('SIGKILL');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
