/**
 * WorldRenderer — paints the salvage field with the pre-rendered sprite atlas:
 * parallax nebula + planet backdrop, shaded ships and cargo, additive light
 * (engine plumes, tether energy, explosions), screen-space grading and the
 * HUD radar.
 */

import type { Body } from '../physics/PhysicsWorld';
import { tensionColor } from '../physics/TetherConstraint';
import type { Tether } from '../physics/TetherConstraint';
import { CARGO, type CargoId } from '../game/data/cargo';
import { ZONES, zoneAt } from '../game/data/zones';
import { CARRIER } from '../game/Carrier';
import { WELL } from '../game/Hazards';
import type { Engine } from '../core/Engine';
import { SpriteAtlas, blit, blitWH, hexA, type Sprite } from './Sprites';

const FONT = 'Oxanium, "Bahnschrift", system-ui, sans-serif';

export class WorldRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width = 1280;
  height = 720;
  dpr = 1;
  /** QA/store capture: hide world-space text (zone names, target label) */
  cinematic = false;
  atlas: SpriteAtlas;
  private vignette: HTMLCanvasElement | null = null;
  private nebulaPattern: CanvasPattern | null = null;
  private farPattern: CanvasPattern | null = null;
  private nearPattern: CanvasPattern | null = null;
  private zoneTint = { r: 0, g: 0, b: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.atlas = new SpriteAtlas();
    this.nebulaPattern = ctx.createPattern(this.atlas.nebula, 'repeat');
    this.farPattern = ctx.createPattern(this.atlas.starsFar, 'repeat');
    this.nearPattern = ctx.createPattern(this.atlas.starsNear, 'repeat');
    this.resize();
  }

  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.vignette = this.makeVignette(w, h);
  }

  private makeVignette(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w / 2));
    c.height = Math.max(1, Math.round(h / 2));
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) * 0.6);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  draw(engine: Engine): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cam = engine.camera;
    const time = engine.time;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    this.drawBackdrop(engine, cam, time);

    // ---- world space -------------------------------------------------
    const zoom = cam.zoom;
    ctx.setTransform(
      this.dpr * zoom,
      0,
      0,
      this.dpr * zoom,
      this.dpr * (w / 2 - cam.x * zoom + cam.shakeX),
      this.dpr * (h / 2 - cam.y * zoom + cam.shakeY),
    );

    this.drawWell(engine, cam, time);
    this.drawZoneRings(cam, time);
    this.drawCarrier(engine, time);

    for (const b of engine.world.bodies) {
      if (!b.active) continue;
      if (!this.onScreen(b.x, b.y, 220, cam, w, h)) continue;
      this.drawBody(b, time);
    }

    this.drawHazards(engine, time, cam);
    this.drawTethers(engine.tethers, engine, time);
    this.drawPlayer(engine, time);
    this.drawParticles(engine);
    this.drawShockwaves(engine);
    this.drawTarget(engine, time);
    this.drawPopups(engine);

    // ---- screen space ------------------------------------------------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.drawStorm(engine, w, h, time);
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, w, h);

    if (engine.damageFlash > 0) {
      const a = Math.min(0.6, engine.damageFlash);
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(239,68,68,0)');
      g.addColorStop(1, `rgba(239,68,68,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // low hull / fuel pulse
    const lowHull = engine.state === 'flying' && engine.hull / engine.maxHull < 0.3;
    if (lowHull) {
      const p = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.strokeStyle = `rgba(239,68,68,${0.15 + p * 0.25})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
    }
    if (engine.screenFlash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,220,170,${Math.min(0.5, engine.screenFlash)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private onScreen(x: number, y: number, margin: number, cam: { x: number; y: number; zoom: number }, w: number, h: number): boolean {
    const sx = (x - cam.x) * cam.zoom + w / 2;
    const sy = (y - cam.y) * cam.zoom + h / 2;
    return sx > -margin && sx < w + margin && sy > -margin && sy < h + margin;
  }

  // ---------------------------------------------------------------- backdrop

  private drawBackdrop(engine: Engine, cam: { x: number; y: number }, time: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.fillStyle = '#05060A';
    ctx.fillRect(0, 0, w, h);

    // nebula (parallax 0.04, scaled up for softness)
    if (this.nebulaPattern) {
      ctx.save();
      const s = 2.2;
      ctx.scale(s, s);
      ctx.translate(-(cam.x * 0.04) / s, -(cam.y * 0.04) / s);
      ctx.fillStyle = this.nebulaPattern;
      ctx.globalAlpha = 0.95;
      ctx.fillRect((cam.x * 0.04) / s - 10, (cam.y * 0.04) / s - 10, w / s + 20, h / s + 20);
      ctx.restore();
    }

    // zone tint
    const zone = zoneAt(Math.hypot(engine.player.x, engine.player.y));
    const p = parseInt(zone.color.slice(1), 16);
    const tr = (p >> 16) & 255;
    const tg = (p >> 8) & 255;
    const tb = p & 255;
    const zt = this.zoneTint;
    zt.r += (tr - zt.r) * 0.02;
    zt.g += (tg - zt.g) * 0.02;
    zt.b += (tb - zt.b) * 0.02;
    const tintA = engine.state === 'flying' ? 0.03 + (zone.index - 1) * 0.025 : 0.02;
    const tg2 = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    tg2.addColorStop(0, `rgba(${zt.r | 0},${zt.g | 0},${zt.b | 0},${tintA * 1.6})`);
    tg2.addColorStop(1, `rgba(${zt.r | 0},${zt.g | 0},${zt.b | 0},0)`);
    ctx.fillStyle = tg2;
    ctx.fillRect(0, 0, w, h);

    // far planet
    const pl = this.atlas.planet;
    const px = w * 0.9 - cam.x * 0.01;
    const py = h * 0.12 - cam.y * 0.01;
    const ps = Math.max(0.35, Math.min(w, h) / 1500);
    ctx.globalAlpha = 0.7;
    ctx.drawImage(pl.c, px - (pl.w * ps) / 2, py - (pl.h * ps) / 2, pl.w * ps, pl.h * ps);
    ctx.globalAlpha = 1;

    // star layers
    const layer = (pat: CanvasPattern | null, k: number, a: number) => {
      if (!pat) return;
      ctx.save();
      const ox = -((cam.x * k) % 512);
      const oy = -((cam.y * k) % 512);
      ctx.translate(ox, oy);
      ctx.globalAlpha = a;
      ctx.fillStyle = pat;
      ctx.fillRect(-ox - 512, -oy - 512, w + 1024, h + 1024);
      ctx.restore();
    };
    layer(this.farPattern, 0.02, 0.8);
    ctx.globalCompositeOperation = 'lighter';
    layer(this.nearPattern, 0.06, 0.55 + 0.15 * Math.sin(time * 0.8));
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawZoneRings(cam: { x: number; y: number; zoom: number }, time: number): void {
    const ctx = this.ctx;
    const d = Math.hypot(cam.x, cam.y);
    const view = (Math.max(this.width, this.height) / cam.zoom) * 0.75;
    for (const z of ZONES) {
      if (z.from === 0) continue;
      const r = z.from;
      if (Math.abs(d - r) > view) continue;
      // soft energy boundary
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA(z.color, 0.06);
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hexA(z.color, 0.32);
      ctx.lineWidth = 2;
      ctx.setLineDash([40, 28]);
      ctx.lineDashOffset = -time * 30;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'source-over';
      // buoys along the ring near the camera
      const ang = Math.atan2(cam.y, cam.x);
      for (let i = -3; i <= 3; i++) {
        const a = ang + i * (260 / r);
        const bx = Math.cos(a) * r;
        const by = Math.sin(a) * r;
        const blink = (time * 1.5 + i * 0.3) % 1 < 0.5;
        ctx.fillStyle = '#1B1F27';
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0A0B0E';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (blink) {
          ctx.globalCompositeOperation = 'lighter';
          blit(ctx, this.atlas.glowOf(z.color), bx, by, 0.7);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const z of ZONES) {
      if (z.from === 0 || this.cinematic) continue;
      if (Math.abs(d - z.from) > view) continue;
      ctx.font = `800 30px ${FONT}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      const text = `ZONE ${z.index} · ${z.name.toUpperCase()} · ${z.mult}×`;
      ctx.strokeText(text, 0, -z.from + 50);
      ctx.fillStyle = hexA(z.color, 0.75);
      ctx.fillText(text, 0, -z.from + 50);
    }
  }

  private drawWell(engine: Engine, cam: { x: number; y: number; zoom: number }, time: number): void {
    if (!this.onScreen(WELL.x, WELL.y, 900, cam, this.width, this.height)) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(WELL.x, WELL.y);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(time * (0.25 + i * 0.12) + i);
      const s = 1.4 + i * 0.9;
      blit(ctx, this.atlas.well, 0, 0, s);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 80, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,190,120,${0.5 + 0.3 * Math.sin(time * 3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    void engine;
  }

  // ---------------------------------------------------------------- carrier

  private drawCarrier(engine: Engine, time: number): void {
    const ctx = this.ctx;
    const c = engine.carrier;
    const x = c.x;
    const y = c.y;
    const rr = c.recoveryRadius;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);

    // tractor field
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, rr * 0.3, x, y, rr);
    g.addColorStop(0, `rgba(45,212,191,${0.05 + c.beamFlash * 0.25})`);
    g.addColorStop(0.8, `rgba(45,212,191,${0.07 + pulse * 0.04 + c.beamFlash * 0.2})`);
    g.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
    // converging tractor rings
    for (let i = 0; i < 3; i++) {
      const k = ((time * 0.45 + i / 3) % 1);
      const r = rr * (1 - k * 0.55);
      ctx.strokeStyle = `rgba(94,234,212,${0.28 * Math.sin(k * Math.PI)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(94,234,212,${0.35 + pulse * 0.25})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 12]);
    ctx.lineDashOffset = time * 20;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'source-over';

    // rotating docking ring
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(c.spin);
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI / 2) + 0.16;
      ctx.strokeStyle = '#0B0D12';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, 176, a0, a0 + 0.8);
      ctx.stroke();
      ctx.strokeStyle = '#5B6574';
      ctx.lineWidth = 5;
      ctx.stroke();
      const mx = Math.cos(a0 + 0.4) * 176;
      const my = Math.sin(a0 + 0.4) * 176;
      ctx.globalCompositeOperation = 'lighter';
      blit(ctx, this.atlas.glowOf('#F59E0B'), mx, my, 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();

    blit(ctx, this.atlas.carrier, x, y);

    // engine plumes from nacelles (point down, +y)
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) {
      const nx = x + s * 196;
      const ny = y + 112;
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(-Math.PI / 2);
      const flick = 0.85 + Math.sin(time * 30 + s) * 0.08;
      const len = 120 * flick;
      ctx.globalAlpha = 0.65;
      ctx.drawImage(this.atlas.flame.c, -len, -17, len, 34);
      ctx.restore();
      ctx.globalAlpha = 0.8;
      blit(ctx, this.atlas.glowOf('#FF9A3D'), nx, ny, 1.2);
    }
    ctx.globalAlpha = 1;
    // beacon lights
    const blink = (time * 1.2) % 1 < 0.15;
    const lights: [number, number, string][] = [
      [x - 172, y - 120, '#EF4444'],
      [x + 172, y - 120, '#22C55E'],
    ];
    for (const [lx, ly, col] of lights) blit(ctx, this.atlas.glowOf(col), lx, ly, blink ? 1.1 : 0.35);
    // airlock light bar
    const al = 0.4 + 0.4 * Math.sin(time * 4);
    ctx.fillStyle = `rgba(245,158,11,${al})`;
    ctx.fillRect(x - 44, y + CARRIER.hh - 16, 88, 4);
    blit(ctx, this.atlas.glowOf('#F59E0B'), x, y + CARRIER.hh - 14, 1.6 * al);
    // bridge glow
    blit(ctx, this.atlas.glowOf('#2DD4BF'), x, y - 40, 1.4 + c.beamFlash);
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------------------------------------------------------------- bodies

  private drawBody(b: Body, time: number): void {
    const ctx = this.ctx;
    if (b.kind === 'turret' || b.kind === 'drone' || b.kind === 'mine' || b.kind === 'carrier' || b.kind === 'player') return;
    const A = this.atlas;

    if (b.kind === 'rock') {
      const set = b.meta.color === '#7C6F5D' ? A.rocksWarm : A.rocks;
      const spr = set[b.id % set.length];
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const s = (b.r * 2.25) / spr.w;
      ctx.drawImage(spr.c, (-spr.w * s) / 2, (-spr.h * s) / 2, spr.w * s, spr.h * s);
      if (b.flash > 0) this.flashCircle(b.r, b.flash);
      ctx.restore();
      return;
    }

    if (b.kind === 'wreck') {
      const spr = A.wrecks[b.id % A.wrecks.length];
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      blitWH(ctx, spr, b.hw * 2 * (spr.w / 104), b.hh * 2 * (spr.h / 60));
      if (b.flash > 0) this.flashCircle(Math.max(b.hw, b.hh), b.flash);
      ctx.restore();
      return;
    }

    const cid = (b.meta.cargoId ?? 'alloy') as CargoId;
    const def = CARGO[cid] ?? CARGO.alloy;
    const locked = !!b.meta.locked;
    const damaged = (b.meta.cracks ?? 0) >= 1;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + b.id);

    ctx.save();
    ctx.translate(b.x, b.y);

    // under-glow (not rotated)
    ctx.globalCompositeOperation = 'lighter';
    if (def.rarity || b.meta.golden || cid === 'fuel' || cid === 'nanites') {
      const col = b.meta.golden ? '#F59E0B' : def.color;
      const s = (b.r / 16) * (1.6 + pulse * 0.5) * (cid === 'titan' ? 1.6 : 1);
      ctx.globalAlpha = 0.55;
      blit(ctx, A.glowOf(col), 0, 0, s);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';

    ctx.rotate(b.angle);
    let spr: Sprite;
    let size = b.r * 2;
    switch (cid) {
      case 'alloy':
        spr = b.meta.golden ? A.cargo.golden : A.cargo.alloy;
        size = b.r * 2.3;
        break;
      case 'vault':
        spr = locked ? A.cargo.vault : A.cargo.vaultOpen;
        size = b.r * 2.3;
        break;
      case 'cryo':
        spr = A.cargo.cryo;
        size = b.r * 2.6;
        break;
      case 'drum':
        spr = A.cargo.drum;
        size = b.r * 2.45;
        break;
      case 'quantum':
        spr = A.cargo.quantum;
        size = b.r * 2.55;
        break;
      case 'fuel':
        spr = A.cargo.fuel;
        size = b.r * 2.65;
        break;
      case 'nanites':
        spr = A.cargo.nanites;
        size = b.r * 2.85;
        break;
      case 'titan':
        spr = A.cargo.titan;
        size = b.r * 2.6;
        break;
      default:
        spr = A.cargo.alloy;
    }
    const k = size / spr.w;
    ctx.drawImage(spr.c, (-spr.w * k) / 2, (-spr.h * k) / 2, spr.w * k, spr.h * k);

    if (cid === 'cryo' && damaged) {
      ctx.globalAlpha = (b.meta.cracks ?? 0) >= 2 ? 1 : 0.55;
      blitWH(ctx, A.cracks, b.r * 2.3, b.r * 1.9);
      ctx.globalAlpha = 1;
    }
    if (b.flash > 0) this.flashCircle(b.r, b.flash);
    ctx.restore();

    // animated extras (unrotated)
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.globalCompositeOperation = 'lighter';
    if (cid === 'quantum') {
      ctx.strokeStyle = `rgba(94,234,212,${0.2 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r + 8 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      // orbiting motes
      for (let i = 0; i < 3; i++) {
        const a = time * 2.2 + (i / 3) * Math.PI * 2;
        blit(ctx, A.glowOf('#5EEAD4'), Math.cos(a) * (b.r + 6), Math.sin(a) * (b.r + 6) * 0.5, 0.3);
      }
    }
    if (cid === 'titan') {
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = `rgba(245,158,11,${(0.25 + pulse * 0.4) * (1 - i * 0.25)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 12 + i * 10 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      blit(ctx, A.glowOf('#FFB547'), 0, 0, 1.4 + pulse * 0.4);
    }
    if (b.meta.golden && cid === 'alloy') {
      ctx.strokeStyle = `rgba(245,158,11,${0.35 + pulse * 0.45})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r + 10 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      // sparkle
      const sa = time * 3 + b.id;
      blit(ctx, A.glowOf('#FFF3C4'), Math.cos(sa) * b.r * 0.8, Math.sin(sa * 1.3) * b.r * 0.6, 0.35);
    }
    if (cid === 'vault' && locked) {
      ctx.globalCompositeOperation = 'source-over';
      // hp pips
      const hp = Math.max(0, Math.ceil((b.meta.hp ?? 2) * 2));
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i < hp ? '#F59E0B' : 'rgba(255,255,255,0.15)';
        ctx.fillRect(-14 + i * 7.5, -b.r - 14, 6, 3);
      }
    }
    if (cid === 'drum') {
      const blink = (time * 2 + b.id * 0.1) % 1 < 0.2;
      if (blink) blit(ctx, A.glowOf('#FF5A1F'), 0, 0, 0.9);
    }
    ctx.restore();
  }

  private flashCircle(r: number, flash: number): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,255,255,${flash * 0.55})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------------------------------------------------------------- hazards

  private drawHazards(engine: Engine, time: number, cam: { x: number; y: number; zoom: number }): void {
    const ctx = this.ctx;
    const A = this.atlas;
    const hz = engine.hazards;
    const w = this.width;
    const h = this.height;

    for (const t of hz.turrets) {
      if (!this.onScreen(t.x, t.y, 200, cam, w, h)) continue;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.body.angle);
      blit(ctx, t.alive ? A.turretBase : A.turretDead);
      if (!t.alive) {
        // smoulder
        if (Math.random() < 0.08) engine.smoke(t.x + (Math.random() - 0.5) * 20, t.y + (Math.random() - 0.5) * 20, 0.6);
        ctx.restore();
        continue;
      }
      ctx.rotate(t.angle - t.body.angle);
      ctx.drawImage(A.turretBarrel.c, -14, -15, 72, 30);
      if (t.flash > 0) this.flashCircle(28, t.flash);
      // aim laser sight while charging
      if (t.charging > 0) {
        const k = 1 - t.charging / 0.85;
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255,60,60,${0.15 + k * 0.5})`;
        ctx.lineWidth = 1 + k * 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(52, 0);
        ctx.lineTo(660, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        blit(ctx, A.glowOf('#FF4D4D'), 52, 0, 0.6 + k * 1.4);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
      // hp pips
      for (let i = 0; i < t.hp; i++) {
        ctx.fillStyle = '#0B0D12';
        ctx.fillRect(t.x - 17 + i * 12, t.y - 46, 10, 6);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(t.x - 16 + i * 12, t.y - 45, 8, 4);
      }
    }

    // beams
    ctx.globalCompositeOperation = 'lighter';
    for (const b of hz.turretBeams) {
      const a = Math.max(0, b.life / 0.16);
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(239,68,68,${a * 0.35})`;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,90,90,${a})`;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,240,230,${a})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      blit(ctx, A.glowOf('#FF6B6B'), b.x1, b.y1, 1.4 * a);
    }
    ctx.globalCompositeOperation = 'source-over';

    // mines
    for (const m of hz.mines) {
      const b = m.body;
      if (!b.active || !this.onScreen(b.x, b.y, 80, cam, w, h)) continue;
      const pulse = 0.5 + 0.5 * Math.sin(time * 6 + b.id);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      blit(ctx, A.mine);
      ctx.globalCompositeOperation = 'lighter';
      blit(ctx, A.glowOf('#2DD4BF'), 0, 0, 0.35 + pulse * 0.4);
      ctx.strokeStyle = `rgba(45,212,191,${0.12 * pulse})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 60 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // drones
    for (const d of hz.drones) {
      if (!d.active || !this.onScreen(d.x, d.y, 80, cam, w, h)) continue;
      const guardian = (d.meta.maxHp ?? 2) >= 6;
      const spr = guardian ? A.guardian : A.drone;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      // thruster
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8;
      ctx.drawImage(A.flame.c, -d.r - 30, -6, 30, 12);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      blit(ctx, spr);
      // eye
      ctx.globalCompositeOperation = 'lighter';
      const eye = 0.6 + 0.4 * Math.sin(time * 8 + d.id);
      blit(ctx, A.glowOf('#FF3B3B'), d.r * 0.35, 0, 0.35 + eye * 0.25);
      ctx.fillStyle = '#FFD1D1';
      ctx.beginPath();
      ctx.arc(d.r * 0.35, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      if (d.flash > 0) this.flashCircle(d.r, d.flash);
      ctx.restore();
      if (guardian) {
        const hp = d.meta.hp ?? 0;
        const mx = d.meta.maxHp ?? 6;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(d.x - 22, d.y - d.r - 16, 44, 5);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(d.x - 21, d.y - d.r - 15, 42 * (hp / mx), 3);
      }
    }
  }

  // ---------------------------------------------------------------- tethers

  private drawTethers(tethers: Tether[], engine: Engine, time: number): void {
    const ctx = this.ctx;
    const player = engine.player;
    const fx = Math.cos(engine.playerFacing) * 34;
    const fy = Math.sin(engine.playerFacing) * 34;
    for (const t of tethers) {
      const b = t.body;
      if (!b.active) continue;
      const sx = player.x + fx;
      const sy = player.y + fy;
      const dx = b.x - sx;
      const dy = b.y - sy;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const slack = Math.max(0, t.restLength - Math.hypot(b.x - player.x, b.y - player.y));
      const sag = Math.min(70, slack * 0.35);
      const mx = sx + dx * 0.5 - ny * sag;
      const my = sy + dy * 0.5 + nx * sag;
      const tension = t.tension01;
      const color = tensionColor(tension);
      const jitter = tension > 0.55 ? Math.sin(time * 48 + b.id) * tension * 2.2 : 0;

      ctx.save();
      ctx.translate(jitter, jitter * 0.6);
      ctx.lineCap = 'round';
      // dark cable body
      ctx.strokeStyle = '#0B0D12';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
      // energy sheath
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.18 + tension * 0.3;
      ctx.lineWidth = 12 + tension * 8;
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // travelling pulses
      ctx.globalAlpha = 1;
      const pulses = 3;
      for (let i = 0; i < pulses; i++) {
        const u = (time * (1.2 + tension * 2) + i / pulses) % 1;
        const iu = 1 - u;
        const qx = iu * iu * sx + 2 * iu * u * mx + u * u * b.x;
        const qy = iu * iu * sy + 2 * iu * u * my + u * u * b.y;
        blit(ctx, this.atlas.glowOf(color), qx, qy, 0.32 + tension * 0.2);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();

      // magnetic clamp
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(-dy, -dx));
      ctx.fillStyle = '#1A1E25';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + tension * 2, -1.1, 1.1);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      blit(ctx, this.atlas.glowOf(color), 0, 0, 0.5 + tension * 0.4);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------------------------------------------------------- player

  private drawPlayer(engine: Engine, time: number): void {
    const ctx = this.ctx;
    const p = engine.player;
    if (!p.active) return;
    const A = this.atlas;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(engine.playerFacing);

    // engine plume
    const thrust = engine.thrustVisual;
    const boost = engine.boostActive;
    ctx.globalCompositeOperation = 'lighter';
    if (thrust > 0.02) {
      const len = (34 + thrust * 46 + Math.sin(time * 44) * 4) * (boost ? 1.5 : 1);
      for (const s of [-7, 7]) {
        ctx.globalAlpha = 0.9 * thrust;
        ctx.drawImage(A.flame.c, -38 - len, s - 7 * (boost ? 1.3 : 1), len, 14 * (boost ? 1.3 : 1));
      }
      ctx.globalAlpha = 0.7 * thrust;
      blit(ctx, A.glowOf(boost ? '#FFD27A' : '#FF8A3D'), -38, 0, boost ? 1.5 : 1.0);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';

    ctx.scale(1.12, 1.12);
    blit(ctx, A.player);

    // nav lights
    const blink = (time * 1.6) % 1 < 0.18;
    ctx.globalCompositeOperation = 'lighter';
    blit(ctx, A.glowOf('#EF4444'), -4, -22, blink ? 0.45 : 0.18);
    blit(ctx, A.glowOf('#22C55E'), -4, 22, blink ? 0.45 : 0.18);
    blit(ctx, A.glowOf('#5EEAD4'), 22, 0, 0.35);
    if (p.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${p.flash * 0.6})`;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // boost shield
    if (boost) {
      ctx.globalCompositeOperation = 'lighter';
      const a = 0.25 + 0.2 * Math.sin(time * 14);
      const g = ctx.createRadialGradient(p.x, p.y, 30, p.x, p.y, 50);
      g.addColorStop(0, 'rgba(245,158,11,0)');
      g.addColorStop(0.85, `rgba(245,158,11,${a})`);
      g.addColorStop(1, 'rgba(245,158,11,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------------------------------------------------------- fx

  private drawParticles(engine: Engine): void {
    const ctx = this.ctx;
    const A = this.atlas;
    // smoke first (normal blend), then light (additive)
    for (const p of engine.particles) {
      if (p.kind !== 'smoke') continue;
      const life = Math.max(0, p.life / p.maxLife);
      const s = p.size * (1 + (1 - life) * (p.grow ?? 1.5));
      ctx.globalAlpha = life * 0.55;
      ctx.drawImage(A.smoke.c, p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    for (const p of engine.particles) {
      if (p.kind !== 'debris') continue;
      const life = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot ?? 0) + (1 - life) * 8);
      ctx.globalAlpha = Math.min(1, life * 2);
      ctx.fillStyle = '#3A4250';
      ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
      ctx.fillStyle = '#8C98AA';
      ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 0.35);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of engine.particles) {
      if (p.kind === 'smoke' || p.kind === 'debris') continue;
      const life = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        const sp = Math.hypot(p.vx, p.vy);
        const len = Math.min(18, sp * 0.03) + p.size;
        const ux = p.vx / (sp || 1);
        const uy = p.vy / (sp || 1);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = life;
        ctx.lineWidth = p.size * 0.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - ux * len, p.y - uy * len);
        ctx.stroke();
      } else {
        // glow / ember
        ctx.globalAlpha = life;
        const s = (p.size / 32) * (p.kind === 'glow' ? 1 + (1 - life) * (p.grow ?? 0) : life);
        blit(ctx, A.glowOf(p.color), p.x, p.y, s * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawShockwaves(engine: Engine): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of engine.shockwaves) {
      const k = 1 - s.life / s.maxLife;
      const ease = 1 - Math.pow(1 - k, 3);
      const r = s.r0 + (s.r1 - s.r0) * ease;
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, 1 - k) * 0.45;
      ctx.lineWidth = s.width * 3 * (1 - k * 0.5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = '#FFF1D6';
      ctx.lineWidth = Math.max(1, s.width * 0.5 * (1 - k));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawPopups(engine: Engine): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of engine.popups) {
      const life = Math.max(0, Math.min(1, p.life / p.maxLife));
      const age = p.maxLife - p.life;
      const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : age < 0.22 ? 1.2 - ((age - 0.12) / 0.1) * 0.2 : 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, life * 2.2);
      ctx.font = `800 ${p.size}px ${FONT}`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, p.size * 0.22);
      ctx.strokeStyle = 'rgba(5,6,10,0.85)';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private drawTarget(engine: Engine, time: number): void {
    const ctx = this.ctx;
    const target = engine.target;
    if (this.cinematic || !target || !target.active || engine.state !== 'flying') return;

    for (const c of engine.targetCandidates) {
      if (!c.active || c === target) continue;
      ctx.strokeStyle = 'rgba(45,212,191,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // aim line from ship
    const p = engine.player;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(245,158,11,0.18)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 9]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'source-over';

    const r = target.r + 14 + Math.sin(time * 6) * 2;
    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.rotate(time * 1.2);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i / 4) * Math.PI * 2);
      ctx.strokeStyle = '#0B0D12';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(r, -9);
      ctx.lineTo(r, 0);
      ctx.lineTo(r - 9, 0);
      ctx.stroke();
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    const d = Math.hypot(target.x - p.x, target.y - p.y);
    const cid = target.meta.cargoId as CargoId | undefined;
    const def = cid ? CARGO[cid] : null;
    const label = def ? def.name.toUpperCase() : target.kind === 'mine' ? 'SHOCK MINE' : 'DEBRIS';
    const value = def && def.value > 0 ? `  ${Math.round(def.value * (target.meta.zoneMult ?? 1))} CR` : '';
    const text = `${label}${value} · ${Math.round(d)}m`;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width + 16;
    const ty = target.y + r + 22;
    ctx.fillStyle = 'rgba(8,10,14,0.78)';
    ctx.fillRect(target.x - tw / 2, ty - 10, tw, 20);
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(target.x - tw / 2, ty - 10, 3, 20);
    ctx.fillStyle = '#FDE68A';
    ctx.fillText(text, target.x + 2, ty + 1);
  }

  private drawStorm(engine: Engine, w: number, h: number, time: number): void {
    const storm = engine.hazards.storm;
    if (storm.phase === 'idle') return;
    const ctx = this.ctx;
    const active = storm.phase === 'active';
    // tint
    ctx.fillStyle = active ? 'rgba(234,88,12,0.08)' : 'rgba(234,88,12,0.03)';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < (active ? 60 : 24); i++) {
      const seed = i * 127.13;
      const speed = active ? 900 : 300;
      const x = (((seed * 37 + time * storm.dirX * speed) % w) + w) % w;
      const y = (((seed * 91 + time * storm.dirY * speed) % h) + h) % h;
      const len = 40 + ((i * 17) % 90);
      ctx.strokeStyle = `rgba(255,${120 + (i % 5) * 20},60,${active ? 0.35 : 0.15})`;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - storm.dirX * len, y - storm.dirY * len);
      ctx.stroke();
    }
    // lightning arcs
    if (active && Math.random() < 0.08) {
      const x0 = Math.random() * w;
      let x = x0;
      let y = 0;
      ctx.strokeStyle = 'rgba(200,230,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      while (y < h * 0.6) {
        x += (Math.random() - 0.5) * 60;
        y += 20 + Math.random() * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- radar

  /** Circular radar for the HUD (top-down, north = away from the carrier). */
  drawRadar(ctx: CanvasRenderingContext2D, engine: Engine, size: number): void {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 3;
    const range = engine.radarRange;
    const scanner = engine.save.data.upgrades.scanner ?? 0;
    ctx.clearRect(0, 0, size, size);

    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    bg.addColorStop(0, 'rgba(14,40,40,0.9)');
    bg.addColorStop(1, 'rgba(6,10,14,0.92)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.lineWidth = 1;
    for (const f of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.stroke();

    // sweep
    const sweep = (engine.time * 1.6) % (Math.PI * 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(45,212,191,${0.14 * (1 - i / 18)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, sweep - (i + 1) * 0.05, sweep - i * 0.05);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const toRadar = (x: number, y: number): { x: number; y: number; inside: boolean } => {
      const dx = (x - engine.player.x) / range;
      const dy = (y - engine.player.y) / range;
      const d = Math.hypot(dx, dy);
      const clipped = d > 1 ? 1 / d : 1;
      return { x: cx + dx * radius * clipped, y: cy + dy * radius * clipped, inside: d <= 1 };
    };

    const distFromCarrier = Math.hypot(engine.player.x, engine.player.y);
    const zone = zoneAt(distFromCarrier);
    ctx.strokeStyle = hexA(zone.color, 0.55);
    ctx.lineWidth = 1.5;
    const boundaryR = (zone.to - distFromCarrier) / range;
    if (boundaryR > 0 && boundaryR < 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * boundaryR, 0, Math.PI * 2);
      ctx.stroke();
    }

    const carrier = toRadar(CARRIER.x, CARRIER.y);
    ctx.strokeStyle = 'rgba(245,158,11,0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(carrier.x, carrier.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = carrier.inside ? '#F59E0B' : 'rgba(245,158,11,0.75)';
    ctx.fillRect(carrier.x - 4.5, carrier.y - 3.5, 9, 7);
    ctx.strokeStyle = '#0B0D12';
    ctx.lineWidth = 1;
    ctx.strokeRect(carrier.x - 4.5, carrier.y - 3.5, 9, 7);

    ctx.fillStyle = '#EF4444';
    for (const t of engine.hazards.turrets) {
      if (!t.alive) continue;
      const p = toRadar(t.x, t.y);
      if (!p.inside) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 3);
      ctx.lineTo(p.x + 3, p.y + 2.5);
      ctx.lineTo(p.x - 3, p.y + 2.5);
      ctx.closePath();
      ctx.fill();
    }
    for (const d of engine.hazards.drones) {
      const p = toRadar(d.x, d.y);
      if (!p.inside) continue;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    for (const m of engine.hazards.mines) {
      const p = toRadar(m.body.x, m.body.y);
      if (!p.inside) continue;
      ctx.fillStyle = 'rgba(45,212,191,0.9)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EF4444';
    }

    for (const b of engine.world.bodies) {
      if (!b.active) continue;
      const cid = b.meta.cargoId as CargoId | undefined;
      if (!cid) continue;
      const def = CARGO[cid];
      const valuable = def?.rarity || (cid === 'vault' && scanner >= 2) || b.meta.golden;
      const p = toRadar(b.x, b.y);
      if (!valuable) {
        if (!p.inside || def.value <= 0) continue;
        ctx.fillStyle = 'rgba(203,213,225,0.55)';
        ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        continue;
      }
      if (!p.inside && scanner < 1) continue;
      ctx.fillStyle = cid === 'titan' || b.meta.golden ? '#F59E0B' : '#2DD4BF';
      ctx.beginPath();
      ctx.arc(p.x, p.y, cid === 'titan' ? 3.4 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (!p.inside) {
        ctx.strokeStyle = ctx.fillStyle as string;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(engine.playerFacing);
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, -4.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,0.85)';
    ctx.font = `700 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 12);
    ctx.fillText('CARRIER', cx, size - 7);
  }
}
