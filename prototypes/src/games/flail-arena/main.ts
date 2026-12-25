import '../../shared/common.css';
import { sdk } from '../../shared/sdk';
import { SynthAudio } from '../../shared/audio';
import {
  DebrisPlate,
  Enemy,
  EnemyKind,
  Flail,
  FloatingText,
  Particle,
  Projectile,
  RingWave,
  SaveData,
  UPGRADES,
  UpgradeDef,
  UpgradeId,
} from './types';

const SAVE_KEY = 'flail-core-v1';
const SUBSTEPS = 6;
const LINK_COUNT = 5;
const GRAVITY = 360;
const OVERCHARGE_SPEED = 780;
const HOT_SPEED = 420;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hypot(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

function angleDiff(a: number, b: number): number {
  let d = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

class FlailArenaGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio = new SynthAudio();

  private width = window.innerWidth;
  private height = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);

  private save: SaveData = sdk.load<SaveData>(SAVE_KEY, { bestWave: 0, bestKills: 0 });
  private state: 'start' | 'playing' | 'draft' | 'gameover' = 'start';

  // Player craft
  private px = window.innerWidth * 0.5;
  private py = window.innerHeight * 0.5;
  private pvx = 0;
  private pvy = 0;
  private readonly playerRadius = 18;
  private pointerX = window.innerWidth * 0.5;
  private pointerY = window.innerHeight * 0.5;
  private pointerMoved = false;
  private hp = 100;
  private maxHp = 100;
  private invulnTimer = 0;
  private dashCooldown = 0;
  private dashFlash = 0;

  // Run state
  private wave = 1;
  private waveTimer = 28;
  private spawnTimer = 0.6;
  private bossSpawnedThisWave = false;
  private kills = 0;
  private parries = 0;
  private nextId = 1;
  private hitstopTimer = 0;
  private screenShake = 0;
  private lastWhooshAt = 0;
  private rewardedUsedThisDraft = false;

  // Upgrades
  private levels: Record<UpgradeId, number> = {
    dual_flail: 0,
    electro_chain: 0,
    heavy_hammer: 0,
    cleave_blade: 0,
    jet_whip: 0,
    long_chain: 0,
    parry_prism: 0,
  };

  // World entities
  private flails: Flail[] = [];
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private debris: DebrisPlate[] = [];
  private particles: Particle[] = [];
  private rings: RingWave[] = [];
  private floats: FloatingText[] = [];
  private afterimages: Array<{ x: number; y: number; life: number }> = [];

  // DOM
  private readonly hudWave = document.getElementById('hud-wave')!;
  private readonly hudHp = document.getElementById('hud-hp')!;
  private readonly hudSpeed = document.getElementById('hud-speed')!;
  private readonly hudDash = document.getElementById('hud-dash')!;
  private readonly btnMute = document.getElementById('btn-mute')!;
  private readonly controlsHint = document.getElementById('controls-hint')!;

  private readonly startOverlay = document.getElementById('start-overlay')!;
  private readonly startBest = document.getElementById('start-best')!;
  private readonly btnStart = document.getElementById('btn-start')!;

  private readonly draftOverlay = document.getElementById('draft-overlay')!;
  private readonly draftBadge = document.getElementById('draft-badge')!;
  private readonly draftStats = document.getElementById('draft-stats')!;
  private readonly draftGrid = document.getElementById('draft-grid')!;
  private readonly btnRewardedHeal = document.getElementById('btn-rewarded-heal') as HTMLButtonElement;

  private readonly gameoverOverlay = document.getElementById('gameover-overlay')!;
  private readonly gameoverSummary = document.getElementById('gameover-summary')!;
  private readonly btnRestart = document.getElementById('btn-restart')!;

  private lastFrameTime = performance.now();

  constructor() {
    this.canvas = document.getElementById('arena') as HTMLCanvasElement;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D unavailable');
    this.ctx = context;

    this.resize();
    this.bindEvents();
    this.syncFlailCount();
    this.updateStartBest();
    this.updateHud();

    requestAnimationFrame(this.loop);
  }

  private resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private get linkLen(): number {
    return 25 * (1 + this.levels.long_chain * 0.18);
  }

  private get headRadius(): number {
    return 18 * (1 + this.levels.heavy_hammer * 0.18);
  }

  private get dashMaxCooldown(): number {
    return Math.max(0.45, 1.35 * Math.pow(0.76, this.levels.jet_whip));
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());

    const setPointer = (x: number, y: number): void => {
      this.pointerX = x;
      this.pointerY = y;
      if (this.state === 'playing' && !this.pointerMoved) {
        this.pointerMoved = true;
        setTimeout(() => this.controlsHint.classList.add('hidden'), 2400);
      }
    };

    this.canvas.addEventListener('pointermove', (e) => {
      setPointer(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      setPointer(e.clientX, e.clientY);
      if (this.state === 'playing') {
        this.triggerWhipDash();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        this.audio.unlock();
        this.triggerWhipDash();
      }
    });

    this.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.btnMute.textContent = muted ? '🔇 Тихо' : '🔊 Звук';
    });

    this.btnStart.addEventListener('click', () => {
      this.audio.unlock();
      this.startNewRun();
    });

    this.btnRestart.addEventListener('click', () => {
      this.audio.unlock();
      this.startNewRun();
    });

    this.btnRewardedHeal.addEventListener('click', async () => {
      if (this.rewardedUsedThisDraft) return;
      const ok = await sdk.showRewardedAd('flail_core_heal_reroll');
      if (!ok) return;
      this.rewardedUsedThisDraft = true;
      this.hp = Math.min(this.maxHp, this.hp + 40);
      this.audio.upgrade();
      this.populateDraftCards();
      this.btnRewardedHeal.disabled = true;
      this.btnRewardedHeal.textContent = '✓ +40 HP получено и карты обновлены';
      this.updateHud();
    });
  }

  private updateStartBest(): void {
    if (this.save.bestWave > 0) {
      this.startBest.textContent = `Рекорд: Волна ${this.save.bestWave} · Сбито конструктов: ${this.save.bestKills}`;
    } else {
      this.startBest.textContent = '';
    }
  }

  private createFlail(angleOffset: number): Flail {
    const nodes = [];
    const len = this.linkLen;
    for (let i = 0; i <= LINK_COUNT; i++) {
      const x = this.px + Math.cos(angleOffset) * len * i;
      const y = this.py + Math.sin(angleOffset) * len * i;
      nodes.push({ x, y, px: x, py: y });
    }
    return {
      nodes,
      headVx: 0,
      headVy: 0,
      headSpeed: 0,
      trail: [],
      hitCooldowns: new Map(),
      chainZapCooldowns: new Map(),
    };
  }

  private syncFlailCount(): void {
    const target = 1 + this.levels.dual_flail;
    while (this.flails.length < target) {
      const idx = this.flails.length;
      const angle = Math.PI * 0.5 + idx * ((Math.PI * 2) / Math.max(2, target));
      this.flails.push(this.createFlail(angle));
    }
  }

  private startNewRun(): void {
    this.levels = {
      dual_flail: 0,
      electro_chain: 0,
      heavy_hammer: 0,
      cleave_blade: 0,
      jet_whip: 0,
      long_chain: 0,
      parry_prism: 0,
    };
    this.wave = 1;
    this.hp = 100;
    this.maxHp = 100;
    this.kills = 0;
    this.parries = 0;
    this.invulnTimer = 0;
    this.dashCooldown = 0;
    this.px = this.width * 0.5;
    this.py = this.height * 0.52;
    this.pointerX = this.px;
    this.pointerY = this.py;
    this.pvx = 0;
    this.pvy = 0;
    this.flails = [];
    this.syncFlailCount();
    this.startWave(1);
  }

  private startWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveTimer = 26 + Math.min(waveNum * 2, 14);
    this.spawnTimer = 0.35;
    this.bossSpawnedThisWave = false;
    this.enemies = [];
    this.projectiles = [];
    this.debris = [];
    this.rings = [];
    this.floats = [];
    this.afterimages = [];
    this.hitstopTimer = 0;
    this.state = 'playing';

    this.startOverlay.classList.remove('visible');
    this.draftOverlay.classList.remove('visible');
    this.gameoverOverlay.classList.remove('visible');
    document.body.classList.remove('modal-open');

    // Immediate opening pack so action starts on second 0
    for (let i = 0; i < 3 + Math.min(waveNum, 4); i++) {
      this.spawnEnemy(i === 0 && waveNum >= 2 ? 'turret' : 'drone');
    }
    this.audio.tone(280, 0.14, 'triangle', 0.09, 520);
    this.updateHud();
  }

  private triggerWhipDash(): void {
    if (this.dashCooldown > 0) return;
    this.dashCooldown = this.dashMaxCooldown;
    this.dashFlash = 0.22;

    const dx = this.pointerX - this.px;
    const dy = this.pointerY - this.py;
    const dist = hypot(dx, dy);
    const nx = dist > 8 ? dx / dist : Math.cos(Math.atan2(this.pvy, this.pvx) || 0);
    const ny = dist > 8 ? dy / dist : Math.sin(Math.atan2(this.pvy, this.pvx) || 0);

    const impulse = 980 + this.levels.jet_whip * 120;
    this.pvx = nx * impulse;
    this.pvy = ny * impulse;

    // Also impart a tangential whip snap to flail heads
    for (const f of this.flails) {
      const head = f.nodes[f.nodes.length - 1];
      const rx = head.x - this.px;
      const ry = head.y - this.py;
      const rlen = hypot(rx, ry) || 1;
      const tx = -ry / rlen;
      const ty = rx / rlen;
      head.px -= tx * 9;
      head.py -= ty * 9;
    }

    this.rings.push({
      x: this.px,
      y: this.py,
      radius: 12,
      maxRadius: 72 + this.levels.jet_whip * 28,
      color: '#fb923c',
      life: 0.24,
      maxLife: 0.24,
    });

    // Jet whip fire nova
    if (this.levels.jet_whip > 0) {
      const novaR = 95 + this.levels.jet_whip * 25;
      for (const e of this.enemies) {
        if (hypot(e.x - this.px, e.y - this.py) < novaR + e.radius) {
          this.damageEnemy(e, 18 + this.levels.jet_whip * 10, (e.x - this.px) * 5, (e.y - this.py) * 5, false);
        }
      }
    }

    this.audio.tone(180, 0.11, 'sawtooth', 0.08, 420);
  }

  private playClang(intensity: number): void {
    const vol = clamp(0.05 + intensity * 0.08, 0.05, 0.14);
    const base = 160 + intensity * 120;
    this.audio.tone(base, 0.09, 'sawtooth', vol * 0.85, base * 0.52);
    this.audio.tone(base * 2.75, 0.13, 'triangle', vol * 0.65, base * 1.9);
    if (intensity > 0.75) {
      this.audio.tone(92, 0.16, 'sine', vol, 44);
    }
  }

  private playParry(): void {
    this.audio.tone(780, 0.08, 'triangle', 0.1, 1380);
    setTimeout(() => this.audio.tone(1180, 0.12, 'sine', 0.09, 1760), 35);
  }

  private spawnEnemy(forcedKind?: EnemyKind): void {
    const margin = 46;
    const edge = Math.floor(Math.random() * 4);
    let x = margin;
    let y = margin;
    if (edge === 0) {
      x = margin + Math.random() * (this.width - margin * 2);
      y = -24;
    } else if (edge === 1) {
      x = this.width + 24;
      y = 70 + Math.random() * (this.height - 140);
    } else if (edge === 2) {
      x = margin + Math.random() * (this.width - margin * 2);
      y = this.height + 24;
    } else {
      x = -24;
      y = 70 + Math.random() * (this.height - 140);
    }

    let kind: EnemyKind = forcedKind ?? 'drone';
    if (!forcedKind) {
      const r = Math.random();
      if (this.wave >= 3 && !this.bossSpawnedThisWave && this.waveTimer < 18) {
        kind = 'juggernaut';
        this.bossSpawnedThisWave = true;
      } else if (this.wave >= 2 && r < 0.24) {
        kind = 'turret';
      } else if (this.wave >= 1 && r < 0.48) {
        kind = 'shielder';
      } else {
        kind = 'drone';
      }
    }

    const scale = 1 + (this.wave - 1) * 0.22;

    if (kind === 'juggernaut') {
      const plates = 4 + Math.min(this.wave, 4);
      this.enemies.push({
        id: this.nextId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 36,
        mass: 3.4,
        hp: Math.round(165 * scale),
        maxHp: Math.round(165 * scale),
        armorPlates: plates,
        maxArmorPlates: plates,
        facing: 0,
        shieldHp: 0,
        maxShieldHp: 0,
        fireTimer: 1.6,
        hitFlash: 0,
        launchedTimer: 0,
        spinAngle: 0,
      });
      this.floats.push({
        x: this.width * 0.5,
        y: 110,
        vy: -16,
        text: '⚠️ ДЖАГГЕРНАУТ ПРИБЫЛ!',
        color: '#fbbf24',
        scale: 1.35,
        life: 1.8,
        maxLife: 1.8,
      });
      this.audio.alert();
      return;
    }

    if (kind === 'shielder') {
      this.enemies.push({
        id: this.nextId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 22,
        mass: 1.5,
        hp: Math.round(46 * scale),
        maxHp: Math.round(46 * scale),
        armorPlates: 2,
        maxArmorPlates: 2,
        facing: Math.atan2(this.py - y, this.px - x),
        shieldHp: Math.round(40 * scale),
        maxShieldHp: Math.round(40 * scale),
        fireTimer: 99,
        hitFlash: 0,
        launchedTimer: 0,
        spinAngle: 0,
      });
      return;
    }

    if (kind === 'turret') {
      this.enemies.push({
        id: this.nextId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 21,
        mass: 1.25,
        hp: Math.round(38 * scale),
        maxHp: Math.round(38 * scale),
        armorPlates: 1,
        maxArmorPlates: 1,
        facing: 0,
        shieldHp: 0,
        maxShieldHp: 0,
        fireTimer: 1.3 + Math.random() * 0.9,
        hitFlash: 0,
        launchedTimer: 0,
        spinAngle: 0,
      });
      return;
    }

    this.enemies.push({
      id: this.nextId++,
      kind: 'drone',
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 16,
      mass: 0.85,
      hp: Math.round(24 * scale),
      maxHp: Math.round(24 * scale),
      armorPlates: 1,
      maxArmorPlates: 1,
      facing: 0,
      shieldHp: 0,
      maxShieldHp: 0,
      fireTimer: 99,
      hitFlash: 0,
      launchedTimer: 0,
      spinAngle: 0,
    });
  }

  private spawnSparks(x: number, y: number, count: number, color: string, speed = 260): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      const life = 0.22 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        size: 2 + Math.random() * 3.5,
        color,
        life,
        maxLife: life,
      });
    }
  }

  private spawnArmorDebris(x: number, y: number, vx: number, vy: number, color: string): void {
    const life = 0.65 + Math.random() * 0.35;
    this.debris.push({
      x,
      y,
      vx: vx + (Math.random() - 0.5) * 180,
      vy: vy + (Math.random() - 0.5) * 180 - 80,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 16,
      w: 11 + Math.random() * 7,
      h: 6 + Math.random() * 4,
      color,
      life,
      maxLife: life,
    });
  }

  private damageEnemy(
    e: Enemy,
    dmg: number,
    knockVx: number,
    knockVy: number,
    isOvercharge: boolean
  ): boolean {
    if (e.hp <= 0) return false;
    e.hp -= dmg;
    e.hitFlash = 0.14;
    e.vx += knockVx / e.mass;
    e.vy += knockVy / e.mass;

    if (hypot(knockVx, knockVy) / e.mass > 220) {
      e.launchedTimer = 0.55;
    }

    // Rip off armor plates visually on heavy hits
    const targetPlates = Math.max(0, Math.ceil((e.hp / e.maxHp) * e.maxArmorPlates));
    while (e.armorPlates > targetPlates) {
      e.armorPlates--;
      this.spawnArmorDebris(e.x, e.y, knockVx * 0.35, knockVy * 0.35, '#d97706');
    }

    this.floats.push({
      x: e.x + (Math.random() - 0.5) * 16,
      y: e.y - e.radius - 4,
      vy: -56,
      text: isOvercharge ? `${Math.round(dmg)}!` : `${Math.round(dmg)}`,
      color: isOvercharge ? '#fde047' : '#f8fafc',
      scale: isOvercharge ? 1.25 : 0.95,
      life: 0.62,
      maxLife: 0.62,
    });

    if (e.hp <= 0) {
      this.kills++;
      this.spawnSparks(e.x, e.y, e.kind === 'juggernaut' ? 28 : 14, '#fbbf24', 320);
      this.spawnSparks(e.x, e.y, 10, '#38bdf8', 220);
      this.spawnArmorDebris(e.x, e.y, knockVx * 0.4, knockVy * 0.4, '#b45309');
      this.spawnArmorDebris(e.x, e.y, -knockVx * 0.2, -knockVy * 0.2, '#f59e0b');
      this.rings.push({
        x: e.x,
        y: e.y,
        radius: e.radius * 0.5,
        maxRadius: e.radius * (e.kind === 'juggernaut' ? 3.5 : 2.3),
        color: '#fbbf24',
        life: 0.28,
        maxLife: 0.28,
      });
      this.audio.pop(Math.min(this.kills, 14));
      return true;
    }
    return false;
  }

  private damagePlayer(amount: number, fromX: number, fromY: number): void {
    if (this.invulnTimer > 0 || this.state !== 'playing') return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.85;
    this.screenShake = Math.max(this.screenShake, 11);

    const dx = this.px - fromX;
    const dy = this.py - fromY;
    const d = hypot(dx, dy) || 1;
    this.pvx += (dx / d) * 420;
    this.pvy += (dy / d) * 420;

    this.spawnSparks(this.px, this.py, 16, '#38bdf8', 280);
    this.rings.push({
      x: this.px,
      y: this.py,
      radius: 14,
      maxRadius: 68,
      color: '#f87171',
      life: 0.28,
      maxLife: 0.28,
    });
    this.audio.alert();

    if (this.hp <= 0) {
      this.triggerGameOver();
    }
  }

  private updatePhysics(dt: number): void {
    const subDt = dt / SUBSTEPS;
    const len = this.linkLen;
    const pad = 22;

    for (let step = 0; step < SUBSTEPS; step++) {
      // Responsive spring-damper steering toward pointer (direct Hammerfight feel)
      const dx = this.pointerX - this.px;
      const dy = this.pointerY - this.py;
      const targetVx = clamp(dx * 13.5, -880, 880);
      const targetVy = clamp(dy * 13.5, -880, 880);
      const blend = 1 - Math.exp(-16 * subDt);
      this.pvx += (targetVx - this.pvx) * blend;
      this.pvy += (targetVy - this.pvy) * blend;

      this.px += this.pvx * subDt;
      this.py += this.pvy * subDt;

      // Soft arena boundaries
      if (this.px < pad) {
        this.px = pad;
        this.pvx = Math.abs(this.pvx) * 0.4;
      } else if (this.px > this.width - pad) {
        this.px = this.width - pad;
        this.pvx = -Math.abs(this.pvx) * 0.4;
      }
      if (this.py < 62) {
        this.py = 62;
        this.pvy = Math.abs(this.pvy) * 0.4;
      } else if (this.py > this.height - pad) {
        this.py = this.height - pad;
        this.pvy = -Math.abs(this.pvy) * 0.4;
      }

      // Verlet chain integration + distance constraints
      for (const flail of this.flails) {
        const nodes = flail.nodes;
        nodes[0].x = this.px;
        nodes[0].y = this.py;
        nodes[0].px = this.px;
        nodes[0].py = this.py;

        for (let i = 1; i < nodes.length; i++) {
          const n = nodes[i];
          const damp = i === nodes.length - 1 ? 0.9965 : 0.992;
          const vx = (n.x - n.px) * damp;
          const vy = (n.y - n.py) * damp;
          n.px = n.x;
          n.py = n.y;
          const grav = i === nodes.length - 1 ? GRAVITY * 1.15 : GRAVITY * 0.65;
          n.x += vx;
          n.y += vy + grav * subDt * subDt;
        }

        // Solve rigid chain links
        for (let iter = 0; iter < 5; iter++) {
          nodes[0].x = this.px;
          nodes[0].y = this.py;
          for (let i = 1; i < nodes.length; i++) {
            const a = nodes[i - 1];
            const b = nodes[i];
            const ldx = b.x - a.x;
            const ldy = b.y - a.y;
            const dist = hypot(ldx, ldy) || 0.0001;
            const diff = (dist - len) / dist;
            if (i === 1) {
              b.x -= ldx * diff;
              b.y -= ldy * diff;
            } else {
              const wA = i === nodes.length - 1 ? 0.68 : 0.5;
              const wB = 1 - wA;
              a.x += ldx * diff * wA;
              a.y += ldy * diff * wA;
              b.x -= ldx * diff * wB;
              b.y -= ldy * diff * wB;
            }
          }
        }

        const head = nodes[nodes.length - 1];
        // Bounce head off walls with metallic spark
        const hr = this.headRadius;
        if (head.x < hr) {
          const vx = head.x - head.px;
          head.x = hr;
          head.px = head.x + vx * 0.65;
        } else if (head.x > this.width - hr) {
          const vx = head.x - head.px;
          head.x = this.width - hr;
          head.px = head.x + vx * 0.65;
        }
        if (head.y < 54 + hr) {
          const vy = head.y - head.py;
          head.y = 54 + hr;
          head.py = head.y + vy * 0.65;
        } else if (head.y > this.height - hr) {
          const vy = head.y - head.py;
          head.y = this.height - hr;
          head.py = head.y + vy * 0.65;
        }

        flail.headVx = (head.x - head.px) / subDt;
        flail.headVy = (head.y - head.py) / subDt;
        flail.headSpeed = hypot(flail.headVx, flail.headVy);
      }
    }

    // Record glowing trails + whoosh audio
    let maxSpeed = 0;
    for (const flail of this.flails) {
      const head = flail.nodes[flail.nodes.length - 1];
      maxSpeed = Math.max(maxSpeed, flail.headSpeed);
      flail.trail.push({ x: head.x, y: head.y, speed: flail.headSpeed });
      if (flail.trail.length > 18) flail.trail.shift();

      // Tick cooldowns
      for (const [id, cd] of flail.hitCooldowns) {
        if (cd - dt <= 0) flail.hitCooldowns.delete(id);
        else flail.hitCooldowns.set(id, cd - dt);
      }
      for (const [id, cd] of flail.chainZapCooldowns) {
        if (cd - dt <= 0) flail.chainZapCooldowns.delete(id);
        else flail.chainZapCooldowns.set(id, cd - dt);
      }
    }

    const now = performance.now();
    if (maxSpeed > OVERCHARGE_SPEED && now - this.lastWhooshAt > 260) {
      this.lastWhooshAt = now;
      this.audio.tone(240 + Math.min(maxSpeed * 0.18, 220), 0.08, 'sine', 0.035, 160);
    }
  }

  private updateCombat(dt: number): void {
    const hr = this.headRadius;
    const parryBonus = this.levels.parry_prism * 9;

    // 1. Flail vs Projectiles (PARRY!)
    for (const proj of this.projectiles) {
      if (proj.friendly) continue;
      for (const flail of this.flails) {
        const head = flail.nodes[flail.nodes.length - 1];
        const hitR = hr + proj.radius + 10 + parryBonus;
        if (hypot(proj.x - head.x, proj.y - head.y) <= hitR) {
          this.parries++;
          proj.friendly = true;
          proj.damage = 46 + this.wave * 6;
          proj.color = '#38bdf8';
          proj.life = 2.6;

          // Aim deflected bolt toward nearest enemy or along flail swing
          let aimX = flail.headVx;
          let aimY = flail.headVy;
          let bestDist = Infinity;
          for (const e of this.enemies) {
            const d = hypot(e.x - proj.x, e.y - proj.y);
            if (d < bestDist) {
              bestDist = d;
              aimX = e.x - proj.x;
              aimY = e.y - proj.y;
            }
          }
          const len = hypot(aimX, aimY) || 1;
          const boltSpeed = 680;
          proj.vx = (aimX / len) * boltSpeed;
          proj.vy = (aimY / len) * boltSpeed;
          proj.homing = this.levels.parry_prism > 0;

          // Parry Prism splits into extra homing bolts!
          if (this.levels.parry_prism > 0) {
            const extra = 2;
            const baseA = Math.atan2(proj.vy, proj.vx);
            for (let k = 0; k < extra; k++) {
              const offset = (k === 0 ? -1 : 1) * 0.28;
              this.projectiles.push({
                id: this.nextId++,
                x: proj.x,
                y: proj.y,
                vx: Math.cos(baseA + offset) * boltSpeed * 0.92,
                vy: Math.sin(baseA + offset) * boltSpeed * 0.92,
                radius: 6,
                friendly: true,
                damage: Math.round(proj.damage * (0.55 + this.levels.parry_prism * 0.15)),
                life: 2.2,
                homing: true,
                color: '#7dd3fc',
              });
            }
          }

          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.screenShake = Math.max(this.screenShake, 7);
          this.spawnSparks(proj.x, proj.y, 16, '#7dd3fc', 320);
          this.rings.push({
            x: proj.x,
            y: proj.y,
            radius: 8,
            maxRadius: 56,
            color: '#38bdf8',
            life: 0.22,
            maxLife: 0.22,
          });
          this.floats.push({
            x: proj.x,
            y: proj.y - 14,
            vy: -55,
            text: 'ПАРИРОВАНИЕ!',
            color: '#7dd3fc',
            scale: 1.15,
            life: 0.75,
            maxLife: 0.75,
          });
          this.playParry();
          break;
        }
      }
    }

    // 2. Flail vs Enemies
    for (const flail of this.flails) {
      const head = flail.nodes[flail.nodes.length - 1];
      const speed = flail.headSpeed;
      const isOvercharge = speed >= OVERCHARGE_SPEED;

      for (const e of this.enemies) {
        if (e.hp <= 0) continue;

        // Electro-chain zap on intermediate links
        if (this.levels.electro_chain > 0 && !flail.chainZapCooldowns.has(e.id)) {
          let zapped = false;
          for (let i = 1; i < flail.nodes.length - 1; i++) {
            const n = flail.nodes[i];
            if (hypot(e.x - n.x, e.y - n.y) < e.radius + 12) {
              zapped = true;
              break;
            }
          }
          if (zapped) {
            flail.chainZapCooldowns.set(e.id, 0.24);
            const zapDmg = 10 + this.levels.electro_chain * 8;
            this.damageEnemy(e, zapDmg, 0, 0, false);
            this.spawnSparks(e.x, e.y, 5, '#818cf8', 160);
            this.audio.tone(620, 0.04, 'square', 0.04, 920);
          }
        }

        if (flail.hitCooldowns.has(e.id)) continue;

        const dx = e.x - head.x;
        const dy = e.y - head.y;
        const dist = hypot(dx, dy);
        if (dist <= hr + e.radius) {
          flail.hitCooldowns.set(e.id, 0.14);

          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;

          // Check Shielder front directional shield!
          if (e.kind === 'shielder' && e.shieldHp > 0) {
            const impactAngle = Math.atan2(head.y - e.y, head.x - e.x);
            if (Math.abs(angleDiff(impactAngle, e.facing)) < 1.15) {
              if (isOvercharge) {
                e.shieldHp = 0;
                this.floats.push({
                  x: e.x,
                  y: e.y - 26,
                  vy: -60,
                  text: 'ЩИТ ПРОБИТ!',
                  color: '#38bdf8',
                  scale: 1.15,
                  life: 0.75,
                  maxLife: 0.75,
                });
                this.spawnSparks(e.x, e.y, 18, '#38bdf8', 300);
              } else {
                // Deflected off front shield!
                e.shieldHp = Math.max(0, e.shieldHp - Math.round(speed * 0.03));
                head.px = head.x + nx * 8;
                head.py = head.y + ny * 8;
                e.vx += nx * 160;
                e.vy += ny * 160;
                this.spawnSparks(head.x + nx * hr, head.y + ny * hr, 10, '#38bdf8', 220);
                this.floats.push({
                  x: e.x,
                  y: e.y - 22,
                  vy: -42,
                  text: 'БЛОК!',
                  color: '#7dd3fc',
                  scale: 0.9,
                  life: 0.45,
                  maxLife: 0.45,
                });
                this.audio.tone(540, 0.07, 'triangle', 0.08, 360);
                continue;
              }
            }
          }

          const massMult = 1 + this.levels.heavy_hammer * 0.28;
          const baseDmg = Math.max(7, speed * 0.044 * massMult);
          const dmg = isOvercharge ? baseDmg * 1.6 : baseDmg;

          const knockStrength = (240 + speed * 0.72) * massMult;
          const kVx = flail.headVx * 0.55 + nx * knockStrength * 0.65;
          const kVy = flail.headVy * 0.55 + ny * knockStrength * 0.65;

          const killed = this.damageEnemy(e, dmg, kVx, kVy, isOvercharge);

          // Momentum recoil on flail head (Cleave Blade preserves spin on kills!)
          const preserve =
            killed && isOvercharge && this.levels.cleave_blade > 0
              ? 0.94
              : isOvercharge
                ? 0.72
                : 0.52;
          const curStepVx = head.x - head.px;
          const curStepVy = head.y - head.py;
          head.px = head.x - curStepVx * preserve;
          head.py = head.y - curStepVy * preserve;

          // Heavy hammer AoE shockwave on Overcharge
          if (isOvercharge) {
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.052);
            this.screenShake = Math.max(this.screenShake, 9 + this.levels.heavy_hammer * 2);
            this.spawnSparks(head.x, head.y, 16, '#fde047', 340);
            const shockR = 72 + this.levels.heavy_hammer * 28;
            this.rings.push({
              x: e.x,
              y: e.y,
              radius: 12,
              maxRadius: shockR,
              color: '#facc15',
              life: 0.24,
              maxLife: 0.24,
            });
            if (this.levels.heavy_hammer > 0) {
              for (const other of this.enemies) {
                if (other.id === e.id || other.hp <= 0) continue;
                const od = hypot(other.x - e.x, other.y - e.y);
                if (od < shockR + other.radius) {
                  const onx = (other.x - e.x) / (od || 1);
                  const ony = (other.y - e.y) / (od || 1);
                  this.damageEnemy(other, dmg * 0.45, onx * 380, ony * 380, false);
                }
              }
            }
          } else {
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.02);
            this.screenShake = Math.max(this.screenShake, 4);
            this.spawnSparks(head.x, head.y, 7, '#fb923c', 200);
          }

          this.playClang(clamp(speed / 1000, 0.2, 1));
        }
      }
    }

    // 3. Update Enemies & Bowling Collisions
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.launchedTimer > 0) e.launchedTimer = Math.max(0, e.launchedTimer - dt);
      e.spinAngle += dt * (e.kind === 'drone' ? 4 : 1.5);

      const dx = this.px - e.x;
      const dy = this.py - e.y;
      const dist = hypot(dx, dy) || 1;
      const desiredAngle = Math.atan2(dy, dx);

      if (e.kind === 'shielder') {
        // Slowly rotate shield toward player so player can flank it
        const diff = angleDiff(desiredAngle, e.facing);
        e.facing += clamp(diff, -2.1 * dt, 2.1 * dt);
      } else {
        e.facing = desiredAngle;
      }

      // Movement AI
      const moveSpeed =
        e.kind === 'drone'
          ? 145 + this.wave * 6
          : e.kind === 'shielder'
            ? 95 + this.wave * 4
            : e.kind === 'juggernaut'
              ? 68
              : 85;

      if (e.kind === 'turret') {
        const ideal = 250;
        const dir = dist > ideal + 40 ? 1 : dist < ideal - 50 ? -0.7 : 0;
        e.vx += ((dx / dist) * moveSpeed * dir - e.vx) * (2.6 * dt);
        e.vy += ((dy / dist) * moveSpeed * dir - e.vy) * (2.6 * dt);

        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && dist < 560) {
          e.fireTimer = Math.max(1.5, 2.6 - this.wave * 0.1);
          const bSpeed = 270 + this.wave * 12;
          this.projectiles.push({
            id: this.nextId++,
            x: e.x + (dx / dist) * (e.radius + 6),
            y: e.y + (dy / dist) * (e.radius + 6),
            vx: (dx / dist) * bSpeed,
            vy: (dy / dist) * bSpeed,
            radius: 7,
            friendly: false,
            damage: 14,
            life: 4.5,
            homing: false,
            color: '#f43f5e',
          });
          this.audio.tone(360, 0.08, 'triangle', 0.05, 220);
        }
      } else {
        const steer = e.launchedTimer > 0 ? 1.1 : 3.2;
        e.vx += ((dx / dist) * moveSpeed - e.vx) * (steer * dt);
        e.vy += ((dy / dist) * moveSpeed - e.vy) * (steer * dt);

        if (e.kind === 'juggernaut') {
          e.fireTimer -= dt;
          if (e.fireTimer <= 0) {
            e.fireTimer = 2.4;
            for (let k = -1; k <= 1; k++) {
              const a = desiredAngle + k * 0.3;
              this.projectiles.push({
                id: this.nextId++,
                x: e.x + Math.cos(a) * (e.radius + 6),
                y: e.y + Math.sin(a) * (e.radius + 6),
                vx: Math.cos(a) * 260,
                vy: Math.sin(a) * 260,
                radius: 8,
                friendly: false,
                damage: 16,
                life: 4.5,
                homing: false,
                color: '#fb7185',
              });
            }
          }
        }
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // Wall slam damage when launched!
      if (e.launchedTimer > 0) {
        let wallHit = false;
        if (e.x < e.radius + 6) {
          e.x = e.radius + 6;
          e.vx = Math.abs(e.vx) * 0.55;
          wallHit = true;
        } else if (e.x > this.width - e.radius - 6) {
          e.x = this.width - e.radius - 6;
          e.vx = -Math.abs(e.vx) * 0.55;
          wallHit = true;
        }
        if (e.y < 58 + e.radius) {
          e.y = 58 + e.radius;
          e.vy = Math.abs(e.vy) * 0.55;
          wallHit = true;
        } else if (e.y > this.height - e.radius - 6) {
          e.y = this.height - e.radius - 6;
          e.vy = -Math.abs(e.vy) * 0.55;
          wallHit = true;
        }
        if (wallHit && hypot(e.vx, e.vy) > 150) {
          e.launchedTimer = 0;
          this.damageEnemy(e, 18, 0, 0, false);
          this.spawnSparks(e.x, e.y, 10, '#fbbf24', 220);
          this.playClang(0.45);
        }
      }

      // Enemy-enemy bowling collisions!
      for (let j = i + 1; j < this.enemies.length; j++) {
        const o = this.enemies[j];
        if (o.hp <= 0) continue;
        const cdx = o.x - e.x;
        const cdy = o.y - e.y;
        const cdist = hypot(cdx, cdy) || 0.01;
        const minDist = e.radius + o.radius;
        if (cdist < minDist) {
          const overlap = (minDist - cdist) * 0.5;
          const cnx = cdx / cdist;
          const cny = cdy / cdist;
          e.x -= cnx * overlap;
          e.y -= cny * overlap;
          o.x += cnx * overlap;
          o.y += cny * overlap;

          if (e.launchedTimer > 0 || o.launchedTimer > 0) {
            const relSpeed = hypot(e.vx - o.vx, e.vy - o.vy);
            if (relSpeed > 180) {
              const bowlDmg = Math.round(relSpeed * 0.055);
              if (e.launchedTimer > 0) {
                this.damageEnemy(o, bowlDmg, e.vx * 0.7, e.vy * 0.7, false);
                e.launchedTimer = 0.1;
              } else {
                this.damageEnemy(e, bowlDmg, o.vx * 0.7, o.vy * 0.7, false);
                o.launchedTimer = 0.1;
              }
              this.floats.push({
                x: (e.x + o.x) * 0.5,
                y: (e.y + o.y) * 0.5 - 12,
                vy: -48,
                text: 'БОУЛИНГ!',
                color: '#fb923c',
                scale: 1.0,
                life: 0.55,
                maxLife: 0.55,
              });
              this.playClang(0.5);
            }
          }
        }
      }

      // Enemy vs Player craft
      if (hypot(e.x - this.px, e.y - this.py) < e.radius + this.playerRadius) {
        this.damagePlayer(e.kind === 'juggernaut' ? 22 : 14, e.x, e.y);
      }
    }

    // 4. Update Projectiles
    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.homing && p.friendly && this.enemies.length > 0) {
        let best: Enemy | null = null;
        let bestD = Infinity;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const d = hypot(e.x - p.x, e.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          const spd = hypot(p.vx, p.vy) || 600;
          const dx = best.x - p.x;
          const dy = best.y - p.y;
          const d = hypot(dx, dy) || 1;
          p.vx += ((dx / d) * spd - p.vx) * (6.5 * dt);
          p.vy += ((dy / d) * spd - p.vy) * (6.5 * dt);
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.friendly) {
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          if (hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius) {
            this.damageEnemy(e, p.damage, p.vx * 0.45, p.vy * 0.45, true);
            this.spawnSparks(p.x, p.y, 10, '#38bdf8', 240);
            p.life = 0;
            break;
          }
        }
      } else {
        if (hypot(this.px - p.x, this.py - p.y) < this.playerRadius + p.radius) {
          this.damagePlayer(p.damage, p.x, p.y);
          p.life = 0;
        }
      }
    }

    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.projectiles = this.projectiles.filter(
      (p) => p.life > 0 && p.x > -40 && p.x < this.width + 40 && p.y > -40 && p.y < this.height + 40
    );
  }

  private updateVfx(dt: number): void {
    if (this.dashFlash > 0) {
      this.dashFlash = Math.max(0, this.dashFlash - dt);
      this.afterimages.push({ x: this.px, y: this.py, life: 0.16 });
    }
    for (const a of this.afterimages) a.life -= dt;
    this.afterimages = this.afterimages.filter((a) => a.life > 0);

    for (const d of this.debris) {
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 420 * dt;
      d.angle += d.spin * dt;
    }
    this.debris = this.debris.filter((d) => d.life > 0);

    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const r of this.rings) {
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.radius = r.maxRadius * t;
    }
    this.rings = this.rings.filter((r) => r.life > 0);

    for (const f of this.floats) {
      f.life -= dt;
      f.y += f.vy * dt;
    }
    this.floats = this.floats.filter((f) => f.life > 0);
  }

  private openDraft(): void {
    this.state = 'draft';
    this.rewardedUsedThisDraft = false;
    this.hp = Math.min(this.maxHp, this.hp + 15);
    this.saveBest();

    this.draftBadge.textContent = `Волна ${this.wave} пройдена! (+15 HP починка)`;
    this.draftStats.textContent = `Сбито конструктов: ${this.kills} · Парирований: ${this.parries}`;
    this.btnRewardedHeal.disabled = false;
    this.btnRewardedHeal.textContent = '⚡ +40 HP и переброс (Rewarded)';
    this.populateDraftCards();

    this.draftOverlay.classList.add('visible');
    document.body.classList.add('modal-open');
    this.audio.win();
  }

  private populateDraftCards(): void {
    this.draftGrid.innerHTML = '';
    const available = UPGRADES.filter((u) => this.levels[u.id] < u.maxLevel);
    const pool = [...available];
    const picks: UpgradeDef[] = [];
    while (picks.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }

    if (picks.length === 0) {
      const btn = document.createElement('button');
      btn.className = 'draft-card';
      btn.innerHTML = `<div class="draft-icon">🛡️</div><div class="draft-name">Полная починка</div><div class="draft-desc">Все улучшения кузницы на максимуме! Восстановить 100% HP.</div>`;
      btn.addEventListener('click', () => {
        this.hp = this.maxHp;
        this.startWave(this.wave + 1);
      });
      this.draftGrid.appendChild(btn);
      return;
    }

    for (const u of picks) {
      const cur = this.levels[u.id];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.innerHTML = `
        <div class="draft-icon">${u.icon}</div>
        <div class="draft-name">${u.name}</div>
        <div class="draft-lvl">Ур. ${cur} → ${cur + 1} / ${u.maxLevel}</div>
        <div class="draft-desc">${u.desc}</div>
      `;
      card.addEventListener('click', () => {
        this.levels[u.id]++;
        this.syncFlailCount();
        this.audio.upgrade();
        this.startWave(this.wave + 1);
      });
      this.draftGrid.appendChild(card);
    }
  }

  private triggerGameOver(): void {
    this.state = 'gameover';
    this.saveBest();
    this.gameoverSummary.textContent = `Ты дошёл до Волны ${this.wave}, сбил ${this.kills} конструктов и парировал ${this.parries} снарядов. Рекорд: Волна ${this.save.bestWave}.`;
    this.gameoverOverlay.classList.add('visible');
    document.body.classList.add('modal-open');
  }

  private saveBest(): void {
    if (this.wave > this.save.bestWave || this.kills > this.save.bestKills) {
      this.save = {
        bestWave: Math.max(this.save.bestWave, this.wave),
        bestKills: Math.max(this.save.bestKills, this.kills),
      };
      sdk.save(SAVE_KEY, this.save);
      this.updateStartBest();
    }
  }

  private updateHud(): void {
    this.hudWave.textContent = `⚔️ Волна ${this.wave} · ${Math.ceil(this.waveTimer)}с`;
    this.hudHp.textContent = `🛡️ ${Math.ceil(this.hp)}/${this.maxHp}`;
    this.hudHp.classList.toggle('low', this.hp <= 30);

    let maxSpd = 0;
    for (const f of this.flails) maxSpd = Math.max(maxSpd, f.headSpeed);
    this.hudSpeed.textContent =
      maxSpd >= OVERCHARGE_SPEED ? `🔥 ${Math.round(maxSpd / 10)} м/с CRIT!` : `⚒️ ${Math.round(maxSpd / 10)} м/с`;
    this.hudSpeed.classList.toggle('hot', maxSpd >= OVERCHARGE_SPEED);

    this.hudDash.textContent =
      this.dashCooldown <= 0 ? '🔥 РЫВОК ГОТОВ' : `🔥 ${this.dashCooldown.toFixed(1)}с`;
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.screenShake > 0.3) {
      const sx = (Math.random() - 0.5) * this.screenShake;
      const sy = (Math.random() - 0.5) * this.screenShake;
      ctx.translate(sx, sy);
    }

    // Atmospheric brass/forge sky backdrop
    const grad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.78
    );
    grad.addColorStop(0, '#1e2638');
    grad.addColorStop(1, '#0c101a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle mechanical arena grid
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.045)';
    ctx.lineWidth = 1;
    const step = 64;
    ctx.beginPath();
    for (let x = 0; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = 0; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Shockwave rings
    for (const r of this.rings) {
      ctx.save();
      ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Debris plates
    for (const d of this.debris) {
      ctx.save();
      ctx.globalAlpha = clamp(d.life / d.maxLife, 0, 1);
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
      ctx.restore();
    }

    // Enemies
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);

      const flash = e.hitFlash > 0;
      if (e.kind === 'drone') {
        ctx.rotate(e.facing);
        ctx.fillStyle = flash ? '#ffffff' : '#c2410c';
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.radius, 0);
        ctx.lineTo(-e.radius * 0.85, -e.radius * 0.78);
        ctx.lineTo(-e.radius * 0.45, 0);
        ctx.lineTo(-e.radius * 0.85, e.radius * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.kind === 'shielder') {
        ctx.fillStyle = flash ? '#ffffff' : '#92400e';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Front directional energy shield
        if (e.shieldHp > 0) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 5, e.facing - 1.05, e.facing + 1.05);
          ctx.stroke();
        }
      } else if (e.kind === 'turret') {
        ctx.rotate(e.spinAngle * 0.6);
        ctx.fillStyle = flash ? '#ffffff' : '#9d174d';
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const rx = Math.cos(a) * e.radius;
          const ry = Math.sin(a) * e.radius;
          if (k === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Telegraph charge ring
        if (e.fireTimer < 0.7) {
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 6 + (0.7 - e.fireTimer) * 10, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Juggernaut boss
        ctx.fillStyle = flash ? '#ffffff' : '#78350f';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Orbiting armor plates
        for (let p = 0; p < e.armorPlates; p++) {
          const a = e.spinAngle + (p * Math.PI * 2) / Math.max(1, e.maxArmorPlates);
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(e.radius - 4, -7, 9, 14);
          ctx.restore();
        }
        // Glowing core
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      // Compact HP bar if damaged
      if (e.hp < e.maxHp) {
        const bw = e.radius * 2;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(-bw * 0.5, e.radius + 7, bw, 4);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-bw * 0.5, e.radius + 7, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      }

      ctx.restore();
    }

    // Projectiles
    for (const p of this.projectiles) {
      ctx.save();
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Flail trails, chains, and heavy heads
    const hr = this.headRadius;
    for (const flail of this.flails) {
      // Ribbon trail
      for (let i = 1; i < flail.trail.length; i++) {
        const prev = flail.trail[i - 1];
        const cur = flail.trail[i];
        const alpha = (i / flail.trail.length) * 0.65;
        const hot = cur.speed >= OVERCHARGE_SPEED;
        const warm = cur.speed >= HOT_SPEED;
        ctx.strokeStyle = hot
          ? `rgba(253, 224, 71, ${alpha})`
          : warm
            ? `rgba(251, 146, 60, ${alpha})`
            : `rgba(148, 163, 184, ${alpha * 0.5})`;
        ctx.lineWidth = hr * (i / flail.trail.length) * (hot ? 1.25 : 0.85);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.stroke();
      }

      // Chain links
      ctx.strokeStyle = this.levels.electro_chain > 0 ? '#818cf8' : '#94a3b8';
      ctx.lineWidth = this.levels.electro_chain > 0 ? 4 : 3.5;
      ctx.beginPath();
      for (let i = 0; i < flail.nodes.length; i++) {
        const n = flail.nodes[i];
        if (i === 0) ctx.moveTo(n.x, n.y);
        else ctx.lineTo(n.x, n.y);
      }
      ctx.stroke();

      for (let i = 1; i < flail.nodes.length - 1; i++) {
        const n = flail.nodes[i];
        ctx.fillStyle = this.levels.electro_chain > 0 ? '#c7d2fe' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(n.x, n.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Heavy Flail Head
      const head = flail.nodes[flail.nodes.length - 1];
      const hot = flail.headSpeed >= OVERCHARGE_SPEED;
      const warm = flail.headSpeed >= HOT_SPEED;
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(Math.atan2(flail.headVy, flail.headVx));
      ctx.shadowColor = hot ? '#fde047' : warm ? '#fb923c' : '#38bdf8';
      ctx.shadowBlur = hot ? 24 : warm ? 12 : 4;

      // Spiked brass/energy mace
      ctx.fillStyle = hot ? '#fef08a' : warm ? '#f97316' : '#94a3b8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const spikes = this.levels.cleave_blade > 0 ? 4 : 8;
      for (let s = 0; s < spikes * 2; s++) {
        const a = (s * Math.PI) / spikes;
        const r = s % 2 === 0 ? hr * 1.18 : hr * 0.78;
        const sx = Math.cos(a) * r;
        const sy = Math.sin(a) * r;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Dash afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = (a.life / 0.16) * 0.45;
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(a.x, a.y, this.playerRadius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player Hover Core
    ctx.save();
    ctx.translate(this.px, this.py);
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = this.dashCooldown <= 0 ? '#4dd4ac' : '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, this.playerRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp custom crosshair at pointer
    if (this.state === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating combat texts
    for (const f of this.floats) {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.font = `800 ${Math.round(14 * f.scale)}px 'Segoe UI', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private readonly loop = (now: number): void => {
    const rawDt = Math.min((now - this.lastFrameTime) / 1000, 0.033);
    this.lastFrameTime = now;

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - rawDt * 38);
    }

    if (this.state === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      } else {
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - rawDt);
        if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - rawDt);

        this.waveTimer -= rawDt;
        this.spawnTimer -= rawDt;
        const maxEnemies = 6 + this.wave * 2;
        if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
          this.spawnEnemy();
          this.spawnTimer = Math.max(0.55, 1.85 - this.wave * 0.14);
        }

        this.updatePhysics(rawDt);
        this.updateCombat(rawDt);
        this.updateVfx(rawDt);
        this.updateHud();

        if (this.waveTimer <= 0) {
          this.openDraft();
        }
      }
    } else {
      // Gentle idle physics behind start/draft modal
      this.updatePhysics(rawDt * 0.6);
      this.updateVfx(rawDt);
    }

    this.render();
    requestAnimationFrame(this.loop);
  };
}

new FlailArenaGame();
