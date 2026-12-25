import './style.css';
import { AdaptiveAudioEngine } from './audio';
import { FeverCorridorEngine } from './engine';
import { MicroscopeRenderer, type ViewportTransform } from './renderer';
import { platformSDK } from './sdk';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const overlayStart = document.getElementById('overlay-start')!;
const overlayGameOver = document.getElementById('overlay-gameover')!;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnRevive = document.getElementById('btn-revive') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnVent = document.getElementById('btn-vent') as HTMLButtonElement;

const goScore = document.getElementById('go-score')!;
const goBest = document.getElementById('go-best')!;
const goKills = document.getElementById('go-kills')!;
const goPeak = document.getElementById('go-peak')!;

const audio = new AdaptiveAudioEngine();
const engine = new FeverCorridorEngine(audio);
const renderer = new MicroscopeRenderer();

let vp: ViewportTransform = renderer.computeViewport(window.innerWidth, window.innerHeight);
const keys = new Set<string>();

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  vp = renderer.computeViewport(w, h);
}
window.addEventListener('resize', resize);
resize();

function clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
  return {
    x: (clientX - vp.offsetX) / vp.scale,
    y: (clientY - vp.offsetY) / vp.scale,
  };
}

// Mouse & Touch pointer control
canvas.addEventListener('pointermove', (e) => {
  if (!engine.running) return;
  const pt = clientToWorld(e.clientX, e.clientY);
  engine.setPointerTarget(pt.x, pt.y);
});

canvas.addEventListener('pointerdown', (e) => {
  if (!engine.running) return;
  if (e.button === 2) {
    engine.triggerThermalVent();
    return;
  }
  const pt = clientToWorld(e.clientX, e.clientY);
  engine.setPointerTarget(pt.x, pt.y);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Keyboard controls
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    if (engine.running) engine.triggerThermalVent();
  } else if (e.code === 'KeyM') {
    toggleMute();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

function toggleMute(): void {
  const next = !audio.getMuted();
  audio.setMuted(next);
  btnMute.textContent = next ? '🔇' : '🔊';
}

btnMute.addEventListener('click', toggleMute);
btnVent.addEventListener('click', () => engine.triggerThermalVent());

btnStart.addEventListener('click', () => {
  overlayStart.classList.remove('visible');
  overlayGameOver.classList.remove('visible');
  engine.startNewRun();
});

btnRestart.addEventListener('click', () => {
  overlayGameOver.classList.remove('visible');
  engine.startNewRun();
});

btnRevive.addEventListener('click', async () => {
  const ok = await platformSDK.showRewardedAd('revive_cytokine_burst');
  if (ok) {
    overlayGameOver.classList.remove('visible');
    engine.reviveWithOverdrive();
  }
});

let shownGameOver = false;
let lastTime = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // Optional keyboard movement
  if (engine.running) {
    const moveSpeed = 460 * dt;
    let dx = 0;
    let dy = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= moveSpeed;
    if (keys.has('ArrowRight') || keys.has('KeyD')) dx += moveSpeed;
    if (keys.has('ArrowUp') || keys.has('KeyW')) dy -= moveSpeed;
    if (keys.has('ArrowDown') || keys.has('KeyS')) dy += moveSpeed;
    if (dx !== 0 || dy !== 0) engine.nudgeTarget(dx, dy);
  }

  engine.update(dt);
  renderer.render(ctx, engine, audio, vp);

  const snap = engine.getSnapshot();
  btnVent.classList.toggle('hidden', !snap.running || !snap.canVent);

  if (snap.gameOver && !shownGameOver) {
    shownGameOver = true;
    goScore.textContent = snap.score.toLocaleString('ru-RU');
    goBest.textContent = snap.bestScore.toLocaleString('ru-RU');
    goKills.textContent = String(snap.kills);
    goPeak.textContent = `${snap.peakTemp.toFixed(1)}°`;
    btnRevive.style.display = snap.revivedOnce ? 'none' : 'block';
    overlayGameOver.classList.add('visible');
  } else if (!snap.gameOver) {
    shownGameOver = false;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
