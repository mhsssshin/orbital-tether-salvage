import os
import sys, os, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve
from playwright.sync_api import sync_playwright
httpd, port = serve()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
    pg = b.new_page(viewport={'width':1920,'height':1080})
    errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
    pg.wait_for_function('window.__OT && window.__OT.getState().ready')
    pg.click('#btn-launch-title'); time.sleep(0.3)
    for name, x, y in [('z1',0,-800),('z2',0,-2200),('z3',0,-3600),('z4',0,-5200)]:
        pg.evaluate(f'window.__OT.qa.teleport({x},{y})'); time.sleep(1.2)
        fps = pg.evaluate("""() => new Promise(res => { let n=0; const t0=performance.now();
          function f(){ n++; if (performance.now()-t0 < 1000) requestAnimationFrame(f); else res(n); }
          requestAnimationFrame(f); })""")
        st = pg.evaluate('window.__OT.getState()')
        print(name, 'fps', fps, 'active', st['world']['active'])
        pg.screenshot(path=f'tests/artifacts/dense-{name}.png')
    print('errors', errs[:3])
    b.close()
httpd.shutdown()
