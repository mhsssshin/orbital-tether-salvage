/** Permanent carrier-dock upgrades (meta progression). */

export type UpgradeId = 'thrusters' | 'winch' | 'multitether' | 'fuel' | 'hull' | 'scanner';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  maxLevel: number;
  /** cost of going from `level` to `level + 1` */
  cost: (level: number) => number;
  effect: (level: number) => string;
  blurb: string;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'thrusters',
    name: 'Main Thrusters',
    icon: '▲',
    maxLevel: 8,
    cost: (l) => Math.round(80 * Math.pow(l + 1, 1.45)),
    effect: (l) => `+${(l * 14).toFixed(0)}% thrust · heavy-tow drag -${(l * 6).toFixed(0)}%`,
    blurb: 'Harder burn, less sag when a Quantum Core is on the line.',
  },
  {
    id: 'winch',
    name: 'Tether Winch',
    icon: '⌁',
    maxLevel: 6,
    cost: (l) => Math.round(100 * Math.pow(l + 1, 1.5)),
    effect: (l) => `+${(l * 15).toFixed(0)}% range · +${(l * 12).toFixed(0)}% tension`,
    blurb: 'Longer grapple, snappier slingshot.',
  },
  {
    id: 'multitether',
    name: 'Multi-Tether Rig',
    icon: '≡',
    maxLevel: 3,
    cost: (l) => [250, 800, 2200][l] ?? 2200,
    effect: (l) => `${1 + l} simultaneous tether line${l ? 's' : ''}`,
    blurb: 'Grab a whole debris cluster in one pull.',
  },
  {
    id: 'fuel',
    name: 'Fuel Reserve',
    icon: '▮',
    maxLevel: 8,
    cost: (l) => Math.round(70 * Math.pow(l + 1, 1.4)),
    effect: (l) => `${60 + l * 10}s max fuel`,
    blurb: 'Every extra second buys more depth.',
  },
  {
    id: 'hull',
    name: 'Reinforced Hull',
    icon: '⛨',
    maxLevel: 6,
    cost: (l) => Math.round(90 * Math.pow(l + 1, 1.45)),
    effect: (l) => `${100 + l * 20} HP · -${(l * 5).toFixed(0)}% impact damage`,
    blurb: 'Shrug off turret fire and drone rams.',
  },
  {
    id: 'scanner',
    name: 'Salvage Scanner',
    icon: '◎',
    maxLevel: 5,
    cost: (l) => Math.round(120 * Math.pow(l + 1, 1.5)),
    effect: (l) => `Radar +${(l * 18).toFixed(0)}% · rare relic pings`,
    blurb: 'See the good stuff before you commit.',
  },
];

export function upgradeById(id: UpgradeId): UpgradeDef {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) throw new Error(`unknown upgrade ${id}`);
  return u;
}

export const MULTITETHER_COSTS = [250, 800, 2200];
