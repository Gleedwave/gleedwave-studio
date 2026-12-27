"""Headless Chromium check for track-height expand, lane clips and z-order.

Usage: python3 scripts/smoke-lanes.py [url]
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/cut'
res = {}
errors = []


def h(pg, sel):
    return pg.evaluate(
        "s=>{const e=document.querySelector(s);return e?Math.round(e.getBoundingClientRect().height*10)/10:null}",
        sel,
    )


def layers(pg):
    return pg.evaluate(
        """()=>[...document.querySelectorAll('[data-lane-stack]')].flatMap(st=>
          [...st.querySelectorAll('[data-layer-lane]')].map(l=>({
            lane:l.dataset.layerLane, kind:l.dataset.layerKind, stack:st.dataset.laneStack,
            stackZ:+getComputedStyle(st).zIndex, z:+getComputedStyle(l).zIndex || null,
            hasVideo: !!l.querySelector('video'),
            ready: l.querySelector('video')?.readyState ?? null })))"""
    )


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1600, 'height': 950})
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda x: errors.append('PAGEERR ' + str(x)))
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_selector('#cut-left-rail', timeout=20000)
    pg.wait_for_timeout(1500)

    # ---- 3) Track height expand
    ht = {}
    for t in ['T1', 'O1', 'V2', 'V1', 'A1']:
        before = [h(pg, f'#cut-track-header-{t}'), h(pg, f'[data-track-lane="{t}"]')]
        pg.click(f'#cut-track-expand-{t}')
        pg.wait_for_timeout(250)
        after = [h(pg, f'#cut-track-header-{t}'), h(pg, f'[data-track-lane="{t}"]')]
        pg.click(f'#cut-track-expand-{t}')
        pg.wait_for_timeout(250)
        back = [h(pg, f'#cut-track-header-{t}'), h(pg, f'[data-track-lane="{t}"]')]
        ht[t] = {'before(header,lane)': before, 'after_expand': after, 'after_collapse': back}
    res['track_height'] = ht

    # ---- 1) Real clips on an extra video lane + z-order
    pg.click('#cut-add-track-btn')
    pg.click('#cut-add-track-video')
    pg.wait_for_timeout(300)
    lane_ids = pg.eval_on_selector_all('[id^=cut-track-header-]', 'e=>e.map(x=>x.dataset.trackId)')
    res['lane_order_after_add'] = lane_ids
    new_lane = [x for x in lane_ids if x not in ('T1', 'O1', 'V2', 'V1', 'A1', 'A2')][0]
    res['new_lane'] = new_lane

    tiles = pg.locator('[id^=cut-stock4k-]')
    tiles.nth(15).click()  # small clip -> V1
    pg.wait_for_selector('[data-track-lane="V1"] .cut-clip', timeout=60000)
    pg.click(f'#cut-track-header-{new_lane}')
    pg.wait_for_timeout(200)
    res['active_lane_header'] = pg.evaluate(
        "l=>document.querySelector('#cut-track-header-'+l).classList.contains('active-lane')", new_lane
    )
    tiles.nth(16).click()
    pg.wait_for_selector(f'[data-track-lane="{new_lane}"] .cut-clip', timeout=60000)
    res['lane_clip_counts'] = {
        'V1': pg.locator('[data-track-lane="V1"] .cut-clip').count(),
        new_lane: pg.locator(f'[data-track-lane="{new_lane}"] .cut-clip').count(),
        'V2': pg.locator('[data-track-lane="V2"] .cut-clip').count(),
    }
    pg.wait_for_timeout(6000)
    res['layers_default'] = layers(pg)
    pg.screenshot(path='/tmp/lane_above.png')
    crop = {'x': 300, 'y': 90, 'width': 900, 'height': 480}

    def move_until(direction, pred, maxn=8):
        for _ in range(maxn):
            if pred():
                return True
            btn = pg.locator(f'#cut-track-{direction}-{new_lane}')
            if btn.is_disabled():
                break
            btn.click()
            pg.wait_for_timeout(500)
        return pred()

    def below_v1():
        return any(l['lane'] == new_lane and l['stack'] == 'below' for l in layers(pg))

    res['order_before_move'] = pg.eval_on_selector_all('[id^=cut-track-header-]', 'e=>e.map(x=>x.dataset.trackId)')
    moved = move_until('down', below_v1)
    res['moved_below_v1'] = moved
    pg.wait_for_timeout(1500)
    res['order_after_move_down'] = pg.eval_on_selector_all('[id^=cut-track-header-]', 'e=>e.map(x=>x.dataset.trackId)')
    res['layers_after_move_down'] = layers(pg)
    pg.screenshot(path='/tmp/lane_below.png')
    # sample pixel in the PIP corner region both screenshots
    res['px_diff'] = pg.evaluate("1")  # placeholder; compared outside via PIL
    moved_back = move_until('up', lambda: any(l['lane'] == new_lane and l['stack'] == 'above' for l in layers(pg)), 10)
    res['moved_back_above'] = moved_back
    res['layers_after_move_up'] = layers(pg)

    # ---- 3) Keyframe header + text inspector auto-open (text lane)
    res['errors'] = [e for e in errors if 'favicon' not in e][:10]
    b.close()

print(json.dumps(res, indent=1))
