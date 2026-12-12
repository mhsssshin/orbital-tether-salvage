"""Capture docs/ screenshots for the README."""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

DOCS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs')


def main():
    os.makedirs(DOCS, exist_ok=True)
    httpd, port = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
        page.wait_for_function('window.__OT && window.__OT.getState().ready')
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(DOCS, 'title.png'))

        page.click('#btn-launch-title')
        page.wait_for_timeout(400)
        st = page.evaluate('window.__OT.getState()')
        tgt = st['target']
        cam, view = st['camera'], st['view']
        sx = (tgt['x'] - cam['x']) * cam['zoom'] + view['w'] / 2
        sy = (tgt['y'] - cam['y']) * cam['zoom'] + view['h'] / 2
        page.mouse.move(sx, sy)
        page.mouse.down()
        page.wait_for_timeout(500)
        page.keyboard.down('a')
        page.wait_for_timeout(450)
        page.screenshot(path=os.path.join(DOCS, 'tether.png'))
        page.keyboard.up('a')
        page.mouse.up()

        # dock shot
        page.evaluate('window.__OT.qa.addCredits(680)')
        page.evaluate('window.__OT.qa.teleport(0, -165)')
        page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
        page.click('#btn-dock')
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(DOCS, 'dock.png'))

        # deep zone action shot
        page.evaluate('window.__OT.qa.setFuel(60)')
        page.evaluate('window.__OT.qa.setHull(100)')
        page.click('#btn-launch-sortie')
        page.wait_for_timeout(300)
        page.evaluate('window.__OT.qa.teleport(300, -3800)')
        page.wait_for_timeout(900)
        st = page.evaluate('window.__OT.getState()')
        tgt = st['target']
        if tgt:
            cam, view = st['camera'], st['view']
            sx = (tgt['x'] - cam['x']) * cam['zoom'] + view['w'] / 2
            sy = (tgt['y'] - cam['y']) * cam['zoom'] + view['h'] / 2
            page.mouse.move(sx, sy)
            page.mouse.down()
            page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(DOCS, 'deep-zone.png'))
        browser.close()
    httpd.shutdown()
    print('saved to', DOCS)


if __name__ == '__main__':
    main()
