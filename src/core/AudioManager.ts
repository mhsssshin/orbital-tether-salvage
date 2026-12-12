/**
 * AudioManager — every sound is synthesised with the Web Audio API (no assets,
 * which keeps the bundle tiny and the portal happy).
 */

import { Music, makeImpulse, type SongSpec } from './Music';

type Ctx = AudioContext;

/** Industrial-ambient salvage groove: D minor, slow and spacious. */
const SONG_FLY: SongSpec = {
  bpm: 96,
  chords: [
    [50, 57, 60, 65],
    [46, 53, 58, 62],
    [48, 55, 60, 64],
    [45, 52, 57, 61],
  ],
  kick: 'x-----x---x-----',
  snare: '----x-------x---',
  hat: '--x---x---x---xx',
  bass: '0.....0...0..2..',
  arp: '0.1.2.3.2.1.0.2.',
  arpOctave: 12,
  padType: 'sawtooth',
  arpType: 'triangle',
  bassType: 'sawtooth',
  padCutoff: 1200,
};

const SONG_DOCK: SongSpec = {
  ...SONG_FLY,
  bpm: 84,
  chords: [
    [53, 57, 60, 64],
    [50, 53, 57, 60],
    [46, 53, 57, 62],
    [48, 55, 58, 64],
  ],
  arp: '0...2...1...3...',
};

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
  private final: GainNode | null = null;
  private music: Music | null = null;
  private musicMode: 'title' | 'fly' | 'dock' = 'title';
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
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.final = ctx.createGain();
      this.final.gain.value = this.muted ? 0 : 0.85;
      this.final.connect(comp);
      const verb = ctx.createConvolver();
      verb.buffer = makeImpulse(ctx, 2.8, 2.4);
      const verbIn = ctx.createGain();
      verbIn.gain.value = 1;
      verbIn.connect(verb);
      const verbOut = ctx.createGain();
      verbOut.gain.value = 0.42;
      verb.connect(verbOut);
      verbOut.connect(this.final);
      this.master = ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.final);
      const sfxSend = ctx.createGain();
      sfxSend.gain.value = 0.22;
      this.master.connect(sfxSend);
      sfxSend.connect(verbIn);
      this.noise = makeNoiseBuffer(ctx);
      this.music = new Music(ctx, this.final, verbIn, this.noise);
      this.setMusic(this.musicMode);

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
    if (!this.final || !this.ctx) return;
    const target = this.muted || this.adMuted ? 0 : 0.85;
    this.final.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  setMusic(mode: 'title' | 'fly' | 'dock'): void {
    this.musicMode = mode;
    if (!this.music) return;
    if (mode === 'dock') {
      this.music.play(SONG_DOCK);
      this.music.setIntensity(0.5);
    } else {
      this.music.play(SONG_FLY);
      this.music.setIntensity(mode === 'fly' ? 1 : 0.3);
    }
  }

  setDanger(v: number): void {
    this.music?.setDanger(v);
  }

  private blip(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  private whooshN(dur: number, f0: number, f1: number, vol: number): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(f0, now);
    bp.frequency.exponentialRampToValueAtTime(f1, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now, Math.random() * 0.3);
    src.stop(now + dur + 0.05);
  }

  /** magnetic grapple shot */
  tetherFire(): void {
    this.blip('sawtooth', 1400, 260, 0.16, 0.08);
    this.blip('sine', 220, 660, 0.12, 0.1, 0.02);
  }

  sling(power = 1): void {
    this.whooshN(0.35, 400, 3200, 0.3 * Math.min(1.4, power));
    this.blip('triangle', 300, 900, 0.18, 0.08);
  }

  launch(): void {
    this.whooshN(0.9, 200, 1800, 0.35);
    this.blip('sawtooth', 80, 220, 0.6, 0.12);
  }

  pickup(): void {
    this.blip('sine', 880, 1760, 0.14, 0.12);
    this.blip('sine', 1320, 2640, 0.14, 0.08, 0.06);
  }

  purchase(): void {
    [659, 880, 1318].forEach((f, i) => this.blip('square', f, f, 0.12, 0.06, i * 0.06));
  }

  zoneStinger(index: number): void {
    const base = 220 * Math.pow(2, (index - 1) * 3 / 12);
    [1, 1.5, 2].forEach((m, i) => this.blip('sawtooth', base * m, base * m, 0.7, 0.05, i * 0.12));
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
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.7, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.95);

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
