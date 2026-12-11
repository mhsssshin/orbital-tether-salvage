/** Seamless orbital zones, measured as radial distance from the carrier. */

export interface ZoneDef {
  index: number;
  name: string;
  from: number;
  to: number;
  mult: number;
  color: string;
  threats: string;
}

export const ZONE_RADIUS = 6000;

export const ZONES: ZoneDef[] = [
  {
    index: 1,
    name: 'Debris Ring',
    from: 0,
    to: 1500,
    mult: 1.0,
    color: '#94A3B8',
    threats: 'Drifting rock',
  },
  {
    index: 2,
    name: 'Scrapyard Defense',
    from: 1500,
    to: 3000,
    mult: 2.0,
    color: '#F59E0B',
    threats: 'Laser turrets · hunter drones',
  },
  {
    index: 3,
    name: 'Mag-Storm Belt',
    from: 3000,
    to: 4500,
    mult: 3.5,
    color: '#EA580C',
    threats: 'EM storms · shock mines',
  },
  {
    index: 4,
    name: 'Singularity Wreck',
    from: 4500,
    to: 6000,
    mult: 5.0,
    color: '#EF4444',
    threats: 'Gravity well · guardian drones',
  },
];

export function zoneAt(distance: number): ZoneDef {
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (distance >= ZONES[i].from) return ZONES[i];
  }
  return ZONES[0];
}
