"""Extra browser E2E cases for v1.1 (contracts, zone banner, long soak, resize, corrupted saves,
touch layout, input spam). Usage:  CHROME=<chrome.exe> python tests/e2e_extra.py
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

KEY = 'orbital_tether_save_v1'
results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('  ok   ' if ok else '  FAIL ') + name + (f' :: {detail}' if detail and not ok else ''))


def new_page(browser, port, w=1280, h=720, raw_save=None, touch=False, query='?sdk=off&qa=1'):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, locale='en-US')
    if raw_save is not None:
        ctx.add_init_script(f"if(!sessionStorage.getItem('x')){{localStorage.setItem({json.dumps(KEY)}, {json.dumps(raw_save)});sessionStorage.setItem('x','1')}}")
    page = ctx.new_page()
    page.errs = []
    page.on('pageerror', lambda e: page.errs.append(str(e)))
    page.on('console', lambda m: page.errs.append(m.text) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{port}/{query}')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    page.wait_for_timeout(300)
    return page


def st(page):
    return page.evaluate('window.__OT.getState()')


def launch(page):
    page.click('#btn-launch-title')
    page.wait_for_function("window.__OT.getState().mode === 'flying'", timeout=5000)
    page.wait_for_timeout(200)


def t_contracts(browser, port):
    page = new_page(browser, port)
    launch(page)
    s = st(page)
    check('contracts: 2 rolled at launch', len(s['contracts']) == 2, s['contracts'])
    check('contracts: panel rendered', page.locator('#contracts .ct').count() == 2)
    page.evaluate("window.__OT.qa.forceContracts(['zone2', 'deliver'])")
    c0 = st(page)['credits']
    page.evaluate('window.__OT.qa.teleport(0, -1500)')
    page.wait_for_timeout(900)
    s = st(page)
    z = next(c for c in s['contracts'] if c['id'] == 'zone2')
    check('contracts: reaching zone 2 completes the zone contract', z['done'], s['contracts'])
    check('contracts: reward credited once', s['credits'] - c0 == z['reward'], f"{c0}->{s['credits']} reward {z['reward']}")
    check('contracts: done row styled', page.locator('#contracts .ct.done').count() == 1)
    banner = page.evaluate("(() => { const b = document.querySelector('.zone-banner'); return b ? getComputedStyle(b).display !== 'none' && b.textContent : null })()")
    check('zone banner shown on entering zone 2', bool(banner), banner)
    # teleporting back and forth must not pay again
    page.evaluate('window.__OT.qa.teleport(0, -300)'); page.wait_for_timeout(400)
    page.evaluate('window.__OT.qa.teleport(0, -1500)'); page.wait_for_timeout(600)
    check('contracts: no double reward on re-entry', st(page)['credits'] == s['credits'], st(page)['credits'])
    # new sortie rolls fresh contracts
    page.evaluate('window.__OT.qa.teleport(0, -165)'); page.wait_for_timeout(400)
    page.click('#btn-dock'); page.wait_for_timeout(600)
    if page.is_visible('#btn-claim-1x'):
        page.click('#btn-claim-1x'); page.wait_for_timeout(400)
    page.click('#btn-launch-sortie'); page.wait_for_timeout(500)
    s2 = st(page)
    check('contracts: fresh set on the next sortie', len(s2['contracts']) == 2 and not any(c['done'] for c in s2['contracts']), s2['contracts'])
    check('contracts: no console errors', not page.errs, page.errs[:3])
    page.context.close()


def t_soak(browser, port):
    page = new_page(browser, port, 1920, 1080)
    launch(page)
    keys = ['KeyW', 'KeyA', 'KeyD', 'KeyS']
    t0 = time.time()
    worst_particles = 0
    zones = [(0, -900), (600, -2300), (-700, -3700), (300, -5300)]
    i = 0
    while time.time() - t0 < 36:
        if i % 30 == 0:
            x, y = zones[(i // 30) % len(zones)]
            page.evaluate(f'window.__OT.qa.teleport({x}, {y})')
            page.evaluate('window.__OT.qa.setFuel(999)')
            page.evaluate('window.__OT.qa.setHull(999)')
        k = keys[i % 4]
        page.keyboard.down(k)
        page.mouse.click(960 + (i * 37) % 400 - 200, 540 + (i * 53) % 300 - 150)
        page.wait_for_timeout(120)
        page.keyboard.up(k)
        if i % 9 == 0:
            page.keyboard.press('Space')
        worst_particles = max(worst_particles, st(page)['particles'])
        i += 1
    fps = page.evaluate("""() => new Promise(res => { let n=0; const t0=performance.now();
      function f(){ n++; if (performance.now()-t0 < 1000) requestAnimationFrame(f); else res(n); }
      requestAnimationFrame(f); })""")
    heap = page.evaluate('performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : -1')
    check('soak: particle pool bounded (<=600)', worst_particles <= 600, worst_particles)
    check('soak: still >= 50 fps after 36 s of chaos', fps >= 50, fps)
    check('soak: heap < 150 MB', heap < 150, heap)
    check('soak: no console errors', not page.errs, page.errs[:3])
    page.context.close()


def t_resize(browser, port):
    page = new_page(browser, port)
    launch(page)
    bad = []
    for w, h in [(800, 450), (1920, 1080), (600, 900), (1366, 768), (821, 462)]:
        page.set_viewport_size({'width': w, 'height': h})
        page.wait_for_timeout(250)
        s = st(page)
        r = page.evaluate("(() => { const c = document.querySelector('canvas'); const b = c.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)] })()")
        hud = page.evaluate("(() => [...document.querySelectorAll('#hud-left, #hud-right, #btn-pause')].map(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.top >= -1 }).every(Boolean))()")
        if r[0] > w + 1 or r[1] > h + 1 or not hud or s['view']['w'] < 100:
            bad.append(f'{w}x{h}:{r} hud={hud} view={s["view"]}')
    check('resize: canvas + HUD stay inside every viewport', not bad, bad)
    page.evaluate('window.__OT.qa.teleport(0, -165)'); page.wait_for_timeout(300)
    page.click('#btn-dock'); page.wait_for_timeout(500)
    if page.is_visible('#btn-claim-1x'):
        page.click('#btn-claim-1x')
    page.set_viewport_size({'width': 800, 'height': 450}); page.wait_for_timeout(300)
    vis = page.evaluate("(() => { const b = document.getElementById('btn-launch-sortie').getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.width > 0 })()")
    check('resize: dock launch button reachable at 800x450', vis)
    check('resize: no console errors', not page.errs, page.errs[:3])
    page.context.close()


def t_corrupt(browser, port):
    for raw in ['{not json', '"x"', '[]', '{"version":1,"credits":"abc","upgrades":null}', '{"version":99,"credits":5}']:
        page = new_page(browser, port, raw_save=raw)
        ok = st(page)['mode'] == 'title'
        try:
            launch(page)
            ok = ok and st(page)['mode'] == 'flying'
            c = st(page)['credits']
            ok = ok and isinstance(c, (int, float)) and c == c  # not NaN
        except Exception as e:  # noqa: BLE001
            ok = False
            page.errs.append(str(e)[:80])
        check(f'corrupt save {raw[:16]!r}: boots and plays', ok and not page.errs, page.errs[:2])
        page.context.close()


def t_touch(browser, port):
    page = new_page(browser, port, 844, 390, touch=True)
    launch(page)
    touch_on = page.evaluate("(() => { const b = document.getElementById('btn-tether'); return !!b && b.getBoundingClientRect().width > 0 })()")
    check('touch: tether button visible on a mobile context', touch_on)
    page.context.close()
    page = new_page(browser, port, 1280, 720)
    launch(page)
    touch_off = page.evaluate("(() => { const b = document.getElementById('btn-tether'); return !b || b.getBoundingClientRect().width === 0 || getComputedStyle(b).display === 'none' })()")
    check('touch: no touch controls on desktop', touch_off)
    page.context.close()


def t_spam(browser, port):
    page = new_page(browser, port)
    launch(page)
    seq = ['Escape', 'KeyP', 'KeyM', 'Space', 'KeyE', 'KeyR', 'KeyQ', 'Escape', 'KeyM', 'KeyP']
    for r in range(10):
        for k in seq:
            page.keyboard.press(k)
            page.wait_for_timeout(15)
    page.wait_for_timeout(200)
    s = st(page)
    if s['modalOpen']:
        page.keyboard.press('Escape'); page.wait_for_timeout(200)
        if st(page)['modalOpen'] and page.is_visible('#btn-resume'):
            page.click('#btn-resume'); page.wait_for_timeout(200)
    s = st(page)
    x0 = s['player']['y']
    page.keyboard.down('KeyW'); page.wait_for_timeout(700); page.keyboard.up('KeyW')
    s2 = st(page)
    check('spam: still flying and controllable after key mash', s2['mode'] == 'flying' and not s2['modalOpen'] and abs(s2['player']['y'] - x0) > 5, {k: s2[k] for k in ('mode', 'modalOpen')})
    muted = page.evaluate('window.__OT.getState().save.muted')
    check('spam: mute toggled an even number of times stays unmuted', muted is False or muted is None, muted)
    check('spam: no console errors', not page.errs, page.errs[:3])
    page.context.close()


def main():
    httpd, port = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        for fn in (t_contracts, t_soak, t_resize, t_corrupt, t_touch, t_spam):
            print('---', fn.__name__)
            try:
                fn(browser, port)
            except Exception as e:  # noqa: BLE001
                check(fn.__name__ + ' (exception)', False, str(e)[:300])
        browser.close()
    httpd.shutdown()
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} checks passed')
    for n, _, d in bad:
        print(' -', n, '::', d)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
