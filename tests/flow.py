"""Interactive flow probe: tether, tow, settle, sling. Used while tuning."""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'artifacts')
os.makedirs(ART, exist_ok=True)


def screen_of(state, x, y):
    cam = state['camera']
    view = state['view']
    return (x - cam['x']) * cam['zoom'] + view['w'] / 2, (y - cam['y']) * cam['zoom'] + view['h'] / 2


def main():
    httpd, port = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        page = browser.new_page(viewport={'width': 1280, 'height': 720})
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
        page.wait_for_function('window.__OT && window.__OT.getState().ready')
        page.click('#btn-launch-title')
        time.sleep(0.4)
        st = page.evaluate('window.__OT.getState()')
        tgt = st['target']
        print('target', tgt)
        sx, sy = screen_of(st, tgt['x'], tgt['y'])
        page.mouse.move(sx, sy)
        time.sleep(0.1)
        page.mouse.down()
        time.sleep(0.35)
        st = page.evaluate('window.__OT.getState()')
        print('after press tethers', st['tethers'], 'towing', st['towing'])
        page.keyboard.down('s')
        time.sleep(1.6)
        st = page.evaluate('window.__OT.getState()')
        print('tow state', json.dumps({k: st[k] for k in ('player', 'credits', 'tethers', 'towing', 'sortiePayout', 'stats', 'dockPrompt')}))
        page.mouse.up()
        page.keyboard.up('s')
        time.sleep(0.3)
        st = page.evaluate('window.__OT.getState()')
        print('settled?', st['credits'], st['sortiePayout'], st['stats'])
        page.screenshot(path=os.path.join(ART, 'flow-after-tow.png'))

        # sling probe
        page.evaluate("window.__OT.qa.teleport(760, -980)")
        time.sleep(0.6)
        cid = page.evaluate("window.__OT.qa.spawnCargo('alloy', 150)")
        time.sleep(0.2)
        info = page.evaluate(f'window.__OT.qa.bodyInfo({cid})')
        print('spawned', info)
        st = page.evaluate('window.__OT.getState()')
        sx, sy = screen_of(st, info['x'], info['y'])
        page.mouse.move(sx, sy)
        time.sleep(0.15)
        print('pre-press target', page.evaluate('window.__OT.getState()')['target'])
        page.mouse.down()
        time.sleep(0.7)
        print('attached?', page.evaluate('window.__OT.getState()')['tethers'], page.evaluate('window.__OT.getState()')['towing'])
        page.keyboard.down('d')
        page.keyboard.down('Shift')
        time.sleep(0.9)
        st = page.evaluate('window.__OT.getState()')
        info = page.evaluate(f'window.__OT.qa.bodyInfo({cid})')
        print('spin state', st['towing'], st['tethers'], st['player'], info)
        import math
        print('speeds', math.hypot(st['player']['vx'], st['player']['vy']))
        page.mouse.up()
        page.keyboard.up('d')
        page.keyboard.up('Shift')
        time.sleep(0.2)
        st = page.evaluate('window.__OT.getState()')
        print('sling result', st['stats'])
        page.screenshot(path=os.path.join(ART, 'flow-sling.png'))
        print('errors', errs[:5])
        browser.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
