import {
  ELEMENT_META,
  getSkillCost,
  SKILL_TREE,
  WALL_MARGIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { AdaptiveAudioEngine } from './audio';
import { platformSDK } from './sdk';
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

export class FeverCorridorEngine {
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

  // Dedicated GOD MODE (Riser -> Silence -> Multi-bar Drop + Mega-Beam!)
  public godCharge = 0; // 0..100
  public godRiserTimer = 0; // 0.95s dramatic slow-mo build-up before drop
  public godModeTimer = 0; // 11s+ pure invulnerable destruction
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
    this.meta = platformSDK.loadMeta();
    this.player = this.buildPlayerFromMeta();
    this.initBackgroundCells();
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
    const cost = getSkillCost(node, lvl);
    this.meta.dnaBank -= cost;
    this.meta.levels[id] = lvl + 1;
    platformSDK.saveMeta(this.meta);
    this.audio.playUpgradeClick(lvl + 1);
    return true;
  }

  public grantBonusDna(amount: number): void {
    this.meta.dnaBank += amount;
    platformSDK.saveMeta(this.meta);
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

    // Tighter base HP (3) so dodging red bullets & lunging chargers actually matters!
    const maxHp = 3 + magnetLvl;

    return {
      x: WORLD_WIDTH * 0.5,
      y: WORLD_HEIGHT - 88,
      targetX: WORLD_WIDTH * 0.5,
      aimAngle: -Math.PI / 2,
      radius: 20,
      hp: maxHp,
      maxHp,
      invulnTimer: 0,
      fireCooldown: 0.1,
      recoil: 0,
      volleySize: 2 + volleyLvl,
      damage: 12 * (1 + dmgLvl * 0.25),
      fireRate: 2.0 * (1 + rateLvl * 0.2),
      bounces: 4 + bounceLvl * 2,
      ballSpeed: 640,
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

    this.godCharge = 0; // earned slowly (~40-50s of intense fighting!)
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

    this.spawnPhalanxRow(7);
    this.spawnThreatPack(2);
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
    platformSDK.saveMeta(this.meta);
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

  // Manual trigger only when 100% full (or auto-triggers at 100%)
  public triggerGodModeEarly(): boolean {
    if (this.mode !== 'playing') return false;
    if (this.godModeTimer > 0 || this.godRiserTimer > 0) return false;
    if (this.godCharge < 100) return false;
    this.beginGodRiser();
    return true;
  }

  private beginGodRiser(): void {
    this.godCharge = 100;
    this.godRiserTimer = 0.95; // 0.95s snare roll + slow-mo vortex + 0.17s dead silence!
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

    // Vaporize all enemy bullets instantly on the drop!
    for (const eb of this.enemyBullets) {
      this.spawnBurst(eb.x, eb.y, '#ffd166', 4, 120, false, true);
    }
    this.enemyBullets = [];

    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 20,
      maxRadius: 540,
      color: '#ffd166',
      alpha: 1,
      lineWidth: 12,
    });

    // Spawn an explosive radial swarm of 10 oversized God-Mode balls!
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * 0.85 + (i / 9) * Math.PI * 0.7;
      this.spawnBall(this.player.x, this.player.y - 16, ang, this.pickBallElement(true), false, true);
    }

    // Flood the lane with a juicy God-Mode bonus horde so you shred 60+ enemies during the drop!
    this.spawnSwarmCloud(18);
    this.spawnPhalanxRow(9);

    this.showBanner(
      '★ РЕЖИМ БОГА · ДРОП! ★',
      `♪ ${this.audio.getCurrentDropName()} · НЕУЯЗВИМОСТЬ + МЕГА-ЛУЧ`,
      '#ffe066',
      2.8
    );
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

    // Dramatic slow-motion during the 0.95s pre-drop Riser!
    let dt = dtBase;
    if (this.godRiserTimer > 0) {
      this.godRiserTimer -= dtBase;
      dt = dtBase * 0.25;
      // Pull glowing golden particles inward toward player during build-up!
      if (Math.random() < 0.75) {
        const a = Math.random() * Math.PI * 2;
        const dist = 120 + Math.random() * 140;
        this.particles.push({
          x: this.player.x + Math.cos(a) * dist,
          y: this.player.y + Math.sin(a) * dist,
          vx: -Math.cos(a) * 420,
          vy: -Math.sin(a) * 420,
          radius: 3.2,
          color: '#ffd166',
          alpha: 1,
          life: 0.28,
          maxLife: 0.28,
          isSpark: true,
        });
      }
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

    // Active God Mode timer & Mega-Beam!
    if (this.godModeTimer > 0) {
      this.godModeTimer -= dtBase;
      this.updateGodModeMegaBeam(dtBase);
      if (this.godModeTimer <= 0) {
        this.godModeTimer = 0;
        this.player.invulnTimer = 1.6; // safe landing after drop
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
    // Vaporize any enemy bullets near player or inside the wide central beam!
    const beamHalfW = 46;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.abs(eb.x - this.player.x) < beamHalfW + eb.radius) {
        this.spawnBurst(eb.x, eb.y, '#ffe078', 4, 110, false, true);
        this.enemyBullets.splice(i, 1);
      }
    }

    // Continuous searing Mega-Beam damage ticks straight up the corridor!
    this.beamTick -= dt;
    if (this.beamTick <= 0) {
      this.beamTick = 0.08;
      const stormLvl = this.getSkillLevel('storm_power');
      const beamDmg = this.player.damage * (3.6 + stormLvl * 0.8);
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
    const lerp = 1 - Math.exp(-22 * dt);
    p.x += (p.targetX - p.x) * lerp;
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
    const rateMult = isGod ? 2.25 : 1.0;

    p.fireCooldown -= dt;
    if (p.fireCooldown <= 0) {
      p.fireCooldown = 1 / (p.fireRate * rateMult);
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
      const ang = p.aimAngle + t * spread;
      const el = this.pickBallElement(isGod);
      this.spawnBall(p.x + t * 14, p.y - p.radius * 0.6, ang, el, false, isGod);
    }
    if (p.catchStreak > 0) p.catchStreak = Math.max(0, p.catchStreak - 1);
  }

  private spawnBall(
    x: number,
    y: number,
    angle: number,
    element: BallElement,
    isBaby: boolean,
    isGodBall = false
  ): void {
    if (this.balls.length >= MAX_BALLS) return;
    const p = this.player;
    const stormLvl = this.getSkillLevel('storm_power');
    const catchLvl = this.getSkillLevel('catch_boost');

    const godMult = isGodBall ? 3.5 + stormLvl * 0.6 : 1.0;
    const catchMult = 1 + (p.catchStreak > 0 ? 0.25 * Math.max(1, catchLvl) : 0);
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
    const densityLvl = this.getSkillLevel('horde_density');
    const densityMult = 1 + densityLvl * 0.3;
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
        // Huge God-Mode fodder rush so the drop feels like total carnage!
        this.spawnSwarmCloud(Math.round(14 * densityMult));
        this.spawnPhalanxRow(8);
      } else if (roll < 0.38) {
        this.spawnPhalanxRow(Math.min(10, Math.round((6 + Math.floor(this.elapsed / 15)) * Math.min(1.4, densityMult))));
        if (this.elapsed > 6) this.spawnThreatPack(1 + Math.floor(this.elapsed / 22));
      } else if (roll < 0.72) {
        this.spawnSwarmCloud(Math.min(24, Math.round((11 + Math.floor(this.elapsed / 10)) * densityMult)));
        this.spawnThreatPack(2);
      } else {
        // Pressure wave: Chargers + Spitters + Armored Shield Row!
        this.spawnPhalanxRow(7);
        this.spawnThreatPack(2 + Math.floor(this.elapsed / 18));
      }
    }
  }

  private spawnThreatPack(count: number): void {
    const minX = WALL_MARGIN + 32;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 32;
    const hpScale = 1 + this.elapsed * 0.065 + Math.pow(this.elapsed / 35, 2);
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = minX + Math.random() * (maxX - minX);
      const y = -28 - Math.random() * 60;
      const kind: EnemyKind = Math.random() < 0.55 ? 'spitter' : 'charger';
      this.pushEnemy(kind, x, y, hpScale, 1.0);
    }
  }

  private spawnPhalanxRow(cols: number): void {
    const minX = WALL_MARGIN + 22;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 22;
    const step = (maxX - minX) / Math.max(1, cols - 1);
    const hpScale = 1 + this.elapsed * 0.065 + Math.pow(this.elapsed / 35, 2);
    const speedScale = 1 + this.elapsed * 0.005;

    for (let i = 0; i < cols; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = minX + i * step + (Math.random() - 0.5) * 6;
      const y = -24 - (i % 2) * 18;
      const roll = Math.random();
      let kind: EnemyKind = 'swarm';
      if (this.elapsed > 14 && roll > 0.78) kind = 'tank';
      else if (this.elapsed > 7 && roll > 0.54) kind = 'splitter';
      else if (roll > 0.3) kind = 'armored';
      this.pushEnemy(kind, x, y, hpScale, speedScale);
    }
  }

  private spawnSwarmCloud(count: number): void {
    const minX = WALL_MARGIN + 24;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 24;
    const center = minX + Math.random() * (maxX - minX);
    const hpScale = 1 + this.elapsed * 0.06;
    const speedScale = 1 + this.elapsed * 0.005;

    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = Math.max(minX, Math.min(maxX, center + (Math.random() - 0.5) * 185));
      const y = -20 - Math.random() * 120;
      const kind: EnemyKind = Math.random() < 0.78 ? 'swarm' : 'splitter';
      this.pushEnemy(kind, x, y, hpScale, speedScale);
    }
  }

  private pushEnemy(kind: EnemyKind, x: number, y: number, hpScale: number, speedScale: number): void {
    const densityLvl = this.getSkillLevel('horde_density');
    const dnaMult = 1 + densityLvl * 0.35;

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
      attackTimer: 1.4 + Math.random() * 1.4,
      telegraphTimer: 0,
      charging: false,
    };

    if (kind === 'spitter') {
      const hp = 190 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 36,
        vy: 74 * speedScale,
        baseRadius: 17.5,
        hp,
        maxHp: hp,
        color: '#ff3b5c',
        glow: 'rgba(255, 59, 92, 0.72)',
        spikes: 3,
        rotSpeed: 1.8,
        scoreValue: 85,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godChargeGain: 1.4,
        attackTimer: 1.1 + Math.random() * 0.8,
      });
    } else if (kind === 'charger') {
      const hp = 170 * hpScale;
      this.enemies.push({
        ...base,
        vx: 0,
        vy: 92 * speedScale,
        baseRadius: 16.5,
        hp,
        maxHp: hp,
        color: '#ff7a29',
        glow: 'rgba(255, 122, 41, 0.78)',
        spikes: 4,
        rotSpeed: 0,
        scoreValue: 95,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godChargeGain: 1.6,
        attackTimer: 0.9 + Math.random() * 0.6,
      });
    } else if (kind === 'swarm') {
      const hp = 85 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 34,
        vy: (82 + Math.random() * 28) * speedScale,
        baseRadius: 13 + Math.random() * 2.5,
        hp,
        maxHp: hp,
        color: '#ff5d78',
        glow: 'rgba(255, 93, 120, 0.58)',
        spikes: 8,
        rotSpeed: (Math.random() - 0.5) * 2.6,
        scoreValue: 25,
        dnaValue: Math.max(1, Math.round(1 * dnaMult)),
        godChargeGain: 0.45,
      });
    } else if (kind === 'armored') {
      const hp = 280 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 14,
        vy: (56 + Math.random() * 14) * speedScale,
        baseRadius: 19,
        hp,
        maxHp: hp,
        color: '#ff9654',
        glow: 'rgba(255, 150, 84, 0.55)',
        spikes: 6,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        scoreValue: 65,
        dnaValue: Math.max(2, Math.round(2 * dnaMult)),
        godChargeGain: 0.9,
      });
    } else if (kind === 'splitter') {
      const hp = 160 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 38,
        vy: (68 + Math.random() * 18) * speedScale,
        baseRadius: 17,
        hp,
        maxHp: hp,
        color: '#dd63ff',
        glow: 'rgba(221, 99, 255, 0.58)',
        spikes: 5,
        rotSpeed: (Math.random() - 0.5) * 2.2,
        scoreValue: 55,
        dnaValue: Math.max(2, Math.round(2 * dnaMult)),
        godChargeGain: 0.8,
      });
    } else {
      const hp = 560 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 12,
        vy: (44 + Math.random() * 10) * speedScale,
        baseRadius: 24,
        hp,
        maxHp: hp,
        color: '#80ff57',
        glow: 'rgba(128, 255, 87, 0.55)',
        spikes: 12,
        rotSpeed: (Math.random() - 0.5) * 0.9,
        scoreValue: 140,
        dnaValue: Math.max(5, Math.round(5 * dnaMult)),
        godChargeGain: 2.2,
      });
    }
  }

  private spawnBoss(tier: number): void {
    const hp = 3800 * Math.pow(2.0, tier - 1);
    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      x: WORLD_WIDTH * 0.5,
      y: -60,
      vx: 62,
      vy: 30,
      baseRadius: 48,
      hp,
      maxHp: hp,
      color: '#ff2e84',
      glow: 'rgba(255, 46, 132, 0.85)',
      spikes: 16,
      rot: 0,
      rotSpeed: 1.0,
      hitFlash: 0,
      knockY: 0,
      scoreValue: 1800 * tier,
      dnaValue: 32 * tier,
      godChargeGain: 18,
      burnTimer: 0,
      freezeTimer: 0,
      acidStacks: 0,
      attackTimer: 2.2,
      telegraphTimer: 0,
      charging: false,
    });
    this.showBanner(`БОСС-ШТАММ #${tier}`, 'Уклоняйся от залпов и бей в борт!', '#ff5ca3', 2.4);
  }

  private spawnShootableGatePair(): void {
    const innerL = WALL_MARGIN + 8;
    const mid = WORLD_WIDTH * 0.5;
    const gap = 8;
    const w = mid - innerL - gap * 0.5;
    const chargeLvl = this.getSkillLevel('gate_charge');
    const hitsBase = Math.max(2, Math.round(5 / (1 + chargeLvl * 0.45)));

    const makeGate = (x: number, preferSpecial: boolean): ShootableGate => {
      const canFuse = this.getAvailableFusion() !== null;
      if (preferSpecial && canFuse && Math.random() < 0.6) {
        const fuseEl = this.getAvailableFusion()!;
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 62,
          kind: 'fusion',
          element: fuseEl,
          value: -2,
          maxValue: 1,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: `СИНТЕЗ ${ELEMENT_META[fuseEl].short}`,
          hitFlash: 0,
          triggered: false,
        };
      }

      if (preferSpecial && this.player.hp <= 2 && Math.random() < 0.5) {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 62,
          kind: 'heal',
          value: 1,
          maxValue: 2,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: 'ЩИТ + КРИО',
          hitFlash: 0,
          triggered: false,
        };
      }

      const roll = Math.random();
      if (roll < 0.3) {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 62,
          kind: 'multiball',
          value: -1,
          maxValue: 3,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: 'ШАРЫ В ЗАЛП',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (roll < 0.58) {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 62,
          kind: 'godcharge',
          value: 1,
          maxValue: 4,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: 'ЗАРЯД БОГА',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (roll < 0.82) {
        const elemChoices: BallElement[] = ['volt', 'acid', 'fire', 'cryo'];
        const missing = elemChoices.filter((e) => !this.player.unlockedElements.includes(e));
        const picked = (missing.length > 0 ? missing : elemChoices)[
          Math.floor(Math.random() * (missing.length > 0 ? missing.length : elemChoices.length))
        ];
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 62,
          kind: 'element',
          element: picked,
          value: -1,
          maxValue: 2,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: `ГЕН ${ELEMENT_META[picked].short}`,
          hitFlash: 0,
          triggered: false,
        };
      }
      return {
        id: this.nextId++,
        x,
        y: -52,
        w,
        h: 62,
        kind: 'damage',
        value: -1,
        maxValue: 4,
        chargeProgress: 0,
        hitsPerStep: hitsBase,
        label: 'УРОН ×%',
        hitFlash: 0,
        triggered: false,
      };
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

      if (
        !g.triggered &&
        this.player.x >= g.x - 10 &&
        this.player.x <= g.x + g.w + 10 &&
        Math.abs(this.player.y - g.y) < g.h * 0.5 + this.player.radius * 0.55
      ) {
        g.triggered = true;
        for (const other of this.gates) {
          if (other.id !== g.id && Math.abs(other.y - g.y) < 16) other.triggered = true;
        }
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
      this.spawnBurst(g.x + g.w * 0.5, g.y, g.value > 0 ? '#4effb4' : '#ff9d3b', 10, 170, false, true);
    }
  }

  private activateGate(g: ShootableGate): void {
    const p = this.player;
    const positive = g.value > 0;
    const col =
      g.kind === 'fusion' ? '#ff66f5' : g.kind === 'godcharge' ? '#ffd052' : positive ? '#3bf5b0' : '#ff5268';

    if (g.kind === 'multiball') {
      p.volleySize = Math.max(1, Math.min(10, p.volleySize + g.value));
    } else if (g.kind === 'damage') {
      p.damage = Math.max(8, p.damage * (1 + g.value * 0.22));
    } else if (g.kind === 'godcharge') {
      this.addGodCharge(6 + g.value * 4);
      p.damage *= 1.1;
    } else if (g.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + g.value);
      for (const e of this.enemies) e.freezeTimer = 2.6;
      this.enemyBullets = [];
    } else if (g.kind === 'element' && g.element) {
      if (positive) {
        if (!p.unlockedElements.includes(g.element)) p.unlockedElements.push(g.element);
        p.damage *= 1.12;
      } else {
        p.damage = Math.max(8, p.damage * 0.9);
      }
    } else if (g.kind === 'fusion' && g.element) {
      if (positive) {
        if (!p.fusedElements.includes(g.element)) p.fusedElements.push(g.element);
        this.showBanner(`СИНТЕЗ: ${ELEMENT_META[g.element].name}!`, 'Новая гибридная стихия в залпе', ELEMENT_META[g.element].color, 2.4);
      }
    }

    this.audio.playGate(g.kind === 'godcharge' || g.kind === 'fusion', g.kind === 'heal');
    this.shake = Math.max(this.shake, positive ? 10 : 14);
    this.hitstop = 0.02;
    this.spawnBurst(this.player.x, this.player.y, col, 22, 230, false, true);
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 16,
      maxRadius: 200,
      color: col,
      alpha: 0.9,
      lineWidth: 5,
    });
    this.texts.push({
      x: this.player.x,
      y: this.player.y - 36,
      vy: -65,
      text: `${g.value > 0 ? `+${g.value}` : g.value} ${g.label}`,
      color: col,
      size: 15.5,
      life: 1.1,
      maxLife: 1.1,
    });
  }

  private addGodCharge(amount: number): void {
    if (this.godModeTimer > 0 || this.godRiserTimer > 0) return;
    const mult = 1 + this.getSkillLevel('fever_gain') * 0.3;
    this.godCharge = Math.min(100, this.godCharge + amount * mult);
    if (this.godCharge >= 100) {
      this.beginGodRiser();
    }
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
          this.spawnBurst(this.player.x, this.player.y, ELEMENT_META[b.element].color, 4, 100, false, true);
          this.balls.splice(i, 1);
          continue;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > (b.isBaby ? 5 : 9)) b.trail.shift();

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

      // God balls vaporize red enemy bullets on contact!
      if (b.isGodBall) {
        for (let k = this.enemyBullets.length - 1; k >= 0; k--) {
          const eb = this.enemyBullets[k];
          if (Math.hypot(eb.x - b.x, eb.y - b.y) < b.radius + eb.radius + 8) {
            this.spawnBurst(eb.x, eb.y, '#ffd166', 3, 90, false, true);
            this.enemyBullets.splice(k, 1);
          }
        }
      }

      // Balls PASS THROUGH shootable gates while charging them (never blocked by gates!)
      if (!b.returning && b.vy < 0) {
        for (const g of this.gates) {
          if (
            !g.triggered &&
            b.x + b.radius > g.x &&
            b.x - b.radius < g.x + g.w &&
            b.y - b.radius < g.y + g.h * 0.5 &&
            b.y + b.radius > g.y - g.h * 0.5
          ) {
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
            this.applyElementOnHit(b, e);

            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
            } else {
              const dist = Math.sqrt(d2) || 1;
              const nx = dx / dist;
              const ny = dy / dist;
              const dot = b.vx * nx + b.vy * ny;
              if (dot < 0) {
                b.vx -= 2 * dot * nx;
                b.vy -= 2 * dot * ny;
                const spd = Math.hypot(b.vx, b.vy) || 550;
                const ang = Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 0.24;
                b.vx = Math.cos(ang) * spd;
                b.vy = Math.sin(ang) * spd;
              }
              this.audio.playPinballBounce(this.combo, ELEMENT_META[b.element].isFusion || false);
              this.consumeBounce(b);
              if (b.returning) break;
            }
          }
        }
      }
    }
  }

  private onWallBounce(b: RicochetBall, side: 'left' | 'right', splitChance: number): void {
    this.ripples.push({ side, y: b.y, strength: b.isBaby ? 0.55 : 1.0, color: ELEMENT_META[b.element].color });
    if (this.ripples.length > 24) this.ripples.shift();
    this.audio.playPinballBounce(this.combo, false);
    this.spawnBurst(b.x, b.y, ELEMENT_META[b.element].color, 5, 130, false, true);

    if (!b.isBaby && (Math.random() < splitChance || b.element === 'pyro_swarm')) {
      const ang = Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 0.55;
      this.spawnBall(b.x, b.y, ang, b.element === 'pyro_swarm' ? 'fire' : b.element, true);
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

  private applyElementOnHit(b: RicochetBall, e: Enemy): void {
    if (b.element === 'volt' || b.element === 'plasma' || b.element === 'cryo_lance') {
      const chains = b.element === 'plasma' ? 4 : 2;
      this.triggerChainLightning(e, b.damage * 0.55, chains, ELEMENT_META[b.element].color);
    }
    if (b.element === 'fire' || b.element === 'pyro_swarm') {
      e.burnTimer = 2.6;
      if (b.element === 'pyro_swarm' && !b.isBaby && Math.random() < 0.45) {
        this.spawnBall(e.x, e.y, Math.random() * Math.PI * 2, 'fire', true);
      }
    }
    if (b.element === 'acid' || b.element === 'plasma') {
      e.acidStacks = Math.min(5, e.acidStacks + 1);
    }
    if (b.element === 'cryo' || b.element === 'cryo_lance') {
      e.freezeTimer = Math.max(e.freezeTimer, 1.8);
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
      if (this.arcs.length < 48) {
        this.arcs.push({ x1: fx, y1: fy, x2: best.x, y2: best.y, color, life: 0.14, maxLife: 0.14 });
      }
      fx = best.x;
      fy = best.y;
      this.damageEnemy(best, dmg, 'bio', false);
    }
  }

  public getEnemyVisualRadius(e: Enemy): number {
    const ratio = 1 - Math.max(0, e.hp) / e.maxHp;
    return e.baseRadius * (1 + ratio * 0.22);
  }

  private damageEnemy(e: Enemy, amount: number, element: BallElement, isCrit: boolean): void {
    if (e.hp <= 0) return;
    const finalDmg = amount * (1 + e.acidStacks * 0.15);
    e.hp -= finalDmg;
    e.hitFlash = 1;
    e.knockY = Math.min(9, e.knockY + (e.kind === 'boss' || e.charging ? 1 : 5));

    this.spawnBurst(e.x, e.y, ELEMENT_META[element].color, 2, 110, false, true);

    if (e.hp <= 0) {
      this.killEnemy(e, element, isCrit);
    } else if (this.texts.length < 55 && (isCrit || Math.random() < 0.18)) {
      this.texts.push({
        x: e.x + (Math.random() - 0.5) * 14,
        y: e.y - e.baseRadius * 0.5,
        vy: -44,
        text: `${Math.round(finalDmg)}`,
        color: isCrit ? '#ffe173' : '#d6faff',
        size: isCrit ? 13 : 10.5,
        life: 0.36,
        maxLife: 0.36,
      });
    }
  }

  private killEnemy(e: Enemy, element: BallElement, isCrit: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);

    this.kills += 1;
    this.combo += 1;
    this.comboTimer = 2.8;

    const godMult = this.godModeTimer > 0 ? 3.0 : 1.0;
    const gained = Math.round(e.scoreValue * godMult * (1 + Math.min(2.5, this.combo * 0.015)));
    this.score += gained;

    this.addGodCharge(e.godChargeGain);

    // Magnetic DNA Gems
    const gemCount = e.kind === 'boss' ? 16 : e.kind === 'tank' ? 3 : 1;
    const perGem = Math.max(1, Math.ceil(e.dnaValue / gemCount));
    for (let g = 0; g < gemCount; g++) {
      if (this.gems.length < 180) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * 110;
        this.gems.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          value: perGem,
          color: this.godModeTimer > 0 ? '#ffd25a' : '#52f7ff',
          magnetized: false,
          life: 14,
        });
      }
    }

    const isBig = e.kind === 'boss' || e.kind === 'tank' || e.kind === 'spitter' || e.kind === 'charger';
    this.audio.playPop(this.combo, isBig);
    this.spawnBurst(e.x, e.y, e.color, isBig ? 22 : 9, isBig ? 250 : 155, true, false);

    if (this.shockwaves.length < 60) {
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: e.baseRadius * 0.5,
        maxRadius: e.baseRadius * (e.kind === 'boss' ? 5.2 : e.acidStacks > 0 ? 3.4 : 2.3),
        color: e.acidStacks > 0 ? '#a8ff57' : this.godModeTimer > 0 ? '#ffd166' : e.color,
        alpha: isBig ? 0.95 : 0.65,
        lineWidth: isBig ? 5 : 2.2,
      });
    }

    if (e.kind === 'boss') {
      this.shake = 24;
      this.hitstop = 0.05;
      this.showBanner('БОСС-ШТАММ ПОВЕРЖЕН!', '+БОНУС ДНК И ЗАРЯД БОГА', '#ffe066', 2.0);
    } else if (this.godModeTimer > 0) {
      this.shake = Math.max(this.shake, 3.5);
    }

    if (e.kind === 'splitter' && this.enemies.length < MAX_ENEMIES - 2) {
      const hpScale = 1 + this.elapsed * 0.04;
      for (let s = -1; s <= 1; s += 2) {
        this.pushEnemy('swarm', e.x + s * 16, e.y - 6, hpScale * 0.65, 1.18);
      }
    }

    if (e.acidStacks > 0 || element === 'acid' || element === 'plasma' || e.kind === 'tank') {
      const blastR = 68 + e.acidStacks * 14 + (e.kind === 'tank' ? 35 : 0);
      const splashDmg = (18 + this.player.damage * 0.9) * (this.godModeTimer > 0 ? 1.6 : 1.0);
      for (const other of [...this.enemies]) {
        if (other.hp <= 0) continue;
        if (Math.hypot(other.x - e.x, other.y - e.y) <= blastR + other.baseRadius) {
          this.damageEnemy(other, splashDmg, 'bio', isCrit);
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

      const slow = e.freezeTimer > 0 ? 0.32 : 1.0;
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        if (Math.random() < dt * 4) {
          this.damageEnemy(e, this.player.damage * 0.35, 'fire', false);
          if (e.hp <= 0) continue;
        }
      }

      // ---- SPECIAL ENEMY COMBAT AI (Spitters, Chargers, Boss!) ----
      if (e.kind === 'spitter' && e.y > 120 && e.y < 380) {
        e.vy = 18;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0.5 && e.attackTimer > 0) {
          e.telegraphTimer = 0.5;
        }
        if (e.attackTimer <= 0) {
          e.attackTimer = 1.65 + Math.random() * 0.55;
          e.telegraphTimer = 0;
          const baseAng = Math.atan2(this.player.y - e.y, this.player.x - e.x);
          const shots = this.wave >= 2 ? [-0.14, 0.14] : [0];
          for (const off of shots) {
            const ang = baseAng + off;
            this.enemyBullets.push({
              x: e.x,
              y: e.y + e.baseRadius,
              vx: Math.cos(ang) * 320,
              vy: Math.sin(ang) * 320,
              radius: 6.5,
              color: '#ff3b5c',
              life: 4.0,
            });
          }
        }
      } else if (e.kind === 'charger' && !e.charging && e.y > 100 && e.y < 320) {
        e.vy = 14;
        e.attackTimer -= dt * slow;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.charging = true;
            e.vy = 620;
            e.vx = 0;
          }
        } else if (e.attackTimer <= 0) {
          e.telegraphTimer = 0.55;
          this.audio.playWarningBeep();
        } else {
          e.x += Math.sign(this.player.x - e.x) * Math.min(Math.abs(this.player.x - e.x), 110 * dt);
        }
      } else if (e.kind === 'boss' && e.y > 175) {
        e.vy = Math.sin(this.elapsed * 1.4) * 18;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.5;
          // Radial 7-orb bullet-hell fan!
          for (let k = -3; k <= 3; k++) {
            const ang = Math.PI / 2 + k * 0.22;
            this.enemyBullets.push({
              x: e.x,
              y: e.y + e.baseRadius * 0.7,
              vx: Math.cos(ang) * 240,
              vy: Math.sin(ang) * 240,
              radius: 7.5,
              color: '#ff3b8e',
              life: 4.5,
            });
          }
        }
      }

      const knock = e.knockY > 0 ? -e.knockY * 14 : 0;
      e.knockY = Math.max(0, e.knockY - dt * 28);

      e.x += e.vx * dt * slow;
      e.y += (e.vy * slow + knock) * dt;
      e.rot += e.rotSpeed * dt * slow;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 9);

      const r = e.baseRadius;
      if (e.x < minX + r) {
        e.x = minX + r;
        e.vx = Math.abs(e.vx);
      } else if (e.x > maxX - r) {
        e.x = maxX - r;
        e.vx = -Math.abs(e.vx);
      }

      // Collision with player or bottom membrane
      const pDist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (pDist < this.getEnemyVisualRadius(e) + this.player.radius * 0.85 || e.y > WORLD_HEIGHT - 22) {
        if (this.godModeTimer > 0) {
          // In God Mode you literally ram and OBLITERATE enemies!
          this.damageEnemy(e, e.maxHp * 2, 'plasma', true);
        } else {
          this.damagePlayer(e.kind === 'boss' ? 2 : 1);
          if (e.kind !== 'boss') {
            this.spawnBurst(e.x, e.y, e.color, 10, 150, true, false);
            this.enemies.splice(i, 1);
          }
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

      if (eb.life <= 0 || eb.y > WORLD_HEIGHT + 20 || eb.x < WALL_MARGIN || eb.x > WORLD_WIDTH - WALL_MARGIN) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(eb.x - this.player.x, eb.y - this.player.y);
      if (dist < eb.radius + this.player.radius * 0.72) {
        this.enemyBullets.splice(i, 1);
        if (this.godModeTimer <= 0) {
          this.damagePlayer(1);
        }
      } else if (!eb.grazed && dist < this.player.radius + 32 && this.godModeTimer <= 0) {
        eb.grazed = true;
        this.addGodCharge(1.8);
        this.score += 50;
        if (this.texts.length < 55) {
          this.texts.push({
            x: this.player.x,
            y: this.player.y - 30,
            vy: -55,
            text: 'GRAZE +2%',
            color: '#ffd166',
            size: 11.5,
            life: 0.5,
            maxLife: 0.5,
          });
        }
      }
    }
  }

  private updateGems(dt: number): void {
    const magnetLvl = this.getSkillLevel('magnet');
    const magnetRadius = 185 * (1 + magnetLvl * 0.55) * (this.godModeTimer > 0 ? 2.2 : 1.0);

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

      if (dist < magnetRadius || this.godModeTimer > 0) g.magnetized = true;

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
    this.player.invulnTimer = 0.9;
    this.combo = Math.floor(this.combo * 0.5);
    this.shake = 18;
    this.audio.playDamage();
    this.spawnBurst(this.player.x, this.player.y, '#ff3b5c', 22, 240, false, true);

    if (this.player.hp <= 0) {
      this.endRunToTree('ОБОЛОЧКА ПРОРВАНА · ПРОКАЧАЙСЯ В ДЕРЕВЕ');
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.15, dt);
      pt.vy *= Math.pow(0.15, dt);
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

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    isBubble: boolean,
    isSpark: boolean
  ): void {
    if (this.particles.length > 380) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.9);
      const maxLife = 0.22 + Math.random() * 0.34;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        radius: isBubble ? 2.5 + Math.random() * 5.2 : 1.8 + Math.random() * 2.8,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        isBubble,
        isSpark,
      });
    }
  }

  private showBanner(text: string, sub: string, color: string, dur: number): void {
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerColor = color;
    this.bannerTimer = dur;
  }
}
