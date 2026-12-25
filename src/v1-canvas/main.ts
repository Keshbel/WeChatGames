import '../style.css';
import { AdaptiveAudioEngine } from '../game/audio';
import { getSkillCost, SKILL_TREE } from './config';
import { PrePixi2DEngine } from './engine';
import { FullPrePixi2DRenderer } from './renderer';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const overlayStart = document.getElementById('overlay-start')!;
const overlayTree = document.getElementById('overlay-tree')!;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnOpenTreeStart = document.getElementById('btn-open-tree-start') as HTMLButtonElement;
const btnNextRun = document.getElementById('btn-next-run') as HTMLButtonElement;
const btnAdDna = document.getElementById('btn-ad-dna') as HTMLButtonElement;
const btnToTree = document.getElementById('btn-to-tree') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const treeTitle = document.getElementById('tree-title')!;
const treeSummary = document.getElementById('tree-summary')!;
const treeDna = document.getElementById('tree-dna')!;
const treeLines = document.getElementById('tree-lines')!;
const treeNodes = document.getElementById('tree-nodes')!;
const treeInspector = document.getElementById('tree-inspector')!;

const audio = new AdaptiveAudioEngine();
const engine = new PrePixi2DEngine(audio);
const renderer = new FullPrePixi2DRenderer();
let vp = renderer.computeViewport(window.innerWidth, window.innerHeight);
const keys = new Set<string>();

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
window.addEventListener('keydown', (e) => keys.add(e.code));
window.addEventListener('keyup', (e) => keys.delete(e.code));

btnStart.addEventListener('click', () => {
  overlayStart.classList.remove('visible');
  overlayTree.classList.remove('visible');
  engine.startRun();
});
btnOpenTreeStart.addEventListener('click', () => {
  audio.unlockAndStart();
  overlayStart.classList.remove('visible');
  engine.mode = 'tree';
  openTree();
});
btnToTree.addEventListener('click', () => {
  if (engine.mode === 'playing') {
    engine.endRunToTree('ТАКТИЧЕСКОЕ ОТСТУПЛЕНИЕ · ПРОКАЧКА');
    openTree();
  }
});
btnNextRun.addEventListener('click', () => {
  overlayTree.classList.remove('visible');
  engine.startRun();
});
btnAdDna.addEventListener('click', () => {
  engine.grantBonusDna(120);
  renderTree();
});
btnMute.addEventListener('click', () => {
  const next = !audio.getMuted();
  audio.setMuted(next);
  btnMute.textContent = next ? '🔇' : '🔊';
});

function nodePos(col: number, row: number) {
  const xPct = 50 + col * 19.5;
  const yPct = 14 + row * 24.5;
  return { xPct, yPct, svgX: (xPct / 100) * 920, svgY: (yPct / 100) * 430 };
}

function openTree(): void {
  treeTitle.textContent = engine.bannerText || 'ДЕРЕВО ЭВОЛЮЦИИ';
  treeSummary.textContent = `Счёт: ${Math.floor(engine.score).toLocaleString('ru-RU')} · Рекорд: ${engine.meta.bestScore.toLocaleString('ru-RU')} · Убито: ${engine.kills} · ДНК за забег: +${engine.runDna}`;
  renderTree();
  overlayTree.classList.add('visible');
}

function renderTree(): void {
  treeDna.textContent = `🧬 ${engine.meta.dnaBank.toLocaleString('ru-RU')}`;
  let linesSvg = '';
  for (const node of SKILL_TREE) {
    const to = nodePos(node.x, node.y);
    for (const reqId of node.requires) {
      const p = SKILL_TREE.find((n) => n.id === reqId);
      if (!p) continue;
      const from = nodePos(p.x, p.y);
      const stroke = engine.getSkillLevel(node.id) > 0 ? '#5cf0ff' : engine.getSkillLevel(reqId) > 0 ? 'rgba(92,240,255,0.45)' : 'rgba(120,150,170,0.18)';
      linesSvg += `<line x1="${from.svgX}" y1="${from.svgY}" x2="${to.svgX}" y2="${to.svgY}" stroke="${stroke}" stroke-width="2.5" />`;
    }
  }
  treeLines.innerHTML = linesSvg;

  treeNodes.innerHTML = '';
  for (const node of SKILL_TREE) {
    const pos = nodePos(node.x, node.y);
    const lvl = engine.getSkillLevel(node.id);
    const maxed = lvl >= node.maxLevel;
    const reqMet = node.requires.every((r) => engine.getSkillLevel(r) > 0);
    const cost = getSkillCost(node, lvl);
    const btn = document.createElement('button');
    btn.className = `skill-node branch-${node.branch}`;
    if (!reqMet) btn.classList.add('locked');
    else if (maxed) btn.classList.add('maxed');
    else if (engine.meta.dnaBank >= cost) btn.classList.add('affordable');
    else if (lvl > 0) btn.classList.add('owned');
    btn.style.left = `${pos.xPct}%`;
    btn.style.top = `${pos.yPct}%`;
    btn.innerHTML = `<div class="sn-top"><span class="sn-icon">${node.icon}</span><span class="sn-lvl">${lvl}/${node.maxLevel}</span></div><div class="sn-title">${node.title}</div><div class="sn-cost">${maxed ? 'MAX' : `🧬 ${cost}`}</div>`;
    btn.addEventListener('mouseenter', () => {
      treeInspector.innerHTML = `<b>${node.icon} ${node.title} (${lvl}/${node.maxLevel})</b> — ${node.desc}`;
    });
    btn.addEventListener('click', () => {
      if (engine.buySkill(node.id)) renderTree();
    });
    treeNodes.appendChild(btn);
  }
}

let last = performance.now();
let shownTree = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (engine.mode === 'playing') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) engine.nudgeMove(-480 * dt);
    if (keys.has('ArrowRight') || keys.has('KeyD')) engine.nudgeMove(480 * dt);
  }
  engine.update(dt);
  renderer.render(ctx, engine, audio, vp);
  btnToTree.classList.toggle('hidden', engine.mode !== 'playing');
  if (engine.mode === 'tree' && !shownTree) {
    shownTree = true;
    openTree();
  } else if (engine.mode !== 'tree') {
    shownTree = false;
  }
}
requestAnimationFrame(loop);
