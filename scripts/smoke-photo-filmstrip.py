#!/usr/bin/env python3
"""
Headless Chromium smoke check for /photo:
- Dark & Light modes
- Desktop (1440x900) & Mobile (390x844) with zero horizontal overflow
- window.crossOriginIsolated === true
- Left Rail Images tab: 100/100 thumbnails load cleanly (0 broken, 0 404s),
  category filter & search work, Open as Base Photo + Add as Layer work
- Lightroom-style bottom Photos filmstrip: renders, collapses/expands (persists
  in localStorage), switches active photos, Copy/Paste Edits + Favorites work
- Valid non-tainted PNG export from stage after loading R2 stock photo
- 0 console, page, CORS, or COEP errors
"""

import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/photo"


def main():
    report = {}
    all_ok = True

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--no-sandbox", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader"],
        )

        # 1. Desktop Dark & Light modes (1440x900)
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

            page.goto(URL, wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#photo-filmstrip", timeout=20000)
            page.wait_for_selector("#photo-rail-tab-images", timeout=10000)

            r = {}
            r["crossOriginIsolated"] = page.evaluate("window.crossOriginIsolated === true")

            # Switch theme if needed
            is_dark = page.evaluate("document.querySelector('.photo-pro-shell').classList.contains('dark')")
            if (theme == "dark" and not is_dark) or (theme == "light" and is_dark):
                page.click("#photo-theme-toggle-btn")
                page.wait_for_timeout(200)
            r["theme_applied"] = page.evaluate(f"document.querySelector('.photo-pro-shell').classList.contains('{theme}')")

            # Ensure Images tab is open
            if page.locator("[data-testid='photo-images-panel']").count() == 0:
                page.click("#photo-rail-tab-images")
                page.wait_for_selector("[data-testid='photo-images-panel']", timeout=5000)

            r["images_total_cards"] = page.locator(".photo-images-card").count()

            # Force eager load of all 100 thumbnails in Images panel and verify 100/100 loaded
            thumb_stats = page.evaluate("""async () => {
                const imgs = [...document.querySelectorAll('.photo-images-thumb-img')];
                for (const img of imgs) {
                    img.loading = 'eager';
                }
                await Promise.all(imgs.map(img => {
                    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
                    return new Promise(resolve => {
                        const timer = setTimeout(resolve, 15000);
                        img.addEventListener('load', () => { clearTimeout(timer); resolve(); }, { once: true });
                        img.addEventListener('error', () => { clearTimeout(timer); resolve(); }, { once: true });
                    });
                }));
                const loaded = imgs.filter(i => i.complete && i.naturalWidth > 0).length;
                const broken = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src);
                return { total: imgs.length, loaded, broken };
            }""")
            r["thumbs"] = thumb_stats

            if theme == "dark":
                # Category filter check
                page.locator(".photo-images-cat-chip", has_text="Portrait").click()
                page.wait_for_timeout(150)
                r["portrait_filter_count"] = page.locator(".photo-images-card").count()

                page.locator(".photo-images-cat-chip", has_text="All").click()
                page.wait_for_timeout(150)

                # Search check
                page.fill("#photo-images-search-input", "landscape")
                page.wait_for_timeout(150)
                r["search_landscape_count"] = page.locator(".photo-images-card").count()
                page.fill("#photo-images-search-input", "")
                page.wait_for_timeout(150)

                # Open first stock photo as Base Photo
                first_card = page.locator(".photo-images-card").first
                first_id = first_card.get_attribute("data-photo-id")
                first_card.hover()
                first_card.locator("button", has_text="Open as Base Photo").click()
                page.wait_for_timeout(1800)

                # Verify active filmstrip item updated
                active_strip_id = page.evaluate("document.querySelector('.photo-filmstrip-item.active')?.getAttribute('data-filmstrip-id')")
                r["opened_base_photo_active"] = (active_strip_id == first_id)

                # Add second stock photo as Layer
                second_card = page.locator(".photo-images-card").nth(1)
                second_card.hover()
                second_card.locator("button", has_text="Add as Layer").click()
                page.wait_for_timeout(1200)
                layer_count_badge = page.locator("#photo-rail-tab-layers .photo-rail-count").inner_text()
                r["layers_after_add_as_layer"] = int(layer_count_badge)

                # Verify non-tainted PNG export from stage canvas
                export_check = page.evaluate("""() => {
                    const canvases = [...document.querySelectorAll('.photo-stage-viewport canvas')];
                    if (canvases.length === 0) return { ok: false, reason: 'no canvas' };
                    try {
                        let maxLen = 0;
                        let validPng = false;
                        for (const c of canvases) {
                            const url = c.toDataURL('image/png');
                            if (url.startsWith('data:image/png;base64,') && url.length > maxLen) {
                                maxLen = url.length;
                                validPng = true;
                            }
                        }
                        return { ok: validPng && maxLen > 1000, bytes: maxLen };
                    } catch (err) {
                        return { ok: false, reason: String(err) };
                    }
                }""")
                r["non_tainted_png_export"] = export_check

                # Test Filmstrip Favorite toggle
                page.locator(f".photo-filmstrip-item[data-filmstrip-id='{first_id}']").hover()
                page.locator(f".photo-filmstrip-item[data-filmstrip-id='{first_id}'] button[aria-label^='Favorite']").click()
                page.wait_for_timeout(150)
                page.click("#photo-filmstrip-filter-favorites")
                page.wait_for_timeout(150)
                r["favorites_filter_count"] = page.locator(".photo-filmstrip-item").count()
                page.click("#photo-filmstrip-filter-all")
                page.wait_for_timeout(150)

                # Test Copy Edits & Paste Edits
                page.click("#photo-filmstrip-copy-edits-btn")
                page.wait_for_timeout(150)
                paste_enabled = not page.locator("#photo-filmstrip-paste-edits-btn").is_disabled()
                r["copy_enables_paste"] = paste_enabled
                # Switch to another stock photo in filmstrip & paste edits
                third_strip = page.locator(".photo-filmstrip-item").nth(2)
                third_id = third_strip.get_attribute("data-filmstrip-id")
                third_strip.click()
                page.wait_for_timeout(800)
                r["filmstrip_switch_active"] = (
                    page.evaluate("document.querySelector('.photo-filmstrip-item.active')?.getAttribute('data-filmstrip-id')") == third_id
                )
                page.click("#photo-filmstrip-paste-edits-btn")
                page.wait_for_timeout(150)

                # Test Filmstrip Collapse / Expand + localStorage persistence
                h_expanded = page.evaluate("document.querySelector('#photo-filmstrip').getBoundingClientRect().height")
                page.click("#photo-filmstrip-toggle")
                page.wait_for_timeout(150)
                h_collapsed = page.evaluate("document.querySelector('#photo-filmstrip').getBoundingClientRect().height")
                stored_collapsed = page.evaluate("localStorage.getItem('gleedwave.photo.filmstrip.collapsed.v1')")
                page.click("#photo-filmstrip-toggle")
                page.wait_for_timeout(150)
                r["filmstrip_collapse"] = {
                    "expanded_h": round(h_expanded, 1),
                    "collapsed_h": round(h_collapsed, 1),
                    "persisted": stored_collapsed == "true",
                }

            r["console_errors"] = console_errors
            r["page_errors"] = page_errors
            r["failed_requests"] = failed_requests
            r["http_errors"] = http_errors

            if (
                not r["crossOriginIsolated"]
                or not r["theme_applied"]
                or r["images_total_cards"] != 100
                or r["thumbs"]["loaded"] != 100
                or len(console_errors) > 0
                or len(page_errors) > 0
                or len(failed_requests) > 0
                or len(http_errors) > 0
            ):
                all_ok = False
            if theme == "dark" and (
                r["portrait_filter_count"] != 15
                or not r["opened_base_photo_active"]
                or r["layers_after_add_as_layer"] < 2
                or not r["non_tainted_png_export"]["ok"]
                or r["favorites_filter_count"] < 1
                or not r["copy_enables_paste"]
                or not r["filmstrip_switch_active"]
                or not r["filmstrip_collapse"]["persisted"]
            ):
                all_ok = False

            report[f"desktop_{theme}"] = r
            ctx.close()

        # 2. Mobile Viewport (390x844)
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        m_console = []
        m_page = []
        page.on("console", lambda m: m_console.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: m_page.append(str(e)))

        page.goto(URL, wait_until="networkidle", timeout=30000)
        page.wait_for_selector("#photo-filmstrip", timeout=20000)
        page.wait_for_timeout(600)

        overflow_px = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        filmstrip_visible = page.locator("#photo-filmstrip").is_visible()
        track_scrollable = page.evaluate("(() => { const el = document.querySelector('.photo-filmstrip-track'); return el ? el.scrollWidth > el.clientWidth : false; })()")
        coi_mobile = page.evaluate("window.crossOriginIsolated === true")

        mobile_report = {
            "crossOriginIsolated": coi_mobile,
            "horizontal_overflow_px": overflow_px,
            "filmstrip_visible": filmstrip_visible,
            "track_scrollable": track_scrollable,
            "console_errors": m_console,
            "page_errors": m_page,
        }
        if not coi_mobile or overflow_px > 1 or not filmstrip_visible or not track_scrollable or m_console or m_page:
            all_ok = False
        report["mobile_390x844"] = mobile_report
        ctx.close()
        browser.close()

    print(json.dumps({"ok": all_ok, "report": report}, indent=2))
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
