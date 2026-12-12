/**
 * Localisation. English is the source of truth and the fallback for every
 * locale CrazyGames reports; Korean is included because the author ships it.
 */

export type LocaleCode = 'en' | 'ko';

type Dict = Record<string, string>;

const EN: Dict = {
  title: 'ORBITAL TETHER',
  contracts: 'CONTRACTS',
  contract_done: 'CONTRACT COMPLETE',
  subtitle: 'ZERO-G SALVAGE',
  tagline: 'Grapple derelict cargo. Whip it home. Push deeper.',
  launch: 'LAUNCH',
  launch_hint: 'One click and you are flying.',
  how_move: 'WASD / Arrows — thrust',
  how_tether: 'Hold left mouse — tether',
  how_release: 'Release — sling',
  how_boost: 'Shift / Space — boost',
  how_release_all: 'Q / Right click — cut all lines',
  how_pause: 'P / Esc — pause',
  fuel: 'FUEL',
  hull: 'HULL',
  towing: 'TOWING',
  credits: 'CREDITS',
  zone: 'ZONE',
  dock: 'DOCK',
  dock_prompt: 'DOCK [E]',
  dock_title: 'SALVAGE CARRIER — DOCK',
  dock_sub: 'Spend credits on permanent rig upgrades.',
  launch_sortie: 'LAUNCH SORTIE',
  overdrive: 'OVERDRIVE MAGNET',
  overdrive_desc: 'Next sortie: tether range +35% and +15s fuel.',
  overdrive_buy: 'BUY 150 CR',
  overdrive_active: 'OVERDRIVE ARMED',
  paused: 'PAUSED',
  resume: 'RESUME',
  sound_on: 'Sound on',
  sound_off: 'Muted',
  best_payout: 'BEST PAYOUT',
  sorties: 'SORTIES',
  salvaged: 'ITEMS SALVAGED',
  maxed: 'MAX',
  buy: 'BUY',
  ad: 'AD',
  ad_watch: 'WATCH AD',
  ad_unavailable: 'AD UNAVAILABLE',
  claim_1x: 'CLAIM 1×',
  claim_2x: '2× PAYOUT',
  payout_title: 'SALVAGE PAYOUT',
  payout_sub: 'Carrier tractor beam has processed your haul.',
  emergency_title: 'SALVAGE FAILURE',
  emergency_sub: 'Thrusters dead. Cargo is still on the line.',
  emergency_tow: 'EMERGENCY TOW',
  emergency_tow_desc: 'Watch an ad and keep 100% of your cargo.',
  pay_fee: 'PAY FEE',
  abandon_cargo: 'ABANDON CARGO',
  cargo_lost: 'CARGO LOST',
  return_dock: 'RETURN TO DOCK',
  ad_playing: 'AD PLAYING',
  ad_loading: 'REQUESTING AD…',
  hold_tether: 'HOLD CLICK TO TETHER',
  drag_carrier: 'DRAG TO CARRIER',
  release_sling: 'RELEASE TO SLING',
  boost: 'BOOST',
  tether: 'TETHER',
  release_all: 'RELEASE ALL',
  gan: 'CR',
  zone_new: 'NEW ZONE REACHED',
  titan_down: 'TITAN REACTOR CORE SECURED',
  not_enough: 'NOT ENOUGH CREDITS',
  guide_title: 'FLIGHT MANUAL',
  yes: 'OK',
  close: 'CLOSE',
  stats: 'SORTIE LOG',
  adblock_note: 'Ads unavailable — free alternatives active.',
  fuel_low: 'FUEL LOW',
  hull_low: 'HULL CRITICAL',
  no_fuel: 'FUEL EXHAUSTED',
  hull_gone: 'HULL BREACHED',
};

const KO: Dict = {
  title: '오비탈 테더',
  subtitle: '제로-G 샐비지',
  tagline: '잔해를 걸고 휘둘러 모선으로. 더 깊이 들어가라.',
  launch: '출격',
  launch_hint: '클릭 한 번이면 바로 비행합니다.',
  how_move: 'WASD / 방향키 — 추진',
  how_tether: '좌클릭 유지 — 와이어',
  how_release: '떼기 — 투척',
  how_boost: 'Shift / Space — 부스터',
  how_release_all: 'Q / 우클릭 — 전체 해제',
  how_pause: 'P / Esc — 일시정지',
  fuel: '연료',
  hull: '선체',
  towing: '견인',
  credits: '크레딧',
  zone: '구역',
  dock: '도킹',
  dock_prompt: '도킹 [E]',
  dock_title: '샐비지 모선 — 도크',
  dock_sub: '크레딧으로 장비를 영구 업그레이드하세요.',
  launch_sortie: '출격',
  overdrive: '오버드라이브 자석',
  overdrive_desc: '다음 출격: 와이어 사거리 +35%, 연료 +15초.',
  overdrive_buy: '150 CR 구매',
  overdrive_active: '오버드라이브 준비됨',
  paused: '일시정지',
  resume: '계속',
  sound_on: '소리 켜짐',
  sound_off: '음소거',
  best_payout: '최고 정산',
  sorties: '출격 횟수',
  salvaged: '회수 화물',
  maxed: '최대',
  buy: '구매',
  ad: '광고',
  ad_watch: '광고 보기',
  ad_unavailable: '광고 불가',
  claim_1x: '1배 수령',
  claim_2x: '2배 정산',
  payout_title: '화물 정산',
  payout_sub: '모선 회수 빔이 화물을 처리했습니다.',
  emergency_title: '회수 실패',
  emergency_sub: '추진기 정지. 화물이 아직 와이어에 걸려 있습니다.',
  emergency_tow: '긴급 견인',
  emergency_tow_desc: '광고를 보면 화물 100%를 지킵니다.',
  pay_fee: '수수료 지불',
  abandon_cargo: '화물 포기',
  cargo_lost: '화물 손실',
  return_dock: '도크로 귀환',
  ad_playing: '광고 재생 중',
  ad_loading: '광고 요청 중…',
  hold_tether: '클릭 유지로 와이어',
  drag_carrier: '모선으로 견인',
  release_sling: '놓아서 투척',
  boost: '부스터',
  tether: '테더',
  release_all: '전체 해제',
  contracts: '의뢰',
  contract_done: '의뢰 완료',
  gan: 'CR',
  zone_new: '새 구역 도달',
  titan_down: '타이탄 리액터 코어 확보',
  not_enough: '크레딧 부족',
  guide_title: '비행 설명서',
  yes: '확인',
  close: '닫기',
  stats: '출격 기록',
  adblock_note: '광고를 쓸 수 없어 무료 대안이 활성화되었습니다.',
  fuel_low: '연료 부족',
  hull_low: '선체 위험',
  no_fuel: '연료 소진',
  hull_gone: '선체 파손',
};

const DICTS: Record<LocaleCode, Dict> = { en: EN, ko: KO };

export class I18n {
  locale: LocaleCode;

  constructor(raw: string | undefined) {
    this.locale = raw && raw.toLowerCase().startsWith('ko') ? 'ko' : 'en';
  }

  t(key: string, vars?: Record<string, string | number>): string {
    const dict = DICTS[this.locale] ?? EN;
    let out = dict[key] ?? EN[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return out;
  }

  get htmlLang(): string {
    return this.locale;
  }
}
