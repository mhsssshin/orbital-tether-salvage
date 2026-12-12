/**
 * Sortie contracts — 2 short bounties rolled at every launch. They give each
 * run a concrete goal beyond "earn credits" and teach the deeper mechanics
 * (slings, vault breaching, turret kills, pushing into new zones).
 */

export type ContractStat = 'deliver' | 'deliverCryo' | 'slings' | 'turrets' | 'zone' | 'combo' | 'payout' | 'vaults' | 'drones';

export interface ContractDef {
  id: string;
  stat: ContractStat;
  /** target amount per difficulty tier (index = best zone reached - 1) */
  target: number[];
  reward: number[];
  minZone: number;
  en: string;
  ko: string;
}

export const CONTRACTS: ContractDef[] = [
  { id: 'deliver', stat: 'deliver', target: [3, 5, 7, 9], reward: [60, 120, 220, 360], minZone: 1, en: 'Deliver {n} salvage', ko: '화물 {n}개 회수' },
  { id: 'cryo', stat: 'deliverCryo', target: [1, 2, 3, 3], reward: [80, 150, 260, 380], minZone: 1, en: 'Deliver {n} Cryo Canister', ko: '크라이오 캐니스터 {n}개 회수' },
  { id: 'sling', stat: 'slings', target: [2, 3, 5, 6], reward: [50, 100, 180, 280], minZone: 1, en: 'Land {n} slingshots', ko: '슬링 투척 {n}회' },
  { id: 'combo', stat: 'combo', target: [2, 3, 4, 5], reward: [70, 140, 240, 380], minZone: 1, en: 'Reach a ×{n} delivery combo', ko: '연속 회수 ×{n} 달성' },
  { id: 'zone2', stat: 'zone', target: [2, 3, 3, 4], reward: [90, 200, 260, 500], minZone: 1, en: 'Reach Zone {n}', ko: '구역 {n} 도달' },
  { id: 'payout', stat: 'payout', target: [200, 600, 1400, 3000], reward: [80, 180, 360, 700], minZone: 1, en: 'Earn {n} CR in one sortie', ko: '한 번 출격에 {n} CR 벌기' },
  { id: 'turret', stat: 'turrets', target: [1, 1, 2, 3], reward: [150, 150, 300, 480], minZone: 2, en: 'Destroy {n} laser turret', ko: '레이저 터렛 {n}기 파괴' },
  { id: 'vault', stat: 'vaults', target: [1, 1, 2, 2], reward: [160, 160, 320, 420], minZone: 2, en: 'Breach {n} Armored Vault', ko: '장갑 금고 {n}개 개방' },
  { id: 'drone', stat: 'drones', target: [1, 2, 3, 4], reward: [90, 140, 240, 380], minZone: 2, en: 'Wreck {n} hunter drone', ko: '추격 드론 {n}기 격추' },
];

export interface ActiveContract {
  def: ContractDef;
  target: number;
  reward: number;
  progress: number;
  done: boolean;
}

export function rollContracts(bestZone: number, rand: () => number = Math.random): ActiveContract[] {
  const tier = Math.max(0, Math.min(3, bestZone - 1));
  const pool = CONTRACTS.filter((c) => c.minZone <= Math.max(1, bestZone));
  const picks: ActiveContract[] = [];
  const used = new Set<string>();
  while (picks.length < 2 && used.size < pool.length) {
    const c = pool[Math.floor(rand() * pool.length)];
    if (used.has(c.id)) continue;
    used.add(c.id);
    // a "reach zone N" contract is pointless if N is already trivial
    if (c.stat === 'zone' && c.target[tier] <= 1) continue;
    picks.push({ def: c, target: c.target[tier], reward: c.reward[tier], progress: 0, done: false });
  }
  return picks;
}
