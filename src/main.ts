import './style.css';
import { AdaptiveAudioEngine } from './game/audio';
import { getSkillCost3D, ORB_META, SECTOR_SEC, SKILL_TREE_3D } from './game/config3d';
import { Corridor3DEngine } from './game/engine3d';
import { Catacomb3DRenderer } from './game/renderer3d';
import { platformSDK } from './platform/sdk';

const appRoot = document.getElementById('app')!;
const hudLayer = document.getElementById('hud-layer')!;
const overlayStart = document.getElementById('overlay-start')!;
const overlayTree = document.getElementById('overlay-tree')!;

const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnOpenTreeStart = document.getElementById('btn-open-tree-start') as HTMLButtonElement;
const btnNextRun = document.getElementById('btn-next-run') as HTMLButtonElement;
const btnAdDna = document.getElementById('btn-ad-dna') as HTMLButtonElement;
const btnToTree = document.getElementById('btn-to-tree') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;

const hudHp = document.getElementById('hud-hp')!;
const hudSectorLabel = document.getElementById('hud-sector-label')!;
const hudSectorFill = document.getElementById('hud-sector-fill')!;
const hudDna = document.getElementById('hud-dna')!;
const hudBanner = document.getElementById('hud-banner')!;
const hudBannerTitle = document.getElementById('hud-banner-title')!;
const hudBannerSub = document.getElementById('hud-banner-sub')!;
const boxGod = document.getElementById('box-god')!;
const godK = document.getElementById('god-k')!;
const godVal = document.getElementById('god-val')!;
const godSub = document.getElementById('god-sub')!;
const godBar = document.getElementById('god-bar')!;
const eqBars = Array.from(document.querySelectorAll('#hud-eq i')) as HTMLElement[];
const hudBuild = document.getElementById('hud-build')!;
const hudDash = document.getElementById('hud-dash')!;
const hudScore = document.getElementById('hud-score')!;
const hudCombo = document.getElementById('hud-combo')!;
const hudKills = document.getElementById('hud-kills')!;
const hudOrbs = document.getElementById('hud-orbs')!;

const treeTitle = document.getElementById('tree-title')!;
const treeSummary = document.getElementById('tree-summary')!;
const treeDna = document.getElementById('tree-dna')!;
const treeLines = document.getElementById('tree-lines')!;
const treeNodes = document.getElementById('tree-nodes')!;
const treeInspector = document.getElementById('tree-inspector')!;

const inpCombatHud = document.getElementById('inp-combat-mp3') as HTMLInputElement;
const inpDropHud = document.getElementById('inp-drop-mp3') as HTMLInputElement;
const inpCombatStart = document.getElementById('inp-combat-start') as HTMLInputElement;
const inpDropStart = document.getElementById('inp-drop-start') as HTMLInputElement;
const lblCombatHud = document.getElementById('lbl-combat-mp3')!;
const lblDropHud = document.getElementById('lbl-drop-mp3')!;
const lblCombatStart = document.getElementById('lbl-combat-start')!;
const lblDropStart = document.getElementById('lbl-drop-start')!;

const audio = new AdaptiveAudioEngine();
const engine = new Corridor3DEngine(audio);
const renderer = new Catacomb3DRenderer();
renderer.init(appRoot);

const keys = new Set<string>();
window.addEventListener('resize', () => renderer.resize());

// Mouse aiming on 3D floor plane + RMB dash
window.addEventListener('pointermove', (e) => {
  if (engine.mode !== 'playing') return;
  const pt = renderer.screenToFloor(e.clientX, e.clientY);
  if (pt) engine.setAimPoint(pt.x, pt.z);
});

window.addEventListener('pointerdown', (e) => {
  if (engine.mode !== 'playing') return;
  if (e.button === 2) {
    engine.triggerDash(engine.moveAxis);
    return;
  }
  const pt = renderer.screenToFloor(e.clientX, e.clientY);
  if (pt) engine.setAimPoint(pt.x, pt.z);
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    if (engine.mode === 'playing') engine.triggerDash(engine.moveAxis);
  } else if (e.code === 'KeyM') {
    toggleMute();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

async function handleAudioUpload(file: File | undefined, slot: 'combat' | 'drop'): Promise<void> {
  if (!file) return;
  const ok = await audio.loadCustomFile(file, slot);
  const shortName = file.name.replace(/\.[^.]+$/, '').slice(0, 18);
  if (ok) {
    if (slot === 'combat') {
      lblCombatHud.textContent = `✓ ${shortName}`;
      lblCombatStart.textContent = `✓ ${shortName}`;
    } else {
      lblDropHud.textContent = `✓ ${shortName}`;
      lblDropStart.textContent = `✓ ${shortName}`;
    }
  }
}

inpCombatHud.addEventListener('change', () => void handleAudioUpload(inpCombatHud.files?.[0], 'combat'));
inpDropHud.addEventListener('change', () => void handleAudioUpload(inpDropHud.files?.[0], 'drop'));
inpCombatStart.addEventListener('change', () => void handleAudioUpload(inpCombatStart.files?.[0], 'combat'));
inpDropStart.addEventListener('change', () => void handleAudioUpload(inpDropStart.files?.[0], 'drop'));

function toggleMute(): void {
  const next = !audio.getMuted();
  audio.setMuted(next);
  btnMute.textContent = next ? '🔇' : '🔊';
}
btnMute.addEventListener('click', toggleMute);

btnToTree.addEventListener('click', () => {
  if (engine.mode === 'playing') {
    engine.endRunToTree('ОТСТУПЛЕНИЕ · ДЕРЕВО РУН');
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
  const ok = await platformSDK.showRewardedAd('bonus_runes');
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
  treeTitle.textContent = engine.bannerText || 'ДЕРЕВО РУН';
  treeSummary.textContent = `Счёт: ${Math.floor(engine.score).toLocaleString('ru-RU')} · Рекорд: ${engine.meta.bestScore.toLocaleString('ru-RU')} · Убито: ${engine.kills} · Осколки за забег: +${engine.runDna}`;
  renderSkillTree();
  overlayTree.classList.add('visible');
}

function renderSkillTree(): void {
  treeDna.textContent = `💎 ${engine.meta.dnaBank.toLocaleString('ru-RU')}`;

  let linesSvg = '';
  for (const node of SKILL_TREE_3D) {
    const to = nodePos(node.x, node.y);
    for (const reqId of node.requires) {
      const parent = SKILL_TREE_3D.find((n) => n.id === reqId);
      if (!parent) continue;
      const from = nodePos(parent.x, parent.y);
      const unlocked = engine.getSkillLevel(reqId) > 0;
      const owned = engine.getSkillLevel(node.id) > 0;
      const stroke = owned ? '#5cf0ff' : unlocked ? 'rgba(92,240,255,0.45)' : 'rgba(120,150,170,0.18)';
      linesSvg += `<line x1="${from.svgX}" y1="${from.svgY}" x2="${to.svgX}" y2="${to.svgY}" stroke="${stroke}" stroke-width="${owned ? 3 : 2}" />`;
    }
  }
  treeLines.innerHTML = linesSvg;

  treeNodes.innerHTML = '';
  for (const node of SKILL_TREE_3D) {
    const pos = nodePos(node.x, node.y);
    const lvl = engine.getSkillLevel(node.id);
    const maxed = lvl >= node.maxLevel;
    const reqMet = node.requires.every((r) => engine.getSkillLevel(r) > 0);
    const cost = getSkillCost3D(node, lvl);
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
      <div class="sn-cost">${maxed ? 'MAX' : `💎 ${cost}`}</div>
    `;

    btn.addEventListener('mouseenter', () => {
      treeInspector.innerHTML = `<b>${node.icon} ${node.title} (${lvl}/${node.maxLevel})</b> — ${node.desc}${
        !reqMet ? ' <span style="color:#ff8a7a">(сначала открой предыдущий узел)</span>' : ''
      }`;
    });
    btn.addEventListener('click', () => {
      treeInspector.innerHTML = `<b>${node.icon} ${node.title}</b> — ${node.desc}`;
      if (engine.buySkill(node.id)) renderSkillTree();
    });
    treeNodes.appendChild(btn);
  }
}

function syncHud(): void {
  const s = engine.getSnapshot();
  const playing = s.mode === 'playing';
  hudLayer.classList.toggle('hidden', !playing);
  btnToTree.classList.toggle('hidden', !playing);
  if (!playing) return;

  hudHp.textContent = `ЩИТ ${'♥'.repeat(s.hp)}${'♡'.repeat(Math.max(0, s.maxHp - s.hp))}`;
  hudHp.classList.toggle('low', s.hp <= 1);
  hudDna.textContent = `💎 ${s.runDna}`;

  const remSec = Math.max(0, Math.ceil(SECTOR_SEC * (1 - s.stageProgress)));
  const mm = Math.floor(remSec / 60);
  const ss = String(remSec % 60).padStart(2, '0');
  hudSectorLabel.textContent = s.bossActive
    ? '⚠ БОСС · ОБСИДИАНОВЫЙ МОНОЛИТ ⚠'
    : `КАТАКОМБЫ 01 · ДО БОССА ${mm}:${ss}`;
  hudSectorFill.style.width = `${Math.round(s.stageProgress * 100)}%`;

  hudBanner.classList.toggle('hidden', !s.bannerVisible);
  if (s.bannerVisible) {
    hudBanner.style.borderColor = s.bannerColor;
    hudBannerTitle.style.color = s.bannerColor;
    hudBannerTitle.textContent = s.bannerText;
    hudBannerSub.textContent = s.bannerSub;
  }

  boxGod.classList.toggle('god-active', s.godModeActive);
  if (s.godModeActive) {
    godK.textContent = `РЕЖИМ БОГА (#${s.godModesUsed} / 2)`;
    godVal.textContent = `${s.godTimeLeft.toFixed(1)}с`;
    godSub.textContent = `♪ ${s.dropTrackName}`;
    godBar.style.width = `${Math.min(100, (s.godTimeLeft / 11.5) * 100)}%`;
  } else {
    godK.textContent = `ЗАРЯД РЕЖИМА БОГА (${s.godModesUsed} / 2)`;
    godVal.textContent = s.godModesUsed >= 2 ? 'ЛИМИТ' : `${Math.round(s.godCharge)}%`;
    godSub.textContent = s.godModesUsed >= 2 ? 'Оба дропа использованы' : '1–2 дропа за забег';
    godBar.style.width = `${s.godModesUsed >= 2 ? 100 : s.godCharge}%`;
  }

  const bars = audio.getEqualizerBars(eqBars.length);
  for (let i = 0; i < eqBars.length; i++) {
    eqBars[i].style.height = `${Math.max(12, Math.round(bars[i] * 100))}%`;
  }

  hudDash.textContent = s.dashReady ? 'ГОТОВ' : 'КД...';
  hudDash.style.color = s.dashReady ? '#3df7c4' : '#ff9c7a';

  const tags: string[] = [`⤮ Отскоки ×${s.bounces}`];
  for (const el of [...s.fusions, ...s.elements]) {
    if (el === 'arcane' && s.elements.length > 1) continue;
    tags.push(`${ORB_META[el].short} ${ORB_META[el].name}`);
  }
  hudBuild.innerHTML = tags.map((t) => `<span class="btag">${t}</span>`).join('');

  hudScore.textContent = s.score.toLocaleString('ru-RU');
  hudCombo.textContent = `×${s.combo}`;
  hudKills.textContent = String(s.kills);
  hudOrbs.textContent = String(s.orbCount);
}

let treeShown = false;
let lastTime = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (engine.mode === 'playing') {
    let axis = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) axis -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) axis += 1;
    engine.moveAxis = axis;
  } else {
    engine.moveAxis = 0;
  }

  engine.update(dt);
  renderer.render(engine, audio);
  syncHud();

  if (engine.mode === 'tree' && !treeShown) {
    treeShown = true;
    openSkillTreeUI();
  } else if (engine.mode !== 'tree') {
    treeShown = false;
  }
}

requestAnimationFrame(frame);
