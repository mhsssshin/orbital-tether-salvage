/**
 * Sprites — procedurally painted, pre-rendered art for Orbital Tether.
 *
 * Every sprite is painted once at start-up into an offscreen canvas at 2×
 * resolution (gradients, bevels, rim light, grime, panel lines, decals) and
 * then blitted with drawImage each frame. That keeps the "hand-painted" look
 * at zero per-frame cost and with no image downloads.
 */

export interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
}

const SS = 2; // supersample factor

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SS);
  c.height = Math.ceil(h * SS);
  const ctx = c.getContext('2d')!;
  ctx.scale(SS, SS);
  ctx.translate(w / 2, h / 2);
  return [c, ctx];
}

function make(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Sprite {
  const [c, ctx] = canvas(w, h);
  paint(ctx);
  return { c, w, h };
}

export function blit(ctx: CanvasRenderingContext2D, s: Sprite, x = 0, y = 0, scale = 1): void {
  ctx.drawImage(s.c, x - (s.w * scale) / 2, y - (s.h * scale) / 2, s.w * scale, s.h * scale);
}

export function blitWH(ctx: CanvasRenderingContext2D, s: Sprite, w: number, h: number): void {
  ctx.drawImage(s.c, -w / 2, -h / 2, w, h);
}

// ------------------------------------------------------------------ helpers

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function poly(ctx: CanvasRenderingContext2D, pts: number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function lin(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function rad(ctx: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, stops: [number, string][], fx = x, fy = y): CanvasGradient {
  const g = ctx.createRadialGradient(fx, fy, r0, x, y, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** fine speckle grime inside the current clip */
function grime(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, amount = 0.08, n = 260): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w;
    const y = (r() - 0.5) * h;
    const s = r() * 1.6 + 0.3;
    ctx.fillStyle = r() > 0.5 ? `rgba(0,0,0,${amount * (0.5 + r())})` : `rgba(255,255,255,${amount * 0.5 * r()})`;
    ctx.fillRect(x, y, s, s);
  }
}

function rivet(ctx: CanvasRenderingContext2D, x: number, y: number, r = 1.4): void {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(x + 0.4, y + 0.5, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(235,240,248,0.85)';
  ctx.beginPath();
  ctx.arc(x - 0.2, y - 0.2, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
}

function hazardStripes(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step = 7, a = '#F5A524', b = '#15171C'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = b;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = a;
  for (let i = -h * 2; i < w + h * 2; i += step * 2) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + step, y + h);
    ctx.lineTo(x + i + step + h, y);
    ctx.lineTo(x + i + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x, y, w, Math.max(1, h * 0.25));
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x, y + h * 0.75, w, h * 0.25);
  ctx.restore();
}

function shadeHex(hex: string, k: number): string {
  const p = parseInt(hex.slice(1), 16);
  let r = (p >> 16) & 255;
  let g = (p >> 8) & 255;
  let b = p & 255;
  if (k >= 0) {
    r += (255 - r) * k;
    g += (255 - g) * k;
    b += (255 - b) * k;
  } else {
    r *= 1 + k;
    g *= 1 + k;
    b *= 1 + k;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function hexA(hex: string, alpha: number): string {
  if (hex.startsWith('rgb')) return hex;
  const p = parseInt(hex.slice(1), 16);
  return `rgba(${(p >> 16) & 255},${(p >> 8) & 255},${p & 255},${alpha})`;
}

// periodic value noise for tileable textures
function makeNoise(period: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  const at = (x: number, y: number) => grid[((y % period) + period) % period * period + (((x % period) + period) % period)];
  const fade = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = fade(x - xi);
    const yf = fade(y - yi);
    const a = at(xi, yi);
    const b = at(xi + 1, yi);
    const c = at(xi, yi + 1);
    const d = at(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

// ------------------------------------------------------------------ atlas

export class SpriteAtlas {
  player!: Sprite;
  rocks: Sprite[] = [];
  rocksWarm: Sprite[] = [];
  wrecks: Sprite[] = [];
  cargo: Record<string, Sprite> = {};
  turretBase!: Sprite;
  turretBarrel!: Sprite;
  turretDead!: Sprite;
  drone!: Sprite;
  guardian!: Sprite;
  mine!: Sprite;
  carrier!: Sprite;
  well!: Sprite;
  glow!: Sprite;
  flame!: Sprite;
  smoke!: Sprite;
  cracks!: Sprite;
  nebula!: HTMLCanvasElement;
  starsFar!: HTMLCanvasElement;
  starsNear!: HTMLCanvasElement;
  planet!: Sprite;
  private tinted = new Map<string, Sprite>();

  constructor() {
    this.glow = make(64, 64, (ctx) => {
      ctx.fillStyle = rad(ctx, 0, 0, 0, 32, [
        [0, 'rgba(255,255,255,1)'],
        [0.2, 'rgba(255,255,255,0.55)'],
        [0.5, 'rgba(255,255,255,0.14)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
      ctx.fillRect(-32, -32, 64, 64);
    });
    this.smoke = make(64, 64, (ctx) => {
      const r = rng(9);
      for (let i = 0; i < 9; i++) {
        const x = (r() - 0.5) * 22;
        const y = (r() - 0.5) * 22;
        ctx.fillStyle = rad(ctx, x, y, 0, 18, [
          [0, 'rgba(255,255,255,0.32)'],
          [1, 'rgba(255,255,255,0)'],
        ]);
        ctx.fillRect(-32, -32, 64, 64);
      }
    });
    this.flame = make(96, 32, (ctx) => {
      ctx.fillStyle = lin(ctx, 48, 0, -48, 0, [
        [0, 'rgba(255,255,255,1)'],
        [0.15, 'rgba(255,236,170,0.95)'],
        [0.45, 'rgba(255,140,40,0.7)'],
        [0.8, 'rgba(220,60,20,0.25)'],
        [1, 'rgba(220,60,20,0)'],
      ]);
      ctx.beginPath();
      ctx.moveTo(48, -12);
      ctx.quadraticCurveTo(0, -10, -48, 0);
      ctx.quadraticCurveTo(0, 10, 48, 12);
      ctx.closePath();
      ctx.fill();
    });
    this.player = this.paintPlayer();
    for (let i = 0; i < 6; i++) this.rocks.push(this.paintRock(i, false));
    for (let i = 0; i < 6; i++) this.rocksWarm.push(this.paintRock(i + 20, true));
    for (let i = 0; i < 3; i++) this.wrecks.push(this.paintWreck(i));
    this.paintCargo();
    this.paintTurret();
    this.drone = this.paintDrone(false);
    this.guardian = this.paintDrone(true);
    this.mine = this.paintMine();
    this.carrier = this.paintCarrier();
    this.well = this.paintWell();
    this.cracks = this.paintCracks();
    this.planet = this.paintPlanet();
    this.nebula = this.paintNebula();
    this.starsFar = this.paintStars(512, 140, 0.9, 11);
    this.starsNear = this.paintStars(512, 46, 1.8, 23);
  }

  /** glow sprite tinted to a colour (cached) */
  glowOf(color: string): Sprite {
    let s = this.tinted.get(color);
    if (!s) {
      s = make(64, 64, (ctx) => {
        ctx.drawImage(this.glow.c, -32, -32, 64, 64);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = color;
        ctx.fillRect(-32, -32, 64, 64);
      });
      this.tinted.set(color, s);
    }
    return s;
  }

  // ---------------------------------------------------------------- player

  private paintPlayer(): Sprite {
    return make(96, 84, (ctx) => {
      // drop shadow
      ctx.save();
      ctx.translate(2, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      poly(ctx, [38, 0, 22, -14, 2, -20, -22, -16, -30, -8, -30, 8, -22, 16, 2, 20, 22, 14]);
      ctx.fill();
      ctx.restore();

      // grapple arms (behind hull)
      for (const s of [-1, 1]) {
        ctx.strokeStyle = '#1B2029';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, s * 16);
        ctx.lineTo(-2, s * 31);
        ctx.lineTo(16, s * 31);
        ctx.stroke();
        ctx.strokeStyle = lin(ctx, 0, s * 26, 0, s * 36, [
          [0, '#C9D2DE'],
          [1, '#6B7686'],
        ]);
        ctx.lineWidth = 4;
        ctx.stroke();
        // claw
        ctx.fillStyle = lin(ctx, 12, s * 27, 24, s * 35, [
          [0, '#FFC94D'],
          [1, '#D9800B'],
        ]);
        rr(ctx, 12, s * 31 - 5, 12, 10, 2);
        ctx.fill();
        ctx.strokeStyle = '#3A2604';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#2B1A03';
        ctx.fillRect(20, s * 31 - 1.2, 5, 2.4);
      }

      // engine pods
      for (const s of [-1, 1]) {
        ctx.fillStyle = lin(ctx, -34, s * 4, -34, s * 14, [
          [0, '#5A6474'],
          [1, '#252B35'],
        ]);
        rr(ctx, -36, s > 0 ? 2 : -12, 18, 10, 3);
        ctx.fill();
        ctx.strokeStyle = '#0E1116';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = rad(ctx, -37, s * 7, 0, 6, [
          [0, '#FFB357'],
          [0.5, '#7A2E0A'],
          [1, '#18110C'],
        ]);
        ctx.beginPath();
        ctx.ellipse(-36, s * 7, 2.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // main hull
      const hull = [38, 0, 22, -14, 2, -20, -22, -16, -30, -8, -30, 8, -22, 16, 2, 20, 22, 14];
      poly(ctx, hull);
      ctx.fillStyle = lin(ctx, 0, -20, 0, 20, [
        [0, '#8C98AA'],
        [0.35, '#545F70'],
        [0.7, '#363E4B'],
        [1, '#1D222B'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      grime(ctx, 70, 44, 3, 0.12, 320);
      // panel seams
      ctx.strokeStyle = 'rgba(10,12,16,0.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(-14, 18);
      ctx.moveTo(6, -20);
      ctx.lineTo(6, 20);
      ctx.moveTo(-30, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(-13, -18);
      ctx.lineTo(-13, 18);
      ctx.moveTo(7, -20);
      ctx.lineTo(7, 20);
      ctx.stroke();
      // hazard band
      hazardStripes(ctx, -12, -22, 7, 44, 3.5);
      // orange cargo stripe
      ctx.fillStyle = lin(ctx, 0, -20, 0, 20, [
        [0, '#FF8A3D'],
        [1, '#A63A08'],
      ]);
      ctx.fillRect(-2, -22, 4, 44);
      // top rim light
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, -15);
      ctx.lineTo(2, -19);
      ctx.lineTo(22, -13);
      ctx.stroke();
      ctx.restore();
      poly(ctx, hull);
      ctx.strokeStyle = '#0B0D12';
      ctx.lineWidth = 2;
      ctx.stroke();

      // vents & rivets
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#14171D';
        rr(ctx, -27 + i * 4.5, -5, 2.6, 10, 1);
        ctx.fill();
      }
      rivet(ctx, -20, -11);
      rivet(ctx, -20, 11);
      rivet(ctx, 14, -10);
      rivet(ctx, 14, 10);

      // cockpit canopy
      poly(ctx, [32, 0, 15, -9, 10, -6, 10, 6, 15, 9]);
      ctx.fillStyle = lin(ctx, 10, -9, 30, 9, [
        [0, '#0B3B44'],
        [0.4, '#16A3A0'],
        [0.75, '#5EEAD4'],
        [1, '#0C4D52'],
      ]);
      ctx.fill();
      ctx.strokeStyle = '#06181B';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      poly(ctx, [27, -1.5, 16, -7, 14, -5.5, 24, -0.5]);
      ctx.fill();

      // emitter ring at the nose
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(36, 0, 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(36, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();

      // decal
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = 'bold 5px Oxanium, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OT-7', -21, 2);
    });
  }

  // ---------------------------------------------------------------- rocks

  private paintRock(seed: number, warm: boolean): Sprite {
    const R = 44;
    return make(R * 2 + 8, R * 2 + 8, (ctx) => {
      const r = rng(seed * 977 + 13);
      const n = 15;
      const pts: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = 0.74 + r() * 0.26;
        pts.push(Math.cos(a) * R * k, Math.sin(a) * R * k);
      }
      const base = warm ? ['#A08A70', '#6E5B48', '#3B3027', '#1E1814'] : ['#9AA3B1', '#626B79', '#363C47', '#1A1D23'];
      ctx.save();
      ctx.translate(3, 4);
      poly(ctx, pts);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fill();
      ctx.restore();

      poly(ctx, pts);
      ctx.fillStyle = rad(ctx, 0, 0, 2, R * 1.05, [
        [0, base[0]],
        [0.45, base[1]],
        [0.85, base[2]],
        [1, base[3]],
      ], -R * 0.35, -R * 0.4);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // facets
      for (let i = 0; i < 7; i++) {
        const a = r() * Math.PI * 2;
        const d = r() * R * 0.6;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const s = 8 + r() * 16;
        ctx.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)';
        poly(ctx, [x - s, y, x, y - s * 0.7, x + s * 0.8, y + s * 0.2, x, y + s * 0.6]);
        ctx.fill();
      }
      // craters
      const cn = 4 + Math.floor(r() * 4);
      for (let i = 0; i < cn; i++) {
        const a = r() * Math.PI * 2;
        const d = r() * R * 0.62;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const cr = 3 + r() * 9;
        ctx.fillStyle = rad(ctx, x, y, 0, cr, [
          [0, 'rgba(0,0,0,0.5)'],
          [0.75, 'rgba(0,0,0,0.3)'],
          [1, 'rgba(0,0,0,0)'],
        ], x - cr * 0.3, y - cr * 0.3);
        ctx.beginPath();
        ctx.arc(x, y, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, cr, 0.2 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
      grime(ctx, R * 2, R * 2, seed + 5, 0.14, 500);
      // rim light (top-left) and core shadow (bottom-right)
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.translate(2, 2);
      poly(ctx, pts);
      ctx.stroke();
      ctx.restore();
      poly(ctx, pts);
      ctx.strokeStyle = 'rgba(8,9,12,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // ice / ore glints
      for (let i = 0; i < 3; i++) {
        const a = r() * Math.PI * 2;
        const d = r() * R * 0.5;
        ctx.fillStyle = warm ? 'rgba(255,190,110,0.8)' : 'rgba(170,230,255,0.75)';
        ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.6, 1.6);
      }
    });
  }

  private paintWreck(seed: number): Sprite {
    const W = 104;
    const H = 60;
    return make(W + 8, H + 8, (ctx) => {
      const r = rng(seed * 31 + 7);
      // jagged hull section
      const pts = [
        -W / 2, -H / 2 + 6, -W / 2 + 18, -H / 2, W / 2 - 22, -H / 2, W / 2 - 10, -H / 2 + 8 + r() * 6,
        W / 2, -6, W / 2 - 6, 4, W / 2, H / 2 - 10, W / 2 - 16, H / 2, -W / 2 + 10, H / 2, -W / 2, H / 2 - 12,
      ];
      poly(ctx, pts);
      ctx.fillStyle = lin(ctx, 0, -H / 2, 0, H / 2, [
        [0, '#6A7586'],
        [0.5, '#3A4250'],
        [1, '#1C2028'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // ribs
      for (let i = 0; i < 6; i++) {
        const x = -W / 2 + 10 + i * 16;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, -H / 2, 5, H);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, -H / 2, 1.2, H);
      }
      // burned breach
      ctx.fillStyle = rad(ctx, W * 0.18, 4, 0, 26, [
        [0, 'rgba(10,8,6,0.95)'],
        [0.5, 'rgba(60,24,8,0.6)'],
        [1, 'rgba(0,0,0,0)'],
      ]);
      ctx.fillRect(-W / 2, -H / 2, W, H);
      ctx.fillStyle = 'rgba(255,120,40,0.55)';
      ctx.fillRect(W * 0.18 - 2, 2, 4, 2);
      hazardStripes(ctx, -W / 2, H / 2 - 9, W * 0.45, 6, 4);
      grime(ctx, W, H, seed + 40, 0.16, 500);
      ctx.restore();
      poly(ctx, pts);
      ctx.strokeStyle = '#090B0F';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 5; i++) rivet(ctx, -W / 2 + 14 + i * 18, -H / 2 + 5, 1.2);
      // dangling cable
      ctx.strokeStyle = '#B24A10';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 6, 2);
      ctx.quadraticCurveTo(W / 2 + 2, 10, W / 2 - 2, 20);
      ctx.stroke();
    });
  }

  // ---------------------------------------------------------------- cargo

  private crate(w: number, h: number, body: [string, string, string], trim: string, label: string, seed: number): Sprite {
    return make(w + 8, h + 8, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      rr(ctx, -w / 2 + 2, -h / 2 + 3, w, h, 4);
      ctx.fill();
      rr(ctx, -w / 2, -h / 2, w, h, 4);
      ctx.fillStyle = lin(ctx, 0, -h / 2, 0, h / 2, [
        [0, body[0]],
        [0.5, body[1]],
        [1, body[2]],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // inner panel
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.2;
      rr(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 2);
      ctx.stroke();
      // cross braces
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 5, -h / 2 + 5);
      ctx.lineTo(w / 2 - 5, h / 2 - 5);
      ctx.moveTo(w / 2 - 5, -h / 2 + 5);
      ctx.lineTo(-w / 2 + 5, h / 2 - 5);
      ctx.stroke();
      grime(ctx, w, h, seed, 0.1, 140);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(-w / 2, -h / 2, w, 2);
      ctx.restore();
      // corner trims
      ctx.fillStyle = trim;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(sx * w / 2, sy * h / 2);
        ctx.lineTo(sx * (w / 2 - 7), sy * h / 2);
        ctx.lineTo(sx * w / 2, sy * (h / 2 - 7));
        ctx.closePath();
        ctx.fill();
      }
      rr(ctx, -w / 2, -h / 2, w, h, 4);
      ctx.strokeStyle = '#0A0C10';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (label) {
        ctx.fillStyle = 'rgba(12,14,18,0.82)';
        rr(ctx, -9, -5, 18, 10, 2);
        ctx.fill();
        ctx.fillStyle = trim;
        ctx.font = '800 7px Oxanium, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.5);
      }
    });
  }

  private paintCargo(): void {
    const c = this.cargo;
    c.alloy = this.crate(34, 30, ['#B9C3D0', '#7D8899', '#4A5361'], '#E2E8F0', 'AL', 1);
    c.golden = this.crate(46, 40, ['#FFE08A', '#E3A21A', '#8F5A06'], '#FFF7D6', '★', 2);

    // vault — heavy armoured safe with lock wheel
    c.vault = make(60, 52, (ctx) => {
      const w = 50;
      const h = 42;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      rr(ctx, -w / 2 + 2, -h / 2 + 3, w, h, 5);
      ctx.fill();
      rr(ctx, -w / 2, -h / 2, w, h, 5);
      ctx.fillStyle = lin(ctx, 0, -h / 2, 0, h / 2, [
        [0, '#7B8798'],
        [0.5, '#475161'],
        [1, '#232831'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      hazardStripes(ctx, -w / 2, -h / 2, w, 5, 4);
      hazardStripes(ctx, -w / 2, h / 2 - 5, w, 5, 4);
      grime(ctx, w, h, 77, 0.12, 200);
      ctx.restore();
      rr(ctx, -w / 2, -h / 2, w, h, 5);
      ctx.strokeStyle = '#08090C';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (const [x, y] of [[-20, -12], [20, -12], [-20, 12], [20, 12]]) rivet(ctx, x, y, 1.8);
      // lock wheel
      ctx.fillStyle = rad(ctx, 0, 0, 0, 12, [
        [0, '#3A404C'],
        [1, '#14171C'],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F5A524';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.lineTo(-Math.cos(a) * 8, -Math.sin(a) * 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#F5A524';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
    c.vaultOpen = make(60, 52, (ctx) => {
      ctx.drawImage(c.vault.c, -30, -26, 60, 52);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rad(ctx, 0, 0, 0, 16, [
        [0, 'rgba(255,214,120,0.95)'],
        [1, 'rgba(255,160,40,0)'],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
    });

    // cryo canister — capsule with frosted glass window
    c.cryo = make(48, 40, (ctx) => {
      const L = 38;
      const R = 14;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      rr(ctx, -L / 2 + 2, -R + 3, L, R * 2, R);
      ctx.fill();
      rr(ctx, -L / 2, -R, L, R * 2, R);
      ctx.fillStyle = lin(ctx, 0, -R, 0, R, [
        [0, '#E6F4FF'],
        [0.4, '#8FB7D1'],
        [1, '#2F4A5E'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // glass window
      rr(ctx, -10, -8, 20, 16, 4);
      ctx.fillStyle = lin(ctx, 0, -8, 0, 8, [
        [0, '#BFF2FF'],
        [0.5, '#38BDF8'],
        [1, '#0C4A6E'],
      ]);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(-8, -6.5, 12, 2);
      // frost specks
      const r = rng(4);
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.5})`;
        ctx.fillRect(-10 + r() * 20, -8 + r() * 16, 1, 1);
      }
      // end caps
      ctx.fillStyle = lin(ctx, 0, -R, 0, R, [
        [0, '#5B6676'],
        [1, '#1E232B'],
      ]);
      ctx.fillRect(-L / 2, -R, 7, R * 2);
      ctx.fillRect(L / 2 - 7, -R, 7, R * 2);
      ctx.fillStyle = '#F5A524';
      ctx.fillRect(-L / 2 + 7, -R, 1.5, R * 2);
      ctx.fillRect(L / 2 - 8.5, -R, 1.5, R * 2);
      ctx.restore();
      rr(ctx, -L / 2, -R, L, R * 2, R);
      ctx.strokeStyle = '#081018';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });

    // volatile drum — top-down barrel
    c.drum = make(42, 42, (ctx) => {
      const R = 17;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(2, 3, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rad(ctx, 0, 0, 1, R, [
        [0, '#FF7A3D'],
        [0.6, '#C2410C'],
        [1, '#5C1C04'],
      ], -5, -6);
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      // hazard ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.arc(0, 0, R - 4, 0, Math.PI * 2, true);
      ctx.clip();
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 ? '#15171C' : '#FFC23D';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, (i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // ribs
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, R - 8, 0, Math.PI * 2);
      ctx.stroke();
      // cap + flame icon
      ctx.fillStyle = '#2A2E36';
      ctx.beginPath();
      ctx.arc(5, -5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFE7A3';
      ctx.beginPath();
      ctx.moveTo(-2, 6);
      ctx.quadraticCurveTo(-7, 0, -1, -6);
      ctx.quadraticCurveTo(-1, -1, 3, 1);
      ctx.quadraticCurveTo(4, 5, -2, 6);
      ctx.fill();
      ctx.strokeStyle = '#2A0E02';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-6, -8, 5, 2.4, -0.6, 0, Math.PI * 2);
      ctx.fill();
    });

    // quantum core — glowing sphere in a cage
    c.quantum = make(56, 56, (ctx) => {
      const R = 22;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rad(ctx, 0, 0, 0, 28, [
        [0, 'rgba(94,234,212,0.5)'],
        [1, 'rgba(94,234,212,0)'],
      ]);
      ctx.fillRect(-28, -28, 56, 56);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rad(ctx, 0, 0, 0, R, [
        [0, '#FFFFFF'],
        [0.25, '#A7F3E9'],
        [0.6, '#14B8A6'],
        [1, '#053B37'],
      ], -6, -6);
      ctx.beginPath();
      ctx.arc(0, 0, R - 3, 0, Math.PI * 2);
      ctx.fill();
      // cage
      ctx.strokeStyle = '#1B2028';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#A9B4C2';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = lin(ctx, R - 4, 0, R + 4, 0, [
          [0, '#C7D0DC'],
          [1, '#4B5563'],
        ]);
        rr(ctx, R - 5, -4, 9, 8, 2);
        ctx.fill();
        ctx.strokeStyle = '#0B0D12';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(220,255,250,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, R - 4, (R - 4) * 0.35, 0.5, 0, Math.PI * 2);
      ctx.stroke();
    });

    // fuel pod
    c.fuel = make(40, 40, (ctx) => {
      const R = 15;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rad(ctx, 0, 0, 0, 20, [
        [0, 'rgba(250,204,21,0.45)'],
        [1, 'rgba(250,204,21,0)'],
      ]);
      ctx.fillRect(-20, -20, 40, 40);
      ctx.globalCompositeOperation = 'source-over';
      poly(ctx, [0, -R, R * 0.87, -R / 2, R * 0.87, R / 2, 0, R, -R * 0.87, R / 2, -R * 0.87, -R / 2]);
      ctx.fillStyle = lin(ctx, 0, -R, 0, R, [
        [0, '#FFF3A8'],
        [0.5, '#EAB308'],
        [1, '#7A5A03'],
      ]);
      ctx.fill();
      ctx.strokeStyle = '#2A1F02';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#231A02';
      poly(ctx, [2, -9, -5, 1, 0, 1, -2, 9, 5, -2, 0, -2]);
      ctx.fill();
    });

    // repair nanites
    c.nanites = make(40, 40, (ctx) => {
      const R = 14;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rad(ctx, 0, 0, 0, 20, [
        [0, 'rgba(74,222,128,0.45)'],
        [1, 'rgba(74,222,128,0)'],
      ]);
      ctx.fillRect(-20, -20, 40, 40);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rad(ctx, 0, 0, 1, R, [
        [0, '#D9FBE5'],
        [0.5, '#22C55E'],
        [1, '#0B4A23'],
      ], -4, -5);
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#04200F';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#F0FFF4';
      rr(ctx, -2.5, -8, 5, 16, 1.5);
      ctx.fill();
      rr(ctx, -8, -2.5, 16, 5, 1.5);
      ctx.fill();
    });

    // titan reactor core — the landmark
    c.titan = make(120, 120, (ctx) => {
      const R = 46;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.arc(3, 4, R, 0, Math.PI * 2);
      ctx.fill();
      const hex: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        hex.push(Math.cos(a) * R, Math.sin(a) * R);
      }
      poly(ctx, hex);
      ctx.fillStyle = lin(ctx, 0, -R, 0, R, [
        [0, '#8F9AAB'],
        [0.5, '#424B59'],
        [1, '#1A1E25'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      grime(ctx, R * 2, R * 2, 99, 0.12, 500);
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * Math.PI * 2);
        hazardStripes(ctx, R * 0.62, -6, R * 0.4, 12, 4);
        ctx.restore();
      }
      ctx.restore();
      poly(ctx, hex);
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = 3;
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        rivet(ctx, Math.cos(a) * (R - 6), Math.sin(a) * (R - 6), 2.2);
      }
      // reactor eye
      ctx.fillStyle = '#0E1013';
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rad(ctx, 0, 0, 0, 24, [
        [0, '#FFFFFF'],
        [0.2, '#FFE9A8'],
        [0.5, '#F59E0B'],
        [0.85, '#9A3412'],
        [1, '#2A0F05'],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,10,2,0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i / 3) * Math.PI * 2);
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.lineTo(0, 22);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = '#C9D2DE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  private paintCracks(): Sprite {
    return make(48, 40, (ctx) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.2;
      const r = rng(55);
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        let x = (r() - 0.5) * 6;
        let y = (r() - 0.5) * 6;
        ctx.moveTo(x, y);
        const a0 = r() * Math.PI * 2;
        for (let i = 0; i < 5; i++) {
          const a = a0 + (r() - 0.5) * 1.2;
          x += Math.cos(a) * 4;
          y += Math.sin(a) * 4;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    });
  }

  // ---------------------------------------------------------------- hazards

  private paintTurret(): void {
    const base = (dead: boolean) =>
      make(84, 72, (ctx) => {
        const w = 64;
        const h = 52;
        const oct = [-w / 2 + 10, -h / 2, w / 2 - 10, -h / 2, w / 2, -h / 2 + 10, w / 2, h / 2 - 10, w / 2 - 10, h / 2, -w / 2 + 10, h / 2, -w / 2, h / 2 - 10, -w / 2, -h / 2 + 10];
        ctx.save();
        ctx.translate(3, 4);
        poly(ctx, oct);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fill();
        ctx.restore();
        poly(ctx, oct);
        ctx.fillStyle = lin(ctx, 0, -h / 2, 0, h / 2, dead
          ? [[0, '#3A3F48'], [1, '#121418']]
          : [[0, '#6F7A8B'], [0.5, '#3B4350'], [1, '#1A1E25']]);
        ctx.fill();
        ctx.save();
        ctx.clip();
        hazardStripes(ctx, -w / 2, h / 2 - 8, w, 8, 5, dead ? '#5A3A12' : '#E8473D', '#15171C');
        grime(ctx, w, h, dead ? 8 : 6, 0.16, 300);
        if (dead) {
          ctx.fillStyle = rad(ctx, 4, -2, 0, 26, [
            [0, 'rgba(0,0,0,0.9)'],
            [1, 'rgba(0,0,0,0)'],
          ]);
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        ctx.restore();
        poly(ctx, oct);
        ctx.strokeStyle = '#07080B';
        ctx.lineWidth = 2;
        ctx.stroke();
        for (const [x, y] of [[-24, -16], [24, -16], [-24, 14], [24, 14]]) rivet(ctx, x, y, 1.6);
        // turret ring
        ctx.fillStyle = dead ? '#1A1C20' : rad(ctx, 0, 0, 0, 17, [
          [0, '#59626F'],
          [1, '#1E232A'],
        ]);
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0B0D10';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (dead) {
          ctx.strokeStyle = 'rgba(255,110,40,0.7)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-10, -8);
          ctx.lineTo(-2, 0);
          ctx.lineTo(-6, 9);
          ctx.moveTo(4, -10);
          ctx.lineTo(8, 4);
          ctx.stroke();
        }
      });
    this.turretBase = base(false);
    this.turretDead = base(true);
    this.turretBarrel = make(72, 30, (ctx) => {
      ctx.translate(-22, 0);
      // housing
      ctx.fillStyle = lin(ctx, 0, -12, 0, 12, [
        [0, '#A8B2C0'],
        [0.5, '#5A6372'],
        [1, '#262B33'],
      ]);
      rr(ctx, -12, -12, 26, 24, 5);
      ctx.fill();
      ctx.strokeStyle = '#08090C';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // twin barrels
      for (const y of [-5, 5]) {
        ctx.fillStyle = lin(ctx, 0, y - 3, 0, y + 3, [
          [0, '#D5DCE5'],
          [1, '#4B5563'],
        ]);
        rr(ctx, 10, y - 3, 40, 6, 2);
        ctx.fill();
        ctx.strokeStyle = '#0A0C0F';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#E8473D';
        ctx.fillRect(44, y - 3.5, 6, 7);
      }
      // sensor eye
      ctx.fillStyle = rad(ctx, 0, 0, 0, 6, [
        [0, '#FFE1DE'],
        [0.4, '#F43F5E'],
        [1, '#4C0519'],
      ]);
      ctx.beginPath();
      ctx.arc(1, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private paintDrone(guardian: boolean): Sprite {
    const R = guardian ? 26 : 18;
    return make(R * 2 + 24, R * 2 + 24, (ctx) => {
      const body = guardian ? ['#B4505A', '#6B1E26', '#2A0A0E'] : ['#9AA5B5', '#4A5363', '#1C2129'];
      // rotor arms
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i / 4) * Math.PI * 2 + Math.PI / 4);
        ctx.fillStyle = '#20252D';
        rr(ctx, R * 0.4, -2.5, R * 0.75, 5, 2);
        ctx.fill();
        ctx.fillStyle = rad(ctx, R * 1.15, 0, 0, R * 0.38, [
          [0, 'rgba(180,200,220,0.4)'],
          [1, 'rgba(180,200,220,0.05)'],
        ]);
        ctx.beginPath();
        ctx.arc(R * 1.15, 0, R * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(10,12,16,0.8)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      const hex: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        hex.push(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85);
      }
      poly(ctx, hex);
      ctx.fillStyle = rad(ctx, 0, 0, 1, R, [
        [0, body[0]],
        [0.6, body[1]],
        [1, body[2]],
      ], -R * 0.3, -R * 0.35);
      ctx.fill();
      ctx.strokeStyle = '#06070A';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.55, Math.PI * 1.05, Math.PI * 1.7);
      ctx.stroke();
      if (guardian) {
        hazardStripes(ctx, -R * 0.6, R * 0.35, R * 1.2, 4, 3, '#F5A524');
      }
      // visor
      ctx.fillStyle = '#0A0C10';
      rr(ctx, R * 0.05, -R * 0.32, R * 0.6, R * 0.64, R * 0.2);
      ctx.fill();
    });
  }

  private paintMine(): Sprite {
    return make(52, 52, (ctx) => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = lin(ctx, 10, -3, 22, 3, [
          [0, '#9AA5B5'],
          [1, '#2A3039'],
        ]);
        poly(ctx, [10, -3.5, 21, -1.2, 21, 1.2, 10, 3.5]);
        ctx.fill();
        ctx.fillStyle = '#E8473D';
        ctx.fillRect(19.5, -1.4, 2.5, 2.8);
        ctx.restore();
      }
      ctx.fillStyle = rad(ctx, 0, 0, 1, 13, [
        [0, '#6E7888'],
        [0.7, '#2A303A'],
        [1, '#0E1014'],
      ], -4, -4);
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#050608';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  // ---------------------------------------------------------------- carrier

  private paintCarrier(): Sprite {
    const W = 460;
    const H = 330;
    return make(W, H, (ctx) => {
      const hw = 190;
      const hh = 132;
      // side engine nacelles (overhang the collision box slightly)
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * (hw + 6), 10);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        rr(ctx, -20 + 4, -100 + 6, 40, 200, 14);
        ctx.fill();
        ctx.fillStyle = lin(ctx, -20, 0, 20, 0, [
          [0, '#2A303A'],
          [0.4, '#6B7586'],
          [1, '#1D2129'],
        ]);
        rr(ctx, -20, -100, 40, 200, 14);
        ctx.fill();
        ctx.strokeStyle = '#07080B';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fillRect(-20, -80 + i * 36, 40, 3);
          ctx.fillStyle = 'rgba(255,255,255,0.1)';
          ctx.fillRect(-20, -77 + i * 36, 40, 1);
        }
        hazardStripes(ctx, -20, 70, 40, 10, 6);
        // nozzle glow (static part)
        ctx.fillStyle = rad(ctx, 0, 100, 0, 14, [
          [0, '#FFD08A'],
          [0.5, '#C2410C'],
          [1, '#1A0D06'],
        ]);
        ctx.beginPath();
        ctx.ellipse(0, 100, 13, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // main hull drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rr(ctx, -hw + 6, -hh + 8, hw * 2, hh * 2, 26);
      ctx.fill();

      // main hull
      rr(ctx, -hw, -hh, hw * 2, hh * 2, 26);
      ctx.fillStyle = lin(ctx, 0, -hh, 0, hh, [
        [0, '#6C7788'],
        [0.12, '#4A5464'],
        [0.6, '#2C333E'],
        [1, '#161A20'],
      ]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // plate grid
      const r = rng(1234);
      for (let y = -hh; y < hh; y += 22) {
        for (let x = -hw; x < hw; x += 38) {
          const k = r();
          ctx.fillStyle = k > 0.7 ? 'rgba(255,255,255,0.05)' : k < 0.2 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.05)';
          ctx.fillRect(x + 1, y + 1, 36, 20);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(x, y, 38, 1);
          ctx.fillRect(x, y, 1, 22);
        }
      }
      grime(ctx, hw * 2, hh * 2, 4321, 0.12, 2600);
      // central spine
      ctx.fillStyle = lin(ctx, -40, 0, 40, 0, [
        [0, '#20252D'],
        [0.5, '#4E5868'],
        [1, '#20252D'],
      ]);
      ctx.fillRect(-40, -hh, 80, hh * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-40, -hh, 2, hh * 2);
      ctx.fillRect(38, -hh, 2, hh * 2);
      // hazard band top
      hazardStripes(ctx, -hw, -hh + 10, hw * 2, 14, 9);
      // cargo bay hatches
      for (const s of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const x = s * (70 + i * 62) - 26;
          const y = -50;
          ctx.fillStyle = lin(ctx, 0, y, 0, y + 96, [
            [0, '#3B4350'],
            [1, '#1A1E25'],
          ]);
          rr(ctx, x, y, 52, 96, 6);
          ctx.fill();
          ctx.strokeStyle = '#0A0C10';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.1)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 4, y + 2);
          ctx.lineTo(x + 48, y + 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(x + 25, y + 4, 2, 88);
          ctx.fillStyle = '#F5A524';
          ctx.fillRect(x + 6, y + 84, 40, 3);
        }
      }
      // bridge dome
      ctx.fillStyle = rad(ctx, 0, -40, 0, 34, [
        [0, '#7CF2E2'],
        [0.35, '#149E99'],
        [1, '#06272A'],
      ], -10, -54);
      ctx.beginPath();
      ctx.arc(0, -40, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0B0D12';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#A9B4C2';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-9, -51, 10, 4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      // bottom shadow lip + rim light
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-hw, hh - 18, hw * 2, 18);
      ctx.restore();
      rr(ctx, -hw, -hh, hw * 2, hh * 2, 26);
      ctx.strokeStyle = '#06070A';
      ctx.lineWidth = 4;
      ctx.stroke();
      rr(ctx, -hw + 3, -hh + 3, hw * 2 - 6, hh * 2 - 6, 23);
      ctx.strokeStyle = 'rgba(210,220,232,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // airlock bay
      ctx.fillStyle = '#07090C';
      rr(ctx, -58, hh - 40, 116, 48, 9);
      ctx.fill();
      ctx.strokeStyle = '#F5A524';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      hazardStripes(ctx, -58, hh - 40, 116, 6, 5);
      for (let i = 0; i < 6; i++) rivet(ctx, -50 + i * 20, hh - 28, 1.6);

      // stencil
      ctx.fillStyle = 'rgba(220,228,238,0.75)';
      ctx.font = '800 18px Oxanium, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SALVAGE CARRIER', 0, 18);
      ctx.fillStyle = 'rgba(245,165,36,0.85)';
      ctx.font = '700 11px Oxanium, sans-serif';
      ctx.fillText('MV  HALCYON  ·  TRACTOR BAY', 0, 36);
      ctx.fillStyle = 'rgba(220,228,238,0.35)';
      ctx.font = '800 26px Oxanium, sans-serif';
      ctx.fillText('07', -hw + 40, hh - 24);
      ctx.fillText('07', hw - 40, hh - 24);
    });
  }

  private paintWell(): Sprite {
    const R = 260;
    return make(R * 2, R * 2, (ctx) => {
      // accretion spiral
      const r = rng(77);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 900; i++) {
        const t = r();
        const d = 40 + Math.pow(t, 0.7) * (R - 50);
        const a = r() * Math.PI * 2 + d * 0.02;
        const len = 0.15 + r() * 0.3;
        const hot = 1 - d / R;
        ctx.strokeStyle = `rgba(${255},${Math.round(80 + hot * 150)},${Math.round(40 + hot * 60)},${0.05 + hot * 0.12})`;
        ctx.lineWidth = 1 + r() * 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, d, a, a + len);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rad(ctx, 0, 0, 0, 70, [
        [0, 'rgba(0,0,0,1)'],
        [0.6, 'rgba(0,0,0,0.95)'],
        [1, 'rgba(0,0,0,0)'],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,200,140,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  // ---------------------------------------------------------------- backdrop

  private paintNebula(): HTMLCanvasElement {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    const n1 = makeNoise(8, 3);
    const n2 = makeNoise(16, 5);
    const n3 = makeNoise(32, 9);
    const n4 = makeNoise(8, 21);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const f = n1(u * 8, v * 8) * 0.55 + n2(u * 16, v * 16) * 0.3 + n3(u * 32, v * 32) * 0.15;
        const g = n4(u * 8, v * 8);
        const dens = Math.max(0, f - 0.42) * 2.2;
        const warm = Math.max(0, g - 0.45) * 2;
        // deep indigo → teal haze, with amber/rust filaments
        let r = 8 + dens * 30 + warm * dens * 120;
        let gg = 10 + dens * 34 + warm * dens * 52;
        let b = 18 + dens * 70 - warm * dens * 20;
        const dust = Math.max(0, 0.5 - n3(u * 32 + 7, v * 32 + 3)) * dens;
        r -= dust * 20;
        gg -= dust * 20;
        b -= dust * 30;
        const i = (y * S + x) * 4;
        img.data[i] = Math.max(0, Math.min(255, r));
        img.data[i + 1] = Math.max(0, Math.min(255, gg));
        img.data[i + 2] = Math.max(0, Math.min(255, b));
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  private paintStars(S: number, count: number, maxR: number, seed: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    const r = rng(seed);
    const tints = ['#FFFFFF', '#CFE3FF', '#FFE9C7', '#BFF7F0'];
    for (let i = 0; i < count; i++) {
      const x = r() * S;
      const y = r() * S;
      const s = 0.4 + Math.pow(r(), 3) * maxR;
      const col = tints[Math.floor(r() * tints.length)];
      ctx.globalAlpha = 0.35 + r() * 0.65;
      if (s > 1.2) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, s * 4);
        g.addColorStop(0, col);
        g.addColorStop(0.25, hexA(col, 0.35));
        g.addColorStop(1, hexA(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - s * 4, y - s * 4, s * 8, s * 8);
        ctx.fillStyle = hexA(col, 0.5);
        ctx.fillRect(x - s * 3, y - 0.4, s * 6, 0.8);
        ctx.fillRect(x - 0.4, y - s * 3, 0.8, s * 6);
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return c;
  }

  private paintPlanet(): Sprite {
    const R = 210;
    return make(R * 2 + 80, R * 2 + 80, (ctx) => {
      // atmosphere
      ctx.fillStyle = rad(ctx, 0, 0, R * 0.9, R * 1.18, [
        [0, 'rgba(255,150,80,0.35)'],
        [1, 'rgba(255,150,80,0)'],
      ]);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#5A2A16';
      ctx.fillRect(-R, -R, R * 2, R * 2);
      // bands
      const n = makeNoise(16, 41);
      for (let y = -R; y < R; y += 2) {
        const k = n(0, (y + R) / 18) * 0.6 + n(3, (y + R) / 6) * 0.4;
        const r = 120 + k * 120;
        const g = 60 + k * 70;
        const b = 30 + k * 30;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.fillRect(-R, y, R * 2, 2);
      }
      // storm eye
      ctx.fillStyle = 'rgba(255,220,180,0.25)';
      ctx.beginPath();
      ctx.ellipse(-R * 0.25, R * 0.25, 34, 14, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // terminator shading
      ctx.fillStyle = rad(ctx, -R * 0.45, -R * 0.45, R * 0.2, R * 1.6, [
        [0, 'rgba(0,0,0,0)'],
        [0.55, 'rgba(0,0,0,0.35)'],
        [1, 'rgba(0,0,0,0.95)'],
      ]);
      ctx.fillRect(-R, -R, R * 2, R * 2);
      ctx.restore();
      // ring
      ctx.save();
      ctx.rotate(-0.35);
      ctx.scale(1, 0.22);
      ctx.strokeStyle = 'rgba(255,214,170,0.28)';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.5, Math.PI * 1.02, Math.PI * 1.98, true);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,214,170,0.15)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.68, Math.PI * 1.02, Math.PI * 1.98, true);
      ctx.stroke();
      ctx.restore();
    });
  }
}
