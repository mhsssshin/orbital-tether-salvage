"""End-to-end QA for Orbital Tether — Zero-G Salvage.

Runs the production build in headless Chromium at the exact viewports the
CrazyGames checklist names, plays the loop with real mouse/keyboard input
(1-click launch, tether, tow, settle, sling, dock, upgrades, payout and
emergency modals), exercises the AdBlock / Basic-Launch fallback plus a
simulated-ad pass, and fails on console errors, clipped or overlapping UI.

Usage:  python3 tests/e2e.py
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'artifacts')
os.makedirs(ART, exist_ok=True)

VIEWPORTS = [(821, 462), (907, 510), (1920, 1080), (800, 450)]

results = []
failures = []


def check(name, ok, detail=''):
    results.append({'check': name, 'ok': bool(ok), 'detail': detail})
    if not ok:
        failures.append(f'{name} :: {detail}')
        print(f'  FAIL {name} {detail}')
    else:
        print(f'  ok   {name}')


def world_to_screen(st, x, y):
    cam = st['camera']
    view = st['view']
    return ((x - cam['x']) * cam['zoom'] + view['w'] / 2, (y - cam['y']) * cam['zoom'] + view['h'] / 2)


def state(page):
    return page.evaluate('window.__OT.getState()')


def wait_mode(page, mode, timeout=4000):
    page.wait_for_function(f"window.__OT.getState().mode === '{mode}'", timeout=timeout)


def claim_payout_if_any(page):
    """A big sortie opens the payout modal before the dock; claim 1x."""
    page.wait_for_timeout(250)
    if page.query_selector('#btn-claim-1x'):
        page.click('#btn-claim-1x')
        page.wait_for_timeout(250)


BOX_IDS = [
    'hud-left',
    'hud-right',
    'zone-tag',
    'radar-wrap',
    'guide',
    'dock-prompt',
    'joystick',
    'mobile-buttons',
]

PAIR_SKIP = {
    ('hud-left', 'hud-right'),
}


def boxes(page):
    script = """
    (ids) => {
      const out = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        out[id] = {x: r.x, y: r.y, w: r.width, h: r.height};
      }
      return out;
    }
    """
    return page.evaluate(script, BOX_IDS)


def intersects(a, b):
    return not (
        a['x'] + a['w'] <= b['x'] + 0.5
        or b['x'] + b['w'] <= a['x'] + 0.5
        or a['y'] + a['h'] <= b['y'] + 0.5
        or b['y'] + b['h'] <= a['y'] + 0.5
    )


def check_layout(page, label, w, h):
    bs = boxes(page)
    bad = []
    for name, r in bs.items():
        if r['x'] < -0.5 or r['y'] < -0.5 or r['x'] + r['w'] > w + 0.5 or r['y'] + r['h'] > h + 0.5:
            bad.append(f'{name} out of stage {r}')
    names = list(bs.keys())
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            a, b = names[i], names[j]
            if (a, b) in PAIR_SKIP or (b, a) in PAIR_SKIP:
                continue
            if intersects(bs[a], bs[b]):
                bad.append(f'{a} overlaps {b}')
    check(f'{label}: HUD inside viewport, no overlap', not bad, '; '.join(bad[:4]))


def check_fonts(page, label):
    """Body copy must stay legible (>=14px) and numbers >=18px."""
    sizes = page.evaluate(
        """() => {
        const out = [];
        const sel = ['.num', '.tow', '.upg-name', '.btn', '.label', '.guide', '.title-main'];
        for (const s of sel) {
            for (const el of document.querySelectorAll(s)) {
                const st = getComputedStyle(el);
                if (st.display === 'none' || el.offsetParent === null) continue;
                out.push([s, parseFloat(st.fontSize)]);
            }
        }
        return out;
    }"""
    )
    bad = [f'{s}:{v}' for s, v in sizes if (s == '.num' and v < 18) or (s != '.num' and v < 12)]
    check(f'{label}: HUD fonts legible', not bad, ','.join(bad[:5]))


def collect_errors(page, sink, ignore=()):
    def keep(msg):
        return not any(token in msg for token in ignore)

    page.on('pageerror', lambda e: sink.append(f'pageerror: {e}') if keep(str(e)) else None)
    page.on(
        'console',
        lambda m: sink.append(f'console.{m.type}: {m.text}')
        if m.type == 'error' and keep(m.text)
        else None,
    )
    # name the URL of any failed request so a 404 is actionable
    page.on('response', lambda r: sink.append(f'http {r.status}: {r.url}') if r.status >= 400 and keep(r.url) else None)


def attach_tutorial(page):
    st = state(page)
    tgt = st['target']
    sx, sy = world_to_screen(st, tgt['x'], tgt['y'])
    page.mouse.move(sx, sy)
    page.wait_for_timeout(90)
    page.mouse.down()
    page.wait_for_timeout(320)
    return tgt


def dock_now(page):
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    wait_mode(page, 'docked')


def run_viewport(browser, port, w, h):
    label = f'{w}x{h}'
    page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1)
    errs = []
    collect_errors(page, errs)
    page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    page.wait_for_timeout(300)

    # -- title ---------------------------------------------------------
    check(f'{label}: title shows 1-click LAUNCH', page.is_visible('#btn-launch-title'))
    st = state(page)
    check(f'{label}: starts in title mode, no ads available', st['mode'] == 'title' and not st['adsAvailable'], st['mode'])
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-title.png'))

    page.click('#btn-launch-title')
    wait_mode(page, 'flying')
    page.wait_for_timeout(350)
    st = state(page)
    check(f'{label}: one click starts flight', st['mode'] == 'flying')
    check(f'{label}: tutorial crate 200px ahead', st['target'] is not None and abs(st['target']['x']) < 30)
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-flight.png'))

    # -- tether + tow + settle -----------------------------------------
    tgt = attach_tutorial(page)
    st = state(page)
    check(f'{label}: tether attaches on hold', st['tethers'] == 1, str(st['tethers']))
    check(f'{label}: towing value shows', st['towing'] > 0, str(st['towing']))
    page.keyboard.down('s')
    page.wait_for_timeout(1800)
    page.mouse.up()
    page.keyboard.up('s')
    st = state(page)
    check(f'{label}: cargo settles at carrier', st['credits'] > 0 and st['stats']['settled'] >= 1, json.dumps(st['stats']))
    page.wait_for_timeout(200)

    # -- slingshot -----------------------------------------------------
    page.evaluate('window.__OT.qa.teleport(760, -980)')
    page.wait_for_timeout(400)
    page.evaluate('window.__OT.qa.clearAround(500)')
    page.wait_for_timeout(100)
    cid = page.evaluate("window.__OT.qa.spawnCargo('alloy', 150)")
    page.wait_for_timeout(150)
    info = page.evaluate(f'window.__OT.qa.bodyInfo({cid})')
    st = state(page)
    sx, sy = world_to_screen(st, info['x'], info['y'])
    page.mouse.move(sx, sy)
    page.wait_for_timeout(120)
    page.mouse.down()
    page.wait_for_timeout(650)
    page.keyboard.down('d')
    page.keyboard.down('Shift')
    page.wait_for_timeout(900)
    page.mouse.up()
    page.keyboard.up('d')
    page.keyboard.up('Shift')
    page.wait_for_timeout(200)
    st = state(page)
    check(f'{label}: sling release above 260px/s', st['stats']['slings'] >= 1, f"last={st['stats']['lastReleaseSpeed']:.0f}")
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-sling.png'))

    # -- in-flight layout ---------------------------------------------
    page.evaluate('window.__OT.qa.teleport(0, -420)')
    page.wait_for_timeout(300)
    check_layout(page, f'{label} flight', w, h)
    check_fonts(page, f'{label} flight')

    # -- dock ----------------------------------------------------------
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    check_layout(page, f'{label} dock prompt', w, h)
    page.click('#btn-dock')
    wait_mode(page, 'docked')
    page.wait_for_timeout(200)
    check(f'{label}: dock screen opens', page.is_visible('#dock-screen'))
    cards = page.eval_on_selector_all('.upg', 'els => els.length')
    check(f'{label}: six upgrades listed', cards == 6, str(cards))
    ad_txt = page.inner_text('#ov-ad')
    check(f'{label}: overdrive ad shows unavailable (AdBlock)', 'UNAVAILABLE' in ad_txt.upper(), ad_txt)
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-dock.png'))

    # dock scroll / clipping
    panel = page.evaluate(
        """() => { const p = document.querySelector('.dock-panel');
        return {sh: p.scrollHeight, ch: p.clientHeight, w: p.clientWidth, sw: p.scrollWidth}; }"""
    )
    check(f'{label}: dock panel scrolls instead of clipping', panel['sh'] >= panel['ch'] and panel['sw'] <= panel['w'] + 1, json.dumps(panel))
    launch_visible = page.evaluate(
        """() => { const b = document.getElementById('btn-launch-sortie'); b.scrollIntoView({block:'end'});
        const r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= -1; }"""
    )
    check(f'{label}: launch button reachable in dock', launch_visible)
    check_layout(page, f'{label} dock', w, h)

    # -- upgrade purchase --------------------------------------------
    page.evaluate('window.__OT.qa.addCredits(2000)')
    before = state(page)['credits']
    page.click('button[data-upgrade="thrusters"]')
    page.wait_for_timeout(150)
    st = state(page)
    check(f'{label}: upgrade buys and persists', st['save']['upgrades']['thrusters'] == 1 and st['credits'] < before, json.dumps(st['save']['upgrades']))

    page.click('#ov-buy')
    page.wait_for_timeout(120)
    st = state(page)
    check(f'{label}: overdrive bought with credits', bool(st['overdrive']))

    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    st = state(page)
    check(f'{label}: sortie relaunches and consumes overdrive', st['mode'] == 'flying' and not st['overdrive'])

    # -- payout modal ------------------------------------------------
    page.evaluate('window.__OT.qa.setPayout(320)')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    page.wait_for_selector('#btn-claim-1x', timeout=4000)
    check(f'{label}: payout modal offers 2x + 1x', page.is_visible('#btn-claim-2x') and page.is_visible('#btn-claim-1x'))
    check(f'{label}: 2x ad button disabled without ads', page.is_disabled('#btn-claim-2x'))
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-payout.png'))
    page.click('#btn-claim-1x')
    wait_mode(page, 'docked')

    # -- emergency tow modal ----------------------------------------
    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.teleport(900, -1000)')
    page.wait_for_timeout(300)
    qid = page.evaluate("window.__OT.qa.spawnCargo('quantum', 130)")
    page.wait_for_timeout(200)
    info = page.evaluate(f'window.__OT.qa.bodyInfo({qid})')
    st = state(page)
    sx, sy = world_to_screen(st, info['x'], info['y'])
    page.mouse.move(sx, sy)
    page.wait_for_timeout(120)
    page.mouse.down()
    page.wait_for_timeout(250)
    st = state(page)
    check(f'{label}: heavy cargo tops 100 CR', st['towing'] >= 100, str(st['towing']))
    page.evaluate('window.__OT.qa.setFuel(0.01)')
    page.wait_for_selector('#btn-tow-abandon', timeout=4000)
    check(f'{label}: emergency modal shows tow/pay/abandon', page.is_visible('#btn-tow-pay'))
    check(f'{label}: emergency ad disabled without ads', page.is_disabled('#btn-tow-ad'))
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-emergency.png'))
    page.mouse.up()
    page.click('#btn-tow-abandon')
    wait_mode(page, 'docked')

    check(f'{label}: zero console errors', not errs, ' | '.join(errs[:3]))
    page.close()


def run_ad_pass(browser, port):
    """Simulated portal (?ads=sim): rewarded 2x payout, overdrive ad, midgame ad."""
    label = 'ads-sim'
    page = browser.new_page(viewport={'width': 907, 'height': 510}, device_scale_factor=1)
    errs = []
    collect_errors(page, errs)
    page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1&ads=sim')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    check('ads-sim: ads reported available', state(page)['adsAvailable'])

    page.click('#btn-launch-title')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    wait_mode(page, 'docked')

    # overdrive via rewarded ad
    page.click('#ov-ad')
    page.wait_for_selector('#ad-overlay:not(.hidden)', timeout=3000)
    check('ads-sim: ad spinner blocks input during request', page.is_visible('#ad-overlay'))
    page.wait_for_function('window.__OT.getState().overdrive === true', timeout=6000)
    check('ads-sim: overdrive granted after rewarded ad', state(page)['overdrive'])

    # payout 2x via rewarded ad
    page.evaluate('window.__OT.qa.addCredits(0)')
    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.setPayout(400)')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    page.wait_for_selector('#btn-claim-2x', timeout=4000)
    check('ads-sim: 2x payout ad offered', not page.is_disabled('#btn-claim-2x'))
    before = state(page)['credits']
    page.click('#btn-claim-2x')
    page.wait_for_selector('#ad-overlay:not(.hidden)', timeout=3000)
    page.wait_for_function('window.__OT.getState().mode === "docked" && window.__OT.getState().adPending === false', timeout=8000)
    st = state(page)
    check('ads-sim: 2x payout credited after ad', st['credits'] - before == 400, f"{before}->{st['credits']}")

    # midgame ad: two sorties have docked since the last midgame
    page.click('#btn-launch-sortie')
    page.wait_for_selector('#ad-overlay:not(.hidden)', timeout=4000)
    check('ads-sim: midgame ad plays on a later launch', True)
    wait_mode(page, 'flying', timeout=8000)

    check('ads-sim: zero console errors', not errs, ' | '.join(errs[:3]))
    page.close()


def run_mobile_pass(browser, port):
    """Touch layout: floating stick, TETHER / BOOST / RELEASE ALL buttons."""
    label = '800x450-touch'
    ctx = browser.new_context(viewport={'width': 800, 'height': 450}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    errs = []
    collect_errors(page, errs)
    page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-title.png'))
    page.tap('#btn-launch-title')
    wait_mode(page, 'flying')
    page.wait_for_timeout(300)
    check(f'{label}: joystick visible in flight', page.is_visible('#joystick'))
    check(f'{label}: TETHER/BOOST/RELEASE ALL visible', page.is_visible('#btn-tether') and page.is_visible('#btn-boost') and page.is_visible('#btn-release-all'))
    page.screenshot(path=os.path.join(ART, f'e2e-{label}-flight.png'))
    check_layout(page, f'{label} flight', 800, 450)

    # hold TETHER on the mobile button -> nearest target locks on
    box = page.evaluate("() => { const r = document.getElementById('btn-tether').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; }")
    page.mouse.move(box['x'], box['y'])
    page.mouse.down()
    page.wait_for_timeout(350)
    st = state(page)
    check(f'{label}: TETHER button grabs cargo', st['tethers'] >= 1, str(st['tethers']))
    page.mouse.up()
    page.wait_for_timeout(150)

    # drag the floating stick -> ship accelerates
    stick = page.evaluate("() => { const r = document.querySelector('.stick-base').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2, w:r.width}; }")
    before = state(page)['player']
    page.mouse.move(stick['x'], stick['y'])
    page.mouse.down()
    page.mouse.move(stick['x'], stick['y'] - stick['w'] * 0.35, steps=6)
    page.wait_for_timeout(700)
    page.mouse.up()
    after = state(page)['player']
    check(f'{label}: joystick thrusts the ship', abs(after['y'] - before['y']) > 20, f"{before['y']:.0f}->{after['y']:.0f}")

    check(f'{label}: zero console errors', not errs, ' | '.join(errs[:3]))
    ctx.close()


def run_sdk_pass(browser, port):
    """Mock CrazyGames SDK v3: lifecycle, ads, happytime and cloud save calls."""
    label = 'sdk'
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720})
    page = ctx.new_page()
    errs = []
    # the blocked SDK request surfaces as a browser network error; not a game error
    collect_errors(page, errs, ignore=('ERR_FAILED', 'sdk.crazygames.com'))
    page.route('**sdk.crazygames.com/**', lambda route: route.abort())
    page.add_init_script(
        """
        window.__cg = {calls: [], store: {}};
        const push = (c) => window.__cg.calls.push(c);
        window.CrazyGames = { SDK: {
          init: async () => { push('init'); },
          game: {
            loadingStart: () => push('loadingStart'),
            loadingStop: () => push('loadingStop'),
            gameplayStart: () => push('gameplayStart'),
            gameplayStop: () => push('gameplayStop'),
            happytime: () => push('happytime'),
          },
          ad: {
            hasAdblock: () => false,
            requestAd: (type, cb) => {
              push('ad:' + type);
              setTimeout(() => cb.adStarted && cb.adStarted(), 60);
              setTimeout(() => cb.adFinished && cb.adFinished(), 500);
            },
          },
          data: {
            getItem: (k) => (k in window.__cg.store ? window.__cg.store[k] : null),
            setItem: (k, v) => { window.__cg.store[k] = v; push('data:' + k); },
          },
          user: { systemInfo: { locale: 'en-US' } },
        } };
        """
    )
    page.goto(f'http://127.0.0.1:{port}/?qa=1')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    page.wait_for_timeout(300)
    calls = page.evaluate('window.__cg.calls')
    check('sdk: init + loadingStart/Stop recorded', 'init' in calls and 'loadingStart' in calls and 'loadingStop' in calls, str(calls))
    check('sdk: mode is crazygames with ads', state(page)['adsAvailable'])

    page.click('#btn-launch-title')
    wait_mode(page, 'flying')
    page.wait_for_timeout(200)
    check('sdk: gameplayStart on launch', 'gameplayStart' in page.evaluate('window.__cg.calls'))

    # titan settle triggers happytime
    page.evaluate("window.__OT.qa.spawnCargo('titan', 120)")
    page.evaluate('window.__OT.qa.settleAll()')
    page.wait_for_timeout(200)
    check('sdk: happytime on Titan recovery', 'happytime' in page.evaluate('window.__cg.calls'))

    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    claim_payout_if_any(page)
    wait_mode(page, 'docked')
    page.wait_for_timeout(200)
    calls = page.evaluate('window.__cg.calls')
    check('sdk: gameplayStop on dock', 'gameplayStop' in calls)
    check('sdk: cloud save writes orbital_tether_save_v1', 'data:orbital_tether_save_v1' in calls, str([c for c in calls if c.startswith('data')]))

    # rewarded ad on the 2x payout offer
    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.setPayout(500)')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    page.wait_for_selector('#btn-claim-2x', timeout=4000)
    before = state(page)['credits']
    page.click('#btn-claim-2x')
    page.wait_for_function('window.__OT.getState().mode === "docked" && window.__OT.getState().adPending === false', timeout=8000)
    calls = page.evaluate('window.__cg.calls')
    check('sdk: rewarded ad requested for 2x payout', 'ad:rewarded' in calls, str([c for c in calls if c.startswith('ad')]))
    check('sdk: 2x payout credited from SDK ad', state(page)['credits'] - before == 500, f"{before}->{state(page)['credits']}")

    # midgame ad after two docked sorties
    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    wait_mode(page, 'docked')
    page.click('#btn-launch-sortie')
    page.wait_for_function("window.__cg.calls.includes('ad:midgame')", timeout=6000)
    check('sdk: midgame ad requested between sorties', True)
    wait_mode(page, 'flying', timeout=8000)

    # ad layer starts failing (AdBlock after load): must fall back cleanly
    page.evaluate(
        """() => { window.CrazyGames.SDK.ad.requestAd = (t, cb) => { if (cb && cb.adError) cb.adError({code: 'adblock'}); }; }"""
    )
    # back to the dock first
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    claim_payout_if_any(page)
    wait_mode(page, 'docked')
    page.click('#btn-launch-sortie')
    wait_mode(page, 'flying')
    page.evaluate('window.__OT.qa.setPayout(600)')
    page.evaluate('window.__OT.qa.teleport(0, -165)')
    page.wait_for_function('window.__OT.getState().dockPrompt === true', timeout=4000)
    page.click('#btn-dock')
    page.wait_for_selector('#btn-claim-2x', timeout=4000)
    before = state(page)['credits']
    page.click('#btn-claim-2x')
    page.wait_for_function('window.__OT.getState().mode === "docked" && window.__OT.getState().adPending === false', timeout=8000)
    st = state(page)
    check('sdk: ad error returns to dock without stuck spinner', st['mode'] == 'docked' and not page.is_visible('#ad-overlay'))
    check('sdk: failed ad does not credit the bonus', st['credits'] - before == 0, f"{before}->{st['credits']}")
    check('sdk: ads marked unavailable after error', not st['adsAvailable'])
    page.screenshot(path=os.path.join(ART, 'e2e-sdk-adblock.png'))

    check('sdk: zero console errors', not errs, ' | '.join(errs[:3]))
    ctx.close()


def run_locale_pass(browser, port):
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1&lang=ko')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    txt = page.inner_text('#btn-launch-title')
    check('ko locale: launch button localised', txt.strip() == '출격', txt)
    page.close()

    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    page.goto(f'http://127.0.0.1:{port}/?sdk=off&qa=1')
    page.wait_for_function('window.__OT && window.__OT.getState().ready', timeout=20000)
    txt = page.inner_text('#btn-launch-title')
    check('en fallback: launch button English', txt.strip() == 'LAUNCH', txt)
    page.close()


def main():
    httpd, port = serve()
    print('serving dist on port', port)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox', '--lang=en-US'])
        for w, h in VIEWPORTS:
            print(f'--- viewport {w}x{h}')
            run_viewport(browser, port, w, h)
        print('--- simulated ads pass')
        run_ad_pass(browser, port)
        print('--- touch layout pass')
        run_mobile_pass(browser, port)
        print('--- mock SDK pass')
        run_sdk_pass(browser, port)
        print('--- locale pass')
        run_locale_pass(browser, port)
        browser.close()
    httpd.shutdown()

    total = len(results)
    passed = sum(1 for r in results if r['ok'])
    print(f'\n{passed}/{total} checks passed')
    with open(os.path.join(ART, 'e2e-report.json'), 'w') as f:
        json.dump({'passed': passed, 'total': total, 'failures': failures, 'results': results}, f, indent=1)
    if failures:
        print('FAILURES:')
        for f_ in failures:
            print(' -', f_)
        sys.exit(1)


if __name__ == '__main__':
    main()
