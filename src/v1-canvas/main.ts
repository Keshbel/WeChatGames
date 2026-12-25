import './style.css';
import { AdaptiveAudioEngine } from './audio';
import { getSkillCost, SKILL_TREE } from './config';
import { FeverCorridorEngine } from './engine';
import { MicroscopeRenderer, type ViewportTransform } from './renderer';
import { platformSDK } from './sdk';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const overlayStart = document.getElementById('overlay-start')!;
const overlayTree = document.getElementById('overlay-tree')!;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnOpenTreeStart = document.getElementById('btn-open-tree-start') as HTMLButtonElement;
const btnNextRun = document.getElementById('btn-next-run') as HTMLButtonElement;
const btnAdDna = document.getElementById('btn-ad-dna') as HTMLButtonElement;
const btnToTree = document.getElementById('btn-to-tree') as HTMLButtonElement;
const btnVent = document.getElementById('btn-vent') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;

const treeTitle = document.getElementById('tree-title')!;
const treeSummary = document.getElementById('tree-summary')!;
const treeDna = document.getElementById('tree-dna')!;
const treeLines = document.getElementById('tree-lines')!;
const treeNodes = document.getElementById('tree-nodes')!;
const treeInspector = document.getElementById('tree-inspector')!;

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

canvas.addEventListener('pointermove', (e) => {
  if (engine.mode !== 'playing') return;
  const pt = clientToWorld(e.clientX, e.clientY);
  engine.setPointer(pt.x, pt.y, true);
});

canvas.addEventListener('pointerdown', (e) => {
  if (engine.mode !== 'playing') return;
  if (e.button === 2) {
    engine.triggerGodModeEarly();
    return;
  }
  const pt = clientToWorld(e.clientX, e.clientY);
  engine.setPointer(pt.x, pt.y, true);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    if (engine.mode === 'playing') engine.triggerGodModeEarly();
  } else if (e.code === 'KeyM') {
    toggleMute();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function toggleMute(): void {
  const next = !audio.getMuted();
  audio.setMuted(next);
  btnMute.textContent = next ? '🔇' : '🔊';
}
btnMute.addEventListener('click', toggleMute);
btnVent.addEventListener('click', () => engine.triggerGodModeEarly());

btnToTree.addEventListener('click', () => {
  if (engine.mode === 'playing') {
    engine.endRunToTree('ТАКТИЧЕСКОЕ ОТСТУПЛЕНИЕ · ПРОКАЧКА');
    openSkillTreeUI();
  }
});

btnStart.addEventListener('click', () => {
  overlayStart.classList.remove('visible');
  overlayTree.classList.remove('visible');
  engine.startRun();
});

btnOpenTreeStart.addEventListener('click', () => {
  audio.unlockAndStart();
  overlayStart.classList.remove('visible');
  engine.mode = 'tree';
  openSkillTreeUI();
});

btnNextRun.addEventListener('click', () => {
  overlayTree.classList.remove('visible');
  engine.startRun();
});

btnAdDna.addEventListener('click', async () => {
  const ok = await platformSDK.showRewardedAd('bonus_dna_tree');
  if (ok) {
    engine.grantBonusDna(120);
    renderSkillTree();
  }
});

// ---------------- SKILL TREE UI ----------------
function nodePos(col: number, row: number): { xPct: number; yPct: number; svgX: number; svgY: number } {
  const xPct = 50 + col * 19.5;
  const yPct = 14 + row * 24.5;
  return { xPct, yPct, svgX: (xPct / 100) * 920, svgY: (yPct / 100) * 430 };
}

function openSkillTreeUI(): void {
  treeTitle.textContent = engine.bannerText || 'ДЕРЕВО ЭВОЛЮЦИИ';
  treeSummary.textContent = `Счёт: ${Math.floor(engine.score).toLocaleString('ru-RU')} · Рекорд: ${engine.meta.bestScore.toLocaleString('ru-RU')} · Убито: ${engine.kills} · ДНК за забег: +${engine.runDna}`;
  renderSkillTree();
  overlayTree.classList.add('visible');
}

function renderSkillTree(): void {
  treeDna.textContent = `🧬 ${engine.meta.dnaBank.toLocaleString('ru-RU')}`;

  // Draw SVG connecting lines
  let linesSvg = '';
  for (const node of SKILL_TREE) {
    const to = nodePos(node.x, node.y);
    for (const reqId of node.requires) {
      const parent = SKILL_TREE.find((n) => n.id === reqId);
      if (!parent) continue;
      const from = nodePos(parent.x, parent.y);
      const unlocked = engine.getSkillLevel(reqId) > 0;
      const owned = engine.getSkillLevel(node.id) > 0;
      const stroke = owned ? '#5cf0ff' : unlocked ? 'rgba(92,240,255,0.45)' : 'rgba(120,150,170,0.18)';
      const width = owned ? 3 : 2;
      linesSvg += `<line x1="${from.svgX}" y1="${from.svgY}" x2="${to.svgX}" y2="${to.svgY}" stroke="${stroke}" stroke-width="${width}" />`;
    }
  }
  treeLines.innerHTML = linesSvg;

  // Render interactive nodes
  treeNodes.innerHTML = '';
  for (const node of SKILL_TREE) {
    const pos = nodePos(node.x, node.y);
    const lvl = engine.getSkillLevel(node.id);
    const maxed = lvl >= node.maxLevel;
    const reqMet = node.requires.every((r) => engine.getSkillLevel(r) > 0);
    const cost = getSkillCost(node, lvl);
    const affordable = reqMet && !maxed && engine.meta.dnaBank >= cost;

    const btn = document.createElement('button');
    btn.className = `skill-node branch-${node.branch}`;
    if (!reqMet) btn.classList.add('locked');
    else if (maxed) btn.classList.add('maxed');
    else if (affordable) btn.classList.add('affordable');
    else if (lvl > 0) btn.classList.add('owned');

    btn.style.left = `${pos.xPct}%`;
    btn.style.top = `${pos.yPct}%`;
    btn.innerHTML = `
      <div class="sn-top">
        <span class="sn-icon">${node.icon}</span>
        <span class="sn-lvl">${lvl}/${node.maxLevel}</span>
      </div>
      <div class="sn-title">${node.title}</div>
      <div class="sn-cost">${maxed ? 'MAX' : `🧬 ${cost}`}</div>
    `;

    btn.addEventListener('mouseenter', () => {
      treeInspector.innerHTML = `<b>${node.icon} ${node.title} (${lvl}/${node.maxLevel})</b> — ${node.desc}${
        !reqMet ? ' <span style="color:#ff8a7a">(сначала открой предыдущий узел)</span>' : ''
      }`;
    });

    btn.addEventListener('click', () => {
      treeInspector.innerHTML = `<b>${node.icon} ${node.title}</b> — ${node.desc}`;
      if (engine.buySkill(node.id)) {
        renderSkillTree();
      }
    });

    treeNodes.appendChild(btn);
  }
}

// ---------------- MAIN LOOP ----------------
let treeShownForRun = false;
let lastTime = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (engine.mode === 'playing') {
    const spd = 480 * dt;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) engine.nudgeMove(-spd);
    if (keys.has('ArrowRight') || keys.has('KeyD')) engine.nudgeMove(spd);
  }

  engine.update(dt);
  renderer.render(ctx, engine, audio, vp);

  const snap = engine.getSnapshot();
  const canManualGod = snap.mode === 'playing' && !snap.godModeActive && !snap.godRiserActive && snap.godCharge >= 100;
  btnVent.classList.toggle('hidden', !canManualGod);
  btnToTree.classList.toggle('hidden', snap.mode !== 'playing');

  if (snap.mode === 'tree' && !treeShownForRun) {
    treeShownForRun = true;
    openSkillTreeUI();
  } else if (snap.mode !== 'tree') {
    treeShownForRun = false;
  }
}

requestAnimationFrame(frame);
