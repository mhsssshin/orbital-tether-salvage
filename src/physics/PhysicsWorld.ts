/**
 * PhysicsWorld — deterministic fixed-timestep 2D rigid-body world.
 *
 * Deliberately dependency-free: rigid circles (and oriented boxes for a few
 * industrial props) integrated at a fixed 60 Hz step, broad-phased with a
 * 256 px spatial hash so a few hundred debris bodies stay cheap.
 */

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const GRID_CELL = 256;

export type ShapeKind = 'circle' | 'rect';

export interface BodyMeta {
  cargoId?: string;
  value?: number;
  zoneMult?: number;
  locked?: boolean;
  cracks?: number;
  slot?: number;
  hazard?: 'mine' | 'drone' | 'turret' | 'rock' | 'wreck';
  hp?: number;
  maxHp?: number;
  rarity?: boolean;
  golden?: boolean;
  color?: string;
  accent?: string;
  label?: string;
  settled?: boolean;
  drift?: number;
}

export interface Body {
  id: number;
  kind: string;
  shape: ShapeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** bounding radius (broad phase + circle shape) */
  r: number;
  /** half extents for rect shapes */
  hw: number;
  hh: number;
  angle: number;
  spin: number;
  mass: number;
  invMass: number;
  restitution: number;
  /** linear damping per second (0 = frictionless vacuum) */
  damping: number;
  isStatic: boolean;
  active: boolean;
  isProjectile: boolean;
  projectileTimer: number;
  flash: number;
  meta: BodyMeta;
}

export interface Impact {
  a: Body;
  b: Body;
  speed: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface BodyOptions {
  kind: string;
  x: number;
  y: number;
  r?: number;
  shape?: ShapeKind;
  hw?: number;
  hh?: number;
  mass?: number;
  vx?: number;
  vy?: number;
  angle?: number;
  spin?: number;
  restitution?: number;
  damping?: number;
  isStatic?: boolean;
  active?: boolean;
  meta?: BodyMeta;
}

let NEXT_ID = 1;

export function createBody(o: BodyOptions): Body {
  const shape: ShapeKind = o.shape ?? 'circle';
  const r = o.r ?? Math.max(o.hw ?? 0, o.hh ?? 0) ?? 10;
  const mass = o.isStatic ? Infinity : Math.max(0.0001, o.mass ?? 1);
  return {
    id: NEXT_ID++,
    kind: o.kind,
    shape,
    x: o.x,
    y: o.y,
    vx: o.vx ?? 0,
    vy: o.vy ?? 0,
    r,
    hw: o.hw ?? r,
    hh: o.hh ?? r,
    angle: o.angle ?? 0,
    spin: o.spin ?? 0,
    mass,
    invMass: o.isStatic ? 0 : 1 / mass,
    restitution: o.restitution ?? 0.35,
    damping: o.damping ?? 0.06,
    isStatic: !!o.isStatic,
    active: o.active ?? true,
    isProjectile: false,
    projectileTimer: 0,
    flash: 0,
    meta: o.meta ?? {},
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Contact normal (from a to b) plus penetration depth, or null. */
function detect(a: Body, b: Body): { nx: number; ny: number; depth: number } | null {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return null;
    const d = Math.sqrt(d2) || 0.0001;
    return { nx: dx / d, ny: dy / d, depth: rr - d };
  }

  // circle vs oriented box (either order)
  if (a.shape !== b.shape) {
    const circle = a.shape === 'circle' ? a : b;
    const rect = a.shape === 'rect' ? a : b;
    const cos = Math.cos(-rect.angle);
    const sin = Math.sin(-rect.angle);
    const dx = circle.x - rect.x;
    const dy = circle.y - rect.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const px = clamp(lx, -rect.hw, rect.hw);
    const py = clamp(ly, -rect.hh, rect.hh);
    const ddx = lx - px;
    const ddy = ly - py;
    const d2 = ddx * ddx + ddy * ddy;
    let nxL = 0;
    let nyL = 0;
    let depth = 0;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      if (d >= circle.r) return null;
      nxL = ddx / d;
      nyL = ddy / d;
      depth = circle.r - d;
    } else {
      const overX = rect.hw - Math.abs(lx);
      const overY = rect.hh - Math.abs(ly);
      if (overX < overY) {
        nxL = lx < 0 ? -1 : 1;
        depth = overX + circle.r;
      } else {
        nyL = ly < 0 ? -1 : 1;
        depth = overY + circle.r;
      }
    }
    const wc = Math.cos(rect.angle);
    const ws = Math.sin(rect.angle);
    const nx = nxL * wc - nyL * ws;
    const ny = nxL * ws + nyL * wc;
    // (nx, ny) points from the box toward the circle. The contact normal must
    // point from `a` to `b`, so flip it when `a` is the circle.
    if (a.shape === 'circle') {
      return { nx: -nx, ny: -ny, depth };
    }
    return { nx, ny, depth };
  }

  // box vs box: cheap bounding-circle fallback (no stacked industrial props here)
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r * 0.8 + b.r * 0.8;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.0001;
  return { nx: dx / d, ny: dy / d, depth: rr - d };
}

export class PhysicsWorld {
  bodies: Body[] = [];
  impacts: Impact[] = [];
  private grid = new Map<number, Body[]>();
  private gridSize = 0;

  add(body: Body): Body {
    this.bodies.push(body);
    return body;
  }

  remove(body: Body): void {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  /** Integrate + resolve one fixed step. */
  step(dt: number): void {
    this.impacts.length = 0;
    const bodies = this.bodies;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.active) continue;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3.2);
      if (b.projectileTimer > 0) {
        b.projectileTimer -= dt;
        if (b.projectileTimer <= 0) b.isProjectile = false;
      }
      if (b.isStatic) continue;
      if (b.damping > 0) {
        const f = Math.max(0, 1 - b.damping * dt);
        b.vx *= f;
        b.vy *= f;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.spin * dt;
      // keep the salvage field from ejecting bodies into the void
      const dist = Math.hypot(b.x, b.y);
      if (dist > 7200) {
        const k = 7200 / dist;
        b.x *= k;
        b.y *= k;
        b.vx *= -0.35;
        b.vy *= -0.35;
      }
    }

    this.buildGrid();
    this.resolvePairs();
    this.grid.clear();
  }

  private buildGrid(): void {
    const grid = this.grid;
    grid.clear();
    let size = 0;
    for (const b of this.bodies) {
      if (!b.active) continue;
      // Large statics (the carrier) must occupy every cell they overlap,
      // otherwise a small body can slip past their centre-only cell.
      const minX = Math.floor((b.x - b.r) / GRID_CELL);
      const maxX = Math.floor((b.x + b.r) / GRID_CELL);
      const minY = Math.floor((b.y - b.r) / GRID_CELL);
      const maxY = Math.floor((b.y + b.r) / GRID_CELL);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cy = minY; cy <= maxY; cy++) {
          const key = (cx + 4096) * 8192 + (cy + 4096);
          let bucket = grid.get(key);
          if (!bucket) {
            bucket = [];
            grid.set(key, bucket);
          }
          bucket.push(b);
          size++;
        }
      }
    }
    this.gridSize = size;
  }

  private resolvePairs(): void {
    const grid = this.grid;
    const seen = new Set<number>();
    for (const [key, bucket] of grid) {
      const cx = Math.floor(key / 8192) - 4096;
      const cy = (key % 8192) - 4096;
      // bucket itself + 4 neighbours (right/left handled by ordering)
      this.testBucket(bucket, seen);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ]) {
        const other = grid.get((cx + dx + 4096) * 8192 + (cy + dy + 4096));
        if (other) this.testBucketPair(bucket, other, seen);
      }
    }
  }

  private testBucket(bucket: Body[], seen: Set<number>): void {
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        this.pair(bucket[i], bucket[j], seen);
      }
    }
  }

  private testBucketPair(a: Body[], b: Body[], seen: Set<number>): void {
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) {
        this.pair(a[i], b[j], seen);
      }
    }
  }

  /** De-duplicate pairs that share more than one grid cell. */
  private pair(a: Body, b: Body, seen: Set<number>): void {
    if (a === b) return;
    const lo = Math.min(a.id, b.id);
    const hi = Math.max(a.id, b.id);
    const key = lo * 100000 + hi;
    if (seen.has(key)) return;
    seen.add(key);
    this.collide(a, b);
  }

  private collide(a: Body, b: Body): void {
    if (!a.active || !b.active) return;
    if (a.isStatic && b.isStatic) return;
    const invSum = a.invMass + b.invMass;
    if (invSum <= 0) return;

    const contact = detect(a, b);
    if (!contact) return;

    const { nx, ny } = contact;
    const depth = contact.depth;

    // positional correction (80% slop-free)
    const corr = ((depth * 0.8) / invSum) * 1;
    a.x -= nx * corr * a.invMass;
    a.y -= ny * corr * a.invMass;
    b.x += nx * corr * b.invMass;
    b.y += ny * corr * b.invMass;

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn > 0) return;

    const e = Math.min(a.restitution, b.restitution);
    const j = (-(1 + e) * vn) / invSum;
    a.vx -= j * nx * a.invMass;
    a.vy -= j * ny * a.invMass;
    b.vx += j * nx * b.invMass;
    b.vy += j * ny * b.invMass;

    // tangential scrub + a little decorative spin
    const tx = -ny;
    const ty = nx;
    const vt = rvx * tx + rvy * ty;
    const fric = vt * 0.12;
    a.vx += tx * fric * a.invMass * 0.5;
    a.vy += ty * fric * a.invMass * 0.5;
    b.vx -= tx * fric * b.invMass * 0.5;
    b.vy -= ty * fric * b.invMass * 0.5;
    if (!a.isStatic) a.spin += vt * 0.0004;
    if (!b.isStatic) b.spin -= vt * 0.0004;

    const speed = -vn;
    if (speed > 55) {
      this.impacts.push({
        a,
        b,
        speed,
        x: (a.x + b.x) * 0.5,
        y: (a.y + b.y) * 0.5,
        nx,
        ny,
      });
    }
  }

  get activeCount(): number {
    return this.gridSize;
  }
}
