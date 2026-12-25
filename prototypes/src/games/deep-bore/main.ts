import '../../shared/common.css';
import { SynthAudio } from '../../shared/audio';
import { sdk } from '../../shared/sdk';
import {
  DEFAULT_SAVE,
  FloatingText,
  GRID_H,
  GRID_W,
  LAYERS,
  MAX_DIG_DEPTH,
  ORES,
  OreId,
  Particle,
  Pickup,
  SAVE_KEY,
  SURFACE_ROW,
  SaveData,
  TILE_SIZE,
  Tile,
  UPGRADE_SPECS,
  UpgradeKey,
  getBackpackCapacity,
  getBatteryCapacity,
  getDrillPower,
  getDroneRangeTiles,
  getEngineSpeed,
  getUpgradeCost,
} from './types';
import { generateMine, getLayerForRow } from './world';

const audio = new SynthAudio();

// DOM references
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const hudDepth = document.getElementById('hud-depth') as HTMLDivElement;
const hudBattery = document.getElementById('hud-battery') as HTMLDivElement;
const hudBag = document.getElementById('hud-bag') as HTMLDivElement;
const hudGold = document.getElementById('hud-gold') as HTMLDivElement;

const btnBase = document.getElementById('btn-base') as HTMLButtonElement;
const btnSurface = document.getElementById('btn-surface') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;

const toastBanner = document.getElementById('toast-banner') as HTMLDivElement;
const bottomHint = document.getElementById('bottom-hint') as HTMLDivElement;

const workshopModal = document.getElementById('workshop-modal') as HTMLDivElement;
const wsGold = document.getElementById('ws-gold') as HTMLSpanElement;
const wsRecord = document.getElementById('ws-record') as HTMLSpanElement;
const wsHaul = document.getElementById('ws-haul') as HTMLDivElement;
const upgradeList = document.getElementById('upgrade-list') as HTMLDivElement;
const btnCloseWorkshop = document.getElementById('btn-close-workshop') as HTMLButtonElement;
const btnResetMine = document.getElementById('btn-reset-mine') as HTMLButtonElement;

const emergencyModal = document.getElementById('emergency-modal') as HTMLDivElement;
const emergencyText = document.getElementById('emergency-text') as HTMLParagraphElement;
const btnAdCharge = document.getElementById('btn-ad-charge') as HTMLButtonElement;
const btnTow = document.getElementById('btn-tow') as HTMLButtonElement;

const victoryModal = document.getElementById('victory-modal') as HTMLDivElement;
const btnContinueDig = document.getElementById('btn-continue-dig') as HTMLButtonElement;

// Persistent state
const save: SaveData = sdk.load<SaveData>(SAVE_KEY, DEFAULT_SAVE);
save.upgrades = { ...DEFAULT_SAVE.upgrades, ...save.upgrades };

function persist(): void {
  sdk.save(SAVE_KEY, save);
}

// World & simulation state
let grid: Tile[][] = generateMine();
let pickups: Pickup[] = [];
let particles: Particle[] = [];
let floatingTexts: FloatingText[] = [];
let nextPickupId = 1;

const BASE_MIN_COL = 5;
const BASE_MAX_COL = 8;
const ROBOT_RADIUS = 17;

interface RobotState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  drillSpin: number;
  drilling: boolean;
  drillTargetCol: number;
  drillTargetRow: number;
  battery: number;
  cargo: OreId[];
  onSurface: boolean;
  wasOnBasePad: boolean;
  baseReopenCooldown: number;
}

const robot: RobotState = {
  x: (GRID_W / 2) * TILE_SIZE,
  y: SURFACE_ROW * TILE_SIZE + TILE_SIZE * 0.55,
  vx: 0,
  vy: 0,
  angle: Math.PI / 2,
  drillSpin: 0,
  drilling: false,
  drillTargetCol: -1,
  drillTargetRow: -1,
  battery: getBatteryCapacity(save.upgrades.battery),
  cargo: [],
  onSurface: true,
  wasOnBasePad: true,
  baseReopenCooldown: 1.5,
};

interface DroneState {
  x: number;
  y: number;
  angle: number;
  sonarTimer: number;
  sonarPulse: number;
}

const drone: DroneState = {
  x: robot.x - 36,
  y: robot.y - 26,
  angle: 0,
  sonarTimer: 1.8,
  sonarPulse: 0,
};

// Camera & viewport
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let zoom = 1;
let camX = robot.x;
let camY = robot.y + 40;
let shakeMag = 0;

// UI & transient state
let paused = false;
let emergencyOpen = false;
let surfaceGuideTimer = 0;
let lowBatteryWarnCooldown = 0;
let drillSoundCooldown = 0;
let bagFullToastCooldown = 0;
let toastTimer = 0;
let lastHaulSummary = '';
let timeElapsed = 0;

// Input state (Keyboard + Mouse/Touch)
const keys = new Set<string>();
let pointerDown = false;
let pointerScreenX = 0;
let pointerScreenY = 0;

function showToast(msg: string, duration = 2.6): void {
  toastBanner.textContent = msg;
  toastBanner.classList.add('visible');
  toastTimer = duration;
}

function addFloatingText(x: number, y: number, text: string, color: string): void {
  floatingTexts.push({
    x,
    y,
    vy: -42,
    text,
    color,
    life: 1.15,
    maxLife: 1.15,
  });
}

function spawnParticles(
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 110,
  gravity = 220
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (0.35 + Math.random() * 0.65) * speed;
    const life = 0.25 + Math.random() * 0.38;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 24,
      size: 2 + Math.random() * 3.5,
      color,
      life,
      maxLife: life,
      gravity,
    });
  }
}

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const worldWidthPx = GRID_W * TILE_SIZE;
  // Fit all 14 tiles nicely on narrow screens, cozy zoomed view on desktop
  if (viewW < worldWidthPx + 40) {
    zoom = Math.max(0.58, (viewW - 12) / worldWidthPx);
  } else {
    zoom = Math.min(1.18, Math.max(0.95, viewW / 980));
  }
}

function screenToWorld(sx: number, sy: number): { x: number; y: number } {
  return {
    x: (sx - viewW / 2) / zoom + camX,
    y: (sy - viewH / 2) / zoom + camY,
  };
}

function getCurrentDepthMeters(): number {
  const row = Math.floor(robot.y / TILE_SIZE);
  return Math.max(0, Math.min(MAX_DIG_DEPTH, row));
}

function isOnBasePad(): boolean {
  const col = robot.x / TILE_SIZE;
  const row = robot.y / TILE_SIZE;
  return row < 1.15 && col >= BASE_MIN_COL && col <= BASE_MAX_COL + 1;
}

function bankCargo(keepFraction = 1): { count: number; earned: number; lost: number } {
  if (robot.cargo.length === 0) return { count: 0, earned: 0, lost: 0 };

  const totalCount = robot.cargo.length;
  const keptCount = keepFraction >= 1 ? totalCount : Math.ceil(totalCount * keepFraction);
  const lostCount = totalCount - keptCount;

  // Keep the first keptCount items (or highest value? Keeping random/ordered half is fair)
  let earned = 0;
  for (let i = 0; i < keptCount; i++) {
    earned += ORES[robot.cargo[i]].value;
  }

  robot.cargo = [];
  save.gold += earned;
  persist();

  if (earned > 0) {
    audio.win();
    addFloatingText(robot.x, robot.y - 26, `+${earned} 💰`, '#fde047');
    spawnParticles(robot.x, robot.y - 10, '#fbbf24', 18, 130, 140);
  }

  return { count: keptCount, earned, lost: lostCount };
}

function renderWorkshop(): void {
  wsGold.textContent = `💰 ${save.gold}`;
  wsRecord.textContent = `🏆 Рекорд: ${save.maxDepth} м`;

  if (lastHaulSummary) {
    wsHaul.textContent = lastHaulSummary;
    wsHaul.classList.add('visible');
  } else {
    wsHaul.classList.remove('visible');
  }

  upgradeList.innerHTML = '';
  for (const spec of UPGRADE_SPECS) {
    const level = save.upgrades[spec.key];
    const isMax = level >= spec.maxLevel;
    const cost = getUpgradeCost(spec, level);
    const canBuy = !isMax && save.gold >= cost;

    const row = document.createElement('div');
    row.className = 'upgrade-row';

    const info = document.createElement('div');
    info.className = 'upgrade-info';

    const title = document.createElement('div');
    title.className = 'upgrade-title';
    title.innerHTML = `<span>${spec.icon} ${spec.name}</span><span class="upgrade-lvl">Ур. ${level}/${spec.maxLevel}</span>`;

    const desc = document.createElement('div');
    desc.className = 'upgrade-desc';
    desc.textContent = spec.describe(level);

    info.appendChild(title);
    info.appendChild(desc);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-buy';
    btn.disabled = !canBuy;
    btn.textContent = isMax ? 'МАКС' : `💰 ${cost}`;
    btn.addEventListener('click', () => buyUpgrade(spec.key));

    row.appendChild(info);
    row.appendChild(btn);
    upgradeList.appendChild(row);
  }
}

function buyUpgrade(key: UpgradeKey): void {
  const spec = UPGRADE_SPECS.find((s) => s.key === key);
  if (!spec) return;
  const level = save.upgrades[key];
  if (level >= spec.maxLevel) return;
  const cost = getUpgradeCost(spec, level);
  if (save.gold < cost) return;

  save.gold -= cost;
  save.upgrades[key] = level + 1;
  if (key === 'battery') {
    robot.battery = getBatteryCapacity(save.upgrades.battery);
  }
  persist();
  audio.upgrade();
  renderWorkshop();
  updateHud();
}

function openWorkshop(): void {
  if (emergencyOpen) return;
  paused = true;
  pointerDown = false;
  renderWorkshop();
  workshopModal.classList.add('visible');
}

function closeWorkshop(): void {
  workshopModal.classList.remove('visible');
  paused = false;
  robot.baseReopenCooldown = 2.0;
  lastHaulSummary = '';
}

function openEmergencyModal(): void {
  emergencyOpen = true;
  paused = true;
  pointerDown = false;
  audio.alert();

  const totalCargo = robot.cargo.length;
  const totalValue = robot.cargo.reduce((sum, id) => sum + ORES[id].value, 0);
  const lostCount = Math.floor(totalCargo * 0.5);
  const lostValue = Math.floor(totalValue * 0.5);

  if (totalCargo > 0) {
    emergencyText.textContent = `Робот обесточен на глубине ${getCurrentDepthMeters()} м! В рюкзаке ${totalCargo} руды (≈${totalValue} 💰). Аварийный буксир потеряет ~50% груза (${lostCount} шт / ≈${lostValue} 💰), либо включите аварийный заряд, чтобы выбраться своим ходом.`;
  } else {
    emergencyText.textContent = `Робот обесточен на глубине ${getCurrentDepthMeters()} м! Рюкзак пуст — можно вернуться буксиром на базу или получить +50% заряда прямо здесь.`;
  }

  emergencyModal.classList.add('visible');
}

function handleEmergencyTow(): void {
  emergencyModal.classList.remove('visible');
  emergencyOpen = false;
  paused = false;

  const result = bankCargo(0.5);
  robot.x = (GRID_W / 2) * TILE_SIZE;
  robot.y = SURFACE_ROW * TILE_SIZE + TILE_SIZE * 0.55;
  robot.vx = 0;
  robot.vy = 0;
  robot.battery = getBatteryCapacity(save.upgrades.battery);
  robot.onSurface = true;
  robot.baseReopenCooldown = 2.0;

  if (result.lost > 0) {
    lastHaulSummary = `🚁 Эвакуация: доставлено ${result.count} руды (+${result.earned} 💰), потеряно в пути ${result.lost} шт.`;
    showToast(`Эвакуация завершена: +${result.earned} 💰 (-${result.lost} руды)`, 3.2);
  } else if (result.earned > 0) {
    lastHaulSummary = `🚁 Эвакуация: доставлено +${result.earned} 💰.`;
    showToast(`Эвакуация завершена: +${result.earned} 💰`, 2.6);
  } else {
    showToast('Робот эвакуирован на базу и полностью заряжен!', 2.4);
  }
}

async function handleEmergencyAdCharge(): Promise<void> {
  btnAdCharge.disabled = true;
  const ok = await sdk.showRewardedAd('deep_bore_emergency_battery');
  btnAdCharge.disabled = false;

  if (ok) {
    emergencyModal.classList.remove('visible');
    emergencyOpen = false;
    paused = false;
    robot.battery = Math.round(getBatteryCapacity(save.upgrades.battery) * 0.5);
    surfaceGuideTimer = 6;
    audio.upgrade();
    spawnParticles(robot.x, robot.y, '#38bdf8', 22, 140, 60);
    addFloatingText(robot.x, robot.y - 24, '⚡ +50% заряда!', '#7dd3fc');
    showToast('Аварийный заряд активирован! Пора наверх!', 2.8);
  }
}

function resetMine(): void {
  grid = generateMine();
  pickups = [];
  particles = [];
  floatingTexts = [];
  robot.x = (GRID_W / 2) * TILE_SIZE;
  robot.y = SURFACE_ROW * TILE_SIZE + TILE_SIZE * 0.55;
  robot.vx = 0;
  robot.vy = 0;
  robot.battery = getBatteryCapacity(save.upgrades.battery);
  robot.cargo = [];
  closeWorkshop();
  audio.upgrade();
  showToast('Новая шахта сгенерирована! Вперёд за кристаллами!', 2.6);
}

// Steering vector from keyboard or pointer
function getControlVector(): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;

  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;

  if (dx !== 0 || dy !== 0) {
    const len = Math.hypot(dx, dy);
    return { dx: dx / len, dy: dy / len };
  }

  if (pointerDown) {
    const worldPt = screenToWorld(pointerScreenX, pointerScreenY);
    const vx = worldPt.x - robot.x;
    const vy = worldPt.y - robot.y;
    const dist = Math.hypot(vx, vy);
    if (dist > 14) {
      const strength = Math.min(1, (dist - 14) / 48);
      return { dx: (vx / dist) * strength, dy: (vy / dist) * strength };
    }
  }

  return { dx: 0, dy: 0 };
}

function isTileSolid(col: number, row: number): boolean {
  if (col < 0 || col >= GRID_W || row >= GRID_H) return true;
  if (row < 0) return false;
  return grid[row][col].solid;
}

function damageTile(col: number, row: number, dt: number): void {
  if (col < 0 || col >= GRID_W || row < 1 || row >= GRID_H) return;
  const tile = grid[row][col];
  if (!tile.solid) return;

  if (tile.indestructible) {
    if (drillSoundCooldown <= 0) {
      audio.hit(105);
      drillSoundCooldown = 0.24;
      spawnParticles(
        col * TILE_SIZE + TILE_SIZE / 2,
        row * TILE_SIZE + TILE_SIZE / 2,
        '#94a3b8',
        4,
        80,
        180
      );
    }
    return;
  }

  const power = getDrillPower(save.upgrades.drill);
  tile.hp -= power * dt;
  robot.drilling = true;
  robot.drillTargetCol = col;
  robot.drillTargetRow = row;

  const layerDef = LAYERS[tile.layer];
  const drainRate = 6.2 * layerDef.drainMultiplier;
  robot.battery = Math.max(0, robot.battery - drainRate * dt);

  shakeMag = Math.max(shakeMag, 2.4);

  const tipX = robot.x + Math.cos(robot.angle) * (ROBOT_RADIUS + 8);
  const tipY = robot.y + Math.sin(robot.angle) * (ROBOT_RADIUS + 8);
  if (Math.random() < 0.65) {
    spawnParticles(tipX, tipY, Math.random() < 0.45 ? '#fde047' : layerDef.fill, 2, 125, 240);
  }

  if (drillSoundCooldown <= 0) {
    const pitch = tile.layer === 'soil' ? 165 : tile.layer === 'clay' ? 200 : tile.layer === 'basalt' ? 245 : 310;
    audio.hit(pitch + Math.random() * 25);
    drillSoundCooldown = 0.095;
  }

  if (tile.hp <= 0) {
    tile.solid = false;
    tile.hp = 0;
    shakeMag = Math.max(shakeMag, 5.2);

    const cx = col * TILE_SIZE + TILE_SIZE / 2;
    const cy = row * TILE_SIZE + TILE_SIZE / 2;
    spawnParticles(cx, cy, layerDef.fill, 12, 150, 260);
    audio.pop(tile.ore ? 6 : 1);

    if (tile.ore) {
      const oreId = tile.ore;
      tile.ore = null;
      const oreDef = ORES[oreId];
      spawnParticles(cx, cy, oreDef.glow, 10, 140, 140);
      pickups.push({
        id: nextPickupId++,
        x: cx,
        y: cy,
        vx: (Math.random() - 0.5) * 90,
        vy: -75 - Math.random() * 45,
        ore: oreId,
        age: 0,
        claimedByDrone: false,
      });
    }

    // Track max depth record
    if (row > save.maxDepth) {
      save.maxDepth = row;
      persist();
    }

    if (row >= MAX_DIG_DEPTH && !save.coreReached) {
      save.coreReached = true;
      persist();
      audio.win();
      paused = true;
      pointerDown = false;
      victoryModal.classList.add('visible');
    }
  }
}

function collectPickup(pickup: Pickup): boolean {
  const cap = getBackpackCapacity(save.upgrades.backpack);
  if (robot.cargo.length >= cap) {
    if (bagFullToastCooldown <= 0) {
      showToast('🎒 Рюкзак полон! Вернитесь наверх, чтобы сдать руду.', 2.5);
      audio.alert();
      bagFullToastCooldown = 3.0;
    }
    return false;
  }

  robot.cargo.push(pickup.ore);
  const oreDef = ORES[pickup.ore];
  audio.pop(Math.min(14, robot.cargo.length));
  addFloatingText(pickup.x, pickup.y - 12, `+${oreDef.name}`, oreDef.glow);
  spawnParticles(pickup.x, pickup.y, oreDef.glow, 8, 110, 80);

  if (robot.cargo.length === cap) {
    surfaceGuideTimer = Math.max(surfaceGuideTimer, 5.5);
    showToast('🎒 Рюкзак заполнен! Поднимайтесь на базу за золотом!', 3.0);
  }
  return true;
}

function resolveRobotAxis(axis: 'x' | 'y', delta: number, dt: number): void {
  if (axis === 'x') {
    const nextX = robot.x + delta;
    const minX = ROBOT_RADIUS + 4;
    const maxX = GRID_W * TILE_SIZE - ROBOT_RADIUS - 4;
    const clampedX = Math.max(minX, Math.min(maxX, nextX));

    const edgeX = delta > 0 ? clampedX + ROBOT_RADIUS : clampedX - ROBOT_RADIUS;
    const col = Math.floor(edgeX / TILE_SIZE);
    const topRow = Math.floor((robot.y - ROBOT_RADIUS * 0.72) / TILE_SIZE);
    const botRow = Math.floor((robot.y + ROBOT_RADIUS * 0.72) / TILE_SIZE);

    let blockedRow = -1;
    for (let r = topRow; r <= botRow; r++) {
      if (isTileSolid(col, r)) {
        blockedRow = r;
        break;
      }
    }

    if (blockedRow !== -1) {
      if (delta > 0) {
        robot.x = col * TILE_SIZE - ROBOT_RADIUS - 0.5;
      } else {
        robot.x = (col + 1) * TILE_SIZE + ROBOT_RADIUS + 0.5;
      }
      robot.vx *= 0.2;
      // Pick the tile closest to robot center vertically to drill
      const centerRow = Math.floor(robot.y / TILE_SIZE);
      const targetRow = isTileSolid(col, centerRow) ? centerRow : blockedRow;
      damageTile(col, targetRow, dt);
    } else {
      robot.x = clampedX;
    }
  } else {
    const nextY = robot.y + delta;
    const minY = SURFACE_ROW * TILE_SIZE + ROBOT_RADIUS + 4;
    const maxY = GRID_H * TILE_SIZE - ROBOT_RADIUS - 4;
    const clampedY = Math.max(minY, Math.min(maxY, nextY));

    const edgeY = delta > 0 ? clampedY + ROBOT_RADIUS : clampedY - ROBOT_RADIUS;
    const row = Math.floor(edgeY / TILE_SIZE);
    const leftCol = Math.floor((robot.x - ROBOT_RADIUS * 0.72) / TILE_SIZE);
    const rightCol = Math.floor((robot.x + ROBOT_RADIUS * 0.72) / TILE_SIZE);

    let blockedCol = -1;
    for (let c = leftCol; c <= rightCol; c++) {
      if (isTileSolid(c, row)) {
        blockedCol = c;
        break;
      }
    }

    if (blockedCol !== -1) {
      if (delta > 0) {
        robot.y = row * TILE_SIZE - ROBOT_RADIUS - 0.5;
      } else {
        robot.y = (row + 1) * TILE_SIZE + ROBOT_RADIUS + 0.5;
      }
      robot.vy *= 0.2;
      const centerCol = Math.floor(robot.x / TILE_SIZE);
      const targetCol = isTileSolid(centerCol, row) ? centerCol : blockedCol;
      damageTile(targetCol, row, dt);
    } else {
      robot.y = clampedY;
    }
  }
}

function updateDrone(dt: number): void {
  const lvl = save.upgrades.drone;
  if (lvl <= 0) return;

  const rangePx = getDroneRangeTiles(lvl) * TILE_SIZE;
  drone.angle += dt * 2.4;

  // Periodic ore scanner sonar pulse
  drone.sonarTimer -= dt;
  if (drone.sonarTimer <= 0) {
    drone.sonarTimer = Math.max(1.5, 3.2 - lvl * 0.3);
    drone.sonarPulse = 1;
    const rCol = Math.floor(robot.x / TILE_SIZE);
    const rRow = Math.floor(robot.y / TILE_SIZE);
    const scanRad = Math.ceil(getDroneRangeTiles(lvl) + 1.5);
    for (let r = Math.max(1, rRow - scanRad); r <= Math.min(MAX_DIG_DEPTH, rRow + scanRad); r++) {
      for (let c = Math.max(0, rCol - scanRad); c <= Math.min(GRID_W - 1, rCol + scanRad); c++) {
        const tile = grid[r][c];
        if (tile.solid && tile.ore) {
          const dist = Math.hypot((c + 0.5) * TILE_SIZE - robot.x, (r + 0.5) * TILE_SIZE - robot.y);
          if (dist <= rangePx + TILE_SIZE * 1.4) {
            tile.pingAlpha = 1;
          }
        }
      }
    }
  }
  drone.sonarPulse = Math.max(0, drone.sonarPulse - dt * 1.5);

  // Seek nearest uncollected pickup within range if backpack has space
  const bagHasRoom = robot.cargo.length < getBackpackCapacity(save.upgrades.backpack);
  let targetPickup: Pickup | null = null;
  let bestDist = rangePx;

  if (bagHasRoom) {
    for (const p of pickups) {
      const d = Math.hypot(p.x - robot.x, p.y - robot.y);
      if (d < bestDist) {
        bestDist = d;
        targetPickup = p;
      }
    }
  }

  let goalX = robot.x + Math.cos(drone.angle) * 34;
  let goalY = robot.y - 24 + Math.sin(drone.angle * 1.6) * 8;

  if (targetPickup) {
    goalX = targetPickup.x;
    goalY = targetPickup.y;
  }

  const speed = 260 + lvl * 35;
  const dx = goalX - drone.x;
  const dy = goalY - drone.y;
  const d = Math.hypot(dx, dy);
  if (d > 2) {
    const step = Math.min(d, speed * dt);
    drone.x += (dx / d) * step;
    drone.y += (dy / d) * step;
  }

  if (targetPickup && Math.hypot(targetPickup.x - drone.x, targetPickup.y - drone.y) < 18) {
    if (collectPickup(targetPickup)) {
      pickups = pickups.filter((item) => item.id !== targetPickup!.id);
    }
  }
}

function update(dt: number): void {
  timeElapsed += dt;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) {
      toastBanner.classList.remove('visible');
    }
  }

  if (paused) return;

  drillSoundCooldown = Math.max(0, drillSoundCooldown - dt);
  lowBatteryWarnCooldown = Math.max(0, lowBatteryWarnCooldown - dt);
  bagFullToastCooldown = Math.max(0, bagFullToastCooldown - dt);
  surfaceGuideTimer = Math.max(0, surfaceGuideTimer - dt);
  robot.baseReopenCooldown = Math.max(0, robot.baseReopenCooldown - dt);
  shakeMag = Math.max(0, shakeMag - dt * 22);

  // Decay ore sonar ping glow
  for (let r = 1; r <= MAX_DIG_DEPTH; r++) {
    for (let c = 0; c < GRID_W; c++) {
      if (grid[r][c].pingAlpha > 0) {
        grid[r][c].pingAlpha = Math.max(0, grid[r][c].pingAlpha - dt * 0.42);
      }
    }
  }

  // Robot movement
  const { dx, dy } = getControlVector();
  const maxSpeed = getEngineSpeed(save.upgrades.engine);
  const accel = 11;

  robot.vx += (dx * maxSpeed - robot.vx) * Math.min(1, accel * dt);
  robot.vy += (dy * maxSpeed - robot.vy) * Math.min(1, accel * dt);

  if (Math.hypot(dx, dy) > 0.1) {
    const targetAngle = Math.atan2(dy, dx);
    let diff = targetAngle - robot.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    robot.angle += diff * Math.min(1, 16 * dt);
  }

  robot.drilling = false;
  robot.drillTargetCol = -1;
  robot.drillTargetRow = -1;

  resolveRobotAxis('x', robot.vx * dt, dt);
  resolveRobotAxis('y', robot.vy * dt, dt);

  // Spin drill faster while actively digging
  robot.drillSpin += dt * (robot.drilling ? 28 : 6);

  // Thruster sparkles when flying upward
  if (robot.vy < -55 && Math.random() < 0.55) {
    particles.push({
      x: robot.x + (Math.random() - 0.5) * 10,
      y: robot.y + ROBOT_RADIUS - 2,
      vx: (Math.random() - 0.5) * 28,
      vy: 75 + Math.random() * 55,
      size: 2.5 + Math.random() * 2.5,
      color: Math.random() < 0.5 ? '#38bdf8' : '#fef08a',
      life: 0.22,
      maxLife: 0.22,
      gravity: 0,
    });
  }

  // Surface vs Underground logic
  const depthMeters = getCurrentDepthMeters();
  robot.onSurface = depthMeters === 0;
  const maxBat = getBatteryCapacity(save.upgrades.battery);

  if (robot.onSurface) {
    // Recharge battery rapidly on surface
    if (robot.battery < maxBat) {
      robot.battery = Math.min(maxBat, robot.battery + maxBat * 0.9 * dt);
      if (Math.random() < 0.35) {
        spawnParticles(robot.x, robot.y - 10, '#4dd4ac', 1, 55, -60);
      }
    }

    // Bank carried ore immediately upon surfacing
    if (robot.cargo.length > 0) {
      const hauled = bankCargo(1);
      lastHaulSummary = `✨ Сдано ${hauled.count} руды на сумму +${hauled.earned} 💰! Батарея заряжена до 100%.`;
      showToast(`Сдано руды: +${hauled.earned} 💰 · Батарея 100%`, 2.6);
    }

    // Auto-open workshop when touching Base station pad
    const onPad = isOnBasePad();
    if (onPad && !robot.wasOnBasePad && robot.baseReopenCooldown <= 0) {
      openWorkshop();
    }
    robot.wasOnBasePad = onPad;
  } else {
    robot.wasOnBasePad = false;
    // Continuous battery drain underground (deeper = faster drain)
    const layerId = getLayerForRow(depthMeters);
    const passiveDrain = 2.0 * LAYERS[layerId].drainMultiplier;
    robot.battery = Math.max(0, robot.battery - passiveDrain * dt);

    const batPct = robot.battery / maxBat;
    if (batPct > 0 && batPct < 0.22 && lowBatteryWarnCooldown <= 0) {
      audio.alert();
      surfaceGuideTimer = Math.max(surfaceGuideTimer, 4.5);
      showToast('⚠️ Низкий заряд батареи! Возвращайтесь на поверхность!', 2.8);
      lowBatteryWarnCooldown = 7.5;
    }

    if (robot.battery <= 0 && !emergencyOpen) {
      openEmergencyModal();
      return;
    }
  }

  // Update loose ore pickups
  const bagHasRoom = robot.cargo.length < getBackpackCapacity(save.upgrades.backpack);
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.age += dt;
    p.vy += 320 * dt;
    p.vx *= 0.94;

    const nx = p.x + p.vx * dt;
    const ny = p.y + p.vy * dt;
    const c = Math.floor(nx / TILE_SIZE);
    const r = Math.floor(ny / TILE_SIZE);
    if (!isTileSolid(c, r)) {
      p.x = nx;
      p.y = ny;
    } else {
      p.vx *= -0.35;
      p.vy = 0;
    }

    const distToRobot = Math.hypot(robot.x - p.x, robot.y - p.y);
    if (bagHasRoom && distToRobot < 64) {
      // Gentle magnetic pull into robot
      const pull = 280 * dt;
      p.x += ((robot.x - p.x) / Math.max(1, distToRobot)) * pull;
      p.y += ((robot.y - p.y) / Math.max(1, distToRobot)) * pull;
    }

    if (distToRobot < ROBOT_RADIUS + 10) {
      if (collectPickup(p)) {
        pickups.splice(i, 1);
      }
    }
  }

  // Update collector drone
  updateDrone(dt);

  // Update particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }

  // Update floating texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.life -= dt;
    if (ft.life <= 0) {
      floatingTexts.splice(i, 1);
      continue;
    }
    ft.y += ft.vy * dt;
  }

  // Smooth camera follow
  const worldW = GRID_W * TILE_SIZE;
  const targetCamX = viewW / zoom >= worldW ? worldW / 2 : Math.max(viewW / (2 * zoom), Math.min(worldW - viewW / (2 * zoom), robot.x));
  const targetCamY = Math.max(TILE_SIZE * 1.4, robot.y + 28);
  camX += (targetCamX - camX) * Math.min(1, 7.5 * dt);
  camY += (targetCamY - camY) * Math.min(1, 7.5 * dt);

  updateHud();
}

function updateHud(): void {
  const depth = getCurrentDepthMeters();
  const layerName = depth === 0 ? 'Поверхность' : LAYERS[getLayerForRow(depth)].name;
  hudDepth.textContent = `⛰️ ${depth} м · ${layerName}`;

  const maxBat = getBatteryCapacity(save.upgrades.battery);
  const batPct = Math.round((robot.battery / maxBat) * 100);
  hudBattery.textContent = `🔋 ${batPct}%`;
  hudBattery.classList.remove('warn', 'danger');
  if (batPct <= 20) hudBattery.classList.add('danger');
  else if (batPct <= 40) hudBattery.classList.add('warn');

  const bagCap = getBackpackCapacity(save.upgrades.backpack);
  hudBag.textContent = `🎒 ${robot.cargo.length}/${bagCap}`;
  hudBag.classList.toggle('warn', robot.cargo.length >= bagCap);

  hudGold.textContent = `💰 ${save.gold}`;

  btnBase.style.opacity = robot.onSurface ? '1' : '0.62';
  bottomHint.style.opacity = depth > 4 ? '0.45' : '0.92';
}

// Rendering helpers
function drawSkyAndSurface(worldW: number): void {
  // Cozy warm twilight sky above surface
  const skyTop = -TILE_SIZE * 8;
  const skyH = TILE_SIZE * 9;
  const skyGrad = ctx.createLinearGradient(0, skyTop, 0, TILE_SIZE);
  skyGrad.addColorStop(0, '#101b36');
  skyGrad.addColorStop(0.55, '#253963');
  skyGrad.addColorStop(1, '#58678a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-400, skyTop, worldW + 800, skyH);

  // Soft stars
  ctx.fillStyle = 'rgba(255, 250, 220, 0.65)';
  for (let i = 0; i < 24; i++) {
    const sx = ((i * 97) % (worldW + 200)) - 100;
    const sy = -TILE_SIZE * 5.2 + ((i * 53) % 210);
    const twinkle = 0.5 + 0.5 * Math.sin(timeElapsed * 2 + i);
    ctx.globalAlpha = 0.35 + twinkle * 0.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.4 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Distant mountain silhouettes
  ctx.fillStyle = '#1b2845';
  ctx.beginPath();
  ctx.moveTo(-300, TILE_SIZE);
  ctx.lineTo(-40, -75);
  ctx.lineTo(180, -18);
  ctx.lineTo(390, -105);
  ctx.lineTo(620, -28);
  ctx.lineTo(840, -85);
  ctx.lineTo(worldW + 300, TILE_SIZE);
  ctx.closePath();
  ctx.fill();

  // Grassy surface strip along top of row 1
  ctx.fillStyle = '#3c8c5c';
  ctx.fillRect(0, TILE_SIZE - 8, worldW, 10);
  ctx.fillStyle = '#53b478';
  ctx.fillRect(0, TILE_SIZE - 8, worldW, 4);

  // Cozy Surface Base / Upgrade Station (columns 5..8)
  const baseX = BASE_MIN_COL * TILE_SIZE;
  const baseW = (BASE_MAX_COL - BASE_MIN_COL + 1) * TILE_SIZE;
  const baseY = TILE_SIZE;

  // Charging pad glow
  const padGrad = ctx.createLinearGradient(baseX, baseY - 36, baseX, baseY);
  padGrad.addColorStop(0, 'rgba(77, 212, 172, 0)');
  padGrad.addColorStop(1, 'rgba(77, 212, 172, 0.28)');
  ctx.fillStyle = padGrad;
  ctx.fillRect(baseX + 8, baseY - 36, baseW - 16, 36);

  // Workshop cabin dome on left side of base pad
  ctx.fillStyle = '#24324d';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(baseX + 10, baseY - 58, 92, 54, [18, 18, 4, 4]);
  ctx.fill();
  ctx.stroke();

  // Warm amber window
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.roundRect(baseX + 24, baseY - 42, 34, 20, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(baseX + 28, baseY - 39, 10, 5);

  // Roof beacon
  const pulse = 0.6 + 0.4 * Math.sin(timeElapsed * 4);
  ctx.fillStyle = `rgba(77, 212, 172, ${pulse})`;
  ctx.beginPath();
  ctx.arc(baseX + 56, baseY - 64, 5, 0, Math.PI * 2);
  ctx.fill();

  // Right-side crane/charging post
  ctx.fillStyle = '#334155';
  ctx.fillRect(baseX + baseW - 34, baseY - 46, 12, 42);
  ctx.fillStyle = '#4dd4ac';
  ctx.fillRect(baseX + baseW - 32, baseY - 40, 8, 8);

  // Pad floor plate
  ctx.fillStyle = '#475569';
  ctx.fillRect(baseX, baseY - 6, baseW, 8);
  ctx.fillStyle = '#4dd4ac';
  ctx.fillRect(baseX + 14, baseY - 5, baseW - 28, 3);

  // Label
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🔧 БАЗА · ЗАРЯДКА', baseX + baseW / 2, baseY - 72);
}

function drawOreSymbol(x: number, y: number, oreId: OreId, radius: number): void {
  const ore = ORES[oreId];
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = ore.color;
  ctx.strokeStyle = ore.glow;
  ctx.lineWidth = 1.6;

  if (ore.shape === 'chunk') {
    ctx.beginPath();
    ctx.moveTo(-radius, -radius * 0.2);
    ctx.lineTo(-radius * 0.3, -radius * 0.9);
    ctx.lineTo(radius * 0.8, -radius * 0.5);
    ctx.lineTo(radius, radius * 0.4);
    ctx.lineTo(radius * 0.1, radius * 0.9);
    ctx.lineTo(-radius * 0.8, radius * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (ore.shape === 'gem') {
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.85, 0);
    ctx.lineTo(0, radius);
    ctx.lineTo(-radius * 0.85, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (ore.shape === 'crystal') {
    for (const rot of [-0.35, 0, 0.38]) {
      ctx.save();
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -radius * 1.15);
      ctx.lineTo(radius * 0.42, 0);
      ctx.lineTo(0, radius * 0.8);
      ctx.lineTo(-radius * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Ancient relic star-octagon
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? radius * 1.15 : radius * 0.58;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawTiles(minRow: number, maxRow: number): void {
  const worldW = GRID_W * TILE_SIZE;

  // Dug-out shaft background per layer
  for (let r = Math.max(1, minRow); r <= Math.min(GRID_H - 1, maxRow); r++) {
    const layer = getLayerForRow(r);
    ctx.fillStyle = LAYERS[layer].bgTint;
    ctx.fillRect(0, r * TILE_SIZE, worldW, TILE_SIZE + 1);
  }

  // Depth marker ticks on left wall every 5 meters
  ctx.fillStyle = 'rgba(203, 213, 225, 0.38)';
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (let r = Math.max(5, Math.ceil(minRow / 5) * 5); r <= Math.min(MAX_DIG_DEPTH, maxRow); r += 5) {
    ctx.fillText(`${r} м`, -10, r * TILE_SIZE + TILE_SIZE * 0.6);
  }

  // Draw solid tiles
  for (let r = Math.max(1, minRow); r <= Math.min(GRID_H - 1, maxRow); r++) {
    for (let c = 0; c < GRID_W; c++) {
      const tile = grid[r][c];
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;

      if (!tile.solid) {
        // Subtle dug-out rock texture dots
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.fillRect(x + 12 + tile.variant * 6, y + 14, 4, 4);
        continue;
      }

      const def = LAYERS[tile.layer];
      ctx.fillStyle = (r + c) % 2 === 0 ? def.fill : def.fillAlt;
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

      // Cozy bevel & stone speckles
      ctx.strokeStyle = def.stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(x + 4 + tile.variant * 9, y + 8, 8, 4);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(x + 16, y + 32 - tile.variant * 4, 10, 5);

      // Ore embedded in tile
      if (tile.ore) {
        drawOreSymbol(x + TILE_SIZE / 2, y + TILE_SIZE / 2, tile.ore, 11);
      }

      // Drone sonar highlight through rock
      if (tile.pingAlpha > 0 && tile.ore) {
        ctx.save();
        ctx.strokeStyle = ORES[tile.ore].glow;
        ctx.globalAlpha = tile.pingAlpha * 0.85;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.restore();
      }

      // Progressive cracks when damaged
      if (!tile.indestructible && tile.hp < tile.maxHp) {
        const dmgRatio = 1 - tile.hp / tile.maxHp;
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
        ctx.lineTo(x + TILE_SIZE * (0.5 - 0.36 * dmgRatio), y + TILE_SIZE * (0.5 - 0.28 * dmgRatio));
        ctx.moveTo(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
        ctx.lineTo(x + TILE_SIZE * (0.5 + 0.34 * dmgRatio), y + TILE_SIZE * (0.5 - 0.22 * dmgRatio));
        if (dmgRatio > 0.4) {
          ctx.moveTo(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
          ctx.lineTo(x + TILE_SIZE * (0.5 + 0.25 * dmgRatio), y + TILE_SIZE * (0.5 + 0.36 * dmgRatio));
        }
        if (dmgRatio > 0.7) {
          ctx.moveTo(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
          ctx.lineTo(x + TILE_SIZE * (0.5 - 0.32 * dmgRatio), y + TILE_SIZE * (0.5 + 0.32 * dmgRatio));
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

function drawRobot(): void {
  ctx.save();
  ctx.translate(robot.x, robot.y);

  // Soft headlamp cone oriented along robot facing angle
  ctx.save();
  ctx.rotate(robot.angle);
  const coneGrad = ctx.createRadialGradient(14, 0, 6, 95, 0, 140);
  coneGrad.addColorStop(0, 'rgba(254, 240, 138, 0.30)');
  coneGrad.addColorStop(0.65, 'rgba(254, 240, 138, 0.10)');
  coneGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.arc(10, 0, 165, -0.52, 0.52);
  ctx.closePath();
  ctx.fill();

  // Spinning drill bit attached to front of robot
  const drillLen = 15 + (robot.drilling ? Math.sin(robot.drillSpin * 2) * 2.2 : 0);
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(ROBOT_RADIUS - 3, -8);
  ctx.lineTo(ROBOT_RADIUS + drillLen, 0);
  ctx.lineTo(ROBOT_RADIUS - 3, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Spiral grooves on drill
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  const stripeOffset = (robot.drillSpin * 2.5) % 6;
  for (let i = 0; i < 3; i++) {
    const sx = ROBOT_RADIUS + 1 + ((i * 5 + stripeOffset) % 13);
    const halfH = Math.max(1.5, 7 * (1 - (sx - ROBOT_RADIUS) / (drillLen + 2)));
    ctx.beginPath();
    ctx.moveTo(sx, -halfH);
    ctx.lineTo(sx - 2, halfH);
    ctx.stroke();
  }
  ctx.restore();

  // Cute rounded mining robot body
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, ROBOT_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Top helmet dome
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(0, -3, ROBOT_RADIUS * 0.72, Math.PI, 0);
  ctx.fill();

  // Visor & glowing cyan eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-10, -6, 20, 11, 5);
  ctx.fill();

  const eyeShiftX = Math.cos(robot.angle) * 2.5;
  const eyeShiftY = Math.sin(robot.angle) * 1.5;
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(-4.2 + eyeShiftX, -0.5 + eyeShiftY, 2.3, 0, Math.PI * 2);
  ctx.arc(4.2 + eyeShiftX, -0.5 + eyeShiftY, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // Little headlamp bulb on forehead
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(0, -13, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Mini battery bar under robot when underground
  if (!robot.onSurface) {
    const maxBat = getBatteryCapacity(save.upgrades.battery);
    const pct = Math.max(0, Math.min(1, robot.battery / maxBat));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(-16, ROBOT_RADIUS + 6, 32, 5);
    ctx.fillStyle = pct <= 0.22 ? '#f87171' : pct <= 0.45 ? '#fbbf24' : '#4dd4ac';
    ctx.fillRect(-15, ROBOT_RADIUS + 7, 30 * pct, 3);
  }

  ctx.restore();
}

function drawDrone(): void {
  if (save.upgrades.drone <= 0) return;

  // Sonar ring expansion
  if (drone.sonarPulse > 0) {
    const maxRad = (getDroneRangeTiles(save.upgrades.drone) + 1.2) * TILE_SIZE;
    const rad = (1 - drone.sonarPulse) * maxRad;
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${drone.sonarPulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(robot.x, robot.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(drone.x, drone.y);
  ctx.fillStyle = '#38bdf8';
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing lens
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Spinning top rotor
  const rotorW = 10 + Math.sin(timeElapsed * 35) * 4;
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-rotorW, -10);
  ctx.lineTo(rotorW, -10);
  ctx.stroke();
  ctx.restore();
}

function drawDarknessVignette(): void {
  const depth = getCurrentDepthMeters();
  if (depth <= 1) return;

  const darkness = Math.min(0.68, depth * 0.014);
  const robotScreenX = (robot.x - camX) * zoom + viewW / 2;
  const robotScreenY = (robot.y - camY) * zoom + viewH / 2;
  const lightRadius = (180 + save.upgrades.drone * 22) * zoom;

  const grad = ctx.createRadialGradient(
    robotScreenX,
    robotScreenY,
    lightRadius * 0.35,
    robotScreenX,
    robotScreenY,
    Math.max(viewW, viewH) * 0.72
  );
  grad.addColorStop(0, 'rgba(6, 10, 18, 0)');
  grad.addColorStop(0.55, `rgba(6, 10, 18, ${darkness * 0.55})`);
  grad.addColorStop(1, `rgba(6, 10, 18, ${darkness})`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);
}

function render(): void {
  ctx.fillStyle = '#0c111d';
  ctx.fillRect(0, 0, viewW, viewH);

  const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
  const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag * 2 : 0;

  ctx.save();
  ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  const worldW = GRID_W * TILE_SIZE;
  const halfH = viewH / (2 * zoom) + TILE_SIZE * 2;
  const minRow = Math.floor((camY - halfH) / TILE_SIZE);
  const maxRow = Math.ceil((camY + halfH) / TILE_SIZE);

  drawSkyAndSurface(worldW);
  drawTiles(minRow, maxRow);

  // Outer mine walls
  ctx.fillStyle = '#0d121d';
  ctx.fillRect(-400, TILE_SIZE, 400, GRID_H * TILE_SIZE);
  ctx.fillRect(worldW, TILE_SIZE, 400, GRID_H * TILE_SIZE);

  // Pickups
  for (const p of pickups) {
    const bob = Math.sin(timeElapsed * 5 + p.id) * 2.5;
    drawOreSymbol(p.x, p.y + bob, p.ore, 9);
  }

  // Pointer steering guide line (when mouse/touch is held)
  if (pointerDown && !paused) {
    const target = screenToWorld(pointerScreenX, pointerScreenY);
    ctx.save();
    ctx.strokeStyle = 'rgba(77, 212, 172, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(robot.x, robot.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.restore();
  }

  // Upward guidance arrow when bag is full, battery low, or "Наверх" clicked
  if (surfaceGuideTimer > 0 && !robot.onSurface) {
    const bob = Math.sin(timeElapsed * 7) * 5;
    ctx.save();
    ctx.translate(robot.x, robot.y - 38 + bob);
    ctx.fillStyle = '#4dd4ac';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(9, 4);
    ctx.lineTo(-9, 4);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('НАВЕРХ', 0, -14);
    ctx.restore();
  }

  drawRobot();
  drawDrone();

  // Particles
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  // Floating texts
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const ft of floatingTexts) {
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // Atmospheric underground vignette around headlamp
  drawDarknessVignette();
}

// Event bindings
window.addEventListener('resize', resizeCanvas);

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  keys.add(e.code);
  audio.unlock();

  if (e.code === 'Escape' && workshopModal.classList.contains('visible')) {
    closeWorkshop();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('pointerdown', (e) => {
  if (paused) return;
  audio.unlock();
  pointerDown = true;
  pointerScreenX = e.clientX;
  pointerScreenY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointerDown) return;
  pointerScreenX = e.clientX;
  pointerScreenY = e.clientY;
});

const stopPointer = (): void => {
  pointerDown = false;
};
canvas.addEventListener('pointerup', stopPointer);
canvas.addEventListener('pointercancel', stopPointer);

btnBase.addEventListener('click', () => {
  audio.unlock();
  if (robot.onSurface) {
    openWorkshop();
  } else {
    surfaceGuideTimer = 5;
    showToast('Поднимитесь на поверхность (0 м), чтобы открыть 🔧 Мастерскую!', 2.8);
  }
});

btnSurface.addEventListener('click', () => {
  audio.unlock();
  if (robot.onSurface) {
    showToast('Вы уже на поверхности! Нажмите 🔧 БАЗА для улучшений.', 2.4);
  } else {
    surfaceGuideTimer = 6;
    showToast('⬆ Держите W / ↑ или тяните вверх к поверхности (0 м) для зарядки и сдачи руды!', 3.2);
  }
});

btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  btnMute.textContent = muted ? '🔇' : '🔊';
});

btnCloseWorkshop.addEventListener('click', closeWorkshop);
btnResetMine.addEventListener('click', resetMine);
btnTow.addEventListener('click', handleEmergencyTow);
btnAdCharge.addEventListener('click', () => {
  void handleEmergencyAdCharge();
});
btnContinueDig.addEventListener('click', () => {
  victoryModal.classList.remove('visible');
  paused = false;
});

// Boot
resizeCanvas();
updateHud();

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
