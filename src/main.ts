import './style.css';
import { CrazyGamesAdapter } from './sdk/CrazyGamesAdapter';
import { SaveManager } from './core/SaveManager';
import { Engine } from './core/Engine';

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  const root = document.getElementById('ui') as HTMLElement | null;
  if (!canvas || !root) throw new Error('Game shell missing');

  const adapter = new CrazyGamesAdapter();
  await adapter.init();
  adapter.loadingStart();

  const save = new SaveManager(adapter);
  save.load();

  // sprites bake text with the bundled font, so wait for it (max 1.5 s)
  try {
    await Promise.race([
      Promise.all([document.fonts.load('800 16px Oxanium'), document.fonts.load('500 16px Oxanium')]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch {
    /* fall back to system font */
  }

  const engine = new Engine(canvas, adapter, save, root);
  document.documentElement.lang = engine.i18n.htmlLang;
  await engine.init();
  adapter.loadingStop();
}

boot().catch((err) => {
  console.error('[OrbitalTether] boot failed', err);
  const root = document.getElementById('ui');
  if (root) {
    root.innerHTML =
      '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#F59E0B;font:700 18px system-ui;text-align:center;padding:24px">ORBITAL TETHER — failed to start. Please reload the page.</div>';
  }
});
