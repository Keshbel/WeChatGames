import '../style.css';
import { AdaptiveAudioEngine } from '../game/audio';
import { FeverCorridorEngine } from '../game/engine';
import { Archived2DCanvasRenderer } from './renderer';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const overlayStart = document.getElementById('overlay-start')!;
const overlayTree = document.getElementById('overlay-tree')!;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnNextRun = document.getElementById('btn-next-run') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const treeTitle = document.getElementById('tree-title')!;
const treeSummary = document.getElementById('tree-summary')!;

const audio = new AdaptiveAudioEngine();
const engine = new FeverCorridorEngine(audio);
const renderer = new Archived2DCanvasRenderer();
let vp = renderer.computeViewport(window.innerWidth, window.innerHeight);

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  vp = renderer.computeViewport(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

canvas.addEventListener('pointermove', (e) => {
  if (engine.mode !== 'playing') return;
  engine.setPointer((e.clientX - vp.offsetX) / vp.scale, (e.clientY - vp.offsetY) / vp.scale, true);
});
canvas.addEventListener('pointerdown', (e) => {
  if (engine.mode !== 'playing') return;
  engine.setPointer((e.clientX - vp.offsetX) / vp.scale, (e.clientY - vp.offsetY) / vp.scale, true);
});

btnStart.addEventListener('click', () => {
  overlayStart.classList.remove('visible');
  overlayTree.classList.remove('visible');
  engine.startRun();
});
btnNextRun.addEventListener('click', () => {
  overlayTree.classList.remove('visible');
  engine.startRun();
});
btnMute.addEventListener('click', () => {
  const next = !audio.getMuted();
  audio.setMuted(next);
  btnMute.textContent = next ? '🔇' : '🔊';
});

let last = performance.now();
let shownEnd = false;

function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  engine.update(dt);
  renderer.render(ctx, engine, audio, vp);

  if (engine.mode === 'tree' && !shownEnd) {
    shownEnd = true;
    treeTitle.textContent = engine.bannerText || 'ЗАБЕГ ЗАВЕРШЁН';
    treeSummary.textContent = `Счёт: ${Math.floor(engine.score)} · Убито: ${engine.kills} · ДНК: +${engine.runDna}`;
    overlayTree.classList.add('visible');
  } else if (engine.mode !== 'tree') {
    shownEnd = false;
  }
}
requestAnimationFrame(loop);
