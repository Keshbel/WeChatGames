import { ELEMENT_META, getSkillCost, SKILL_TREE, WALL_MARGIN, WORLD_HEIGHT, WORLD_WIDTH } from './config';
import type { AdaptiveAudioEngine } from '../game/audio';
import type {
  BackgroundCell,
  BallElement,
  DnaGem,
  Enemy,
  EnemyKind,
  EnemyProjectile,
  FloatingText,
  GameSnapshot,
  LightningArc,
  MetaSaveData,
  Particle,
  PlayerState,
  RicochetBall,
  Shockwave,
  ShootableGate,
  WallRipple,
} from './types';

const MAX_BALLS = 95;
const MAX_ENEMIES = 165;
const SAVE_KEY = 'fever_corridor_pre_pixi_2d_v1';

export class PrePixi2DEngine {
  public mode: 'title' | 'playing' | 'tree' = 'title';
  public meta: MetaSaveData;
  public player: PlayerState;

  public balls: RicochetBall[] = [];
  public enemies: Enemy[] = [];
  public enemyBullets: EnemyProjectile[] = [];
  public gates: ShootableGate[] = [];
  public gems: DnaGem[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public arcs: LightningArc[] = [];
  public texts: FloatingText[] = [];
  public ripples: WallRipple[] = [];
  public bgCells: BackgroundCell[] = [];

  public elapsed = 0;
  public score = 0;
  public runDna = 0;
  public kills = 0;
  public combo = 0;
  public comboTimer = 0;
  public wave = 1;

  public godCharge = 0;
  public godRiserTimer = 0;
  public godModeTimer = 0;
  public godFlash = 0;
  public beamTick = 0;

  public bannerText = '';
  public bannerSub = '';
  public bannerColor = '#5cf0ff';
  public bannerTimer = 0;

  public shake = 0;
  public hitstop = 0;

  private pointerWorldX = WORLD_WIDTH * 0.5;
  private pointerWorldY = WORLD_HEIGHT * 0.35;
  private pointerActive = false;

  private spawnTimer = 0.2;
  private gateTimer = 7.0;
  private bossSpawnedWave = 0;
  private nextId = 1;
  private audio: AdaptiveAudioEngine;

  constructor(audio: AdaptiveAudioEngine) {
    this.audio = audio;
    this.meta = this.loadMeta();
    this.player = this.buildPlayerFromMeta();
    this.initBackgroundCells();
  }

  private loadMeta(): MetaSaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<MetaSaveData>;
        return {
          dnaBank: Number(p.dnaBank) || 0,
          bestScore: Number(p.bestScore) || 0,
          totalKills: Number(p.totalKills) || 0,
          runsCount: Number(p.runsCount) || 0,
          levels: p.levels && typeof p.levels === 'object' ? { ...p.levels } : {},
        };
      }
    } catch {
      // ignore
    }
    return { dnaBank: 0, bestScore: 0, totalKills: 0, runsCount: 0, levels: {} };
  }

  private saveMeta(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.meta));
    } catch {
      // ignore
    }
  }

  public getSkillLevel(id: string): number {
    return this.meta.levels[id] || 0;
  }

  public canBuySkill(id: string): boolean {
    const node = SKILL_TREE.find((n) => n.id === id);
    if (!node) return false;
    const lvl = this.getSkillLevel(id);
    if (lvl >= node.maxLevel) return false;
    for (const req of node.requires) {
      if (this.getSkillLevel(req) <= 0) return false;
    }
    return this.meta.dnaBank >= getSkillCost(node, lvl);
  }

  public buySkill(id: string): boolean {
    const node = SKILL_TREE.find((n) => n.id === id);
    if (!node || !this.canBuySkill(id)) return false;
    const lvl = this.getSkillLevel(id);
    this.meta.dnaBank -= getSkillCost(node, lvl);
    this.meta.levels[id] = lvl + 1;
    this.saveMeta();
    this.audio.playUpgradeClick(lvl + 1);
    return true;
  }

  public grantBonusDna(amount: number): void {
    this.meta.dnaBank += amount;
    this.saveMeta();
    this.audio.playGate(true, false);
  }

  private buildPlayerFromMeta(): PlayerState {
    const dmgLvl = this.getSkillLevel('core_dmg');
    const volleyLvl = this.getSkillLevel('volley_size');
    const rateLvl = this.getSkillLevel('fire_rate');
    const bounceLvl = this.getSkillLevel('bounces');
    const magnetLvl = this.getSkillLevel('magnet');
    const voltLvl = this.getSkillLevel('start_volt');
    const acidLvl = this.getSkillLevel('start_acid');
    const fireLvl = this.getSkillLevel('start_fire');
    const autoFuse = this.getSkillLevel('auto_fusion') > 0;

    const unlocked: BallElement[] = ['bio'];
    if (voltLvl > 0) unlocked.push('volt');
    if (acidLvl > 0) unlocked.push('acid');
    if (fireLvl > 0) unlocked.push('fire');

    const fused: BallElement[] = [];
    if (autoFuse && voltLvl > 0 && acidLvl > 0) fused.push('plasma');
    if (fireLvl >= 2) fused.push('pyro_swarm');

    const maxHp = 4 + magnetLvl;

    return {
      x: WORLD_WIDTH * 0.5,
      y: WORLD_HEIGHT - 96,
      targetX: WORLD_WIDTH * 0.5,
      aimAngle: -Math.PI / 2,
      radius: 21,
      hp: maxHp,
      maxHp,
      invulnTimer: 0,
      fireCooldown: 0.1,
      recoil: 0,
      volleySize: 2 + volleyLvl,
      damage: 16 * (1 + dmgLvl * 0.26),
      fireRate: 2.35 * (1 + rateLvl * 0.2),
      bounces: 5 + bounceLvl * 2,
      ballSpeed: 680,
      unlockedElements: unlocked,
      fusedElements: fused,
      catchStreak: 0,
    };
  }

  private initBackgroundCells(): void {
    this.bgCells = [];
    for (let i = 0; i < 42; i++) {
      this.bgCells.push({
        x: Math.random(),
        y: Math.random(),
        radius: 5 + Math.random() * 26,
        speed: 0.02 + Math.random() * 0.055,
        alpha: 0.04 + Math.random() * 0.11,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public startRun(): void {
    this.player = this.buildPlayerFromMeta();
    this.balls = [];
    this.enemies = [];
    this.enemyBullets = [];
    this.gates = [];
    this.gems = [];
    this.particles = [];
    this.shockwaves = [];
    this.arcs = [];
    this.texts = [];
    this.ripples = [];

    this.mode = 'playing';
    this.elapsed = 0;
    this.score = 0;
    this.runDna = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = 1;
    this.bossSpawnedWave = 0;

    this.godCharge = 0;
    this.godRiserTimer = 0;
    this.godModeTimer = 0;
    this.godFlash = 0;
    this.beamTick = 0;

    this.shake = 0;
    this.hitstop = 0;
    this.spawnTimer = 0.2;
    this.gateTimer = 6.5;

    this.audio.unlockAndStart();
    this.audio.setMusicMode('combat', 1);
    this.showBanner('ВОЛНА 1 · УКЛОНЯЙСЯ И ПРОБИВАЙ', 'Заполни 100% — включится РЕЖИМ БОГА', '#78f9ff', 2.4);

    this.spawnPhalanxRow(6);
    this.spawnThreatPack(1);
  }

  public endRunToTree(reason: string): void {
    if (this.mode !== 'playing') return;
    for (const g of this.gems) this.runDna += g.value;
    this.gems = [];
    this.mode = 'tree';
    this.meta.dnaBank += this.runDna;
    this.meta.totalKills += this.kills;
    this.meta.runsCount += 1;
    if (this.score > this.meta.bestScore) this.meta.bestScore = Math.floor(this.score);
    this.saveMeta();
    this.audio.setMusicMode('calm', 1);
    this.bannerText = reason;
  }

  public setPointer(worldX: number, worldY: number, active: boolean): void {
    this.pointerWorldX = worldX;
    this.pointerWorldY = worldY;
    this.pointerActive = active;
    const minX = WALL_MARGIN + this.player.radius + 8;
    const maxX = WORLD_WIDTH - WALL_MARGIN - this.player.radius - 8;
    this.player.targetX = Math.max(minX, Math.min(maxX, worldX));
  }

  public nudgeMove(dx: number): void {
    const minX = WALL_MARGIN + this.player.radius + 8;
    const maxX = WORLD_WIDTH - WALL_MARGIN - this.player.radius - 8;
    this.player.targetX = Math.max(minX, Math.min(maxX, this.player.targetX + dx));
  }

  private beginGodRiser(): void {
    this.godCharge = 100;
    this.godRiserTimer = 0.95;
    this.audio.setMusicMode('riser', this.wave);
    this.showBanner('⚡ ПОДГОТОВКА К ДРОПУ...', `Трек: ${this.audio.getCurrentDropName()}`, '#ffcf54', 1.0);
  }

  private igniteGodModeDrop(): void {
    const stormLvl = this.getSkillLevel('storm_power');
    this.godModeTimer = 11.5 + stormLvl * 2.5;
    this.godCharge = 0;
    this.godFlash = 1.0;
    this.shake = 26;
    this.hitstop = 0.045;
    this.audio.setMusicMode('godmode', this.wave);

    for (const eb of this.enemyBullets) this.spawnBurst(eb.x, eb.y, '#ffd166', 4, 120, false, true);
    this.enemyBullets = [];

    this.shockwaves.push({ x: this.player.x, y: this.player.y, radius: 20, maxRadius: 540, color: '#ffd166', alpha: 1, lineWidth: 12 });

    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * 0.85 + (i / 9) * Math.PI * 0.7;
      this.spawnBall(this.player.x, this.player.y - 16, ang, this.pickBallElement(true), false, true);
    }
    this.spawnSwarmCloud(16);
    this.spawnPhalanxRow(8);

    this.showBanner('★ РЕЖИМ БОГА · ДРОП! ★', `♪ ${this.audio.getCurrentDropName()} · НЕУЯЗВИМОСТЬ + МЕГА-ЛУЧ`, '#ffe066', 2.8);
  }

  public getSnapshot(): GameSnapshot {
    return {
      mode: this.mode,
      score: Math.floor(this.score),
      bestScore: Math.floor(Math.max(this.score, this.meta.bestScore)),
      runDna: this.runDna,
      dnaBank: this.meta.dnaBank,
      kills: this.kills,
      enemyCount: this.enemies.length,
      ballCount: this.balls.length,
      combo: this.combo,
      godCharge: Math.min(100, this.godCharge),
      godModeActive: this.godModeTimer > 0,
      godRiserActive: this.godRiserTimer > 0,
      godTimeLeft: Math.max(0, this.godModeTimer),
      dropTrackName: this.audio.getCurrentDropName(),
      bpm: this.audio.getCurrentBpm(),
      wave: this.wave,
      elements: [...this.player.unlockedElements],
      fused: [...this.player.fusedElements],
    };
  }

  public update(rawDt: number): void {
    const dtBase = Math.min(0.05, rawDt);
    for (const c of this.bgCells) {
      c.y += c.speed * dtBase * (this.godModeTimer > 0 ? 3.4 : 1.0);
      if (c.y > 1.1) {
        c.y = -0.1;
        c.x = Math.random();
      }
    }
    if (this.mode !== 'playing') return;

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dtBase);
      this.shake = Math.max(0, this.shake - dtBase * 42);
      return;
    }

    let dt = dtBase;
    if (this.godRiserTimer > 0) {
      this.godRiserTimer -= dtBase;
      dt = dtBase * 0.25;
      if (this.godRiserTimer <= 0) {
        this.godRiserTimer = 0;
        this.igniteGodModeDrop();
      }
    }

    this.elapsed += dt;
    const prevWave = this.wave;
    this.wave = 1 + Math.floor(this.elapsed / 16);
    if (this.wave > prevWave && this.godModeTimer <= 0 && this.godRiserTimer <= 0) {
      this.audio.setMusicMode('combat', this.wave);
    }

    this.shake = Math.max(0, this.shake - dtBase * 46);
    this.godFlash = Math.max(0, this.godFlash - dtBase * 1.9);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dtBase);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (this.godModeTimer > 0) {
      this.godModeTimer -= dtBase;
      this.updateGodModeMegaBeam(dtBase);
      if (this.godModeTimer <= 0) {
        this.godModeTimer = 0;
        this.player.invulnTimer = 1.6;
        this.audio.setMusicMode('combat', this.wave);
        this.showBanner('ШТОРМ ЗАВЕРШЁН · КОПИ ЗАРЯД', 'Уклоняйся от пуль и заряжай следующий дроп!', '#78f9ff', 1.8);
      }
    }

    this.updatePlayer(dt);
    this.updateSpawners(dt);
    this.updateGates(dt);
    this.updateBalls(dt);
    this.updateEnemies(dt);
    this.updateEnemyBullets(dt);
    this.updateGems(dt);
    this.updateEffects(dt);
  }

  private updateGodModeMegaBeam(dt: number): void {
    const beamHalfW = 46;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.abs(eb.x - this.player.x) < beamHalfW + eb.radius) {
        this.spawnBurst(eb.x, eb.y, '#ffe078', 4, 110, false, true);
        this.enemyBullets.splice(i, 1);
      }
    }
    this.beamTick -= dt;
    if (this.beamTick <= 0) {
      this.beamTick = 0.08;
      const beamDmg = this.player.damage * (3.6 + this.getSkillLevel('storm_power') * 0.8);
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        if (e.y < this.player.y && Math.abs(e.x - this.player.x) <= beamHalfW + e.baseRadius) {
          this.damageEnemy(e, beamDmg, 'plasma', true);
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.x += (p.targetX - p.x) * (1 - Math.exp(-22 * dt));
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.recoil = Math.max(0, p.recoil - dt * 14);

    if (this.pointerActive && this.pointerWorldY < p.y - 45) {
      const rawAng = Math.atan2(this.pointerWorldY - p.y, this.pointerWorldX - p.x);
      const clamped = Math.max(-Math.PI * 0.84, Math.min(-Math.PI * 0.16, rawAng));
      p.aimAngle += (clamped - p.aimAngle) * Math.min(1, dt * 16);
    } else {
      p.aimAngle += (-Math.PI / 2 - p.aimAngle) * Math.min(1, dt * 10);
    }

    const isGod = this.godModeTimer > 0;
    p.fireCooldown -= dt;
    if (p.fireCooldown <= 0) {
      p.fireCooldown = 1 / (p.fireRate * (isGod ? 2.25 : 1.0));
      p.recoil = 1;
      this.fireVolley(isGod);
      this.audio.playShot(isGod);
    }
  }

  private pickBallElement(isGod: boolean): BallElement {
    const p = this.player;
    if (p.fusedElements.length > 0 && Math.random() < (isGod ? 0.72 : 0.45)) {
      return p.fusedElements[Math.floor(Math.random() * p.fusedElements.length)];
    }
    if (isGod) {
      const godPool: BallElement[] = ['plasma', 'pyro_swarm', 'volt', 'fire'];
      return godPool[Math.floor(Math.random() * godPool.length)];
    }
    return p.unlockedElements[Math.floor(Math.random() * p.unlockedElements.length)];
  }

  private fireVolley(isGod: boolean): void {
    const p = this.player;
    const count = Math.min(10, p.volleySize + (isGod ? 3 : 0));
    const spread = count > 1 ? Math.min(0.46, (count - 1) * 0.09) : 0;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      this.spawnBall(p.x + t * 14, p.y - p.radius * 0.6, p.aimAngle + t * spread, this.pickBallElement(isGod), false, isGod);
    }
    if (p.catchStreak > 0) p.catchStreak = Math.max(0, p.catchStreak - 1);
  }

  private spawnBall(x: number, y: number, angle: number, element: BallElement, isBaby: boolean, isGodBall = false): void {
    if (this.balls.length >= MAX_BALLS) return;
    const p = this.player;
    const godMult = isGodBall ? 3.5 + this.getSkillLevel('storm_power') * 0.6 : 1.0;
    const catchMult = 1 + (p.catchStreak > 0 ? 0.25 * Math.max(1, this.getSkillLevel('catch_boost')) : 0);
    const fusionMult = ELEMENT_META[element].isFusion ? 1.5 : 1.0;
    const speed = p.ballSpeed * (isGodBall ? 1.24 : 1.0) * (isBaby ? 0.92 : 1.0);
    const maxBounces = isBaby ? Math.max(2, Math.floor(p.bounces * 0.5)) : p.bounces + (isGodBall ? 3 : 0);

    this.balls.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: isBaby ? 5.2 : isGodBall ? 9.5 : ELEMENT_META[element].isFusion ? 8.5 : 7.0,
      damage: p.damage * godMult * catchMult * fusionMult * (isBaby ? 0.65 : 1.0),
      element,
      bouncesLeft: maxBounces,
      maxBounces,
      pierceLeft: isGodBall ? 3 : element === 'cryo_lance' ? 4 : element === 'cryo' ? 1 : 0,
      returning: false,
      isBaby,
      isGodBall,
      trail: [{ x, y }],
      hitCooldown: new Map(),
      life: isBaby ? 3.2 : 6.2,
    });
  }

  private updateSpawners(dt: number): void {
    const densityMult = 1 + this.getSkillLevel('horde_density') * 0.3;
    const isGod = this.godModeTimer > 0;

    this.gateTimer -= dt;
    if (this.gateTimer <= 0) {
      this.gateTimer = 10.5;
      this.spawnShootableGatePair();
    }

    const targetBossWave = Math.floor(this.elapsed / 32);
    if (targetBossWave > this.bossSpawnedWave) {
      this.bossSpawnedWave = targetBossWave;
      this.spawnBoss(targetBossWave);
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < MAX_ENEMIES) {
      const baseInterval = Math.max(0.65, 1.7 - this.elapsed * 0.012);
      this.spawnTimer = isGod ? baseInterval * 0.45 : baseInterval;
      const roll = Math.random();
      if (isGod) {
        this.spawnSwarmCloud(Math.round(14 * densityMult));
        this.spawnPhalanxRow(8);
      } else if (roll < 0.38) {
        this.spawnPhalanxRow(Math.min(10, Math.round((6 + Math.floor(this.elapsed / 15)) * Math.min(1.4, densityMult))));
        if (this.elapsed > 6) this.spawnThreatPack(1 + Math.floor(this.elapsed / 22));
      } else if (roll < 0.72) {
        this.spawnSwarmCloud(Math.min(24, Math.round((11 + Math.floor(this.elapsed / 10)) * densityMult)));
        this.spawnThreatPack(2);
      } else {
        this.spawnPhalanxRow(7);
        this.spawnThreatPack(2 + Math.floor(this.elapsed / 18));
      }
    }
  }

  private spawnThreatPack(count: number): void {
    const minX = WALL_MARGIN + 32;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 32;
    const hpScale = 1 + this.elapsed * 0.055;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      this.pushEnemy(Math.random() < 0.55 ? 'spitter' : 'charger', minX + Math.random() * (maxX - minX), -28 - Math.random() * 60, hpScale, 1.0);
    }
  }

  private spawnPhalanxRow(cols: number): void {
    const minX = WALL_MARGIN + 22;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 22;
    const step = (maxX - minX) / Math.max(1, cols - 1);
    const hpScale = 1 + this.elapsed * 0.055;
    const speedScale = 1 + this.elapsed * 0.004;

    for (let i = 0; i < cols; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = minX + i * step + (Math.random() - 0.5) * 6;
      const roll = Math.random();
      let kind: EnemyKind = 'swarm';
      if (this.elapsed > 14 && roll > 0.78) kind = 'tank';
      else if (this.elapsed > 7 && roll > 0.54) kind = 'splitter';
      else if (roll > 0.3) kind = 'armored';
      this.pushEnemy(kind, x, -24 - (i % 2) * 18, hpScale, speedScale);
    }
  }

  private spawnSwarmCloud(count: number): void {
    const minX = WALL_MARGIN + 24;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 24;
    const center = minX + Math.random() * (maxX - minX);
    const hpScale = 1 + this.elapsed * 0.05;
    const speedScale = 1 + this.elapsed * 0.004;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = Math.max(minX, Math.min(maxX, center + (Math.random() - 0.5) * 185));
      this.pushEnemy(Math.random() < 0.78 ? 'swarm' : 'splitter', x, -20 - Math.random() * 120, hpScale, speedScale);
    }
  }

  private pushEnemy(kind: EnemyKind, x: number, y: number, hpScale: number, speedScale: number): void {
    const dnaMult = 1 + this.getSkillLevel('horde_density') * 0.35;
    const base = {
      id: this.nextId++,
      kind,
      x,
      y,
      rot: Math.random() * Math.PI * 2,
      hitFlash: 0,
      knockY: 0,
      burnTimer: 0,
      freezeTimer: 0,
      acidStacks: 0,
      attackTimer: 1.4 + Math.random() * 1.1,
      telegraphTimer: 0,
      charging: false,
    };

    if (kind === 'spitter') {
      const hp = 110 * hpScale;
      this.enemies.push({ ...base, vx: (Math.random() - 0.5) * 32, vy: 64 * speedScale, baseRadius: 18, hp, maxHp: hp, color: '#ff3358', glow: 'rgba(255,51,88,0.72)', spikes: 3, rotSpeed: 1.8, scoreValue: 85, dnaValue: Math.max(3, Math.round(3 * dnaMult)), godChargeGain: 1.8 });
    } else if (kind === 'charger') {
      const hp = 100 * hpScale;
      this.enemies.push({ ...base, vx: 0, vy: 78 * speedScale, baseRadius: 17, hp, maxHp: hp, color: '#ff7024', glow: 'rgba(255,112,36,0.78)', spikes: 4, rotSpeed: 0, scoreValue: 95, dnaValue: Math.max(3, Math.round(3 * dnaMult)), godChargeGain: 2.0 });
    } else if (kind === 'swarm') {
      const hp = 48 * hpScale;
      this.enemies.push({ ...base, vx: (Math.random() - 0.5) * 30, vy: (68 + Math.random() * 24) * speedScale, baseRadius: 13.5 + Math.random() * 2.5, hp, maxHp: hp, color: '#e84a70', glow: 'rgba(232,74,112,0.55)', spikes: 8, rotSpeed: (Math.random() - 0.5) * 2.4, scoreValue: 25, dnaValue: Math.max(1, Math.round(1 * dnaMult)), godChargeGain: 0.6 });
    } else if (kind === 'armored') {
      const hp = 165 * hpScale;
      this.enemies.push({ ...base, vx: (Math.random() - 0.5) * 14, vy: (48 + Math.random() * 12) * speedScale, baseRadius: 20, hp, maxHp: hp, color: '#eb8342', glow: 'rgba(235,131,66,0.55)', spikes: 6, rotSpeed: (Math.random() - 0.5) * 1.3, scoreValue: 65, dnaValue: Math.max(2, Math.round(2 * dnaMult)), godChargeGain: 1.2 });
    } else if (kind === 'splitter') {
      const hp = 95 * hpScale;
      this.enemies.push({ ...base, vx: (Math.random() - 0.5) * 34, vy: (58 + Math.random() * 16) * speedScale, baseRadius: 17.5, hp, maxHp: hp, color: '#d94de8', glow: 'rgba(217,77,232,0.58)', spikes: 5, rotSpeed: (Math.random() - 0.5) * 2.1, scoreValue: 55, dnaValue: Math.max(2, Math.round(2 * dnaMult)), godChargeGain: 1.0 });
    } else {
      const hp = 320 * hpScale;
      this.enemies.push({ ...base, vx: (Math.random() - 0.5) * 12, vy: (38 + Math.random() * 10) * speedScale, baseRadius: 25, hp, maxHp: hp, color: '#c9386b', glow: 'rgba(201,56,107,0.58)', spikes: 12, rotSpeed: (Math.random() - 0.5) * 0.9, scoreValue: 140, dnaValue: Math.max(5, Math.round(5 * dnaMult)), godChargeGain: 2.8 });
    }
  }

  private spawnBoss(tier: number): void {
    const hp = 2200 * Math.pow(1.9, tier - 1);
    this.enemies.push({ id: this.nextId++, kind: 'boss', x: WORLD_WIDTH * 0.5, y: -60, vx: 62, vy: 30, baseRadius: 48, hp, maxHp: hp, color: '#ff2e84', glow: 'rgba(255,46,132,0.85)', spikes: 16, rot: 0, rotSpeed: 1.0, hitFlash: 0, knockY: 0, scoreValue: 1800 * tier, dnaValue: 32 * tier, godChargeGain: 18, burnTimer: 0, freezeTimer: 0, acidStacks: 0, attackTimer: 2.2, telegraphTimer: 0, charging: false });
    this.showBanner(`БОСС-ШТАММ #${tier}`, 'Уклоняйся от залпов и бей в борт!', '#ff5ca3', 2.4);
  }

  private spawnShootableGatePair(): void {
    const innerL = WALL_MARGIN + 8;
    const mid = WORLD_WIDTH * 0.5;
    const gap = 8;
    const w = mid - innerL - gap * 0.5;
    const hitsBase = Math.max(2, Math.round(5 / (1 + this.getSkillLevel('gate_charge') * 0.45)));

    const makeGate = (x: number, preferSpecial: boolean): ShootableGate => {
      const canFuse = this.getAvailableFusion();
      if (preferSpecial && canFuse && Math.random() < 0.6) {
        return { id: this.nextId++, x, y: -52, w, h: 62, kind: 'fusion', element: canFuse, value: -2, maxValue: 1, chargeProgress: 0, hitsPerStep: hitsBase, label: `СИНТЕЗ ${ELEMENT_META[canFuse].short}`, hitFlash: 0, triggered: false };
      }
      const roll = Math.random();
      if (roll < 0.3) return { id: this.nextId++, x, y: -52, w, h: 62, kind: 'multiball', value: -1, maxValue: 3, chargeProgress: 0, hitsPerStep: hitsBase, label: 'ШАРЫ В ЗАЛП', hitFlash: 0, triggered: false };
      if (roll < 0.58) return { id: this.nextId++, x, y: -52, w, h: 62, kind: 'godcharge', value: 1, maxValue: 4, chargeProgress: 0, hitsPerStep: hitsBase, label: 'ЗАРЯД БОГА', hitFlash: 0, triggered: false };
      if (roll < 0.82) {
        const pool: BallElement[] = ['volt', 'acid', 'fire', 'cryo'];
        const picked = pool[Math.floor(Math.random() * pool.length)];
        return { id: this.nextId++, x, y: -52, w, h: 62, kind: 'element', element: picked, value: -1, maxValue: 2, chargeProgress: 0, hitsPerStep: hitsBase, label: `ГЕН ${ELEMENT_META[picked].short}`, hitFlash: 0, triggered: false };
      }
      return { id: this.nextId++, x, y: -52, w, h: 62, kind: 'damage', value: -1, maxValue: 4, chargeProgress: 0, hitsPerStep: hitsBase, label: 'УРОН ×%', hitFlash: 0, triggered: false };
    };

    const leftSpecial = Math.random() < 0.5;
    this.gates.push(makeGate(innerL, leftSpecial));
    this.gates.push(makeGate(mid + gap * 0.5, !leftSpecial));
  }

  private getAvailableFusion(): BallElement | null {
    const u = this.player.unlockedElements;
    const f = this.player.fusedElements;
    if (u.includes('volt') && u.includes('acid') && !f.includes('plasma')) return 'plasma';
    if (u.includes('fire') && !f.includes('pyro_swarm')) return 'pyro_swarm';
    if (u.includes('cryo') && u.includes('volt') && !f.includes('cryo_lance')) return 'cryo_lance';
    return null;
  }

  private updateGates(dt: number): void {
    const speed = this.godModeTimer > 0 ? 105 : 86;
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.y += speed * dt;
      g.hitFlash = Math.max(0, g.hitFlash - dt * 9);
      if (!g.triggered && this.player.x >= g.x - 10 && this.player.x <= g.x + g.w + 10 && Math.abs(this.player.y - g.y) < g.h * 0.5 + this.player.radius * 0.55) {
        g.triggered = true;
        for (const o of this.gates) if (o.id !== g.id && Math.abs(o.y - g.y) < 16) o.triggered = true;
        this.activateGate(g);
      }
      if (g.triggered || g.y > WORLD_HEIGHT + 70) this.gates.splice(i, 1);
    }
  }

  private chargeGateByBall(g: ShootableGate): void {
    g.hitFlash = 1;
    if (g.value >= g.maxValue) return;
    g.chargeProgress += 1 / g.hitsPerStep;
    if (g.chargeProgress >= 1) {
      g.chargeProgress = 0;
      g.value = g.value === -1 ? 1 : g.value + 1;
      this.audio.playPinballBounce(this.combo + g.value * 4, true);
    }
  }

  private activateGate(g: ShootableGate): void {
    const p = this.player;
    const pos = g.value > 0;
    const col = g.kind === 'fusion' ? '#a882ff' : g.kind === 'godcharge' ? '#ffd052' : pos ? '#3bf5b0' : '#ff5268';
    if (g.kind === 'multiball') p.volleySize = Math.max(1, Math.min(10, p.volleySize + g.value));
    else if (g.kind === 'damage') p.damage = Math.max(8, p.damage * (1 + g.value * 0.22));
    else if (g.kind === 'godcharge') {
      this.addGodCharge(6 + g.value * 4);
      p.damage *= 1.1;
    } else if (g.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + g.value);
      this.enemyBullets = [];
    } else if (g.kind === 'element' && g.element && pos) {
      if (!p.unlockedElements.includes(g.element)) p.unlockedElements.push(g.element);
      p.damage *= 1.12;
    } else if (g.kind === 'fusion' && g.element && pos) {
      if (!p.fusedElements.includes(g.element)) p.fusedElements.push(g.element);
      this.showBanner(`СИНТЕЗ: ${ELEMENT_META[g.element].name}!`, 'Новая гибридная стихия в залпе', ELEMENT_META[g.element].color, 2.4);
    }
    this.audio.playGate(g.kind === 'godcharge' || g.kind === 'fusion', g.kind === 'heal');
    this.texts.push({ x: p.x, y: p.y - 36, vy: -65, text: `${g.value > 0 ? `+${g.value}` : g.value} ${g.label}`, color: col, size: 15.5, life: 1.1, maxLife: 1.1 });
  }

  private addGodCharge(amount: number): void {
    if (this.godModeTimer > 0 || this.godRiserTimer > 0) return;
    this.godCharge = Math.min(100, this.godCharge + amount * (1 + this.getSkillLevel('fever_gain') * 0.3));
    if (this.godCharge >= 100) this.beginGodRiser();
  }

  private updateBalls(dt: number): void {
    const leftWall = WALL_MARGIN + 6;
    const rightWall = WORLD_WIDTH - WALL_MARGIN - 6;
    const wallSplitChance = this.getSkillLevel('wall_split') * 0.18;

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.balls.splice(i, 1);
        continue;
      }
      for (const [eid, cd] of b.hitCooldown) {
        if (cd - dt <= 0) b.hitCooldown.delete(eid);
        else b.hitCooldown.set(eid, cd - dt);
      }

      if (b.returning) {
        const dx = this.player.x - b.x;
        const dy = this.player.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        b.vx += ((dx / dist) * 780 - b.vx) * Math.min(1, dt * 9);
        b.vy += ((dy / dist) * 780 - b.vy) * Math.min(1, dt * 9);
        if (dist < this.player.radius + 26) {
          this.player.catchStreak = Math.min(8, this.player.catchStreak + 1);
          this.addGodCharge(0.35);
          this.balls.splice(i, 1);
          continue;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 8) b.trail.shift();

      if (b.x - b.radius < leftWall) {
        b.x = leftWall + b.radius;
        b.vx = Math.abs(b.vx);
        this.onWallBounce(b, 'left', wallSplitChance);
      } else if (b.x + b.radius > rightWall) {
        b.x = rightWall - b.radius;
        b.vx = -Math.abs(b.vx);
        this.onWallBounce(b, 'right', wallSplitChance);
      }
      if (b.y - b.radius < 12) {
        b.y = 12 + b.radius;
        b.vy = Math.abs(b.vy);
        this.consumeBounce(b);
      }
      if (b.y > WORLD_HEIGHT + 30) {
        this.balls.splice(i, 1);
        continue;
      }

      if (!b.returning && b.vy < 0) {
        for (const g of this.gates) {
          if (!g.triggered && b.x + b.radius > g.x && b.x - b.radius < g.x + g.w && b.y - b.radius < g.y + g.h * 0.5 && b.y + b.radius > g.y - g.h * 0.5) {
            if (!b.hitCooldown.has(g.id)) {
              b.hitCooldown.set(g.id, 0.25);
              this.chargeGateByBall(g);
            }
          }
        }
      }

      if (!b.returning) {
        for (const e of [...this.enemies]) {
          if (e.hp <= 0 || b.hitCooldown.has(e.id)) continue;
          const r = this.getEnemyVisualRadius(e) + b.radius;
          const dx = b.x - e.x;
          const dy = b.y - e.y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r * r) {
            b.hitCooldown.set(e.id, 0.12);
            this.damageEnemy(e, b.damage, b.element, Boolean(b.isGodBall));
            if (b.element === 'volt' || b.element === 'plasma') this.triggerChainLightning(e, b.damage * 0.55, 2, ELEMENT_META[b.element].color);
            if (b.element === 'acid' || b.element === 'plasma') e.acidStacks = Math.min(5, e.acidStacks + 1);
            if (b.pierceLeft > 0) b.pierceLeft -= 1;
            else {
              const dist = Math.sqrt(d2) || 1;
              const nx = dx / dist;
              const ny = dy / dist;
              const dot = b.vx * nx + b.vy * ny;
              if (dot < 0) {
                b.vx -= 2 * dot * nx;
                b.vy -= 2 * dot * ny;
              }
              this.audio.playPinballBounce(this.combo, false);
              this.consumeBounce(b);
              if (b.returning) break;
            }
          }
        }
      }
    }
  }

  private onWallBounce(b: RicochetBall, side: 'left' | 'right', splitChance: number): void {
    this.ripples.push({ side, y: b.y, strength: 1.0, color: ELEMENT_META[b.element].color });
    if (this.ripples.length > 24) this.ripples.shift();
    this.audio.playPinballBounce(this.combo, false);
    if (!b.isBaby && Math.random() < splitChance) {
      this.spawnBall(b.x, b.y, Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 0.5, b.element, true);
    }
    this.consumeBounce(b);
  }

  private consumeBounce(b: RicochetBall): void {
    b.bouncesLeft -= 1;
    if (b.bouncesLeft <= 0) {
      if (b.isBaby) b.life = 0;
      else b.returning = true;
    }
  }

  private triggerChainLightning(source: Enemy, dmg: number, count: number, color: string): void {
    let fx = source.x;
    let fy = source.y;
    const seen = new Set<number>([source.id]);
    for (let i = 0; i < count; i++) {
      let best: Enemy | null = null;
      let bestD2 = 150 * 150;
      for (const c of this.enemies) {
        if (c.hp <= 0 || seen.has(c.id)) continue;
        const d2 = (c.x - fx) ** 2 + (c.y - fy) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = c;
        }
      }
      if (!best) break;
      seen.add(best.id);
      if (this.arcs.length < 48) this.arcs.push({ x1: fx, y1: fy, x2: best.x, y2: best.y, color, life: 0.14, maxLife: 0.14 });
      fx = best.x;
      fy = best.y;
      this.damageEnemy(best, dmg, 'bio', false);
    }
  }

  public getEnemyVisualRadius(e: Enemy): number {
    return e.baseRadius * (1 + (1 - Math.max(0, e.hp) / e.maxHp) * 0.22);
  }

  private damageEnemy(e: Enemy, amount: number, element: BallElement, isCrit: boolean): void {
    if (e.hp <= 0) return;
    e.hp -= amount * (1 + e.acidStacks * 0.15);
    e.hitFlash = 1;
    this.spawnBurst(e.x, e.y, ELEMENT_META[element].color, 2, 110, false, true);
    if (e.hp <= 0) this.killEnemy(e, element, isCrit);
  }

  private killEnemy(e: Enemy, element: BallElement, isCrit: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);
    this.kills += 1;
    this.combo += 1;
    this.comboTimer = 2.8;
    this.score += Math.round(e.scoreValue * (this.godModeTimer > 0 ? 3 : 1));
    this.addGodCharge(e.godChargeGain);
    this.gems.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90, value: e.dnaValue, color: this.godModeTimer > 0 ? '#ffd25a' : '#52f7ff', magnetized: false, life: 14 });
    this.audio.playPop(this.combo, e.kind === 'boss' || e.kind === 'tank');
    this.spawnBurst(e.x, e.y, e.color, 10, 155, true, false);
    if (e.acidStacks > 0 || element === 'acid' || element === 'plasma') {
      for (const other of [...this.enemies]) {
        if (other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) <= 80 + other.baseRadius) {
          this.damageEnemy(other, 18 + this.player.damage * 0.8, 'bio', isCrit);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const minX = WALL_MARGIN + 16;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 16;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e || e.hp <= 0) continue;
      if (e.kind === 'spitter' && e.y > 120 && e.y < 380) {
        e.vy = 18;
        e.attackTimer -= dt;
        if (e.attackTimer <= 0.5 && e.attackTimer > 0) e.telegraphTimer = 0.5;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.0 + Math.random() * 0.6;
          e.telegraphTimer = 0;
          const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
          this.enemyBullets.push({ x: e.x, y: e.y + e.baseRadius, vx: Math.cos(ang) * 270, vy: Math.sin(ang) * 270, radius: 7.5, color: '#ff2644', life: 4.5 });
        }
      } else if (e.kind === 'charger' && !e.charging && e.y > 100 && e.y < 320) {
        e.vy = 14;
        e.attackTimer -= dt;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.charging = true;
            e.vy = 480;
          }
        } else if (e.attackTimer <= 0) {
          e.telegraphTimer = 0.72;
          this.audio.playWarningBeep();
        }
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.rot += e.rotSpeed * dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 9);
      if (e.x < minX + e.baseRadius) {
        e.x = minX + e.baseRadius;
        e.vx = Math.abs(e.vx);
      } else if (e.x > maxX - e.baseRadius) {
        e.x = maxX - e.baseRadius;
        e.vx = -Math.abs(e.vx);
      }
      if (Math.hypot(e.x - this.player.x, e.y - this.player.y) < this.getEnemyVisualRadius(e) + this.player.radius * 0.85 || e.y > WORLD_HEIGHT - 22) {
        if (this.godModeTimer > 0) this.damageEnemy(e, e.maxHp * 2, 'plasma', true);
        else {
          this.damagePlayer(1);
          this.enemies.splice(i, 1);
        }
      }
    }
  }

  private updateEnemyBullets(dt: number): void {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      eb.life -= dt;
      if (eb.life <= 0 || eb.y > WORLD_HEIGHT + 20) {
        this.enemyBullets.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(eb.x - this.player.x, eb.y - this.player.y);
      if (dist < eb.radius + this.player.radius * 0.72) {
        this.enemyBullets.splice(i, 1);
        if (this.godModeTimer <= 0) this.damagePlayer(1);
      } else if (!eb.grazed && dist < this.player.radius + 32 && this.godModeTimer <= 0) {
        eb.grazed = true;
        this.addGodCharge(1.8);
      }
    }
  }

  private updateGems(dt: number): void {
    const magnetR = 185 * (1 + this.getSkillLevel('magnet') * 0.55);
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      g.life -= dt;
      if (g.life <= 0) {
        this.gems.splice(i, 1);
        continue;
      }
      const dx = this.player.x - g.x;
      const dy = this.player.y - g.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < magnetR || this.godModeTimer > 0) g.magnetized = true;
      if (g.magnetized) {
        g.vx += ((dx / dist) * 800 - g.vx) * Math.min(1, dt * 11);
        g.vy += ((dy / dist) * 800 - g.vy) * Math.min(1, dt * 11);
      } else {
        g.vx *= Math.pow(0.2, dt);
        g.vy = g.vy * Math.pow(0.35, dt) + 140 * dt;
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (dist < this.player.radius + 14) {
        this.runDna += g.value;
        this.audio.playGemPickup(this.runDna);
        this.gems.splice(i, 1);
      }
    }
  }

  private damagePlayer(dmg: number): void {
    if (this.player.invulnTimer > 0 || this.godModeTimer > 0 || this.godRiserTimer > 0) return;
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.player.invulnTimer = 1.25;
    this.shake = 16;
    this.audio.playDamage();
    this.texts.push({ x: this.player.x, y: this.player.y - 38, vy: -60, text: `-${dmg} ♥ ЩИТ!`, color: '#ff4f6e', size: 16, life: 0.9, maxLife: 0.9 });
    if (this.player.hp <= 0) this.endRunToTree('ОБОЛОЧКА ПРОРВАНА · ПРОКАЧАЙСЯ В ДЕРЕВЕ');
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      pt.alpha = Math.max(0, pt.life / pt.maxLife);
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 11);
      sw.alpha -= dt * 2.5;
      if (sw.alpha <= 0.02) this.shockwaves.splice(i, 1);
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) this.arcs.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].y += this.texts[i].vy * dt;
      this.texts[i].life -= dt;
      if (this.texts[i].life <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].strength -= dt * 3.8;
      if (this.ripples[i].strength <= 0) this.ripples.splice(i, 1);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number, isBubble: boolean, isSpark: boolean): void {
    if (this.particles.length > 360) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.9);
      this.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, radius: isBubble ? 4 : 2.5, color, alpha: 1, life: 0.35, maxLife: 0.35, isBubble, isSpark });
    }
  }

  private showBanner(text: string, sub: string, color: string, dur: number): void {
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerColor = color;
    this.bannerTimer = dur;
  }
}
