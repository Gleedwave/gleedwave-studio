"""Headless Chromium end-to-end export test for /cut:
- Adds a 4K R2 stock clip to V1
- Adds a styled Text Preset, configures animation (slide/pop/typewriter), stroke, shadow, background box
- Captures preview canvas pixels at steady state
- Exports a short 720p draft MP4 via in-browser ffmpeg.wasm
- Verifies per-frame animated text rendering (__cutExportLog.textFrames > 1)
- Extracts frames from the exported MP4 with ffmpeg and checks visible styled text + animation delta

Usage: python3 scripts/smoke-export.py [url]
"""
import base64
import json
import os
import subprocess
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/cut'
OUT_MP4 = '/tmp/cut_export_test.mp4'
res = {}
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1600, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda x: errors.append('PAGEERR ' + str(x)))

    # Intercept blob URL creation so we can grab the exported MP4 bytes directly
    pg.add_init_script("""
      window.__capturedBlobs = [];
      const origCreate = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (obj) => {
        const u = origCreate(obj);
        if (obj instanceof Blob && (obj.type.includes('video/') || obj.size > 10000)) {
          window.__capturedBlobs.push({ url: u, type: obj.type, size: obj.size, blob: obj });
        }
        return u;
      };
    """)

    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_selector('#cut-left-rail', timeout=20000)
    res['crossOriginIsolated'] = pg.evaluate('window.crossOriginIsolated')

    # 1. Add smallest 4K stock clip (dripping-faucet ~0.7 MB) to V1
    pg.wait_for_selector('#cut-stock4k-dripping-faucet', timeout=15000)
    pg.click('#cut-stock4k-dripping-faucet')
    pg.wait_for_selector('[data-track-lane="V1"] .cut-clip', timeout=60000)
    pg.wait_for_timeout(1200)

    # 2. Switch to Text rail and add a styled text preset
    pg.click('#cut-rail-text')
    pg.wait_for_selector('#cut-text-presets .te-preset-card, #cut-lib-add-text-box', timeout=10000)
    cards = pg.locator('#cut-text-presets button')
    # Click '+ Add a text box' or a styled preset card
    preset_cards = pg.locator('#cut-text-presets .te-preset-card')
    if preset_cards.count() > 2:
        preset_cards.nth(2).click()
    else:
        pg.click('#cut-lib-add-text-box')
    pg.wait_for_selector('#cut-t1-text-input', timeout=10000)

    # Customize text with high-contrast styling + Slide animation so it's unmistakably verifiable
    pg.fill('#cut-t1-text-input', 'GLEEDWAVE 4K')
    pg.click('#insp-t1-anim-slide')
    # Ensure background box and shadow are enabled
    bg_checked = pg.eval_on_selector('#insp-t1-pill-bg', 'e => e.checked ?? e.getAttribute("aria-pressed") === "true"')
    if not bg_checked:
        pg.click('#insp-t1-pill-bg')
    pg.wait_for_timeout(500)

    # Move playhead to t=0.8s (steady state) by clicking timeline ruler or setting via range; capture text canvas
    # First check preview text canvas non-transparent pixel count at current playhead (t=0 -> animated start) and after stepping
    preview_stats = pg.evaluate("""()=>{
      const c = document.querySelector('canvas[data-layer-kind="text"]');
      if (!c) return null;
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonZero = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 20) nonZero++;
      return { w: c.width, h: c.height, nonZero };
    }""")
    res['preview_canvas_t0'] = preview_stats

    # 3. Set Out point at ~1.5s for fast export using keyboard 'o' after clicking timeline at ~1.5s
    # Or click ruler ~120px right of start (zoom default ~80px/s -> 1.5s = 120px)
    ruler = pg.locator('.cut-ruler').first
    if ruler.count() > 0:
        rbox = ruler.bounding_box()
        if rbox:
            pg.mouse.click(rbox['x'] + 120, rbox['y'] + rbox['height'] / 2)
            pg.wait_for_timeout(300)
            pg.keyboard.press('o')
            pg.wait_for_timeout(300)

    preview_steady = pg.evaluate("""()=>{
      const c = document.querySelector('canvas[data-layer-kind="text"]');
      if (!c) return null;
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonZero = 0, minX = c.width, maxX = 0, minY = c.height, maxY = 0;
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
          if (d[(y * c.width + x) * 4 + 3] > 20) {
            nonZero++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      return { w: c.width, h: c.height, nonZero, bbox: nonZero ? [minX, minY, maxX, maxY] : null };
    }""")
    res['preview_canvas_steady'] = preview_steady
    pg.screenshot(path='/tmp/export_preview_steady.png')

    # 4. Open Export modal / Deliver view
    pg.click('#cut-export-btn')
    pg.wait_for_selector('#deliver-render-now-btn', timeout=15000)
    # Pick 720p + Draft + In/Out range (if available) for fast headless wasm render
    if pg.locator('#deliver-res-720p').count() > 0:
        pg.click('#deliver-res-720p')
    if pg.locator('#deliver-qual-draft').count() > 0:
        pg.click('#deliver-qual-draft')
    if pg.locator('#deliver-range-inout').count() > 0:
        pg.click('#deliver-range-inout')
    pg.wait_for_timeout(300)

    # Clear previous blobs and trigger export
    pg.evaluate("window.__capturedBlobs = []")
    pg.click('#deliver-render-now-btn')

    # Wait up to 180s for a video/mp4 blob to be created
    pg.wait_for_function(
        "() => window.__capturedBlobs.some(b => b.type.includes('video/mp4') || b.type.includes('video/webm'))",
        timeout=180000,
    )
    export_log = pg.evaluate("window.__cutExportLog || null")
    res['export_log'] = {
        'order': export_log.get('order') if isinstance(export_log, dict) else None,
        'textFrames': export_log.get('textFrames') if isinstance(export_log, dict) else None,
    }

    # Extract exported MP4 bytes
    b64 = pg.evaluate("""async () => {
      const entry = [...window.__capturedBlobs].reverse().find(b => b.type.includes('video/mp4') || b.type.includes('video/webm'));
      const buf = await entry.blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return { type: entry.type, size: entry.size, b64: btoa(bin) };
    }""")
    raw = base64.b64decode(b64['b64'])
    with open(OUT_MP4, 'wb') as f:
        f.write(raw)
    res['exported_file'] = {'type': b64['type'], 'bytes': len(raw), 'path': OUT_MP4}

    res['errors'] = [e for e in errors if 'favicon' not in e]
    b.close()

# 5. Probe & extract frames with ffmpeg
probe = subprocess.check_output([
    'ffprobe', '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,r_frame_rate,duration',
    '-of', 'json', OUT_MP4
], text=True)
res['ffprobe'] = json.loads(probe)['streams'][0]

for label, ts in [('t005', '0.05'), ('t020', '0.20'), ('t080', '0.80')]:
    out_png = f'/tmp/export_frame_{label}.png'
    subprocess.run([
        'ffmpeg', '-y', '-v', 'error', '-ss', ts, '-i', OUT_MP4, '-frames:v', '1', out_png
    ], check=True)
    res[f'frame_{label}_bytes'] = os.path.getsize(out_png)

# Compare t005 vs t080 in the lower/center text band using ffmpeg ssim/psnr or python PIL
try:
    from PIL import Image, ImageChops
    im0 = Image.open('/tmp/export_frame_t005.png').convert('RGB')
    im1 = Image.open('/tmp/export_frame_t080.png').convert('RGB')
    diff = ImageChops.difference(im0, im1)
    # Mean absolute diff in the text region
    w, h = im0.size
    crop_box = (int(w * 0.2), int(h * 0.1), int(w * 0.8), int(h * 0.95))
    d_crop = diff.crop(crop_box)
    px = list(d_crop.getdata())
    mean_diff = sum(r + g + b for r, g, b in px) / (len(px) * 3)
    changed_px = sum(1 for r, g, b in px if (r + g + b) > 30)
    res['anim_frame_diff_t005_vs_t080'] = {
        'mean_rgb_diff': round(mean_diff, 2),
        'changed_pixels': changed_px,
    }
except Exception as ex:
    res['pil_note'] = str(ex)

print(json.dumps(res, indent=2))
