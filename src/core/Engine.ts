/**
 * Engine — fixed-timestep game loop, tether play, extraction loop, dock meta,
 * ad flows and the CrazyGames lifecycle handshake.
 */

import { PhysicsWorld, createBody, FIXED_DT, MAX_FRAME_DT } from '../physics/PhysicsWorld';
import type { Body, Impact } from '../physics/PhysicsWorld';
import { solveTether, releaseTether, SLING_THRESHOLD } from '../physics/TetherConstraint';
import type { Tether } from '../physics/TetherConstraint';
import { CARRIER, Carrier } from '../game/Carrier';
import { HazardSystem, WELL, type HazardHost, type Turret } from '../game/Hazards';
import { WorldGenerator } from '../game/WorldGenerator';
import { CARGO, cargoValue, type CargoId } from '../game/data/cargo';
import { UPGRADES, type UpgradeId, upgradeById } from '../game/data/upgrades';
import { ZONES, zoneAt } from '../game/data/zones';
import type { AdType, CrazyGamesAdapter } from '../sdk/CrazyGamesAdapter';
import type { SaveManager } from './SaveManager';
import { AudioManager } from './AudioManager';
import { InputManager } from './InputManager';
import { I18n } from '../game/data/locales';
import { CONTRACTS, rollContracts, type ActiveContract, type ContractStat } from '../game/data/contracts';
import { WorldRenderer } from '../ui/WorldRenderer';
import { DockOverlay } from '../ui/DockOverlay';

export type GameState = 'loading' | 'title' | 'flying' | 'paused' | 'docked' | 'modal';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: 'spark' | 'smoke' | 'glow' | 'ember' | 'debris';
  grow?: number;
  rot?: number;
}

export interface Shockwave {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const BASE_THRUST = 620;
const BOOST_MULT = 2.15;
const BASE_FUEL = 60;
const BASE_HULL = 100;
const BASE_RANGE = 330;
const BASE_SPRING_K = 82;
const BASE_DAMPING = 10;
const PLAYER_MASS = 1.0;
const CARGO_MASS_DRAG = 0.3;
const SETTLE_COMBO_TIME = 3.4;

export class Engine implements HazardHost {
  canvas: HTMLCanvasElement;
  world = new PhysicsWorld();
  generator: WorldGenerator;
  carrier = new Carrier();
  hazards = new HazardSystem();
  renderer: WorldRenderer;
  input: InputManager;
  audio = new AudioManager();
  i18n: I18n;
  ui: DockOverlay;
  sdk: CrazyGamesAdapter;
  save: SaveManager;

  player: Body;
  carrierBody: Body;
  tethers: Tether[] = [];
  state: GameState = 'loading';
  time = 0;

  credits = 0;
  fuel = BASE_FUEL;
  maxFuel = BASE_FUEL;
  hull = BASE_HULL;
  maxHull = BASE_HULL;
  sortiePayout = 0;
  combo = 0;
  comboTimer = 0;
  emergencyUsed = false;
  payoutOfferUsed = false;
  firstTetherDone = false;
  firstSettleDone = false;
  hasFlown = false;
  guideText: string | null = null;
  dockPromptVisible = false;
  overdriveArmed = false;
  adsAvailable = false;
  sortiesSinceMidgame = 0;
  skipNextMidgame = false;

  camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0 };
  private shakeAmount = 0;
  damageFlash = 0;
  screenFlash = 0;
  private lastZone = 1;
  private settleTimer = 0;
  private hitstop = 0;
  private impactCooldown = 0;
  private acc = 0;
  private lastNow = 0;
  private pendingPress = false;
  private pendingRelease = false;
  private pendingReleaseAll = false;
  private mobileBoost = false;
  private adPending = false;
  private adPlaying = false;
  private tutorialCrate: Body | null = null;
  private lastHullAlarm = 0;

  target: Body | null = null;
  targetCandidates: Body[] = [];
  playerFacing = -Math.PI / 2;
  thrustVisual = 0;
  boostActive = false;

  particles: Particle[] = [];
  shockwaves: Shockwave[] = [];
  popups: Popup[] = [];

  stats = { slings: 0, settled: 0, turretsDown: 0, lastReleaseSpeed: 0, bestCombo: 0 };
  contracts: ActiveContract[] = [];
  private sortieStats: Record<ContractStat, number> = { deliver: 0, deliverCryo: 0, slings: 0, turrets: 0, zone: 1, combo: 0, payout: 0, vaults: 0, drones: 0 };

  /** bump a per-sortie stat and pay out any contract it completes */
  track(stat: ContractStat, value: number, absolute = false): void {
    if (this.state !== 'flying') return;
    const cur = this.sortieStats[stat];
    this.sortieStats[stat] = absolute ? Math.max(cur, value) : cur + value;
    for (const c of this.contracts) {
      if (c.done || c.def.stat !== stat) continue;
      c.progress = Math.min(c.target, this.sortieStats[stat]);
      if (c.progress >= c.target) {
        c.done = true;
        this.credits += c.reward;
        this.sortiePayout += c.reward;
        this.save.data.credits = this.credits;
        this.audio.purchase();
        this.ui.toast(`${this.i18n.t('contract_done')} +${c.reward} ${this.i18n.t('gan')}`);
        this.addPopup(this.player.x, this.player.y - 70, `+${c.reward} ${this.i18n.t('gan')}`, '#4ADE80', 24);
        this.glowPuff(this.player.x, this.player.y, '#4ADE80', 90, 0.5);
      }
    }
    this.ui.renderContracts();
  }

  constructor(
    canvas: HTMLCanvasElement,
    sdk: CrazyGamesAdapter,
    save: SaveManager,
    root: HTMLElement,
  ) {
    this.canvas = canvas;
    this.sdk = sdk;
    this.save = save;
    this.i18n = new I18n(sdk.locale);
    this.generator = new WorldGenerator();
    this.renderer = new WorldRenderer(canvas);
    this.input = new InputManager(canvas);
    this.input.setDeviceType(sdk.deviceType);
    this.adsAvailable = sdk.adsAvailable;

    this.player = createBody({
      kind: 'player',
      x: CARRIER.spawnX,
      y: CARRIER.spawnY,
      r: 16,
      mass: PLAYER_MASS,
      restitution: 0.42,
      damping: 0.22,
      active: false,
    });
    this.world.add(this.player);

    this.carrierBody = createBody({
      kind: 'carrier',
      x: CARRIER.x,
      y: CARRIER.y,
      shape: 'rect',
      hw: CARRIER.hw,
      hh: CARRIER.hh,
      r: Math.hypot(CARRIER.hw, CARRIER.hh),
      isStatic: true,
      restitution: 0.35,
      meta: {},
    });
    this.world.add(this.carrierBody);

    for (const slot of this.generator.slots) this.world.add(slot.body);

    this.placeHazards();

    this.credits = save.data.credits;
    this.audio.setMuted(save.data.muted);
    this.ui = new DockOverlay(root, this, this.i18n, this.input.touchMode);
    this.input.onTouchModeChange = (touch) => this.ui.setTouchLayout(touch);
    this.ui.setMutedIcon(save.data.muted);
    this.maxFuel = this.fuelForUpgrades();
    this.maxHull = this.hullForUpgrades();
    this.fuel = this.maxFuel;
    this.hull = this.maxHull;
  }

  // ------------------------------------------------------------ lifecycle

  private placeHazards(): void {
    const turretSpots: [number, number][] = [
      [2200, -0.4],
      [2520, 1.15],
      [1900, 2.65],
      [3620, 0.9],
      [3840, 2.45],
      [4920, 0.5],
      [5120, 1.6],
      [5000, 2.8],
      [5240, 3.95],
    ];
    for (const [r, a] of turretSpots) {
      this.hazards.addTurret(this.world, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI / 2);
    }
    // shock mine field across the Mag-Storm belt
    for (let i = 0; i < 16; i++) {
      const a = i * 0.47 + 0.2;
      const r = 3180 + (i % 5) * 270;
      this.hazards.addMine(this.world, Math.cos(a) * r, Math.sin(a) * r);
    }
  }

  async init(): Promise<void> {
    this.renderer.resize();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.state = 'title';
    this.ui.showTitle();
    this.ui.root.classList.add('hide-hud');
    this.lastNow = performance.now();
    requestAnimationFrame(this.loop);
    this.exposeDebug();
  }

  private onResize = (): void => {
    this.renderer.resize();
  };

  private onVisibility = (): void => {
    if (document.hidden && this.state === 'flying') this.togglePause();
  };

  private loop = (now: number): void => {
    const dt = Math.min(MAX_FRAME_DT, Math.max(0.001, (now - this.lastNow) / 1000));
    this.lastNow = now;
    try {
      this.update(dt);
      this.render();
    } catch (err) {
      // A single bad frame must not kill the session; log once per second.
      if (this.time % 1 < dt) console.error('[OrbitalTether] frame error', err);
    }
    requestAnimationFrame(this.loop);
  };

  // ------------------------------------------------------------ update

  private update(dt: number): void {
    // global hotkeys
    if (this.input.consumeMute()) this.toggleMute();
    if (this.input.consumePause()) this.togglePause();
    if (this.input.consumeDock() && this.state === 'flying' && this.dockPromptVisible) this.dockNow();

    if (this.input.consumePress()) this.pendingPress = true;
    if (this.input.consumeRelease()) this.pendingRelease = true;
    if (this.input.consumeReleaseAll()) this.pendingReleaseAll = true;

    this.updateParticles(dt);
    this.updateCamera(dt);

    const blocked = this.adPending || this.adPlaying;
    if (!blocked && this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
    }

    if (!blocked) {
      if (this.state === 'flying' || this.state === 'title') {
        this.acc = Math.min(this.acc + dt, MAX_FRAME_DT);
        let steps = 0;
        while (this.acc >= FIXED_DT && steps < 5) {
          if (this.hitstop > 0) {
            this.acc = 0;
            break;
          }
          this.fixedStep(FIXED_DT);
          this.acc -= FIXED_DT;
          steps++;
          if (this.state !== 'flying' && this.state !== 'title') {
            this.acc = 0;
            break;
          }
        }
      } else {
        this.acc = 0;
      }
    }

    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.5);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 2.5);
    if (this.state === 'flying') {
      const lowHull = 1 - this.hull / this.maxHull;
      const lowFuel = this.fuel < 15 ? 1 - this.fuel / 15 : 0;
      const zone = zoneAt(Math.hypot(this.player.x, this.player.y)).index;
      this.audio.setDanger(Math.max(lowHull * 0.8, lowFuel, (zone - 1) / 4));
      if (zone !== this.lastZone) {
        this.track('zone', zone, true);
        if (zone > this.lastZone) {
          this.audio.zoneStinger(zone);
          this.ui.zoneBanner(zone);
        }
        this.lastZone = zone;
      }
    }
    this.shakeAmount *= Math.exp(-dt * 7);
    if (this.shakeAmount < 0.05) this.shakeAmount = 0;
    this.camera.shakeX = (Math.random() - 0.5) * this.shakeAmount;
    this.camera.shakeY = (Math.random() - 0.5) * this.shakeAmount;

    if (this.state === 'flying') this.updateTargets();

    // ambient low-fuel alarm
    if (this.state === 'flying' && this.fuel < 15 && this.time - this.lastHullAlarm > 4) {
      this.lastHullAlarm = this.time;
      this.audio.alarm();
    }
  }

  private fixedStep(dt: number): void {
    this.time += dt;
    this.carrier.update(dt);

    if (this.state === 'title') {
      this.stepTitle(dt);
      return;
    }
    if (this.state !== 'flying') return;

    this.pendingPress = this.consumePress();
    this.pendingRelease = this.consumeRelease();
    this.pendingReleaseAll = this.consumeReleaseAll();

    this.updateFlight(dt);
    this.world.step(dt);
    this.processImpacts();
    this.hazards.update(dt, this);
    this.generator.update(this.player.x, this.player.y, this.time);
    this.updatePickups();
    this.settleNearby();

    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (Math.hypot(this.player.x - CARRIER.spawnX, this.player.y - CARRIER.spawnY) > 45) {
      this.hasFlown = true;
    }
    this.dockPromptVisible =
      this.state === 'flying' && this.hasFlown && this.carrier.inDock(this.player.x, this.player.y);

    // 3-step tether tutorial: HOLD CLICK TO TETHER -> DRAG TO CARRIER -> RELEASE TO SLING
    if (!this.firstSettleDone && this.state === 'flying') {
      if (this.tethers.length > 0) {
        const taut = this.tethers.some((t) => t.tension01 > 0.6);
        const farFromCarrier = Math.hypot(this.player.x, this.player.y) > CARRIER.recoveryRadius + 260;
        this.guideText = this.i18n.t(taut && farFromCarrier ? 'release_sling' : 'drag_carrier');
      } else if (this.firstTetherDone) {
        this.guideText = this.i18n.t('hold_tether');
      }
    }

    if (this.audio.isMuted) this.audio.thrust(0);
    else this.audio.thrust(this.thrustVisual);

    if (this.fuel <= 0) this.beginFailure('no_fuel');
    else if (this.hull <= 0) this.beginFailure('hull_gone');
  }

  private consumePress(): boolean {
    const v = this.pendingPress;
    this.pendingPress = false;
    return v;
  }

  private consumeRelease(): boolean {
    const v = this.pendingRelease;
    this.pendingRelease = false;
    return v;
  }

  private consumeReleaseAll(): boolean {
    const v = this.pendingReleaseAll;
    this.pendingReleaseAll = false;
    return v;
  }

  private stepTitle(dt: number): void {
    this.world.step(dt);
    this.generator.update(this.camera.x, this.camera.y, this.time);
    this.pendingPress = false;
    this.pendingRelease = false;
    this.pendingReleaseAll = false;
    this.player.active = false;
  }

  private updateFlight(dt: number): void {
    const p = this.player;
    p.active = true;
    const axis = this.input.axis;
    const thrusters = this.save.data.upgrades.thrusters;
    const attachedMass = this.tethers.reduce((sum, t) => sum + (t.body.active ? t.body.mass : 0), 0);
    const dragRelief = 1 - Math.min(0.45, thrusters * 0.06);
    const massFactor = 1 + attachedMass * CARGO_MASS_DRAG * dragRelief;
    const thrustAccel = (BASE_THRUST * (1 + thrusters * 0.14)) / massFactor;

    const wantsBoost = (this.input.boostHeld || this.mobileBoost) && this.fuel > 0;
    // Holding boost with no stick input burns forward along the nose, so the
    // single mobile BOOST button is always useful.
    this.boostActive = wantsBoost;
    let ax = 0;
    let ay = 0;
    const axisLen = Math.hypot(axis.x, axis.y);
    if (axisLen > 0.05) {
      ax = axis.x * thrustAccel;
      ay = axis.y * thrustAccel;
      this.playerFacing = rotateToward(this.playerFacing, Math.atan2(axis.y, axis.x), dt * 9);
    } else if (this.boostActive) {
      ax = Math.cos(this.playerFacing) * thrustAccel;
      ay = Math.sin(this.playerFacing) * thrustAccel;
    }

    const boostFactor = this.boostActive ? BOOST_MULT : 1;
    p.vx += ax * boostFactor * dt;
    p.vy += ay * boostFactor * dt;

    const speed = Math.hypot(p.vx, p.vy);
    const maxSpeed = 780;
    if (speed > maxSpeed) {
      p.vx = (p.vx / speed) * maxSpeed;
      p.vy = (p.vy / speed) * maxSpeed;
    }
    if (axisLen > 0.05 || this.boostActive) {
      this.thrustVisual = Math.min(1, this.thrustVisual + dt * 6);
    } else {
      this.thrustVisual = Math.max(0, this.thrustVisual - dt * 4);
    }

    if (axisLen > 0.05) {
      const facingCos = Math.cos(this.playerFacing);
      const facingSin = Math.sin(this.playerFacing);
      const ex = p.x - facingCos * 40;
      const ey = p.y - facingSin * 40;
      if (Math.random() < (this.boostActive ? 0.9 : 0.5)) {
        this.particles.push({
          x: ex,
          y: ey,
          vx: p.vx * 0.3 - facingCos * 120 + (Math.random() - 0.5) * 40,
          vy: p.vy * 0.3 - facingSin * 120 + (Math.random() - 0.5) * 40,
          life: 0.5,
          maxLife: 0.5,
          color: '#fff',
          size: 5 + Math.random() * 4,
          kind: 'smoke',
          grow: 2.2,
        });
      }
      this.particles.push({
        x: ex,
        y: ey,
        vx: p.vx * 0.5 - facingCos * 260 + (Math.random() - 0.5) * 80,
        vy: p.vy * 0.5 - facingSin * 260 + (Math.random() - 0.5) * 80,
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
        color: this.boostActive ? '#FFE08A' : '#FF8A3D',
        size: 6 + Math.random() * 6,
        kind: 'ember',
      });
    }

    // fuel
    const drain = 1 + (this.boostActive ? 1.7 : 0);
    this.fuel = Math.max(0, this.fuel - drain * dt);

    // tethers
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const t = this.tethers[i];
      if (!t.body.active) {
        this.tethers.splice(i, 1);
        continue;
      }
      const d = Math.hypot(t.body.x - p.x, t.body.y - p.y);
      const range = this.tetherRange;
      if (d > Math.max(range * 3, t.restLength * 3)) {
        // rope snapped
        this.burst(t.body.x, t.body.y, 8, '#94A3B8', 120);
        this.audio.impact(0.5);
        this.tethers.splice(i, 1);
        continue;
      }
      // winch reel: the line shortens so heavy salvage can be hauled home
      const reel = 78 / Math.max(1, Math.sqrt(t.body.mass));
      t.restLength = Math.max(62, t.restLength - reel * dt);
      solveTether(p, t, dt, {
        k: BASE_SPRING_K * (1 + this.save.data.upgrades.winch * 0.12),
        damping: BASE_DAMPING,
      });
    }

    if (this.pendingPress) {
      this.pendingPress = false;
      this.tryAttach();
    }
    if (this.pendingRelease) {
      this.pendingRelease = false;
      this.releaseAll(true);
    }
    if (this.pendingReleaseAll) {
      this.pendingReleaseAll = false;
      this.releaseAll(false);
    }

    if (axisLen > 0.05 && this.tethers.length === 0 && !this.firstSettleDone) {
      // keep the tutorial hint alive until the first successful delivery
    }
  }

  private updateCamera(dt: number): void {
    const baseZoom = Math.min(this.renderer.width / 1280, this.renderer.height / 720);
    if (this.state === 'title') {
      const a = this.time * 0.08;
      const tx = Math.cos(a) * 300;
      const ty = Math.sin(a) * 220 - 120;
      this.camera.x += (tx - this.camera.x) * Math.min(1, dt * 1.2);
      this.camera.y += (ty - this.camera.y) * Math.min(1, dt * 1.2);
      this.camera.zoom = baseZoom * 0.86;
      return;
    }
    const p = this.player;
    const lead = 0.16;
    const tx = p.x + p.vx * lead;
    const ty = p.y + p.vy * lead;
    const k = Math.min(1, dt * 4.2);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
    const speed = Math.hypot(p.vx, p.vy);
    this.camera.zoom = baseZoom * (1 - Math.min(0.07, speed / 9000));
  }

  private updateTargets(): void {
    const p = this.player;
    const range = this.tetherRange;
    const candidates: Body[] = [];
    for (const b of this.world.bodies) {
      if (!b.active) continue;
      if (!this.isTetherable(b)) continue;
      if (this.tethers.some((t) => t.body === b)) continue;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d > range) continue;
      candidates.push(b);
    }
    const mouse = this.mouseWorld();
    if (mouse) {
      candidates.sort((a, b) => {
        const da = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        const db = Math.hypot(b.x - mouse.x, b.y - mouse.y);
        return da - db;
      });
    } else {
      candidates.sort(
        (a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y),
      );
    }
    this.targetCandidates = candidates.slice(0, this.maxTethers);
    this.target = this.targetCandidates[0] ?? null;
  }

  private mouseWorld(): { x: number; y: number } | null {
    const m = this.input.mouse;
    if (!m) return null;
    const zoom = this.camera.zoom;
    return {
      x: (m.x - this.renderer.width / 2) / zoom + this.camera.x,
      y: (m.y - this.renderer.height / 2) / zoom + this.camera.y,
    };
  }

  private isTetherable(b: Body): boolean {
    if (b.kind === 'turret' || b.kind === 'drone' || b.kind === 'carrier' || b.kind === 'player') return false;
    return true;
  }

  private tryAttach(): void {
    if (this.state !== 'flying') return;
    this.audio.ensure();
    const free = this.maxTethers - this.tethers.length;
    if (free <= 0) return;
    const picks = this.targetCandidates.slice(0, free);
    if (!picks.length) return;
    for (const b of picks) {
      const d = Math.hypot(b.x - this.player.x, b.y - this.player.y);
      this.tethers.push({
        body: b,
        restLength: Math.min(Math.max(d, 48), this.tetherRange * 1.05),
        tension01: 0,
        age: 0,
      });
      this.burst(b.x, b.y, 6, '#5EEAD4', 140);
      this.glowPuff(b.x, b.y, '#5EEAD4', 40, 0.3);
    }
    this.audio.ratchet();
    this.audio.tetherFire();
    this.firstTetherDone = true;
    if (!this.firstSettleDone) this.guideText = this.i18n.t('drag_carrier');
  }

  private releaseAll(withSling: boolean): void {
    if (!this.tethers.length) return;
    for (const t of this.tethers) {
      if (!t.body.active) continue;
      if (withSling) {
        const res = releaseTether(t.body, this.player);
        this.stats.lastReleaseSpeed = res.tangential;
        if (res.slung) {
          this.stats.slings++;
          this.track('slings', 1);
          this.addPopup(t.body.x, t.body.y - 24, 'SLING!', '#FBBF24', 24);
          this.burst(t.body.x, t.body.y, 14, '#FBBF24', 220);
          this.glowPuff(t.body.x, t.body.y, '#FBBF24', 60, 0.35);
          this.audio.sling(res.tangential / 400);
          this.shake(3);
        }
      }
    }
    this.tethers.length = 0;
    this.dockPromptVisible = this.hasFlown && this.carrier.inDock(this.player.x, this.player.y);
  }

  // ------------------------------------------------------------ impacts & cargo

  private processImpacts(): void {
    for (const hit of this.world.impacts) {
      const { a, b, speed } = hit;
      const bodies = [a, b];
      this.sparkBurst(hit.x, hit.y, speed);

      for (const body of bodies) {
        const other = body === a ? b : a;
        if (body.kind === 'drum' && speed > 110) {
          this.explodeDrum(body as Body);
          break;
        }
        if (body.kind === 'turret') {
          const strong = other.isProjectile ? speed > 170 : speed > 330;
          if (strong) this.hazards.damageTurret(body, other.isProjectile ? 1 : 0.5, this);
        }
        if (body.kind === 'drone' && (other.isProjectile ? speed > 150 : speed > 320)) {
          this.hazards.damageDrone(body, other.isProjectile ? 2 : 1, this);
        }
        if (body.meta.cargoId === 'vault' && body.meta.locked && speed > 235) {
          const hp = (body.meta.hp ?? 2) - (other.isProjectile ? 1 : 0.5);
          body.meta.hp = hp;
          body.flash = 1;
          this.burst(hit.x, hit.y, 10, '#F59E0B', 200);
          this.audio.impact(1.2);
          if (hp <= 0) {
            body.meta.locked = false;
            this.track('vaults', 1);
            this.addPopup(body.x, body.y - 30, 'VAULT BREACHED', '#F59E0B', 18);
            this.shake(7);
          }
        }
        if (body.meta.cargoId === 'cryo' && speed > 170) {
          const cracks = Math.min(2, (body.meta.cracks ?? 0) + 1);
          if (cracks !== body.meta.cracks) {
            body.meta.cracks = cracks;
            body.flash = 1;
            this.burst(hit.x, hit.y, 6, '#7DD3FC', 150);
          }
        }
      }

      // player collision damage
      if ((a.kind === 'player' || b.kind === 'player') && speed > 300 && this.impactCooldown <= 0) {
        this.impactCooldown = 0.4;
        this.damagePlayer(Math.min(16, (speed - 300) / 34), 'collision');
      }

      if (speed > 200) {
        if (speed > 380) {
          this.hitstop = 0.045;
          this.shake(Math.min(12, speed / 45));
          this.audio.impact(1.3);
        } else {
          this.shake(Math.min(5, speed / 120));
        }
      }
    }
  }

  private sparkBurst(x: number, y: number, speed: number): void {
    if (speed < 140) return;
    this.burst(x, y, Math.min(16, Math.round(speed / 40)), '#FDE68A', 120 + Math.random() * 90);
  }

  private explodeDrum(drum: Body): void {
    if (!drum.active) return;
    drum.active = false;
    const slot = this.generator.slotOf(drum);
    if (slot) this.generator.retire(slot, this.time, 30);
    const R = 180;
    this.audio.explosion();
    this.shake(14);
    this.shockwaves.push({
      x: drum.x,
      y: drum.y,
      r0: 12,
      r1: R,
      life: 0.55,
      maxLife: 0.55,
      color: '#EA580C',
      width: 7,
    });
    this.explosionFx(drum.x, drum.y, 1);

    for (const b of this.world.bodies) {
      if (!b.active || b === drum) continue;
      const d = Math.hypot(b.x - drum.x, b.y - drum.y);
      if (d > R) continue;
      const k = 1 - d / R;
      if (!b.isStatic) {
        const nx = (b.x - drum.x) / (d || 1);
        const ny = (b.y - drum.y) / (d || 1);
        b.vx += nx * 520 * k;
        b.vy += ny * 520 * k;
        b.flash = 1;
      }
      if (b.kind === 'drum' && d < R * 0.7) {
        window.setTimeout(() => this.explodeDrum(b), 60);
      }
    }
    for (const t of this.hazards.turrets) {
      if (Math.hypot(t.x - drum.x, t.y - drum.y) < R) this.hazards.destroyTurret(t, this);
    }
    for (const d of [...this.hazards.drones]) {
      if (Math.hypot(d.x - drum.x, d.y - drum.y) < R) this.hazards.damageDrone(d, 3, this);
    }
    const pd = Math.hypot(this.player.x - drum.x, this.player.y - drum.y);
    if (pd < R + 30) this.damagePlayer(22 * (1 - pd / (R + 30)) + 6, 'explosion');
  }

  private updatePickups(): void {
    const p = this.player;
    for (const b of this.world.bodies) {
      if (!b.active) continue;
      const cid = b.meta.cargoId as CargoId | undefined;
      if (cid !== 'fuel' && cid !== 'nanites') continue;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d > b.r + p.r + 8) continue;
      b.active = false;
      const slot = this.generator.slotOf(b);
      if (slot) this.generator.retire(slot, this.time, 26);
      if (cid === 'fuel') {
        this.fuel = Math.min(this.maxFuel + 30, this.fuel + 20);
        this.addPopup(b.x, b.y - 24, '+20s FUEL', '#FACC15', 20);
        this.glowPuff(b.x, b.y, '#FACC15', 70, 0.4);
      } else {
        this.hull = Math.min(this.maxHull, this.hull + 30);
        this.addPopup(b.x, b.y - 24, '+30 HULL', '#4ADE80', 20);
        this.glowPuff(b.x, b.y, '#4ADE80', 70, 0.4);
      }
      this.audio.pickup();
    }
  }

  private settleNearby(): void {
    for (const b of this.world.bodies) {
      if (!b.active) continue;
      if (!b.meta.cargoId) continue;
      if (this.carrier.inRecovery(b.x, b.y)) this.settleCargo(b, false);
    }
  }

  settleCargo(body: Body, silent: boolean): void {
    if (!body.active) return;
    const cid = body.meta.cargoId as CargoId;
    if (cid === 'vault' && body.meta.locked) return;
    const base = cargoValue(body);
    if (base <= 0) return;
    const mult = body.meta.zoneMult ?? 1;
    const gain = Math.round(base * mult * (1 + Math.min(0.25, this.combo * 0.02)));
    body.active = false;
    const slot = this.generator.slotOf(body);
    if (slot) this.generator.retire(slot, this.time, cid === 'titan' ? 120 : 26);

    // drop any tether holding it
    this.tethers = this.tethers.filter((t) => t.body !== body);

    this.credits += gain;
    this.sortiePayout += gain;
    this.save.data.totalSalvaged += 1;
    this.combo += 1;
    this.comboTimer = SETTLE_COMBO_TIME;
    this.stats.settled += 1;
    this.track('deliver', 1);
    if (cid === 'cryo') this.track('deliverCryo', 1);
    this.track('combo', this.combo, true);
    this.track('payout', this.sortiePayout, true);
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.combo);
    this.carrier.beamFlash = 1;

    this.addPopup(
      CARRIER.x + (Math.random() - 0.5) * 90,
      CARRIER.y - 120 - Math.random() * 30,
      `+${gain} ${this.i18n.t('gan')}`,
      '#2DD4BF',
      22 + Math.min(10, this.combo * 2),
    );
    if (!silent) this.audio.settle(this.combo);
    this.burst(body.x, body.y, 16, '#5EEAD4', 220);
    this.glowPuff(body.x, body.y, '#5EEAD4', 70, 0.45);
    this.shockwaves.push({ x: body.x, y: body.y, r0: 10, r1: 90, life: 0.45, maxLife: 0.45, color: '#2DD4BF', width: 3 });
    if (this.combo >= 2) {
      this.addPopup(CARRIER.x, CARRIER.y - 165, `COMBO ×${this.combo}`, '#FBBF24', 20 + Math.min(12, this.combo * 2));
    }

    if (!this.firstSettleDone) {
      this.firstSettleDone = true;
      this.guideText = null;
    }

    if (cid === 'titan') {
      this.save.data.artifacts += 1;
      this.save.data.titanCleared = true;
      this.sdk.happytime();
      this.addPopup(CARRIER.x, CARRIER.y - 190, this.i18n.t('titan_down'), '#F59E0B', 26);
      this.shake(12);
    }
    const zoneIndex = zoneAt(Math.hypot(body.x, body.y)).index;
    if (zoneIndex > this.save.data.bestZone) this.save.data.bestZone = zoneIndex;
    this.save.data.credits = this.credits;
    this.save.save();
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.kind === 'smoke' ? 0.94 : p.kind === 'debris' ? 0.985 : 0.965;
      p.vx *= drag;
      p.vy *= drag;
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life -= dt;
      if (this.shockwaves[i].life <= 0) this.shockwaves.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.y -= dt * 18;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  burst(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.3 + Math.random() * 0.55,
        maxLife: 0.85,
        color,
        size: 2 + Math.random() * 3,
        kind: Math.random() > 0.45 ? 'spark' : 'smoke',
      });
    }
  }

  glowPuff(x: number, y: number, color: string, size: number, life: number, grow = 1.2): void {
    this.particles.push({ x, y, vx: 0, vy: 0, life, maxLife: life, color, size, kind: 'glow', grow });
  }

  smoke(x: number, y: number, scale = 1): void {
    this.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30 - 10,
      life: 1.4,
      maxLife: 1.4,
      color: '#fff',
      size: 10 * scale,
      kind: 'smoke',
      grow: 2.5,
    });
  }

  explosionFx(x: number, y: number, scale: number): void {
    this.screenFlash = Math.min(0.5, this.screenFlash + 0.28 * scale);
    this.glowPuff(x, y, '#FFF1D6', 120 * scale, 0.25, 0.6);
    this.glowPuff(x, y, '#FF9A3D', 200 * scale, 0.6, 0.8);
    this.glowPuff(x, y, '#EF4444', 260 * scale, 0.9, 0.4);
    for (let i = 0; i < 14 * scale; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 160;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.6, maxLife: 1.6, color: '#fff', size: 14 + Math.random() * 14, kind: 'smoke', grow: 2 });
    }
    for (let i = 0; i < 26 * scale; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 200 + Math.random() * 420;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.5, maxLife: 1, color: Math.random() > 0.4 ? '#FFD27A' : '#FF6A2A', size: 2 + Math.random() * 3, kind: 'spark' });
    }
    for (let i = 0; i < 10 * scale; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 100 + Math.random() * 250;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.2 + Math.random(), maxLife: 2, color: '#fff', size: 2 + Math.random() * 3, kind: 'debris', rot: Math.random() * 6 });
    }
    for (let i = 0; i < 8 * scale; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 60 + Math.random() * 200;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.6, maxLife: 1.2, color: '#FF8A3D', size: 20 + Math.random() * 20, kind: 'ember' });
    }
  }

  addPopup(x: number, y: number, text: string, color: string, size = 18): void {
    this.popups.push({ x, y, text, color, size, life: 1.5, maxLife: 1.5 });
  }

  shake(amount: number): void {
    this.shakeAmount = Math.min(26, this.shakeAmount + amount);
  }

  damagePlayer(amount: number, source: string): void {
    if (this.state !== 'flying' || amount <= 0) return;
    const reduction = 1 - Math.min(0.5, this.save.data.upgrades.hull * 0.05);
    const applied = amount * reduction;
    this.hull = Math.max(0, this.hull - applied);
    if (applied > 1) {
      this.damageFlash = Math.min(0.55, this.damageFlash + 0.18);
      this.shake(4 + Math.min(8, applied * 0.5));
      this.player.flash = 1;
      if (source !== 'storm') this.audio.impact(0.7);
    }
    if (this.hull <= 0) this.beginFailure('hull_gone');
  }

  onDroneDestroyed(d: Body): void {
    this.track('drones', 1);
    this.explosionFx(d.x, d.y, 0.55);
    this.addPopup(d.x, d.y - 30, 'DRONE DOWN', '#FCA5A5', 18);
  }

  onTurretDestroyed(t: Turret): void {
    this.stats.turretsDown++;
    this.track('turrets', 1);
    this.addPopup(t.x, t.y - 40, 'TURRET DOWN', '#FBBF24', 22);
    this.explosionFx(t.x, t.y, 0.8);
    this.audio.explosion();
    this.hitstop = Math.max(this.hitstop, 0.06);
  }

  // ------------------------------------------------------------ derivations

  get maxTethers(): number {
    return 1 + (this.save.data.upgrades.multitether ?? 0);
  }

  get tetherRange(): number {
    const winch = this.save.data.upgrades.winch;
    const base = BASE_RANGE * (1 + winch * 0.15);
    return base * (this.overdriveArmed ? 1.35 : 1);
  }

  get towingValue(): number {
    let sum = 0;
    for (const t of this.tethers) {
      if (!t.body.active) continue;
      if (t.body.meta.cargoId === 'vault' && t.body.meta.locked) continue;
      sum += cargoValue(t.body) * (t.body.meta.zoneMult ?? 1);
    }
    return sum;
  }

  get radarRange(): number {
    const scanner = this.save.data.upgrades.scanner ?? 0;
    return 1200 * (1 + scanner * 0.18);
  }

  private fuelForUpgrades(): number {
    return BASE_FUEL + (this.save.data.upgrades.fuel ?? 0) * 10;
  }

  private hullForUpgrades(): number {
    return BASE_HULL + (this.save.data.upgrades.hull ?? 0) * 20;
  }

  // ------------------------------------------------------------ sortie lifecycle

  startFromTitle(): void {
    this.audio.ensure();
    this.audio.launch();
    this.ui.hideTitle();
    this.ui.root.classList.remove('hide-hud');
    this.beginSortie();
  }

  beginSortie(): void {
    this.maxFuel = this.fuelForUpgrades() + (this.overdriveArmed ? 15 : 0);
    this.maxHull = this.hullForUpgrades();
    this.fuel = this.maxFuel;
    this.hull = this.maxHull;
    this.sortiePayout = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.emergencyUsed = false;
    this.payoutOfferUsed = false;
    this.firstTetherDone = false;
    this.firstSettleDone = false;
    this.hasFlown = false;
    this.guideText = this.i18n.t('hold_tether');
    this.tethers.length = 0;
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.popups.length = 0;
    this.input.resetPointer();
    this.input.clearEdges();
    this.pendingPress = false;
    this.pendingRelease = false;
    this.pendingReleaseAll = false;

    const p = this.player;
    p.x = CARRIER.spawnX;
    p.y = CARRIER.spawnY;
    p.vx = 0;
    p.vy = 0;
    p.angle = 0;
    p.active = true;
    p.flash = 0;
    this.playerFacing = -Math.PI / 2;
    this.camera.x = p.x;
    this.camera.y = p.y;

    // tutorial crate 200px ahead of the airlock
    if (!this.tutorialCrate) {
      this.tutorialCrate = this.generator.makeTutorialCrate(CARRIER.spawnX, CARRIER.spawnY - 210);
      this.world.add(this.tutorialCrate);
    } else {
      const c = this.tutorialCrate;
      c.x = CARRIER.spawnX;
      c.y = CARRIER.spawnY - 210;
      c.vx = 0;
      c.vy = 0;
      c.active = true;
      c.angle = 0.2;
      c.meta.locked = false;
    }

    this.hazards.reset();
    this.state = 'flying';
    this.ui.hideDock();
    this.ui.hidePause();
    this.ui.closeModal();
    this.ui.root.classList.remove('hide-hud');
    this.save.data.totalSorties += 1;
    this.save.data.credits = this.credits;
    this.save.save();
    this.sdk.gameplayStart();
    this.audio.ensure();
    this.audio.setMusic('fly');
    this.lastZone = 1;
    this.sortieStats = { deliver: 0, deliverCryo: 0, slings: 0, turrets: 0, zone: 1, combo: 0, payout: 0, vaults: 0, drones: 0 };
    this.contracts = rollContracts(Math.max(1, this.save.data.bestZone));
    this.ui.renderContracts();
    this.dockPromptVisible = false;
  }

  launchSortie(): void {
    if (this.state !== 'docked') return;
    if (this.overdriveArmed) {
      // overdrive is consumed on launch, after the dock screen closes
    }
    this.ui.hideDock();
    this.ui.root.classList.remove('hide-hud');
    const needMidgame = this.adsAvailable && this.sortiesSinceMidgame >= 2 && !this.skipNextMidgame;
    if (needMidgame) this.sortiesSinceMidgame = 0;
    this.skipNextMidgame = false;
    const launch = () => {
      const wasOverdrive = this.overdriveArmed;
      this.beginSortie();
      if (wasOverdrive) {
        this.overdriveArmed = false;
        this.maxFuel = this.fuelForUpgrades();
        this.addPopup(this.player.x, this.player.y - 50, 'OVERDRIVE', '#F59E0B', 20);
      }
    };
    if (needMidgame) this.runAd('midgame', () => launch());
    else launch();
  }

  dockNow(): void {
    if (this.state !== 'flying' || !this.hasFlown) return;
    if (!this.carrier.inDock(this.player.x, this.player.y)) return;
    this.settleNearby();
    for (const t of this.tethers) {
      if (t.body.active) this.settleCargo(t.body, true);
    }
    this.tethers.length = 0;
    this.dockPromptVisible = false;
    this.state = 'modal';
    this.sdk.gameplayStop();
    this.input.resetPointer();
    this.audio.thrust(0);
    this.finishSortie();
  }

  private finishSortie(): void {
    const payout = Math.round(this.sortiePayout);
    const prevBest = this.save.data.bestPayout;
    this.save.data.bestPayout = Math.max(prevBest, payout);
    this.save.data.credits = this.credits;
    this.save.save();
    if (payout > prevBest && payout > 0) {
      this.sdk.happytime();
    }
    this.sortiesSinceMidgame++;
    if (payout >= 300 && !this.payoutOfferUsed) {
      this.payoutOfferUsed = true;
      this.ui.payoutModal(payout, this.adsAvailable, (double) => this.claimPayout(double));
      return;
    }
    this.openDock();
  }

  claimPayout(double: boolean): void {
    const payout = Math.round(this.sortiePayout);
    if (double) {
      if (!this.adsAvailable) {
        this.openDock();
        return;
      }
      this.runAd('rewarded', (ok) => {
        if (ok) {
          this.credits += payout;
          this.audio.settle(8);
          this.ui.toast(`+${payout} ${this.i18n.t('gan')}`);
        } else {
          this.adsAvailable = false;
        }
        this.openDock();
      });
      return;
    }
    this.openDock();
  }

  openDock(): void {
    this.state = 'docked';
    this.ui.closeModal();
    this.save.data.credits = this.credits;
    this.save.save();
    this.ui.root.classList.add('hide-hud');
    this.ui.showDock();
    this.sdk.gameplayStop();
    this.audio.thrust(0);
    this.audio.setMusic('dock');
    this.audio.setDanger(0);
  }

  private beginFailure(reason: string): void {
    if (this.state !== 'flying') return;
    this.state = 'modal';
    this.sdk.gameplayStop();
    this.input.resetPointer();
    this.audio.thrust(0);
    const held = Math.round(this.towingValue);
    if (held >= 100 && !this.emergencyUsed) {
      this.emergencyUsed = true;
      this.showEmergency(held);
      return;
    }
    this.ui.failureModal(this.i18n.t(reason), () => {
      this.abandonAttached();
      this.openDock();
    });
  }

  private showEmergency(held: number): void {
    const fee = Math.max(100, Math.ceil(held * 0.2));
    this.ui.emergencyModal(held, fee, this.credits >= fee, this.adsAvailable, (choice) => {
      if (choice === 'ad') {
        if (!this.adsAvailable) return;
        this.runAd('rewarded', (ok) => {
          if (ok) {
            this.skipNextMidgame = true;
            this.towToDock();
          } else {
            this.adsAvailable = false;
            this.ui.closeModal();
            this.showEmergency(held);
          }
        });
        return;
      }
      if (choice === 'pay') {
        if (this.credits < fee) return;
        this.credits -= fee;
        this.save.data.credits = this.credits;
        this.save.save();
        this.towToDock();
        return;
      }
      this.abandonAttached();
      this.openDock();
    });
  }

  private abandonAttached(): void {
    for (const t of this.tethers) {
      if (t.body.active) {
        const slot = this.generator.slotOf(t.body);
        if (slot) this.generator.retire(slot, this.time, 30);
        else t.body.active = false;
      }
    }
    this.tethers.length = 0;
  }

  private towToDock(): void {
    this.ui.closeModal();
    for (const t of this.tethers) {
      if (t.body.active) this.settleCargo(t.body, true);
    }
    this.settleNearby();
    this.tethers.length = 0;
    this.openDock();
  }

  // ------------------------------------------------------------ dock actions

  buyUpgrade(id: UpgradeId): void {
    if (this.state !== 'docked') return;
    const def = upgradeById(id);
    const level = this.save.data.upgrades[id] ?? 0;
    if (level >= def.maxLevel) return;
    const cost = def.cost(level);
    if (this.credits < cost) {
      this.ui.toast(this.i18n.t('not_enough'));
      this.audio.alarm();
      return;
    }
    this.credits -= cost;
    this.save.data.credits = this.credits;
    this.save.data.upgrades[id] = level + 1;
    this.save.save();
    this.audio.purchase();
    this.ui.flashUpgrade(id);
    this.ui.renderDock();
  }

  requestOverdriveAd(): void {
    if (this.state !== 'docked' || this.overdriveArmed) return;
    if (!this.adsAvailable) {
      this.ui.toast(this.i18n.t('ad_unavailable'));
      return;
    }
    this.runAd('rewarded', (ok) => {
      if (ok) {
        this.overdriveArmed = true;
        this.audio.settle(4);
      } else {
        this.adsAvailable = false;
      }
      this.ui.renderDock();
    });
  }

  buyOverdrive(): void {
    if (this.state !== 'docked' || this.overdriveArmed) return;
    if (this.credits < 150) {
      this.ui.toast(this.i18n.t('not_enough'));
      return;
    }
    this.credits -= 150;
    this.save.data.credits = this.credits;
    this.save.save();
    this.overdriveArmed = true;
    this.audio.settle(4);
    this.ui.renderDock();
  }

  toggleMute(): void {
    const muted = !this.audio.isMuted;
    this.audio.setMuted(muted);
    this.save.data.muted = muted;
    this.save.save();
    this.ui.setMutedIcon(muted);
  }

  togglePause(): void {
    if (this.state === 'flying') {
      this.state = 'paused';
      this.input.resetPointer();
      this.audio.thrust(0);
      this.sdk.gameplayStop();
      this.ui.showPause();
      this.save.save();
    } else if (this.state === 'paused') {
      this.state = 'flying';
      this.ui.hidePause();
      this.sdk.gameplayStart();
    }
  }

  setMobileBoost(on: boolean): void {
    this.mobileBoost = on;
  }

  // ------------------------------------------------------------ ads

  private runAd(type: AdType, done: (ok: boolean) => void): void {
    if (this.adPending || this.adPlaying) return;
    if (!this.adsAvailable) {
      this.ui.toast(this.i18n.t('ad_unavailable'));
      done(false);
      return;
    }
    this.adPending = true;
    this.ui.showAd(true, this.i18n.t('ad_loading'));
    this.sdk.requestAd(type, {
      adStarted: () => {
        this.adPlaying = true;
        this.ui.showAd(true, this.i18n.t('ad_playing'));
        this.audio.setAdMuted(true);
        this.audio.thrust(0);
      },
      adFinished: () => {
        this.finishAd();
        done(true);
      },
      adError: () => {
        this.finishAd();
        this.ui.toast(this.i18n.t('ad_unavailable'));
        done(false);
      },
    });
  }

  private finishAd(): void {
    this.adPending = false;
    this.adPlaying = false;
    this.ui.showAd(false);
    this.audio.setAdMuted(false);
    this.audio.resume();
  }

  // ------------------------------------------------------------ render

  render(): void {
    this.renderer.draw(this);
    this.ui.updateHud();
    this.ui.updateRadar();
  }

  // ------------------------------------------------------------ QA hooks

  private exposeDebug(): void {
    const params = new URLSearchParams(window.location.search);
    const qa = params.get('qa') === '1';
    const self = this;
    const state = () => ({
      ready: true,
      mode: self.state,
      credits: Math.floor(self.credits),
      fuel: self.fuel,
      maxFuel: self.maxFuel,
      hull: self.hull,
      maxHull: self.maxHull,
      tethers: self.tethers.length,
      tetheredIds: self.tethers.map((t) => t.body.id),
      towing: self.towingValue,
      sortiePayout: self.sortiePayout,
      combo: self.combo,
      zone: zoneAt(Math.hypot(self.player.x, self.player.y)).index,
      dockPrompt: self.dockPromptVisible,
      hasFlown: self.hasFlown,
      adsAvailable: self.adsAvailable,
      sortiesSinceMidgame: self.sortiesSinceMidgame,
      skipNextMidgame: self.skipNextMidgame,
      overdrive: self.overdriveArmed,
      maxTethers: self.maxTethers,
      range: self.tetherRange,
      player: { x: self.player.x, y: self.player.y, vx: self.player.vx, vy: self.player.vy },
      carrier: { x: CARRIER.x, y: CARRIER.y, spawnY: CARRIER.spawnY },
      camera: { x: self.camera.x, y: self.camera.y, zoom: self.camera.zoom },
      view: { w: self.renderer.width, h: self.renderer.height },
      target: self.target ? { id: self.target.id, x: self.target.x, y: self.target.y, cargo: self.target.meta.cargoId ?? null } : null,
      stats: { ...self.stats },
      world: { active: self.world.bodies.filter((b) => b.active).length },
      save: { ...self.save.data },
      adPending: self.adPending,
      adPlaying: self.adPlaying,
      modalOpen: self.ui.isModalOpen(),
      dockOpen: self.state === 'docked',
      particles: self.particles.length,
      contracts: self.contracts.map((c) => ({ id: c.def.id, target: c.target, progress: c.progress, done: c.done, reward: c.reward })),
    });
    const api: Record<string, unknown> = { getState: state };
    if (qa) {
      api.qa = {
        teleport: (x: number, y: number) => {
          self.player.x = x;
          self.player.y = y;
          self.camera.x = x;
          self.camera.y = y;
        },
        setFuel: (v: number) => {
          self.fuel = v;
        },
        setHull: (v: number) => {
          self.hull = v;
        },
        addCredits: (v: number) => {
          self.credits += v;
        },
        setPayout: (v: number) => {
          self.sortiePayout = v;
        },
        spawnCargo: (kind: CargoId, dist = 140) => {
          const def = CARGO[kind];
          const body = createBody({
            kind: kind === 'drum' ? 'drum' : 'cargo',
            x: self.player.x,
            y: self.player.y - dist,
            shape: def.box ? 'rect' : 'circle',
            hw: def.radius * 0.9,
            hh: def.radius * 0.8,
            r: def.radius,
            mass: def.mass,
            restitution: 0.3,
            meta: { cargoId: def.id, value: def.value, zoneMult: 1, locked: false, color: def.color, accent: def.accent, label: def.short },
          });
          self.world.add(body);
          return body.id;
        },
        /** QA: replace this sortie's contracts with fixed ones (tier from bestZone) */
        forceContracts: (ids: string[]) => {
          const tier = Math.max(0, Math.min(3, self.save.data.bestZone - 1));
          self.contracts = ids
            .map((id) => CONTRACTS.find((c) => c.id === id))
            .filter((c): c is (typeof CONTRACTS)[number] => !!c)
            .map((def) => ({ def, target: def.target[tier], reward: def.reward[tier], progress: 0, done: false }));
          self.ui.renderContracts();
        },
        clearAround: (radius = 400) => {
          for (const slot of self.generator.slots) {
            if (!slot.body.active) continue;
            if (Math.hypot(slot.body.x - self.player.x, slot.body.y - self.player.y) > radius) continue;
            self.generator.retire(slot, self.time, 40);
          }
        },
        cinematic: (v: boolean) => {
          self.renderer.cinematic = v;
        },
        /** render one frame with the camera offset (no simulation step), for key-art capture */
        renderShifted: (dx: number, dy: number, zoomMul = 1) => {
          self.camera.x += dx;
          self.camera.y += dy;
          self.camera.zoom *= zoomMul;
          self.render();
        },
        bodyInfo: (id: number) => {
          const b = self.world.bodies.find((x) => x.id === id);
          return b ? { id: b.id, x: b.x, y: b.y, r: b.r, active: b.active } : null;
        },
        settleAll: () => {
          for (const b of [...self.world.bodies]) {
            if (b.active && b.meta.cargoId && !b.meta.locked) self.settleCargo(b, true);
          }
        },
        tick: (seconds: number) => {
          const steps = Math.min(600, Math.round(seconds * 60));
          for (let i = 0; i < steps; i++) self.fixedStep(FIXED_DT);
          self.render();
        },
      };
    }
    (window as unknown as Record<string, unknown>).__OT = api;
    (window as unknown as Record<string, unknown>).__ORBITAL_TETHER__ = api;
  }
}

function rotateToward(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.max(0, Math.min(1, t));
}

export { CARRIER, WELL, ZONES, UPGRADES, SLING_THRESHOLD };
