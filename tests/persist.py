"""Persistence + pause probe."""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    httpd, port = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        ctx = browser.new_context(viewport={'width': 1280, 'height': 720})
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
        page.wait_for_function('window.__OT && window.__OT.getState().ready')
        page.click('#btn-launch-title')
        page.wait_for_timeout(300)
        st = page.evaluate('window.__OT.getState()')
        tgt = st['target']
        cam, view = st['camera'], st['view']
        sx = (tgt['x'] - cam['x']) * cam['zoom'] + view['w'] / 2
        sy = (tgt['y'] - cam['y']) * cam['zoom'] + view['h'] / 2
        page.mouse.move(sx, sy)
        page.mouse.down()
        page.keyboard.down('s')
        page.wait_for_timeout(1800)
        page.mouse.up()
        page.keyboard.up('s')
        credits = page.evaluate('window.__OT.getState().credits')
        print('earned', credits)

        page.click('#btn-pause')
        page.wait_for_timeout(200)
        paused = page.evaluate('window.__OT.getState().mode')
        visible = page.is_visible('#pause-screen')
        print('paused', paused, 'overlay', visible)
        page.screenshot(path='tests/artifacts/pause.png')
        page.click('#btn-resume')
        page.wait_for_timeout(200)
        print('resumed', page.evaluate('window.__OT.getState().mode'))

        page.reload()
        page.wait_for_function('window.__OT && window.__OT.getState().ready')
        page.wait_for_timeout(400)
        st = page.evaluate('window.__OT.getState()')
        print('after reload credits', st['credits'], 'save', st['save']['credits'], 'sorties', st['save']['totalSorties'])
        print('errors', errs[:3])
        browser.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
