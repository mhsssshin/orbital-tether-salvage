/**
 * TetherConstraint — Hooke's law spring + damping rope between the salvager and
 * one grabbed body.
 *
 * A rope only pulls (never pushes), tension is distributed by inverse mass so a
 * 6.0-mass Quantum Core really does drag the ship off course, and releasing the
 * line above the tangential sling threshold turns the cargo into a projectile.
 */

import type { Body } from './PhysicsWorld';

export const SLING_THRESHOLD = 260; // px/s tangential speed
export const SLING_BOOST = 1.25;

export interface Tether {
  body: Body;
  restLength: number;
  /** 0..1 for the visual tension ramp */
  tension01: number;
  age: number;
}

export interface TetherParams {
  /** spring constant (stiffness) */
  k: number;
  /** damping coefficient along the rope axis */
  damping: number;
}

export interface ReleaseResult {
  slung: boolean;
  tangential: number;
}

/** Solve one rope for a fixed step; returns the applied spring force magnitude. */
export function solveTether(player: Body, tether: Tether, dt: number, p: TetherParams): number {
  const b = tether.body;
  tether.age += dt;
  if (!b.active) {
    tether.tension01 = 0;
    return 0;
  }
  const dx = b.x - player.x;
  const dy = b.y - player.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) {
    tether.tension01 = 0;
    return 0;
  }
  const nx = dx / d;
  const ny = dy / d;
  const stretch = d - tether.restLength;
  if (stretch <= 0) {
    tether.tension01 = Math.max(0, tether.tension01 - dt * 4);
    return 0;
  }

  const rvx = b.vx - player.vx;
  const rvy = b.vy - player.vy;
  const vn = rvx * nx + rvy * ny; // positive = pulling apart
  let force = p.k * stretch + (vn > 0 ? p.damping * vn : 0);
  if (force < 0) force = 0;

  const invSum = player.invMass + b.invMass;
  if (invSum <= 0) return 0;

  // F * dt distributed by inverse mass => heavy cargo accelerates slowly while
  // the ship gets yanked toward it.
  const impulse = (force * dt) / invSum;
  player.vx += nx * impulse * player.invMass;
  player.vy += ny * impulse * player.invMass;
  b.vx -= nx * impulse * b.invMass;
  b.vy -= ny * impulse * b.invMass;

  tether.tension01 = Math.min(1, stretch / 240);
  return force;
}

/** Release a line, applying the centrifugal sling bonus when fast enough. */
export function releaseTether(body: Body, player: Body): ReleaseResult {
  const dx = body.x - player.x;
  const dy = body.y - player.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = dx / d;
  const ny = dy / d;
  // World-space tangential velocity around the rope axis: this is what a player
  // feels as "I swung it and let go", and what the 1.25x sling boost rewards.
  const vn = body.vx * nx + body.vy * ny;
  const tx = body.vx - vn * nx;
  const ty = body.vy - vn * ny;
  const tangential = Math.sqrt(tx * tx + ty * ty);

  if (tangential >= SLING_THRESHOLD) {
    body.vx *= SLING_BOOST;
    body.vy *= SLING_BOOST;
    body.isProjectile = true;
    body.projectileTimer = 1.5;
    return { slung: true, tangential };
  }
  return { slung: false, tangential };
}

/** Tension colour ramp: cyan -> amber -> red. */
export function tensionColor(t: number): string {
  const a = Math.max(0, Math.min(1, t));
  if (a < 0.5) {
    const k = a / 0.5;
    return mix('#2DD4BF', '#F59E0B', k);
  }
  const k = (a - 0.5) / 0.5;
  return mix('#F59E0B', '#EF4444', k);
}

function mix(c1: string, c2: string, t: number): string {
  const p1 = parseInt(c1.slice(1), 16);
  const p2 = parseInt(c2.slice(1), 16);
  const r = Math.round(((p1 >> 16) & 255) + (((p2 >> 16) & 255) - ((p1 >> 16) & 255)) * t);
  const g = Math.round(((p1 >> 8) & 255) + (((p2 >> 8) & 255) - ((p1 >> 8) & 255)) * t);
  const b = Math.round((p1 & 255) + ((p2 & 255) - (p1 & 255)) * t);
  return `rgb(${r},${g},${b})`;
}
