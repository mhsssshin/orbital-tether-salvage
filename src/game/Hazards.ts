/** Hazards — laser turrets, hunter drones, shock mines, EM storms, gravity well. */

import { createBody } from '../physics/PhysicsWorld';
import type { Body, PhysicsWorld } from '../physics/PhysicsWorld';
import type { AudioManager } from '../core/AudioManager';

export interface HazardHost {
  world: PhysicsWorld;
  player: Body;
  time: number;
  audio: AudioManager;
  damagePlayer(amount: number, source: string): void;
  burst(x: number, y: number, count: number, color: string, speed: number): void;
  shake(amount: number): void;
  onTurretDestroyed(t: Turret): void;
  onDroneDestroyed?(d: Body): void;
}

export interface Turret {
  x: number;
  y: number;
  angle: number;
  body: Body;
  hp: number;
  maxHp: number;
  cooldown: number;
  charging: number;
  firing: number;
  alive: boolean;
  flash: number;
}

export interface Mine {
  body: Body;
  cooldown: number;
}

export type StormPhase = 'idle' | 'warn' | 'active';

export interface Storm {
  phase: StormPhase;
  timer: number;
  dirX: number;
  dirY: number;
}

export const WELL = { x: 0, y: -5300, r: 1100, pull: 250 };

export class HazardSystem {
  turrets: Turret[] = [];
  drones: Body[] = [];
  mines: Mine[] = [];
  storm: Storm = { phase: 'idle', timer: 12, dirX: 0, dirY: -1 };
  droneTimer = 4;
  turretBeams: { x1: number; y1: number; x2: number; y2: number; life: number }[] = [];
  private stormWasActive = false;

  addTurret(world: PhysicsWorld, x: number, y: number, angle: number): Turret {
    const body = createBody({
      kind: 'turret',
      x,
      y,
      shape: 'rect',
      hw: 34,
      hh: 28,
      r: 40,
      angle,
      isStatic: true,
      restitution: 0.3,
      meta: { hazard: 'turret', hp: 3, maxHp: 3 },
    });
    world.add(body);
    const t: Turret = {
      x,
      y,
      angle,
      body,
      hp: 3,
      maxHp: 3,
      cooldown: 1.2 + Math.random(),
      charging: 0,
      firing: 0,
      alive: true,
      flash: 0,
    };
    this.turrets.push(t);
    return t;
  }

  addMine(world: PhysicsWorld, x: number, y: number): void {
    const body = createBody({
      kind: 'mine',
      x,
      y,
      r: 15,
      mass: 2.4,
      restitution: 0.55,
      damping: 0.02,
      meta: { hazard: 'mine' },
    });
    world.add(body);
    this.mines.push({ body, cooldown: 0 });
  }

  reset(): void {
    for (const t of this.turrets) {
      if (!t.alive) continue;
      t.charging = 0;
      t.firing = 0;
      t.cooldown = 1.5;
    }
    this.turretBeams.length = 0;
  }

  destroyTurret(t: Turret, host: HazardHost): void {
    if (!t.alive) return;
    t.alive = false;
    t.body.active = false;
    host.burst(t.x, t.y, 26, '#F59E0B', 260);
    host.burst(t.x, t.y, 14, '#EF4444', 180);
    host.audio.explosion();
    host.shake(9);
    host.onTurretDestroyed(t);
  }

  damageTurret(body: Body, amount: number, host: HazardHost): void {
    const t = this.turrets.find((x) => x.body === body);
    if (!t || !t.alive) return;
    t.hp -= amount;
    t.flash = 1;
    if (t.hp <= 0) this.destroyTurret(t, host);
    else host.audio.impact(1.1);
  }

  damageDrone(body: Body, amount: number, host: HazardHost): void {
    const hp = (body.meta.hp ?? 2) - amount;
    body.meta.hp = hp;
    body.flash = 1;
    if (hp <= 0) {
      body.active = false;
      const i = this.drones.indexOf(body);
      if (i >= 0) this.drones.splice(i, 1);
      host.burst(body.x, body.y, 20, '#EF4444', 220);
      host.audio.explosion();
      host.shake(6);
      host.onDroneDestroyed?.(body);
    } else {
      host.audio.impact(0.8);
    }
  }

  private spawnDrone(world: PhysicsWorld, zone: number, px: number, py: number): void {
    const guardian = zone >= 4;
    const ang = Math.random() * Math.PI * 2;
    const dist = 720 + Math.random() * 260;
    const x = px + Math.cos(ang) * dist;
    const y = py + Math.sin(ang) * dist;
    if (Math.hypot(x, y) < 400) return;
    const body = createBody({
      kind: 'drone',
      x,
      y,
      r: guardian ? 26 : 18,
      mass: guardian ? 4.5 : 1.8,
      restitution: 0.5,
      damping: 0.25,
      spin: (Math.random() - 0.5) * 2,
      meta: {
        hazard: 'drone',
        hp: guardian ? 6 : 2,
        maxHp: guardian ? 6 : 2,
      },
    });
    world.add(body);
    this.drones.push(body);
  }

  update(dt: number, host: HazardHost): void {
    const player = host.player;
    const px = player.x;
    const py = player.y;
    const dist = Math.hypot(px, py);
    const zone = dist >= 4500 ? 4 : dist >= 3000 ? 3 : dist >= 1500 ? 2 : 1;
    const active = player.active;

    // ---- turrets -------------------------------------------------------
    for (const t of this.turrets) {
      if (!t.alive) continue;
      t.flash = Math.max(0, t.flash - dt * 3);
      const d = Math.hypot(px - t.x, py - t.y);
      const inRange = active && zone >= 2 && d < 640;
      if (inRange) {
        const targetAngle = Math.atan2(py - t.y, px - t.x);
        t.angle = lerpAngle(t.angle, targetAngle, 1 - Math.exp(-dt * 2.2));
      }
      if (t.firing > 0) {
        t.firing -= dt;
        if (t.firing <= 0) t.cooldown = 2.1 + Math.random() * 0.6;
      } else if (t.charging > 0) {
        t.charging -= dt;
        if (t.charging <= 0) {
          t.firing = 0.14;
          const len = 660;
          const x2 = t.x + Math.cos(t.angle) * len;
          const y2 = t.y + Math.sin(t.angle) * len;
          this.turretBeams.push({ x1: t.x, y1: t.y, x2, y2, life: 0.16 });
          // corridor hit test
          const dx = px - t.x;
          const dy = py - t.y;
          const proj = dx * Math.cos(t.angle) + dy * Math.sin(t.angle);
          if (proj > 0 && proj < len) {
            const perp = Math.abs(-dx * Math.sin(t.angle) + dy * Math.cos(t.angle));
            if (perp < 30) host.damagePlayer(14, 'turret');
          }
          host.audio.impact(0.6);
        }
      } else if (t.cooldown > 0) {
        t.cooldown -= dt;
      } else if (inRange) {
        t.charging = 0.85;
      }
    }
    for (let i = this.turretBeams.length - 1; i >= 0; i--) {
      this.turretBeams[i].life -= dt;
      if (this.turretBeams[i].life <= 0) this.turretBeams.splice(i, 1);
    }

    // ---- drones --------------------------------------------------------
    if (active && zone >= 2) {
      const maxDrones = zone >= 4 ? 4 : zone >= 3 ? 3 : 2;
      this.droneTimer -= dt;
      if (this.drones.length < maxDrones && this.droneTimer <= 0) {
        this.spawnDrone(host.world, zone, px, py);
        this.droneTimer = 7 + Math.random() * 5;
      }
    }
    for (const drone of this.drones) {
      if (!drone.active) continue;
      const dx = px - drone.x;
      const dy = py - drone.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 1500) {
        // teleport-retire far drones so pressure stays near the player
        drone.active = false;
        const i = this.drones.indexOf(drone);
        this.drones.splice(i, 1);
        continue;
      }
      const guardian = (drone.meta.maxHp ?? 2) >= 6;
      const accel = guardian ? 230 : 190;
      const maxSpeed = guardian ? 230 : 205;
      drone.vx += (dx / d) * accel * dt;
      drone.vy += (dy / d) * accel * dt;
      const sp = Math.hypot(drone.vx, drone.vy);
      if (sp > maxSpeed) {
        drone.vx = (drone.vx / sp) * maxSpeed;
        drone.vy = (drone.vy / sp) * maxSpeed;
      }
      drone.angle = Math.atan2(drone.vy, drone.vx);
      const contact = drone.r + player.r;
      if (active && d < contact) {
        host.damagePlayer(guardian ? 12 : 8, 'drone');
        const push = 160;
        drone.vx -= (dx / d) * push;
        drone.vy -= (dy / d) * push;
        player.vx += (dx / d) * 40;
        player.vy += (dy / d) * 40;
      }
    }

    // ---- shock mines ---------------------------------------------------
    for (const m of this.mines) {
      if (!m.body.active) continue;
      m.cooldown = Math.max(0, m.cooldown - dt);
      const d = Math.hypot(px - m.body.x, py - m.body.y);
      if (active && d < m.body.r + player.r + 4 && m.cooldown <= 0) {
        m.cooldown = 1.4;
        host.damagePlayer(20, 'mine');
        host.burst(m.body.x, m.body.y, 16, '#2DD4BF', 200);
        host.audio.explosion();
        host.shake(10);
        const nx = (px - m.body.x) / (d || 1);
        const ny = (py - m.body.y) / (d || 1);
        player.vx += nx * 220;
        player.vy += ny * 220;
      }
    }

    // ---- EM storm (Zone 3) --------------------------------------------
    if (zone === 3 && active) {
      const s = this.storm;
      s.timer -= dt;
      if (s.phase === 'idle' && s.timer <= 0) {
        s.phase = 'warn';
        s.timer = 3;
        const a = Math.random() * Math.PI * 2;
        s.dirX = Math.cos(a);
        s.dirY = Math.sin(a);
      } else if (s.phase === 'warn' && s.timer <= 0) {
        s.phase = 'active';
        s.timer = 4;
        this.stormWasActive = true;
        host.audio.alarm();
      } else if (s.phase === 'active' && s.timer <= 0) {
        s.phase = 'idle';
        s.timer = 12 + Math.random() * 6;
        this.stormWasActive = false;
      }
      if (s.phase === 'active') {
        const push = 300;
        player.vx += s.dirX * push * dt;
        player.vy += s.dirY * push * dt;
        if (Math.random() < dt * 8) {
          host.burst(px - s.dirX * 60, py - s.dirY * 60, 2, '#EA580C', 120);
        }
        host.damagePlayer(2.2 * dt, 'storm');
      }
    } else if (this.storm.phase === 'active') {
      this.storm.phase = 'idle';
      this.storm.timer = 12;
      this.stormWasActive = false;
    }

    // ---- gravity well (Zone 4) ----------------------------------------
    if (zone === 4 && active) {
      const dx = WELL.x - px;
      const dy = WELL.y - py;
      const d = Math.hypot(dx, dy);
      if (d < WELL.r) {
        const k = 1 - d / WELL.r;
        const accel = WELL.pull * k * k;
        player.vx += (dx / (d || 1)) * accel * dt;
        player.vy += (dy / (d || 1)) * accel * dt;
      }
    }
  }

  get stormActive(): boolean {
    return this.storm.phase === 'active';
  }

  get stormWarning(): boolean {
    return this.storm.phase === 'warn';
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.max(0, Math.min(1, t));
}
