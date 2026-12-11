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
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const base = defaultSave();
      this.data = {
        ...base,
        ...parsed,
        upgrades: { ...base.upgrades, ...(parsed.upgrades ?? {}) },
      };
      // sanitise numbers
      this.data.credits = Math.max(0, Math.floor(this.data.credits || 0));
      this.data.bestPayout = Math.max(0, Math.floor(this.data.bestPayout || 0));
      this.data.bestZone = Math.min(4, Math.max(1, Math.floor(this.data.bestZone || 1)));
      for (const k of Object.keys(this.data.upgrades) as UpgradeId[]) {
        this.data.upgrades[k] = Math.max(0, Math.floor(this.data.upgrades[k] || 0));
      }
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
