import '../../shared/common.css';
import { sdk } from '../../shared/sdk';
import { DuelAudio } from './audio-fx';
import { renderArena } from './renderer';
import type {
  ArenaBounds,
  DebrisPiece,
  DustMote,
  EnemyKind,
  FloatingText,
  Flyer,
  GemId,
  LightningArc,
  SaveData,
  Shockwave,
  SmokePuff,
  Spark,
  StonePillar,
  WallGear,
  WeaponId,
  WeaponInstance,
} from './types';
import {
  applyWeaponImpulse,
  createPlayerWeapon,
  createWeaponInstance,
  FORGE_GEMS,
  PLAYER_WEAPONS,
  stepWeaponPhysics,
} from './weapons';

const SAVE_KEY = 'hammer_duel_2d_v1';

const canvas = document.getElementById('arena') as HTMLCanvasElement;
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;

const hudRound = document.getElementById('hud-round') as HTMLElement;
const hudHp = document.getElementById('hud-hp') as HTMLElement;
const hudSpeed = document.getElementById('hud-speed') as HTMLElement;
const hudDash = document.getElementById('hud-dash') as HTMLElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const controlsHint = document.getElementById('controls-hint') as HTMLElement;

const startOverlay = document.getElementById('start-overlay') as HTMLElement;
const startWeaponsEl = document.getElementById('start-weapons') as HTMLElement;
const startBestEl = document.getElementById('start-best') as HTMLElement;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;

const forgeOverlay = document.getElementById('forge-overlay') as HTMLElement;
const forgeBadge = document.getElementById('forge-badge') as HTMLElement;
const forgeStats = document.getElementById('forge-stats') as HTMLElement;
const forgeWeaponsEl = document.getElementById('forge-weapons') as HTMLElement;
const forgeGridEl = document.getElementById('forge-grid') as HTMLElement;
const btnRewardedRepair = document.getElementById('btn-rewarded-repair') as HTMLButtonElement;

const gameoverOverlay = document.getElementById('gameover-overlay') as HTMLElement;
const gameoverSummary = document.getElementById('gameover-summary') as HTMLElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;

const audio = new DuelAudio();

let saveData: SaveData = sdk.load<SaveData>(SAVE_KEY, {
  bestRound: 1,
  bestKills: 0,
  weapon: 'hammer',
});

let phase: 'start' | 'playing' | 'forge' | 'gameover' = 'start';
let selectedWeapon: WeaponId = saveData.weapon || 'hammer';
let round = 1;
let totalKills = 0;
let totalClashes = 0;
let totalGearKills = 0;
let nextFlyerId = 1;
let forgeRepairUsed = false;
let roundClearDelay = 0;
let elapsed = 0;
let hitstop = 0;
let shakeMag = 0;
let clashFlashAlpha = 0;
let hintTimer = 8;

const gems: Record<GemId, number> = {
  fire: 0,
  storm: 0,
  gravity: 0,
  armor: 0,
  dash: 0,
};

let bounds: ArenaBounds = {
  width: window.innerWidth,
  height: window.innerHeight,
  left: 34,
  right: window.innerWidth - 34,
  top: 64,
  bottom: window.innerHeight - 36,
};

let player: Flyer;
let enemies: Flyer[] = [];
let gears: WallGear[] = [];
let pillars: StonePillar[] = [];
let sparks: Spark[] = [];
let smoke: SmokePuff[] = [];
let shockwaves: Shockwave[] = [];
let texts: FloatingText[] = [];
let debris: DebrisPiece[] = [];
let arcs: LightningArc[] = [];
let dust: DustMote[] = [];

const clashCooldowns = new Map<string, number>();

const pointer = {
  x: window.innerWidth * 0.5,
  y: window.innerHeight * 0.5,
  active: false,
};

let dashCooldown = 0;
let dashActiveTimer = 0;

function createArenaGeometry(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const sidePad = Math.max(26, Math.min(44, w * 0.032));
  const topPad = 64;
  const bottomPad = Math.max(30, Math.min(44, h * 0.05));

  bounds = {
    width: w,
    height: h,
    left: sidePad,
    right: w - sidePad,
    top: topPad,
    bottom: h - bottomPad,
  };

  const gearR = Math.max(34, Math.min(54, Math.min(w, h) * 0.072));
  const midY = (bounds.top + bounds.bottom) * 0.5;
  gears = [
    {
      side: 'left',
      x: bounds.left - gearR * 0.25,
      y: midY,
      radius: gearR,
      angle: 0,
      spinSpeed: 2.3,
      teeth: 12,
      heat: 0,
    },
    {
      side: 'right',
      x: bounds.right + gearR * 0.25,
      y: midY,
      radius: gearR,
      angle: 0.4,
      spinSpeed: -2.3,
      teeth: 12,
      heat: 0,
    },
  ];

  const arenaW = bounds.right - bounds.left;
  const arenaH = bounds.bottom - bounds.top;
  const pillarR = Math.max(22, Math.min(34, Math.min(arenaW, arenaH) * 0.048));
  pillars = [
    {
      x: bounds.left + arenaW * 0.31,
      y: bounds.top + arenaH * 0.56,
      radius: pillarR,
      hitFlash: 0,
    },
    {
      x: bounds.left + arenaW * 0.69,
      y: bounds.top + arenaH * 0.44,
      radius: pillarR,
      hitFlash: 0,
    },
  ];

  if (dust.length === 0) {
    for (let i = 0; i < 42; i++) {
      dust.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: 8 + Math.random() * 14,
        vy: -4 + Math.random() * 8,
        size: 1.2 + Math.random() * 2.2,
        alpha: 0.16 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
}

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  createArenaGeometry();
}

function createPlayer(): Flyer {
  const cx = (bounds.left + bounds.right) * 0.32;
  const cy = (bounds.top + bounds.bottom) * 0.5;
  const maxHp = 120 + gems.armor * 30;
  const wp = createPlayerWeapon(selectedWeapon, cx, cy, gems);
  return {
    id: nextFlyerId++,
    isPlayer: true,
    kind: 'player',
    name: 'Игрок',
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    prevVx: 0,
    prevVy: 0,
    radius: 25,
    hp: maxHp,
    maxHp,
    facing: 0,
    tilt: 0,
    rotorPhase: 0,
    weapons: [wp],
    hasShield: false,
    shieldAngle: 0,
    hitFlash: 0,
    invulnTimer: 0,
    stunTimer: 0,
    gearCooldown: 0,
    smokeTimer: 0,
    sparkTimer: 0,
    dying: false,
    crashed: false,
    deathSpin: 0,
    deathAngle: 0,
    aiTimer: 0,
    aiOrbitDir: 1,
    aiDashCd: 0,
    aiStrafePhase: 0,
    hullColor: '#b97e37',
    trimColor: '#e7ba6d',
    glassColor: '#fbbf24',
  };
}

function rebuildPlayerWeapon(): void {
  if (!player) return;
  player.weapons = [createPlayerWeapon(selectedWeapon, player.x, player.y, gems)];
}

function spawnEnemy(kind: EnemyKind, spawnX: number, spawnY: number, roundScale: number): Flyer {
  const id = nextFlyerId++;
  const weapons: WeaponInstance[] = [];
  let radius = 24;
  let maxHp = 85;
  let name = 'Мечник';
  let hullColor = '#6f4e37';
  let trimColor = '#b0865c';
  let glassColor = '#ef4444';
  let hasShield = false;

  if (kind === 'swordsman') {
    name = 'Мечник-дуэлянт';
    radius = 22;
    maxHp = Math.round(78 * roundScale);
    hullColor = '#785134';
    trimColor = '#c9975a';
    glassColor = '#f97316';
    weapons.push(
      createWeaponInstance(
        {
          kind: 'rigid',
          style: 'sword',
          length: 92,
          segments: 1,
          headRadius: 17,
          mass: 1.05,
          damageScale: 0.9,
          knockbackScale: 0.95,
          overchargeSpeed: 480,
          hasFireGem: false,
        },
        spawnX,
        spawnY,
        Math.PI
      )
    );
  } else if (kind === 'hammerer') {
    name = 'Молотобоец';
    radius = 27;
    maxHp = Math.round(115 * roundScale);
    hullColor = '#534741';
    trimColor = '#8f7d70';
    glassColor = '#ef4444';
    weapons.push(
      createWeaponInstance(
        {
          kind: 'chain',
          style: 'iron-flail',
          length: 122,
          segments: 7,
          headRadius: 20,
          mass: 1.45,
          damageScale: 1.05,
          knockbackScale: 1.3,
          overchargeSpeed: 520,
          hasFireGem: false,
        },
        spawnX,
        spawnY,
        Math.PI * 0.5
      )
    );
  } else if (kind === 'lancer') {
    name = 'Щитоносец-копейщик';
    radius = 25;
    maxHp = Math.round(110 * roundScale);
    hullColor = '#4a5449';
    trimColor = '#8d9b87';
    glassColor = '#eab308';
    hasShield = true;
    weapons.push(
      createWeaponInstance(
        {
          kind: 'rigid',
          style: 'lance',
          length: 106,
          segments: 1,
          headRadius: 16,
          mass: 1.2,
          damageScale: 1.0,
          knockbackScale: 1.2,
          overchargeSpeed: 500,
          hasFireGem: false,
        },
        spawnX,
        spawnY,
        Math.PI
      )
    );
  } else {
    // Champion of the Arena: dual-weapon heavy brass dreadnought
    name = 'Чемпион Арены';
    radius = 33;
    maxHp = Math.round(235 * roundScale);
    hullColor = '#8c4c23';
    trimColor = '#e4aa4f';
    glassColor = '#ff3b1f';
    weapons.push(
      createWeaponInstance(
        {
          kind: 'chain',
          style: 'champ-mace',
          length: 138,
          segments: 8,
          headRadius: 22,
          mass: 1.65,
          damageScale: 1.2,
          knockbackScale: 1.4,
          overchargeSpeed: 540,
          hasFireGem: true,
        },
        spawnX,
        spawnY,
        Math.PI * 0.65
      ),
      createWeaponInstance(
        {
          kind: 'rigid',
          style: 'champ-cleaver',
          length: 98,
          segments: 1,
          headRadius: 20,
          mass: 1.3,
          damageScale: 1.05,
          knockbackScale: 1.15,
          overchargeSpeed: 490,
          hasFireGem: false,
        },
        spawnX,
        spawnY,
        -Math.PI * 0.5
      )
    );
  }

  return {
    id,
    isPlayer: false,
    kind,
    name,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    prevVx: 0,
    prevVy: 0,
    radius,
    hp: maxHp,
    maxHp,
    facing: Math.PI,
    tilt: 0,
    rotorPhase: Math.random() * 6,
    weapons,
    hasShield,
    shieldAngle: Math.PI,
    hitFlash: 0,
    invulnTimer: 0.4,
    stunTimer: 0,
    gearCooldown: 0,
    smokeTimer: 0,
    sparkTimer: 0,
    dying: false,
    crashed: false,
    deathSpin: 0,
    deathAngle: 0,
    aiTimer: 0.4 + Math.random() * 0.6,
    aiOrbitDir: Math.random() < 0.5 ? 1 : -1,
    aiDashCd: 1.4 + Math.random() * 1.4,
    aiStrafePhase: Math.random() * Math.PI * 2,
    hullColor,
    trimColor,
    glassColor,
  };
}

function getRoundRoster(r: number): EnemyKind[] {
  if (r === 1) return ['swordsman'];
  if (r === 2) return ['hammerer', 'swordsman'];
  if (r === 3) return ['lancer', 'hammerer'];
  if (r === 4) return ['champion', 'swordsman'];
  const roster: EnemyKind[] = ['champion'];
  const extras = Math.min(3, 1 + Math.floor((r - 3) / 2));
  const pool: EnemyKind[] = ['swordsman', 'hammerer', 'lancer'];
  for (let i = 0; i < extras; i++) {
    roster.push(pool[(r + i) % pool.length]);
  }
  return roster;
}

function startRound(r: number): void {
  round = r;
  enemies = [];
  clashCooldowns.clear();
  roundClearDelay = 0;

  // Position player on left side of arena
  player.x = bounds.left + (bounds.right - bounds.left) * 0.24;
  player.y = (bounds.top + bounds.bottom) * 0.5;
  player.vx = 0;
  player.vy = 0;
  player.prevVx = 0;
  player.prevVy = 0;
  player.invulnTimer = 0.7;
  player.stunTimer = 0;
  rebuildPlayerWeapon();

  if (!pointer.active) {
    pointer.x = player.x + 80;
    pointer.y = player.y;
  }

  const roster = getRoundRoster(r);
  const scale = 1 + Math.max(0, r - 1) * 0.11;
  const arenaH = bounds.bottom - bounds.top;

  roster.forEach((kind, idx) => {
    const t = roster.length === 1 ? 0.5 : 0.24 + (idx / (roster.length - 1)) * 0.52;
    const sx = bounds.right - (bounds.right - bounds.left) * (0.2 + (idx % 2) * 0.08);
    const sy = bounds.top + arenaH * t;
    enemies.push(spawnEnemy(kind, sx, sy, scale));
  });

  const banner =
    r === 4
      ? 'РАУНД 4 · ЧЕМПИОН АРЕНЫ!'
      : `РАУНД ${r} · К БОЮ!`;
  spawnText((bounds.left + bounds.right) * 0.5, bounds.top + 82, banner, '#fde68a', 26, 1.5);
  updateHud();
}

function startNewRun(): void {
  audio.unlock();
  gems.fire = 0;
  gems.storm = 0;
  gems.gravity = 0;
  gems.armor = 0;
  gems.dash = 0;
  totalKills = 0;
  totalClashes = 0;
  totalGearKills = 0;
  sparks = [];
  smoke = [];
  shockwaves = [];
  texts = [];
  debris = [];
  arcs = [];
  dashCooldown = 0;
  dashActiveTimer = 0;
  hintTimer = 8;
  controlsHint.classList.remove('hidden');

  saveData.weapon = selectedWeapon;
  sdk.save(SAVE_KEY, saveData);

  player = createPlayer();
  phase = 'playing';
  setOverlay(null);
  startRound(1);
}

function setOverlay(which: 'start' | 'forge' | 'gameover' | null): void {
  startOverlay.classList.toggle('visible', which === 'start');
  forgeOverlay.classList.toggle('visible', which === 'forge');
  gameoverOverlay.classList.toggle('visible', which === 'gameover');
  document.body.classList.toggle('modal-open', which !== null);
}

function openForge(): void {
  phase = 'forge';
  forgeRepairUsed = false;
  audio.roundWin();

  if (round + 1 > saveData.bestRound) {
    saveData.bestRound = round + 1;
  }
  if (totalKills > saveData.bestKills) {
    saveData.bestKills = totalKills;
  }
  sdk.save(SAVE_KEY, saveData);

  forgeBadge.textContent = `Раунд ${round} пройден!`;
  forgeStats.textContent = `Побеждено: ${totalKills} · Скрежетов: ${totalClashes} · В шестерни: ${totalGearKills} · HP: ${Math.ceil(player.hp)}/${player.maxHp}`;

  btnRewardedRepair.disabled = false;
  btnRewardedRepair.textContent = '🔧 Полный ремонт корпуса (+50 HP, Rewarded)';

  renderForgeWeaponTabs();
  renderForgeGemCards();
  setOverlay('forge');
}

function renderStartWeapons(): void {
  startWeaponsEl.innerHTML = '';
  const ids: WeaponId[] = ['hammer', 'axe', 'flail'];
  for (const id of ids) {
    const spec = PLAYER_WEAPONS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `weapon-card${selectedWeapon === id ? ' selected' : ''}`;
    btn.innerHTML = `
      <div class="weapon-top">
        <span class="weapon-icon">${spec.icon}</span>
        <span class="weapon-tag">${spec.tag}</span>
      </div>
      <div class="weapon-name">${spec.name}</div>
      <div class="weapon-desc">${spec.desc}</div>
    `;
    btn.addEventListener('click', () => {
      selectedWeapon = id;
      audio.unlock();
      audio.upgrade();
      renderStartWeapons();
    });
    startWeaponsEl.appendChild(btn);
  }
}

function renderForgeWeaponTabs(): void {
  forgeWeaponsEl.innerHTML = '';
  const ids: WeaponId[] = ['hammer', 'axe', 'flail'];
  for (const id of ids) {
    const spec = PLAYER_WEAPONS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `weapon-tab${selectedWeapon === id ? ' selected' : ''}`;
    btn.innerHTML = `<span>${spec.icon}</span> <span>${spec.shortName}</span>`;
    btn.addEventListener('click', () => {
      selectedWeapon = id;
      saveData.weapon = id;
      sdk.save(SAVE_KEY, saveData);
      rebuildPlayerWeapon();
      audio.upgrade();
      renderForgeWeaponTabs();
    });
    forgeWeaponsEl.appendChild(btn);
  }
}

function renderForgeGemCards(): void {
  forgeGridEl.innerHTML = '';
  // Pick 3 distinct upgrades from FORGE_GEMS
  const shuffled = [...FORGE_GEMS].sort(() => Math.random() - 0.5).slice(0, 3);
  for (const spec of shuffled) {
    const curLvl = gems[spec.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'draft-card';
    btn.innerHTML = `
      <div class="draft-icon">${spec.icon}</div>
      <div class="draft-name">${spec.name}</div>
      <div class="draft-lvl">Уровень ${curLvl} → ${curLvl + 1}</div>
      <div class="draft-desc">${spec.desc}</div>
    `;
    btn.addEventListener('click', () => {
      gems[spec.id] += 1;
      if (spec.id === 'armor') {
        player.maxHp += 30;
        player.hp = Math.min(player.maxHp, player.hp + 35);
      } else {
        // Modest between-round pit-stop patch
        player.hp = Math.min(player.maxHp, player.hp + 18);
      }
      audio.upgrade();
      phase = 'playing';
      setOverlay(null);
      startRound(round + 1);
    });
    forgeGridEl.appendChild(btn);
  }
}

function triggerGameOver(): void {
  phase = 'gameover';
  audio.gameOver();
  if (round > saveData.bestRound) saveData.bestRound = round;
  if (totalKills > saveData.bestKills) saveData.bestKills = totalKills;
  sdk.save(SAVE_KEY, saveData);

  gameoverSummary.textContent = `Достигнут раунд ${round} · Побеждено дуэлянтов: ${totalKills} · Скрежетов оружия: ${totalClashes} · Вбито в шестерни: ${totalGearKills} · Лучший раунд: ${saveData.bestRound}`;
  setOverlay('gameover');
}

// --- Particle & VFX helpers ---

function spawnSparks(
  x: number,
  y: number,
  count: number,
  colors: string[],
  speedMin = 120,
  speedMax = 460,
  size = 2.6,
  lifeMax = 0.45
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const life = 0.16 + Math.random() * lifeMax;
    sparks.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life,
      maxLife: life,
      size: size * (0.7 + Math.random() * 0.7),
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity: 420,
    });
  }
}

function spawnSmoke(x: number, y: number, dark: boolean, count = 1): void {
  for (let i = 0; i < count; i++) {
    const life = 0.45 + Math.random() * 0.45;
    smoke.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 32,
      vy: -36 - Math.random() * 34,
      radius: dark ? 6 + Math.random() * 5 : 4 + Math.random() * 4,
      grow: dark ? 18 : 13,
      life,
      maxLife: life,
      dark,
    });
  }
}

function spawnShockwave(
  x: number,
  y: number,
  maxRadius: number,
  color: string,
  lineWidth = 6,
  duration = 0.34
): void {
  shockwaves.push({
    x,
    y,
    radius: 10,
    maxRadius,
    life: duration,
    maxLife: duration,
    color,
    lineWidth,
  });
}

function spawnText(
  x: number,
  y: number,
  text: string,
  color: string,
  size = 18,
  duration = 0.85
): void {
  texts.push({
    x,
    y,
    vy: -48,
    text,
    color,
    size,
    life: duration,
    maxLife: duration,
  });
}

function spawnDebris(x: number, y: number, count: number): void {
  const colors = ['#c48a41', '#5a4332', '#33261e', '#e2b568', '#7c6b5e'];
  for (let i = 0; i < count; i++) {
    const a = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
    const spd = 120 + Math.random() * 290;
    const life = 0.9 + Math.random() * 0.8;
    debris.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 60,
      angle: Math.random() * Math.PI * 2,
      angVel: (Math.random() - 0.5) * 14,
      w: 5 + Math.random() * 8,
      h: 4 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      life,
      maxLife: life,
    });
  }
}

function spawnLightningArc(x0: number, y0: number, x1: number, y1: number): void {
  const pts = [{ x: x0, y: y0 }];
  const steps = 6;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const jx = (Math.random() - 0.5) * 28;
    const jy = (Math.random() - 0.5) * 28;
    pts.push({
      x: x0 + (x1 - x0) * t + jx,
      y: y0 + (y1 - y0) * t + jy,
    });
  }
  pts.push({ x: x1, y: y1 });
  arcs.push({ points: pts, life: 0.24, maxLife: 0.24 });
}

// --- Dash-Whip ---

function triggerPlayerDash(): void {
  if (phase !== 'playing' || player.dying || dashCooldown > 0) return;
  audio.unlock();
  audio.dash();

  const dx = pointer.x - player.x;
  const dy = pointer.y - player.y;
  const dist = Math.hypot(dx, dy);
  let nx = Math.cos(player.facing);
  let ny = Math.sin(player.facing);
  if (dist > 10) {
    nx = dx / dist;
    ny = dy / dist;
  }

  const dashPower = 720 + gems.dash * 115;
  player.vx = nx * dashPower;
  player.vy = ny * dashPower;
  dashActiveTimer = 0.2;
  dashCooldown = Math.max(0.55, 1.35 - gems.dash * 0.16);

  // Give the weapon a crisp whip kick!
  for (const wp of player.weapons) {
    applyWeaponImpulse(player, wp, nx * (360 + gems.dash * 70), ny * (360 + gems.dash * 70));
  }

  spawnSmoke(player.x - nx * 16, player.y - ny * 16, false, 4);
  spawnSparks(player.x - nx * 18, player.y - ny * 18, 10, ['#fde047', '#fb923c', '#fff7ed'], 90, 260, 2.5, 0.3);
  shakeMag = Math.max(shakeMag, 4.5);
}

// --- Damage & Elemental Effects ---

function damageFlyer(
  target: Flyer,
  amount: number,
  impulseX: number,
  impulseY: number,
  sourceLabel?: string,
  textColor = '#fde68a',
  bypassInvuln = false
): void {
  if (target.dying) return;
  if (target.invulnTimer > 0 && !bypassInvuln && sourceLabel !== 'В ШЕСТЕРНИ!') return;

  let dmg = amount;
  if (target.isPlayer) {
    dmg *= Math.max(0.55, 1 - gems.armor * 0.1);
  }
  dmg = Math.max(1, Math.round(dmg));

  target.hp -= dmg;
  target.hitFlash = 0.16;
  target.invulnTimer = target.isPlayer ? 0.34 : 0.16;
  target.vx = Math.max(-950, Math.min(950, target.vx + impulseX));
  target.vy = Math.max(-950, Math.min(950, target.vy + impulseY));

  spawnText(
    target.x,
    target.y - target.radius - 10,
    sourceLabel ? `${sourceLabel} -${dmg}` : `-${dmg}`,
    textColor,
    sourceLabel ? 19 : 16,
    0.8
  );

  if (target.hp <= 0) {
    target.hp = 0;
    if (target.isPlayer) {
      target.dying = true;
      target.deathSpin = (Math.random() < 0.5 ? -1 : 1) * 7.5;
      spawnSparks(target.x, target.y, 26, ['#fde047', '#fb923c', '#ffffff'], 120, 420, 3.2, 0.6);
      spawnSmoke(target.x, target.y, true, 6);
      triggerGameOver();
    } else {
      // Begin Hammerfight spiral-down crash!
      target.dying = true;
      target.deathSpin = (Math.random() < 0.5 ? -1 : 1) * (6.5 + Math.random() * 4);
      target.vy = Math.min(target.vy, -90);
      totalKills += 1;
      if (sourceLabel === 'В ШЕСТЕРНИ!') {
        totalGearKills += 1;
      }
      spawnSparks(target.x, target.y, 28, ['#fef08a', '#fb923c', '#38bdf8', '#ffffff'], 140, 460, 3, 0.55);
      spawnSmoke(target.x, target.y, true, 5);
      spawnText(target.x, target.y - target.radius - 28, 'СБИТ!', '#fde047', 22, 1.0);
      hitstop = Math.max(hitstop, 0.045);
      shakeMag = Math.max(shakeMag, 9);
    }
  }
}

function triggerFireGemBurst(x: number, y: number, attacker: Flyer, powerLvl: number): void {
  audio.fireBurst();
  const radius = 115 + powerLvl * 24;
  const burstDmg = 18 + powerLvl * 11;

  spawnShockwave(x, y, radius, '#ff7b29', 9, 0.36);
  spawnSparks(x, y, 26, ['#fff7cc', '#fde047', '#fb923c', '#ef4444'], 160, 480, 3.4, 0.45);
  spawnSmoke(x, y, true, 3);
  if (attacker.isPlayer) {
    spawnText(x, y - 34, 'ОГНЕННЫЙ УДАР!', '#fb923c', 18, 0.85);
  }
  shakeMag = Math.max(shakeMag, 8.5);

  const targets = attacker.isPlayer ? enemies : [player];
  for (const t of targets) {
    if (t.dying) continue;
    const dx = t.x - x;
    const dy = t.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist < radius + t.radius) {
      const nx = dist > 1 ? dx / dist : 1;
      const ny = dist > 1 ? dy / dist : 0;
      const falloff = 1 - dist / (radius + t.radius + 20);
      damageFlyer(t, burstDmg * Math.max(0.45, falloff), nx * 360, ny * 360, undefined, '#fb923c', true);
    }
  }
}

function triggerStormGemArc(originEnemy: Flyer): void {
  if (gems.storm <= 0) return;
  let nearest: Flyer | null = null;
  let bestDist = 260 + gems.storm * 45;

  for (const e of enemies) {
    if (e.dying || e.id === originEnemy.id) continue;
    const d = Math.hypot(e.x - originEnemy.x, e.y - originEnemy.y);
    if (d < bestDist) {
      bestDist = d;
      nearest = e;
    }
  }

  audio.lightning();
  const dmg = 14 + gems.storm * 9;
  if (nearest) {
    spawnLightningArc(originEnemy.x, originEnemy.y, nearest.x, nearest.y);
    nearest.stunTimer = Math.max(nearest.stunTimer, 0.55);
    damageFlyer(nearest, dmg, 0, 0, 'МОЛНИЯ!', '#7dd3fc', true);
    spawnSparks(nearest.x, nearest.y, 12, ['#e0f2fe', '#38bdf8', '#ffffff'], 90, 280, 2.4, 0.3);
  } else {
    // Self-arc stun on primary target if 1v1
    spawnLightningArc(player.weapons[0].x, player.weapons[0].y, originEnemy.x, originEnemy.y);
    originEnemy.stunTimer = Math.max(originEnemy.stunTimer, 0.45);
    spawnText(originEnemy.x, originEnemy.y - 42, 'РАЗРЯД!', '#7dd3fc', 16, 0.7);
  }
}

// --- Physics & AI Update ---

function updatePlayer(dt: number): void {
  if (player.dying) return;

  dashCooldown = Math.max(0, dashCooldown - dt);
  dashActiveTimer = Math.max(0, dashActiveTimer - dt);

  const dx = pointer.x - player.x;
  const dy = pointer.y - player.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 4) {
    player.facing = Math.atan2(dy, dx);
  }

  // Snappy spring-thruster control toward pointer
  const maxSpeed = dashActiveTimer > 0 ? 840 : 560;
  const accel = dashActiveTimer > 0 ? 11 : 14.5;
  const targetVx = Math.max(-maxSpeed, Math.min(maxSpeed, dx * 6.4));
  const targetVy = Math.max(-maxSpeed, Math.min(maxSpeed, dy * 6.4));

  player.prevVx = player.vx;
  player.prevVy = player.vy;

  const blend = Math.min(1, accel * dt);
  player.vx += (targetVx - player.vx) * blend;
  player.vy += (targetVy - player.vy) * blend;

  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.tilt = Math.max(-0.34, Math.min(0.34, player.vx * 0.00058));
  player.rotorPhase += dt * 36;

  constrainFlyerToArena(player);
  emitFlyerEffects(player, dt);

  for (const wp of player.weapons) {
    stepWeaponPhysics(player, wp, dt, bounds, pillars);
  }
}

function updateEnemies(dt: number): void {
  for (const e of enemies) {
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.invulnTimer = Math.max(0, e.invulnTimer - dt);
    e.stunTimer = Math.max(0, e.stunTimer - dt);
    e.gearCooldown = Math.max(0, e.gearCooldown - dt);

    if (e.dying) {
      if (!e.crashed) {
        // Lose thrust, spiral down, smash into the stone arena floor!
        e.vy += 680 * dt;
        e.vx *= Math.pow(0.65, dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        // Keep dying flyer inside left/right/top walls so it never flies off-screen
        const pad = e.radius;
        if (e.x < bounds.left + pad) {
          e.x = bounds.left + pad;
          e.vx = Math.abs(e.vx) * 0.5;
        } else if (e.x > bounds.right - pad) {
          e.x = bounds.right - pad;
          e.vx = -Math.abs(e.vx) * 0.5;
        }
        if (e.y < bounds.top + pad) {
          e.y = bounds.top + pad;
          e.vy = Math.abs(e.vy) * 0.4;
        }
        e.deathAngle += e.deathSpin * dt;
        e.rotorPhase += dt * 8;

        // Keep attached weapons moving with the falling flyer (no frozen stretched shafts!)
        for (const wp of e.weapons) {
          stepWeaponPhysics(e, wp, dt, bounds, pillars);
        }

        e.smokeTimer -= dt;
        if (e.smokeTimer <= 0) {
          e.smokeTimer = 0.045;
          spawnSmoke(e.x, e.y, true, 1);
          spawnSparks(e.x, e.y, 2, ['#fb923c', '#38bdf8', '#fde047'], 50, 170, 2.2, 0.25);
        }

        if (e.y >= bounds.bottom - e.radius * 0.6) {
          e.y = bounds.bottom - e.radius * 0.6;
          e.crashed = true;
          audio.crash();
          spawnDebris(e.x, bounds.bottom - 6, e.kind === 'champion' ? 24 : 14);
          spawnSparks(e.x, bounds.bottom - 4, 24, ['#fde047', '#fb923c', '#ffffff'], 110, 380, 3, 0.45);
          spawnSmoke(e.x, bounds.bottom - 6, true, 6);
          spawnShockwave(e.x, bounds.bottom - 6, e.kind === 'champion' ? 110 : 72, '#d99b52', 6, 0.35);
          shakeMag = Math.max(shakeMag, e.kind === 'champion' ? 12 : 7.5);
        }
      }
      continue;
    }

    e.rotorPhase += dt * (e.stunTimer > 0 ? 14 : 30);

    const toPx = player.x - e.x;
    const toPy = player.y - e.y;
    const dist = Math.hypot(toPx, toPy) || 1;
    const nx = toPx / dist;
    const ny = toPy / dist;
    e.facing = Math.atan2(toPy, toPx);

    if (e.hasShield) {
      // Smoothly turn front buckler toward player
      let diff = e.facing - e.shieldAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.shieldAngle += diff * Math.min(1, dt * 6.5);
    }

    e.aiTimer -= dt;
    e.aiDashCd -= dt;
    e.aiStrafePhase += dt * 2.4;

    if (e.aiTimer <= 0) {
      e.aiTimer = 1.4 + Math.random() * 1.4;
      if (Math.random() < 0.45) e.aiOrbitDir *= -1;
    }

    let desiredVx = 0;
    let desiredVy = 0;

    if (e.stunTimer > 0) {
      desiredVx = e.vx * 0.85;
      desiredVy = e.vy * 0.85;
    } else if (e.kind === 'swordsman') {
      // Agile circular duelist that whips its rigid blade
      const idealDist = 135;
      const radial = dist > idealDist ? 240 : -150;
      const orbit = 285 * e.aiOrbitDir;
      desiredVx = nx * radial - ny * orbit;
      desiredVy = ny * radial + nx * orbit + Math.sin(e.aiStrafePhase) * 85;
      if (e.aiDashCd <= 0 && dist < 290) {
        e.aiDashCd = 2.4 + Math.random() * 1.1;
        e.vx += nx * 360 - ny * 180 * e.aiOrbitDir;
        e.vy += ny * 360 + nx * 180 * e.aiOrbitDir;
      }
    } else if (e.kind === 'hammerer') {
      // Heavy circular swing momentum for its iron flail
      const idealDist = 175;
      const radial = dist > idealDist ? 200 : -110;
      const orbit = 230 * e.aiOrbitDir;
      desiredVx = nx * radial - ny * orbit + Math.cos(e.aiStrafePhase * 1.4) * 110;
      desiredVy = ny * radial + nx * orbit + Math.sin(e.aiStrafePhase * 1.4) * 110;
    } else if (e.kind === 'lancer') {
      // Faces player with iron buckler and executes periodic lance thrusts
      const idealDist = 190;
      const radial = dist > idealDist ? 210 : -80;
      const orbit = 130 * e.aiOrbitDir;
      desiredVx = nx * radial - ny * orbit;
      desiredVy = ny * radial + nx * orbit;
      if (e.aiDashCd <= 0 && dist < 340) {
        e.aiDashCd = 2.6 + Math.random() * 0.9;
        e.vx = nx * 520;
        e.vy = ny * 520;
        spawnSmoke(e.x - nx * 18, e.y - ny * 18, false, 3);
      }
    } else {
      // Champion: relentless swirling dreadnought
      const idealDist = 155;
      const radial = dist > idealDist ? 235 : -90;
      const orbit = 265 * e.aiOrbitDir;
      desiredVx = nx * radial - ny * orbit + Math.cos(e.aiStrafePhase * 1.6) * 95;
      desiredVy = ny * radial + nx * orbit + Math.sin(e.aiStrafePhase * 1.6) * 95;
      if (e.aiDashCd <= 0 && dist < 330) {
        e.aiDashCd = 2.2 + Math.random() * 0.9;
        e.vx += nx * 420;
        e.vy += ny * 420;
        spawnSmoke(e.x, e.y, false, 4);
      }
    }

    // Softly avoid flying straight into wall-gears & stone pillars on their own
    for (const g of gears) {
      const gx = e.x - g.x;
      const gy = e.y - g.y;
      const gd = Math.hypot(gx, gy);
      if (gd < g.radius + 95 && gd > 1) {
        desiredVx += (gx / gd) * 260;
        desiredVy += (gy / gd) * 260;
      }
    }
    for (const p of pillars) {
      const px = e.x - p.x;
      const py = e.y - p.y;
      const pd = Math.hypot(px, py);
      if (pd < p.radius + e.radius + 58 && pd > 1) {
        desiredVx += (px / pd) * 240;
        desiredVy += (py / pd) * 240;
      }
    }

    // Separation between enemies
    for (const other of enemies) {
      if (other.id === e.id || other.dying) continue;
      const ox = e.x - other.x;
      const oy = e.y - other.y;
      const od = Math.hypot(ox, oy);
      const minSep = e.radius + other.radius + 45;
      if (od > 1 && od < minSep) {
        desiredVx += (ox / od) * 180;
        desiredVy += (oy / od) * 180;
      }
    }

    e.prevVx = e.vx;
    e.prevVy = e.vy;
    const aiAccel = e.kind === 'champion' ? 4.8 : 4.2;
    e.vx += (desiredVx - e.vx) * Math.min(1, aiAccel * dt);
    e.vy += (desiredVy - e.vy) * Math.min(1, aiAccel * dt);

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.tilt = Math.max(-0.32, Math.min(0.32, e.vx * 0.0006));

    constrainFlyerToArena(e);
    emitFlyerEffects(e, dt);

    for (const wp of e.weapons) {
      stepWeaponPhysics(e, wp, dt, bounds, pillars);
    }
  }

  // Remove crashed enemies once they've finished smashing into the floor
  enemies = enemies.filter((e) => !e.crashed);
}

function constrainFlyerToArena(f: Flyer): void {
  const pad = f.radius + 2;
  if (f.x < bounds.left + pad) {
    f.x = bounds.left + pad;
    f.vx = Math.abs(f.vx) * 0.5;
  } else if (f.x > bounds.right - pad) {
    f.x = bounds.right - pad;
    f.vx = -Math.abs(f.vx) * 0.5;
  }
  if (f.y < bounds.top + pad) {
    f.y = bounds.top + pad;
    f.vy = Math.abs(f.vy) * 0.5;
  } else if (f.y > bounds.bottom - pad) {
    f.y = bounds.bottom - pad;
    f.vy = -Math.abs(f.vy) * 0.5;
  }

  // Solid stone pillars
  for (const p of pillars) {
    const dx = f.x - p.x;
    const dy = f.y - p.y;
    const minDist = f.radius + p.radius;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      f.x = p.x + nx * minDist;
      f.y = p.y + ny * minDist;
      const dot = f.vx * nx + f.vy * ny;
      if (dot < 0) {
        f.vx -= 1.65 * dot * nx;
        f.vy -= 1.65 * dot * ny;
        if (Math.abs(dot) > 160) {
          p.hitFlash = 0.18;
          audio.stoneBump();
          spawnSmoke(p.x + nx * p.radius, p.y + ny * p.radius, false, 2);
        }
      }
    }
  }
}

function emitFlyerEffects(f: Flyer, dt: number): void {
  // Normal thruster smoke puff
  f.smokeTimer -= dt;
  const damaged = f.hp / f.maxHp < 0.5;
  if (f.smokeTimer <= 0) {
    f.smokeTimer = damaged ? 0.075 : 0.18;
    spawnSmoke(f.x, f.y + f.radius * 0.72, damaged, 1);
  }

  // Below 50% HP: blue-orange electrical sparks!
  if (damaged) {
    f.sparkTimer -= dt;
    if (f.sparkTimer <= 0) {
      f.sparkTimer = 0.14 + Math.random() * 0.18;
      spawnSparks(
        f.x + (Math.random() - 0.5) * f.radius,
        f.y + (Math.random() - 0.5) * f.radius,
        4,
        ['#38bdf8', '#fb923c', '#fde047'],
        60,
        180,
        2.1,
        0.26
      );
    }
  }
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

// --- Combat Collisions (Clashes, Hits, Hulls, Wall-Gears) ---

function resolveCombatCollisions(dt: number): void {
  // Decay clash pair cooldowns
  for (const [key, val] of clashCooldowns.entries()) {
    if (val - dt <= 0) clashCooldowns.delete(key);
    else clashCooldowns.set(key, val - dt);
  }

  // 0. SOLID FLYER-VS-FLYER HULL COLLISIONS (no phasing through each other!)
  const living: Flyer[] = [];
  if (!player.dying) living.push(player);
  for (const e of enemies) {
    if (!e.dying) living.push(e);
  }
  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const a = living[i];
      const b = living[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const minDist = a.radius + b.radius;
      if (dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const jImp = -0.85 * vn;
          a.vx -= nx * jImp;
          a.vy -= ny * jImp;
          b.vx += nx * jImp;
          b.vy += ny * jImp;
          if (Math.abs(vn) > 170) {
            audio.stoneBump();
            spawnSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 6, ['#fde68a', '#fb923c'], 80, 200, 2, 0.22);
          }
        }
      }
    }
  }

  // 1. WEAPON-VS-WEAPON CLASH!
  for (let pi = 0; pi < player.weapons.length; pi++) {
    const pw = player.weapons[pi];
    for (const enemy of enemies) {
      if (enemy.dying) continue;
      for (let ei = 0; ei < enemy.weapons.length; ei++) {
        const ew = enemy.weapons[ei];
        const pairKey = `c_${pi}_${enemy.id}_${ei}`;
        if (clashCooldowns.has(pairKey)) continue;

        const dx = ew.x - pw.x;
        const dy = ew.y - pw.y;
        const minDist = pw.headRadius + ew.headRadius + 6;
        const dist = Math.hypot(dx, dy);

        if (dist < minDist) {
          clashCooldowns.set(pairKey, 0.22);
          totalClashes += 1;

          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          const mx = (pw.x + ew.x) * 0.5;
          const my = (pw.y + ew.y) * 0.5;

          const relSpeed = Math.hypot(pw.vx - ew.vx, pw.vy - ew.vy);
          const bounceMag = Math.max(380, Math.min(760, relSpeed * 0.72 + 260));

          // Bounce both weapons apart with real physics impulse!
          applyWeaponImpulse(player, pw, -nx * bounceMag * (ew.mass / pw.mass), -ny * bounceMag * (ew.mass / pw.mass));
          applyWeaponImpulse(enemy, ew, nx * bounceMag * (pw.mass / ew.mass), ny * bounceMag * (pw.mass / ew.mass));

          // Subtle recoil on flyers
          player.vx -= nx * 130;
          player.vy -= ny * 130;
          enemy.vx += nx * 175;
          enemy.vy += ny * 175;

          pw.clashFlash = 1;
          ew.clashFlash = 1;

          // 55ms hitstop, blinding white-gold spark fountain, loud metallic RING, "СКРЕЖЕТ!"
          hitstop = Math.max(hitstop, 0.055);
          clashFlashAlpha = 0.9;
          shakeMag = Math.max(shakeMag, 9.5);
          audio.clash();
          spawnSparks(mx, my, 30, ['#ffffff', '#fef9c3', '#fde047', '#fbbf24'], 180, 560, 3.2, 0.42);
          spawnShockwave(mx, my, 76, '#fef08a', 6, 0.24);
          spawnText(mx, my - 24, 'СКРЕЖЕТ!', '#fef08a', 22, 0.85);
        }
      }
    }
  }

  // 2. PLAYER WEAPON VS ENEMIES (swept head path to prevent high-speed tunneling!)
  for (const pw of player.weapons) {
    for (const enemy of enemies) {
      if (enemy.dying || enemy.invulnTimer > 0) continue;
      const sweptDist = distPointToSegment(enemy.x, enemy.y, pw.prevX, pw.prevY, pw.x, pw.y);
      const dx = enemy.x - pw.x;
      const dy = enemy.y - pw.y;
      const dist = Math.hypot(dx, dy);
      if (sweptDist < enemy.radius + pw.headRadius) {
        const relSpeed = Math.hypot(pw.vx - enemy.vx, pw.vy - enemy.vy);
        if (relSpeed < 125) continue;

        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const isOvercharge = pw.speed >= pw.overchargeSpeed;

        // Check Lancer's front iron buckler!
        if (enemy.hasShield) {
          const hitFromAngle = Math.atan2(pw.y - enemy.y, pw.x - enemy.x);
          let angDiff = hitFromAngle - enemy.shieldAngle;
          while (angDiff > Math.PI) angDiff -= Math.PI * 2;
          while (angDiff < -Math.PI) angDiff += Math.PI * 2;

          if (Math.abs(angDiff) < 0.82 && !isOvercharge) {
            // Blocked by buckler!
            audio.shieldBlock();
            applyWeaponImpulse(player, pw, -nx * 360, -ny * 360);
            enemy.vx += nx * 160;
            enemy.vy += ny * 160;
            enemy.invulnTimer = 0.2;
            spawnSparks(pw.x, pw.y, 16, ['#ffffff', '#e5e7eb', '#fde047'], 120, 360, 2.6, 0.3);
            spawnText(enemy.x, enemy.y - enemy.radius - 16, 'БЛОК!', '#e2e8f0', 17, 0.7);
            continue;
          }
        }

        const speedFactor = Math.min(2.3, relSpeed / 360);
        const baseDmg = (16 + speedFactor * 22) * pw.damageScale * (isOvercharge ? 1.32 : 1);
        const knock = Math.min(760, (260 + relSpeed * 0.55) * pw.knockbackScale * (isOvercharge ? 1.25 : 1));

        audio.heavyHit(0.75 + speedFactor * 0.45);
        damageFlyer(
          enemy,
          baseDmg,
          nx * knock,
          ny * knock,
          isOvercharge ? 'КРИТ!' : undefined,
          isOvercharge ? '#fde047' : '#fef3c7'
        );

        // Bounce weapon slightly
        applyWeaponImpulse(player, pw, -nx * 190, -ny * 190);
        spawnSparks(
          (pw.x + enemy.x) * 0.5,
          (pw.y + enemy.y) * 0.5,
          isOvercharge ? 22 : 12,
          ['#fef08a', '#fb923c', '#ffffff'],
          120,
          420,
          2.8,
          0.36
        );
        shakeMag = Math.max(shakeMag, isOvercharge ? 8 : 4.5);
        if (isOvercharge) {
          hitstop = Math.max(hitstop, 0.038);
          if (pw.hasFireGem) {
            const fireLvl = gems.fire + (selectedWeapon === 'flail' ? 1 : 0);
            triggerFireGemBurst(enemy.x, enemy.y, player, fireLvl);
          }
          if (gems.storm > 0) {
            triggerStormGemArc(enemy);
          }
        }
      }
    }
  }

  // 3. ENEMY WEAPONS VS PLAYER (swept head path!)
  if (!player.dying && player.invulnTimer <= 0) {
    for (const enemy of enemies) {
      if (enemy.dying) continue;
      for (const ew of enemy.weapons) {
        const sweptDist = distPointToSegment(player.x, player.y, ew.prevX, ew.prevY, ew.x, ew.y);
        const dx = player.x - ew.x;
        const dy = player.y - ew.y;
        const dist = Math.hypot(dx, dy);
        if (sweptDist < player.radius + ew.headRadius - 2) {
          const relSpeed = Math.hypot(ew.vx - player.vx, ew.vy - player.vy);
          if (relSpeed < 135) continue;

          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          const speedFactor = Math.min(1.9, relSpeed / 390);
          const dmg = (10 + speedFactor * 14) * ew.damageScale;
          const knock = Math.min(640, (220 + relSpeed * 0.42) * ew.knockbackScale);

          audio.heavyHit(0.75);
          damageFlyer(player, dmg, nx * knock, ny * knock, undefined, '#fca5a5');
          applyWeaponImpulse(enemy, ew, -nx * 220, -ny * 220);
          spawnSparks(
            (ew.x + player.x) * 0.5,
            (ew.y + player.y) * 0.5,
            14,
            ['#fca5a5', '#fbbf24', '#ffffff'],
            110,
            340,
            2.6,
            0.35
          );
          shakeMag = Math.max(shakeMag, 7);

          if (ew.hasFireGem && ew.speed >= ew.overchargeSpeed) {
            triggerFireGemBurst(player.x, player.y, enemy, 1);
          }
          break;
        }
      }
    }
  }

  // 4. LIVING ARENA HAZARD: SPINNING IRON WALL-GEARS!
  const allFlyers: Flyer[] = [player, ...enemies];
  for (const gear of gears) {
    gear.angle += gear.spinSpeed * dt;
    gear.heat = Math.max(0, gear.heat - dt * 1.6);

    for (const f of allFlyers) {
      if (f.dying || f.gearCooldown > 0) continue;
      const dx = f.x - gear.x;
      const dy = f.y - gear.y;
      const dist = Math.hypot(dx, dy);
      const hitR = gear.radius + f.radius + 4;
      if (dist < hitR) {
        const nx = dist > 0.001 ? dx / dist : gear.side === 'left' ? 1 : -1;
        const ny = dist > 0.001 ? dy / dist : 0;
        f.x = gear.x + nx * (hitR + 2);
        f.y = gear.y + ny * (hitR + 2);
        f.gearCooldown = 0.45;
        gear.heat = 1;

        audio.gearGrind();
        spawnSparks(
          gear.x + nx * gear.radius,
          gear.y + ny * gear.radius,
          28,
          ['#ffffff', '#fde047', '#fb923c', '#ef4444'],
          160,
          520,
          3.1,
          0.46
        );
        spawnShockwave(gear.x + nx * gear.radius, gear.y + ny * gear.radius, 68, '#fb923c', 5, 0.25);
        shakeMag = Math.max(shakeMag, 10);

        if (f.isPlayer) {
          damageFlyer(f, 14, nx * 380, ny * 260, 'ШЕСТЕРНЯ!', '#fca5a5');
        } else {
          hitstop = Math.max(hitstop, 0.04);
          damageFlyer(f, 44, nx * 460, ny * 280 - 90, 'В ШЕСТЕРНИ!', '#fb923c');
        }
      }
    }
  }
}

function updateParticles(dt: number): void {
  for (const p of pillars) {
    p.hitFlash = Math.max(0, p.hitFlash - dt * 3.5);
  }

  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.life -= dt;
    if (s.life <= 0) {
      sparks.splice(i, 1);
      continue;
    }
    s.vy += s.gravity * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }

  for (let i = smoke.length - 1; i >= 0; i--) {
    const s = smoke[i];
    s.life -= dt;
    if (s.life <= 0) {
      smoke.splice(i, 1);
      continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.radius += s.grow * dt;
  }

  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.life -= dt;
    if (sw.life <= 0) {
      shockwaves.splice(i, 1);
      continue;
    }
    const progress = 1 - sw.life / sw.maxLife;
    sw.radius = 12 + (sw.maxRadius - 12) * Math.pow(progress, 0.65);
  }

  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    t.life -= dt;
    if (t.life <= 0) {
      texts.splice(i, 1);
      continue;
    }
    t.y += t.vy * dt;
    t.vy *= Math.pow(0.45, dt);
  }

  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    if (d.life <= 0) {
      debris.splice(i, 1);
      continue;
    }
    d.vy += 680 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.angVel * dt;
    if (d.y > bounds.bottom - 3) {
      d.y = bounds.bottom - 3;
      d.vy *= -0.35;
      d.vx *= 0.72;
    }
  }

  for (let i = arcs.length - 1; i >= 0; i--) {
    arcs[i].life -= dt;
    if (arcs[i].life <= 0) arcs.splice(i, 1);
  }

  for (const m of dust) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    if (m.x > bounds.width + 10) m.x = -10;
    if (m.y < -10) m.y = bounds.height + 10;
    if (m.y > bounds.height + 10) m.y = -10;
  }
}

function updateHud(): void {
  const aliveEnemies = enemies.filter((e) => !e.dying).length;
  hudRound.textContent = `⚔️ Раунд ${round} · Врагов: ${aliveEnemies}`;

  const curHp = Math.max(0, Math.ceil(player.hp));
  hudHp.textContent = `🛡️ ${curHp}/${player.maxHp}`;
  hudHp.classList.toggle('low', player.hp / player.maxHp < 0.38);

  const wp = player.weapons[0];
  const mps = Math.round(wp.speed / 16);
  const hot = wp.speed >= wp.overchargeSpeed;
  hudSpeed.textContent = hot ? `🔥 УДАР! ${mps} м/с` : `⚒️ ${mps} м/с`;
  hudSpeed.classList.toggle('hot', hot);

  if (dashCooldown <= 0.02) {
    hudDash.textContent = '🔥 РЫВОК ГОТОВ';
  } else {
    hudDash.textContent = `⏳ РЫВОК ${dashCooldown.toFixed(1)}с`;
  }
}

// --- Main Loop ---

let lastTs = performance.now();

function loop(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;
  elapsed += rawDt;

  clashFlashAlpha = Math.max(0, clashFlashAlpha - rawDt * 3.8);
  shakeMag = Math.max(0, shakeMag - rawDt * 28);

  if (phase === 'playing') {
    if (hintTimer > 0) {
      hintTimer -= rawDt;
      if (hintTimer <= 0) controlsHint.classList.add('hidden');
    }

    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - rawDt);
      updateParticles(rawDt * 0.25);
    } else {
      player.hitFlash = Math.max(0, player.hitFlash - rawDt);
      player.invulnTimer = Math.max(0, player.invulnTimer - rawDt);
      player.gearCooldown = Math.max(0, player.gearCooldown - rawDt);

      updatePlayer(rawDt);
      updateEnemies(rawDt);
      resolveCombatCollisions(rawDt);
      // Enforce post-collision bounds & rigid-weapon attachment invariant before render
      constrainFlyerToArena(player);
      for (const wp of player.weapons) {
        if (wp.kind === 'rigid') {
          wp.x = player.x + Math.cos(wp.angle) * wp.length;
          wp.y = player.y + Math.sin(wp.angle) * wp.length;
        }
      }
      for (const e of enemies) {
        if (!e.dying) constrainFlyerToArena(e);
        for (const wp of e.weapons) {
          if (wp.kind === 'rigid') {
            wp.x = e.x + Math.cos(wp.angle) * wp.length;
            wp.y = e.y + Math.sin(wp.angle) * wp.length;
          }
        }
      }
      updateParticles(rawDt);

      // Check round clear (all enemies defeated and finished crashing)
      const aliveCount = enemies.filter((e) => !e.dying).length;
      if (aliveCount === 0 && !player.dying) {
        roundClearDelay += rawDt;
        if (roundClearDelay >= 0.85 && enemies.length === 0) {
          openForge();
        } else if (roundClearDelay >= 1.7) {
          openForge();
        }
      }
    }
    updateHud();
  } else {
    // Gentle atmospheric animation on Start / Forge / Game Over
    for (const g of gears) g.angle += g.spinSpeed * 0.45 * rawDt;
    if (player) {
      player.rotorPhase += rawDt * 22;
      for (const wp of player.weapons) {
        stepWeaponPhysics(player, wp, rawDt * 0.5, bounds, pillars);
      }
    }
    updateParticles(rawDt);
  }

  const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
  const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;

  renderArena(ctx, {
    time: elapsed,
    bounds,
    player,
    enemies,
    gears,
    pillars,
    sparks,
    smoke,
    shockwaves,
    texts,
    debris,
    arcs,
    dust,
    gems,
    pointer: {
      x: pointer.x,
      y: pointer.y,
      active: phase === 'playing' && pointer.active,
    },
    shakeX,
    shakeY,
    clashFlashAlpha,
  });

  requestAnimationFrame(loop);
}

// --- Input & UI Events ---

canvas.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
});

canvas.addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
  if (phase === 'playing') {
    triggerPlayerDash();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && phase === 'playing') {
    e.preventDefault();
    triggerPlayerDash();
  }
});

btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  btnMute.textContent = muted ? '🔇 Тихо' : '🔊 Звук';
});

btnStart.addEventListener('click', () => {
  startNewRun();
});

btnRestart.addEventListener('click', () => {
  startNewRun();
});

btnRewardedRepair.addEventListener('click', async () => {
  if (forgeRepairUsed || phase !== 'forge') return;
  btnRewardedRepair.disabled = true;
  const ok = await sdk.showRewardedAd('hammer-duel-repair');
  if (ok) {
    forgeRepairUsed = true;
    player.hp = Math.min(player.maxHp, player.hp + 50);
    audio.upgrade();
    forgeStats.textContent = `Побеждено: ${totalKills} · Скрежетов: ${totalClashes} · В шестерни: ${totalGearKills} · HP: ${Math.ceil(player.hp)}/${player.maxHp}`;
    btnRewardedRepair.textContent = '✅ Корпус отремонтирован (+50 HP)';
    updateHud();
  } else {
    btnRewardedRepair.disabled = false;
  }
});

window.addEventListener('resize', resizeCanvas);

// --- Boot ---
resizeCanvas();
player = createPlayer();
startBestEl.textContent =
  saveData.bestRound > 1
    ? `🏆 Лучший раунд: ${saveData.bestRound} · Рекорд побед: ${saveData.bestKills}`
    : '🏆 Первая дуэль на арене';
renderStartWeapons();
updateHud();
setOverlay('start');
requestAnimationFrame(loop);
