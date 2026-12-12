/** SaveManager — cloud-save through the SDK data store with a local fallback. */

import type { CrazyGamesAdapter } from '../sdk/CrazyGamesAdapter';
import type { UpgradeId } from '../game/data/upgrades';

export const SAVE_KEY = 'orbital_tether_save_v1';

export interface SaveData {
  version: number;
  credits: number;
  upgrades: Record<UpgradeId, number>;
  bestPayout: number;
  bestZone: number;
  totalSalvaged: number;
  totalSorties: number;
  artifacts: number;
  muted: boolean;
  titanCleared: boolean;
}

export const DEFAULT_UPGRADES: Record<UpgradeId, number> = {
  thrusters: 0,
  winch: 0,
  multitether: 0,
  fuel: 0,
  hull: 0,
  scanner: 0,
};

export function defaultSave(): SaveData {
  return {
    version: 1,
    credits: 0,
    upgrades: { ...DEFAULT_UPGRADES },
    bestPayout: 0,
    bestZone: 1,
    totalSalvaged: 0,
    totalSorties: 0,
    artifacts: 0,
    muted: false,
    titanCleared: false,
  };
}

export class SaveManager {
  data: SaveData = defaultSave();
  private adapter: CrazyGamesAdapter;

  constructor(adapter: CrazyGamesAdapter) {
    this.adapter = adapter;
  }

  load(): SaveData {
    const raw = this.adapter.getItem(SAVE_KEY);
    if (!raw) {
      this.data = defaultSave();
      return this.data;
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad save');
      const p = parsed as Record<string, unknown>;
      const base = defaultSave();
      // every field is type-checked: a string, null or NaN must never leak into the economy
      const num = (v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def;
      const ups = (p.upgrades && typeof p.upgrades === 'object' ? p.upgrades : {}) as Record<string, unknown>;
      const upgrades = { ...base.upgrades };
      for (const k of Object.keys(upgrades) as UpgradeId[]) upgrades[k] = num(ups[k], 0, 0, 50);
      this.data = {
        version: 1,
        credits: num(p.credits, 0),
        upgrades,
        bestPayout: num(p.bestPayout, 0),
        bestZone: num(p.bestZone, 1, 1, 4),
        totalSalvaged: num(p.totalSalvaged, 0),
        totalSorties: num(p.totalSorties, 0),
        artifacts: num(p.artifacts, 0),
        muted: p.muted === true,
        titanCleared: p.titanCleared === true,
      };
    } catch {
      this.data = defaultSave();
    }
    return this.data;
  }

  save(): void {
    try {
      this.adapter.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* ignore quota errors */
    }
  }
}
