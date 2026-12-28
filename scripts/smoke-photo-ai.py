#!/usr/bin/env python3
"""
Headless Chromium smoke verification for /photo AI Background Remove & Sky Replace:
- Desktop 1440x900 (Dark & Light) + Mobile 390x844
- window.crossOriginIsolated === true, 0 iframes, 0px mobile overflow
- 0 console/page/CORS/COEP errors
- Background Remove (ONNX Web Worker):
    * Generates soft alpha Layer Mask in right-side Layers panel with live mask thumbnail
    * Edge Shift / Feather / Decontaminate Fringe sliders visibly update canvas pixels
    * Fully reversible via Remove Mask
- Sky Replace (SegFormer-B0 ADE20K in same ONNX Web Worker):
    * Creates dedicated `Sky` layer with live sky mask thumbnail in right-side Layers panel
    * Switching presets + Foreground Match sliders visibly updates BOTH sky and foreground pixels
    * Produces clean non-tainted PNG export
"""

import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/photo"


def stage_pixel_signature(page):
    """Samples top (sky region) and bottom (foreground region) RGB + alpha checksums from the Konva stage canvas."""
    return page.evaluate(
        """() => {
          const canvases = Array.from(document.querySelectorAll('.konvajs-content canvas'));
          if (!canvases.length) return { ok: false, reason: 'no konva canvas' };
          // Composite all Konva canvases into one offscreen canvas to read exact rendered pixels
          const w = Math.max(...canvases.map(c => c.width || 0));
          const h = Math.max(...canvases.map(c => c.height || 0));
          if (w < 10 || h < 10) return { ok: false, reason: 'tiny canvas' };
          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          const ctx = off.getContext('2d', { willReadFrequently: true });
          for (const c of canvases) {
            if (c.width > 0 && c.height > 0) ctx.drawImage(c, 0, 0);
          }
          // Verify non-tainted export!
          const dataUrl = off.toDataURL('image/png');
          const d = ctx.getImageData(0, 0, w, h).data;
          let topR = 0, topG = 0, topB = 0, topA = 0, topN = 0;
          let botR = 0, botG = 0, botB = 0, botA = 0, botN = 0;
          let semiAlphaCount = 0;
          const step = Math.max(2, Math.floor(Math.min(w, h) / 140));
          for (let y = Math.floor(h * 0.12); y < Math.floor(h * 0.88); y += step) {
            for (let x = Math.floor(w * 0.12); x < Math.floor(w * 0.88); x += step) {
              const i = (y * w + x) * 4;
              const a = d[i + 3];
              if (a > 5 && a < 250) semiAlphaCount++;
              if (y < h * 0.42) {
                topR += d[i]; topG += d[i + 1]; topB += d[i + 2]; topA += a; topN++;
              } else if (y > h * 0.58) {
                botR += d[i]; botG += d[i + 1]; botB += d[i + 2]; botA += a; botN++;
              }
            }
          }
          return {
            ok: true,
            pngBytes: dataUrl.length,
            isPng: dataUrl.startsWith('data:image/png;base64,'),
            topAvg: [
              +(topR / Math.max(1, topN)).toFixed(2),
              +(topG / Math.max(1, topN)).toFixed(2),
              +(topB / Math.max(1, topN)).toFixed(2),
              +(topA / Math.max(1, topN)).toFixed(2),
            ],
            botAvg: [
              +(botR / Math.max(1, botN)).toFixed(2),
              +(botG / Math.max(1, botN)).toFixed(2),
              +(botB / Math.max(1, botN)).toFixed(2),
              +(botA / Math.max(1, botN)).toFixed(2),
            ],
            semiAlphaCount,
          };
        }"""
    )


def set_range_value(page, selector: str, value: float):
    page.evaluate(
        """([sel, val]) => {
          const el = document.querySelector(sel);
          if (!el) throw new Error('Missing slider ' + sel);
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, String(val));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        [selector, value],
    )


def main():
    report = {}
    all_ok = True

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=[
                "--no-sandbox",
                "--enable-webgl",
                "--use-gl=angle",
                "--use-angle=swiftshader",
            ],
        )

        # 1. Desktop Dark (full AI Background Remove + Sky Replace E2E) & Desktop Light
        for theme in ["dark", "light"]:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            console_errors = []
            page_errors = []
            failed_requests = []
            http_errors = []

            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on("requestfailed", lambda r: failed_requests.append(f"{r.url}: {r.failure}"))
            page.on("response", lambda r: http_errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)

            page.goto(URL, wait_until="networkidle", timeout=45000)
            page.wait_for_selector(".photo-pro-shell", timeout=20000)
            page.wait_for_selector("#photo-rail-tab-retouch", timeout=15000)

            r = {}
            r["crossOriginIsolated"] = page.evaluate("window.crossOriginIsolated === true")
            r["iframeCount"] = page.evaluate("document.querySelectorAll('iframe').length")
            r["overflowPx"] = page.evaluate("Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")

            is_dark = page.evaluate("document.querySelector('.photo-pro-shell').classList.contains('dark')")
            if (theme == "dark" and not is_dark) or (theme == "light" and is_dark):
                page.click("#photo-theme-toggle-btn")
                page.wait_for_timeout(200)
            r["themeApplied"] = page.evaluate(f"document.querySelector('.photo-pro-shell').classList.contains('{theme}')")

            # Run full ONNX Background Remove + Sky Replace E2E in dark mode
            if theme == "dark":
                # Open Retouch tab
                page.click("#photo-rail-tab-retouch")
                page.wait_for_selector("#photo-remove-bg-btn", timeout=10000)

                # --- A. BACKGROUND REMOVE ---
                sig_before_bg = stage_pixel_signature(page)
                page.click("#photo-remove-bg-btn")
                page.wait_for_selector("[data-testid='photo-bg-mask-controls']", timeout=120000)
                page.wait_for_timeout(500)

                r["bgBackendBadge"] = page.locator("[data-testid='photo-ai-backend-badge']").inner_text()
                r["bgMaskThumbVisible"] = page.locator("[data-testid='photo-right-layers-panel'] [data-testid='layer-mask-thumb']").count() >= 1

                # Verify soft alpha mask PNG has real soft 0<a<255 pixels (not binary thresholded)
                r["bgMaskSoftAlphaPixels"] = page.evaluate(
                    """() => new Promise((resolve) => {
                      const img = document.querySelector("[data-testid='photo-right-layers-panel'] [data-testid='layer-mask-thumb'] img");
                      if (!img || !img.src) return resolve(0);
                      const i = new Image();
                      i.onload = () => {
                        const c = document.createElement('canvas');
                        c.width = i.naturalWidth; c.height = i.naturalHeight;
                        const ctx = c.getContext('2d');
                        ctx.drawImage(i, 0, 0);
                        const d = ctx.getImageData(0, 0, c.width, c.height).data;
                        let soft = 0;
                        for (let k = 3; k < d.length; k += 4) {
                          if (d[k] > 5 && d[k] < 250) soft++;
                        }
                        resolve(soft);
                      };
                      i.src = img.src;
                    })"""
                )

                sig_after_bg = stage_pixel_signature(page)
                r["bgCutoutChangedPixels"] = sig_after_bg["topAvg"] != sig_before_bg["topAvg"] or sig_after_bg["botAvg"] != sig_before_bg["botAvg"]

                # Adjust Edge Shift + Feather + Decontaminate Fringe sliders and verify pixels visibly change
                set_range_value(page, "#photo-mask-edge-shift-slider", -14)
                set_range_value(page, "#photo-mask-feather-slider", 8)
                set_range_value(page, "#photo-mask-decontaminate-slider", 90)
                page.wait_for_timeout(500)
                sig_after_refine = stage_pixel_signature(page)
                r["bgSlidersChangedPixels"] = (
                    sig_after_refine["topAvg"] != sig_after_bg["topAvg"]
                    or sig_after_refine["botAvg"] != sig_after_bg["botAvg"]
                )

                # Verify reversible: remove mask -> mask thumb gone
                page.click("#photo-mask-remove-btn")
                page.wait_for_timeout(400)
                r["bgMaskReversible"] = page.locator("[data-testid='photo-right-layers-panel'] [data-testid='layer-mask-thumb']").count() == 0

                # --- B. SKY REPLACE ---
                page.click("#photo-sky-replace-btn")
                page.wait_for_selector("[data-testid='photo-sky-controls']", timeout=120000)
                page.wait_for_timeout(800)

                r["skyBackendBadge"] = page.locator("[data-testid='photo-ai-backend-badge']").inner_text()
                r["skyLayerCreated"] = page.locator("[data-testid='photo-right-layers-panel'] [data-is-sky='true']").count() == 1
                r["skyMaskThumbVisible"] = page.locator("[data-testid='photo-right-layers-panel'] [data-mask-kind='sky']").count() == 1

                sig_sky_sunset = stage_pixel_signature(page)

                # Switch preset to Milky Way / Night + bump Foreground Match Lighting & Color
                page.click("#photo-sky-preset-milky-way-night")
                page.wait_for_timeout(700)
                set_range_value(page, "#photo-sky-fg-lighting", 90)
                set_range_value(page, "#photo-sky-fg-color", 90)
                page.wait_for_timeout(600)

                sig_sky_night = stage_pixel_signature(page)
                r["skyPresetUpdatedSkyPixels"] = sig_sky_night["topAvg"] != sig_sky_sunset["topAvg"]
                r["skyForegroundMatchUpdatedFgPixels"] = sig_sky_night["botAvg"] != sig_sky_sunset["botAvg"]
                r["cleanNonTaintedPngExport"] = bool(sig_sky_night.get("isPng") and sig_sky_night.get("pngBytes", 0) > 10000)

            r["consoleErrors"] = console_errors
            r["pageErrors"] = page_errors
            r["failedRequests"] = failed_requests
            r["httpErrors"] = http_errors

            ok = (
                r["crossOriginIsolated"]
                and r["iframeCount"] == 0
                and r["overflowPx"] == 0
                and r["themeApplied"]
                and len(console_errors) == 0
                and len(page_errors) == 0
                and len(failed_requests) == 0
                and len(http_errors) == 0
            )
            if theme == "dark":
                ok = (
                    ok
                    and r["bgMaskThumbVisible"]
                    and r["bgMaskSoftAlphaPixels"] > 100
                    and r["bgCutoutChangedPixels"]
                    and r["bgSlidersChangedPixels"]
                    and r["bgMaskReversible"]
                    and r["skyLayerCreated"]
                    and r["skyMaskThumbVisible"]
                    and r["skyPresetUpdatedSkyPixels"]
                    and r["skyForegroundMatchUpdatedFgPixels"]
                    and r["cleanNonTaintedPngExport"]
                )
            r["ok"] = ok
            if not ok:
                all_ok = False
            report[f"desktop_{theme}"] = r
            ctx.close()

        # 2. Mobile 390x844
        mctx = browser.new_context(viewport={"width": 390, "height": 844})
        mpage = mctx.new_page()
        m_console = []
        m_page = []
        mpage.on("console", lambda m: m_console.append(m.text) if m.type == "error" else None)
        mpage.on("pageerror", lambda e: m_page.append(str(e)))
        mpage.goto(URL, wait_until="networkidle", timeout=45000)
        mpage.wait_for_selector(".photo-pro-shell", timeout=20000)
        mpage.wait_for_timeout(300)

        mob = {
            "crossOriginIsolated": mpage.evaluate("window.crossOriginIsolated === true"),
            "iframeCount": mpage.evaluate("document.querySelectorAll('iframe').length"),
            "overflowPx": mpage.evaluate("Math.max(0, document.documentElement.scrollWidth - window.innerWidth)"),
            "consoleErrors": m_console,
            "pageErrors": m_page,
        }
        mob["ok"] = (
            mob["crossOriginIsolated"]
            and mob["iframeCount"] == 0
            and mob["overflowPx"] == 0
            and len(m_console) == 0
            and len(m_page) == 0
        )
        if not mob["ok"]:
            all_ok = False
        report["mobile_390x844"] = mob
        mctx.close()
        browser.close()

    print(json.dumps(report, indent=2))
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
