import {
  BACK_WALL_Z,
  BREACH_Z,
  CORRIDOR_HALF_W,
  getSkillCost3D,
  ORB_META,
  PLAYER_Z,
  SECTOR_SEC,
  SKILL_TREE_3D,
  SPAWN_Z,
} from './config3d';
import type { AdaptiveAudioEngine } from './audio';
import { platformSDK } from '../platform/sdk';
import type { MetaSaveData } from './types';
import type {
  Arc3D,
  Debris3D,
  Enemy3D,
  Enemy3DKind,
  EnemyShot3D,
  FloatingPop3D,
  Gate3D,
  Gate3DKind,
  Gem3D,
  Hero3D,
  Orb3D,
  OrbElement,
  ShockRing3D,
  Snapshot3D,
  WallFlash3D,
} from './types3d';

const MAX_ORBS = 90;
const MAX_ENEMIES = 95;
const MAX_DEBRIS = 220;

export class Corridor3DEngine {
  public mode: 'title' | 'playing' | 'tree' = 'title';
  public meta: MetaSaveData;
  public hero: Hero3D;

  public orbs: Orb3D[] = [];
  public enemies: Enemy3D[] = [];
  public enemyShots: EnemyShot3D[] = [];
  public gates: Gate3D[] = [];
  public gems: Gem3D[] = [];
  public debris: Debris3D[] = [];
  public rings: ShockRing3D[] = [];
  public arcs: Arc3D[] = [];
  public wallFlashes: WallFlash3D[] = [];
  public pops: FloatingPop3D[] = [];

  public elapsed = 0;
  public score = 0;
  public runDna = 0;
  public kills = 0;
  public combo = 0;
  public comboTimer = 0;
  public bossSpawned = false;

  // Strictly 1-2 God Modes per 2-minute Catacomb Run!
  public godCharge = 0;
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

  public aimWorldX = 0;
  public aimWorldZ = -18;
  public moveAxis = 0; // -1..1 from A/D or touch drag

  private spawnTimer = 0.4;
  private gateTimer = 8.5;
  private nextId = 1;
  private audio: AdaptiveAudioEngine;

  constructor(audio: AdaptiveAudioEngine) {
    this.audio = audio;
    this.meta = platformSDK.loadMeta();
    this.hero = this.buildHero();
  }

  public getSkillLevel(id: string): number {
    return this.meta.levels[id] || 0;
  }

  public canBuySkill(id: string): boolean {
    const node = SKILL_TREE_3D.find((n) => n.id === id);
    if (!node) return false;
    const lvl = this.getSkillLevel(id);
    if (lvl >= node.maxLevel) return false;
    for (const req of node.requires) {
      if (this.getSkillLevel(req) <= 0) return false;
    }
    return this.meta.dnaBank >= getSkillCost3D(node, lvl);
  }

  public buySkill(id: string): boolean {
    const node = SKILL_TREE_3D.find((n) => n.id === id);
    if (!node || !this.canBuySkill(id)) return false;
    const lvl = this.getSkillLevel(id);
    this.meta.dnaBank -= getSkillCost3D(node, lvl);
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

  private buildHero(): Hero3D {
    const dmgLvl = this.getSkillLevel('core_dmg');
    const volleyLvl = this.getSkillLevel('volley_size');
    const rateLvl = this.getSkillLevel('fire_rate');
    const bounceLvl = this.getSkillLevel('bounces');
    const pierceLvl = this.getSkillLevel('pierce_mod');
    const magnetLvl = this.getSkillLevel('magnet');
    const voltLvl = this.getSkillLevel('start_volt');
    const magmaLvl = this.getSkillLevel('start_magma');
    const autoFuse = this.getSkillLevel('auto_fusion') > 0;

    const elements: OrbElement[] = ['arcane'];
    if (voltLvl > 0) elements.push('volt');
    if (magmaLvl > 0) elements.push('magma');

    const fusions: OrbElement[] = [];
    if (autoFuse && voltLvl > 0 && magmaLvl > 0) fusions.push('plasma');

    const maxHp = 4 + magnetLvl;

    return {
      x: 0,
      z: PLAYER_Z,
      vx: 0,
      aimAngle: 0,
      radius: 0.95,
      hp: maxHp,
      maxHp,
      invulnTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDir: 0,
      fireCooldown: 0.1,
      recoil: 0,
      volley: 2 + volleyLvl,
      damage: 20 * (1 + dmgLvl * 0.24),
      fireRate: 2.8 * (1 + rateLvl * 0.18),
      // Starts with 3 satisfying BALL x PIT bounces right away — aiming into wall gaps behind golems works immediately!
      bounces: 3 + bounceLvl * 2,
      pierce: pierceLvl,
      orbSpeed: 34,
      elements,
      fusions,
    };
  }

  public startRun(): void {
    this.hero = this.buildHero();
    this.orbs = [];
    this.enemies = [];
    this.enemyShots = [];
    this.gates = [];
    this.gems = [];
    this.debris = [];
    this.rings = [];
    this.arcs = [];
    this.wallFlashes = [];
    this.pops = [];

    this.mode = 'playing';
    this.elapsed = 0;
    this.score = 0;
    this.runDna = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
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
    this.gateTimer = 9.0;

    this.audio.unlockAndStart();
    this.audio.setMusicMode('combat', 1);
    this.showBanner(
      'КАТАКОМБЫ · УРОВЕНЬ 1',
      'A/D — шаг · Мышь — прицел в щель за спину стене · SPACE — рывок',
      '#5ff7ff',
      3.0
    );

    // Classic BALL x PIT brick-wall with a juicy side gap to thread bank-shots behind!
    this.spawnGolemWallWithGap(6);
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

  public setAimPoint(worldX: number, worldZ: number): void {
    this.aimWorldX = worldX;
    this.aimWorldZ = Math.min(PLAYER_Z - 2.5, worldZ);
  }

  public triggerDash(preferredDir: number): boolean {
    if (this.mode !== 'playing') return false;
    const h = this.hero;
    if (h.dashCooldown > 0 || h.dashTimer > 0) return false;

    const dashLvl = this.getSkillLevel('dash_nova');
    const dir = preferredDir !== 0 ? Math.sign(preferredDir) : this.aimWorldX >= h.x ? 1 : -1;
    h.dashDir = dir;
    h.dashTimer = 0.16;
    h.invulnTimer = Math.max(h.invulnTimer, 0.28);
    h.dashCooldown = Math.max(0.55, 1.35 * Math.pow(0.78, dashLvl));

    this.audio.playGate(false, true);
    this.rings.push({ x: h.x, y: 0.4, z: h.z, radius: 0.6, maxRadius: 4.2, color: 0x4ff7ff, alpha: 0.9 });
    this.spawnDebris(h.x, 0.8, h.z, 0x4ff7ff, 10, 8);

    // Upgraded dash releases a fan of 4 bonus ricochet orbs!
    if (dashLvl > 0) {
      for (let i = 0; i < 4; i++) {
        const ang = -0.5 + (i / 3) * 1.0;
        this.spawnOrb(h.x, h.z - 0.8, ang, this.pickElement(false), false, true);
      }
    }
    return true;
  }

  private beginGodRiser(): void {
    this.godCharge = 100;
    this.godRiserTimer = 0.95;
    this.godModesUsed += 1;
    this.audio.setMusicMode('riser', 2);
    this.showBanner('⚡ РЕЖИМ БОГА · ДРОП ЧЕРЕЗ 1с...', `♪ ${this.audio.getCurrentDropName()}`, '#ffcf54', 1.0);
  }

  private igniteGodMode(): void {
    const stormLvl = this.getSkillLevel('storm_power');
    this.godModeTimer = 11.5 + stormLvl * 2.5;
    this.godCharge = 0;
    this.godFlash = 1.0;
    this.shake = 0.9;
    this.hitstop = 0.045;
    this.audio.setMusicMode('godmode', 3);

    for (const es of this.enemyShots) this.spawnDebris(es.x, es.y, es.z, 0xffd166, 4, 6);
    this.enemyShots = [];

    this.rings.push({ x: this.hero.x, y: 0.6, z: this.hero.z, radius: 1.0, maxRadius: 24, color: 0xffd166, alpha: 1 });

    // Launch 8 oversized golden God-Orbs down the 3D tunnel!
    for (let i = 0; i < 8; i++) {
      const ang = -0.65 + (i / 7) * 1.3;
      this.spawnOrb(this.hero.x, this.hero.z - 1.0, ang, this.pickElement(true), true, false);
    }

    // Spawn a dramatic horde wave to annihilate during the drop!
    this.spawnGolemWallWithGap(7);
    this.spawnImpPack(10);

    this.showBanner(
      `★ РЕЖИМ БОГА #${this.godModesUsed} · ДРОП! ★`,
      `♪ ${this.audio.getCurrentDropName()} · НЕУЯЗВИМОСТЬ + 3D МЕГА-ЛУЧ`,
      '#ffe066',
      2.8
    );
  }

  public getSnapshot(): Snapshot3D {
    return {
      mode: this.mode,
      score: Math.floor(this.score),
      bestScore: Math.floor(Math.max(this.score, this.meta.bestScore)),
      runDna: this.runDna,
      dnaBank: this.meta.dnaBank,
      kills: this.kills,
      enemyCount: this.enemies.length,
      orbCount: this.orbs.length,
      combo: this.combo,
      hp: this.hero.hp,
      maxHp: this.hero.maxHp,
      dashReady: this.hero.dashCooldown <= 0,
      godCharge: Math.min(100, this.godCharge),
      godModeActive: this.godModeTimer > 0,
      godRiserActive: this.godRiserTimer > 0,
      godTimeLeft: Math.max(0, this.godModeTimer),
      godModesUsed: this.godModesUsed,
      dropTrackName: this.audio.getCurrentDropName(),
      bpm: this.audio.getCurrentBpm(),
      stageProgress: Math.min(1, this.elapsed / SECTOR_SEC),
      bossActive: this.enemies.some((e) => e.kind === 'boss'),
      bounces: this.hero.bounces,
      elements: [...this.hero.elements],
      fusions: [...this.hero.fusions],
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
      this.shake = Math.max(0, this.shake - dtBase * 3.0);
      return;
    }

    let dt = dtBase;
    if (this.godRiserTimer > 0) {
      this.godRiserTimer -= dtBase;
      dt = dtBase * 0.25;
      if (this.godRiserTimer <= 0) {
        this.godRiserTimer = 0;
        this.igniteGodMode();
      }
    }

    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dtBase * 2.8);
    this.godFlash = Math.max(0, this.godFlash - dtBase * 1.9);
    this.godCooldown = Math.max(0, this.godCooldown - dtBase);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dtBase);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (this.godModeTimer > 0) {
      this.godModeTimer -= dtBase;
      this.updateGodBeam(dtBase);
      if (this.godModeTimer <= 0) {
        this.godModeTimer = 0;
        this.godCooldown = 26;
        this.hero.invulnTimer = 1.8;
        this.audio.setMusicMode('combat', 2);
        this.showBanner('РЕЖИМ БОГА ЗАВЕРШЁН', 'Удерживай коридор до следующего дропа', '#5ff7ff', 1.8);
      }
    }

    this.updateHero(dt);
    this.updateSpawners(dt);
    this.updateGates(dt);
    this.updateOrbs(dt);
    this.updateEnemies(dt);
    this.updateEnemyShots(dt);
    this.updateGems(dt);
    this.updateEffects(dt);
  }

  private updateGodBeam(dt: number): void {
    const halfW = 2.4;
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const es = this.enemyShots[i];
      if (Math.abs(es.x - this.hero.x) < halfW + es.radius) {
        this.spawnDebris(es.x, es.y, es.z, 0xffd166, 3, 6);
        this.enemyShots.splice(i, 1);
      }
    }

    this.beamTick -= dt;
    if (this.beamTick <= 0) {
      this.beamTick = 0.085;
      const dmg = this.hero.damage * (3.2 + this.getSkillLevel('storm_power') * 0.75);
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        if (e.z < this.hero.z && Math.abs(e.x - this.hero.x) <= halfW + e.radius) {
          this.damageEnemy(e, dmg, 'plasma', true);
        }
      }
    }
  }

  private updateHero(dt: number): void {
    const h = this.hero;
    h.invulnTimer = Math.max(0, h.invulnTimer - dt);
    h.dashCooldown = Math.max(0, h.dashCooldown - dt);
    h.recoil = Math.max(0, h.recoil - dt * 12);

    const maxX = CORRIDOR_HALF_W - h.radius - 0.35;
    if (h.dashTimer > 0) {
      h.dashTimer -= dt;
      h.vx = h.dashDir * 30;
    } else {
      const targetVx = this.moveAxis * 12.5;
      h.vx += (targetVx - h.vx) * Math.min(1, dt * 16);
    }

    h.x = Math.max(-maxX, Math.min(maxX, h.x + h.vx * dt));

    // Aim angle in XZ plane toward 3D floor raycast cursor (0 = straight down -Z)
    const dx = this.aimWorldX - h.x;
    const dz = -(this.aimWorldZ - h.z); // positive distance down-corridor
    const rawAngle = Math.atan2(dx, Math.max(2.5, dz));
    const clamped = Math.max(-0.98, Math.min(0.98, rawAngle));
    h.aimAngle += (clamped - h.aimAngle) * Math.min(1, dt * 20);

    const isGod = this.godModeTimer > 0;
    h.fireCooldown -= dt;
    if (h.fireCooldown <= 0) {
      h.fireCooldown = 1 / (h.fireRate * (isGod ? 2.0 : 1.0));
      h.recoil = 1;
      this.fireVolley(isGod);
      this.audio.playShot(isGod);
    }
  }

  private pickElement(isGod: boolean): OrbElement {
    const h = this.hero;
    if (h.fusions.length > 0 && Math.random() < (isGod ? 0.75 : 0.45)) {
      return h.fusions[Math.floor(Math.random() * h.fusions.length)];
    }
    if (isGod) {
      const pool: OrbElement[] = ['plasma', 'hellswarm', 'volt', 'magma'];
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return h.elements[Math.floor(Math.random() * h.elements.length)];
  }

  private fireVolley(isGod: boolean): void {
    const h = this.hero;
    const count = Math.min(8, h.volley + (isGod ? 2 : 0));
    const spread = count > 1 ? Math.min(0.24, (count - 1) * 0.055) : 0;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      const ang = h.aimAngle + t * spread;
      this.spawnOrb(h.x + t * 0.7, h.z - 0.9, ang, this.pickElement(isGod), isGod, false);
    }
  }

  private spawnOrb(x: number, z: number, angleFromNegZ: number, element: OrbElement, isGod: boolean, isBaby: boolean): void {
    if (this.orbs.length >= MAX_ORBS) return;
    const h = this.hero;
    const godMult = isGod ? 2.3 + this.getSkillLevel('storm_power') * 0.4 : 1.0;
    const fusionMult = ORB_META[element].isFusion ? 1.5 : 1.0;
    const spd = h.orbSpeed * (isGod ? 1.18 : 1.0);

    this.orbs.push({
      id: this.nextId++,
      x,
      y: 0.95,
      z,
      vx: Math.sin(angleFromNegZ) * spd,
      vz: -Math.cos(angleFromNegZ) * spd,
      radius: isBaby ? 0.34 : isGod ? 0.56 : ORB_META[element].isFusion ? 0.48 : 0.4,
      damage: h.damage * godMult * fusionMult * (isBaby ? 0.65 : 1.0),
      element,
      bouncesLeft: isBaby ? 2 : h.bounces + (isGod ? 2 : 0),
      pierceLeft: h.pierce + (isGod ? 2 : 0) + (element === 'glacier' ? 3 : 0),
      isGod,
      isBaby,
      hitCd: new Map(),
      life: isBaby ? 2.8 : 5.0,
    });
  }

  // ---- SCRIPTED 2-MINUTE 3D CATACOMB SPAWNER ----
  private updateSpawners(dt: number): void {
    const isGod = this.godModeTimer > 0;

    this.gateTimer -= dt;
    if (this.gateTimer <= 0 && !this.bossSpawned) {
      this.gateTimer = 13.5;
      this.spawnDistinctArchPair();
    }

    if (this.elapsed >= SECTOR_SEC - 8 && !this.bossSpawned) {
      this.bossSpawned = true;
      this.spawnBoss();
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.enemies.length >= MAX_ENEMIES) return;

    if (isGod) {
      this.spawnTimer = 1.0;
      this.spawnImpPack(8);
      return;
    }
    if (this.bossSpawned) {
      this.spawnTimer = 4.6;
      this.spawnImpPack(4);
      return;
    }

    if (this.elapsed < 30) {
      // Phase 1: Golem brick-walls with clear gaps -> teaches 3D wall bank-shots!
      this.spawnTimer = 2.8;
      if (Math.random() < 0.6) this.spawnGolemWallWithGap(6);
      else this.spawnImpPack(6);
    } else if (this.elapsed < 72) {
      // Phase 2: Obelisk snipers + Juggernaut chargers enter!
      this.spawnTimer = 2.4;
      const r = Math.random();
      if (r < 0.45) {
        this.spawnGolemWallWithGap(7);
        this.spawnSingle('obelisk');
      } else if (r < 0.8) {
        this.spawnImpPack(8);
        this.spawnSingle('juggernaut');
      } else {
        this.spawnGolemWallWithGap(6);
        this.spawnSingle('juggernaut');
      }
    } else {
      // Phase 3: Intense climax push!
      this.spawnTimer = 2.0;
      this.spawnGolemWallWithGap(7);
      this.spawnSingle(Math.random() < 0.55 ? 'obelisk' : 'juggernaut');
    }
  }

  // Classic BALL x PIT brick-wall formation with 1-2 tactical gaps to bank-shot BEHIND!
  private spawnGolemWallWithGap(slots: number): void {
    const usable = CORRIDOR_HALF_W * 2 - 2.2;
    const step = usable / (slots - 1);
    const gapIdx = Math.floor(Math.random() * slots);
    const hpScale = 1 + this.elapsed * 0.018;

    for (let i = 0; i < slots; i++) {
      if (i === gapIdx || this.enemies.length >= MAX_ENEMIES) continue;
      const x = -usable * 0.5 + i * step;
      const kind: Enemy3DKind = Math.random() < 0.55 ? 'golem' : 'imp';
      this.pushEnemy(kind, x, SPAWN_Z - (i % 2) * 1.4, hpScale);
    }
  }

  private spawnImpPack(count: number): void {
    const hpScale = 1 + this.elapsed * 0.017;
    const cx = (Math.random() - 0.5) * (CORRIDOR_HALF_W * 1.2);
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const x = Math.max(-CORRIDOR_HALF_W + 1.2, Math.min(CORRIDOR_HALF_W - 1.2, cx + (Math.random() - 0.5) * 6.5));
      this.pushEnemy('imp', x, SPAWN_Z - Math.random() * 6, hpScale);
    }
  }

  private spawnSingle(kind: 'obelisk' | 'juggernaut'): void {
    if (this.enemies.length >= MAX_ENEMIES) return;
    const x = (Math.random() - 0.5) * (CORRIDOR_HALF_W * 1.5);
    const hpScale = 1 + this.elapsed * 0.018;
    this.pushEnemy(kind, x, SPAWN_Z - 2, hpScale);
  }

  private pushEnemy(kind: Enemy3DKind, x: number, z: number, hpScale: number): void {
    const dnaMult = 1 + this.getSkillLevel('horde_density') * 0.35;
    const base = {
      id: this.nextId++,
      kind,
      x,
      z,
      rotY: Math.random() * Math.PI * 2,
      hitFlash: 0,
      knockZ: 0,
      burnTimer: 0,
      freezeTimer: 0,
      attackTimer: 2.0 + Math.random() * 0.9,
      telegraphTimer: 0,
      charging: false,
    };

    if (kind === 'imp') {
      const hp = 42 * hpScale;
      this.enemies.push({
        ...base,
        y: 0.9,
        vx: (Math.random() - 0.5) * 1.6,
        vz: 4.0 + Math.random() * 1.0,
        radius: 0.85,
        hp,
        maxHp: hp,
        rotSpeed: 2.0,
        scoreValue: 25,
        dnaValue: Math.max(1, Math.round(1 * dnaMult)),
        godGain: 1.2,
      });
    } else if (kind === 'golem') {
      const hp = 125 * hpScale;
      this.enemies.push({
        ...base,
        y: 1.05,
        vx: 0,
        vz: 2.7,
        radius: 1.15,
        hp,
        maxHp: hp,
        rotSpeed: 0,
        scoreValue: 65,
        dnaValue: Math.max(2, Math.round(2 * dnaMult)),
        godGain: 2.2,
      });
    } else if (kind === 'obelisk') {
      const hp = 95 * hpScale;
      this.enemies.push({
        ...base,
        y: 1.5,
        vx: (Math.random() - 0.5) * 1.8,
        vz: 3.4,
        radius: 1.0,
        hp,
        maxHp: hp,
        rotSpeed: 1.5,
        scoreValue: 85,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godGain: 2.6,
      });
    } else {
      const hp = 90 * hpScale;
      this.enemies.push({
        ...base,
        y: 1.0,
        vx: 0,
        vz: 4.2,
        radius: 1.05,
        hp,
        maxHp: hp,
        rotSpeed: 0,
        scoreValue: 90,
        dnaValue: Math.max(3, Math.round(3 * dnaMult)),
        godGain: 2.8,
      });
    }
  }

  private spawnBoss(): void {
    const hp = 2100;
    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      x: 0,
      y: 2.4,
      z: SPAWN_Z - 3,
      vx: 3.6,
      vz: 2.2,
      radius: 2.6,
      hp,
      maxHp: hp,
      rotY: 0,
      rotSpeed: 0.7,
      hitFlash: 0,
      knockZ: 0,
      scoreValue: 3000,
      dnaValue: 90,
      godGain: 0,
      burnTimer: 0,
      freezeTimer: 0,
      attackTimer: 2.5,
      telegraphTimer: 0,
      charging: false,
    });
    this.showBanner('⚠ ОБСИДИАНОВЫЙ МОНОЛИТ ⚠', 'Босс катакомб! Пробей щиты и забери +90 рун!', '#ff5ca3', 2.8);
  }

  // ---- DISTINCT 3D MONOLITH RUNE ARCHWAYS ----
  private spawnDistinctArchPair(): void {
    const halfW = CORRIDOR_HALF_W - 0.5;
    const archW = halfW - 0.35;
    const hitsBase = Math.max(2, Math.round(4 / (1 + this.getSkillLevel('gate_charge') * 0.5)));

    const kinds: Gate3DKind[] = ['multiorb', 'bounces', 'damage', 'element'];
    if (this.godModesUsed < 2 && this.godCooldown <= 0) kinds.push('godcharge');
    if (this.hero.hp < this.hero.maxHp) kinds.push('heal');

    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }

    let leftKind = kinds[0];
    let rightKind = kinds[1];
    const fuseEl = this.getAvailableFusion();
    if (fuseEl && Math.random() < 0.65) {
      rightKind = 'fusion';
      if (leftKind === 'fusion') leftKind = 'multiorb';
    }

    const makeGate = (side: 'left' | 'right', kind: Gate3DKind): Gate3D => {
      const x = side === 'left' ? -archW * 0.5 - 0.25 : archW * 0.5 + 0.25;
      if (kind === 'fusion' && fuseEl) {
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, element: fuseEl, value: -1, maxValue: 1, charge: 0, hitsPerStep: hitsBase, label: `СИНТЕЗ ${ORB_META[fuseEl].short}`, hitFlash: 0, triggered: false };
      }
      if (kind === 'bounces') {
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, value: 2, maxValue: 5, charge: 0, hitsPerStep: hitsBase, label: '⤮ ОТСКОКИ', hitFlash: 0, triggered: false };
      }
      if (kind === 'multiorb') {
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, value: -1, maxValue: 3, charge: 0, hitsPerStep: hitsBase, label: 'СФЕРЫ В ЗАЛП', hitFlash: 0, triggered: false };
      }
      if (kind === 'godcharge') {
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, value: 1, maxValue: 3, charge: 0, hitsPerStep: hitsBase, label: 'ЗАРЯД БОГА', hitFlash: 0, triggered: false };
      }
      if (kind === 'heal') {
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, value: 1, maxValue: 2, charge: 0, hitsPerStep: hitsBase, label: '♥ ЩИТ + МОРОЗ', hitFlash: 0, triggered: false };
      }
      if (kind === 'element') {
        const pool: OrbElement[] = ['volt', 'magma', 'frost'];
        const missing = pool.filter((e) => !this.hero.elements.includes(e));
        const el = (missing.length > 0 ? missing : pool)[Math.floor(Math.random() * (missing.length || pool.length))];
        return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind, element: el, value: 1, maxValue: 2, charge: 0, hitsPerStep: hitsBase, label: `РУНА ${ORB_META[el].name.toUpperCase()}`, hitFlash: 0, triggered: false };
      }
      return { id: this.nextId++, side, x, z: SPAWN_Z, w: archW, kind: 'damage', value: -1, maxValue: 4, charge: 0, hitsPerStep: hitsBase, label: 'УРОН +%', hitFlash: 0, triggered: false };
    };

    if (Math.random() < 0.5) [leftKind, rightKind] = [rightKind, leftKind];
    this.gates.push(makeGate('left', leftKind));
    this.gates.push(makeGate('right', rightKind));
  }

  private getAvailableFusion(): OrbElement | null {
    const u = this.hero.elements;
    const f = this.hero.fusions;
    if (u.includes('volt') && u.includes('magma') && !f.includes('plasma')) return 'plasma';
    if (u.includes('magma') && !f.includes('hellswarm')) return 'hellswarm';
    if (u.includes('frost') && u.includes('volt') && !f.includes('glacier')) return 'glacier';
    return null;
  }

  private updateGates(dt: number): void {
    const spd = this.godModeTimer > 0 ? 7.8 : 6.0;
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.z += spd * dt;
      g.hitFlash = Math.max(0, g.hitFlash - dt * 9);

      if (!g.triggered && Math.abs(g.z - this.hero.z) < 1.3 && Math.abs(this.hero.x - g.x) < g.w * 0.52) {
        g.triggered = true;
        for (const other of this.gates) {
          if (other.id !== g.id && Math.abs(other.z - g.z) < 1.5) other.triggered = true;
        }
        this.activateGate(g);
      }

      if (g.triggered || g.z > BREACH_Z + 4) this.gates.splice(i, 1);
    }
  }

  private chargeGate(g: Gate3D): void {
    g.hitFlash = 1;
    if (g.value >= g.maxValue) return;
    g.charge += 1 / g.hitsPerStep;
    if (g.charge >= 1) {
      g.charge = 0;
      g.value = g.value === -1 ? 1 : g.value + 1;
      this.audio.playPinballBounce(this.combo + g.value * 4, true);
      this.spawnDebris(g.x, 2.2, g.z, g.value > 0 ? 0x3bf5b0 : 0xff9d3b, 6, 7);
    }
  }

  private activateGate(g: Gate3D): void {
    const h = this.hero;
    const pos = g.value > 0;
    const hex = g.kind === 'fusion' ? 0xc084ff : g.kind === 'godcharge' ? 0xffd052 : pos ? 0x3bf5b0 : 0xff4d6d;
    const css = g.kind === 'fusion' ? '#c084ff' : g.kind === 'godcharge' ? '#ffd052' : pos ? '#3bf5b0' : '#ff4d6d';

    if (g.kind === 'multiorb') h.volley = Math.max(1, Math.min(8, h.volley + g.value));
    else if (g.kind === 'bounces') h.bounces = Math.min(12, h.bounces + g.value);
    else if (g.kind === 'damage') h.damage = Math.max(10, h.damage * (1 + g.value * 0.22));
    else if (g.kind === 'godcharge') {
      this.addGodCharge(12 + g.value * 6);
      h.damage *= 1.08;
    } else if (g.kind === 'heal') {
      h.hp = Math.min(h.maxHp, h.hp + g.value);
      for (const e of this.enemies) e.freezeTimer = 2.8;
      this.enemyShots = [];
    } else if (g.kind === 'element' && g.element) {
      if (!h.elements.includes(g.element)) h.elements.push(g.element);
      h.damage *= 1.15;
    } else if (g.kind === 'fusion' && g.element && pos) {
      if (!h.fusions.includes(g.element)) h.fusions.push(g.element);
      this.showBanner(`✦ СИНТЕЗ: ${ORB_META[g.element].name}!`, 'Мощная гибридная сфера в залпе!', ORB_META[g.element].css, 2.5);
    }

    this.audio.playGate(g.kind === 'godcharge' || g.kind === 'fusion', g.kind === 'heal');
    this.shake = Math.max(this.shake, 0.45);
    this.hitstop = 0.02;
    this.rings.push({ x: h.x, y: 0.6, z: h.z, radius: 0.8, maxRadius: 7.5, color: hex, alpha: 0.95 });
    this.pops.push({ x: h.x, y: 2.5, z: h.z, vy: 2.5, text: `${g.value > 0 ? `+${g.value}` : g.value} ${g.label}`, color: css, size: 17, life: 1.1, maxLife: 1.1 });
  }

  private addGodCharge(amount: number): void {
    if (this.godModeTimer > 0 || this.godRiserTimer > 0 || this.godCooldown > 0 || this.godModesUsed >= 2) return;
    const mult = 1 + this.getSkillLevel('fever_gain') * 0.22;
    this.godCharge = Math.min(100, this.godCharge + amount * mult);
    if (this.godCharge >= 100) this.beginGodRiser();
  }

  private updateOrbs(dt: number): void {
    const wallX = CORRIDOR_HALF_W - 0.3;
    const splitChance = this.getSkillLevel('wall_split') * 0.22;

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.life -= dt;
      if (o.life <= 0) {
        this.orbs.splice(i, 1);
        continue;
      }

      for (const [eid, cd] of o.hitCd) {
        if (cd - dt <= 0) o.hitCd.delete(eid);
        else o.hitCd.set(eid, cd - dt);
      }

      o.x += o.vx * dt;
      o.z += o.vz * dt;

      // 3D Stone Wall Ricochet!
      if (o.x - o.radius < -wallX) {
        o.x = -wallX + o.radius;
        o.vx = Math.abs(o.vx);
        this.onWallBounce(o, 'left', splitChance);
      } else if (o.x + o.radius > wallX) {
        o.x = wallX - o.radius;
        o.vx = -Math.abs(o.vx);
        this.onWallBounce(o, 'right', splitChance);
      }

      // Back Wall Bounce -> traps orbs BEHIND enemy phalanxes (BALL x PIT magic!)
      if (o.z < BACK_WALL_Z) {
        if (o.bouncesLeft > 0) {
          o.z = BACK_WALL_Z + 0.3;
          o.vz = Math.abs(o.vz);
          o.bouncesLeft -= 1;
          this.audio.playPinballBounce(this.combo, false);
        } else {
          this.orbs.splice(i, 1);
          continue;
        }
      }

      if (o.z > BREACH_Z + 4 || o.bouncesLeft < 0) {
        this.orbs.splice(i, 1);
        continue;
      }

      // God Orbs vaporize enemy hazard shots
      if (o.isGod) {
        for (let k = this.enemyShots.length - 1; k >= 0; k--) {
          const es = this.enemyShots[k];
          if (Math.hypot(es.x - o.x, es.z - o.z) < o.radius + es.radius + 0.5) {
            this.spawnDebris(es.x, es.y, es.z, 0xffd166, 3, 6);
            this.enemyShots.splice(k, 1);
          }
        }
      }

      // Pass STRAIGHT THROUGH 3D Gates while charging them!
      if (o.vz < 0) {
        for (const g of this.gates) {
          if (!g.triggered && Math.abs(o.z - g.z) < 1.1 && Math.abs(o.x - g.x) < g.w * 0.5) {
            if (!o.hitCd.has(g.id)) {
              o.hitCd.set(g.id, 0.25);
              this.chargeGate(g);
            }
          }
        }
      }

      // Collisions with 3D Enemies & Brick Golems!
      let removed = false;
      for (const e of [...this.enemies]) {
        if (e.hp <= 0 || o.hitCd.has(e.id)) continue;
        const r = e.radius + o.radius;
        const dx = o.x - e.x;
        const dz = o.z - e.z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r * r) {
          o.hitCd.set(e.id, 0.12);
          this.damageEnemy(e, o.damage, o.element, o.isGod);
          this.applyOrbElement(o, e);

          if (o.pierceLeft > 0) {
            o.pierceLeft -= 1;
          } else if (o.bouncesLeft > 0) {
            const dist = Math.sqrt(d2) || 1;
            const nx = dx / dist;
            const nz = dz / dist;
            const dot = o.vx * nx + o.vz * nz;
            if (dot < 0) {
              o.vx -= 2 * dot * nx;
              o.vz -= 2 * dot * nz;
              if (Math.abs(o.vz) < 9) {
                o.vz = (o.vz >= 0 ? 1 : -1) * 11;
                const sp = Math.hypot(o.vx, o.vz) || 34;
                const sc = 34 / sp;
                o.vx *= sc;
                o.vz *= sc;
              }
            }
            o.bouncesLeft -= 1;
            this.audio.playPinballBounce(this.combo, Boolean(ORB_META[o.element].isFusion));
          } else {
            removed = true;
            break;
          }
        }
      }
      if (removed) this.orbs.splice(i, 1);
    }
  }

  private onWallBounce(o: Orb3D, side: 'left' | 'right', splitChance: number): void {
    o.bouncesLeft -= 1;
    this.wallFlashes.push({ side, z: o.z, strength: 1.0, color: ORB_META[o.element].hex });
    if (this.wallFlashes.length > 18) this.wallFlashes.shift();
    this.audio.playPinballBounce(this.combo, false);
    this.spawnDebris(o.x, o.y, o.z, ORB_META[o.element].hex, 4, 7);

    if (!o.isBaby && (Math.random() < splitChance || o.element === 'hellswarm')) {
      const ang = Math.atan2(o.vx, -o.vz) + (Math.random() - 0.5) * 0.45;
      this.spawnOrb(o.x, o.z, ang, o.element === 'hellswarm' ? 'magma' : o.element, false, true);
    }
  }

  private applyOrbElement(o: Orb3D, e: Enemy3D): void {
    if (o.element === 'volt' || o.element === 'plasma' || o.element === 'glacier') {
      this.triggerChain3D(e, o.damage * 0.55, o.element === 'plasma' ? 4 : 2, ORB_META[o.element].hex);
    }
    if (o.element === 'magma' || o.element === 'plasma' || o.element === 'hellswarm') {
      e.burnTimer = 2.6;
      // AoE 3D magma blast!
      this.rings.push({ x: e.x, y: 0.4, z: e.z, radius: 0.5, maxRadius: 4.0, color: 0xffb838, alpha: 0.8 });
      for (const other of [...this.enemies]) {
        if (other.id === e.id || other.hp <= 0) continue;
        if (Math.hypot(other.x - e.x, other.z - e.z) <= 3.8 + other.radius) {
          this.damageEnemy(other, o.damage * 0.45, 'arcane', false);
        }
      }
    }
    if (o.element === 'frost' || o.element === 'glacier') {
      e.freezeTimer = Math.max(e.freezeTimer, 2.2);
    }
  }

  private triggerChain3D(source: Enemy3D, dmg: number, count: number, color: number): void {
    let fx = source.x;
    let fy = source.y;
    let fz = source.z;
    const seen = new Set<number>([source.id]);
    for (let i = 0; i < count; i++) {
      let best: Enemy3D | null = null;
      let bestD2 = 9.5 * 9.5;
      for (const c of this.enemies) {
        if (c.hp <= 0 || seen.has(c.id)) continue;
        const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = c;
        }
      }
      if (!best) break;
      seen.add(best.id);
      if (this.arcs.length < 36) {
        this.arcs.push({ x1: fx, y1: fy, z1: fz, x2: best.x, y2: best.y, z2: best.z, color, life: 0.15, maxLife: 0.15 });
      }
      fx = best.x;
      fy = best.y;
      fz = best.z;
      this.damageEnemy(best, dmg, 'arcane', false);
    }
  }

  private damageEnemy(e: Enemy3D, amount: number, element: OrbElement, isCrit: boolean): void {
    if (e.hp <= 0) return;
    e.hp -= amount;
    e.hitFlash = 1;
    e.knockZ = Math.min(1.8, e.knockZ + (e.kind === 'boss' || e.charging ? 0.15 : 0.65));

    this.spawnDebris(e.x, e.y, e.z, ORB_META[element].hex, 2, 7);

    if (e.hp <= 0) {
      this.killEnemy(e);
    } else if (this.pops.length < 40 && (isCrit || Math.random() < 0.28)) {
      this.pops.push({
        x: e.x + (Math.random() - 0.5) * 0.8,
        y: e.y + 1.1,
        z: e.z,
        vy: 2.2,
        text: `${Math.round(amount)}`,
        color: isCrit ? '#ffe173' : '#d6faff',
        size: isCrit ? 15 : 12,
        life: 0.42,
        maxLife: 0.42,
      });
    }
  }

  private killEnemy(e: Enemy3D): void {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);

    this.kills += 1;
    this.combo += 1;
    this.comboTimer = 2.8;

    const mult = this.godModeTimer > 0 ? 3.0 : 1.0;
    this.score += Math.round(e.scoreValue * mult * (1 + Math.min(2.5, this.combo * 0.015)));
    this.addGodCharge(e.godGain);

    // 3D tumbling stone & glowing ember shatter!
    const col = e.kind === 'golem' ? 0xff8c38 : e.kind === 'obelisk' ? 0xc05cff : e.kind === 'boss' ? 0xff2e84 : 0xff4066;
    const isBig = e.kind === 'boss' || e.kind === 'golem' || e.kind === 'juggernaut';
    this.audio.playPop(this.combo, isBig);
    this.spawnDebris(e.x, e.y, e.z, col, isBig ? 16 : 8, isBig ? 14 : 9);
    this.rings.push({ x: e.x, y: 0.35, z: e.z, radius: e.radius * 0.5, maxRadius: e.radius * (e.kind === 'boss' ? 5.5 : 2.8), color: this.godModeTimer > 0 ? 0xffd166 : col, alpha: 0.9 });

    // Spawn 3D rune crystal gems
    const gemN = e.kind === 'boss' ? 16 : e.kind === 'golem' ? 2 : 1;
    const perGem = Math.max(1, Math.ceil(e.dnaValue / gemN));
    for (let g = 0; g < gemN; g++) {
      if (this.gems.length < 140) {
        const a = Math.random() * Math.PI * 2;
        this.gems.push({
          id: this.nextId++,
          x: e.x,
          y: 0.8,
          z: e.z,
          vx: Math.cos(a) * 3.5,
          vy: 4.5 + Math.random() * 2,
          vz: Math.sin(a) * 3.5,
          value: perGem,
          color: this.godModeTimer > 0 ? 0xffd25a : 0x4ff7ff,
          magnet: false,
          life: 14,
        });
      }
    }

    if (e.kind === 'boss') {
      this.shake = 1.2;
      this.hitstop = 0.06;
      this.runDna += 90;
      this.endRunToTree('★ КАТАКОМБЫ ЗАЧИЩЕНЫ! (+90 РУН) ★');
    } else if (this.godModeTimer > 0) {
      this.shake = Math.max(this.shake, 0.22);
    }
  }

  private updateEnemies(dt: number): void {
    const maxX = CORRIDOR_HALF_W - 0.8;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e || e.hp <= 0) continue;

      const slow = e.freezeTimer > 0 ? 0.35 : 1.0;
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        if (Math.random() < dt * 4) {
          this.damageEnemy(e, this.hero.damage * 0.3, 'magma', false);
          if (e.hp <= 0) continue;
        }
      }

      if (e.kind === 'obelisk' && e.z > -30 && e.z < -6) {
        e.vz = 1.0;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0.6 && e.attackTimer > 0) e.telegraphTimer = 0.6;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.3 + Math.random() * 0.6;
          e.telegraphTimer = 0;
          const dx = this.hero.x - e.x;
          const dz = this.hero.z - e.z;
          const len = Math.hypot(dx, dz) || 1;
          this.enemyShots.push({
            id: this.nextId++,
            x: e.x,
            y: 1.0,
            z: e.z + 1.0,
            vx: (dx / len) * 15,
            vz: (dz / len) * 15,
            radius: 0.55,
            life: 4.5,
          });
        }
      } else if (e.kind === 'juggernaut' && !e.charging && e.z > -32 && e.z < -8) {
        e.vz = 1.0;
        e.attackTimer -= dt * slow;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.charging = true;
            e.vz = 26;
            e.vx = 0;
          }
        } else if (e.attackTimer <= 0) {
          e.telegraphTimer = 0.78;
          this.audio.playWarningBeep();
        } else {
          e.x += Math.sign(this.hero.x - e.x) * Math.min(Math.abs(this.hero.x - e.x), 4.5 * dt);
        }
      } else if (e.kind === 'boss' && e.z > -24) {
        e.vz = Math.sin(this.elapsed * 1.2) * 1.2;
        e.attackTimer -= dt * slow;
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.5;
          for (let k = -2; k <= 2; k++) {
            const ang = k * 0.24;
            this.enemyShots.push({
              id: this.nextId++,
              x: e.x,
              y: 1.1,
              z: e.z + 2.2,
              vx: Math.sin(ang) * 14,
              vz: Math.cos(ang) * 14,
              radius: 0.65,
              life: 4.5,
            });
          }
        }
      }

      const knock = e.knockZ > 0 ? -e.knockZ * 5.0 : 0;
      e.knockZ = Math.max(0, e.knockZ - dt * 10);

      e.x += e.vx * dt * slow;
      e.z += (e.vz * slow + knock) * dt;
      e.rotY += e.rotSpeed * dt * slow;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 9);

      if (e.x < -maxX + e.radius) {
        e.x = -maxX + e.radius;
        e.vx = Math.abs(e.vx);
      } else if (e.x > maxX - e.radius) {
        e.x = maxX - e.radius;
        e.vx = -Math.abs(e.vx);
      }

      const distH = Math.hypot(e.x - this.hero.x, e.z - this.hero.z);
      if (distH < e.radius + this.hero.radius || e.z > BREACH_Z) {
        if (this.godModeTimer > 0) {
          this.damageEnemy(e, e.maxHp * 2, 'plasma', true);
        } else {
          this.damageHero(e.kind === 'boss' ? 2 : 1);
          if (e.kind !== 'boss') {
            this.spawnDebris(e.x, e.y, e.z, 0xff4066, 8, 9);
            this.enemies.splice(i, 1);
          }
        }
      }
    }
  }

  private updateEnemyShots(dt: number): void {
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const es = this.enemyShots[i];
      es.x += es.vx * dt;
      es.z += es.vz * dt;
      es.life -= dt;
      if (es.life <= 0 || es.z > BREACH_Z + 4 || Math.abs(es.x) > CORRIDOR_HALF_W) {
        this.enemyShots.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(es.x - this.hero.x, es.z - this.hero.z);
      if (dist < es.radius + this.hero.radius * 0.8) {
        this.enemyShots.splice(i, 1);
        if (this.godModeTimer <= 0) this.damageHero(1);
      } else if (!es.grazed && dist < this.hero.radius + 1.8 && this.godModeTimer <= 0) {
        es.grazed = true;
        this.addGodCharge(3.0);
        this.pops.push({ x: this.hero.x, y: 2.3, z: this.hero.z, vy: 2.0, text: 'GRAZE +3%', color: '#ffd166', size: 13, life: 0.55, maxLife: 0.55 });
      }
    }
  }

  private updateGems(dt: number): void {
    const magnetR = 9.0 * (1 + this.getSkillLevel('magnet') * 0.5) * (this.godModeTimer > 0 ? 2.5 : 1.0);
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      g.life -= dt;
      if (g.life <= 0) {
        this.gems.splice(i, 1);
        continue;
      }
      const dx = this.hero.x - g.x;
      const dz = this.hero.z - g.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist < magnetR || this.godModeTimer > 0) g.magnet = true;

      if (g.magnet) {
        g.vx += ((dx / dist) * 28 - g.vx) * Math.min(1, dt * 10);
        g.vz += ((dz / dist) * 28 - g.vz) * Math.min(1, dt * 10);
        g.y += (0.9 - g.y) * Math.min(1, dt * 8);
      } else {
        g.vy -= 18 * dt;
        g.y = Math.max(0.45, g.y + g.vy * dt);
        if (g.y <= 0.45) g.vy = Math.abs(g.vy) * 0.35;
        g.vx *= Math.pow(0.25, dt);
        g.vz = g.vz * Math.pow(0.35, dt) + 6.5 * dt;
      }

      g.x += g.vx * dt;
      g.z += g.vz * dt;
      if (dist < this.hero.radius + 0.9) {
        this.runDna += g.value;
        this.audio.playGemPickup(this.runDna);
        this.gems.splice(i, 1);
      }
    }
  }

  private damageHero(dmg: number): void {
    if (this.hero.invulnTimer > 0 || this.godModeTimer > 0 || this.godRiserTimer > 0) return;
    this.hero.hp = Math.max(0, this.hero.hp - dmg);
    this.hero.invulnTimer = 1.25;
    this.combo = Math.floor(this.combo * 0.5);
    this.shake = 0.85;
    this.audio.playDamage();
    this.spawnDebris(this.hero.x, 1.0, this.hero.z, 0xff3358, 12, 10);
    this.pops.push({ x: this.hero.x, y: 2.5, z: this.hero.z, vy: 2.4, text: `-${dmg} ♥ ЩИТ!`, color: '#ff4f6e', size: 17, life: 0.9, maxLife: 0.9 });

    if (this.hero.hp <= 0) {
      this.endRunToTree('ЩИТ РАЗБИТ · ПРОКАЧАЙ РУНЫ В ДЕРЕВЕ');
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.vy -= 26 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.15) {
        d.y = 0.15;
        d.vy = Math.abs(d.vy) * 0.42;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.life -= dt;
      if (d.life <= 0) this.debris.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 10);
      r.alpha -= dt * 2.4;
      if (r.alpha <= 0.02) this.rings.splice(i, 1);
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) this.arcs.splice(i, 1);
    }
    for (let i = this.wallFlashes.length - 1; i >= 0; i--) {
      this.wallFlashes[i].strength -= dt * 3.8;
      if (this.wallFlashes[i].strength <= 0) this.wallFlashes.splice(i, 1);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.pops.splice(i, 1);
    }
  }

  private spawnDebris(x: number, y: number, z: number, color: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= MAX_DEBRIS) this.debris.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.3 + Math.random() * 0.8);
      const maxLife = 0.45 + Math.random() * 0.45;
      this.debris.push({
        x,
        y,
        z,
        vx: Math.cos(a) * spd,
        vy: 3.5 + Math.random() * 6.5,
        vz: Math.sin(a) * spd,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 14,
        vry: (Math.random() - 0.5) * 14,
        scale: 0.16 + Math.random() * 0.28,
        color,
        life: maxLife,
        maxLife,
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
