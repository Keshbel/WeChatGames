// Studio Audio Engine:
// 1) Supports REAL MP3/OGG tracks (auto-loaded from /audio/combat.mp3 & /audio/drop.mp3 OR dropped in UI!)
// 2) Live Web Audio AnalyserNode FFT bass detector so PixiJS glow & vessel walls dance to REAL music!
// 3) Clean multi-section synth fallback if no MP3 track is loaded yet.

export type MusicMode = 'calm' | 'combat' | 'riser' | 'godmode';

const MAIN_CHORDS = [
  { root: 73.42, triad: [293.66, 349.23, 440.0] },
  { root: 58.27, triad: [233.08, 293.66, 349.23] },
  { root: 98.0, triad: [196.0, 233.08, 293.66] },
  { root: 110.0, triad: [220.0, 277.18, 329.63] },
];

const DROP_LEADS: number[][][] = [
  [
    [293.66, 0, 311.13, 293.66, 440.0, 0, 311.13, 0, 293.66, 311.13, 440.0, 466.16, 440.0, 0, 349.23, 311.13],
    [311.13, 0, 349.23, 311.13, 466.16, 0, 349.23, 0, 311.13, 0, 293.66, 311.13, 440.0, 0, 311.13, 293.66],
    [587.33, 0, 622.25, 587.33, 440.0, 0, 466.16, 440.0, 349.23, 0, 311.13, 349.23, 440.0, 0, 523.25, 0],
    [523.25, 466.16, 440.0, 349.23, 311.13, 0, 293.66, 0, 440.0, 554.37, 659.25, 0, 880.0, 0, 659.25, 554.37],
  ],
  [
    [587.33, 0, 0, 440.0, 523.25, 0, 587.33, 0, 698.46, 0, 659.25, 587.33, 523.25, 0, 440.0, 0],
    [466.16, 0, 0, 349.23, 440.0, 0, 466.16, 0, 587.33, 0, 523.25, 466.16, 440.0, 0, 349.23, 0],
    [523.25, 0, 0, 392.0, 440.0, 0, 523.25, 0, 659.25, 0, 587.33, 523.25, 440.0, 0, 392.0, 0],
    [659.25, 0, 587.33, 523.25, 440.0, 0, 554.37, 0, 659.25, 0, 880.0, 0, 783.99, 659.25, 554.37, 0],
  ],
];

const PINBALL_SCALE = [293.66, 349.23, 440.0, 523.25, 587.33, 698.46, 880.0, 1046.5];

export class AdaptiveAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private driveBus: WaveShaperNode | null = null;
  private sfxBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private fftData: Uint8Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Custom MP3/OGG studio tracks
  private customCombatBuf: AudioBuffer | null = null;
  private customDropBuf: AudioBuffer | null = null;
  private customCombatName = '';
  private customDropName = '';
  private activeSource: AudioBufferSourceNode | null = null;
  private activeSourceGain: GainNode | null = null;
  private triedAutoLoad = false;

  private isMuted = false;
  private isRunning = false;
  private schedulerId: number | null = null;

  private nextNoteTime = 0;
  private currentStep = 0;
  private barIndex = 0;
  private dropIdx = 0;

  private mode: MusicMode = 'calm';
  private bpm = 122;
  private synthBeatPulse = 0;
  private lastBeatSec = 0;

  private lastShot = 0;
  private lastBounce = 0;
  private lastPop = 0;
  private lastGem = 0;

  public unlockAndStart(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 7;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.isMuted ? 0 : 0.85;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.72;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.fftData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      this.driveBus = this.ctx.createWaveShaper();
      this.driveBus.curve = this.makeDistortionCurve(30);
      const dg = this.ctx.createGain();
      dg.gain.value = 0.42;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.68;

      this.musicGain.connect(this.analyser);
      this.analyser.connect(comp);
      this.driveBus.connect(dg);
      dg.connect(this.musicGain);
      this.sfxBus.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') void this.ctx.resume();

    if (!this.triedAutoLoad) {
      this.triedAutoLoad = true;
      void this.tryAutoloadDefaultTracks();
    }

    if (!this.isRunning) {
      this.isRunning = true;
      this.currentStep = 0;
      this.barIndex = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.schedulerId = window.setInterval(() => this.schedule(), 25);
    }
  }

  private async tryAutoloadDefaultTracks(): Promise<void> {
    await this.tryFetchTrack('/audio/combat.mp3', 'combat', 'combat.mp3');
    await this.tryFetchTrack('/audio/drop.mp3', 'drop', 'drop.mp3');
  }

  private async tryFetchTrack(url: string, slot: 'combat' | 'drop', label: string): Promise<void> {
    if (!this.ctx) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const ctype = res.headers.get('content-type') || '';
      if (ctype.includes('text/html')) return;
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      if (slot === 'combat') {
        this.customCombatBuf = buf;
        this.customCombatName = label;
      } else {
        this.customDropBuf = buf;
        this.customDropName = label;
      }
      if (this.mode === 'combat' && slot === 'combat') this.startCustomLoop(buf, 0.4);
    } catch {
      // Optional user tracks not present — fallback synth works seamlessly
    }
  }

  public async loadCustomFile(file: File, slot: 'combat' | 'drop'): Promise<boolean> {
    this.unlockAndStart();
    if (!this.ctx) return false;
    try {
      const arr = await file.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      if (slot === 'combat') {
        this.customCombatBuf = buf;
        this.customCombatName = file.name.replace(/\.[^.]+$/, '').slice(0, 22);
        if (this.mode === 'combat' || this.mode === 'calm') this.startCustomLoop(buf, 0.3);
      } else {
        this.customDropBuf = buf;
        this.customDropName = file.name.replace(/\.[^.]+$/, '').slice(0, 22);
        if (this.mode === 'godmode') this.startCustomLoop(buf, 0.15);
      }
      return true;
    } catch {
      return false;
    }
  }

  public hasCustomCombat(): boolean {
    return this.customCombatBuf !== null;
  }

  public hasCustomDrop(): boolean {
    return this.customDropBuf !== null;
  }

  public getCurrentDropName(): string {
    if (this.customDropBuf) return this.customDropName || 'CUSTOM DROP';
    return this.dropIdx === 0 ? 'INDUSTRIAL STOMP' : 'CYTOKINE ANTHEM';
  }

  public getCombatTrackName(): string {
    return this.customCombatName || 'SYNTH COMBAT';
  }

  public getCurrentBpm(): number {
    return this.mode === 'godmode' ? 148 : this.bpm;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public stop(): void {
    this.isRunning = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.stopCustomLoop(0.1);
  }

  private startCustomLoop(buf: AudioBuffer, fadeSec: number): void {
    if (!this.ctx || !this.musicGain) return;
    this.stopCustomLoop(fadeSec);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(1.0, now + Math.max(0.04, fadeSec));

    src.connect(g);
    g.connect(this.musicGain);
    src.start(now);

    this.activeSource = src;
    this.activeSourceGain = g;
  }

  private stopCustomLoop(fadeSec: number): void {
    if (!this.ctx || !this.activeSource || !this.activeSourceGain) return;
    const now = this.ctx.currentTime;
    const src = this.activeSource;
    const g = this.activeSourceGain;
    this.activeSource = null;
    this.activeSourceGain = null;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(Math.max(0.001, g.gain.value), now);
    g.gain.linearRampToValueAtTime(0.001, now + Math.max(0.04, fadeSec));
    try {
      src.stop(now + fadeSec + 0.05);
    } catch {
      // already stopped
    }
  }

  public setMusicMode(nextMode: MusicMode, wave: number): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;

    if (nextMode === 'calm') {
      this.bpm = 104;
      if (this.customCombatBuf) this.stopCustomLoop(0.5);
    } else if (nextMode === 'combat') {
      this.bpm = Math.min(130, 118 + wave * 2);
      if (this.customCombatBuf) {
        this.startCustomLoop(this.customCombatBuf, 0.45);
      } else {
        this.stopCustomLoop(0.25);
      }
    } else if (nextMode === 'riser') {
      this.dropIdx = (this.dropIdx + 1) % DROP_LEADS.length;
      this.stopCustomLoop(0.35);
      this.playBuildUpRiser(0.95);
    } else if (nextMode === 'godmode') {
      this.barIndex = 0;
      this.currentStep = 0;
      if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.02;
      this.playGodModeDropImpact();
      if (this.customDropBuf) {
        this.startCustomLoop(this.customDropBuf, 0.06);
      }
    }
  }

  // Real-time FFT bass detector (syncs visuals to ANY MP3 track OR synth beat!)
  public getBeatPulse(): number {
    if (this.analyser && this.fftData && this.activeSource) {
      this.analyser.getByteFrequencyData(this.fftData);
      let bassSum = 0;
      for (let i = 0; i < 6; i++) bassSum += this.fftData[i];
      const norm = Math.max(0, (bassSum / (6 * 255) - 0.35) * 1.85);
      return Math.min(1, norm);
    }
    if (!this.ctx) return 0;
    const elapsed = Math.max(0, this.ctx.currentTime - this.lastBeatSec);
    return Math.min(1, this.synthBeatPulse * Math.exp(-elapsed * 8.5));
  }

  public getEqualizerBars(count: number): number[] {
    const out: number[] = [];
    if (this.analyser && this.fftData && (this.activeSource || this.isRunning)) {
      this.analyser.getByteFrequencyData(this.fftData);
      const step = Math.max(1, Math.floor(40 / count));
      for (let i = 0; i < count; i++) {
        out.push(this.fftData[i * step] / 255);
      }
      return out;
    }
    for (let i = 0; i < count; i++) out.push(0.15);
    return out;
  }

  private isUsingCustomForCurrentMode(): boolean {
    if (this.mode === 'combat' && this.customCombatBuf) return true;
    if (this.mode === 'godmode' && this.customDropBuf) return true;
    return false;
  }

  private schedule(): void {
    if (!this.ctx || !this.isRunning) return;
    if (this.mode === 'riser' || this.isUsingCustomForCurrentMode()) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
      return;
    }
    const activeBpm = this.getCurrentBpm();
    while (this.nextNoteTime < this.ctx.currentTime + 0.11) {
      this.scheduleSynthStep(this.currentStep, this.barIndex, this.nextNoteTime);
      this.nextNoteTime += 60 / activeBpm / 4;
      this.currentStep = (this.currentStep + 1) % 16;
      if (this.currentStep === 0) {
        this.barIndex = (this.barIndex + 1) % (this.mode === 'godmode' ? 4 : 8);
      }
    }
  }

  private scheduleSynthStep(step: number, bar: number, time: number): void {
    if (!this.ctx || !this.musicGain || !this.driveBus) return;
    const isQuarter = step % 4 === 0;
    const isGod = this.mode === 'godmode';
    const isCalm = this.mode === 'calm';
    const chord = MAIN_CHORDS[bar % 4];

    if (isQuarter) {
      this.lastBeatSec = time;
      this.synthBeatPulse = isGod ? 1.0 : isCalm ? 0.35 : 0.7;
    }

    if (step === 0) {
      this.playPadChord(time, chord.triad, isGod ? 0.12 : 0.08, (60 / this.getCurrentBpm()) * 3.7);
    }

    if (isCalm) {
      if (step === 0 || step === 8) this.playKick(time, 0.42, 100, 42, 0.15, false);
      return;
    }

    if (isQuarter || (isGod && (step === 6 || step === 14))) {
      this.playKick(time, isGod ? 0.92 : 0.72, isGod ? 185 : 145, 38, 0.19, isGod);
    }
    if (step === 4 || step === 12) this.playSnare(time, isGod ? 0.58 : 0.34);
    if (step % 2 === 0 || isGod) this.playHat(time, step % 4 === 2 ? 0.22 : 0.08, 0.04);

    if (step % 2 === 0) {
      const oct = step % 4 === 2 ? chord.root * 2 : chord.root;
      this.playBass(time, oct, isGod ? 0.42 : 0.32, isGod ? 2100 : 880, 0.13, isGod);
    }

    if (isGod) {
      const freq = DROP_LEADS[this.dropIdx][bar % 4][step];
      if (freq > 0) this.playLead(time, freq, 0.22, 0.13);
    } else if (bar >= 4 && step % 2 === 0) {
      const note = chord.triad[(step / 2) % 3] * (step >= 8 ? 2 : 1);
      this.playPluck(time, note, 0.12, 0.14);
    }
  }

  private playBuildUpRiser(dur: number): void {
    if (!this.ctx || !this.driveBus) return;
    const now = this.ctx.currentTime;
    const sweepDur = dur * 0.82;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(146.83, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + sweepDur);
    g.gain.setValueAtTime(0.05, now);
    g.gain.linearRampToValueAtTime(0.32, now + sweepDur - 0.03);
    g.gain.linearRampToValueAtTime(0.001, now + sweepDur);
    osc.connect(g);
    g.connect(this.driveBus);
    osc.start(now);
    osc.stop(now + sweepDur + 0.02);

    [0, 0.16, 0.32, 0.44, 0.54, 0.62, 0.68, 0.73, 0.77].forEach((offset, idx) => {
      this.playSnare(now + offset, 0.24 + idx * 0.04);
    });
  }

  private playGodModeDropImpact(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(240, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.65);
    sg.gain.setValueAtTime(0.85, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    sub.connect(sg);
    sg.connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + 0.72);
  }

  private makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private playPadChord(time: number, notes: number[], gainVal: number, dur: number): void {
    if (!this.ctx || !this.musicGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    filter.connect(g);
    g.connect(this.musicGain);
    for (const f of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  private playPluck(time: number, freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, time);
    f.frequency.exponentialRampToValueAtTime(360, time + dur);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playKick(time: number, gainVal: number, startHz: number, endHz: number, dur: number, driven: boolean): void {
    if (!this.ctx || !this.musicGain || !this.driveBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + dur * 0.55);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(g);
    g.connect(driven ? this.driveBus : this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playSnare(time: number, gainVal: number): void {
    if (!this.ctx || !this.driveBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1850;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    src.connect(f);
    f.connect(g);
    g.connect(this.driveBus);
    src.start(time);
    src.stop(time + 0.16);
  }

  private playHat(time: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playBass(time: number, freq: number, gainVal: number, cutoff: number, dur: number, driven: boolean): void {
    if (!this.ctx || !this.musicGain || !this.driveBus) return;
    const osc = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, time);
    f.frequency.exponentialRampToValueAtTime(160, time + dur);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(driven ? this.driveBus : this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playLead(time: number, freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.driveBus) return;
    const osc = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3400, time);
    f.frequency.exponentialRampToValueAtTime(800, time + dur);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(this.driveBus);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  // ---- SFX ----
  public playShot(isGodMode: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShot < 0.07) return;
    this.lastShot = now;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGodMode ? 'sawtooth' : 'triangle';
    const base = isGodMode ? 560 : 420;
    osc.frequency.setValueAtTime(base + Math.random() * 45, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.45, now + 0.055);
    g.gain.setValueAtTime(isGodMode ? 0.07 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playPinballBounce(combo: number, isFusion: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBounce < 0.03) return;
    this.lastBounce = now;
    const note = PINBALL_SCALE[combo % PINBALL_SCALE.length];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(note * (isFusion ? 1.5 : 1.0), now);
    osc.frequency.exponentialRampToValueAtTime(note * 1.25, now + 0.048);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playPop(combo: number, isBig: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (!isBig && now - this.lastPop < 0.035) return;
    this.lastPop = now;
    const note = PINBALL_SCALE[Math.floor(combo / 3) % PINBALL_SCALE.length];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isBig ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(note * (isBig ? 0.55 : 0.9), now);
    osc.frequency.exponentialRampToValueAtTime(note * 1.5, now + (isBig ? 0.14 : 0.07));
    g.gain.setValueAtTime(isBig ? 0.22 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isBig ? 0.15 : 0.08));
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playGemPickup(runDna: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGem < 0.04) return;
    this.lastGem = now;
    const note = PINBALL_SCALE[(runDna % 6) + 2];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(note, now);
    osc.frequency.exponentialRampToValueAtTime(note * 1.25, now + 0.05);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playWarningBeep(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.07);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playUpgradeClick(level: number): void {
    this.unlockAndStart();
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const base = 330 * Math.pow(1.08, Math.min(10, level));
    [base, base * 1.5].forEach((f, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playGate(isHot: boolean, isCool: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const notes = isHot ? [293.66, 440, 587.33, 880] : isCool ? [523.25, 659.25, 783.99] : [293.66, 349.23, 440, 587.33];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isHot ? 'sawtooth' : 'triangle';
      const t = now + idx * 0.032;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playDamage(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.27);
  }
}
