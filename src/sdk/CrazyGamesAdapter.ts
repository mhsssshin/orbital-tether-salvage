/**
 * CrazyGamesAdapter — the single boundary between the game and the CrazyGames
 * HTML5 SDK v3.
 *
 * It swallows every SDK/quirk so the rest of the game never crashes when the
 * portal is absent (local dev, Basic Launch, AdBlock, QA harness). Modes:
 *   crazygames : SDK initialised, ads may be served.
 *   local      : SDK missing or refused to init (dev / offline). Ads report an
 *                error so the game falls back to its non-ad alternatives.
 */

export type AdType = 'midgame' | 'rewarded';

export interface AdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (err?: unknown) => void;
}

export type AdapterMode = 'crazygames' | 'local';

interface CGSDK {
  init?: () => Promise<void>;
  game?: {
    loadingStart?: () => void;
    loadingStop?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
    settings?: unknown;
  };
  ad?: {
    requestAd?: (type: AdType, callbacks: AdCallbacks) => void;
    hasAdblock?: () => boolean;
  };
  data?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
  };
  user?: {
    systemInfo?: { locale?: string; countryCode?: string; device?: { type?: string } };
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CGSDK };
  }
}

export interface AdapterOptions {
  /** `ads=disabled` -> behave like Basic Launch / AdBlock for QA */
  forceNoAds?: boolean;
  /** `ads=sim` -> pretend ads play (dev QA of rewarded flows) */
  simulateAds?: boolean;
  /** `sdk=off` -> never touch the network SDK */
  skipSdk?: boolean;
  locale?: string;
}

function qs(): URLSearchParams {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams('');
  }
}

export class CrazyGamesAdapter {
  mode: AdapterMode = 'local';
  /** true when a rewarded/midgame request can plausibly be served */
  adsAvailable = false;
  simulateAds = false;
  locale = 'en';
  /** 'desktop' | 'tablet' | 'mobile' from SDK systemInfo, when available */
  deviceType: string | null = null;

  private sdk: CGSDK | null = null;
  private pendingAd = false;
  private gameplayActive = false;
  private loadingActive = false;

  async init(): Promise<void> {
    const params = qs();
    const opts: AdapterOptions = {
      forceNoAds: params.get('ads') === 'disabled' || params.get('adblock') === '1',
      simulateAds: params.get('ads') === 'sim',
      skipSdk: params.get('sdk') === 'off',
      locale: params.get('lang') ?? undefined,
    };
    this.simulateAds = !!opts.simulateAds;

    const candidate = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;

    if (!opts.skipSdk && candidate) {
      try {
        const started = Date.now();
        await this.withTimeout(Promise.resolve(candidate.init?.()), 4000);
        this.sdk = candidate;
        this.mode = 'crazygames';
        this.adsAvailable = !opts.forceNoAds;
        void started;
      } catch {
        this.sdk = null;
        this.mode = 'local';
        this.adsAvailable = false;
      }
    } else {
      this.sdk = null;
      this.mode = 'local';
      this.adsAvailable = false;
    }

    if (opts.forceNoAds) {
      this.mode = 'local';
      this.adsAvailable = false;
    } else if (this.simulateAds) {
      // QA only (?ads=sim): emulate a portal that serves ads.
      this.adsAvailable = true;
    }

    // AdBlock detection (v3 exposes it only in some builds)
    if (this.mode === 'crazygames' && this.adsAvailable) {
      try {
        const blocked = this.sdk?.ad?.hasAdblock?.();
        if (blocked) this.adsAvailable = false;
      } catch {
        /* ignore */
      }
    }

    const sdkLocale = this.sdk?.user?.systemInfo?.locale;
    this.deviceType = this.sdk?.user?.systemInfo?.device?.type ?? null;
    this.locale = opts.locale || sdkLocale || navigator.language || 'en';
  }

  private withTimeout<T>(p: Promise<T> | undefined, ms: number): Promise<T> {
    if (!p) return Promise.reject(new Error('no init'));
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('sdk init timeout')), ms);
      p.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        },
      );
    });
  }

  loadingStart(): void {
    if (this.loadingActive) return;
    this.loadingActive = true;
    this.call('game', 'loadingStart');
  }

  loadingStop(): void {
    if (!this.loadingActive) return;
    this.loadingActive = false;
    this.call('game', 'loadingStop');
  }

  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this.call('game', 'gameplayStart');
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.call('game', 'gameplayStop');
  }

  happytime(): void {
    this.call('game', 'happytime');
  }

  requestAd(type: AdType, cb: AdCallbacks): void {
    if (this.pendingAd) {
      cb.adError?.({ code: 'busy' });
      return;
    }
    if (this.simulateAds && (!this.sdk || !this.sdk.ad?.requestAd)) {
      this.pendingAd = true;
      window.setTimeout(() => cb.adStarted?.(), 250);
      window.setTimeout(() => {
        this.pendingAd = false;
        cb.adFinished?.();
      }, 1100);
      return;
    }
    if (!this.adsAvailable || !this.sdk?.ad?.requestAd) {
      // Basic Launch / AdBlock: fail fast so the UI can offer alternatives.
      window.setTimeout(() => cb.adError?.({ code: 'unavailable' }), 120);
      return;
    }
    this.pendingAd = true;
    let settled = false;
    const finish = (kind: 'finished' | 'error', err?: unknown) => {
      if (settled) return;
      settled = true;
      this.pendingAd = false;
      if (kind === 'finished') cb.adFinished?.();
      else cb.adError?.(err);
    };
    // Watchdog: a lost callback must never lock the game.
    const watchdog = window.setTimeout(() => finish('error', { code: 'timeout' }), 45000);
    try {
      this.sdk.ad.requestAd(type, {
        adStarted: () => cb.adStarted?.(),
        adFinished: () => {
          window.clearTimeout(watchdog);
          finish('finished');
        },
        adError: (err) => {
          window.clearTimeout(watchdog);
          finish('error', err);
        },
      });
    } catch (err) {
      window.clearTimeout(watchdog);
      finish('error', err);
    }
  }

  getItem(key: string): string | null {
    try {
      if (this.mode === 'crazygames' && this.sdk?.data?.getItem) {
        const v = this.sdk.data.getItem(key);
        if (v !== null && v !== undefined) return v;
      }
    } catch {
      /* fall through to localStorage */
    }
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      if (this.mode === 'crazygames' && this.sdk?.data?.setItem) {
        this.sdk.data.setItem(key, value);
      }
    } catch {
      /* ignore */
    }
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }

  private call<K extends 'game'>(scope: K, method: string): void {
    if (this.mode !== 'crazygames' || !this.sdk) return;
    try {
      const target = this.sdk[scope] as unknown as Record<string, (() => void) | undefined>;
      const fn = target?.[method];
      if (typeof fn === 'function') fn.call(target);
    } catch {
      /* never let SDK plumbing break the loop */
    }
  }
}
