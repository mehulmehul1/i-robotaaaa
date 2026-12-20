import type { GameEra } from './types';

export class DualAudioEngine {
  private ctx: AudioContext | null = null;
  private padGain: GainNode | null = null;
  private era: GameEra = 'aaa';
  private combo = 0;
  private unlocked = false;
  public muted = false;

  public setEra(era: GameEra): void {
    this.era = era;
    this.syncPad();
  }

  public unlockFromGesture(): void {
    this.unlocked = true;
    this.init();
  }

  public init(): void {
    if (typeof window === 'undefined' || !this.unlocked) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.startAmbientPad();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncPad();
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    if (!this.padGain || !this.ctx) return;
    const target = !this.muted && !paused && this.era === 'aaa' ? 0.65 : 0;
    this.padGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  }

  public syncPad(): void {
    if (!this.padGain || !this.ctx) return;
    const target = !this.muted && this.era === 'aaa' ? 0.65 : 0;
    this.padGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  private startAmbientPad(): void {
    if (!this.ctx || this.padGain) return;
    const master = this.ctx.createGain();
    master.gain.value = 0;
    master.connect(this.ctx.destination);
    this.padGain = master;

    [55, 82.41, 110.2].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 230;
      const gain = this.ctx.createGain();
      gain.gain.value = i === 0 ? 0.048 : 0.022;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
    });
    this.syncPad();
  }

  private pitchJitter(base: number, range = 0.07): number {
    return base * (1 + (Math.random() * 2 - 1) * range);
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'square',
    vol = 0.11,
    slideTo: number | null = null,
    delay = 0,
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    }
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private noise(dur: number, vol = 0.14, freq = 900): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  /**
   * Soft, low-passed note with a smooth attack/release envelope, so cues swell in
   * gently instead of clicking or cutting through the mix.
   */
  private softNote(
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.05,
    delay = 0,
    attack = 0.07,
    filterFreq = 1100,
    slideTo: number | null = null,
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const attackEnd = now + Math.min(attack, dur * 0.4);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(80, filterFreq), now);
    filter.Q.value = 0.5;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, vol), attackEnd);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  public tileFlip(comboCount?: number): void {
    if (this.muted) return;
    this.init();
    const idx = comboCount !== undefined ? comboCount % 12 : (this.combo = (this.combo + 1) % 12);
    const scale = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0, 880.0, 1046.5, 1174.7];
    const f = scale[idx];
    if (this.era === 'classic') {
      this.tone(f, 0.11, 'square', 0.1, f * 1.45);
    } else {
      this.tone(f, 0.24, 'sine', 0.1);
      this.tone(f * 1.5, 0.3, 'triangle', 0.055);
      this.tone(f * 2.0, 0.2, 'sine', 0.035);
    }
  }

  public jump(): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      this.tone(this.pitchJitter(190), 0.16, 'square', 0.1, 520);
    } else {
      this.tone(this.pitchJitter(142), 0.22, 'sine', 0.13, 390);
      this.noise(0.16, 0.065, 1800);
    }
  }

  public fire(): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      this.tone(this.pitchJitter(920), 0.08, 'sawtooth', 0.08, 180);
    } else {
      this.tone(this.pitchJitter(760), 0.11, 'sawtooth', 0.08, 130);
      this.tone(this.pitchJitter(180), 0.09, 'sine', 0.11, 58);
    }
  }

  public ricochet(): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      this.tone(this.pitchJitter(1180), 0.07, 'square', 0.07, 420);
    } else {
      this.tone(this.pitchJitter(1420), 0.1, 'triangle', 0.09, 520);
      this.noise(0.06, 0.05, 3200);
    }
  }

  /**
   * "Eye is watching" cue: a calm, low-mid two-note watch motif (G4 -> E4) over a
   * soft filtered hum swell. Deliberately quiet and smooth compared with the
   * fire/hit/explosion SFX, with no sawtooth/square bite.
   */
  public eyeWarn(): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      // Mellow triangle version of the same descending motif, low-passed.
      this.softNote(392, 0.34, 'triangle', 0.042, 0, 0.06, 1000);
      this.softNote(329.63, 0.48, 'triangle', 0.038, 0.17, 0.075, 900);
    } else {
      // Filtered hum swell (98 Hz triangle under a 300 Hz low-pass) anchors the cue.
      this.softNote(98, 0.74, 'triangle', 0.036, 0, 0.18, 300);
      // Gentle descending two-note motif: G4 -> E4, sine with a soft sub-octave.
      this.softNote(392, 0.4, 'sine', 0.05, 0, 0.075, 1200);
      this.softNote(329.63, 0.54, 'sine', 0.046, 0.17, 0.085, 1050);
      this.softNote(164.81, 0.5, 'sine', 0.022, 0.17, 0.1, 700);
    }
  }

  public eyeZap(): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      this.tone(1100, 0.42, 'sawtooth', 0.15, 90);
      this.noise(0.42, 0.18, 1600);
    } else {
      this.tone(95, 0.62, 'sawtooth', 0.18, 32);
      this.tone(1280, 0.42, 'sawtooth', 0.1, 160);
      this.noise(0.52, 0.2, 2400);
    }
  }

  public explosion(): void {
    if (this.muted) return;
    this.init();
    this.noise(0.46, 0.2, this.era === 'aaa' ? 1400 : 900);
    this.tone(this.era === 'aaa' ? 95 : 130, 0.38, 'sawtooth', 0.15, 26);
  }

  public bossHit(): void {
    if (this.muted) return;
    this.init();
    this.tone(this.pitchJitter(240), 0.18, 'sawtooth', 0.14, 90);
    this.noise(0.14, 0.12, 1900);
  }

  public bonus(): void {
    if (this.muted) return;
    this.init();
    const t = this.era === 'aaa' ? 'triangle' : 'square';
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.16, t, 0.095, null, i * 0.075);
    });
  }

  public shieldBreak(): void {
    if (this.muted) return;
    this.init();
    this.noise(0.5, 0.18, 3200);
    [880, 659, 523, 392].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.09, f * 0.5, i * 0.05));
  }

  public eraSwap(): void {
    if (this.muted) return;
    this.init();
    this.tone(180, 0.2, 'sawtooth', 0.09, 920);
    this.tone(920, 0.24, 'sine', 0.075, 220);
  }

  public footstep(heavy = false): void {
    if (this.muted) return;
    this.init();
    if (this.era === 'classic') {
      this.tone(this.pitchJitter(heavy ? 110 : 155), heavy ? 0.06 : 0.032, 'square', heavy ? 0.05 : 0.022, 65);
    } else {
      this.tone(this.pitchJitter(heavy ? 72 : 105), heavy ? 0.1 : 0.055, 'sine', heavy ? 0.095 : 0.042, 36);
      this.noise(heavy ? 0.08 : 0.04, heavy ? 0.055 : 0.02, heavy ? 520 : 880);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.padGain = null;
    }
  }
}
