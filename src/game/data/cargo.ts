/** Salvage catalogue — the seven PRD cargo types plus the Zone 4 boss relic. */

export type CargoId =
  | 'alloy'
  | 'cryo'
  | 'vault'
  | 'drum'
  | 'quantum'
  | 'fuel'
  | 'nanites'
  | 'titan';

export interface CargoDef {
  id: CargoId;
  name: string;
  short: string;
  mass: number;
  value: number;
  /** 1..4: earliest zone the type spawns in */
  minZone: number;
  radius: number;
  color: string;
  accent: string;
  /** rect-shaped cargo (OBB) instead of a circle */
  box?: boolean;
  rarity?: boolean;
  note: string;
}

export const CARGO: Record<CargoId, CargoDef> = {
  alloy: {
    id: 'alloy',
    name: 'Alloy Scrap',
    short: 'AL',
    mass: 1.0,
    value: 25,
    minZone: 1,
    radius: 16,
    color: '#94A3B8',
    accent: '#CBD5E1',
    box: true,
    note: 'Light scrap. Easy to whip into a sling.',
  },
  cryo: {
    id: 'cryo',
    name: 'Cryo Canister',
    short: 'CR',
    mass: 2.2,
    value: 85,
    minZone: 1,
    radius: 18,
    color: '#7DD3FC',
    accent: '#E0F2FE',
    note: 'Cracks on 2 hard impacts: value -50%.',
  },
  vault: {
    id: 'vault',
    name: 'Armored Vault',
    short: 'VT',
    mass: 4.5,
    value: 300,
    minZone: 2,
    radius: 26,
    color: '#64748B',
    accent: '#F59E0B',
    box: true,
    note: 'Locked. Break the shell with a fast throw.',
  },
  drum: {
    id: 'drum',
    name: 'Volatile Fuel Drum',
    short: 'DR',
    mass: 1.8,
    value: 0,
    minZone: 1,
    radius: 17,
    color: '#EA580C',
    accent: '#FDE68A',
    note: 'Explodes on impact: 180px blast clears hazards.',
  },
  quantum: {
    id: 'quantum',
    name: 'Quantum Core',
    short: 'QC',
    mass: 6.0,
    value: 650,
    minZone: 3,
    radius: 22,
    color: '#2DD4BF',
    accent: '#CCFBF1',
    rarity: true,
    note: 'Very heavy. Magnetic pulses. Deep-zone prize.',
  },
  fuel: {
    id: 'fuel',
    name: 'Fuel Cell Pod',
    short: 'FP',
    mass: 1.0,
    value: 0,
    minZone: 1,
    radius: 15,
    color: '#FACC15',
    accent: '#FEF9C3',
    note: 'Touch to recover +20s of fuel.',
  },
  nanites: {
    id: 'nanites',
    name: 'Repair Nanites',
    short: 'RN',
    mass: 1.0,
    value: 0,
    minZone: 1,
    radius: 15,
    color: '#4ADE80',
    accent: '#DCFCE7',
    note: 'Touch to repair +30 hull.',
  },
  titan: {
    id: 'titan',
    name: 'Titan Reactor Core',
    short: 'TC',
    mass: 9.0,
    value: 5000,
    minZone: 4,
    radius: 46,
    color: '#F59E0B',
    accent: '#FFF7ED',
    rarity: true,
    note: 'Zone 4 landmark. Haul it home for the big payout.',
  },
};

export function cargoValue(body: { meta: { value?: number; cracks?: number } }): number {
  const base = body.meta.value ?? 0;
  const cracks = body.meta.cracks ?? 0;
  return cracks >= 2 ? Math.round(base * 0.5) : base;
}
