export class SynthAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(
    freq: number,
    duration = 0.08,
    type: OscillatorType = 'triangle',
    volume = 0.09,
    slideTo?: number
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  pop(combo = 0): void {
    const base = 320 + Math.min(combo, 18) * 32;
    this.tone(base, 0.065, 'sine', 0.08, base * 1.35);
  }

  hit(pitch = 180): void {
    this.tone(pitch, 0.055, 'triangle', 0.07, pitch * 0.65);
  }

  upgrade(): void {
    this.tone(440, 0.09, 'sine', 0.08, 554);
    setTimeout(() => this.tone(659, 0.12, 'sine', 0.08, 880), 65);
  }

  alert(): void {
    this.tone(240, 0.14, 'sawtooth', 0.06, 160);
  }

  win(): void {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.14, 'triangle', 0.08), i * 75);
    });
  }
}
