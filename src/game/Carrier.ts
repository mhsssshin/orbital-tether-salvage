/** Carrier — the salvage mothership: airlock, tractor beam and dock geometry. */

export const CARRIER = {
  x: 0,
  y: 0,
  /** physical hull half extents (visual) */
  hw: 190,
  hh: 132,
  /** recovery / tractor beam radius where cargo is settled */
  recoveryRadius: 225,
  /** how close the ship must be for the dock prompt */
  dockRadius: 300,
  /** launch position, just outside the airlock */
  spawnX: 0,
  spawnY: -232,
};

export class Carrier {
  x = CARRIER.x;
  y = CARRIER.y;
  recoveryRadius = CARRIER.recoveryRadius;
  dockRadius = CARRIER.dockRadius;
  spin = 0;
  pulse = 0;
  beamFlash = 0;

  update(dt: number): void {
    this.spin += dt * 0.12;
    this.pulse += dt;
    if (this.beamFlash > 0) this.beamFlash = Math.max(0, this.beamFlash - dt * 1.6);
  }

  get spawn(): { x: number; y: number } {
    return { x: CARRIER.spawnX, y: CARRIER.spawnY };
  }

  distanceTo(x: number, y: number): number {
    return Math.hypot(x - this.x, y - this.y);
  }

  inRecovery(x: number, y: number, slack = 0): boolean {
    return this.distanceTo(x, y) <= this.recoveryRadius + slack;
  }

  inDock(x: number, y: number): boolean {
    return this.distanceTo(x, y) <= this.dockRadius;
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const { x, y } = this;

    // recovery tractor beam
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
    const rr = this.recoveryRadius;
    const g = ctx.createRadialGradient(x, y, rr * 0.25, x, y, rr);
    g.addColorStop(0, `rgba(45,212,191,${0.16 + this.beamFlash * 0.25})`);
    g.addColorStop(0.65, `rgba(45,212,191,${0.06 + pulse * 0.03})`);
    g.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(45,212,191,${0.3 + pulse * 0.25})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // rotating docking ring
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.spin);
    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 168, i * (Math.PI / 2) + 0.16, i * (Math.PI / 2) + 0.95);
      ctx.stroke();
    }
    ctx.restore();

    // main hull
    ctx.save();
    ctx.translate(x, y);
    const hw = CARRIER.hw;
    const hh = CARRIER.hh;

    ctx.fillStyle = '#1A1E26';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 3;
    roundRect(ctx, -hw, -hh, hw * 2, hh * 2, 22);
    ctx.fill();
    ctx.stroke();

    // brushed steel panels
    ctx.fillStyle = 'rgba(148,163,184,0.09)';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(-hw + 18 + ((i * 71) % (hw * 2 - 60)), -hh + 16, 46, hh * 2 - 32);
    }

    // warning stripe band
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, -hw, -hh + 10, hw * 2, 14, 4);
    ctx.clip();
    for (let i = -hw; i < hw; i += 26) {
      ctx.fillStyle = i % 52 === 0 ? '#F59E0B' : '#111318';
      ctx.save();
      ctx.translate(i, -hh + 10);
      ctx.rotate(-0.5);
      ctx.fillRect(0, -20, 13, 60);
      ctx.restore();
    }
    ctx.restore();

    // airlock
    ctx.fillStyle = '#0C0F14';
    roundRect(ctx, -54, hh - 34, 108, 42, 8);
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = `rgba(245,158,11,${0.35 + 0.35 * Math.sin(time * 4)})`;
    ctx.fillRect(-40, hh - 22, 80, 6);

    // carrier label
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 20px "Bahnschrift","DIN Alternate",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SALVAGE CARRIER', 0, -hh + 62);
    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 13px "Bahnschrift","DIN Alternate",system-ui,sans-serif';
    ctx.fillText('TRACTOR BEAM ONLINE', 0, -hh + 82);

    // antenna lights
    const blink = (time * 2) % 1 > 0.5;
    ctx.fillStyle = blink ? '#EF4444' : '#5B2121';
    ctx.beginPath();
    ctx.arc(-hw + 18, -hh + 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = blink ? '#5B2121' : '#EF4444';
    ctx.beginPath();
    ctx.arc(hw - 18, -hh + 0, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
