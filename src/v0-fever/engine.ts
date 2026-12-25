import {
  GATE_INTERVAL_SEC,
  GATE_POOL,
  TEMP_BASE,
  TEMP_MAX,
  TEMP_OVERDRIVE,
  TEMP_OVERHEAT,
  TEMP_STAGE1,
  WALL_MARGIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { AdaptiveAudioEngine } from './audio';
import { platformSDK } from './sdk';
import type {
  ActiveBuffRecord,
  BackgroundCell,
  Bullet,
  Enemy,
  EnemyKind,
  FeverStage,
  FloatingText,
  GameSnapshot,
  GateOption,
  GatePair,
  LightningArc,
  Particle,
  Player,
  Shockwave,
} from './types';

export class FeverCorridorEngine {
  public player: Player;
  public bullets: Bullet[] = [];
  public enemies: Enemy[] = [];
  public gates: GatePair[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public arcs: LightningArc[] = [];
  public texts: FloatingText[] = [];
  public bgCells: BackgroundCell[] = [];
  public activeBuffs: Map<string, ActiveBuffRecord> = new Map();

  public running = false;
  public gameOver = false;
  public elapsed = 0;
  public score = 0;
  public bestScore = 0;
  public kills = 0;
  public combo = 0;
  public comboTimer = 0;
  public wave = 1;
  public revivedOnce = false;

  public temp = TEMP_BASE;
  public peakTemp = TEMP_BASE;
  public feverStage: FeverStage = 0;
  public overdriveTimer = 0;
  public overdriveFlash = 0;
  public overheatTick = 0;
  public ventCooldown = 0;
  public bannerText = '';
  public bannerColor = '#5cf0ff';
  public bannerTimer = 0;

  public shake = 0;
  public hitstop = 0;
  public gateTimer = 7.5; // first gate arrives fast for instant dopamine

  private spawnTimer = 0.6;
  private bossTimer = 38;
  private nextEntityId = 1;
  private audio: AdaptiveAudioEngine;

  constructor(audio: AdaptiveAudioEngine) {
    this.audio = audio;
    this.bestScore = platformSDK.loadBestScore();
    this.player = this.createInitialPlayer();
    this.initBackgroundCells();
  }

  private createInitialPlayer(): Player {
    return {
      x: WORLD_WIDTH * 0.5,
      y: WORLD_HEIGHT - 115,
      targetX: WORLD_WIDTH * 0.5,
      targetY: WORLD_HEIGHT - 115,
      radius: 21,
      hp: 5,
      maxHp: 5,
      invulnTimer: 0,
      fireCooldown: 0,
      muzzleFlash: 0,
      streams: 2,
      damage: 14,
      fireRate: 6.2,
      pierce: 0,
      chainCount: 0,
      lysisLevel: 1, // subtle innate popping chain right from start!
      orbs: 1,
      orbAngle: 0,
      orbFireTimer: 0,
    };
  }

  private initBackgroundCells(): void {
    this.bgCells = [];
    for (let i = 0; i < 34; i++) {
      this.bgCells.push({
        x: Math.random(),
        y: Math.random(),
        radius: 6 + Math.random() * 28,
        speed: 0.015 + Math.random() * 0.045,
        alpha: 0.04 + Math.random() * 0.1,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public startNewRun(): void {
    this.player = this.createInitialPlayer();
    this.bullets = [];
    this.enemies = [];
    this.gates = [];
    this.particles = [];
    this.shockwaves = [];
    this.arcs = [];
    this.texts = [];
    this.activeBuffs.clear();

    this.running = true;
    this.gameOver = false;
    this.elapsed = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = 1;
    this.revivedOnce = false;

    this.temp = TEMP_BASE;
    this.peakTemp = TEMP_BASE;
    this.feverStage = 0;
    this.overdriveTimer = 0;
    this.overdriveFlash = 0;
    this.overheatTick = 0;
    this.ventCooldown = 0;
    this.bannerText = 'ВОЛНА 1 · ЗАЩИТА СОСУДА';
    this.bannerColor = '#66f3ff';
    this.bannerTimer = 2.0;

    this.shake = 0;
    this.hitstop = 0;
    this.gateTimer = 7.5;
    this.spawnTimer = 0.4;
    this.bossTimer = 38;

    this.audio.unlockAndStart();
    this.audio.setIntensity(0, this.getBpm());
    this.spawnSwarmPack(5);
  }

  public reviveWithOverdrive(): void {
    if (!this.gameOver) return;
    this.revivedOnce = true;
    this.gameOver = false;
    this.running = true;
    this.player.hp = this.player.maxHp;
    this.player.invulnTimer = 2.6;
    this.temp = 40.0;
    this.overdriveTimer = 9.0;
    this.overdriveFlash = 1.0;
    this.feverStage = 2;
    this.audio.setIntensity(2, this.getBpm());
    this.audio.playThermalVent();

    // Clear nearby threats dramatically
    for (const e of [...this.enemies]) {
      if (e.y > WORLD_HEIGHT * 0.25) {
        this.damageEnemy(e, e.maxHp * 2, true);
      }
    }
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 20,
      maxRadius: 420,
      color: '#ffbe4d',
      alpha: 1,
      lineWidth: 8,
    });
    this.shake = 18;
    this.showBanner('ЦИТОКИНОВЫЙ ВЗРЫВ!', '#ffcf54', 2.2);
  }

  public setPointerTarget(worldX: number, worldY: number): void {
    const minX = WALL_MARGIN + this.player.radius + 6;
    const maxX = WORLD_WIDTH - WALL_MARGIN - this.player.radius - 6;
    const minY = WORLD_HEIGHT * 0.56;
    const maxY = WORLD_HEIGHT - 64;
    this.player.targetX = Math.max(minX, Math.min(maxX, worldX));
    this.player.targetY = Math.max(minY, Math.min(maxY, worldY));
  }

  public nudgeTarget(dx: number, dy: number): void {
    this.setPointerTarget(this.player.targetX + dx, this.player.targetY + dy);
  }

  public triggerThermalVent(): boolean {
    if (!this.running || this.gameOver) return false;
    if (this.temp < TEMP_OVERDRIVE || this.ventCooldown > 0) return false;

    this.ventCooldown = 5.0;
    const excess = Math.max(0.5, this.temp - 38.4);
    this.temp = 38.5;
    this.overdriveTimer = Math.max(0, this.overdriveTimer - 3);
    this.overdriveFlash = 0.85;
    this.shake = 22;
    this.hitstop = 0.04;
    this.audio.playThermalVent();

    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 18,
      maxRadius: 520,
      color: '#ffaa3b',
      alpha: 1,
      lineWidth: 10,
    });
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 10,
      maxRadius: 360,
      color: '#6bf6ff',
      alpha: 0.9,
      lineWidth: 5,
    });

    const blastDmg = (48 + this.player.damage * 4.5) * (1 + excess * 0.6);
    for (const enemy of [...this.enemies]) {
      this.damageEnemy(enemy, blastDmg, true);
    }

    this.spawnBurst(this.player.x, this.player.y, '#ffb84d', 36, 360, false);
    this.showBanner('ТЕРМО-СБРОС · ВОЛНА ОЧИЩЕНА!', '#ffd166', 1.8);
    return true;
  }

  public getBpm(): number {
    if (this.temp >= TEMP_OVERHEAT) return 156;
    if (this.temp >= TEMP_OVERDRIVE || this.overdriveTimer > 0) return 146;
    if (this.temp >= TEMP_STAGE1) {
      const t = (this.temp - TEMP_STAGE1) / (TEMP_OVERDRIVE - TEMP_STAGE1);
      return Math.round(122 + t * 14);
    }
    const t = Math.max(0, (this.temp - TEMP_BASE) / (TEMP_STAGE1 - TEMP_BASE));
    return Math.round(104 + t * 14);
  }

  public getSnapshot(): GameSnapshot {
    return {
      running: this.running,
      gameOver: this.gameOver,
      score: Math.floor(this.score),
      bestScore: Math.floor(this.bestScore),
      kills: this.kills,
      combo: this.combo,
      temp: this.temp,
      peakTemp: this.peakTemp,
      bpm: this.getBpm(),
      feverStage: this.feverStage,
      overdriveTimer: this.overdriveTimer,
      canVent: this.temp >= TEMP_OVERDRIVE && this.ventCooldown <= 0,
      gateCountdown: Math.max(0, this.gateTimer),
      wave: this.wave,
      revivedOnce: this.revivedOnce,
    };
  }

  public update(rawDt: number): void {
    const dt = Math.min(0.05, rawDt);

    // Background bokeh always gently drifts
    for (const c of this.bgCells) {
      c.y += c.speed * dt * (this.feverStage >= 2 ? 2.4 : 1.0);
      if (c.y > 1.1) {
        c.y = -0.1;
        c.x = Math.random();
      }
    }

    if (!this.running || this.gameOver) return;

    // Micro hitstop for crunchy impacts
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.shake = Math.max(0, this.shake - dt * 36);
      return;
    }

    this.elapsed += dt;
    this.wave = 1 + Math.floor(this.elapsed / 18);
    this.shake = Math.max(0, this.shake - dt * 42);
    this.overdriveFlash = Math.max(0, this.overdriveFlash - dt * 1.8);
    this.ventCooldown = Math.max(0, this.ventCooldown - dt);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Update Temperature & Fever Stages
    this.updateFeverState(dt);

    // Update Player movement & firing
    this.updatePlayer(dt);

    // Spawners
    this.updateSpawners(dt);

    // Update Entities
    this.updateGates(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateEffects(dt);
  }

  private updateFeverState(dt: number): void {
    const prevStage = this.feverStage;

    // Natural cooling (slower during combo/overdrive)
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      // Slight cooling only if above 40.2, otherwise stays hot during storm
      if (this.temp > 40.2) {
        this.temp -= 0.14 * dt;
      } else {
        this.temp = Math.max(TEMP_OVERDRIVE, this.temp);
      }
    } else {
      const coolRate = this.combo > 6 ? 0.1 : 0.24;
      this.temp = Math.max(TEMP_BASE, this.temp - coolRate * dt);
    }

    // Determine Stage
    let nextStage: FeverStage = 0;
    if (this.temp >= TEMP_OVERHEAT) nextStage = 3;
    else if (this.temp >= TEMP_OVERDRIVE || this.overdriveTimer > 0) nextStage = 2;
    else if (this.temp >= TEMP_STAGE1) nextStage = 1;
    else nextStage = 0;

    // Trigger CYTOKINE STORM DROP!
    if (nextStage >= 2 && prevStage < 2) {
      this.overdriveTimer = Math.max(this.overdriveTimer, 7.5);
      this.overdriveFlash = 1.0;
      this.shake = 16;
      this.hitstop = 0.032;
      this.audio.playOverdriveDrop();
      this.shockwaves.push({
        x: this.player.x,
        y: this.player.y,
        radius: 16,
        maxRadius: 340,
        color: '#ffbe45',
        alpha: 0.95,
        lineWidth: 7,
      });
      this.showBanner('39.5° · ЦИТОКИНОВЫЙ ШТОРМ!', '#ffcf54', 2.4);
    } else if (nextStage === 3 && prevStage < 3) {
      this.showBanner('41.2° ПЕРЕГРЕВ! [ПРОБЕЛ] — СБРОС', '#ff7052', 2.2);
    }

    // Overheat shield drain risk (above 41.2°)
    if (this.temp >= TEMP_OVERHEAT) {
      this.overheatTick += dt;
      if (this.overheatTick >= 1.8) {
        this.overheatTick = 0;
        if (this.player.hp > 1) {
          this.damagePlayer(1, true);
        }
      }
    } else {
      this.overheatTick = 0;
    }

    this.feverStage = nextStage;
    if (this.temp > this.peakTemp) this.peakTemp = this.temp;
    this.audio.setIntensity(this.feverStage, this.getBpm());
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const lerp = 1 - Math.exp(-18 * dt);
    p.x += (p.targetX - p.x) * lerp;
    p.y += (p.targetY - p.y) * lerp;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 12);
    p.orbAngle += dt * (this.feverStage >= 2 ? 4.4 : 2.6);

    const isOverdrive = this.feverStage >= 2;
    const rateMult = this.feverStage === 3 ? 2.45 : isOverdrive ? 2.05 : this.feverStage === 1 ? 1.3 : 1.0;
    const dmgMult = this.feverStage === 3 ? 2.2 : isOverdrive ? 1.65 : this.feverStage === 1 ? 1.2 : 1.0;

    p.fireCooldown -= dt;
    if (p.fireCooldown <= 0) {
      p.fireCooldown = 1 / (p.fireRate * rateMult);
      p.muzzleFlash = 1;
      this.firePlayerVolley(dmgMult, isOverdrive);
      this.audio.playShot(isOverdrive);
    }

    // Orbiting phagocyte helper spheres
    if (p.orbs > 0) {
      p.orbFireTimer -= dt;
      if (p.orbFireTimer <= 0 && this.enemies.length > 0) {
        p.orbFireTimer = isOverdrive ? 0.36 : 0.62;
        const orbDist = p.radius + 22;
        for (let i = 0; i < p.orbs; i++) {
          const ang = p.orbAngle + (i * Math.PI * 2) / p.orbs;
          const ox = p.x + Math.cos(ang) * orbDist;
          const oy = p.y + Math.sin(ang) * orbDist;
          const nearest = this.findNearestEnemy(ox, oy, 460);
          if (nearest) {
            const dx = nearest.x - ox;
            const dy = nearest.y - oy;
            const len = Math.hypot(dx, dy) || 1;
            const speed = 780;
            this.bullets.push({
              x: ox,
              y: oy,
              vx: (dx / len) * speed,
              vy: (dy / len) * speed,
              radius: isOverdrive ? 5.5 : 4.2,
              damage: p.damage * 0.72 * dmgMult,
              pierceLeft: 0,
              chainCount: p.chainCount > 0 ? 1 : 0,
              color: isOverdrive ? '#ffd166' : '#5ef7ff',
              isOverdrive,
              hitIds: new Set(),
              life: 1.4,
            });
          }
        }
      }
    }
  }

  private firePlayerVolley(dmgMult: number, isOverdrive: boolean): void {
    const p = this.player;
    const count = Math.min(7, p.streams + (isOverdrive ? 1 : 0));
    const speed = isOverdrive ? 1040 : 860;
    const spreadRad = count > 1 ? Math.min(0.32, (count - 1) * 0.055) : 0;

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      const angle = -Math.PI / 2 + t * spreadRad;
      const offsetX = t * Math.min(28, count * 6);
      this.bullets.push({
        x: p.x + offsetX,
        y: p.y - p.radius * 0.7,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: isOverdrive ? 6.2 : 4.6,
        damage: p.damage * dmgMult,
        pierceLeft: p.pierce + (isOverdrive ? 1 : 0),
        chainCount: p.chainCount,
        color: isOverdrive ? '#ffe07d' : '#7ef9ff',
        isOverdrive,
        hitIds: new Set(),
        life: 1.3,
      });
    }
  }

  private updateSpawners(dt: number): void {
    // Gate timer
    this.gateTimer -= dt;
    if (this.gateTimer <= 0) {
      this.gateTimer = GATE_INTERVAL_SEC;
      this.spawnGatePair();
    }

    // Boss timer
    this.bossTimer -= dt;
    if (this.bossTimer <= 0) {
      this.bossTimer = 42;
      this.spawnBoss();
    }

    // Wave swarms — even denser during Overdrive so you have TONS of viruses to shred!
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const overBoost = this.feverStage >= 2 ? 0.62 : 1.0;
      const baseInterval = Math.max(0.55, 1.45 - this.elapsed * 0.008);
      this.spawnTimer = baseInterval * overBoost;
      const packSize = Math.min(9, 3 + Math.floor(this.elapsed / 14) + (this.feverStage >= 2 ? 2 : 0));
      this.spawnSwarmPack(packSize);
    }
  }

  private spawnSwarmPack(count: number): void {
    const minX = WALL_MARGIN + 26;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 26;
    const scaleHp = 1 + this.elapsed * 0.028;
    const feverSpeed = this.feverStage === 3 ? 1.28 : this.feverStage === 2 ? 1.15 : 1.0;

    // Pick a formation center for satisfying clusters (ideal for chain lysis!)
    const clusterX = minX + Math.random() * (maxX - minX);

    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let kind: EnemyKind = 'coccus';
      if (this.elapsed > 14 && roll > 0.78) kind = 'blob';
      else if (this.elapsed > 6 && roll > 0.5) kind = 'hex';

      const spread = (Math.random() - 0.5) * 165;
      const x = Math.max(minX, Math.min(maxX, clusterX + spread));
      const y = -28 - Math.random() * 95;

      if (kind === 'coccus') {
        const hp = 20 * scaleHp;
        this.enemies.push({
          id: this.nextEntityId++,
          kind,
          x,
          y,
          vx: (Math.random() - 0.5) * 32,
          vy: (92 + Math.random() * 38) * feverSpeed,
          baseRadius: 14 + Math.random() * 4,
          hp,
          maxHp: hp,
          color: '#ff6b7a',
          glow: 'rgba(255, 107, 122, 0.55)',
          spikes: 9,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 2.4,
          hitFlash: 0,
          wobblePhase: Math.random() * Math.PI * 2,
          scoreValue: 25,
          heatGain: 0.075,
          freezeTimer: 0,
        });
      } else if (kind === 'hex') {
        const hp = 44 * scaleHp;
        this.enemies.push({
          id: this.nextEntityId++,
          kind,
          x,
          y,
          vx: (Math.random() - 0.5) * 44,
          vy: (74 + Math.random() * 24) * feverSpeed,
          baseRadius: 19,
          hp,
          maxHp: hp,
          color: '#e56bff',
          glow: 'rgba(229, 107, 255, 0.55)',
          spikes: 6,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 1.8,
          hitFlash: 0,
          wobblePhase: Math.random() * Math.PI * 2,
          scoreValue: 55,
          heatGain: 0.13,
          freezeTimer: 0,
        });
      } else {
        const hp = 88 * scaleHp;
        this.enemies.push({
          id: this.nextEntityId++,
          kind,
          x,
          y,
          vx: (Math.random() - 0.5) * 18,
          vy: (56 + Math.random() * 16) * feverSpeed,
          baseRadius: 24,
          hp,
          maxHp: hp,
          color: '#8bff57',
          glow: 'rgba(139, 255, 87, 0.5)',
          spikes: 12,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 1.1,
          hitFlash: 0,
          wobblePhase: Math.random() * Math.PI * 2,
          scoreValue: 95,
          heatGain: 0.2,
          freezeTimer: 0,
        });
      }
    }
  }

  private spawnBoss(): void {
    const hp = (520 + this.elapsed * 16);
    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'boss',
      x: WORLD_WIDTH * 0.5,
      y: -64,
      vx: 48,
      vy: 34,
      baseRadius: 46,
      hp,
      maxHp: hp,
      color: '#ff4f93',
      glow: 'rgba(255, 79, 147, 0.72)',
      spikes: 16,
      rot: 0,
      rotSpeed: 0.85,
      hitFlash: 0,
      wobblePhase: 0,
      scoreValue: 800,
      heatGain: 1.0,
      freezeTimer: 0,
    });
    this.showBanner('МЕГА-ПАТОГЕН ОБНАРУЖЕН!', '#ff70a6', 2.0);
  }

  private spawnGatePair(): void {
    // Smart gate pairing:
    // If player is overheating (>40.4), ensure one side offers Cryo Coolant
    // Otherwise often pair a Build Synergy with a Hot Fever Surge!
    const buildPool = GATE_POOL.filter((g) => !g.isHot && !g.isCool);
    const hotGate = GATE_POOL.find((g) => g.isHot)!;
    const coolGate = GATE_POOL.find((g) => g.isCool)!;

    const pickRandom = (arr: GateOption[]) => arr[Math.floor(Math.random() * arr.length)];
    let left: GateOption;
    let right: GateOption;

    if (this.temp >= 40.4) {
      left = pickRandom(buildPool);
      right = coolGate;
    } else if (Math.random() < 0.62) {
      left = pickRandom(buildPool);
      right = hotGate;
    } else {
      left = pickRandom(buildPool);
      const others = buildPool.filter((g) => g.id !== left.id);
      right = pickRandom(others);
    }

    if (Math.random() < 0.5) {
      const tmp = left;
      left = right;
      right = tmp;
    }

    this.gates.push({
      id: this.nextEntityId++,
      y: -52,
      height: 58,
      left,
      right,
      triggered: false,
    });
  }

  private updateGates(dt: number): void {
    const gateSpeed = this.feverStage >= 2 ? 148 : 118;
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.y += gateSpeed * dt;

      if (!g.triggered && Math.abs(g.y - this.player.y) < g.height * 0.5 + this.player.radius * 0.6) {
        g.triggered = true;
        const chosen = this.player.x < WORLD_WIDTH * 0.5 ? g.left : g.right;
        this.applyGateEffect(chosen);
      }

      if (g.y > WORLD_HEIGHT + 80 || g.triggered) {
        this.gates.splice(i, 1);
      }
    }
  }

  private applyGateEffect(opt: GateOption): void {
    const p = this.player;
    switch (opt.id) {
      case 'split':
        p.streams = Math.min(6, p.streams + 1);
        break;
      case 'chain':
        p.chainCount = Math.min(5, p.chainCount + 2);
        break;
      case 'lysis':
        p.lysisLevel = Math.min(5, p.lysisLevel + 1);
        break;
      case 'pierce':
        p.pierce = Math.min(6, p.pierce + 2);
        break;
      case 'orb':
        p.orbs = Math.min(6, p.orbs + 1);
        break;
      case 'rapid':
        p.fireRate = Math.min(14, p.fireRate * 1.32);
        break;
      case 'fever_surge':
        p.damage *= 1.32;
        this.addHeat(1.45);
        break;
      case 'cryo_cool':
        this.temp = Math.max(TEMP_BASE, this.temp - 1.6);
        p.hp = Math.min(p.maxHp, p.hp + 2);
        for (const e of this.enemies) {
          e.freezeTimer = 3.2;
        }
        break;
    }

    // Track active buff stacks for HUD
    const existing = this.activeBuffs.get(opt.id);
    if (existing) {
      existing.stacks += 1;
    } else {
      this.activeBuffs.set(opt.id, {
        id: opt.id,
        symbol: opt.symbol,
        label: opt.label,
        color: opt.color,
        stacks: 1,
      });
    }

    this.audio.playGate(Boolean(opt.isHot), Boolean(opt.isCool));
    this.shake = Math.max(this.shake, opt.isHot ? 12 : 7);
    this.hitstop = 0.02;
    this.spawnBurst(this.player.x, this.player.y, opt.color, 26, 260, false);
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: 16,
      maxRadius: 190,
      color: opt.color,
      alpha: 0.9,
      lineWidth: 5,
    });
    this.texts.push({
      x: this.player.x,
      y: this.player.y - 36,
      vy: -65,
      text: `${opt.symbol} ${opt.label}`,
      color: opt.color,
      size: 16,
      life: 1.15,
      maxLife: 1.15,
    });
  }

  private addHeat(amount: number): void {
    this.temp = Math.min(TEMP_MAX, this.temp + amount);
    if (this.temp >= TEMP_OVERDRIVE && this.overdriveTimer > 0) {
      // Kills gently extend Cytokine Storm!
      this.overdriveTimer = Math.min(11, this.overdriveTimer + amount * 0.45);
    }
  }

  private updateBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || b.y < -40 || b.x < WALL_MARGIN - 20 || b.x > WORLD_WIDTH - WALL_MARGIN + 20) {
        this.bullets.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const e of [...this.enemies]) {
        if (e.hp <= 0 || b.hitIds.has(e.id)) continue;
        const r = this.getEnemyVisualRadius(e) + b.radius;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        if (dx * dx + dy * dy <= r * r) {
          b.hitIds.add(e.id);
          this.damageEnemy(e, b.damage, b.isOverdrive);

          if (b.chainCount > 0) {
            this.triggerChainLightning(e, b.damage * 0.58, b.chainCount);
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        this.bullets.splice(i, 1);
      }
    }
  }

  private triggerChainLightning(source: Enemy, dmg: number, count: number): void {
    let fromX = source.x;
    let fromY = source.y;
    const visited = new Set<number>([source.id]);

    for (let c = 0; c < count; c++) {
      let best: Enemy | null = null;
      let bestDistSq = 155 * 155;
      for (const candidate of this.enemies) {
        if (visited.has(candidate.id) || candidate.hp <= 0) continue;
        const d2 = (candidate.x - fromX) ** 2 + (candidate.y - fromY) ** 2;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          best = candidate;
        }
      }
      if (!best) break;
      visited.add(best.id);
      this.arcs.push({
        x1: fromX,
        y1: fromY,
        x2: best.x,
        y2: best.y,
        color: this.feverStage >= 2 ? '#ffe07d' : '#6bf5ff',
        life: 0.14,
        maxLife: 0.14,
      });
      fromX = best.x;
      fromY = best.y;
      this.damageEnemy(best, dmg, false);
    }
  }

  public getEnemyVisualRadius(e: Enemy): number {
    // Swells visually as it gets pumped with damage before popping!
    const dmgRatio = 1 - Math.max(0, e.hp) / e.maxHp;
    return e.baseRadius * (1 + dmgRatio * 0.28);
  }

  private damageEnemy(e: Enemy, amount: number, isCrit: boolean): void {
    if (e.hp <= 0) return;
    e.hp -= amount;
    e.hitFlash = 1;

    // Small crisp impact sparks
    this.spawnBurst(e.x, e.y, e.color, 3, 95, true);

    if (e.hp <= 0) {
      this.killEnemy(e, isCrit);
    } else if (Math.random() < 0.28 || isCrit) {
      this.texts.push({
        x: e.x + (Math.random() - 0.5) * 14,
        y: e.y - e.baseRadius * 0.5,
        vy: -42,
        text: `${Math.round(amount)}`,
        color: isCrit ? '#ffe173' : '#d6faff',
        size: isCrit ? 14 : 11,
        life: 0.42,
        maxLife: 0.42,
      });
    }
  }

  private killEnemy(e: Enemy, isCrit: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);

    this.kills += 1;
    this.combo += 1;
    this.comboTimer = 2.6;

    const feverMult = this.feverStage === 3 ? 3.0 : this.feverStage === 2 ? 2.0 : this.feverStage === 1 ? 1.4 : 1.0;
    const gained = Math.round(e.scoreValue * feverMult * (1 + Math.min(2, this.combo * 0.02)));
    this.score += gained;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      platformSDK.saveBestScore(this.bestScore);
    }

    this.addHeat(e.heatGain);

    const isBig = e.kind === 'boss' || e.kind === 'blob';
    this.audio.playPop(this.combo, isBig);

    // Popping micro-bubbles + crisp shockwave
    this.spawnBurst(e.x, e.y, e.color, isBig ? 26 : 12, isBig ? 240 : 145, true);
    if (this.shockwaves.length < 70) {
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        radius: e.baseRadius * 0.6,
        maxRadius: e.baseRadius * (e.kind === 'boss' ? 4.8 : 2.6 + this.player.lysisLevel * 0.45),
        color: this.feverStage >= 2 ? '#ffd166' : e.color,
        alpha: isBig ? 0.95 : 0.72,
        lineWidth: isBig ? 5 : 2.5,
      });
    }

    if (this.texts.length < 65 || e.kind === 'boss') {
      this.texts.push({
        x: e.x,
        y: e.y - 6,
        vy: -58,
        text: e.kind === 'boss' ? `БОСС УНИЧТОЖЕН +${gained}!` : `${gained}${isCrit ? '!' : ''}`,
        color: e.kind === 'boss' ? '#ffe070' : this.feverStage >= 2 ? '#ffd97a' : '#ffffff',
        size: e.kind === 'boss' ? 18 : isBig ? 15 : 13,
        life: e.kind === 'boss' ? 1.2 : 0.58,
        maxLife: e.kind === 'boss' ? 1.2 : 0.58,
      });
    }

    if (e.kind === 'boss') {
      this.shake = 20;
      this.hitstop = 0.045;
      this.showBanner('ПАТОГЕН РАЗОРВАН!', '#ffcf54', 1.8);
    } else if (this.feverStage >= 2) {
      this.shake = Math.max(this.shake, 3.2);
    }

    // Chain Lysis AoE splash — makes dense clusters chain-pop!
    if (this.player.lysisLevel > 0) {
      const blastRadius = 52 + this.player.lysisLevel * 22 + (e.kind === 'blob' ? 35 : 0);
      const splashDmg = (12 + this.player.lysisLevel * 12) * (this.feverStage >= 2 ? 1.5 : 1.0);
      for (const other of [...this.enemies]) {
        if (other.hp <= 0) continue;
        const dist = Math.hypot(other.x - e.x, other.y - e.y);
        if (dist <= blastRadius + other.baseRadius) {
          this.damageEnemy(other, splashDmg, this.feverStage >= 2);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const minX = WALL_MARGIN + 18;
    const maxX = WORLD_WIDTH - WALL_MARGIN - 18;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const slow = e.freezeTimer > 0 ? 0.35 : 1.0;
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);

      e.x += e.vx * dt * slow;
      e.y += e.vy * dt * slow;
      e.rot += e.rotSpeed * dt * slow;
      e.wobblePhase += dt * 5;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 8);

      // Bounce off vessel walls
      const r = e.baseRadius;
      if (e.x < minX + r) {
        e.x = minX + r;
        e.vx = Math.abs(e.vx);
      } else if (e.x > maxX - r) {
        e.x = maxX - r;
        e.vx = -Math.abs(e.vx);
      }

      // Boss gently hovers in upper-mid corridor
      if (e.kind === 'boss' && e.y > 210) {
        e.vy = Math.sin(this.elapsed * 1.4) * 26;
      }

      // Check collision with player
      const pDist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (pDist < this.getEnemyVisualRadius(e) + this.player.radius * 0.85) {
        this.damagePlayer(e.kind === 'boss' ? 2 : 1, false);
        if (e.kind !== 'boss') {
          this.spawnBurst(e.x, e.y, e.color, 12, 160, true);
          this.enemies.splice(i, 1);
          continue;
        }
      }

      // Enemy escaped bottom of corridor
      if (e.y > WORLD_HEIGHT + 45) {
        this.enemies.splice(i, 1);
        this.temp = Math.max(TEMP_BASE, this.temp - 0.15);
      }
    }
  }

  private damagePlayer(dmg: number, isOverheat: boolean): void {
    if (!isOverheat && this.player.invulnTimer > 0) return;
    this.player.hp = Math.max(0, this.player.hp - dmg);
    if (!isOverheat) {
      this.player.invulnTimer = 1.1;
      this.combo = 0;
    }
    this.shake = 14;
    this.audio.playDamage();
    this.spawnBurst(this.player.x, this.player.y, isOverheat ? '#ff9d3b' : '#ff5f7a', 18, 220, false);

    if (this.player.hp <= 0) {
      this.gameOver = true;
      this.running = false;
      this.audio.setIntensity(0, 96);
      platformSDK.saveBestScore(this.score);
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.18, dt);
      pt.vy *= Math.pow(0.18, dt);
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
      const a = this.arcs[i];
      a.life -= dt;
      if (a.life <= 0) this.arcs.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy * dt;
      t.life -= dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number, isBubble: boolean): void {
    if (this.particles.length > 340) return;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      const maxLife = 0.28 + Math.random() * 0.36;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: isBubble ? 2.5 + Math.random() * 5.5 : 2 + Math.random() * 3.5,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        isBubble,
      });
    }
  }

  private findNearestEnemy(x: number, y: number, maxDist: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD2 = maxDist * maxDist;
    for (const e of this.enemies) {
      if (e.y < -10) continue;
      const d2 = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }

  private showBanner(text: string, color: string, dur: number): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = dur;
  }
}
