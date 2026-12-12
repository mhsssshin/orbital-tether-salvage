"""Subfolder hosting check: CrazyGames serves the build inside a nested folder."""

import http.server
import os
import shutil
import socketserver
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'dist')
STAGE = os.path.join('/tmp', 'ot-subpath')


def main():
    shutil.rmtree(STAGE, ignore_errors=True)
    os.makedirs(os.path.join(STAGE, 'nested', 'game'), exist_ok=True)
    for name in os.listdir(ROOT):
        src = os.path.join(ROOT, name)
        dst = os.path.join(STAGE, 'nested', 'game', name)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=STAGE, **kw)

        def log_message(self, *a):
            pass

    httpd = socketserver.TCPServer(('127.0.0.1', 0), Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        page = browser.new_page(viewport={'width': 1280, 'height': 720})
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{port}/nested/game/index.html?sdk=off&qa=1')
        page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
        page.click('#btn-launch-title')
        page.wait_for_timeout(600)
        st = page.evaluate('window.__OT.getState()')
        print('mode', st['mode'], 'target', st['target'] is not None)
        print('errors', errs[:5])
        browser.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
