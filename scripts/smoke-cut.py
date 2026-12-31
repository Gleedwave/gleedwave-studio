import json, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/cut'
res = {}
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    for theme in ['dark', 'light']:
        ctx = b.new_context(viewport={'width': 1600, 'height': 950})
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m, e=errs: e.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda x, e=errs: e.append('PAGEERR ' + str(x)))
        pg.on('requestfailed', lambda r, e=errs: e.append('REQFAIL ' + r.url + ' ' + str(r.failure)))
        pg.goto(URL, wait_until='networkidle')
        pg.wait_for_selector('#cut-left-rail', timeout=20000)
        r = {}
        r['crossOriginIsolated'] = pg.evaluate('window.crossOriginIsolated')
        cur = pg.evaluate("document.querySelector('.cut-pro-shell').classList.contains('cut-dark') ? 'dark':'light'")
        if cur != theme:
            pg.click('#cut-dark-mode-toggle')
        r['rail'] = pg.eval_on_selector_all('#cut-left-rail .cut-shell-rail-btn span', 'e=>e.map(x=>x.textContent)')
        r['no_inner_tabs'] = pg.locator('.vn-lib-tabs, .cut-shell-drawer-segment').count() == 0
        r['no_bottom_bar'] = pg.locator('#cut-bottom-page-switcher').count() == 0
        r['inspector_collapsed_default'] = pg.evaluate("(()=>{const e=document.querySelector('[class*=vn-inspector]');return e? e.getBoundingClientRect().width : -1})()")
        # drawer resize
        w0 = pg.evaluate("document.querySelector('#cut-media-panel').getBoundingClientRect().width")
        box = pg.locator('#cut-splitter-left').bounding_box()
        pg.mouse.move(box['x'] + 3, box['y'] + box['height'] / 2)
        pg.mouse.down(); pg.mouse.move(box['x'] + 103, box['y'] + box['height'] / 2, steps=8); pg.mouse.up()
        w1 = pg.evaluate("document.querySelector('#cut-media-panel').getBoundingClientRect().width")
        r['drawer_resize'] = [w0, w1]
        # stock tiles
        pg.wait_for_timeout(2500)
        tiles = pg.locator('[id^=cut-stock4k-]')
        r['stock_tiles'] = tiles.count()
        r['thumbs_loaded'] = pg.evaluate("[...document.querySelectorAll('[id^=cut-stock4k-] img')].filter(i=>i.naturalWidth>0).length")
        r['badges_4k'] = pg.evaluate("[...document.querySelectorAll('.vn-tile-4k-badge')].filter(e=>e.textContent==='4K').length")
        r['durations'] = pg.eval_on_selector_all('[id^=cut-stock4k-] .vn-tile-dur', 'e=>e.slice(0,4).map(x=>x.textContent)')
        body = pg.inner_text('body')
        r['old_starters_present'] = [s for s in ['Dark Studio Grid','Abstract Motion Waves','Neon Light Leaks','Film Grain Overlay','Color Bars','Countdown Leader','Talking-Head','Split-Screen','Matte Black','Warm Sunset Gradient'] if s in body]
        if theme == 'dark':
            tiles.nth(10).click()
            pg.wait_for_timeout(9000)
            pg.screenshot(path='/tmp/smoke_after_click.png')
            r['project_media_listed'] = 'Project Media' in pg.inner_text('#cut-media-panel')
            r['added_stock_clip'] = pg.evaluate("document.querySelector('video')!==null")
            r['video_ready'] = pg.evaluate("(()=>{const v=document.querySelector('video');return v?{rs:v.readyState,w:v.videoWidth,h:v.videoHeight}:null})()")
            # add track
            pg.click('#cut-add-track-btn'); pg.click('#cut-add-track-video')
            r['add_track'] = pg.locator('[id^=cut-track-up-]').count()
            ids = pg.eval_on_selector_all('[id^=cut-track-down-]', 'e=>e.map(x=>x.id)')
            first = ids[0]
            order0 = pg.eval_on_selector_all('[id^=cut-track-up-]', 'e=>e.map(x=>x.id)')
            pg.click('#' + first)
            order1 = pg.eval_on_selector_all('[id^=cut-track-up-]', 'e=>e.map(x=>x.id)')
            r['reorder_changed'] = order0 != order1
            h0 = pg.evaluate("document.querySelector('[id^=cut-track-expand-]').closest('[class*=track]').getBoundingClientRect().height")
            pg.click('[id^=cut-track-expand-]')
            h1 = pg.evaluate("document.querySelector('[id^=cut-track-expand-]').closest('[class*=track]').getBoundingClientRect().height")
            r['expand'] = [h0, h1]
            # text
            pg.click('#cut-rail-text')
            pg.wait_for_timeout(800)
            r['text_ui'] = {k: (k in pg.inner_text('#cut-media-panel')) for k in ['Text Presets', 'Add a text box', 'Titles', 'Captions', 'Neon', 'Social', 'Stickers']}
            r['preset_cards'] = pg.evaluate("document.querySelectorAll('#cut-media-panel canvas').length")
            pg.screenshot(path='/tmp/smoke_text.png')
        pg.screenshot(path=f'/tmp/smoke_{theme}.png')
        r['errors'] = errs
        res[theme] = r
        ctx.close()
    b.close()
print(json.dumps(res, indent=1))
