/**
 * WorldRenderer — Canvas 2D painter for the industrial-SF salvage field,
 * the HUD radar, and all the "juice" (tension glow, particles, shockwaves).
 */

import type { Body } from '../physics/PhysicsWorld';
import { tensionColor } from '../physics/TetherConstraint';
import type { Tether } from '../physics/TetherConstraint';
import { CARGO, type CargoId } from '../game/data/cargo';
import { ZONES, zoneAt } from '../game/data/zones';
import { CARRIER, roundRect } from '../game/Carrier';
import type { Engine } from '../core/Engine';

export interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  tw: number;
}

export class WorldRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width = 1280;
  height = 720;
  dpr = 1;
  stars: Star[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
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
    this.makeStars();
  }

  private makeStars(): void {
    this.stars = [];
    const count = Math.floor((this.width * this.height) / 9000);
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: Math.random() * 1.6 + 0.4,
        a: Math.random() * 0.6 + 0.25,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  draw(engine: Engine): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cam = engine.camera;
    const time = engine.time;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#0B0D12';
    ctx.fillRect(0, 0, w, h);

    this.drawNebula(cam.x, cam.y, time);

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

    this.drawZoneRings(cam);

    // bodies
    for (const b of engine.world.bodies) {
      if (!b.active) continue;
      if (!this.onScreen(b.x, b.y, 220, cam, w, h)) continue;
      this.drawBody(b, time);
    }

    engine.carrier.draw(ctx, time);
    this.drawTethers(engine.tethers, engine.player, time);
    this.drawPlayer(engine, time);
    engine.hazards.draw(ctx, time);
    this.drawParticles(engine, time);
    this.drawShockwaves(engine);
    this.drawPopups(engine);
    this.drawTarget(engine, time);

    // ---- screen space ------------------------------------------------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawStars(cam.x, cam.y, time);
    engine.hazards.drawStorm(ctx, w, h, time);

    if (engine.damageFlash > 0) {
      const a = Math.min(0.55, engine.damageFlash);
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(239,68,68,0)');
      g.addColorStop(1, `rgba(239,68,68,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // dock zone hint
    if (engine.dockPromptVisible) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(45,212,191,${0.35 + pulse * 0.35})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 46 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private onScreen(
    x: number,
    y: number,
    margin: number,
    cam: { x: number; y: number; zoom: number },
    w: number,
    h: number,
  ): boolean {
    const sx = (x - cam.x) * cam.zoom + w / 2;
    const sy = (y - cam.y) * cam.zoom + h / 2;
    return sx > -margin && sx < w + margin && sy > -margin && sy < h + margin;
  }

  private drawNebula(cx: number, cy: number, time: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const blobs = [
      { x: 0.22, y: 0.28, r: 0.7, c: 'rgba(245,158,11,0.055)' },
      { x: 0.78, y: 0.68, r: 0.8, c: 'rgba(234,88,12,0.05)' },
      { x: 0.62, y: 0.2, r: 0.55, c: 'rgba(45,212,191,0.035)' },
    ];
    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const px = b.x * w - ((cx * 0.02 + i * 40) % (w * 0.2));
      const py = b.y * h - ((cy * 0.02) % (h * 0.2)) + Math.sin(time * 0.05 + i) * 12;
      const g = ctx.createRadialGradient(px, py, 0, px, py, Math.max(w, h) * b.r);
      g.addColorStop(0, b.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawStars(cx: number, cy: number, time: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    for (const s of this.stars) {
      const x = (((s.x - cx * 0.03) % w) + w) % w;
      const y = (((s.y - cy * 0.03) % h) + h) % h;
      const tw = 0.65 + 0.35 * Math.sin(time * 1.5 + s.tw);
      ctx.fillStyle = `rgba(226,232,240,${s.a * tw})`;
      ctx.fillRect(x, y, s.r, s.r);
    }
  }

  private drawZoneRings(cam: { x: number; y: number; zoom: number }): void {
    const ctx = this.ctx;
    for (const z of ZONES) {
      if (z.from === 0) continue;
      const r = z.from;
      // skip rings far outside view
      const d = Math.hypot(cam.x, cam.y);
      if (Math.abs(d - r) > (Math.max(this.width, this.height) / cam.zoom) * 0.75) continue;
      ctx.save();
      ctx.strokeStyle = hexA(z.color, 0.22);
      ctx.lineWidth = 2;
      ctx.setLineDash([26, 24]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    // zone captions at the top of each ring
    ctx.textAlign = 'center';
    for (const z of ZONES) {
      if (z.from === 0) continue;
      ctx.fillStyle = hexA(z.color, 0.5);
      ctx.font = 'bold 26px "Bahnschrift","DIN Alternate",system-ui,sans-serif';
      ctx.fillText(`ZONE ${z.index} · ${z.name.toUpperCase()} · ${z.mult}×`, 0, -z.from + 44);
    }
  }

  private drawBody(b: Body, time: number): void {
    const ctx = this.ctx;
    if (b.kind === 'turret' || b.kind === 'drone' || b.kind === 'mine' || b.kind === 'carrier' || b.kind === 'player') return;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);

    if (b.kind === 'rock') {
      const r = b.r;
      ctx.fillStyle = '#4B5563';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const pts = 7;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const rr = r * (0.76 + 0.24 * Math.sin(i * 2.7 + b.id));
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(17,19,24,0.5)';
      ctx.beginPath();
      ctx.arc(r * 0.2, -r * 0.15, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-r * 0.28, r * 0.24, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (b.kind === 'wreck') {
      ctx.fillStyle = '#323A46';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      roundRect(ctx, -b.hw, -b.hh, b.hw * 2, b.hh * 2, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(17,19,24,0.55)';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(-b.hw + 8 + i * (b.hw * 0.6), -b.hh + 6, 14, b.hh * 2 - 12);
      }
      ctx.restore();
      return;
    }

    const def = CARGO[(b.meta.cargoId ?? 'alloy') as CargoId] ?? CARGO.alloy;
    const locked = !!b.meta.locked;
    const damaged = (b.meta.cracks ?? 0) >= 2;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + b.id);

    if (def.rarity) {
      const glow = ctx.createRadialGradient(0, 0, b.r * 0.4, 0, 0, b.r * 2.6);
      glow.addColorStop(0, hexA(def.color, 0.35));
      glow.addColorStop(1, hexA(def.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (b.kind === 'drum') {
      ctx.fillStyle = '#B23A0C';
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#111318';
      for (let i = -b.r; i < b.r; i += 12) {
        ctx.save();
        ctx.translate(i, 0);
        ctx.rotate(0.6);
        ctx.fillRect(0, -b.r, 5, b.r * 2);
        ctx.restore();
      }
      ctx.restore();
      ctx.strokeStyle = '#FDE68A';
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // generic cargo body
    ctx.fillStyle = def.box ? def.color : def.color;
    ctx.strokeStyle = damaged ? '#EF4444' : def.accent;
    ctx.lineWidth = 2;
    if (def.box) {
      roundRect(ctx, -b.r * 0.95, -b.r * 0.8, b.r * 1.9, b.r * 1.6, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(17,19,24,0.25)';
      ctx.fillRect(-b.r * 0.95 + 3, -b.r * 0.8 + 3, b.r * 1.9 - 6, 5);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = hexA(def.accent, 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (locked) {
      ctx.fillStyle = '#111318';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      roundRect(ctx, -b.r * 0.4, -b.r * 0.35, b.r * 0.8, b.r * 0.7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -b.r * 0.35, b.r * 0.22, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#111318';
      ctx.globalAlpha = 0.75;
      ctx.font = `bold ${Math.max(10, Math.round(b.r * 0.75))}px "Bahnschrift","DIN Alternate",system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.short, 0, 1);
      ctx.globalAlpha = 1;
    }

    if (b.meta.cargoId === 'quantum') {
      ctx.strokeStyle = `rgba(45,212,191,${0.25 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r + 8 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (b.meta.cargoId === 'fuel') {
      ctx.fillStyle = '#111318';
      ctx.font = `bold ${Math.round(b.r)}px "Bahnschrift",system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('F', 0, 1);
    }
    if (b.meta.cargoId === 'nanites') {
      ctx.strokeStyle = '#111318';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-b.r * 0.45, 0);
      ctx.lineTo(b.r * 0.45, 0);
      ctx.moveTo(0, -b.r * 0.45);
      ctx.lineTo(0, b.r * 0.45);
      ctx.stroke();
    }
    if (b.meta.cargoId === 'titan') {
      ctx.strokeStyle = `rgba(245,158,11,${0.3 + pulse * 0.5})`;
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 12 + i * 9 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#FFF7ED';
      ctx.font = `bold ${Math.round(b.r * 0.5)}px "Bahnschrift",system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TITAN', 0, 1);
    }
    if (b.meta.golden && b.meta.cargoId === 'alloy') {
      ctx.strokeStyle = `rgba(245,158,11,${0.4 + pulse * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, b.r + 10 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (b.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${b.flash * 0.55})`;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTethers(tethers: Tether[], player: Body, time: number): void {
    const ctx = this.ctx;
    for (const t of tethers) {
      const b = t.body;
      if (!b.active) continue;
      const dx = b.x - player.x;
      const dy = b.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const slack = Math.max(0, t.restLength - d);
      const sag = Math.min(70, slack * 0.35);
      const mx = player.x + dx * 0.5 - ny * sag;
      const my = player.y + dy * 0.5 + nx * sag;
      const tension = t.tension01;
      const color = tensionColor(tension);
      const jitter = tension > 0.55 ? Math.sin(time * 48 + b.id) * tension * 2.2 : 0;

      ctx.save();
      ctx.translate(jitter, jitter * 0.6);
      // outer glow
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.22 + tension * 0.3;
      ctx.lineWidth = 7 + tension * 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
      // core wire
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tension > 0.85 ? '#FEE2E2' : color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
      ctx.restore();

      // grapple anchor
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4 + tension * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPlayer(engine: Engine, time: number): void {
    const ctx = this.ctx;
    const p = engine.player;
    if (!p.active) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(engine.playerFacing);
    ctx.scale(1.28, 1.28);

    // thruster flame
    const thrust = engine.thrustVisual;
    if (thrust > 0.02) {
      const len = 24 + thrust * 38 + Math.sin(time * 40) * 3;
      const g = ctx.createLinearGradient(-22, 0, -22 - len, 0);
      g.addColorStop(0, `rgba(253,224,71,${0.85 * thrust})`);
      g.addColorStop(0.45, `rgba(234,88,12,${0.6 * thrust})`);
      g.addColorStop(1, 'rgba(234,88,12,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-20, -10);
      ctx.lineTo(-24 - len, 0);
      ctx.lineTo(-20, 10);
      ctx.closePath();
      ctx.fill();
    }

    // tug hull: chunky industrial frame with a tow cradle at the nose
    ctx.fillStyle = '#333B48';
    ctx.strokeStyle = '#D7DEE8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(18, -11);
    ctx.lineTo(2, -16);
    ctx.lineTo(-18, -13);
    ctx.lineTo(-24, -6);
    ctx.lineTo(-24, 6);
    ctx.lineTo(-18, 13);
    ctx.lineTo(2, 16);
    ctx.lineTo(18, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // side grapple arms
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-4, -15);
    ctx.lineTo(-2, -25);
    ctx.lineTo(12, -25);
    ctx.moveTo(-4, 15);
    ctx.lineTo(-2, 25);
    ctx.lineTo(12, 25);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(9, -28, 7, 6);
    ctx.fillRect(9, 22, 7, 6);

    // hull plating + amber hazard stripes
    ctx.fillStyle = 'rgba(17,19,24,0.55)';
    ctx.fillRect(-14, -9, 16, 18);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-12, -11, 6, 22);
    ctx.fillStyle = '#EA580C';
    ctx.fillRect(-2, -12, 4, 24);

    // cockpit glass
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(12, -7);
    ctx.lineTo(12, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(204,251,241,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // tether emitter ring at the nose
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(20, 0, 4.5, 0, Math.PI * 2);
    ctx.stroke();

    // engine nozzles
    ctx.fillStyle = '#1F242C';
    ctx.fillRect(-26, -9, 5, 7);
    ctx.fillRect(-26, 2, 5, 7);

    ctx.restore();

    // shield ring when boosting
    if (engine.boostActive) {
      ctx.strokeStyle = `rgba(245,158,11,${0.35 + 0.25 * Math.sin(time * 12)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 44, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawParticles(engine: Engine, _time: number): void {
    const ctx = this.ctx;
    for (const p of engine.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawShockwaves(engine: Engine): void {
    const ctx = this.ctx;
    for (const s of engine.shockwaves) {
      const k = 1 - s.life / s.maxLife;
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, 1 - k) * 0.8;
      ctx.lineWidth = s.width * (1 - k * 0.6);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r0 + (s.r1 - s.r0) * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawPopups(engine: Engine): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const p of engine.popups) {
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.font = `bold ${p.size}px "Bahnschrift","DIN Alternate",system-ui,sans-serif`;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawTarget(engine: Engine, time: number): void {
    const ctx = this.ctx;
    const target = engine.target;
    if (!target || !target.active) return;

    for (const c of engine.targetCandidates) {
      if (!c.active) continue;
      ctx.strokeStyle = 'rgba(45,212,191,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r + 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    const r = target.r + 16;
    const spin = time * 1.2;
    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.rotate(spin);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i / 4) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(r, -7);
      ctx.lineTo(r, 0);
      ctx.lineTo(r + 7, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    const d = Math.hypot(target.x - engine.player.x, target.y - engine.player.y);
    ctx.fillStyle = 'rgba(245,158,11,0.9)';
    ctx.font = 'bold 13px "Bahnschrift","DIN Alternate",system-ui,sans-serif';
    ctx.textAlign = 'center';
    const label = target.meta.cargoId ? CARGO[target.meta.cargoId as CargoId]?.name ?? 'SALVAGE' : 'DEBRIS';
    ctx.fillText(`${label} · ${Math.round(d)}m`, target.x, target.y + r + 22);
  }

  /** Circular radar for the HUD (top-down, north = away from the carrier). */
  drawRadar(ctx: CanvasRenderingContext2D, engine: Engine, size: number): void {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 3;
    const range = engine.radarRange;
    const scanner = engine.save.data.upgrades.scanner ?? 0;
    ctx.clearRect(0, 0, size, size);

    // dial
    ctx.fillStyle = 'rgba(10,12,16,0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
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

    const toRadar = (x: number, y: number): { x: number; y: number; inside: boolean } => {
      const dx = (x - engine.player.x) / range;
      const dy = (y - engine.player.y) / range;
      const d = Math.hypot(dx, dy);
      const clipped = d > 1 ? 1 / d : 1;
      return { x: cx + dx * radius * clipped, y: cy + dy * radius * clipped, inside: d <= 1 };
    };

    // zone boundary ring intersecting radar
    const distFromCarrier = Math.hypot(engine.player.x, engine.player.y);
    const zone = zoneAt(distFromCarrier);
    ctx.strokeStyle = hexA(zone.color, 0.5);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const boundaryR = (zone.to - distFromCarrier) / range;
    if (boundaryR > 0 && boundaryR < 1) {
      ctx.arc(cx, cy, radius * boundaryR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // carrier
    const carrier = toRadar(CARRIER.x, CARRIER.y);
    ctx.fillStyle = carrier.inside ? '#F59E0B' : 'rgba(245,158,11,0.6)';
    ctx.beginPath();
    ctx.rect(carrier.x - 4, carrier.y - 4, 8, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,158,11,0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(carrier.x, carrier.y);
    ctx.stroke();

    // hazards
    ctx.fillStyle = '#EF4444';
    for (const t of engine.hazards.turrets) {
      if (!t.alive) continue;
      const p = toRadar(t.x, t.y);
      if (!p.inside) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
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

    // rare relics (scanner level widens the radar but pings are always shown)
    for (const b of engine.world.bodies) {
      if (!b.active) continue;
      const cid = b.meta.cargoId as CargoId | undefined;
      if (!cid) continue;
      const def = CARGO[cid];
      if (!def?.rarity && !(cid === 'vault' && scanner >= 2)) continue;
      const p = toRadar(b.x, b.y);
      if (!p.inside && scanner < 1) continue;
      ctx.fillStyle = cid === 'titan' ? '#F59E0B' : '#2DD4BF';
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

    // player arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(engine.playerFacing);
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // compass labels
    ctx.fillStyle = 'rgba(148,163,184,0.75)';
    ctx.font = 'bold 9px "Bahnschrift",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 11);
    ctx.fillText('CARRIER', cx, size - 6);
  }
}

function hexA(hex: string, alpha: number): string {
  if (hex.startsWith('rgb')) return hex;
  const p = parseInt(hex.slice(1), 16);
  const r = (p >> 16) & 255;
  const g = (p >> 8) & 255;
  const b = p & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}
