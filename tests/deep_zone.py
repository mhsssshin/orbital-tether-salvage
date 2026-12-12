"""Deep-zone probe: hazards in zones 2-4 (turrets, drones, storm, well)."""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'artifacts')
os.makedirs(ART, exist_ok=True)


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
        time.sleep(0.3)

        spots = [
            ('zone2', 0, -2200),
            ('zone3', 0, -3600),
            ('zone4', 0, -5200),
        ]
        for name, x, y in spots:
            page.evaluate(f'window.__OT.qa.teleport({x}, {y})')
            time.sleep(2.6)
            st = page.evaluate('window.__OT.getState()')
            print(name, json.dumps({'hull': round(st['hull'], 1), 'fuel': round(st['fuel'], 1), 'zone': st['zone'], 'active': st['world']['active']}))
            page.screenshot(path=os.path.join(ART, f'deep-{name}.png'))
        print('errors', errs[:5])
        browser.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
