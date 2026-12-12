"""Quick visual/console smoke run of the built game."""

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
    logs = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        page.on('console', lambda m: logs.append((m.type, m.text)))
        page.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
        page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
        page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
        time.sleep(0.6)
        print('TITLE', json.dumps(page.evaluate('window.__OT.getState()'))[:900])
        page.screenshot(path=os.path.join(ART, 'smoke-title.png'))
        page.click('#btn-launch-title')
        time.sleep(0.4)
        print('FLY', json.dumps(page.evaluate('window.__OT.getState()'))[:900])
        page.screenshot(path=os.path.join(ART, 'smoke-fly.png'))
        print('LOGS', [l for l in logs if l[0] in ('error', 'pageerror', 'warning')][:10])
        browser.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
