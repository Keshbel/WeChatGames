import {
  ELEMENT_META,
  getSkillCost,
  SECTOR_DURATION_SEC,
  SKILL_TREE,
  WALL_MARGIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { AdaptiveAudioEngine } from './audio';
import { platformSDK } from '../platform/sdk';
import type {
  BallElement,
  DnaGem,
  Enemy,
  EnemyKind,
  EnemyProjectile,
  FloatingText,
  GameSnapshot,
  GateKind,
  LightningArc,
  MetaSaveData,
  Particle,
  PlayerState,
  Projectile,
  Shockwave,
  ShootableGate,
  WallRipple,
} from './types';

const MAX_SHOTS = 110;
const MAX_ENEMIES = 120;

export class FeverCorridorEngine {
  public mode: 'title' | 'playing' | 'tree' = 'title';
  public meta: MetaSaveData;
  public player: PlayerState;

  public shots: Projectile[] = [];
  public enemies: Enemy[] = [];
  public enemyBullets: EnemyProjectile[] = [];
  public gates: ShootableGate[] = [];
  public gems: DnaGem[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public arcs: LightningArc[] = [];
  public texts: FloatingText[] = [];
  public ripples: WallRipple[] = [];

  public elapsed = 0;
  public score = 0;
  public runDna = 0;
  public kills = 0;
  public combo = 0;
  public comboTimer = 0;
  public wave = 1;
  public bossSpawned = false;

  // Scripted 1-2 God Modes per 2-minute Sector!
  public godCharge = 0; // 0..100
  public godRiserTimer = 0;
  public godModeTimer = 0;
  public godModesUsed = 0;
  public godCooldown = 0;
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

  private spawnTimer = 0.4;
  private gateTimer = 8.0;
  private nextId = 1;
  private audio: AdaptiveAudioEngine;

  constructor(audio: AdaptiveAudioEngine) {
    this.audio = audio;
    this.meta = platformSDK.loadMeta();
    this.player = this.buildPlayerFromMeta();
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
    const pierceLvl = this.getSkillLevel('pierce_mod');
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
      y: WORLD_HEIGHT - 102,
      targetX: WORLD_WIDTH * 0.5,
      aimAngle: -Math.PI / 2,
      radius: 26,
      hp: maxHp,
      maxHp,
      invulnTimer: 0,
      fireCooldown: 0.08,
      recoil: 0,
      // CRISP DIRECT SHOOTING BY DEFAULT (KORRIDOR feel)!
      // Ricochet (bounces > 0) is unlocked as a modifier via Gates or the Evolution Tree!
      volleySize: 2 + volleyLvl,
      damage: 18 * (1 + dmgLvl * 0.24),
      fireRate: 3.4 * (1 + rateLvl * 0.18),
      bounces: bounceLvl * 2,
      pierce: pierceLvl,
      ballSpeed: 900,
      unlockedElements: unlocked,
      fusedElements: fused,
    };
  }

  public startRun(): void {
    this.player = this.buildPlayerFromMeta();
    this.shots = [];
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
    this.bossSpawned = false;

    this.godCharge = 0;
    this.godRiserTimer = 0;
    this.godModeTimer = 0;
    this.godModesUsed = 0;
    this.godCooldown = 0;
    this.godFlash = 0;
    this.beamTick = 0;

    this.shake = 0;
    this.hitstop = 0;
    this.spawnTimer = 0.5;
    this.gateTimer = 7.5;

    this.audio.unlockAndStart();
    this.audio.setMusicMode('combat', 1);
    this.showBanner('СЕКТОР 01 · ОЧИСТИ СОСУД', '2 минуты до Мега-Патогена · собирай модификаторы в воротах', '#5ff7ff', 2.6);

    // Friendly confident opener wave so player feels powerful right away!
    this.spawnRow(4, ['swarm', 'swarm', 'swarm', 'swarm']);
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
    const minX = WALL_MARGIN + this.player.radius + 10;
    const maxX = WORLD_WIDTH - WALL_MARGIN - this.player.radius - 10;
    this.player.targetX = Math.max(minX, Math.min(maxX, worldX));
  }

  public nudgeMove(dx: number): void {
    const minX = WALL_MARGIN + this.player.radius + 10;
    const maxX = WORLD_WIDTH - WALL_MARGIN - this.player.radius - 10;
    this.player.targetX = Math.max(minX, Math.min(maxX, this.player.targetX + dx));
  }

  private beginGodRiser(): void {
    this.godCharge = 100;
    this.godRiserTimer = 0.95;
    this.godModesUsed += 1;
    this.audio.setMusicMode('riser', this.wave);
    this.showBanner('⚡ РЕЖИМ БОГА · ПОДГОТОВКА К ДРОПУ...', `♪ ${this.audio.getCurrentDropName()}`, '#ffcf54', 1.0);
  }

  private igniteGodModeDrop(): void {
    const stormLvl = this.getSkillLevel('storm_power');
    this.godModeTimer = 11.5 + stormLvl * 2.5;
    this.godCharge = 0;
    this.godFlash = 1.0;
    this.shake = 26;
    this.hitstop = 0.045;
    this.audio.setMusicMode('godmode', this.wave);

    for (const eb of this.enemyBullets) {
      this.spawnBurst(eb.x, eb.y, 0xffd166, 5, 130, true);
    }
    this.enemyBullets = [];

    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 20,
      maxRadius: 620,
      color: 0xffd166,
      alpha: 1,
      lineWidth: 12,
    });

    // Special God-Mode bonus horde rush so you obliterate 40+ enemies during the drop!
    this.spawnSwarmCluster(14);
    this.spawnRow(7, ['swarm', 'armored', 'swarm', 'splitter', 'swarm', 'armored', 'swarm']);

    this.showBanner(
      `★ РЕЖИМ БОГА #${this.godModesUsed} · ДРОП! ★`,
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
      shotCount: this.shots.length,
      combo: this.combo,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      godCharge: Math.min(100, this.godCharge),
      godModeActive: this.godModeTimer > 0,
      godRiserActive: this.godRiserTimer > 0,
      godTimeLeft: Math.max(0, this.godModeTimer),
      godModesUsed: this.godModesUsed,
      dropTrackName: this.audio.getCurrentDropName(),
      hasCustomCombat: this.audio.hasCustomCombat(),
      hasCustomDrop: this.audio.hasCustomDrop(),
      bpm: this.audio.getCurrentBpm(),
      wave: this.wave,
      stageProgress: Math.min(1, this.elapsed / SECTOR_DURATION_SEC),
      bossActive: this.enemies.some((e) => e.kind === 'boss'),
      bouncesActive: this.player.bounces,
      elements: [...this.player.unlockedElements],
      fused: [...this.player.fusedElements],
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      bannerColor: this.bannerColor,
      bannerVisible: this.bannerTimer > 0 && this.mode === 'playing',
    };
  }

  public update(rawDt: number): void {
    const dtBase = Math.min(0.05, rawDt);
    if (this.mode !== 'playing') return;

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dtBase);
      this.shake = Math.max(0, this.shake - dtBase * 42);
      return;
    }

    let dt = dtBase;
    if (this.godRiserTimer > 0) {
      this.godRiserTimer -= dtBase;
      dt = dtBase * 0.24;
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        const dist = 130 + Math.random() * 140;
        this.particles.push({
          x: this.player.x + Math.cos(a) * dist,
          y: this.player.y + Math.sin(a) * dist,
          vx: -Math.cos(a) * 440,
          vy: -Math.sin(a) * 440,
          radius: 3.4,
          color: 0xffd166,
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
    this.wave = 1 + Math.floor(this.elapsed / 24);
    this.shake = Math.max(0, this.shake - dtBase * 44);
    this.godFlash = Math.max(0, this.godFlash - dtBase * 1.9);
    this.godCooldown = Math.max(0, this.godCooldown - dtBase);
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
        this.godCooldown = 26; // ensures strictly 1-2 God Modes per 2-minute sector!
        this.player.invulnTimer = 1.8;
        this.audio.setMusicMode('combat', this.wave);
        this.showBanner('РЕЖИМ БОГА ЗАВЕРШЁН', 'Держи строй — приближается следующая волна', '#5ff7ff', 1.8);
      }
    }

    this.updatePlayer(dt);
    this.updateScriptedSpawners(dt);
    this.updateGates(dt);
    this.updateShots(dt);
    this.updateEnemies(dt);
    this.updateEnemyBullets(dt);
    this.updateGems(dt);
    this.updateEffects(dt);
  }

  private updateGodModeMegaBeam(dt: number): void {
    const beamHalfW = 54;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const eb = this.enemyBullets[i];
      if (Math.abs(eb.x - this.player.x) < beamHalfW + eb.radius) {
        this.spawnBurst(eb.x, eb.y, 0xffe078, 4, 120, true);
        this.enemyBullets.splice(i, 1);
      }
    }

    this.beamTick -= dt;
    if (this.beamTick <= 0) {
      this.beamTick = 0.08;
      const stormLvl = this.getSkillLevel('storm_power');
      const beamDmg = this.player.damage * (3.2 + stormLvl * 0.8);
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

    // Direct clean straight-up aim by default!
    // When player unlocks RICOCHET modifier, aiming toward side walls lets you bank shots!
    if (p.bounces > 0 && this.pointerActive && this.pointerWorldY < p.y - 70) {
      const rawAng = Math.atan2(this.pointerWorldY - p.y, this.pointerWorldX - p.x);
      const clamped = Math.max(-Math.PI * 0.78, Math.min(-Math.PI * 0.22, rawAng));
      p.aimAngle += (clamped - p.aimAngle) * Math.min(1, dt * 15);
    } else {
      p.aimAngle += (-Math.PI / 2 - p.aimAngle) * Math.min(1, dt * 14);
    }

    const isGod = this.godModeTimer > 0;
    const rateMult = isGod ? 2.1 : 1.0;

    p.fireCooldown -= dt;
    if (p.fireCooldown <= 0) {
      p.fireCooldown = 1 / (p.fireRate * rateMult);
      p.recoil = 1;
      this.fireVolley(isGod);
      this.audio.playShot(isGod);
    }
  }

  private pickElement(isGod: boolean): BallElement {
    const p = this.player;
    if (p.fusedElements.length > 0 && Math.random() < (isGod ? 0.75 : 0.45)) {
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
    const count = Math.min(9, p.volleySize + (isGod ? 2 : 0));
    const hasRicochet = p.bounces > 0;
    const spread = hasRicochet ? Math.min(0.3, (count - 1) * 0.06) : Math.min(0.12, (count - 1) * 0.025);

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      const ang = p.aimAngle + t * spread;
      const offsetX = t * Math.min(34, count * 10);
      this.spawnShot(p.x + offsetX, p.y - p.radius * 0.75, ang, this.pickElement(isGod), isGod);
    }
  }

  private spawnShot(x: number, y: number, angle: number, element: BallElement, isGodShot: boolean): void {
    if (this.shots.length >= MAX_SHOTS) return;
    const p = this.player;
    const stormLvl = this.getSkillLevel('storm_power');
    const godMult = isGodShot ? 2.4 + stormLvl * 0.45 : 1.0;
    const fusionMult = ELEMENT_META[element].isFusion ? 1.45 : 1.0;
    const spd = p.bounces > 0 ? 740 : p.ballSpeed;

    this.shots.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      radius: isGodShot ? 8.5 : ELEMENT_META[element].isFusion ? 7.5 : 6.0,
      damage: p.damage * godMult * fusionMult,
      element,
      bouncesLeft: p.bounces + (isGodShot ? 2 : 0),
      pierceLeft: p.pierce + (isGodShot ? 2 : 0) + (element === 'cryo_lance' ? 3 : 0),
      isGodShot,
      trail: [{ x, y }],
      hitCooldown: new Map(),
      life: p.bounces > 0 ? 4.2 : 1.6,
    });
  }

  // ---- SCRIPTED 2-MINUTE SECTOR CURVE ----
  private updateScriptedSpawners(dt: number): void {
    const isGod = this.godModeTimer > 0;

    // Gates every ~11s (first gate at 7.5s)
    this.gateTimer -= dt;
    if (this.gateTimer <= 0 && !this.bossSpawned) {
      this.gateTimer = 11.5;
      this.spawnUniqueGatePair();
    }

    // Scripted Boss Finale at 112 seconds!
    if (this.elapsed >= SECTOR_DURATION_SEC - 8 && !this.bossSpawned) {
      this.bossSpawned = true;
      this.spawnBoss();
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.enemies.length >= MAX_ENEMIES) return;

    if (isGod) {
      // God Mode fodder fiesta!
      this.spawnTimer = 0.85;
      this.spawnSwarmCluster(9);
      return;
    }

    if (this.bossSpawned) {
      // Light support adds during Boss fight
      this.spawnTimer = 4.2;
      this.spawnSwarmCluster(5);
      return;
    }

    // Smooth, fair 3-phase difficulty curve!
    if (this.elapsed < 28) {
      // Phase 1 (0:00 - 0:28): Smooth warmup, learn gates & feel crisp direct shooting
      this.spawnTimer = 2.15;
      if (Math.random() < 0.65) {
        this.spawnRow(5, ['swarm', 'swarm', 'armored', 'swarm', 'swarm']);
      } else {
        this.spawnSwarmCluster(6);
      }
    } else if (this.elapsed < 68) {
      // Phase 2 (0:28 - 1:08): First Spitters, Chargers & Splitters enter -> builds to God Mode #1!
      this.spawnTimer = 1.95;
      const r = Math.random();
      if (r < 0.4) {
        this.spawnRow(6, ['swarm', 'armored', 'splitter', 'splitter', 'armored', 'swarm']);
      } else if (r < 0.75) {
        this.spawnSwarmCluster(8);
        this.spawnSpecialist(Math.random() < 0.6 ? 'spitter' : 'charger');
      } else {
        this.spawnRow(5, ['armored', 'swarm', 'tank', 'swarm', 'armored']);
      }
    } else {
      // Phase 3 (1:08 - 1:52): High-stakes climax push toward Boss & God Mode #2!
      this.spawnTimer = 1.65;
      const r = Math.random();
      if (r < 0.45) {
        this.spawnRow(7, ['armored', 'splitter', 'swarm', 'tank', 'swarm', 'splitter', 'armored']);
        this.spawnSpecialist('spitter');
      } else {
        this.spawnSwarmCluster(11);
        this.spawnSpecialist('charger');
        if (Math.random() < 0.5) this.spawnSpecialist('spitter');
      }
    }
  }

  private spawnRow(cols: number, pattern: EnemyKind[]): void {
    const minX = WALL_MARGIN + 34;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 34;
    const step = (maxX - minX) / Math.max(1, cols - 1);
    const hpScale = 1 + this.elapsed * 0.018;
    for (let i = 0; i < cols; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const kind = pattern[i % pattern.length];
      this.pushEnemy(kind, minX + i * step, -30 - (i % 2) * 20, hpScale);
    }
  }

  private spawnSwarmCluster(count: number): void {
    const minX = WALL_MARGIN + 40;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 40;
    const cx = minX + Math.random() * (maxX - minX);
    const hpScale = 1 + this.elapsed * 0.017;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = Math.max(minX, Math.min(maxX, cx + (Math.random() - 0.5) * 220));
      this.pushEnemy(Math.random() < 0.8 ? 'swarm' : 'splitter', x, -26 - Math.random() * 100, hpScale);
    }
  }

  private spawnSpecialist(kind: 'spitter' | 'charger'): void {
    if (this.enemies.length >= MAX_ENEMIES) return;
    const minX = WALL_MARGIN + 52;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 52;
    const hpScale = 1 + this.elapsed * 0.018;
    this.pushEnemy(kind, minX + Math.random() * (maxX - minX), -36, hpScale);
  }

  private pushEnemy(kind: EnemyKind, x: number, y: number, hpScale: number): void {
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
      attackTimer: 1.8 + Math.random() * 0.9,
      telegraphTimer: 0,
      charging: false,
    };

    if (kind === 'swarm') {
      const hp = 36 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 26,
        vy: 62 + Math.random() * 18,
        baseRadius: 19,
        hp,
        maxHp: hp,
        color: '#ff4d72',
        rotSpeed: (Math.random() - 0.5) * 1.8,
        scoreValue: 25,
        dnaValue: Math.max(1, Math.round(1 * dnaMult)),
        godChargeGain: 1.0,
      });
    } else if (kind === 'armored') {
      const hp = 115 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 12,
        vy: 44 + Math.random() * 10,
        baseRadius: 25,
        hp,
        maxHp: hp,
        color: '#ff9642',
        rotSpeed: (Math.random() - 0.5) * 0.8,
        scoreValue: 65,
        dnaValue: Math.max(2, Math.round(2 * dnaMult)),
        godChargeGain: 2.0,
      });
    } else if (kind === 'splitter') {
      const hp = 72 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 30,
        vy: 56 + Math.random() * 12,
        baseRadius: 21,
        hp,
        maxHp: hp,
        color: '#e05cff',
        rotSpeed: (Math.random() - 0.5) * 1.6,
        scoreValue: 55,
        dnaValue: Math.max(2, Math.round(2 * dnaMult)),
        godChargeGain: 1.6,
      });
    } else if (kind === 'spitter') {
      const hp = 85 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 28,
        vy: 60,
        baseRadius: 24,
        hp,
        maxHp: hp,
        color: '#ff3366',
        rotSpeed: 1.2,
        scoreValue: 85,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godChargeGain: 2.4,
      });
    } else if (kind === 'charger') {
      const hp = 78 * hpScale;
      this.enemies.push({
        ...base,
        vx: 0,
        vy: 74,
        baseRadius: 23,
        hp,
        maxHp: hp,
        color: '#ff7024',
        rotSpeed: 0,
        scoreValue: 90,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godChargeGain: 2.5,
      });
    } else {
      const hp = 210 * hpScale;
      this.enemies.push({
        ...base,
        vx: (Math.random() - 0.5) * 10,
        vy: 36,
        baseRadius: 30,
        hp,
        maxHp: hp,
        color: '#ff3878',
        rotSpeed: (Math.random() - 0.5) * 0.6,
        scoreValue: 140,
        dnaValue: Math.max(5, Math.round(5 * dnaMult)),
        godChargeGain: 3.5,
      });
    }
  }

  private spawnBoss(): void {
    const hp = 1850;
    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      x: WORLD_WIDTH * 0.5,
      y: -75,
      vx: 62,
      vy: 32,
      baseRadius: 64,
      hp,
      maxHp: hp,
      color: '#ff2e84',
      rot: 0,
      rotSpeed: 0.55,
      hitFlash: 0,
      knockY: 0,
      scoreValue: 2500,
      dnaValue: 80,
      godChargeGain: 0,
      burnTimer: 0,
      freezeTimer: 0,
      acidStacks: 0,
      attackTimer: 2.4,
      telegraphTimer: 0,
      charging: false,
    });
    this.showBanner('⚠ ФИНАЛ СЕКТОРА · МЕГА-ПАТОГЕН ⚠', 'Уничтожь босса и забери +80 ДНК!', '#ff5ca3', 2.8);
  }

  // ---- GUARANTEED DISTINCT GATE PAIRS (NEVER DUPLICATE WALLS!) ----
  private spawnUniqueGatePair(): void {
    const innerL = WALL_MARGIN + 10;
    const mid = WORLD_WIDTH * 0.5;
    const gap = 12;
    const w = mid - innerL - gap * 0.5;
    const hitsBase = Math.max(2, Math.round(4 / (1 + this.getSkillLevel('gate_charge') * 0.5)));

    const candidateKinds: GateKind[] = ['multiball', 'ricochet', 'damage', 'element'];
    if (this.godModesUsed < 2 && this.godCooldown <= 0) candidateKinds.push('godcharge');
    if (this.player.hp < this.player.maxHp) candidateKinds.push('heal');

    // Shuffle and pick 2 STRICTLY DIFFERENT kinds!
    for (let i = candidateKinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidateKinds[i], candidateKinds[j]] = [candidateKinds[j], candidateKinds[i]];
    }

    let leftKind: GateKind = candidateKinds[0];
    let rightKind: GateKind = candidateKinds[1];

    // If a Fusion is available, make one side Fusion guaranteed!
    const fuseEl = this.getAvailableFusion();
    if (fuseEl && Math.random() < 0.65) {
      rightKind = 'fusion';
      if (leftKind === 'fusion') leftKind = 'multiball';
    }

    const buildGate = (x: number, kind: GateKind): ShootableGate => {
      if (kind === 'fusion' && fuseEl) {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          element: fuseEl,
          value: -1,
          maxValue: 1,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: `СИНТЕЗ ${ELEMENT_META[fuseEl].short}`,
          hitFlash: 0,
          triggered: false,
        };
      }
      if (kind === 'ricochet') {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          value: 2,
          maxValue: 6,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: '⤮ РИКОШЕТ-МОД',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (kind === 'multiball') {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          value: -1,
          maxValue: 3,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: 'ПОТОКИ ЗАЛПА',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (kind === 'godcharge') {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          value: 1,
          maxValue: 3,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: 'ЗАРЯД БОГА',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (kind === 'heal') {
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          value: 1,
          maxValue: 2,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: '♥ ЩИТ + КРИО',
          hitFlash: 0,
          triggered: false,
        };
      }
      if (kind === 'element') {
        const pool: BallElement[] = ['volt', 'acid', 'fire', 'cryo'];
        const missing = pool.filter((e) => !this.player.unlockedElements.includes(e));
        const el = (missing.length > 0 ? missing : pool)[Math.floor(Math.random() * (missing.length || pool.length))];
        return {
          id: this.nextId++,
          x,
          y: -52,
          w,
          h: 64,
          kind,
          element: el,
          value: 1,
          maxValue: 2,
          chargeProgress: 0,
          hitsPerStep: hitsBase,
          label: `ГЕН ${ELEMENT_META[el].name.toUpperCase()}`,
          hitFlash: 0,
          triggered: false,
        };
      }
      return {
        id: this.nextId++,
        x,
        y: -52,
        w,
        h: 64,
        kind: 'damage',
        value: -1,
        maxValue: 4,
        chargeProgress: 0,
        hitsPerStep: hitsBase,
        label: 'УРОН +%',
        hitFlash: 0,
        triggered: false,
      };
    };

    if (Math.random() < 0.5) [leftKind, rightKind] = [rightKind, leftKind];
    this.gates.push(buildGate(innerL, leftKind));
    this.gates.push(buildGate(mid + gap * 0.5, rightKind));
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
    const speed = this.godModeTimer > 0 ? 102 : 84;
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

  private chargeGateByShot(g: ShootableGate): void {
    g.hitFlash = 1;
    if (g.value >= g.maxValue) return;
    g.chargeProgress += 1 / g.hitsPerStep;
    if (g.chargeProgress >= 1) {
      g.chargeProgress = 0;
      g.value = g.value === -1 ? 1 : g.value + 1;
      this.audio.playPinballBounce(this.combo + g.value * 4, true);
      this.spawnBurst(g.x + g.w * 0.5, g.y, g.value > 0 ? 0x4effb4 : 0xff9d3b, 9, 160, true);
    }
  }

  private activateGate(g: ShootableGate): void {
    const p = this.player;
    const pos = g.value > 0;
    const hex = g.kind === 'fusion' ? 0xb482ff : g.kind === 'godcharge' ? 0xffd052 : pos ? 0x3bf5b0 : 0xff4d6d;
    const colStr = g.kind === 'fusion' ? '#b482ff' : g.kind === 'godcharge' ? '#ffd052' : pos ? '#3bf5b0' : '#ff4d6d';

    if (g.kind === 'multiball') {
      p.volleySize = Math.max(1, Math.min(9, p.volleySize + g.value));
    } else if (g.kind === 'ricochet') {
      p.bounces = Math.min(10, p.bounces + g.value);
      this.showBanner('⤮ МОДУЛЬ РИКОШЕТА АКТИВЕН!', `Снаряды отскакивают от стен (${p.bounces} отскока)`, '#4ff7ff', 2.0);
    } else if (g.kind === 'damage') {
      p.damage = Math.max(10, p.damage * (1 + g.value * 0.22));
    } else if (g.kind === 'godcharge') {
      this.addGodCharge(10 + g.value * 6);
      p.damage *= 1.08;
    } else if (g.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + g.value);
      for (const e of this.enemies) e.freezeTimer = 2.6;
      this.enemyBullets = [];
    } else if (g.kind === 'element' && g.element) {
      if (!p.unlockedElements.includes(g.element)) p.unlockedElements.push(g.element);
      p.damage *= 1.15;
    } else if (g.kind === 'fusion' && g.element && pos) {
      if (!p.fusedElements.includes(g.element)) p.fusedElements.push(g.element);
      this.showBanner(`✦ СИНТЕЗ: ${ELEMENT_META[g.element].name}!`, 'Гибридная супер-стихия в залпе', ELEMENT_META[g.element].color, 2.4);
    }

    this.audio.playGate(g.kind === 'godcharge' || g.kind === 'fusion', g.kind === 'heal');
    this.shake = Math.max(this.shake, 10);
    this.hitstop = 0.02;
    this.spawnBurst(p.x, p.y, hex, 22, 230, true);
    this.shockwaves.push({ x: p.x, y: p.y, radius: 18, maxRadius: 210, color: hex, alpha: 0.9, lineWidth: 5 });
    this.texts.push({
      x: p.x,
      y: p.y - 40,
      vy: -65,
      text: `${g.value > 0 ? `+${g.value}` : g.value} ${g.label}`,
      color: colStr,
      size: 16,
      life: 1.1,
      maxLife: 1.1,
    });
  }

  private addGodCharge(amount: number): void {
    // Cap strictly at 2 God Modes per 2-minute Sector!
    if (this.godModeTimer > 0 || this.godRiserTimer > 0 || this.godCooldown > 0 || this.godModesUsed >= 2) return;
    const mult = 1 + this.getSkillLevel('fever_gain') * 0.22;
    this.godCharge = Math.min(100, this.godCharge + amount * mult);
    if (this.godCharge >= 100) {
      this.beginGodRiser();
    }
  }

  private updateShots(dt: number): void {
    const leftW = WALL_MARGIN + 8;
    const rightW = WORLD_WIDTH - WALL_MARGIN - 8;
    const splitChance = this.getSkillLevel('wall_split') * 0.22;

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const b = this.shots[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.shots.splice(i, 1);
        continue;
      }

      for (const [eid, cd] of b.hitCooldown) {
        if (cd - dt <= 0) b.hitCooldown.delete(eid);
        else b.hitCooldown.set(eid, cd - dt);
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 8) b.trail.shift();

      // Wall bounce ONLY if Ricochet modifier is active (bouncesLeft > 0)!
      if (b.x - b.radius < leftW) {
        if (b.bouncesLeft > 0) {
          b.x = leftW + b.radius;
          b.vx = Math.abs(b.vx);
          this.onWallBounce(b, 'left', splitChance);
        } else {
          this.shots.splice(i, 1);
          continue;
        }
      } else if (b.x + b.radius > rightW) {
        if (b.bouncesLeft > 0) {
          b.x = rightW - b.radius;
          b.vx = -Math.abs(b.vx);
          this.onWallBounce(b, 'right', splitChance);
        } else {
          this.shots.splice(i, 1);
          continue;
        }
      }

      if (b.y < -20) {
        if (b.bouncesLeft > 0) {
          b.y = 14;
          b.vy = Math.abs(b.vy);
          b.bouncesLeft -= 1;
        } else {
          this.shots.splice(i, 1);
          continue;
        }
      }
      if (b.y > WORLD_HEIGHT + 30) {
        this.shots.splice(i, 1);
        continue;
      }

      // God shots vaporize red enemy bullets
      if (b.isGodShot) {
        for (let k = this.enemyBullets.length - 1; k >= 0; k--) {
          const eb = this.enemyBullets[k];
          if (Math.hypot(eb.x - b.x, eb.y - b.y) < b.radius + eb.radius + 10) {
            this.spawnBurst(eb.x, eb.y, 0xffd166, 4, 100, true);
            this.enemyBullets.splice(k, 1);
          }
        }
      }

      // Pass STRAIGHT THROUGH gates while charging them!
      if (b.vy < 0) {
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
              this.chargeGateByShot(g);
            }
          }
        }
      }

      // Hit enemies
      let consumed = false;
      for (const e of [...this.enemies]) {
        if (e.hp <= 0 || b.hitCooldown.has(e.id)) continue;
        const r = this.getEnemyVisualRadius(e) + b.radius;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r * r) {
          b.hitCooldown.set(e.id, 0.14);
          this.damageEnemy(e, b.damage, b.element, Boolean(b.isGodShot));
          this.applyElement(b, e);

          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else if (b.bouncesLeft > 0) {
            // Ricochet off enemy!
            const dist = Math.sqrt(d2) || 1;
            const nx = dx / dist;
            const ny = dy / dist;
            const dot = b.vx * nx + b.vy * ny;
            if (dot < 0) {
              b.vx -= 2 * dot * nx;
              b.vy -= 2 * dot * ny;
              // Keep bounces sweeping dynamically vertically instead of looping flat horizontally
              if (Math.abs(b.vy) < 240) {
                b.vy = (b.vy >= 0 ? 1 : -1) * 260;
                const spd = Math.hypot(b.vx, b.vy) || 740;
                const norm = 740 / spd;
                b.vx *= norm;
                b.vy *= norm;
              }
            }
            b.bouncesLeft -= 1;
            this.audio.playPinballBounce(this.combo, ELEMENT_META[b.element].isFusion || false);
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) this.shots.splice(i, 1);
    }
  }

  private onWallBounce(b: Projectile, side: 'left' | 'right', splitChance: number): void {
    b.bouncesLeft -= 1;
    this.ripples.push({ side, y: b.y, strength: 1.0, color: ELEMENT_META[b.element].hex });
    if (this.ripples.length > 20) this.ripples.shift();
    this.audio.playPinballBounce(this.combo, false);
    this.spawnBurst(b.x, b.y, ELEMENT_META[b.element].hex, 5, 130, true);
    if (Math.random() < splitChance || b.element === 'pyro_swarm') {
      const ang = Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 0.5;
      this.spawnShot(b.x, b.y, ang, b.element, false);
    }
  }

  private applyElement(b: Projectile, e: Enemy): void {
    if (b.element === 'volt' || b.element === 'plasma' || b.element === 'cryo_lance') {
      this.triggerChainLightning(e, b.damage * 0.55, b.element === 'plasma' ? 4 : 2, ELEMENT_META[b.element].hex);
    }
    if (b.element === 'fire' || b.element === 'pyro_swarm') e.burnTimer = 2.6;
    if (b.element === 'acid' || b.element === 'plasma') e.acidStacks = Math.min(5, e.acidStacks + 1);
    if (b.element === 'cryo' || b.element === 'cryo_lance') e.freezeTimer = Math.max(e.freezeTimer, 1.8);
  }

  private triggerChainLightning(source: Enemy, dmg: number, count: number, color: number): void {
    let fx = source.x;
    let fy = source.y;
    const seen = new Set<number>([source.id]);
    for (let i = 0; i < count; i++) {
      let best: Enemy | null = null;
      let bestD2 = 175 * 175;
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
      if (this.arcs.length < 44) this.arcs.push({ x1: fx, y1: fy, x2: best.x, y2: best.y, color, life: 0.14, maxLife: 0.14 });
      fx = best.x;
      fy = best.y;
      this.damageEnemy(best, dmg, 'bio', false);
    }
  }

  public getEnemyVisualRadius(e: Enemy): number {
    const ratio = 1 - Math.max(0, e.hp) / e.maxHp;
    return e.baseRadius * (1 + ratio * 0.16);
  }

  private damageEnemy(e: Enemy, amount: number, element: BallElement, isCrit: boolean): void {
    if (e.hp <= 0) return;
    const finalDmg = amount * (1 + e.acidStacks * 0.15);
    e.hp -= finalDmg;
    e.hitFlash = 1;
    e.knockY = Math.min(7, e.knockY + (e.kind === 'boss' || e.charging ? 0.8 : 3.5));

    this.spawnBurst(e.x, e.y, ELEMENT_META[element].hex, 3, 120, true);

    if (e.hp <= 0) {
      this.killEnemy(e, element, isCrit);
    } else if (this.texts.length < 50 && (isCrit || Math.random() < 0.22)) {
      this.texts.push({
        x: e.x + (Math.random() - 0.5) * 16,
        y: e.y - e.baseRadius * 0.5,
        vy: -46,
        text: `${Math.round(finalDmg)}`,
        color: isCrit ? '#ffe173' : '#d6faff',
        size: isCrit ? 14 : 11,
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
    this.score += Math.round(e.scoreValue * godMult * (1 + Math.min(2.5, this.combo * 0.015)));
    this.addGodCharge(e.godChargeGain);

    const gemCount = e.kind === 'boss' ? 18 : e.kind === 'tank' ? 3 : 1;
    const perGem = Math.max(1, Math.ceil(e.dnaValue / gemCount));
    for (let g = 0; g < gemCount; g++) {
      if (this.gems.length < 180) {
        const a = Math.random() * Math.PI * 2;
        const sp = 55 + Math.random() * 110;
        this.gems.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          value: perGem,
          color: this.godModeTimer > 0 ? 0xffd25a : 0x4ff7ff,
          magnetized: false,
          life: 14,
        });
      }
    }

    const isBig = e.kind === 'boss' || e.kind === 'tank' || e.kind === 'spitter' || e.kind === 'charger';
    const burstHex = parseInt(e.color.replace('#', ''), 16) || 0xff4d72;
    this.audio.playPop(this.combo, isBig);
    this.spawnBurst(e.x, e.y, burstHex, isBig ? 24 : 10, isBig ? 260 : 165, false);

    if (this.shockwaves.length < 55) {
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: e.baseRadius * 0.5,
        maxRadius: e.baseRadius * (e.kind === 'boss' ? 5.2 : e.acidStacks > 0 ? 3.2 : 2.2),
        color: e.acidStacks > 0 ? 0x3effa8 : this.godModeTimer > 0 ? 0xffd166 : burstHex,
        alpha: isBig ? 0.95 : 0.65,
        lineWidth: isBig ? 5 : 2.5,
      });
    }

    if (e.kind === 'boss') {
      this.shake = 28;
      this.hitstop = 0.06;
      this.runDna += 80;
      this.endRunToTree('★ СЕКТОР 01 ЗАЧИЩЕН! (+80 ДНК) ★');
      return;
    }

    if (e.kind === 'splitter' && this.enemies.length < MAX_ENEMIES - 2) {
      const hpScale = 1 + this.elapsed * 0.016;
      for (let s = -1; s <= 1; s += 2) {
        this.pushEnemy('swarm', e.x + s * 22, e.y - 6, hpScale * 0.7);
      }
    }

    if (e.acidStacks > 0 || element === 'acid' || element === 'plasma' || e.kind === 'tank') {
      const blastR = 78 + e.acidStacks * 14 + (e.kind === 'tank' ? 35 : 0);
      const splashDmg = (20 + this.player.damage * 0.95) * (this.godModeTimer > 0 ? 1.6 : 1.0);
      for (const other of [...this.enemies]) {
        if (other.hp <= 0) continue;
        if (Math.hypot(other.x - e.x, other.y - e.y) <= blastR + other.baseRadius) {
          this.damageEnemy(other, splashDmg, 'bio', isCrit);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const minX = WALL_MARGIN + 22;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 22;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e || e.hp <= 0) continue;

      const slow = e.freezeTimer > 0 ? 0.35 : 1.0;
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        if (Math.random() < dt * 4) {
          this.damageEnemy(e, this.player.damage * 0.32, 'fire', false);
          if (e.hp <= 0) continue;
        }
      }

      if (e.kind === 'spitter' && e.y > 140 && e.y < 380) {
        e.vy = 16;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0.55 && e.attackTimer > 0) e.telegraphTimer = 0.55;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.2 + Math.random() * 0.6;
          e.telegraphTimer = 0;
          const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
          this.enemyBullets.push({
            x: e.x,
            y: e.y + e.baseRadius,
            vx: Math.cos(ang) * 265,
            vy: Math.sin(ang) * 265,
            radius: 8,
            color: '#ff2644',
            life: 4.5,
          });
        }
      } else if (e.kind === 'charger' && !e.charging && e.y > 110 && e.y < 320) {
        e.vy = 14;
        e.attackTimer -= dt * slow;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.charging = true;
            e.vy = 470;
            e.vx = 0;
          }
        } else if (e.attackTimer <= 0) {
          e.telegraphTimer = 0.75;
          this.audio.playWarningBeep();
        } else {
          e.x += Math.sign(this.player.x - e.x) * Math.min(Math.abs(this.player.x - e.x), 85 * dt);
        }
      } else if (e.kind === 'boss' && e.y > 180) {
        e.vy = Math.sin(this.elapsed * 1.4) * 18;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.6;
          for (let k = -2; k <= 2; k++) {
            const ang = Math.PI / 2 + k * 0.24;
            this.enemyBullets.push({
              x: e.x,
              y: e.y + e.baseRadius * 0.7,
              vx: Math.cos(ang) * 235,
              vy: Math.sin(ang) * 235,
              radius: 8.5,
              color: '#ff264b',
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

      const pDist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (pDist < this.getEnemyVisualRadius(e) + this.player.radius * 0.85 || e.y > WORLD_HEIGHT - 28) {
        if (this.godModeTimer > 0) {
          this.damageEnemy(e, e.maxHp * 2, 'plasma', true);
        } else {
          this.damagePlayer(e.kind === 'boss' ? 2 : 1);
          if (e.kind !== 'boss') {
            this.spawnBurst(e.x, e.y, 0xff4d72, 10, 150, false);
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
        if (this.godModeTimer <= 0) this.damagePlayer(1);
      } else if (!eb.grazed && dist < this.player.radius + 36 && this.godModeTimer <= 0) {
        eb.grazed = true;
        this.addGodCharge(2.5);
        this.score += 50;
        if (this.texts.length < 50) {
          this.texts.push({
            x: this.player.x,
            y: this.player.y - 38,
            vy: -55,
            text: 'GRAZE +2%',
            color: '#ffd166',
            size: 12,
            life: 0.5,
            maxLife: 0.5,
          });
        }
      }
    }
  }

  private updateGems(dt: number): void {
    const magnetRadius = 195 * (1 + this.getSkillLevel('magnet') * 0.5) * (this.godModeTimer > 0 ? 2.2 : 1.0);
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
        g.vx += ((dx / dist) * 840 - g.vx) * Math.min(1, dt * 11);
        g.vy += ((dy / dist) * 840 - g.vy) * Math.min(1, dt * 11);
      } else {
        g.vx *= Math.pow(0.2, dt);
        g.vy = g.vy * Math.pow(0.35, dt) + 150 * dt;
      }

      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (dist < this.player.radius + 16) {
        this.runDna += g.value;
        this.audio.playGemPickup(this.runDna);
        this.gems.splice(i, 1);
      }
    }
  }

  private damagePlayer(dmg: number): void {
    if (this.player.invulnTimer > 0 || this.godModeTimer > 0 || this.godRiserTimer > 0) return;
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.player.invulnTimer = 1.3;
    this.combo = Math.floor(this.combo * 0.5);
    this.shake = 16;
    this.audio.playDamage();
    this.spawnBurst(this.player.x, this.player.y, 0xff3358, 22, 240, true);
    this.texts.push({
      x: this.player.x,
      y: this.player.y - 42,
      vy: -60,
      text: `-${dmg} ♥ ЩИТ!`,
      color: '#ff4f6e',
      size: 16,
      life: 0.9,
      maxLife: 0.9,
    });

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

  private spawnBurst(x: number, y: number, color: number, count: number, speed: number, isSpark: boolean): void {
    if (this.particles.length > 340) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.9);
      const maxLife = 0.22 + Math.random() * 0.34;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        radius: isSpark ? 2 + Math.random() * 2.5 : 2.8 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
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
