import '../../shared/common.css';
import './style.css';
import { sdk } from '../../shared/sdk';
import { SynthAudio } from '../../shared/audio';
import {
  BALL_SPECS,
  BASE_ELEMENTS,
  resolveFusion,
  type BallKind,
  type BaseElement,
  type CrystalDrop,
  type Enemy,
  type EnemyType,
  type EquippedBall,
  type FloatingText,
  type FusionOption,
  type LightningArc,
  type Particle,
  type ProjectileBall,
  type SaveData,
  type Shockwave,
} from './types';

const SAVE_KEY = 'shard-ricochet-save-v1';
const ARENA_W = 460;
const ARENA_H = 720;
const BASE_LINE_Y = ARENA_H - 92;
const EMITTER_Y = ARENA_H - 46;
const WAVE_DURATION = 30;

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const canvas = getEl<HTMLCanvasElement>('game-canvas');
const ctx = canvas.getContext('2d')!;
const audio = new SynthAudio();

// HUD elements
const hudWave = getEl<HTMLSpanElement>('hud-wave');
const hudTimer = getEl<HTMLSpanElement>('hud-timer');
const hudHp = getEl<HTMLSpanElement>('hud-hp');
const hudCrystals = getEl<HTMLSpanElement>('hud-crystals');
const btnMute = getEl<HTMLButtonElement>('btn-mute');

// Overlays
const overlayStart = getEl<HTMLDivElement>('overlay-start');
const startBestEl = getEl<HTMLParagraphElement>('start-best');
const btnStart = getEl<HTMLButtonElement>('btn-start');

const overlayShop = getEl<HTMLDivElement>('overlay-shop');
const shopBadge = getEl<HTMLSpanElement>('shop-badge');
const shopCrystals = getEl<HTMLDivElement>('shop-crystals');
const shopBallCount = getEl<HTMLSpanElement>('shop-ball-count');
const shopLoadout = getEl<HTMLDivElement>('shop-loadout');
const shopFusionBox = getEl<HTMLDivElement>('shop-fusion-box');
const shopFusionList = getEl<HTMLDivElement>('shop-fusion-list');
const shopBallsGrid = getEl<HTMLDivElement>('shop-balls-grid');
const shopUpgradesGrid = getEl<HTMLDivElement>('shop-upgrades-grid');
const btnRewarded = getEl<HTMLButtonElement>('btn-rewarded');
const btnNextWave = getEl<HTMLButtonElement>('btn-next-wave');

const overlayGameOver = getEl<HTMLDivElement>('overlay-gameover');
const gameOverSummary = getEl<HTMLParagraphElement>('gameover-summary');
const gameOverStats = getEl<HTMLDivElement>('gameover-stats');
const btnRestart = getEl<HTMLButtonElement>('btn-restart');

type GamePhase = 'start' | 'playing' | 'shop' | 'gameover';

let saveData: SaveData = sdk.load<SaveData>(SAVE_KEY, {
  bestWave: 0,
  totalRuns: 0,
});

interface GameState {
  phase: GamePhase;
  wave: number;
  waveTimer: number;
  hp: number;
  maxHp: number;
  crystals: number;
  emitterX: number;
  pointerX: number;
  pointerY: number;
  pointerActive: boolean;
  aimAngle: number;
  equipped: EquippedBall[];
  nextBallId: number;
  nextEntityId: number;
  // Upgrades
  baseDamage: number;
  fireInterval: number;
  ballSpeed: number;
  lvlDamage: number;
  lvlFireRate: number;
  lvlSpeed: number;
  ballsBought: number;
  rewardedUsedThisShop: boolean;
  // Volley state
  fireCooldown: number;
  volleyQueue: BallKind[];
  volleyDelayTimer: number;
  // Spawner
  spawnTimer: number;
  bossSpawned: boolean;
  bannerText: string;
  bannerTimer: number;
  // Entities
  balls: ProjectileBall[];
  enemies: Enemy[];
  particles: Particle[];
  texts: FloatingText[];
  shockwaves: Shockwave[];
  arcs: LightningArc[];
  drops: CrystalDrop[];
  // Juice & stats
  shakeTime: number;
  shakeIntensity: number;
  combo: number;
  comboTimer: number;
  maxCombo: number;
  enemiesDefeated: number;
  hybridsCreated: number;
  recoil: number;
}

function createInitialState(): GameState {
  return {
    phase: 'start',
    wave: 1,
    waveTimer: WAVE_DURATION,
    hp: 100,
    maxHp: 100,
    crystals: 0,
    emitterX: ARENA_W / 2,
    pointerX: ARENA_W / 2,
    pointerY: ARENA_H * 0.35,
    pointerActive: false,
    aimAngle: -Math.PI / 2,
    equipped: [
      { id: 1, kind: 'fire' },
      { id: 2, kind: 'ice' },
    ],
    nextBallId: 3,
    nextEntityId: 1,
    baseDamage: 14,
    fireInterval: 1.05,
    ballSpeed: 460,
    lvlDamage: 0,
    lvlFireRate: 0,
    lvlSpeed: 0,
    ballsBought: 0,
    rewardedUsedThisShop: false,
    fireCooldown: 0.35,
    volleyQueue: [],
    volleyDelayTimer: 0,
    spawnTimer: 0.4,
    bossSpawned: false,
    bannerText: '',
    bannerTimer: 0,
    balls: [],
    enemies: [],
    particles: [],
    texts: [],
    shockwaves: [],
    arcs: [],
    drops: [],
    shakeTime: 0,
    shakeIntensity: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    enemiesDefeated: 0,
    hybridsCreated: 0,
    recoil: 0,
  };
}

let state: GameState = createInitialState();

// Responsive canvas sizing
function resizeCanvas(): void {
  const stage = canvas.parentElement;
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  const availW = Math.max(240, rect.width - 20);
  const availH = Math.max(320, rect.height - 76);
  const scale = Math.min(availW / ARENA_W, availH / ARENA_H);

  const cssW = Math.floor(ARENA_W * scale);
  const cssH = Math.floor(ARENA_H * scale);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function updatePointerFromClient(clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const lx = (clientX - rect.left) / (rect.width / ARENA_W);
  const ly = (clientY - rect.top) / (rect.height / ARENA_H);
  state.pointerX = Math.max(16, Math.min(ARENA_W - 16, lx));
  state.pointerY = Math.max(0, Math.min(ARENA_H, ly));
  state.pointerActive = true;
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  updatePointerFromClient(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' || e.buttons > 0) {
    updatePointerFromClient(e.clientX, e.clientY);
  }
});

btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  btnMute.textContent = muted ? '🔇 Тихо' : '🔊 Звук';
});

function syncHud(): void {
  hudWave.textContent = `Волна ${state.wave}`;
  hudTimer.textContent = `${Math.max(0, state.waveTimer).toFixed(1)}с`;
  hudHp.textContent = `❤️ ${Math.max(0, Math.ceil(state.hp))}/${state.maxHp}`;
  hudCrystals.textContent = `💎 ${state.crystals}`;
}

function addShake(intensity: number, duration = 0.14): void {
  state.shakeIntensity = Math.max(state.shakeIntensity, intensity);
  state.shakeTime = Math.max(state.shakeTime, duration);
}

function spawnParticles(
  x: number,
  y: number,
  color: string,
  count: number,
  speedMin = 60,
  speedMax = 210,
  shape: 'circle' | 'shard' = 'shard'
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = 0.28 + Math.random() * 0.34;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: 2.8 + Math.random() * 4.2,
      color,
      life: maxLife,
      maxLife,
      shape,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 12,
    });
  }
}

function spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
  state.texts.push({
    x: x + (Math.random() - 0.5) * 14,
    y,
    vy: -48 - Math.random() * 20,
    text,
    color,
    life: 0.65,
    maxLife: 0.65,
    scale,
  });
}

function spawnShockwave(x: number, y: number, maxRadius: number, color: string): void {
  state.shockwaves.push({
    x,
    y,
    radius: 10,
    maxRadius,
    color,
    life: 0.3,
    maxLife: 0.3,
  });
}

function spawnArc(x1: number, y1: number, x2: number, y2: number, color: string): void {
  state.arcs.push({
    x1,
    y1,
    x2,
    y2,
    color,
    life: 0.22,
    maxLife: 0.22,
  });
}

function showBanner(text: string, duration = 2.0): void {
  state.bannerText = text;
  state.bannerTimer = duration;
}

function startNewRun(): void {
  audio.unlock();
  state = createInitialState();
  saveData.totalRuns += 1;
  sdk.save(SAVE_KEY, saveData);
  overlayStart.classList.remove('visible');
  overlayShop.classList.remove('visible');
  overlayGameOver.classList.remove('visible');
  beginWave(1);
}

function beginWave(waveNum: number): void {
  state.phase = 'playing';
  state.wave = waveNum;
  state.waveTimer = WAVE_DURATION;
  state.balls = [];
  state.enemies = [];
  state.drops = [];
  state.shockwaves = [];
  state.arcs = [];
  state.volleyQueue = [];
  state.fireCooldown = 0.25;
  state.volleyDelayTimer = 0;
  state.spawnTimer = 0.35;
  state.bossSpawned = false;
  state.combo = 0;
  state.comboTimer = 0;
  state.rewardedUsedThisShop = false;
  overlayShop.classList.remove('visible');
  showBanner(waveNum % 3 === 0 ? `ВОЛНА ${waveNum} · МИНИ-БОСС!` : `ВОЛНА ${waveNum}`, 1.8);
  syncHud();
  audio.upgrade();
}

function spawnEnemy(forceType?: EnemyType): void {
  const w = state.wave;
  let type: EnemyType = forceType ?? 'slime';
  if (!forceType) {
    const r = Math.random();
    if (w === 1) {
      type = r < 0.65 ? 'slime' : 'cube';
    } else if (w === 2) {
      if (r < 0.4) type = 'slime';
      else if (r < 0.7) type = 'cube';
      else if (r < 0.88) type = 'prism';
      else type = 'hex';
    } else {
      if (r < 0.28) type = 'slime';
      else if (r < 0.54) type = 'cube';
      else if (r < 0.78) type = 'prism';
      else type = 'hex';
    }
  }

  const hpScale = 1 + (w - 1) * 0.42 + Math.pow(w - 1, 1.32) * 0.14;
  const speedScale = 1 + Math.min(1.1, (w - 1) * 0.08);

  let radius = 20;
  let maxHp = 24 * hpScale;
  let armor = 0;
  let speed = 34 * speedScale;
  let crystalValue = 4 + Math.floor(w * 0.7);
  let color = '#34d399';
  let accent = '#a7f3d0';

  switch (type) {
    case 'slime':
      radius = 19;
      maxHp = 24 * hpScale;
      speed = 36 * speedScale;
      color = '#34d399';
      accent = '#a7f3d0';
      break;
    case 'cube':
      radius = 21;
      maxHp = 36 * hpScale;
      speed = 29 * speedScale;
      color = '#60a5fa';
      accent = '#bfdbfe';
      crystalValue += 2;
      break;
    case 'prism':
      radius = 18;
      maxHp = 28 * hpScale;
      speed = 44 * speedScale;
      color = '#f472b6';
      accent = '#fbcfe8';
      crystalValue += 2;
      break;
    case 'hex':
      radius = 25;
      maxHp = 62 * hpScale;
      armor = 2 + Math.floor(w * 0.5);
      speed = 23 * speedScale;
      color = '#a78bfa';
      accent = '#e9d5ff';
      crystalValue += 5;
      break;
    case 'boss':
      radius = 44;
      maxHp = 240 * hpScale;
      armor = 3 + Math.floor(w * 0.6);
      speed = 18 * (1 + Math.min(0.45, (w - 1) * 0.04));
      color = '#fb923c';
      accent = '#fef08a';
      crystalValue = 28 + w * 4;
      break;
  }

  const margin = radius + 16;
  const x = type === 'boss' ? ARENA_W / 2 : margin + Math.random() * (ARENA_W - margin * 2);
  const y = -radius - 8;

  state.enemies.push({
    id: state.nextEntityId++,
    type,
    x,
    y,
    vx: 0,
    vy: speed,
    radius,
    hp: Math.round(maxHp),
    maxHp: Math.round(maxHp),
    armor,
    speed,
    crystalValue,
    color,
    accent,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnTickTimer: 0,
    burnDps: 0,
    age: 0,
    phase: Math.random() * Math.PI * 2,
    rot: 0,
  });
}

function fireSingleBall(kind: BallKind): void {
  const spec = BALL_SPECS[kind];
  const spread = (Math.random() - 0.5) * 0.05;
  const angle = state.aimAngle + spread;
  const speed = state.ballSpeed * spec.speedMult;

  state.balls.push({
    id: state.nextEntityId++,
    kind,
    x: state.emitterX + Math.cos(angle) * 20,
    y: EMITTER_Y + Math.sin(angle) * 20,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: spec.radius,
    damage: state.baseDamage * spec.damageMult,
    bouncesLeft: spec.maxBounces,
    bounceCount: 0,
    age: 0,
    maxAge: 6.2,
    isMiniShard: false,
    hitCooldowns: new Map(),
    trail: [],
  });

  state.recoil = 7;
  audio.tone(280 + Math.random() * 70, 0.045, 'triangle', 0.05, 420);
}

function registerCombo(): void {
  state.combo += 1;
  state.comboTimer = 1.7;
  if (state.combo > state.maxCombo) {
    state.maxCombo = state.combo;
  }
}

function damageEnemy(
  enemy: Enemy,
  rawDamage: number,
  color: string,
  ignoreArmor = false,
  labelPrefix = ''
): void {
  if (enemy.hp <= 0) return;
  const effective = Math.max(2, Math.round(ignoreArmor ? rawDamage : rawDamage - enemy.armor));
  enemy.hp -= effective;
  enemy.hitFlash = 0.1;

  registerCombo();
  spawnFloatingText(
    enemy.x,
    enemy.y - enemy.radius * 0.6,
    `${labelPrefix}${effective}`,
    color,
    effective >= state.baseDamage * 1.6 ? 1.18 : 0.96
  );

  if (enemy.hp <= 0) {
    onEnemyDefeated(enemy);
  }
}

function onEnemyDefeated(enemy: Enemy): void {
  state.enemiesDefeated += 1;
  const burstCount = enemy.type === 'boss' ? 36 : enemy.type === 'hex' ? 16 : 11;
  spawnParticles(enemy.x, enemy.y, enemy.color, burstCount, 80, enemy.type === 'boss' ? 300 : 210, 'shard');
  spawnParticles(enemy.x, enemy.y, enemy.accent, Math.ceil(burstCount * 0.5), 50, 150, 'circle');
  spawnShockwave(enemy.x, enemy.y, enemy.radius * 2.1, enemy.accent);

  // Drop collectible crystal gems
  const dropCount = enemy.type === 'boss' ? 10 : Math.min(4, Math.max(1, Math.ceil(enemy.crystalValue / 4)));
  const perDrop = Math.max(1, Math.round(enemy.crystalValue / dropCount));
  for (let i = 0; i < dropCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 60 + Math.random() * 90;
    state.drops.push({
      x: enemy.x,
      y: enemy.y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 45,
      value: perDrop,
      age: 0,
    });
  }

  if (enemy.type === 'boss') {
    addShake(9, 0.32);
    audio.win();
    showBanner('МИНИ-БОСС ПОВЕРЖЕН! +💎', 1.8);
  } else {
    addShake(2.2, 0.08);
    audio.pop(state.combo);
  }
}

function findNearestEnemies(originX: number, originY: number, excludeId: number, maxRange: number, limit: number): Enemy[] {
  const candidates: Array<{ enemy: Enemy; distSq: number }> = [];
  const maxRangeSq = maxRange * maxRange;
  for (const other of state.enemies) {
    if (other.id === excludeId || other.hp <= 0) continue;
    const dx = other.x - originX;
    const dy = other.y - originY;
    const d2 = dx * dx + dy * dy;
    if (d2 <= maxRangeSq) {
      candidates.push({ enemy: other, distSq: d2 });
    }
  }
  candidates.sort((a, b) => a.distSq - b.distSq);
  return candidates.slice(0, limit).map((c) => c.enemy);
}

function applyBallHitEffects(ball: ProjectileBall, target: Enemy): void {
  const spec = BALL_SPECS[ball.kind];
  let hitDamage = ball.damage;

  if (ball.kind === 'crystal' && ball.bounceCount > 0) {
    hitDamage *= 1 + ball.bounceCount * 0.2;
  }

  damageEnemy(target, hitDamage, spec.color, ball.kind === 'plasma');
  spawnParticles(ball.x, ball.y, spec.color, ball.isMiniShard ? 4 : 7, 50, 160, 'shard');
  audio.hit(190 + Math.min(state.combo, 20) * 14);

  switch (ball.kind) {
    case 'fire':
      target.burnTimer = 2.2;
      target.burnDps = Math.max(target.burnDps, ball.damage * 0.45);
      break;
    case 'ice':
      target.slowTimer = Math.max(target.slowTimer, 2.4);
      break;
    case 'lightning': {
      const [near] = findNearestEnemies(target.x, target.y, target.id, 130, 1);
      if (near) {
        spawnArc(target.x, target.y, near.x, near.y, '#facc15');
        damageEnemy(near, hitDamage * 0.55, '#fde047', true, '⚡');
      }
      break;
    }
    case 'crystal':
      break;
    case 'steam': {
      const blastRadius = 96;
      spawnShockwave(ball.x, ball.y, blastRadius, '#7dd3fc');
      spawnParticles(ball.x, ball.y, '#e2e8f0', 12, 60, 190, 'circle');
      addShake(3.2, 0.1);
      for (const other of state.enemies) {
        if (other.hp <= 0) continue;
        const dx = other.x - ball.x;
        const dy = other.y - ball.y;
        if (dx * dx + dy * dy <= (blastRadius + other.radius) * (blastRadius + other.radius)) {
          other.slowTimer = Math.max(other.slowTimer, 2.6);
          if (other.id !== target.id) {
            damageEnemy(other, hitDamage * 0.72, '#bae6fd', true, '💨');
          }
        }
      }
      break;
    }
    case 'cryo_chain': {
      target.slowTimer = Math.max(target.slowTimer, 2.7);
      const targets = findNearestEnemies(target.x, target.y, target.id, 165, 2);
      for (const near of targets) {
        near.slowTimer = Math.max(near.slowTimer, 2.4);
        spawnArc(target.x, target.y, near.x, near.y, '#22d3ee');
        damageEnemy(near, hitDamage * 0.75, '#67e8f9', true, '⛓️');
      }
      addShake(2.4, 0.08);
      break;
    }
    case 'plasma': {
      target.burnTimer = 2.0;
      target.burnDps = Math.max(target.burnDps, ball.damage * 0.4);
      spawnParticles(ball.x, ball.y, '#fde047', 10, 70, 210, 'circle');
      addShake(2.6, 0.08);
      break;
    }
    case 'shard_volley': {
      if (!ball.isMiniShard) {
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        for (let i = -1; i <= 1; i++) {
          const a = baseAngle + i * 0.52 + Math.PI * 0.35 * i;
          const spd = state.ballSpeed * 1.15;
          const shard: ProjectileBall = {
            id: state.nextEntityId++,
            kind: 'crystal',
            x: ball.x,
            y: ball.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 4.8,
            damage: hitDamage * 0.48,
            bouncesLeft: 2,
            bounceCount: 0,
            age: 0,
            maxAge: 1.35,
            isMiniShard: true,
            hitCooldowns: new Map([[target.id, 0.25]]),
            trail: [],
          };
          state.balls.push(shard);
        }
        spawnParticles(ball.x, ball.y, '#f472b6', 9, 80, 200, 'shard');
      }
      break;
    }
  }
}

function completeWave(): void {
  // Dissolve remaining enemies into harmless celebration sparks
  for (const e of state.enemies) {
    spawnParticles(e.x, e.y, e.accent, 8, 40, 140, 'circle');
  }
  state.enemies = [];
  // Auto-collect all remaining crystal drops
  for (const d of state.drops) {
    state.crystals += d.value;
  }
  state.drops = [];
  state.balls = [];

  if (state.wave > saveData.bestWave) {
    saveData.bestWave = state.wave;
    sdk.save(SAVE_KEY, saveData);
  }

  state.phase = 'shop';
  audio.win();
  syncHud();
  openShopModal();
}

function triggerGameOver(): void {
  state.phase = 'gameover';
  const clearedWaves = Math.max(0, state.wave - 1);
  if (clearedWaves > saveData.bestWave) {
    saveData.bestWave = clearedWaves;
    sdk.save(SAVE_KEY, saveData);
  }
  audio.alert();
  syncHud();

  gameOverSummary.textContent = `Ты продержался до волны ${state.wave}. Лучший рекорд: Волна ${saveData.bestWave}.`;
  gameOverStats.innerHTML = `
    <div class="sr-stat-box"><small>Волна</small><strong>${state.wave}</strong></div>
    <div class="sr-stat-box"><small>Рекорд (пройдено)</small><strong>Волна ${saveData.bestWave}</strong></div>
    <div class="sr-stat-box"><small>Побеждено врагов</small><strong>${state.enemiesDefeated}</strong></div>
    <div class="sr-stat-box"><small>Макс. комбо / Гибриды</small><strong>x${state.maxCombo} / ${state.hybridsCreated}</strong></div>
  `;
  overlayGameOver.classList.add('visible');
}

function getAvailableFusions(): FusionOption[] {
  const baseCounts = new Map<BaseElement, number>();
  for (const b of state.equipped) {
    if (!BALL_SPECS[b.kind].isHybrid) {
      const el = b.kind as BaseElement;
      baseCounts.set(el, (baseCounts.get(el) ?? 0) + 1);
    }
  }
  const present = BASE_ELEMENTS.filter((el) => (baseCounts.get(el) ?? 0) > 0);
  const options: FusionOption[] = [];
  for (let i = 0; i < present.length; i++) {
    for (let j = i + 1; j < present.length; j++) {
      const a = present[i];
      const b = present[j];
      const result = resolveFusion(a, b);
      if (result) {
        options.push({ a, b, result });
      }
    }
  }
  return options;
}

function performFusion(opt: FusionOption): void {
  const idxA = state.equipped.findIndex((b) => b.kind === opt.a);
  if (idxA === -1) return;
  state.equipped.splice(idxA, 1);

  const idxB = state.equipped.findIndex((b) => b.kind === opt.b);
  if (idxB === -1) return;
  state.equipped.splice(idxB, 1);

  state.equipped.push({ id: state.nextBallId++, kind: opt.result });
  state.hybridsCreated += 1;
  audio.win();
  renderShopContent();
}

function openShopModal(): void {
  shopBadge.textContent = `Волна ${state.wave} пройдена!`;
  btnNextWave.textContent = `В волну ${state.wave + 1} →`;
  renderShopContent();
  overlayShop.classList.add('visible');
}

function renderShopContent(): void {
  syncHud();
  shopCrystals.textContent = `💎 ${state.crystals}`;
  shopBallCount.textContent = String(state.equipped.length);

  // Equipped loadout chips
  shopLoadout.innerHTML = '';
  for (const item of state.equipped) {
    const spec = BALL_SPECS[item.kind];
    const chip = document.createElement('span');
    chip.className = `sr-ball-chip${spec.isHybrid ? ' hybrid' : ''}`;
    chip.textContent = `${spec.icon} ${spec.name}`;
    shopLoadout.appendChild(chip);
  }

  // Fusion section
  const fusions = getAvailableFusions();
  shopFusionList.innerHTML = '';
  if (fusions.length > 0) {
    shopFusionBox.classList.add('available');
    for (const f of fusions) {
      const specA = BALL_SPECS[f.a];
      const specB = BALL_SPECS[f.b];
      const specRes = BALL_SPECS[f.result];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sr-fusion-btn';
      btn.innerHTML = `
        <span>
          ${specA.icon} ${specA.name} + ${specB.icon} ${specB.name} → <strong>${specRes.icon} ${specRes.name}</strong>
          <span class="sr-fusion-sub">${specRes.description}</span>
        </span>
        <span>СИНТЕЗ ✨</span>
      `;
      btn.addEventListener('click', () => performFusion(f));
      shopFusionList.appendChild(btn);
    }
  } else {
    shopFusionBox.classList.remove('available');
  }

  // Elemental balls shop
  const ballPrice = 22 + state.ballsBought * 8;
  shopBallsGrid.innerHTML = '';
  for (const el of BASE_ELEMENTS) {
    const spec = BALL_SPECS[el];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sr-item-btn';
    btn.disabled = state.crystals < ballPrice;
    btn.innerHTML = `
      <div class="sr-item-top">
        <span>${spec.icon} ${spec.name}</span>
        <span class="sr-item-price">💎 ${ballPrice}</span>
      </div>
      <div class="sr-item-desc">${spec.description}</div>
    `;
    btn.addEventListener('click', () => {
      if (state.crystals < ballPrice) return;
      state.crystals -= ballPrice;
      state.ballsBought += 1;
      state.equipped.push({ id: state.nextBallId++, kind: el });
      audio.upgrade();
      renderShopContent();
    });
    shopBallsGrid.appendChild(btn);
  }

  // Upgrades shop
  const fireRatePrice = 18 + state.lvlFireRate * 14;
  const damagePrice = 20 + state.lvlDamage * 15;
  const speedPrice = 16 + state.lvlSpeed * 12;
  const healPrice = 18 + state.wave * 3;
  const needsHeal = state.hp < state.maxHp;

  const upgrades = [
    {
      title: `⚡ +Скорострельность (ур. ${state.lvlFireRate})`,
      desc: 'Ускоряет перезарядку залпа на 12%',
      price: fireRatePrice,
      disabled: state.crystals < fireRatePrice || state.fireInterval <= 0.32,
      action: () => {
        state.crystals -= fireRatePrice;
        state.lvlFireRate += 1;
        state.fireInterval = Math.max(0.32, state.fireInterval * 0.88);
      },
    },
    {
      title: `💥 +Урон (ур. ${state.lvlDamage})`,
      desc: '+22% к базовому урону всех шаров',
      price: damagePrice,
      disabled: state.crystals < damagePrice,
      action: () => {
        state.crystals -= damagePrice;
        state.lvlDamage += 1;
        state.baseDamage = Math.round(state.baseDamage * 1.22);
      },
    },
    {
      title: `🚀 +Скорость шаров (ур. ${state.lvlSpeed})`,
      desc: '+12% к скорости полёта и рикошетов',
      price: speedPrice,
      disabled: state.crystals < speedPrice || state.ballSpeed >= 780,
      action: () => {
        state.crystals -= speedPrice;
        state.lvlSpeed += 1;
        state.ballSpeed = Math.min(780, Math.round(state.ballSpeed * 1.12));
      },
    },
    {
      title: `❤️ Починка базы`,
      desc: needsHeal ? 'Восстанавливает +25 HP базы' : 'База полностью цела',
      price: healPrice,
      disabled: !needsHeal || state.crystals < healPrice,
      action: () => {
        state.crystals -= healPrice;
        state.hp = Math.min(state.maxHp, state.hp + 25);
      },
    },
  ];

  shopUpgradesGrid.innerHTML = '';
  for (const up of upgrades) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sr-item-btn';
    btn.disabled = up.disabled;
    btn.innerHTML = `
      <div class="sr-item-top">
        <span>${up.title}</span>
        <span class="sr-item-price">💎 ${up.price}</span>
      </div>
      <div class="sr-item-desc">${up.desc}</div>
    `;
    btn.addEventListener('click', () => {
      up.action();
      audio.upgrade();
      renderShopContent();
    });
    shopUpgradesGrid.appendChild(btn);
  }

  btnRewarded.disabled = state.rewardedUsedThisShop;
  btnRewarded.textContent = state.rewardedUsedThisShop
    ? '✓ Бонус получен'
    : '⚡ +40 кристаллов (Rewarded)';
}

btnRewarded.addEventListener('click', async () => {
  if (state.rewardedUsedThisShop) return;
  btnRewarded.disabled = true;
  const ok = await sdk.showRewardedAd('shard-ricochet-shop');
  if (ok) {
    state.crystals += 40;
    state.rewardedUsedThisShop = true;
    audio.win();
    renderShopContent();
  } else {
    btnRewarded.disabled = false;
  }
});

btnNextWave.addEventListener('click', () => {
  beginWave(state.wave + 1);
});

btnStart.addEventListener('click', startNewRun);
btnRestart.addEventListener('click', startNewRun);

startBestEl.textContent =
  saveData.bestWave > 0 ? `Рекорд: пройдено волн — ${saveData.bestWave}` : 'Рекорд: пока нет забегов';

// --- Update Loop ---
function updatePlaying(dt: number): void {
  // Wave timer
  state.waveTimer -= dt;
  if (state.waveTimer <= 0) {
    state.waveTimer = 0;
    completeWave();
    return;
  }

  // Emitter movement & aiming
  const targetX = Math.max(28, Math.min(ARENA_W - 28, state.pointerX));
  state.emitterX += (targetX - state.emitterX) * Math.min(1, dt * 15);

  if (state.pointerY < EMITTER_Y - 14) {
    const rawAngle = Math.atan2(state.pointerY - EMITTER_Y, state.pointerX - state.emitterX);
    state.aimAngle = Math.max(-Math.PI + 0.26, Math.min(-0.26, rawAngle));
  } else {
    // Thumb-friendly bottom drag: tilt gently by horizontal offset
    const offset = (state.pointerX - state.emitterX) * 0.008;
    state.aimAngle = Math.max(-Math.PI + 0.42, Math.min(-0.42, -Math.PI / 2 + offset));
  }

  state.recoil = Math.max(0, state.recoil - dt * 36);

  // Combo decay
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.combo = 0;
    }
  }

  // Banner timer
  if (state.bannerTimer > 0) {
    state.bannerTimer = Math.max(0, state.bannerTimer - dt);
  }

  // Screen shake
  if (state.shakeTime > 0) {
    state.shakeTime = Math.max(0, state.shakeTime - dt);
    if (state.shakeTime === 0) state.shakeIntensity = 0;
  }

  // Auto-fire volley
  if (state.volleyQueue.length > 0) {
    state.volleyDelayTimer -= dt;
    if (state.volleyDelayTimer <= 0) {
      const nextKind = state.volleyQueue.shift();
      if (nextKind) fireSingleBall(nextKind);
      state.volleyDelayTimer = 0.085;
    }
  } else {
    state.fireCooldown -= dt;
    if (state.fireCooldown <= 0 && state.equipped.length > 0) {
      state.volleyQueue = state.equipped.map((b) => b.kind);
      state.volleyDelayTimer = 0;
      state.fireCooldown = state.fireInterval;
    }
  }

  // Enemy spawning
  const isBossWave = state.wave % 3 === 0;
  if (isBossWave && !state.bossSpawned && state.waveTimer <= WAVE_DURATION - 3.5) {
    state.bossSpawned = true;
    spawnEnemy('boss');
    audio.alert();
    showBanner('⚠️ МИНИ-БОСС ВЫШЕЛ НА АРЕНУ!', 2.0);
  }

  state.spawnTimer -= dt;
  const maxEnemies = 10 + state.wave * 3;
  if (state.spawnTimer <= 0 && state.enemies.length < maxEnemies) {
    spawnEnemy();
    const baseSpawn = Math.max(0.42, 1.35 - state.wave * 0.09);
    state.spawnTimer = baseSpawn * (0.78 + Math.random() * 0.44);
  }

  // Update balls
  for (let i = state.balls.length - 1; i >= 0; i--) {
    const ball = state.balls[i];
    ball.age += dt;
    if (ball.age >= ball.maxAge) {
      state.balls.splice(i, 1);
      continue;
    }

    // Decay hit cooldowns
    for (const [eid, t] of ball.hitCooldowns.entries()) {
      if (t - dt <= 0) ball.hitCooldowns.delete(eid);
      else ball.hitCooldowns.set(eid, t - dt);
    }

    // Trail
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > (ball.isMiniShard ? 4 : 8)) {
      ball.trail.shift();
    }

    // Sub-step movement to prevent tunneling
    const steps = 2;
    const subDt = dt / steps;
    let alive = true;

    for (let s = 0; s < steps && alive; s++) {
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // Wall collisions
      if (ball.x - ball.radius < 0) {
        ball.x = ball.radius;
        ball.vx = Math.abs(ball.vx);
        ball.bounceCount += 1;
        ball.bouncesLeft -= 1;
        spawnParticles(ball.x, ball.y, BALL_SPECS[ball.kind].glow, 3, 30, 90, 'circle');
      } else if (ball.x + ball.radius > ARENA_W) {
        ball.x = ARENA_W - ball.radius;
        ball.vx = -Math.abs(ball.vx);
        ball.bounceCount += 1;
        ball.bouncesLeft -= 1;
        spawnParticles(ball.x, ball.y, BALL_SPECS[ball.kind].glow, 3, 30, 90, 'circle');
      }

      if (ball.y - ball.radius < 0) {
        ball.y = ball.radius;
        ball.vy = Math.abs(ball.vy);
        ball.bounceCount += 1;
        ball.bouncesLeft -= 1;
        spawnParticles(ball.x, ball.y, BALL_SPECS[ball.kind].glow, 3, 30, 90, 'circle');
      }

      if (ball.y - ball.radius > ARENA_H + 18 || ball.bouncesLeft < 0) {
        alive = false;
        break;
      }

      // Enemy collisions
      const spec = BALL_SPECS[ball.kind];
      for (const enemy of state.enemies) {
        if (enemy.hp <= 0) continue;
        if (ball.hitCooldowns.has(enemy.id)) continue;

        const dx = ball.x - enemy.x;
        const dy = ball.y - enemy.y;
        const minDist = ball.radius + enemy.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq <= minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const ny = dy / dist;

          if (spec.piercing) {
            ball.hitCooldowns.set(enemy.id, 0.16);
          } else {
            // Reflect velocity around normal
            const dot = ball.vx * nx + ball.vy * ny;
            if (dot < 0) {
              ball.vx -= 2 * dot * nx;
              ball.vy -= 2 * dot * ny;
            }
            // Prevent nearly horizontal infinite bounce
            const spd = Math.hypot(ball.vx, ball.vy) || state.ballSpeed;
            if (Math.abs(ball.vy) < spd * 0.18) {
              ball.vy = (ball.vy >= 0 ? 1 : -1) * spd * 0.22;
              const newSpd = Math.hypot(ball.vx, ball.vy);
              ball.vx = (ball.vx / newSpd) * spd;
              ball.vy = (ball.vy / newSpd) * spd;
            }
            // Push outside enemy
            ball.x = enemy.x + nx * (minDist + 1);
            ball.y = enemy.y + ny * (minDist + 1);
            ball.bounceCount += 1;
            ball.bouncesLeft -= 1;
            ball.hitCooldowns.set(enemy.id, 0.07);
          }

          applyBallHitEffects(ball, enemy);

          if (ball.bouncesLeft < 0) {
            alive = false;
            break;
          }
          if (!spec.piercing) break;
        }
      }
    }

    if (!alive) {
      state.balls.splice(i, 1);
    }
  }

  // Update enemies
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.hp <= 0) {
      state.enemies.splice(i, 1);
      continue;
    }

    e.age += dt;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.slowTimer = Math.max(0, e.slowTimer - dt);
    e.rot += dt * (e.type === 'boss' ? 0.65 : e.type === 'cube' ? 0.9 : 0.45);

    // Burn DoT
    if (e.burnTimer > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.burnTickTimer -= dt;
      if (e.burnTickTimer <= 0) {
        e.burnTickTimer = 0.45;
        damageEnemy(e, e.burnDps, '#fb923c', true, '🔥');
        spawnParticles(e.x, e.y, '#fb923c', 3, 25, 70, 'circle');
        if (e.hp <= 0) {
          state.enemies.splice(i, 1);
          continue;
        }
      }
    }

    const slowMult = e.slowTimer > 0 ? 0.55 : 1;
    e.y += e.speed * slowMult * dt;

    if (e.type === 'prism') {
      e.x += Math.sin(e.age * 2.6 + e.phase) * 46 * slowMult * dt;
      e.x = Math.max(e.radius + 10, Math.min(ARENA_W - e.radius - 10, e.x));
    } else if (e.type === 'boss') {
      e.x = ARENA_W / 2 + Math.sin(e.age * 0.9) * (ARENA_W * 0.28);
    }

    // Check base defense line
    if (e.y + e.radius >= BASE_LINE_Y) {
      const dmg = e.type === 'boss' ? 24 : e.type === 'hex' ? 14 : 10;
      state.hp = Math.max(0, state.hp - dmg);
      addShake(7, 0.24);
      audio.alert();
      spawnShockwave(e.x, BASE_LINE_Y, 64, '#f87171');
      spawnParticles(e.x, BASE_LINE_Y, '#f87171', 14, 70, 210, 'shard');
      spawnFloatingText(e.x, BASE_LINE_Y - 12, `-${dmg} HP`, '#f87171', 1.2);

      if (e.type === 'boss' && state.hp > 0) {
        // Boss knocks back up instead of instantly vanishing
        e.y -= 130;
      } else {
        state.enemies.splice(i, 1);
      }

      if (state.hp <= 0) {
        triggerGameOver();
        return;
      }
    }
  }

  // Update crystal drops (smooth vacuum into emitter)
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    d.age += dt;
    if (d.age < 0.28) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.94;
      d.vy *= 0.94;
    } else {
      const dx = state.emitterX - d.x;
      const dy = EMITTER_Y - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      const pull = 360 + d.age * 520;
      d.x += (dx / dist) * pull * dt;
      d.y += (dy / dist) * pull * dt;
      if (dist < 24) {
        state.crystals += d.value;
        state.drops.splice(i, 1);
        audio.tone(680 + Math.random() * 140, 0.04, 'sine', 0.045, 920);
      }
    }
  }

  // Update VFX
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.95;
    p.vy *= 0.95;
    p.rot += p.vrot * dt;
  }

  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    t.life -= dt;
    if (t.life <= 0) {
      state.texts.splice(i, 1);
      continue;
    }
    t.y += t.vy * dt;
    t.vy *= 0.93;
  }

  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    const sw = state.shockwaves[i];
    sw.life -= dt;
    if (sw.life <= 0) {
      state.shockwaves.splice(i, 1);
      continue;
    }
    const progress = 1 - sw.life / sw.maxLife;
    sw.radius = 10 + (sw.maxRadius - 10) * progress;
  }

  for (let i = state.arcs.length - 1; i >= 0; i--) {
    state.arcs[i].life -= dt;
    if (state.arcs[i].life <= 0) state.arcs.splice(i, 1);
  }

  syncHud();
}

// --- Rendering ---
function drawAimPreview(): void {
  const startX = state.emitterX;
  const startY = EMITTER_Y;
  let dx = Math.cos(state.aimAngle);
  let dy = Math.sin(state.aimAngle);

  // Raycast to first wall (left, right, or top)
  let tHit = 480;
  let hitWall: 'left' | 'right' | 'top' | 'none' = 'none';

  if (dx < -0.001) {
    const t = (8 - startX) / dx;
    if (t > 0 && t < tHit) {
      tHit = t;
      hitWall = 'left';
    }
  } else if (dx > 0.001) {
    const t = (ARENA_W - 8 - startX) / dx;
    if (t > 0 && t < tHit) {
      tHit = t;
      hitWall = 'right';
    }
  }
  if (dy < -0.001) {
    const t = (8 - startY) / dy;
    if (t > 0 && t < tHit) {
      tHit = t;
      hitWall = 'top';
    }
  }

  const midX = startX + dx * tHit;
  const midY = startY + dy * tHit;

  ctx.save();
  ctx.setLineDash([6, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.36)';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(midX, midY);

  if (hitWall !== 'none') {
    if (hitWall === 'left' || hitWall === 'right') dx = -dx;
    else dy = -dy;
    const bounceLen = 150;
    ctx.lineTo(midX + dx * bounceLen, midY + dy * bounceLen);
  }
  ctx.stroke();

  if (hitWall !== 'none') {
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
    ctx.beginPath();
    ctx.arc(midX, midY, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function roundRectPath(x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPolygon(x: number, y: number, r: number, sides: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawEnemy(e: Enemy): void {
  ctx.save();
  const scalePulse = e.hitFlash > 0 ? 1.12 : 1;
  ctx.translate(e.x, e.y);
  ctx.scale(scalePulse, scalePulse);

  const fillColor = e.hitFlash > 0 ? '#ffffff' : e.slowTimer > 0 ? '#38bdf8' : e.color;
  const strokeColor = e.hitFlash > 0 ? '#ffffff' : e.slowTimer > 0 ? '#bae6fd' : e.accent;

  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = e.type === 'hex' || e.type === 'boss' ? 3 : 2;

  if (e.type === 'slime') {
    const wobbleX = 1 + Math.sin(e.age * 5.5 + e.phase) * 0.08;
    const wobbleY = 1 - Math.sin(e.age * 5.5 + e.phase) * 0.08;
    ctx.scale(wobbleX, wobbleY);
    ctx.beginPath();
    ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cute glowing eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-6, -2, 3, 0, Math.PI * 2);
    ctx.arc(6, -2, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.type === 'cube') {
    ctx.rotate(e.rot);
    const s = e.radius * 1.55;
    roundRectPath(-s / 2, -s / 2, s, s, 6);
    ctx.fill();
    ctx.stroke();
  } else if (e.type === 'prism') {
    ctx.rotate(Math.sin(e.age * 3 + e.phase) * 0.25);
    drawPolygon(0, 0, e.radius * 1.12, 4, Math.PI / 4);
    ctx.fill();
    ctx.stroke();
  } else if (e.type === 'hex') {
    drawPolygon(0, 0, e.radius, 6, e.rot * 0.4);
    ctx.fill();
    ctx.stroke();
    // Inner armor hex
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.6;
    drawPolygon(0, 0, e.radius * 0.62, 6, -e.rot * 0.4);
    ctx.stroke();
  } else if (e.type === 'boss') {
    // Rotating outer aura ring
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.lineWidth = 2.5;
    drawPolygon(0, 0, e.radius + 7, 8, -e.rot);
    ctx.stroke();

    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3.5;
    drawPolygon(0, 0, e.radius, 8, e.rot);
    ctx.fill();
    ctx.stroke();

    // Glowing core
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Burn ring indicator
  if (e.burnTimer > 0) {
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  // HP bar
  if (e.hp < e.maxHp || e.type === 'boss') {
    const barW = e.type === 'boss' ? 76 : e.radius * 1.9;
    const barH = e.type === 'boss' ? 7 : 4.5;
    const bx = e.x - barW / 2;
    const by = e.y - e.radius - (e.type === 'boss' ? 18 : 10);
    const ratio = Math.max(0, e.hp / e.maxHp);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = e.type === 'boss' ? '#fb923c' : '#4dd4ac';
    ctx.fillRect(bx, by, barW * ratio, barH);
  }
}

function drawLightningArc(arc: LightningArc): void {
  const alpha = arc.life / arc.maxLife;
  ctx.save();
  ctx.strokeStyle = arc.color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(arc.x1, arc.y1);
  const segs = 4;
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const mx = arc.x1 + (arc.x2 - arc.x1) * t + (Math.random() - 0.5) * 18;
    const my = arc.y1 + (arc.y2 - arc.y1) * t + (Math.random() - 0.5) * 18;
    ctx.lineTo(mx, my);
  }
  ctx.lineTo(arc.x2, arc.y2);
  ctx.stroke();
  ctx.restore();
}

function render(): void {
  ctx.save();

  // Apply screen shake
  if (state.shakeTime > 0) {
    const sx = (Math.random() - 0.5) * 2 * state.shakeIntensity;
    const sy = (Math.random() - 0.5) * 2 * state.shakeIntensity;
    ctx.translate(sx, sy);
  }

  // Arena background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, ARENA_H);
  bgGrad.addColorStop(0, '#0f172a');
  bgGrad.addColorStop(0.75, '#131d33');
  bgGrad.addColorStop(1, '#18243f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  // Subtle geometric grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
  ctx.lineWidth = 1;
  const grid = 46;
  ctx.beginPath();
  for (let x = grid; x < ARENA_W; x += grid) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_H);
  }
  for (let y = grid; y < ARENA_H; y += grid) {
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_W, y);
  }
  ctx.stroke();

  // Base defense line
  const hpRatio = state.hp / state.maxHp;
  ctx.strokeStyle = hpRatio > 0.35 ? 'rgba(77, 212, 172, 0.45)' : 'rgba(248, 113, 113, 0.72)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(10, BASE_LINE_Y);
  ctx.lineTo(ARENA_W - 10, BASE_LINE_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Aim trajectory preview
  if (state.phase === 'playing') {
    drawAimPreview();
  }

  // Shockwaves
  for (const sw of state.shockwaves) {
    const alpha = sw.life / sw.maxLife;
    ctx.save();
    ctx.globalAlpha = alpha * 0.75;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Crystal drops
  for (const d of state.drops) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.age * 4);
    ctx.fillStyle = '#c084fc';
    ctx.strokeStyle = '#f5d0fe';
    ctx.lineWidth = 1.4;
    drawPolygon(0, 0, 6.5, 4, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Enemies
  for (const e of state.enemies) {
    drawEnemy(e);
  }

  // Lightning arcs
  for (const arc of state.arcs) {
    drawLightningArc(arc);
  }

  // Balls + trails
  for (const b of state.balls) {
    const spec = BALL_SPECS[b.kind];
    // Trail
    for (let i = 0; i < b.trail.length; i++) {
      const pt = b.trail[i];
      const frac = (i + 1) / (b.trail.length + 1);
      ctx.fillStyle = spec.glow;
      ctx.globalAlpha = frac * 0.36;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, b.radius * frac * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Outer glow
    ctx.fillStyle = spec.glow;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Core orb
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.arc(b.x - b.radius * 0.3, b.y - b.radius * 0.3, b.radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Particles
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.lineTo(p.size * 0.65, 0);
      ctx.lineTo(0, p.size);
      ctx.lineTo(-p.size * 0.65, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Player Emitter
  ctx.save();
  const rx = state.emitterX - Math.cos(state.aimAngle) * state.recoil;
  const ry = EMITTER_Y - Math.sin(state.aimAngle) * state.recoil;
  ctx.translate(rx, ry);

  // Turret barrel
  ctx.save();
  ctx.rotate(state.aimAngle);
  ctx.fillStyle = '#38bdf8';
  roundRectPath(0, -6, 24, 12, 5);
  ctx.fill();
  ctx.restore();

  // Base pod
  const podGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, 20);
  podGrad.addColorStop(0, '#5eead4');
  podGrad.addColorStop(1, '#0f766e');
  ctx.fillStyle = podGrad;
  ctx.strokeStyle = '#ccfbf1';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Equipped balls mini-tray at bottom edge
  const trayY = ARENA_H - 15;
  const spacing = 22;
  const startTrayX = ARENA_W / 2 - ((state.equipped.length - 1) * spacing) / 2;
  for (let i = 0; i < state.equipped.length; i++) {
    const spec = BALL_SPECS[state.equipped[i].kind];
    const tx = startTrayX + i * spacing;
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.arc(tx, trayY, spec.isHybrid ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    if (spec.isHybrid) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Floating damage texts
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of state.texts) {
    const alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.round(14 * t.scale)}px 'Segoe UI', system-ui, sans-serif`;
    ctx.fillStyle = '#090d16';
    ctx.fillText(t.text, t.x + 1, t.y + 1);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
    ctx.restore();
  }

  // Combo badge in top-right of arena
  if (state.combo >= 3 && state.phase === 'playing') {
    ctx.save();
    const pulse = 1 + Math.sin(performance.now() * 0.015) * 0.06;
    ctx.translate(ARENA_W - 64, 32);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 1.5;
    roundRectPath(-52, -16, 104, 32, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = `800 14px 'Segoe UI', system-ui, sans-serif`;
    ctx.fillText(`x${state.combo} КОМБО`, 0, 1);
    ctx.restore();
  }

  // Wave / Boss banner
  if (state.bannerTimer > 0 && state.phase === 'playing') {
    const alpha = Math.min(1, state.bannerTimer * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(77, 212, 172, 0.6)';
    ctx.lineWidth = 1.5;
    roundRectPath(ARENA_W / 2 - 150, 74, 300, 40, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 16px 'Segoe UI', system-ui, sans-serif`;
    ctx.fillText(state.bannerText, ARENA_W / 2, 95);
    ctx.restore();
  }

  ctx.restore();
}

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.phase === 'playing') {
    updatePlaying(dt);
  }
  render();
  requestAnimationFrame(loop);
}

syncHud();
requestAnimationFrame(loop);
