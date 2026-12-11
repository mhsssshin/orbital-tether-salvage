/**
 * WorldGenerator — procedural, seamless salvage field.
 *
 * Every object belongs to a ring (zone) around the carrier. Bodies stay dormant
 * until the salvager comes within activation range, then retire and respawn
 * later, which is the object-pooling the PRD asks for: no allocation in flight.
 */

import { createBody } from '../physics/PhysicsWorld';
import type { Body } from '../physics/PhysicsWorld';
import { CARGO, type CargoId } from './data/cargo';
import { ZONES } from './data/zones';

export interface Slot {
  index: number;
  body: Body;
  x: number;
  y: number;
  zone: number;
  zoneMult: number;
  kind: 'rock' | 'wreck' | CargoId;
  respawnAt: number;
  active: boolean;
}

const ACTIVATE_RANGE = 1500;
const RETIRE_RANGE = 2000;

const WEIGHTS: Record<number, Partial<Record<'rock' | 'wreck' | CargoId, number>>> = {
  1: { rock: 0.6, wreck: 0.05, alloy: 0.16, cryo: 0.09, drum: 0.05, fuel: 0.025, nanites: 0.025 },
  2: { rock: 0.5, wreck: 0.08, alloy: 0.11, cryo: 0.1, vault: 0.08, drum: 0.07, fuel: 0.03, nanites: 0.03 },
  3: {
    rock: 0.42,
    wreck: 0.06,
    alloy: 0.05,
    cryo: 0.05,
    quantum: 0.1,
    vault: 0.09,
    drum: 0.12,
    fuel: 0.055,
    nanites: 0.055,
  },
  4: {
    rock: 0.38,
    wreck: 0.05,
    quantum: 0.15,
    vault: 0.1,
    drum: 0.12,
    alloy: 0.08,
    fuel: 0.06,
    nanites: 0.06,
  },
};

const COUNTS: Record<number, number> = { 1: 520, 2: 760, 3: 760, 4: 640 };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class WorldGenerator {
  slots: Slot[] = [];
  private rng: () => number;

  constructor(seed = 20261212) {
    this.rng = mulberry32(seed);
    this.build();
  }

  private pickWeight(zone: number): 'rock' | 'wreck' | CargoId {
    const table = WEIGHTS[zone] ?? WEIGHTS[1];
    let r = this.rng();
    for (const [key, weight] of Object.entries(table)) {
      r -= weight ?? 0;
      if (r <= 0) return key as 'rock' | 'wreck' | CargoId;
    }
    return 'rock';
  }

  private build(): void {
    let index = 0;
    for (const zone of ZONES) {
      const target = COUNTS[zone.index] ?? 120;
      const minR = Math.max(zone.from, 470) + 70;
      const maxR = Math.max(minR + 60, zone.to - 90);
      let placed = 0;
      let guard = 0;
      while (placed < target && guard++ < target * 8) {
        const kind = this.pickWeight(zone.index);
        const spot = this.pickSpot(minR, maxR);
        if (!spot) continue;
        this.slots.push(this.makeSlot(index++, kind, spot.x, spot.y, zone.index, zone.mult));
        placed++;

        // debris clusters: a wreck field reads much better than an even sprinkle
        if (this.rng() < 0.26) {
          const satellites = 2 + Math.floor(this.rng() * 4);
          for (let s = 0; s < satellites && placed < target + 6; s++) {
            const a = this.rng() * Math.PI * 2;
            const dist = 70 + this.rng() * 130;
            const x = spot.x + Math.cos(a) * dist;
            const y = spot.y + Math.sin(a) * dist;
            const r = Math.hypot(x, y);
            if (r < minR - 40 || r > maxR + 40) continue;
            if (Math.hypot(x, y + 232) < 520) continue;
            const k = this.rng() < 0.55 ? 'rock' : this.pickWeight(zone.index);
            this.slots.push(this.makeSlot(index++, k, x, y, zone.index, zone.mult));
            placed++;
          }
        }
      }
    }
    // Zone 4 landmark: Titan Reactor Core straight downrange from the airlock.
    this.slots.push(this.makeSlot(index++, 'titan', 0, -5650, 4, 5, true));
  }

  private pickSpot(minR: number, maxR: number): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const radius = minR + this.rng() * (maxR - minR);
      const angle = this.rng() * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      // keep the launch corridor and the carrier's tractor beam clear
      if (Math.hypot(x - 0, y + 232) > 560 && Math.hypot(x, y) > 460) return { x, y };
    }
    return null;
  }

  private makeSlot(
    index: number,
    kind: 'rock' | 'wreck' | CargoId,
    x: number,
    y: number,
    zone: number,
    mult: number,
    landmark = false,
  ): Slot {
    const body = this.createBodyFor(index, kind, x, y, zone, mult, landmark);
    return {
      index,
      body,
      x,
      y,
      zone,
      zoneMult: mult,
      kind,
      respawnAt: 0,
      active: false,
    };
  }

  private createBodyFor(
    index: number,
    kind: 'rock' | 'wreck' | CargoId,
    x: number,
    y: number,
    zone: number,
    mult: number,
    landmark: boolean,
  ): Body {
    const rng = this.rng;
    if (kind === 'rock') {
      const r = 12 + rng() * 26;
      return createBody({
        kind: 'rock',
        active: false,
        x,
        y,
        r,
        mass: 0.9 + r * 0.06,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.9,
        restitution: 0.4,
        damping: 0.03,
        meta: { hazard: 'rock', slot: index, color: zone >= 3 ? '#7C6F5D' : '#6B7280' },
      });
    }
    if (kind === 'wreck') {
      const hw = 26 + rng() * 26;
      const hh = 16 + rng() * 14;
      return createBody({
        kind: 'wreck',
        active: false,
        x,
        y,
        shape: 'rect',
        hw,
        hh,
        r: Math.hypot(hw, hh),
        mass: 2.4 + hw * 0.05,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.6,
        restitution: 0.3,
        damping: 0.02,
        meta: { hazard: 'wreck', slot: index },
      });
    }
    const def = CARGO[kind as CargoId];
    const isTitan = kind === 'titan';
    return createBody({
      kind: isTitan ? 'titan' : kind === 'drum' ? 'drum' : 'cargo',
      active: false,
      x,
      y,
      shape: def.box ? 'rect' : 'circle',
      hw: def.radius * 0.92,
      hh: def.radius * 0.78,
      r: def.radius,
      mass: def.mass,
      angle: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 0.5,
      restitution: kind === 'drum' ? 0.55 : 0.32,
      damping: 0.045,
      meta: {
        cargoId: def.id,
        value: def.value,
        zoneMult: mult,
        locked: def.id === 'vault',
        cracks: 0,
        slot: index,
        rarity: !!def.rarity,
        color: def.color,
        accent: def.accent,
        label: def.short,
        hp: def.id === 'vault' ? 2 : undefined,
        golden: landmark,
      },
    });
  }

  /** Activate nearby slots, retire distant ones (object pooling). */
  update(px: number, py: number, time: number): void {
    for (const slot of this.slots) {
      const dx = slot.body.x - px;
      const dy = slot.body.y - py;
      const d = Math.hypot(dx, dy);
      if (slot.active) {
        if (d > RETIRE_RANGE) {
          slot.active = false;
          slot.body.active = false;
          slot.respawnAt = time + 16 + Math.random() * 12;
        }
      } else if (d < ACTIVATE_RANGE && time >= slot.respawnAt) {
        this.activate(slot);
      }
    }
  }

  activate(slot: Slot): void {
    slot.active = true;
    const b = slot.body;
    b.active = true;
    b.x = slot.x;
    b.y = slot.y;
    b.vx = 0;
    b.vy = 0;
    b.isProjectile = false;
    b.projectileTimer = 0;
    b.flash = 0;
    if (b.meta.cargoId === 'vault') {
      b.meta.locked = true;
      b.meta.hp = 2;
    }
    if (b.meta.cargoId === 'cryo') b.meta.cracks = 0;
  }

  retire(slot: Slot, time: number, delay = 24): void {
    slot.active = false;
    slot.body.active = false;
    slot.respawnAt = time + delay;
  }

  slotOf(body: Body): Slot | undefined {
    const idx = body.meta.slot;
    if (idx === undefined) return undefined;
    return this.slots.find((s) => s.index === idx);
  }

  get activeBodies(): Body[] {
    const out: Body[] = [];
    for (const s of this.slots) if (s.body.active) out.push(s.body);
    return out;
  }

  /** Give the tutorial crate a clean slot-like identity without polluting rings. */
  makeTutorialCrate(x: number, y: number): Body {
    return createBody({
      kind: 'cargo',
      x,
      y,
      shape: 'rect',
      hw: 22,
      hh: 18,
      r: 24,
      mass: 1.4,
      angle: 0.2,
      spin: 0.3,
      restitution: 0.3,
      damping: 0.05,
      meta: {
        cargoId: 'alloy',
        value: 40,
        zoneMult: 1,
        slot: -1,
        golden: true,
        color: '#F59E0B',
        accent: '#FFF7ED',
        label: 'AL',
      },
    });
  }
}
