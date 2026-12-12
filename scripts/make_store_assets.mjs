// Builds the CrazyGames store assets from the production build (dist/):
//   store_assets/cover_landscape_1920x1080.png, cover_portrait_800x1200.png, cover_square_800x800.png
//   store_assets/preview_landscape_1920x1080.mp4, preview_portrait_1080x1620.mp4
// usage: npm run build && CHROME="<path to chrome>" node scripts/make_store_assets.mjs [covers|landscape|portrait]
// Real gameplay with real mouse/keyboard input; the ?qa=1 hooks only teleport between zones and top up fuel.
import { serveDist, launch, openGame, injectTool, saveCover, useIntro, startVideo, stopVideo, probeVideo, sleep } from './store_lib.mjs';

const only = process.argv[2] || 'all';
const TOOL = {
  canvas: '#game', font: 'Oxanium, sans-serif', fontLoad: '800 64px Oxanium',
  l1: 'ORBITAL TETHER', l2: 'ZERO-G SALVAGE', c1: '#e9fbff', c2: '#ffb020', glow: '#38e1ff',
  tagline: 'GRAPPLE · TOW · SLINGSHOT', tagColor: '#7df9ff', bitrate: 7e6,
};
const SAVE = `if (!sessionStorage.getItem('s')) { localStorage.setItem('orbital_tether_save_v1', JSON.stringify({ version: 1, credits: 400, upgrades: { thrusters: 3, winch: 3, multitether: 0, fuel: 4, hull: 3, scanner: 2 }, bestZone: 3, totalSorties: 4, muted: true })); sessionStorage.setItem('s', '1'); }`;

const { srv, port } = await serveDist();
const browser = await launch();
const URL = `http://127.0.0.1:${port}/?sdk=off&qa=1`;

async function boot() {
  const page = await openGame(browser, URL, { width: 1920, height: 1080 }, SAVE);
  await page.waitForFunction('window.__OT && window.__OT.getState().ready', null, { timeout: 15000 });
  await injectTool(page, TOOL);
  await page.click('#btn-launch-title');
  await page.waitForFunction("window.__OT.getState().mode === 'flying'");
  await page.evaluate(() => window.__OT.qa.cinematic(true));
  await sleep(page, 300);
  return page;
}
const st = (page) => page.evaluate(() => window.__OT.getState());
async function toScreen(page, x, y) {
  const s = await st(page);
  return [(x - s.camera.x) * s.camera.zoom + s.view.w / 2, (y - s.camera.y) * s.camera.zoom + s.view.h / 2];
}
const topUp = (page) => page.evaluate(() => { window.__OT.qa.setFuel(999); window.__OT.qa.setHull(999); });

/** grab a body with the tether (mouse held) */
async function grab(page, id) {
  const b = await page.evaluate((id) => window.__OT.qa.bodyInfo(id), id);
  const [sx, sy] = await toScreen(page, b.x, b.y);
  await page.mouse.move(sx, sy);
  await sleep(page, 60);
  await page.mouse.down();
  await sleep(page, 300);
}
async function hold(page, keys, ms) { for (const k of keys) await page.keyboard.down(k); await sleep(page, ms); for (const k of keys) await page.keyboard.up(k); }

/** fly a lazy circle for ms (keeps the camera moving through the field) */
async function cruise(page, ms) {
  const seq = [['w'], ['w', 'd'], ['d'], ['d', 's'], ['s'], ['s', 'a'], ['a'], ['a', 'w']];
  const t0 = Date.now(); let i = 0;
  while (Date.now() - t0 < ms) { await hold(page, seq[i % seq.length], 260); i++; }
}

async function towScene(page) {
  // zone 2 field: a quantum core on the tether, more salvage scattered around
  const X = 520, Y = -1650;
  await page.evaluate(([X, Y]) => {
    const qa = window.__OT.qa;
    qa.teleport(X, Y); qa.clearAround(420);
    for (const [dx, dy, k] of [[-330, 120, 'vault'], [300, 260, 'cryo'], [380, -60, 'nanites'], [-240, 360, 'alloy'], [120, 520, 'drum']]) {
      qa.teleport(X + dx, Y + dy + 140); qa.spawnCargo(k, 140);
    }
    qa.teleport(X, Y);
  }, [X, Y]);
  await topUp(page);
  await sleep(page, 300);
  const id = await page.evaluate(() => window.__OT.qa.spawnCargo('quantum', 170));
  await sleep(page, 120);
  await grab(page, id);
  await hold(page, ['s'], 900);
  await hold(page, ['s', 'a'], 500);
}

/** scatter salvage around the ship, then render one frame with the ship below the logo and freeze it */
const WIDE = [[-420, -60, 'vault'], [330, 120, 'cryo'], [440, -150, 'nanites'], [-290, 170, 'alloy'], [160, 230, 'drum'], [-170, 60, 'fuel']];
const TIGHT = [[-150, -150, 'vault'], [140, -120, 'cryo'], [-140, 95, 'alloy'], [150, 90, 'drum'], [-30, -250, 'nanites']];
async function keyArt(page, shiftY, spots = WIDE, zoom = 1) {
  await page.evaluate((spots) => {
    const qa = window.__OT.qa, s = window.__OT.getState(), X = s.player.x, Y = s.player.y;
    for (const [dx, dy, k] of spots) {
      qa.teleport(X + dx, Y + dy + 140); qa.spawnCargo(k, 140);
    }
    qa.teleport(X, Y);
  }, spots);
  await sleep(page, 160);
  await page.evaluate(([shiftY, zoom]) => {
    window.__OT.qa.renderShifted(0, shiftY, zoom);
    window.__store.freeze();
  }, [shiftY, zoom]);
}

async function covers() {
  const page = await boot();
  await towScene(page);
  await page.keyboard.down('d');
  await sleep(page, 300);
  await keyArt(page, -150);
  await page.keyboard.up('d');
  await saveCover(page, 'cover_landscape_1920x1080.png', 1920, 1080, { fx: 0.5, fy: 0.55 });
  await page.mouse.up();
  await page.context().close();
  // portrait / square: tighter crop, so a closer camera and salvage packed around the ship
  const p2 = await boot();
  await towScene(p2);
  await p2.keyboard.down('d');
  await sleep(p2, 300);
  await keyArt(p2, -120, TIGHT, 1.35);
  await p2.keyboard.up('d');
  await saveCover(p2, 'cover_portrait_800x1200.png', 800, 1200, { fx: 0.5, fy: 0.5 });
  await saveCover(p2, 'cover_square_800x800.png', 800, 800, { fx: 0.5, fy: 0.55 });
  await p2.mouse.up();
  await p2.context().close();
}

async function video(W, H, name) {
  const page = await boot();
  await useIntro(page, W, H, W > H ? 'cover_landscape_1920x1080.png' : 'cover_portrait_800x1200.png');
  // the launch crate sits ahead of the ship: grab it and haul it back to the carrier
  const s = await st(page);
  await startVideo(page, W, H);
  await sleep(page, 1300);
  await page.evaluate(() => window.__store.caption('GRAPPLE SPACE SALVAGE'));
  if (s.target) await grab(page, s.target.id);
  await hold(page, ['s'], 2300);
  await page.mouse.up();
  await sleep(page, 500);
  // slingshot in zone 2
  await page.evaluate(() => window.__store.caption('TOW IT · SLINGSHOT IT'));
  await towScene(page);
  await page.keyboard.down('d'); await page.keyboard.down('Shift');
  await sleep(page, 800);
  await page.mouse.up();
  await page.keyboard.up('d'); await page.keyboard.up('Shift');
  await sleep(page, 900);
  // hazards: Zone 2 laser turret (fixed spot r=2200, a=-0.4) and the hunter drones that spawn there
  await page.evaluate(() => window.__store.caption('DODGE TURRETS & HUNTER DRONES'));
  await page.evaluate(() => { const r = 1900, a = -0.4; window.__OT.qa.teleport(Math.cos(a) * r, Math.sin(a) * r); });
  await topUp(page);
  await cruise(page, 4200);
  // deep zone
  await page.evaluate(() => window.__store.caption('DIVE DEEPER FOR RICHER LOOT'));
  await page.evaluate(() => window.__OT.qa.teleport(300, -5100));
  await topUp(page);
  await cruise(page, 3600);
  const file = await stopVideo(page, name);
  console.log('  probe', JSON.stringify(await probeVideo(browser, file)));
  await page.context().close();
}

if (only === 'all' || only === 'covers') await covers();
if (only === 'all' || only === 'landscape') await video(1920, 1080, 'preview_landscape_1920x1080.mp4');
if (only === 'all' || only === 'portrait') await video(1080, 1620, 'preview_portrait_1080x1620.mp4');
await browser.close();
srv.close();
