import type { FeverStage } from './types';

// D minor / Phrygian musical frequencies (Hz)
const BASS_PATTERN: number[] = [
  73.42, 0, 73.42, 73.42, 87.31, 0, 73.42, 0,
  116.54, 0, 110.0, 0, 98.0, 0, 87.31, 73.42,
];

const LEAD_BARS: number[][] = [
  [293.66, 0, 349.23, 440.0, 0, 349.23, 523.25, 440.0, 587.33, 0, 523.25, 440.0, 466.16, 440.0, 349.23, 329.63],
  [293.66, 349.23, 440.0, 587.33, 523.25, 440.0, 466.16, 0, 440.0, 349.23, 392.0, 440.0, 587.33, 659.25, 698.46, 587.33],
];

const POP_SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 880.0];

export class AdaptiveAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private isMuted = false;
  private isRunning = false;
  private schedulerId: number | null = null;

  private nextNoteTime = 0;
  private currentStep = 0;
  private barIndex = 0;

  private stage: FeverStage = 0;
  private bpm = 104;
  private beatPulse = 0;
  private lastBeatSec = 0;

  private lastShotSfx = 0;
  private lastPopSfx = 0;

  public unlockAndStart(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.isMuted ? 0 : 0.78;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.65;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.72;

      this.musicBus.connect(compressor);
      this.sfxBus.connect(compressor);
      compressor.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.isRunning) {
      this.isRunning = true;
      this.currentStep = 0;
      this.barIndex = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.schedulerId = window.setInterval(() => this.schedule(), 25);
    }
  }

  public stop(): void {
    this.isRunning = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public setIntensity(stage: FeverStage, bpm: number): void {
    this.stage = stage;
    this.bpm = bpm;
  }

  public getBeatPulse(): number {
    if (!this.ctx) return 0;
    const elapsed = Math.max(0, this.ctx.currentTime - this.lastBeatSec);
    const decay = Math.exp(-elapsed * 8.5);
    return Math.min(1, this.beatPulse * decay);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private schedule(): void {
    if (!this.ctx || !this.isRunning) return;
    const ahead = 0.11;
    while (this.nextNoteTime < this.ctx.currentTime + ahead) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      const secondsPer16th = 60 / this.bpm / 4;
      this.nextNoteTime += secondsPer16th;
      this.currentStep = (this.currentStep + 1) % 16;
      if (this.currentStep === 0) {
        this.barIndex = (this.barIndex + 1) % LEAD_BARS.length;
      }
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx || !this.musicBus) return;
    const st = this.stage;

    // Beat pulse tracking for visual sync
    const isQuarter = step % 4 === 0;
    if (isQuarter) {
      this.lastBeatSec = time;
      this.beatPulse = st >= 2 ? 1.0 : st === 1 ? 0.68 : 0.42;
    }

    // 1) Heartbeat / Kick layer
    if (st === 0) {
      // Calm biological lub-dub heartbeat
      if (step === 0 || step === 8) this.playKick(time, 0.52, 95, 42, 0.16);
      if (step === 3 || step === 11) this.playKick(time, 0.34, 78, 38, 0.12);
    } else if (st === 1) {
      // Driving 4-on-the-floor kick
      if (isQuarter) this.playKick(time, 0.72, 130, 44, 0.17);
    } else {
      // Heavy Overdrive Electro Kick (plus extra syncopated kick on step 14)
      if (isQuarter || step === 14) {
        this.playKick(time, st === 3 ? 0.96 : 0.88, 165, 40, 0.2);
      }
    }

    // 2) Hi-Hats & Snare
    if (st === 0 && (step === 4 || step === 12)) {
      this.playHat(time, 0.06, 0.04);
    } else if (st === 1) {
      if (step % 2 === 0) this.playHat(time, step % 4 === 2 ? 0.16 : 0.07, 0.045);
      if (step === 4 || step === 12) this.playSnare(time, 0.25);
    } else if (st >= 2) {
      // Crisp 16th hats + slamming snare on 2 & 4
      this.playHat(time, step % 4 === 2 ? 0.22 : step % 2 === 1 ? 0.1 : 0.07, step % 4 === 2 ? 0.07 : 0.03);
      if (step === 4 || step === 12) this.playSnare(time, 0.48);
    }

    // 3) Bassline
    const bassFreq = BASS_PATTERN[step];
    if (bassFreq > 0) {
      if (st === 0 && (step === 0 || step === 8)) {
        this.playBass(time, bassFreq, 0.28, 320, 0.26, 'triangle');
      } else if (st === 1) {
        this.playBass(time, bassFreq, 0.32, 720, 0.16, 'sawtooth');
      } else if (st >= 2) {
        // Aggressive acid-electro rolling octave bass
        const freq = step % 2 === 1 ? bassFreq * 2 : bassFreq;
        this.playBass(time, freq, 0.42, st === 3 ? 1950 : 1450, 0.13, 'sawtooth');
      }
    }

    // 4) Overdrive Synth Lead (Stage 2 & 3 = THE DROP!)
    if (st >= 2) {
      const leadFreq = LEAD_BARS[this.barIndex][step];
      if (leadFreq > 0) {
        this.playLead(time, leadFreq, st === 3 ? 0.24 : 0.2, 0.13);
      }
    }

    // 5) Overheat high tension pulse (Stage 3)
    if (st === 3 && step % 4 === 2) {
      this.playLead(time, 1174.66, 0.09, 0.06);
    }
  }

  private playKick(time: number, gainVal: number, startHz: number, endHz: number, dur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + dur * 0.65);

    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playSnare(time: number, gainVal: number): void {
    if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1100;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.14);

    // Snare body snap
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + 0.07);
    og.gain.setValueAtTime(gainVal * 0.55, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    osc.connect(og);
    og.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.09);
  }

  private playHat(time: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6800;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicBus);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playBass(
    time: number,
    freq: number,
    gainVal: number,
    cutoff: number,
    dur: number,
    type: OscillatorType
  ): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.Q.value = 3.5;
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(140, cutoff * 0.22), time + dur);

    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playLead(time: number, freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.006, time); // slight detune for fat synth sound

    filter.type = 'lowpass';
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(750, time + dur);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.musicBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.01);
    osc2.stop(time + dur + 0.01);
  }

  // ---------------- SFX ----------------

  public playShot(isOverdrive: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotSfx < 0.055) return;
    this.lastShotSfx = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isOverdrive ? 'sawtooth' : 'sine';
    const base = isOverdrive ? 660 : 520;
    osc.frequency.setValueAtTime(base + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.42, now + 0.055);

    g.gain.setValueAtTime(isOverdrive ? 0.08 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playPop(combo: number, isBig: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (!isBig && now - this.lastPopSfx < 0.032) return;
    this.lastPopSfx = now;

    const note = POP_SCALE[Math.min(POP_SCALE.length - 1, Math.floor(combo / 4) % POP_SCALE.length)];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isBig ? 'triangle' : 'sine';

    osc.frequency.setValueAtTime(note * (isBig ? 0.75 : 1.0), now);
    osc.frequency.exponentialRampToValueAtTime(note * (isBig ? 1.8 : 1.5), now + (isBig ? 0.14 : 0.075));

    g.gain.setValueAtTime(isBig ? 0.24 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isBig ? 0.16 : 0.085));

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playGate(isHot: boolean, isCool: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const notes = isHot
      ? [293.66, 440.0, 587.33, 880.0]
      : isCool
      ? [523.25, 659.25, 783.99]
      : [293.66, 349.23, 440.0, 587.33];

    notes.forEach((f, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isHot ? 'sawtooth' : 'triangle';
      const t = now + idx * 0.035;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playOverdriveDrop(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;

    // Massive sub drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(220, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.55);
    sg.gain.setValueAtTime(0.6, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    sub.connect(sg);
    sg.connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + 0.62);

    // Bright power chord impact
    [293.66, 440.0, 587.33].forEach((freq) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4200, now);
      filter.frequency.exponentialRampToValueAtTime(600, now + 0.45);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  public playThermalVent(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Steam/shockwave blast
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);
    src.start(now);
    src.stop(now + 0.5);

    this.playOverdriveDrop();
  }

  public playDamage(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.22);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}
