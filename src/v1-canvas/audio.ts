// Multi-section adaptive synth engine:
// - Main Combat: 16-bar evolving dark electronic composition (Intro/Groove -> Lift -> Counter-melody -> Breakdown/Fill)
// - God Mode Build-Up: 0.85s snare roll + pitch riser + 0.14s DEAD SILENCE before the drop!
// - God Mode Drop: 3 DISTINCT 8-bar compositions (Industrial Stomp / Acid Breakbeat / Melodic Synth-Metal)

export type MusicMode = 'calm' | 'combat' | 'riser' | 'godmode';

// Real 4-bar chord progressions (Hz)
// Dm -> Bb -> Gm -> A7 (classic dramatic dark electronic progression)
const MAIN_CHORDS = [
  { root: 73.42, triad: [293.66, 349.23, 440.0] },   // Dm
  { root: 58.27, triad: [233.08, 293.66, 349.23] },  // Bb
  { root: 98.0, triad: [196.0, 233.08, 293.66] },    // Gm
  { root: 110.0, triad: [220.0, 277.18, 329.63] },   // A (harmonic minor pull!)
];

// Main Section A (Groove arp pattern - step offsets into triad/scale)
const MAIN_MELODY_B: number[][] = [
  [587.33, 0, 523.25, 0, 440.0, 0, 349.23, 440.0, 523.25, 0, 440.0, 0, 349.23, 0, 329.63, 0],
  [466.16, 0, 440.0, 0, 349.23, 0, 293.66, 349.23, 440.0, 0, 349.23, 0, 329.63, 0, 293.66, 0],
  [392.0, 0, 466.16, 0, 587.33, 0, 523.25, 466.16, 440.0, 0, 392.0, 0, 349.23, 0, 329.63, 0],
  [440.0, 0, 554.37, 0, 659.25, 0, 587.33, 554.37, 659.25, 0, 739.99, 0, 880.0, 0, 0, 0],
];

// --- 3 COMPLETELY DIFFERENT GOD-MODE DROP TRACKS (each 4 bars x 2 halves = 8 bars) ---
interface DropTrack {
  name: string;
  bpm: number;
  bassRoots: number[];
  kickSteps: number[];
  snareSteps: number[];
  leadA: number[][]; // bars 0..3
  leadB: number[][]; // bars 4..7 (escalated climax!)
}

const DROP_TRACKS: DropTrack[] = [
  // DROP 1: INDUSTRIAL CYBER-METAL STOMP (KORRIDOR vibe — heavy syncopation, Phrygian riffs)
  {
    name: 'INDUSTRIAL STOMP',
    bpm: 148,
    bassRoots: [73.42, 77.78, 73.42, 65.41], // D2, Eb2, D2, C2
    kickSteps: [0, 3, 6, 8, 10, 14],
    snareSteps: [4, 12],
    leadA: [
      [293.66, 0, 311.13, 293.66, 440.0, 0, 311.13, 0, 293.66, 311.13, 440.0, 466.16, 440.0, 0, 349.23, 311.13],
      [311.13, 0, 349.23, 311.13, 466.16, 0, 349.23, 0, 311.13, 0, 293.66, 311.13, 440.0, 0, 311.13, 293.66],
      [587.33, 0, 622.25, 587.33, 440.0, 0, 466.16, 440.0, 349.23, 0, 311.13, 349.23, 440.0, 0, 523.25, 0],
      [523.25, 466.16, 440.0, 349.23, 311.13, 0, 293.66, 0, 440.0, 554.37, 659.25, 0, 880.0, 0, 659.25, 554.37],
    ],
    leadB: [
      [587.33, 587.33, 622.25, 587.33, 880.0, 0, 698.46, 622.25, 587.33, 0, 698.46, 880.0, 932.33, 880.0, 698.46, 622.25],
      [622.25, 0, 698.46, 783.99, 932.33, 0, 783.99, 698.46, 622.25, 698.46, 783.99, 698.46, 622.25, 587.33, 523.25, 466.16],
      [587.33, 0, 880.0, 0, 783.99, 698.46, 622.25, 587.33, 698.46, 0, 932.33, 0, 880.0, 783.99, 698.46, 587.33],
      [880.0, 880.0, 783.99, 698.46, 659.25, 587.33, 554.37, 440.0, 554.37, 659.25, 880.0, 1108.73, 1174.66, 0, 880.0, 0],
    ],
  },
  // DROP 2: HYPER ACID BREAKBEAT (frenetic broken rhythm, soaring bass glides)
  {
    name: 'ACID BREAKBEAT',
    bpm: 158,
    bassRoots: [87.31, 98.0, 116.54, 110.0], // F2, G2, Bb2, A2
    kickSteps: [0, 2, 7, 10, 13],
    snareSteps: [4, 12, 15],
    leadA: [
      [349.23, 440.0, 523.25, 698.46, 0, 523.25, 440.0, 0, 698.46, 0, 659.25, 523.25, 440.0, 523.25, 659.25, 0],
      [392.0, 466.16, 587.33, 783.99, 0, 587.33, 466.16, 0, 783.99, 0, 698.46, 587.33, 466.16, 587.33, 698.46, 0],
      [466.16, 587.33, 698.46, 932.33, 0, 880.0, 698.46, 587.33, 932.33, 0, 880.0, 783.99, 698.46, 587.33, 523.25, 466.16],
      [440.0, 554.37, 659.25, 880.0, 0, 880.0, 659.25, 554.37, 1108.73, 0, 880.0, 659.25, 554.37, 659.25, 880.0, 0],
    ],
    leadB: [
      [698.46, 0, 880.0, 1046.5, 880.0, 698.46, 523.25, 698.46, 1046.5, 0, 987.77, 880.0, 698.46, 880.0, 1046.5, 0],
      [783.99, 0, 932.33, 1174.66, 932.33, 783.99, 587.33, 783.99, 1174.66, 0, 1046.5, 932.33, 783.99, 698.46, 587.33, 0],
      [932.33, 880.0, 783.99, 698.46, 932.33, 0, 1174.66, 0, 1046.5, 932.33, 880.0, 783.99, 698.46, 783.99, 880.0, 932.33],
      [1108.73, 0, 880.0, 1108.73, 1318.51, 0, 1108.73, 880.0, 1318.51, 1174.66, 1108.73, 880.0, 659.25, 880.0, 1174.66, 0],
    ],
  },
  // DROP 3: EPIC MELODIC SYNTHWAVE OVERDRIVE (euphoric heroic minor anthem!)
  {
    name: 'CYTOKINE ANTHEM',
    bpm: 142,
    bassRoots: [73.42, 58.27, 65.41, 82.41], // D2, Bb1, C2, E2
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    leadA: [
      [587.33, 0, 0, 440.0, 523.25, 0, 587.33, 0, 698.46, 0, 659.25, 587.33, 523.25, 0, 440.0, 0],
      [466.16, 0, 0, 349.23, 440.0, 0, 466.16, 0, 587.33, 0, 523.25, 466.16, 440.0, 0, 349.23, 0],
      [523.25, 0, 0, 392.0, 440.0, 0, 523.25, 0, 659.25, 0, 587.33, 523.25, 440.0, 0, 392.0, 0],
      [659.25, 0, 587.33, 523.25, 440.0, 0, 554.37, 0, 659.25, 0, 880.0, 0, 783.99, 659.25, 554.37, 0],
    ],
    leadB: [
      [1174.66, 0, 1046.5, 880.0, 1046.5, 0, 1174.66, 0, 1396.91, 0, 1318.51, 1174.66, 1046.5, 0, 880.0, 0],
      [932.33, 0, 880.0, 698.46, 880.0, 0, 932.33, 0, 1174.66, 0, 1046.5, 932.33, 880.0, 0, 698.46, 0],
      [1046.5, 0, 987.77, 783.99, 880.0, 0, 1046.5, 0, 1318.51, 0, 1174.66, 1046.5, 987.77, 0, 783.99, 0],
      [1318.51, 1174.66, 1046.5, 880.0, 1108.73, 0, 1318.51, 0, 1760.0, 0, 1396.91, 1318.51, 1174.66, 0, 880.0, 0],
    ],
  },
];

const PINBALL_SCALE = [293.66, 349.23, 440.0, 523.25, 587.33, 698.46, 880.0, 1046.5];

export class AdaptiveAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private cleanBus: GainNode | null = null;
  private driveBus: WaveShaperNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private isMuted = false;
  private isRunning = false;
  private schedulerId: number | null = null;

  private nextNoteTime = 0;
  private currentStep = 0;
  private barIndex = 0; // 0..15 for main, 0..7 for drop

  private mode: MusicMode = 'calm';
  private bpm = 114;
  private dropTrackIndex = 0;
  private beatPulse = 0;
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
      comp.knee.value = 14;
      comp.ratio.value = 8;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.isMuted ? 0 : 0.84;

      this.cleanBus = this.ctx.createGain();
      this.cleanBus.gain.value = 0.66;

      this.driveBus = this.ctx.createWaveShaper();
      this.driveBus.curve = this.makeDistortionCurve(34);
      this.driveBus.oversample = '2x';
      const driveGain = this.ctx.createGain();
      driveGain.gain.value = 0.44;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.72;

      this.cleanBus.connect(comp);
      this.driveBus.connect(driveGain);
      driveGain.connect(comp);
      this.sfxBus.connect(comp);
      comp.connect(this.master);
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
      this.master.gain.setTargetAtTime(muted ? 0 : 0.84, this.ctx.currentTime, 0.03);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public getCurrentDropName(): string {
    return DROP_TRACKS[this.dropTrackIndex].name;
  }

  public getCurrentBpm(): number {
    if (this.mode === 'godmode') return DROP_TRACKS[this.dropTrackIndex].bpm;
    return this.bpm;
  }

  public setMusicMode(nextMode: MusicMode, wave: number): void {
    if (this.mode === nextMode) {
      if (nextMode === 'combat') {
        this.bpm = Math.min(134, 118 + wave * 2);
      }
      return;
    }
    this.mode = nextMode;
    if (nextMode === 'calm') {
      this.bpm = 104;
    } else if (nextMode === 'combat') {
      this.bpm = Math.min(134, 118 + wave * 2);
      this.currentStep = 0;
    } else if (nextMode === 'riser') {
      // Pick NEXT drop track so every God Mode sounds fresh!
      this.dropTrackIndex = (this.dropTrackIndex + 1) % DROP_TRACKS.length;
      this.playBuildUpRiser(0.95);
    } else if (nextMode === 'godmode') {
      this.barIndex = 0;
      this.currentStep = 0;
      if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.02;
      this.playGodModeDropImpact();
    }
  }

  public getBeatPulse(): number {
    if (!this.ctx) return 0;
    const elapsed = Math.max(0, this.ctx.currentTime - this.lastBeatSec);
    return Math.min(1, this.beatPulse * Math.exp(-elapsed * 8.5));
  }

  private makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private schedule(): void {
    if (!this.ctx || !this.isRunning) return;
    if (this.mode === 'riser') {
      // During the dramatic riser + dead-silence pre-drop, pause normal sequencer!
      this.nextNoteTime = this.ctx.currentTime + 0.04;
      return;
    }
    const activeBpm = this.getCurrentBpm();
    while (this.nextNoteTime < this.ctx.currentTime + 0.11) {
      if (this.mode === 'godmode') {
        this.scheduleGodModeStep(this.currentStep, this.barIndex, this.nextNoteTime);
      } else {
        this.scheduleMainStep(this.currentStep, this.barIndex, this.nextNoteTime);
      }
      this.nextNoteTime += 60 / activeBpm / 4;
      this.currentStep = (this.currentStep + 1) % 16;
      if (this.currentStep === 0) {
        this.barIndex = this.mode === 'godmode' ? (this.barIndex + 1) % 8 : (this.barIndex + 1) % 16;
      }
    }
  }

  // ---- 16-BAR EVOLVING MAIN COMBAT TRACK (A: 0-3, B: 4-7, C-Melodic: 8-11, D-Breakdown+Fill: 12-15) ----
  private scheduleMainStep(step: number, bar: number, time: number): void {
    const isCalm = this.mode === 'calm';
    const chord = MAIN_CHORDS[bar % 4];
    const section = Math.floor(bar / 4); // 0=Groove, 1=Drive, 2=Melodic, 3=Breakdown+Build
    const isQuarter = step % 4 === 0;

    if (isQuarter) {
      this.lastBeatSec = time;
      this.beatPulse = isCalm ? 0.35 : section === 3 && bar < 15 ? 0.45 : 0.72;
    }

    // Pad chord on bar start for rich harmonic depth!
    if (step === 0) {
      this.playPadChord(time, chord.triad, isCalm ? 0.09 : 0.11, (60 / this.bpm) * 3.8);
    }

    if (isCalm) {
      if (step === 0 || step === 8) this.playKick(time, 0.48, 105, 42, 0.16, false);
      if (step === 3 || step === 11) this.playKick(time, 0.28, 82, 38, 0.12, false);
      if (step % 4 === 2) this.playPluck(time, chord.triad[step % 3], 0.1, 0.16);
      return;
    }

    // Drums vary by section!
    if (section === 3 && bar < 15) {
      // Breakdown: pull out kick, keep crisp hats + atmospheric arps
      if (step % 2 === 0) this.playHat(time, 0.14, 0.04);
    } else if (bar === 15) {
      // Bar 15 drum fill into Section A!
      if (step < 8 && isQuarter) this.playKick(time, 0.78, 150, 42, 0.17, true);
      if (step >= 8 && step % 2 === 0) this.playSnare(time, 0.28 + (step - 8) * 0.04);
    } else {
      if (isQuarter || (section >= 1 && step === 14)) {
        this.playKick(time, 0.78, 155, 42, 0.18, section >= 1);
      }
      if (step === 4 || step === 12) this.playSnare(time, section >= 1 ? 0.42 : 0.28);
      if (step % 2 === 0) this.playHat(time, step % 4 === 2 ? 0.19 : 0.08, 0.045);
    }

    // Bass varies by section (not monotonous!)
    if (section === 0) {
      if (step === 0 || step === 6 || step === 10 || step === 12) {
        this.playBass(time, chord.root, 0.34, 650, 0.18, false);
      }
    } else if (section === 1 || section === 2) {
      if (step % 2 === 0 || step === 15) {
        const oct = step % 4 === 2 ? chord.root * 2 : chord.root;
        this.playBass(time, oct, 0.36, 980, 0.13, true);
      }
    } else if (section === 3 && step === 0) {
      this.playBass(time, chord.root, 0.3, 420, 0.55, false);
    }

    // Arpeggio in Section 0 & 3
    if (section === 0 || section === 3) {
      if (step % 2 === 0) {
        const note = chord.triad[(step / 2) % 3] * (step >= 8 ? 2 : 1);
        this.playPluck(time, note, 0.13, 0.14);
      }
    }

    // Real Counter-Melody in Section 2 (bars 8-11)
    if (section === 2) {
      const m = MAIN_MELODY_B[bar % 4][step];
      if (m > 0) this.playPluck(time, m, 0.18, 0.18);
    }
  }

  // ---- 8-BAR MULTI-PART GOD-MODE DROP TRACK ----
  private scheduleGodModeStep(step: number, bar: number, time: number): void {
    const track = DROP_TRACKS[this.dropTrackIndex];
    const barIn4 = bar % 4;
    const isSecondHalf = bar >= 4;
    const root = track.bassRoots[barIn4];
    const isQuarter = step % 4 === 0;

    if (isQuarter) {
      this.lastBeatSec = time;
      this.beatPulse = 1.0;
    }

    // Crash cymbal on bar 0 and bar 4 (climax lift!)
    if (step === 0 && (bar === 0 || bar === 4)) {
      this.playCrash(time, 0.38);
    }

    // Track-specific kick & snare groove
    if (track.kickSteps.includes(step)) {
      this.playKick(time, 0.96, 195, 36, 0.21, true);
    }
    if (track.snareSteps.includes(step) || (bar === 7 && step >= 12)) {
      this.playSnare(time, 0.65);
    }

    // Crisp 16th-note driving hats
    this.playHat(time, step % 4 === 2 ? 0.26 : step % 2 === 1 ? 0.12 : 0.08, step % 4 === 2 ? 0.075 : 0.028);

    // Heavy distorted Power Chord stabs on bar starts
    if (step === 0 || (isSecondHalf && step === 8)) {
      this.playPowerChord(time, root * 2, isSecondHalf ? 0.26 : 0.2, 0.42);
    }

    // Growling Octave Bass synced to rhythm
    if (step % 2 === 0 || track.kickSteps.includes(step)) {
      const freq = step % 4 === 2 ? root * 2 : root;
      this.playBass(time, freq, 0.46, isSecondHalf ? 2400 : 1800, 0.12, true);
    }

    // Distinct melodic Lead A (bars 0..3) -> Lead B octave lift (bars 4..7)!
    const leadFreq = (isSecondHalf ? track.leadB : track.leadA)[barIn4][step];
    if (leadFreq > 0) {
      this.playLead(time, leadFreq, isSecondHalf ? 0.25 : 0.21, 0.14);
    }
  }

  // ---- DRAMATIC PRE-DROP RISER + SILENCE BEFORE DROP ----
  private playBuildUpRiser(dur: number): void {
    if (!this.ctx || !this.driveBus || !this.cleanBus) return;
    const now = this.ctx.currentTime;
    const sweepDur = dur * 0.82; // Last ~0.17s is DEAD SILENCE so the drop hits like a truck!

    // Rising pitch synth sweep
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(146.83, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + sweepDur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(300, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + sweepDur);

    g.gain.setValueAtTime(0.05, now);
    g.gain.linearRampToValueAtTime(0.32, now + sweepDur - 0.03);
    g.gain.linearRampToValueAtTime(0.001, now + sweepDur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.driveBus);
    osc.start(now);
    osc.stop(now + sweepDur + 0.02);

    // Accelerating snare roll (8th -> 16th -> 32nd!)
    const hits = [0, 0.16, 0.32, 0.44, 0.54, 0.62, 0.68, 0.73, 0.77];
    hits.forEach((offset, idx) => {
      this.playSnare(now + offset, 0.24 + idx * 0.045);
    });
  }

  private playGodModeDropImpact(): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    // Giant sub-drop boom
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
    this.playCrash(now, 0.48);
  }

  // ---- SYNTH VOICES ----
  private playPadChord(time: number, notes: number[], gainVal: number, dur: number): void {
    if (!this.ctx || !this.cleanBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, time);
    filter.frequency.linearRampToValueAtTime(1400, time + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(550, time + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    filter.connect(g);
    g.connect(this.cleanBus);

    for (const f of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  private playPluck(time: number, freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.cleanBus) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(380, time + dur);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.cleanBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playCrash(time: number, gainVal: number): void {
    if (!this.ctx || !this.cleanBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 4200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.55);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.cleanBus);
    src.start(time);
    src.stop(time + 0.58);
  }

  private playKick(time: number, gainVal: number, startHz: number, endHz: number, dur: number, driven: boolean): void {
    if (!this.ctx || !this.cleanBus || !this.driveBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + dur * 0.55);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(g);
    g.connect(driven ? this.driveBus : this.cleanBus);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private playSnare(time: number, gainVal: number): void {
    if (!this.ctx || !this.driveBus || !this.cleanBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.driveBus);
    src.start(time);
    src.stop(time + 0.17);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(235, time);
    osc.frequency.exponentialRampToValueAtTime(95, time + 0.08);
    og.gain.setValueAtTime(gainVal * 0.65, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    osc.connect(og);
    og.connect(this.cleanBus);
    osc.start(time);
    osc.stop(time + 0.1);
  }

  private playHat(time: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.cleanBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.cleanBus);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playBass(time: number, freq: number, gainVal: number, cutoff: number, dur: number, driven: boolean): void {
    if (!this.ctx || !this.cleanBus || !this.driveBus) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 0.5, time);
    filter.type = 'lowpass';
    filter.Q.value = 4.2;
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.2), time + dur);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(driven ? this.driveBus : this.cleanBus);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.01);
    osc2.stop(time + dur + 0.01);
  }

  private playPowerChord(time: number, rootHz: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.driveBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(480, time + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    filter.connect(g);
    g.connect(this.driveBus);
    for (const r of [1, 1.498, 2]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(rootHz * r, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  private playLead(time: number, freq: number, gainVal: number, dur: number): void {
    if (!this.ctx || !this.driveBus) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.008, time);
    filter.type = 'lowpass';
    filter.Q.value = 5.0;
    filter.frequency.setValueAtTime(3800, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + dur);
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.driveBus);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.01);
    osc2.stop(time + dur + 0.01);
  }

  // ---- SFX ----
  public playShot(isGodMode: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShot < 0.075) return;
    this.lastShot = now;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGodMode ? 'sawtooth' : 'triangle';
    const base = isGodMode ? 580 : 390;
    osc.frequency.setValueAtTime(base + Math.random() * 55, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.42, now + 0.06);
    g.gain.setValueAtTime(isGodMode ? 0.08 : 0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playPinballBounce(combo: number, isFusion: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBounce < 0.03) return;
    this.lastBounce = now;
    const note = PINBALL_SCALE[combo % PINBALL_SCALE.length];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isFusion ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(note * (isFusion ? 1.5 : 1.0), now);
    osc.frequency.exponentialRampToValueAtTime(note * 1.25, now + 0.05);
    g.gain.setValueAtTime(isFusion ? 0.1 : 0.065, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.06);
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
    osc.frequency.setValueAtTime(note * (isBig ? 0.5 : 0.85), now);
    osc.frequency.exponentialRampToValueAtTime(note * (isBig ? 1.65 : 1.4), now + (isBig ? 0.15 : 0.075));
    g.gain.setValueAtTime(isBig ? 0.25 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isBig ? 0.16 : 0.085));
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.17);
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
    g.gain.setValueAtTime(0.065, now);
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
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.07);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.09);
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
      const t = now + idx * 0.032;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.28);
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
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.27);
  }
}
