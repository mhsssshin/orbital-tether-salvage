/**
 * AudioManager — every sound is synthesised with the Web Audio API (no assets,
 * which keeps the bundle tiny and the portal happy).
 */

type Ctx = AudioContext;

function makeNoiseBuffer(ctx: Ctx, seconds = 1): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = 0.96 * last + 0.04 * white;
    data[i] = white * 0.8 + last * 0.6;
  }
  return buffer;
}

export class AudioManager {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private thrustGain: GainNode | null = null;
  private thrustFilter: BiquadFilterNode | null = null;
  private thrustSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private adMuted = false;
  private started = false;
  private lastRatchet = 0;

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyGain();
    if (muted) this.thrust(0);
  }

  /** Must be called from a user gesture the first time. */
  ensure(): void {
    if (this.started) {
      void this.ctx?.resume?.();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(ctx.destination);
      this.noise = makeNoiseBuffer(ctx);

      // continuous thruster bed
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
      this.thrustSource = src;
      this.thrustFilter = filter;
      this.thrustGain = gain;
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  private applyGain(): void {
    if (!this.master || !this.ctx) return;
    const target = this.muted || this.adMuted ? 0 : 0.6;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  /** 0..1 thrust intensity. */
  thrust(intensity: number): void {
    if (!this.ctx || !this.thrustGain || !this.thrustFilter) return;
    const i = Math.max(0, Math.min(1, intensity));
    this.thrustGain.gain.setTargetAtTime(i * 0.22, this.ctx.currentTime, 0.05);
    this.thrustFilter.frequency.setTargetAtTime(300 + i * 900, this.ctx.currentTime, 0.08);
  }

  ratchet(): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRatchet < 0.045) return;
    this.lastRatchet = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.1);
  }

  impact(strength = 1): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.2, Math.min(1.6, strength));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 900;
    hp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.2);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 * s, now);
    osc.frequency.exponentialRampToValueAtTime(50, now + 0.16);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.25 * s, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og);
    og.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  explosion(): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.6);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.5, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    sub.connect(sg);
    sg.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.55);
  }

  /** Cash-register blip, pitched up with the delivery combo. */
  settle(combo: number): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const f = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.18);

    const hi = this.ctx.createOscillator();
    hi.type = 'sine';
    hi.frequency.value = f * 2;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.07, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    hi.connect(hg);
    hg.connect(this.master);
    hi.start(now);
    hi.stop(now + 0.14);
  }

  ui(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  alarm(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = i === 0 ? 880 : 660;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + i * 0.13);
      g.gain.linearRampToValueAtTime(0.08, now + i * 0.13 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.13 + 0.12);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.13);
      osc.stop(now + i * 0.13 + 0.13);
    }
  }

  suspend(): void {
    try {
      void this.ctx?.suspend?.();
    } catch {
      /* ignore */
    }
  }

  resume(): void {
    try {
      void this.ctx?.resume?.();
    } catch {
      /* ignore */
    }
  }
}
