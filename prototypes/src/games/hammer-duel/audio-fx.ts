import { SynthAudio } from '../../shared/audio';

export class DuelAudio {
  private readonly synth = new SynthAudio();

  get muted(): boolean {
    return this.synth.muted;
  }

  unlock(): void {
    this.synth.unlock();
  }

  toggleMute(): boolean {
    return this.synth.toggleMute();
  }

  /** Bright metallic ring when two weapons clash in mid-air */
  clash(): void {
    this.synth.tone(1180, 0.16, 'triangle', 0.11, 920);
    this.synth.tone(1760, 0.13, 'sine', 0.08, 1480);
    setTimeout(() => {
      this.synth.tone(2240, 0.11, 'sine', 0.045, 1900);
    }, 18);
  }

  /** Heavy brass impact on a hull */
  heavyHit(intensity = 1): void {
    const clamped = Math.max(0.4, Math.min(1.8, intensity));
    this.synth.tone(135 * clamped, 0.11, 'sawtooth', 0.1, 52);
    this.synth.tone(280 * clamped, 0.08, 'triangle', 0.08, 110);
  }

  /** Shield block metallic thud */
  shieldBlock(): void {
    this.synth.tone(520, 0.09, 'square', 0.06, 310);
    this.synth.tone(860, 0.08, 'triangle', 0.05, 640);
  }

  /** Grinding sparks in the iron wall-gears */
  gearGrind(): void {
    this.synth.tone(180, 0.16, 'sawtooth', 0.1, 95);
    setTimeout(() => {
      this.synth.tone(240, 0.12, 'sawtooth', 0.08, 120);
    }, 45);
  }

  /** Fiery ruby gem burst */
  fireBurst(): void {
    this.synth.tone(160, 0.2, 'sawtooth', 0.1, 48);
    this.synth.tone(360, 0.14, 'triangle', 0.07, 120);
  }

  /** Storm gem chain lightning */
  lightning(): void {
    this.synth.tone(980, 0.07, 'sawtooth', 0.07, 420);
    setTimeout(() => {
      this.synth.tone(1420, 0.08, 'square', 0.05, 620);
    }, 30);
  }

  /** Dash thruster whoosh */
  dash(): void {
    this.synth.tone(210, 0.12, 'triangle', 0.08, 420);
    this.synth.tone(120, 0.1, 'sawtooth', 0.05, 240);
  }

  /** Flyer crashes into the stone floor */
  crash(): void {
    this.synth.tone(96, 0.24, 'sawtooth', 0.12, 34);
    this.synth.tone(210, 0.15, 'square', 0.07, 70);
  }

  /** Stone pillar thump */
  stoneBump(): void {
    this.synth.tone(110, 0.07, 'triangle', 0.06, 58);
  }

  upgrade(): void {
    this.synth.upgrade();
  }

  roundWin(): void {
    this.synth.win();
  }

  gameOver(): void {
    this.synth.tone(220, 0.18, 'sawtooth', 0.08, 140);
    setTimeout(() => this.synth.tone(140, 0.28, 'sawtooth', 0.08, 72), 140);
  }
}
