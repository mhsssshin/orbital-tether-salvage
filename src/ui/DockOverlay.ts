/**
 * DockOverlay — every piece of DOM UI: HUD, title, dock, pause, ad modals,
 * mobile controls. Kept out of the canvas so text stays crisp at 821×462 and
 * the QA layout checks can measure real boxes.
 */

import type { Engine } from '../core/Engine';
import type { I18n } from '../game/data/locales';
import { UPGRADES, type UpgradeId } from '../game/data/upgrades';
import { ZONES, zoneAt } from '../game/data/zones';
import type { AdType } from '../sdk/CrazyGamesAdapter';

const AD_ICON = '<svg class="ad-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9l6 3-6 3z" fill="currentColor"/></svg>';

const SVG = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_SOUND = SVG('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>');
const ICON_MUTE = SVG('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/>');
const ICON_PAUSE = SVG('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>');
const UPGRADE_ICONS: Record<string, string> = {
  thrusters: SVG('<path d="M12 2l4 7v6l-4 3-4-3V9z" fill="currentColor" fill-opacity=".25"/><path d="M12 2l4 7v6l-4 3-4-3V9z"/><path d="M10 19l2 3 2-3"/>'),
  winch: SVG('<circle cx="8" cy="12" r="5"/><circle cx="8" cy="12" r="1.5" fill="currentColor"/><path d="M13 12h5l3-3M18 12l3 3"/>'),
  multitether: SVG('<circle cx="5" cy="12" r="2.5" fill="currentColor"/><path d="M7 11l12-6M7.5 12h12.5M7 13l12 6"/><circle cx="20" cy="5" r="1.5"/><circle cx="21" cy="12" r="1.5"/><circle cx="20" cy="19" r="1.5"/>'),
  fuel: SVG('<rect x="6" y="4" width="12" height="17" rx="2" fill="currentColor" fill-opacity=".2"/><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 2h6M13 8l-3 5h4l-3 5"/>'),
  hull: SVG('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="currentColor" fill-opacity=".2"/><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M9 12l2 2 4-4"/>'),
  scanner: SVG('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/><circle cx="16" cy="9" r="1.2" fill="currentColor"/>'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

export class DockOverlay {
  root: HTMLElement;
  private engine: Engine;
  private i18n: I18n;
  private touch: boolean;

  hudLeft!: HTMLElement;
  hudRight!: HTMLElement;
  fuelFill!: HTMLElement;
  fuelVal!: HTMLElement;
  hullFill!: HTMLElement;
  hullVal!: HTMLElement;
  towVal!: HTMLElement;
  creditsVal!: HTMLElement;
  zoneTag!: HTMLElement;
  guide!: HTMLElement;
  dockPrompt!: HTMLElement;
  radarCanvas!: HTMLCanvasElement;
  radarWrap!: HTMLElement;
  titleScreen!: HTMLElement;
  dockScreen!: HTMLElement;
  pauseScreen!: HTMLElement;
  modal!: HTMLElement;
  modalCard!: HTMLElement;
  adOverlay!: HTMLElement;
  adLabel!: HTMLElement;
  toastEl!: HTMLElement;
  joystick!: HTMLElement;
  mobileButtons!: HTMLElement;
  muteBtn!: HTMLButtonElement;
  pauseBtn!: HTMLButtonElement;
  upgradeGrid!: HTMLElement;
  dockCredits!: HTMLElement;
  overdriveBox!: HTMLElement;
  statStrip!: HTMLElement;

  private lastHud = { fuel: -1, hull: -1, tow: -1, credits: -1, zone: -1, guide: '', dock: false };
  private radarCtx: CanvasRenderingContext2D | null = null;
  private toastTimer = 0;

  constructor(root: HTMLElement, engine: Engine, i18n: I18n, touch: boolean) {
    this.root = root;
    this.engine = engine;
    this.i18n = i18n;
    this.touch = touch;
    this.build();
  }

  private t(key: string, vars?: Record<string, string | number>): string {
    return this.i18n.t(key, vars);
  }

  private build(): void {
    const t = this.t.bind(this);
    this.root.innerHTML = '';
    this.root.classList.toggle('touch', this.touch);

    // ---------------- HUD ----------------
    const hud = el('div', 'hud');
    hud.innerHTML = `
      <div class="hud-left" id="hud-left">
        <div class="meter" id="fuel-meter">
          <div class="meter-head">
            <span class="label">${t('fuel')}</span>
            <span class="num" id="fuel-val">60s</span>
          </div>
          <div class="bar"><i id="fuel-fill" style="width:100%"></i></div>
        </div>
        <div class="meter" id="hull-meter">
          <div class="meter-head">
            <span class="label">${t('hull')}</span>
            <span class="num" id="hull-val">100</span>
          </div>
          <div class="bar"><i id="hull-fill" class="hull" style="width:100%"></i></div>
        </div>
        <div class="tow" id="tow-val">${t('towing')}: 0 ${t('gan')}</div>
        <div class="contracts" id="contracts"></div>
      </div>
      <div class="hud-right" id="hud-right">
        <div class="credits">
          <span class="label">${t('credits')}</span>
          <span class="num" id="credits-val">0</span>
        </div>
        <button class="icon-btn" id="btn-mute" aria-label="Sound">${ICON_SOUND}</button>
        <button class="icon-btn" id="btn-pause" aria-label="Pause">${ICON_PAUSE}</button>
      </div>
    `;
    this.root.appendChild(hud);

    this.zoneTag = el('div', 'zone-tag', '');
    this.zoneTag.id = 'zone-tag';
    this.root.appendChild(this.zoneTag);

    this.guide = el('div', 'guide hidden', '');
    this.guide.id = 'guide';
    this.root.appendChild(this.guide);

    this.dockPrompt = el('div', 'dock-prompt hidden');
    this.dockPrompt.id = 'dock-prompt';
    const dockBtn = el('button', 'btn primary', `${t('dock_prompt')}`);
    dockBtn.id = 'btn-dock';
    dockBtn.addEventListener('click', () => this.engine.dockNow());
    this.dockPrompt.appendChild(dockBtn);
    this.root.appendChild(this.dockPrompt);

    // ---------------- bottom right (radar + mobile buttons) ----------------
    const bottomRight = el('div', 'bottom-right');
    bottomRight.id = 'bottom-right';
    this.radarWrap = el('div', 'radar-wrap');
    this.radarWrap.id = 'radar-wrap';
    this.radarCanvas = el('canvas', 'radar-canvas');
    this.radarCanvas.id = 'radar';
    this.radarCanvas.width = 160;
    this.radarCanvas.height = 160;
    this.radarWrap.appendChild(this.radarCanvas);
    bottomRight.appendChild(this.radarWrap);

    this.mobileButtons = el('div', 'mobile-buttons' + (this.touch ? '' : ' hidden'));
    this.mobileButtons.id = 'mobile-buttons';
    this.mobileButtons.innerHTML = `
      <button class="m-btn small" id="btn-release-all">${t('release_all')}</button>
      <div class="m-row">
        <button class="m-btn boost" id="btn-boost">${t('boost')}</button>
        <button class="m-btn big" id="btn-tether">${t('tether')}</button>
      </div>
    `;
    bottomRight.appendChild(this.mobileButtons);
    this.root.appendChild(bottomRight);

    // joystick
    this.joystick = el('div', 'joystick' + (this.touch ? '' : ' hidden'));
    this.joystick.id = 'joystick';
    this.joystick.innerHTML = '<div class="stick-base"><div class="stick-knob" id="stick-knob"></div></div>';
    this.root.appendChild(this.joystick);

    this.radarCtx = this.radarCanvas.getContext('2d');

    // ---------------- title ----------------
    this.titleScreen = el('div', 'screen title-screen');
    this.titleScreen.id = 'title-screen';
    this.titleScreen.innerHTML = `
      <div class="title-inner">
        <div class="title-kicker">${t('subtitle')}</div>
        <h1 class="title-main">${t('title')}</h1>
        <p class="title-tag">${t('tagline')}</p>
        <button class="btn primary launch-btn" id="btn-launch-title">${t('launch')}</button>
        <div class="title-hints">
          <span>${t('how_move')}</span>
          <span>${t('how_tether')}</span>
          <span>${t('how_release')}</span>
          <span>${t('how_boost')}</span>
          <span>${t('how_release_all')}</span>
          <span>${t('how_pause')}</span>
        </div>
        <div class="title-meta" id="title-meta"></div>
      </div>
    `;
    this.root.appendChild(this.titleScreen);

    // ---------------- dock ----------------
    this.dockScreen = el('div', 'screen dock-screen hidden');
    this.dockScreen.id = 'dock-screen';
    this.dockScreen.innerHTML = `
      <div class="dock-panel">
        <header class="dock-head">
          <div>
            <h2>${t('dock_title')}</h2>
            <p class="sub">${t('dock_sub')}</p>
          </div>
          <div class="dock-credits"><span class="label">${t('credits')}</span><b id="dock-credits">0</b></div>
        </header>
        <div class="upgrade-grid" id="upgrade-grid"></div>
        <div class="overdrive" id="overdrive-box">
          <div class="ov-text">
            <b>${t('overdrive')}</b>
            <p>${t('overdrive_desc')}</p>
          </div>
          <div class="ov-actions">
            <button class="btn ad-btn" id="ov-ad">${AD_ICON}<span class="ad-tag">AD</span> ${t('ad_watch')}</button>
            <button class="btn" id="ov-buy">${t('overdrive_buy')}</button>
          </div>
        </div>
        <footer class="dock-foot">
          <div class="stat-strip" id="stat-strip"></div>
          <button class="btn primary big" id="btn-launch-sortie">${t('launch_sortie')}</button>
        </footer>
      </div>
    `;
    this.root.appendChild(this.dockScreen);

    // ---------------- pause ----------------
    this.pauseScreen = el('div', 'screen pause-screen hidden');
    this.pauseScreen.id = 'pause-screen';
    this.pauseScreen.innerHTML = `
      <div class="pause-card">
        <h2>${t('paused')}</h2>
        <div class="pause-hints">
          <span>${t('how_move')}</span>
          <span>${t('how_tether')}</span>
          <span>${t('how_release')}</span>
          <span>${t('how_boost')}</span>
          <span>${t('how_release_all')}</span>
        </div>
        <div class="pause-actions">
          <button class="btn primary" id="btn-resume">${t('resume')}</button>
          <button class="btn" id="btn-mute-pause">${t('sound_on')}</button>
        </div>
      </div>
    `;
    this.root.appendChild(this.pauseScreen);

    // ---------------- modal + ad + toast ----------------
    this.modal = el('div', 'screen modal-screen hidden');
    this.modal.id = 'modal';
    this.modalCard = el('div', 'modal-card');
    this.modalCard.id = 'modal-card';
    this.modal.appendChild(this.modalCard);
    this.root.appendChild(this.modal);

    this.adOverlay = el('div', 'ad-overlay hidden');
    this.adOverlay.id = 'ad-overlay';
    this.adOverlay.innerHTML = `
      <div class="ad-box">
        <div class="ad-spin"></div>
        <div class="ad-label" id="ad-label">${t('ad_loading')}</div>
      </div>
    `;
    this.root.appendChild(this.adOverlay);

    this.toastEl = el('div', 'toast hidden');
    this.toastEl.id = 'toast';
    this.root.appendChild(this.toastEl);

    // cache refs
    this.fuelFill = this.root.querySelector('#fuel-fill') as HTMLElement;
    this.fuelVal = this.root.querySelector('#fuel-val') as HTMLElement;
    this.hullFill = this.root.querySelector('#hull-fill') as HTMLElement;
    this.hullVal = this.root.querySelector('#hull-val') as HTMLElement;
    this.towVal = this.root.querySelector('#tow-val') as HTMLElement;
    this.creditsVal = this.root.querySelector('#credits-val') as HTMLElement;
    this.upgradeGrid = this.root.querySelector('#upgrade-grid') as HTMLElement;
    this.dockCredits = this.root.querySelector('#dock-credits') as HTMLElement;
    this.overdriveBox = this.root.querySelector('#overdrive-box') as HTMLElement;
    this.statStrip = this.root.querySelector('#stat-strip') as HTMLElement;
    this.muteBtn = this.root.querySelector('#btn-mute') as HTMLButtonElement;
    this.pauseBtn = this.root.querySelector('#btn-pause') as HTMLButtonElement;
    this.adLabel = this.root.querySelector('#ad-label') as HTMLElement;

    this.wire();
  }

  private wire(): void {
    const engine = this.engine;

    (this.root.querySelector('#btn-launch-title') as HTMLButtonElement).addEventListener('click', () => {
      engine.startFromTitle();
    });
    this.muteBtn.addEventListener('click', () => engine.toggleMute());
    this.pauseBtn.addEventListener('click', () => engine.togglePause());
    (this.root.querySelector('#btn-resume') as HTMLButtonElement).addEventListener('click', () =>
      engine.togglePause(),
    );
    (this.root.querySelector('#btn-mute-pause') as HTMLButtonElement).addEventListener('click', () =>
      engine.toggleMute(),
    );
    (this.root.querySelector('#btn-launch-sortie') as HTMLButtonElement).addEventListener('click', () =>
      engine.launchSortie(),
    );
    (this.root.querySelector('#ov-ad') as HTMLButtonElement).addEventListener('click', () =>
      engine.requestOverdriveAd(),
    );
    (this.root.querySelector('#ov-buy') as HTMLButtonElement).addEventListener('click', () =>
      engine.buyOverdrive(),
    );

    // mobile controls
    const tetherBtn = this.root.querySelector('#btn-tether') as HTMLButtonElement;
    tetherBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      engine.audio.ensure();
      engine.input.setTetherButton(true);
    });
    const endTether = (e: Event) => {
      e.preventDefault();
      engine.input.setTetherButton(false);
    };
    tetherBtn.addEventListener('pointerup', endTether);
    tetherBtn.addEventListener('pointercancel', endTether);
    tetherBtn.addEventListener('pointerleave', endTether);

    const boostBtn = this.root.querySelector('#btn-boost') as HTMLButtonElement;
    boostBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      engine.setMobileBoost(true);
    });
    const endBoost = (e: Event) => {
      e.preventDefault();
      engine.setMobileBoost(false);
    };
    boostBtn.addEventListener('pointerup', endBoost);
    boostBtn.addEventListener('pointercancel', endBoost);
    boostBtn.addEventListener('pointerleave', endBoost);

    (this.root.querySelector('#btn-release-all') as HTMLButtonElement).addEventListener('click', () => {
      engine.input.triggerReleaseAll();
    });

    // floating joystick
    const base = this.joystick.querySelector('.stick-base') as HTMLElement;
    const knob = this.joystick.querySelector('#stick-knob') as HTMLElement;
    let activeId: number | null = null;
    const setKnob = (dx: number, dy: number) => {
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const move = (e: PointerEvent) => {
      if (activeId !== e.pointerId) return;
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const max = rect.width * 0.34;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      setKnob(dx, dy);
      engine.input.setJoystick(dx / max, dy / max);
    };
    const up = (e: PointerEvent) => {
      if (activeId !== e.pointerId) return;
      activeId = null;
      setKnob(0, 0);
      engine.input.setJoystick(0, 0);
    };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      engine.audio.ensure();
      move(e);
    });
    base.addEventListener('pointermove', move);
    base.addEventListener('pointerup', up);
    base.addEventListener('pointercancel', up);
  }

  // ------------------------------------------------------------ screens

  setTouchLayout(touch: boolean): void {
    this.touch = touch;
    this.root.classList.toggle('touch', touch);
    this.mobileButtons.classList.toggle('hidden', !touch);
    this.joystick.classList.toggle('hidden', !touch);
  }

  showTitle(): void {
    this.titleScreen.classList.remove('hidden');
    this.dockScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.modal.classList.add('hidden');
    this.dockPrompt.classList.add('hidden');
    const meta = this.root.querySelector('#title-meta') as HTMLElement;
    const s = this.engine.save.data;
    meta.textContent = `${this.t('best_payout')}: ${s.bestPayout} ${this.t('gan')} · ${this.t('sorties')}: ${s.totalSorties}`;
    this.root.classList.add('title-mode');
  }

  hideTitle(): void {
    this.titleScreen.classList.add('hidden');
    this.root.classList.remove('title-mode');
  }

  showDock(): void {
    this.dockScreen.classList.remove('hidden');
    this.pauseScreen.classList.add('hidden');
    this.modal.classList.add('hidden');
    this.root.classList.add('dock-mode');
    this.renderDock();
  }

  hideDock(): void {
    this.dockScreen.classList.add('hidden');
    this.root.classList.remove('dock-mode');
  }

  showPause(): void {
    this.pauseScreen.classList.remove('hidden');
    const btn = this.root.querySelector('#btn-mute-pause') as HTMLButtonElement;
    btn.textContent = this.engine.audio.isMuted ? this.t('sound_off') : this.t('sound_on');
  }

  hidePause(): void {
    this.pauseScreen.classList.add('hidden');
  }

  isModalOpen(): boolean {
    return !this.modal.classList.contains('hidden');
  }

  openModal(html: string, wire: (card: HTMLElement) => void): void {
    this.modalCard.innerHTML = html;
    this.modalCard.className = 'modal-card';
    this.modal.classList.remove('hidden');
    wire(this.modalCard);
  }

  closeModal(): void {
    this.modal.classList.add('hidden');
    this.modalCard.innerHTML = '';
  }

  showAd(show: boolean, label?: string): void {
    this.adOverlay.classList.toggle('hidden', !show);
    if (label) this.adLabel.textContent = label;
  }

  toast(text: string, ms = 2200): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.add('hidden'), ms);
  }

  setMutedIcon(muted: boolean): void {
    this.muteBtn.innerHTML = muted ? ICON_MUTE : ICON_SOUND;
    this.muteBtn.classList.toggle('off', muted);
  }

  // ------------------------------------------------------------ dock

  renderDock(): void {
    const engine = this.engine;
    const save = engine.save.data;
    this.dockCredits.textContent = String(save.credits);
    this.upgradeGrid.innerHTML = '';

    for (const u of UPGRADES) {
      const level = save.upgrades[u.id as UpgradeId] ?? 0;
      const maxed = level >= u.maxLevel;
      const cost = maxed ? 0 : u.cost(level);
      const affordable = !maxed && save.credits >= cost;
      const card = el('div', 'upg');
      card.dataset.id = u.id;
      card.innerHTML = `
        <div class="upg-icon">${UPGRADE_ICONS[u.id] ?? u.icon}</div>
        <div class="upg-body">
          <div class="upg-name">${u.name}<span class="lvl">Lv ${level} / ${u.maxLevel}</span></div>
          <div class="upg-effect">${u.effect(level)}</div>
          <div class="pips">${Array.from({ length: u.maxLevel })
            .map((_, i) => `<i class="${i < level ? 'on' : ''}"></i>`)
            .join('')}</div>
        </div>
        <button class="btn buy ${affordable ? 'afford' : ''}" ${maxed ? 'disabled' : ''} data-upgrade="${u.id}">
          ${maxed ? this.t('maxed') : `${this.t('buy')} ${cost} ${this.t('gan')}`}
        </button>
      `;
      this.upgradeGrid.appendChild(card);
      const btn = card.querySelector('button.buy') as HTMLButtonElement;
      btn.addEventListener('click', () => engine.buyUpgrade(u.id as UpgradeId));
    }

    const ovAd = this.root.querySelector('#ov-ad') as HTMLButtonElement;
    const ovBuy = this.root.querySelector('#ov-buy') as HTMLButtonElement;
    if (engine.overdriveArmed) {
      ovAd.disabled = true;
      ovBuy.disabled = true;
      ovAd.innerHTML = `${AD_ICON}<span class="ad-tag">AD</span> ${this.t('overdrive_active')}`;
      ovBuy.textContent = this.t('overdrive_active');
    } else {
      ovAd.disabled = !engine.adsAvailable;
      ovAd.classList.toggle('unavailable', !engine.adsAvailable);
      ovAd.innerHTML = `${AD_ICON}<span class="ad-tag">AD</span> ${
        engine.adsAvailable ? this.t('ad_watch') : this.t('ad_unavailable')
      }`;
      ovBuy.disabled = save.credits < 150;
      ovBuy.textContent = this.t('overdrive_buy');
    }

    this.statStrip.innerHTML = `
      <span>${this.t('best_payout')} <b>${save.bestPayout}</b></span>
      <span>${this.t('sorties')} <b>${save.totalSorties}</b></span>
      <span>${this.t('salvaged')} <b>${save.totalSalvaged}</b></span>
      <span>${this.t('zone')} <b>${save.bestZone}</b></span>
    `;
  }

  renderContracts(): void {
    const box = this.root.querySelector('#contracts') as HTMLElement | null;
    if (!box) return;
    const ko = this.i18n.locale === 'ko';
    const list = this.engine.contracts;
    if (!list.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML =
      `<div class="ct-head">${this.t('contracts')}</div>` +
      list
        .map((c) => {
          const text = (ko ? c.def.ko : c.def.en).replace('{n}', String(c.target));
          const prog = c.def.stat === 'zone' || c.def.stat === 'combo' || c.def.stat === 'payout' ? '' : ` ${c.progress}/${c.target}`;
          return `<div class="ct ${c.done ? 'done' : ''}"><i></i><span>${text}${c.done ? '' : prog}</span><b>+${c.reward}</b></div>`;
        })
        .join('');
  }

  flashUpgrade(id: string): void {
    const card = this.upgradeGrid.querySelector(`.upg[data-id="${id}"]`) as HTMLElement | null;
    if (!card) return;
    card.classList.remove('bought');
    void card.offsetWidth;
    card.classList.add('bought');
  }

  zoneBanner(index: number): void {
    const z = ZONES[index - 1];
    if (!z) return;
    this.root.querySelectorAll('.zone-banner').forEach((n) => n.remove());
    const b = el('div', 'zone-banner');
    b.innerHTML = `
      <div class="zb-kicker">${this.t('zone')} ${z.index}</div>
      <div class="zb-name" style="color:${z.color}">${z.name.toUpperCase()}</div>
      <div class="zb-mult" style="background:${z.color}">${z.mult}× ${this.t('gan')}</div>
    `;
    this.root.appendChild(b);
    window.setTimeout(() => b.remove(), 2900);
  }

  // ------------------------------------------------------------ HUD

  updateHud(): void {
    const e = this.engine;
    const fuelPct = Math.max(0, Math.min(1, e.fuel / e.maxFuel));
    const fuelLow = e.fuel <= 15;
    const hullPct = Math.max(0, Math.min(1, e.hull / e.maxHull));
    const fuelShown = Math.ceil(Math.max(0, e.fuel));
    const hullShown = Math.ceil(Math.max(0, e.hull));

    if (fuelShown !== this.lastHud.fuel) {
      this.lastHud.fuel = fuelShown;
      this.fuelVal.textContent = `${fuelShown}s`;
    }
    this.fuelFill.style.width = `${fuelPct * 100}%`;
    this.fuelFill.classList.toggle('low', fuelLow);
    const fuelMeter = this.root.querySelector('#fuel-meter') as HTMLElement;
    fuelMeter.classList.toggle('warn', fuelLow);

    if (hullShown !== this.lastHud.hull) {
      this.lastHud.hull = hullShown;
      this.hullVal.textContent = String(hullShown);
    }
    this.hullFill.style.width = `${hullPct * 100}%`;
    this.hullFill.classList.toggle('low', hullPct < 0.3);
    (this.root.querySelector('#hull-meter') as HTMLElement).classList.toggle('warn', hullPct < 0.3);

    const tow = Math.round(e.towingValue);
    if (tow !== this.lastHud.tow) {
      this.lastHud.tow = tow;
      this.towVal.textContent = `${this.t('towing')}: ${tow} ${this.t('gan')}`;
    }

    const credits = Math.floor(e.credits);
    if (credits !== this.lastHud.credits) {
      this.lastHud.credits = credits;
      this.creditsVal.textContent = String(credits);
    }

    const zoneIndex = zoneAt(Math.hypot(e.player.x, e.player.y)).index;
    if (zoneIndex !== this.lastHud.zone) {
      this.lastHud.zone = zoneIndex;
      const z = ZONES[zoneIndex - 1];
      this.zoneTag.textContent = `${this.t('zone')} ${z.index} · ${z.name.toUpperCase()} · ${z.mult}×`;
      this.zoneTag.style.borderColor = z.color;
      this.zoneTag.style.color = z.color;
      this.zoneTag.classList.remove('pulse');
      void this.zoneTag.offsetWidth;
      this.zoneTag.classList.add('pulse');
    }

    const guideText = e.guideText ?? '';
    if (guideText !== this.lastHud.guide) {
      this.lastHud.guide = guideText;
      this.guide.textContent = guideText;
      this.guide.classList.toggle('hidden', !guideText);
    }

    const dock = e.dockPromptVisible;
    if (dock !== this.lastHud.dock) {
      this.lastHud.dock = dock;
      this.dockPrompt.classList.toggle('hidden', !dock);
    }
  }

  updateRadar(): void {
    if (!this.radarCtx) return;
    const size = Math.max(96, Math.round(this.radarCanvas.clientWidth || 140));
    if (this.radarCanvas.width !== size * Math.min(2, window.devicePixelRatio || 1)) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.radarCanvas.width = Math.round(size * dpr);
      this.radarCanvas.height = Math.round(size * dpr);
      this.radarCanvas.style.height = `${size}px`;
    }
    const dpr = this.radarCanvas.width / size;
    this.radarCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.engine.renderer.drawRadar(this.radarCtx, this.engine, size);
  }

  // ------------------------------------------------------------ modals

  payoutModal(payout: number, adsAvailable: boolean, onClaim: (double: boolean) => void): void {
    const gan = this.t('gan');
    const html = `
      <div class="modal-tag">${this.t('stats')}</div>
      <h2>${this.t('payout_title')}</h2>
      <p class="sub">${this.t('payout_sub')}</p>
      <div class="amount">+${payout} <span>${gan}</span></div>
      <div class="modal-actions">
        <button class="btn ad-btn equal" id="btn-claim-2x" ${adsAvailable ? '' : 'disabled'}>
          ${AD_ICON}<span class="ad-tag">AD</span> ${this.t('claim_2x')}
          <small>+${payout} ${gan}</small>
        </button>
        <button class="btn equal" id="btn-claim-1x">${this.t('claim_1x')}</button>
      </div>
      ${adsAvailable ? '' : `<p class="ad-note">${this.t('adblock_note')}</p>`}
    `;
    this.openModal(html, (card) => {
      (card.querySelector('#btn-claim-1x') as HTMLButtonElement).addEventListener('click', () => onClaim(false));
      const btn2 = card.querySelector('#btn-claim-2x') as HTMLButtonElement;
      if (adsAvailable) btn2.addEventListener('click', () => onClaim(true));
    });
  }

  emergencyModal(
    heldValue: number,
    fee: number,
    canPay: boolean,
    adsAvailable: boolean,
    onChoice: (choice: 'ad' | 'pay' | 'abandon') => void,
  ): void {
    const gan = this.t('gan');
    const html = `
      <div class="modal-tag danger">${this.t('emergency_title')}</div>
      <h2>${this.t('emergency_sub')}</h2>
      <div class="amount small">${this.t('towing')}: ${heldValue} ${gan}</div>
      <div class="modal-actions vertical">
        <button class="btn ad-btn equal" id="btn-tow-ad" ${adsAvailable ? '' : 'disabled'}>
          ${AD_ICON}<span class="ad-tag">AD</span> ${this.t('emergency_tow')}
          <small>${this.t('emergency_tow_desc')}</small>
        </button>
        <button class="btn equal" id="btn-tow-pay" ${canPay ? '' : 'disabled'}>
          ${this.t('pay_fee')} ${fee} ${gan}
        </button>
        <button class="btn equal" id="btn-tow-abandon">${this.t('abandon_cargo')}</button>
      </div>
      ${adsAvailable ? '' : `<p class="ad-note">${this.t('adblock_note')}</p>`}
    `;
    this.openModal(html, (card) => {
      const ad = card.querySelector('#btn-tow-ad') as HTMLButtonElement;
      if (adsAvailable) ad.addEventListener('click', () => onChoice('ad'));
      const pay = card.querySelector('#btn-tow-pay') as HTMLButtonElement;
      if (canPay) pay.addEventListener('click', () => onChoice('pay'));
      (card.querySelector('#btn-tow-abandon') as HTMLButtonElement).addEventListener('click', () =>
        onChoice('abandon'),
      );
    });
  }

  failureModal(reason: string, onReturn: () => void): void {
    const html = `
      <div class="modal-tag danger">${this.t('cargo_lost')}</div>
      <h2>${reason}</h2>
      <div class="modal-actions">
        <button class="btn primary equal" id="btn-fail-return">${this.t('return_dock')}</button>
      </div>
    `;
    this.openModal(html, (card) => {
      (card.querySelector('#btn-fail-return') as HTMLButtonElement).addEventListener('click', onReturn);
    });
  }
}

export type { AdType };
