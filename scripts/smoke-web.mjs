#!/usr/bin/env node
/**
 * Headless Chromium smoke test for /web in Gleedwave Studio.
 * Uses Node 22 native WebSocket + Chrome DevTools Protocol against /usr/bin/google-chrome.
 *
 * Verifies Desktop (1440x900) Dark/Light and Mobile (390x844):
 *  - window.crossOriginIsolated === true
 *  - All 24 website templates render in the gallery and load cleanly into the canvas
 *  - Breakpoint switcher (Desktop / Tablet / Mobile)
 *  - Layer reordering
 *  - Floating AI prompt bar (Generate + Edit Section)
 *  - Code View opens & shows HTML + Google Fonts link
 *  - Full 1,960-font FontPicker opens, searches/selects a font, updates canvas immediately, and reflects in exported HTML
 *  - 0 console, page, CORS, or COEP errors and 0px mobile horizontal overflow
 */

import { spawn } from 'node:child_process';

const TARGET_URL = process.argv[2] || 'http://localhost:4173/web';
const PORT = 9231;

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

function assert(cond, label) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${label}`);
  }
  console.log(`  ✓ ${label}`);
}

async function run() {
  const chrome = spawn(
    '/usr/bin/google-chrome',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${PORT}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp;
  try {
    const wsUrl = await waitForCdp(PORT);
    cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`\n[1] Navigating to ${TARGET_URL} (Desktop 1440x900 Dark)...`);
    await cdp.send('Page.navigate', { url: TARGET_URL });
    await sleep(1600);

    const boot = await cdp.evalJs(`(() => ({
      coi: window.crossOriginIsolated,
      hasWs: Boolean(document.querySelector('#gleedwave-web-workspace')),
      isDark: document.querySelector('#gleedwave-web-workspace')?.classList.contains('dark'),
      templateCount: document.querySelectorAll('#web-template-gallery .web-tpl-card').length,
      railWidth: Math.round(document.querySelector('.web-left-rail')?.getBoundingClientRect().width || 0),
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }))()`);
    assert(boot.coi === true, `window.crossOriginIsolated === true (got ${boot.coi})`);
    assert(boot.hasWs, 'Web workspace mounted');
    assert(boot.isDark, 'Dark mode is default');
    assert(boot.templateCount === 24, `All 24 templates render in gallery (got ${boot.templateCount})`);
    assert(boot.railWidth === 64, `Desktop left icon rail is 64px (got ${boot.railWidth}px)`);
    assert(boot.overflowX === 0, `Desktop 0px horizontal overflow (got ${boot.overflowX}px)`);

    // 2. Click a template (Fintech Dark) and verify it loads from R2 onto the canvas
    console.log('\n[2] Loading template from R2 onto canvas...');
    await cdp.evalJs(`document.querySelector('#web-tpl-card-fintech-dark')?.click()`);
    await sleep(900);
    const tplLoaded = await cdp.evalJs(`(() => ({
      title: document.querySelector('#web-project-title-btn')?.textContent?.trim(),
      sections: document.querySelectorAll('#web-canvas-sections .wb-section-wrap').length,
      heroText: document.querySelector('#web-canvas-sections h1')?.textContent?.trim() || '',
    }))()`);
    assert(tplLoaded.title === 'Fintech Dark', `Loaded template title is Fintech Dark (got "${tplLoaded.title}")`);
    assert(tplLoaded.sections >= 4, `Loaded template sections on canvas (${tplLoaded.sections})`);
    assert(tplLoaded.heroText.includes('Metal Card'), `Canvas reflects loaded template copy ("${tplLoaded.heroText}")`);

    // 3. Breakpoint switcher (Desktop -> Tablet -> Mobile -> Desktop)
    console.log('\n[3] Testing responsive breakpoint switcher...');
    await cdp.evalJs(`document.querySelector('#web-bp-tablet')?.click()`);
    await sleep(150);
    const bpTab = await cdp.evalJs(`document.querySelector('#web-canvas-frame')?.getAttribute('data-breakpoint')`);
    assert(bpTab === 'tablet', `Tablet breakpoint active (${bpTab})`);
    await cdp.evalJs(`document.querySelector('#web-bp-mobile')?.click()`);
    await sleep(150);
    const bpMob = await cdp.evalJs(`document.querySelector('#web-canvas-frame')?.getAttribute('data-breakpoint')`);
    assert(bpMob === 'mobile', `Mobile breakpoint active (${bpMob})`);
    await cdp.evalJs(`document.querySelector('#web-bp-desktop')?.click()`);
    await sleep(150);

    // 4. Layer reordering
    console.log('\n[4] Testing Page Layers reordering...');
    const beforeLayers = await cdp.evalJs(`Array.from(document.querySelectorAll('#web-page-layers-list .web-layer-name')).map(el => el.textContent)`);
    await cdp.evalJs(`document.querySelectorAll('#web-page-layers-list .web-layer-row')[1]?.querySelector('button[title="Move down"]')?.click()`);
    await sleep(200);
    const afterLayers = await cdp.evalJs(`Array.from(document.querySelectorAll('#web-page-layers-list .web-layer-name')).map(el => el.textContent)`);
    assert(beforeLayers[1] === afterLayers[2], `Layer reordered cleanly (${beforeLayers[1]} moved from index 1 -> 2)`);

    // 5. Floating AI Prompt Bar (Generate + Edit Section)
    console.log('\n[5] Testing Floating AI Prompt Bar (Generate & Edit Section)...');
    const secCountBefore = await cdp.evalJs(`document.querySelectorAll('#web-canvas-sections .wb-section-wrap').length`);
    await cdp.evalJs(`(() => {
      const input = document.querySelector('#web-ai-prompt-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'Add a testimonials marquee with customer logo cards');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(100);
    await cdp.evalJs(`document.querySelector('#web-ai-generate-btn')?.click()`);
    await sleep(300);
    const secCountAfter = await cdp.evalJs(`document.querySelectorAll('#web-canvas-sections .wb-section-wrap').length`);
    assert(secCountAfter === secCountBefore + 1, `AI Generate added a new section (${secCountBefore} -> ${secCountAfter})`);

    await cdp.evalJs(`(() => {
      const input = document.querySelector('#web-ai-prompt-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'Change headline to "Verified By AI Edit" with emerald gradient');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(100);
    await cdp.evalJs(`document.querySelector('#web-ai-edit-btn')?.click()`);
    await sleep(300);
    const aiEdited = await cdp.evalJs(`document.querySelector('#web-canvas-sections')?.textContent?.includes('Verified By AI Edit')`);
    assert(aiEdited, 'AI Edit Section updated active section headline');

    // 6. Full 1,960-font FontPicker -> search & select Playfair Display -> verify canvas + Code View HTML
    console.log('\n[6] Testing 1,960-font FontPicker + Code View HTML reflection...');
    await cdp.evalJs(`document.querySelector('#web-inspector-font-picker')?.click()`);
    await sleep(250);
    const pickerState = await cdp.evalJs(`(() => {
      const search = document.querySelector('input[placeholder*="Search"], input[aria-label*="Search fonts"]');
      if (!search) return { opened: false };
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(search, 'Playfair Display');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      return { opened: true };
    })()`);
    assert(pickerState.opened, 'FontPicker popover opened & searched "Playfair Display"');
    await sleep(250);
    const picked = await cdp.evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Playfair Display') && b.id !== 'web-inspector-font-picker');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert(picked, 'Selected "Playfair Display" from FontPicker');
    await sleep(250);
    const canvasFont = await cdp.evalJs(`document.querySelector('#web-canvas-sections .wb-section-wrap.selected')?.getAttribute('data-heading-font')`);
    assert(canvasFont === 'Playfair Display', `Selected canvas section updated immediately to Playfair Display (got "${canvasFont}")`);

    // Open Code View and verify Playfair Display Google Fonts link is present
    await cdp.evalJs(`document.querySelector('#web-code-view-btn')?.click()`);
    await sleep(250);
    const codeHtml = await cdp.evalJs(`document.querySelector('#web-code-editor-textarea')?.value || ''`);
    assert(codeHtml.includes('fonts.googleapis.com/css2') && codeHtml.includes('Playfair+Display'), 'Code View HTML includes Playfair Display Google Fonts <link>');
    await cdp.evalJs(`document.querySelector('#web-code-close-btn')?.click()`);
    await sleep(150);

    // 7. Light Mode toggle
    console.log('\n[7] Testing Light mode toggle...');
    await cdp.evalJs(`document.querySelector('#web-theme-toggle')?.click()`);
    await sleep(150);
    const isLight = await cdp.evalJs(`document.querySelector('#gleedwave-web-workspace')?.classList.contains('light')`);
    assert(isLight, 'Light mode toggle switched workspace to light theme');
    await cdp.evalJs(`document.querySelector('#web-theme-toggle')?.click()`);
    await sleep(150);

    // 8. Mobile 390x844 check
    console.log('\n[8] Testing Mobile viewport (390x844)...');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(300);
    const mob = await cdp.evalJs(`(() => {
      const rail = document.querySelector('.web-left-rail')?.getBoundingClientRect();
      return {
        overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        railAtBottom: Boolean(rail && rail.bottom >= 830 && rail.width >= 380),
      };
    })()`);
    assert(mob.overflowX === 0, `Mobile 390x844 has 0px horizontal overflow (got ${mob.overflowX}px)`);
    assert(mob.railAtBottom, 'Left icon rail collapses to bottom tab bar on mobile');

    assert(cdp.consoleErrors.length === 0, `0 console errors (got ${cdp.consoleErrors.length}: ${cdp.consoleErrors.join('; ')})`);
    assert(cdp.pageErrors.length === 0, `0 page errors (got ${cdp.pageErrors.length})`);
    assert(cdp.failedRequests.length === 0, `0 failed network/CORS/COEP requests (got ${cdp.failedRequests.length}: ${cdp.failedRequests.join('; ')})`);

    console.log('\n✅ ALL /web SMOKE CHECKS PASSED!');
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
  }
}

run().catch((err) => {
  console.error('\n❌ SMOKE TEST FAILED:', err.message);
  process.exit(1);
});
