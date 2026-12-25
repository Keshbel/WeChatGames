import '../../shared/common.css';
import { sdk } from '../../shared/sdk';
import { SynthAudio } from '../../shared/audio';
import {
  ComputedStats,
  DEFAULT_SKILL_LEVELS,
  SKILL_MAP,
  SKILL_NODES,
  SkillId,
  SkillLevels,
  computeStats,
  getSkillCost,
  isSkillUnlocked,
} from './skills';

const SAVE_KEY = 'pulse-sweep-v1';

interface SaveData {
  energy: number;
  skills: SkillLevels;
  bestRun: number;
  runsCompleted: number;
}

const DEFAULT_SAVE: SaveData = {
  energy: 0,
  skills: { ...DEFAULT_SKILL_LEVELS },
  bestRun: 0,
  runsCompleted: 0,
};

type ObjKind =
  | 'crystal'
  | 'gear'
  | 'core'
  | 'golden'
  | 'prism'
  | 'elite'
  | 'hive'
  | 'mini'
  | 'turret'
  | 'mine';

interface ArenaObject {
  id: number;
  kind: ObjKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  baseValue: number;
  angle: number;
  spin: number;
  color: string;
  accent: string;
  hitFlash: number;
  wobble: number;
  spawnScale: number;
  slamTime: number;
  slamImpactCd: number;
  charge: number;
  pulsePhase: number;
}

interface EnemyOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
}

interface EnergySpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  color: string;
  radius: number;
  age: number;
}

interface ShardBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  color: string;
  life: number;
  hitIds: Set<number>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RingWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  sides?: number;
  lineWidth?: number;
}

interface LightningArc {
  points: Array<{ x: number; y: number }>;
  color: string;
  life: number;
  maxLife: number;
}

interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface Drone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  targetId: number | null;
  fireCooldown: number;
}

interface Singularity {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  angle: number;
}

function loadSave(): SaveData {
  const loaded = sdk.load<SaveData>(SAVE_KEY, DEFAULT_SAVE);
  return {
    energy: Math.max(0, Math.floor(loaded.energy || 0)),
    skills: { ...DEFAULT_SKILL_LEVELS, ...(loaded.skills || {}) },
    bestRun: Math.max(0, Math.floor(loaded.bestRun || 0)),
    runsCompleted: Math.max(0, Math.floor(loaded.runsCompleted || 0)),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

class PulseSweepGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio = new SynthAudio();

  private save: SaveData = loadSave();
  private stats: ComputedStats = computeStats(this.save.skills);

  private width = window.innerWidth;
  private height = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);

  private state: 'intro' | 'playing' | 'tree' = 'intro';
  private runTimeLeft = 25;
  private runEnergy = 0;
  private runBroken = 0;
  private combo = 0;
  private maxCombo = 1;
  private comboTimer = 0;
  private lastSecondBeep = 4;

  // Shields, Slam, Hitstop, Overdrive
  private shields = 3;
  private invulnTimer = 0;
  private slamCooldownLeft = 0;
  private slamMaxCooldown = 1.5;
  private hitstopTimer = 0;
  private overdrive = 0;
  private overdriveTimer = 0;
  private arenaFlash = 0;
  private arenaFlashColor = '#fde047';

  // Pointer & collector field
  private pointerX = window.innerWidth * 0.5;
  private pointerY = window.innerHeight * 0.52;
  private fieldX = window.innerWidth * 0.5;
  private fieldY = window.innerHeight * 0.52;
  private pointerMoved = false;
  private fieldPulsePhase = 0;
  private pulseTickTimer = 0;
  private sawAngle = 0;
  private sawHitCooldowns = new Map<number, number>();

  // Timers
  private spawnTimer = 0;
  private hostileSpawnTimer = 2.0;
  private singularityCooldown = 3.2;
  private rainCooldown = 6.0;
  private lastHitSoundAt = 0;
  private lastPopSoundAt = 0;
  private mineWarningBeepAt = 0;
  private screenShake = 0;
  private nextObjId = 1;

  // World entities
  private objects: ArenaObject[] = [];
  private enemyOrbs: EnemyOrb[] = [];
  private sparks: EnergySpark[] = [];
  private shards: ShardBolt[] = [];
  private particles: Particle[] = [];
  private waves: RingWave[] = [];
  private arcs: LightningArc[] = [];
  private beams: LaserBeam[] = [];
  private floats: FloatingText[] = [];
  private drones: Drone[] = [];
  private singularities: Singularity[] = [];

  // UI elements
  private readonly hudTimer = document.getElementById('hud-timer')!;
  private readonly hudShields = document.getElementById('hud-shields')!;
  private readonly hudSlam = document.getElementById('hud-slam')!;
  private readonly hudRun = document.getElementById('hud-run')!;
  private readonly hudTotal = document.getElementById('hud-total')!;
  private readonly hudCombo = document.getElementById('hud-combo')!;
  private readonly overdriveHud = document.getElementById('overdrive-hud')!;
  private readonly overdriveLabel = document.getElementById('overdrive-label')!;
  private readonly overdriveFill = document.getElementById('overdrive-fill')!;
  private readonly btnMute = document.getElementById('btn-mute')!;
  private readonly controlsHint = document.getElementById('controls-hint')!;

  private readonly introOverlay = document.getElementById('intro-overlay')!;
  private readonly btnStartFirst = document.getElementById('btn-start-first')!;
  private readonly btnOpenTreeIntro = document.getElementById('btn-open-tree-intro')!;

  private readonly treeOverlay = document.getElementById('tree-overlay')!;
  private readonly treeCanvas = document.getElementById('tree-canvas')!;
  private readonly treeEdges = document.getElementById('tree-edges')!;
  private readonly sumRun = document.getElementById('sum-run')!;
  private readonly sumTotal = document.getElementById('sum-total')!;
  private readonly sumBroken = document.getElementById('sum-broken')!;
  private readonly sumCombo = document.getElementById('sum-combo')!;
  private readonly btnNextRun = document.getElementById('btn-next-run')!;
  private readonly inspTitle = document.getElementById('insp-title')!;
  private readonly inspBranch = document.getElementById('insp-branch')!;
  private readonly inspLevel = document.getElementById('insp-level')!;
  private readonly inspDesc = document.getElementById('insp-desc')!;
  private readonly inspEffect = document.getElementById('insp-effect')!;
  private readonly btnBuySkill = document.getElementById('btn-buy-skill') as HTMLButtonElement;
  private readonly btnRewarded = document.getElementById('btn-rewarded') as HTMLButtonElement;
  private readonly btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
  private readonly toastEl = document.getElementById('toast')!;

  private selectedSkill: SkillId = 'core_power';
  private nodeButtons = new Map<SkillId, HTMLButtonElement>();
  private resetConfirmTimer: number | null = null;
  private toastTimer: number | null = null;
  private lastFrameTime = performance.now();

  constructor() {
    this.canvas = document.getElementById('arena') as HTMLCanvasElement;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;

    this.resize();
    this.bindEvents();
    this.buildSkillTreeDom();
    this.seedAmbientArena();
    this.updateHud();
    this.updateIntroLabels();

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

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());

    const updatePointer = (clientX: number, clientY: number): void => {
      this.pointerX = clientX;
      this.pointerY = clientY;
      if (this.state === 'playing' && !this.pointerMoved) {
        this.pointerMoved = true;
        this.controlsHint.classList.add('hidden');
      }
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      updatePointer(e.clientX, e.clientY);
      if (this.state === 'playing') {
        this.tryTriggerSlam(performance.now());
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        this.audio.unlock();
        this.tryTriggerSlam(performance.now());
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      updatePointer(e.clientX, e.clientY);
    });

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length > 0) {
          const t = e.touches[0];
          updatePointer(t.clientX, t.clientY);
        }
      },
      { passive: true }
    );

    this.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.btnMute.textContent = muted ? '🔇 Тихо' : '🔊 Звук';
    });

    this.btnStartFirst.addEventListener('click', () => {
      this.audio.unlock();
      this.startRun();
    });

    this.btnOpenTreeIntro.addEventListener('click', () => {
      this.audio.unlock();
      this.introOverlay.classList.remove('visible');
      this.openSkillTree();
    });

    this.btnNextRun.addEventListener('click', () => {
      this.audio.unlock();
      this.startRun();
    });

    this.btnBuySkill.addEventListener('click', () => {
      this.tryBuySkill(this.selectedSkill);
    });

    this.btnRewarded.addEventListener('click', async () => {
      this.audio.unlock();
      this.btnRewarded.disabled = true;
      const ok = await sdk.showRewardedAd('pulse_sweep_bonus_energy');
      this.btnRewarded.disabled = false;
      if (ok) {
        this.save.energy += 150;
        this.persist();
        this.audio.win();
        this.showToast('⚡ Получено +150 энергии!');
        this.updateHud();
        this.renderSkillTree();
      }
    });

    this.btnReset.addEventListener('click', () => {
      if (this.resetConfirmTimer === null) {
        this.btnReset.textContent = '⚠️ Нажми ещё раз';
        this.audio.alert();
        this.resetConfirmTimer = window.setTimeout(() => {
          this.resetConfirmTimer = null;
          this.btnReset.textContent = '🗑 Сбросить сохранение';
        }, 3500);
        return;
      }

      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = null;
      this.btnReset.textContent = '🗑 Сбросить сохранение';
      this.save = {
        energy: 0,
        skills: { ...DEFAULT_SKILL_LEVELS },
        bestRun: 0,
        runsCompleted: 0,
      };
      this.stats = computeStats(this.save.skills);
      this.persist();
      this.selectedSkill = 'core_power';
      this.updateHud();
      this.updateIntroLabels();
      this.renderSkillTree();
      this.showToast('Сохранение сброшено');
    });
  }

  private persist(): void {
    sdk.save(SAVE_KEY, this.save);
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
      this.toastTimer = null;
    }, 2200);
  }

  private updateIntroLabels(): void {
    this.btnStartFirst.textContent = `▶ Начать забег (${this.stats.runDuration}с)`;
  }

  private seedAmbientArena(): void {
    this.objects = [];
    for (let i = 0; i < 24; i++) {
      this.spawnObject();
    }
  }

  private startRun(): void {
    this.stats = computeStats(this.save.skills);
    this.state = 'playing';
    this.introOverlay.classList.remove('visible');
    this.treeOverlay.classList.remove('visible');

    this.runTimeLeft = this.stats.runDuration;
    this.shields = this.stats.maxShields;
    this.invulnTimer = 0;
    this.slamMaxCooldown = this.stats.slamCooldown;
    this.slamCooldownLeft = 0;
    this.hitstopTimer = 0;
    this.overdrive = 0;
    this.overdriveTimer = 0;
    this.arenaFlash = 0;
    this.runEnergy = 0;
    this.runBroken = 0;
    this.combo = 0;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.lastSecondBeep = 4;
    this.pulseTickTimer = 0;
    this.spawnTimer = 0;
    this.hostileSpawnTimer = 2.2;
    this.singularityCooldown = 3.5;
    this.rainCooldown = Math.max(4.5, 9.5 - this.stats.rainLevel * 1.5) * 0.65;
    this.sawHitCooldowns.clear();

    this.objects = [];
    this.enemyOrbs = [];
    this.sparks = [];
    this.shards = [];
    this.particles = [];
    this.waves = [];
    this.arcs = [];
    this.beams = [];
    this.floats = [];
    this.singularities = [];

    this.fieldX = this.width * 0.5;
    this.fieldY = this.height * 0.52;
    this.pointerX = this.fieldX;
    this.pointerY = this.fieldY;
    this.pointerMoved = false;
    this.controlsHint.classList.remove('hidden');
    this.overdriveHud.classList.add('visible');

    // Initial populated arena
    const initialCount = Math.min(44, Math.floor((this.width * this.height) / 18500) + 18);
    for (let i = 0; i < initialCount; i++) {
      this.spawnObject();
    }
    // Guarantee at least 1 hive, 1 golden core, 1 hostile node, and elite if unlocked
    this.spawnObject('hive');
    this.spawnObject('golden');
    this.spawnObject(Math.random() < 0.55 ? 'turret' : 'mine');
    if (this.stats.eliteLevel > 0) {
      this.spawnObject('elite');
    }

    // Spawn autonomous drones
    this.drones = [];
    for (let i = 0; i < this.stats.droneCount; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, this.stats.droneCount);
      this.drones.push({
        x: this.fieldX + Math.cos(a) * 110,
        y: this.fieldY + Math.sin(a) * 110,
        vx: 0,
        vy: 0,
        angle: a,
        targetId: null,
        fireCooldown: randRange(0.05, 0.25),
      });
    }

    this.audio.upgrade();
    this.updateHud();
  }

  private finishRun(shieldBroken = false): void {
    this.state = 'tree';
    this.overdriveTimer = 0;
    this.enemyOrbs = [];
    // Auto-collect any remaining sparks on screen at run end so nothing feels wasted
    for (const s of this.sparks) {
      this.runEnergy += s.value;
      this.save.energy += s.value;
    }
    this.sparks = [];

    this.save.runsCompleted += 1;
    if (this.runEnergy > this.save.bestRun) {
      this.save.bestRun = this.runEnergy;
    }
    this.persist();
    if (shieldBroken) {
      this.audio.alert();
      this.showToast('🛡️ Щиты пробиты! Вся энергия забега сохранена.');
    } else {
      this.audio.win();
    }
    this.controlsHint.classList.add('hidden');
    this.overdriveHud.classList.remove('visible');
    this.overdriveHud.classList.remove('active');
    this.openSkillTree();
  }

  private openSkillTree(): void {
    this.state = 'tree';
    this.stats = computeStats(this.save.skills);
    this.treeOverlay.classList.add('visible');
    this.updateHud();
    this.renderSkillTree();
  }

  private buildSkillTreeDom(): void {
    // Create node buttons once
    for (const node of SKILL_NODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skill-node';
      btn.style.left = `${node.x}px`;
      btn.style.top = `${node.y}px`;
      btn.style.setProperty('--node-color', node.color);
      btn.innerHTML = `
        <span class="node-icon">${node.icon}</span>
        <span class="node-name">${node.shortName}</span>
        <span class="node-lvl">0/${node.maxLevel}</span>
      `;
      btn.addEventListener('click', () => {
        this.audio.unlock();
        if (this.selectedSkill === node.id) {
          this.tryBuySkill(node.id);
        } else {
          this.selectedSkill = node.id;
          this.audio.tone(420, 0.04, 'sine', 0.04);
          this.renderSkillTree();
        }
      });
      this.treeCanvas.appendChild(btn);
      this.nodeButtons.set(node.id, btn);
    }
  }

  private renderSkillTree(): void {
    this.stats = computeStats(this.save.skills);

    this.sumRun.textContent = `За забег: +${this.runEnergy}`;
    this.sumTotal.textContent = `Энергия: ⚡ ${this.save.energy}`;
    this.sumBroken.textContent = `Разбито: ${this.runBroken}`;
    this.sumCombo.textContent = `Макс. комбо: x${this.maxCombo}`;
    this.btnNextRun.textContent = `▶ Новый забег (${this.stats.runDuration}с)`;

    // Render SVG edges
    let svgMarkup = '';
    for (const node of SKILL_NODES) {
      if (!node.parent) continue;
      const parent = SKILL_MAP[node.parent];
      const unlocked = isSkillUnlocked(node, this.save.skills);
      const purchased = this.save.skills[node.id] > 0;
      const stroke = purchased ? node.color : unlocked ? 'rgba(226,232,240,0.45)' : 'rgba(148,163,184,0.18)';
      const width = purchased ? 3.5 : unlocked ? 2.2 : 1.6;
      const dash = unlocked ? '' : 'stroke-dasharray="5 5"';
      svgMarkup += `<line x1="${parent.x}" y1="${parent.y}" x2="${node.x}" y2="${node.y}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" ${dash} />`;
    }
    this.treeEdges.innerHTML = svgMarkup;

    // Update node visual states
    for (const node of SKILL_NODES) {
      const btn = this.nodeButtons.get(node.id);
      if (!btn) continue;
      const lvl = this.save.skills[node.id];
      const unlocked = isSkillUnlocked(node, this.save.skills);
      const maxed = lvl >= node.maxLevel;
      const cost = getSkillCost(node, lvl);
      const affordable = unlocked && !maxed && this.save.energy >= cost;

      btn.classList.toggle('locked', !unlocked);
      btn.classList.toggle('purchased', lvl > 0);
      btn.classList.toggle('maxed', maxed);
      btn.classList.toggle('affordable', affordable);
      btn.classList.toggle('selected', this.selectedSkill === node.id);

      const lvlEl = btn.querySelector('.node-lvl');
      if (lvlEl) {
        lvlEl.textContent = maxed ? 'MAX' : `${lvl}/${node.maxLevel}`;
      }

      const existingDot = btn.querySelector('.node-cost-dot');
      if (affordable && !existingDot) {
        const dot = document.createElement('span');
        dot.className = 'node-cost-dot';
        btn.appendChild(dot);
      } else if (!affordable && existingDot) {
        existingDot.remove();
      }
    }

    // Update inspector for selected skill
    const sel = SKILL_MAP[this.selectedSkill];
    const selLvl = this.save.skills[sel.id];
    const selUnlocked = isSkillUnlocked(sel, this.save.skills);
    const selMaxed = selLvl >= sel.maxLevel;
    const selCost = getSkillCost(sel, selLvl);

    this.inspTitle.textContent = `${sel.icon} ${sel.name}`;
    this.inspBranch.textContent = sel.branchLabel;
    this.inspBranch.style.color = sel.color;
    this.inspLevel.textContent = `Ур. ${selLvl} / ${sel.maxLevel}`;
    this.inspDesc.textContent = sel.desc;
    this.inspEffect.textContent = sel.effectText(selLvl);

    if (selMaxed) {
      this.btnBuySkill.disabled = true;
      this.btnBuySkill.textContent = '✓ Максимум';
    } else if (!selUnlocked) {
      const parentName = sel.parent ? SKILL_MAP[sel.parent].name : '';
      this.btnBuySkill.disabled = true;
      this.btnBuySkill.textContent = `🔒 Нужен: ${parentName}`;
    } else if (this.save.energy < selCost) {
      this.btnBuySkill.disabled = true;
      this.btnBuySkill.textContent = `Нужно ⚡ ${selCost}`;
    } else {
      this.btnBuySkill.disabled = false;
      this.btnBuySkill.textContent = `Улучшить · ⚡ ${selCost}`;
    }
  }

  private tryBuySkill(id: SkillId): void {
    const node = SKILL_MAP[id];
    const lvl = this.save.skills[id];
    if (lvl >= node.maxLevel) return;
    if (!isSkillUnlocked(node, this.save.skills)) {
      this.audio.alert();
      this.showToast(`Сначала открой: ${node.parent ? SKILL_MAP[node.parent].name : ''}`);
      return;
    }
    const cost = getSkillCost(node, lvl);
    if (this.save.energy < cost) {
      this.audio.alert();
      this.showToast(`Не хватает энергии (нужно ⚡ ${cost})`);
      return;
    }

    this.save.energy -= cost;
    this.save.skills[id] = lvl + 1;
    this.stats = computeStats(this.save.skills);
    this.persist();
    this.audio.upgrade();
    this.updateHud();
    this.updateIntroLabels();
    this.renderSkillTree();
  }

  private getActiveFieldRadius(): number {
    return this.overdriveTimer > 0 ? this.stats.fieldRadius * 1.35 : this.stats.fieldRadius;
  }

  private getActiveTickInterval(): number {
    return this.overdriveTimer > 0 ? this.stats.tickInterval / 1.75 : this.stats.tickInterval;
  }

  private getActiveSlamCooldown(): number {
    return this.overdriveTimer > 0 ? this.stats.slamCooldown * 0.55 : this.stats.slamCooldown;
  }

  private updateHud(): void {
    const t = this.state === 'playing' ? this.runTimeLeft : this.stats.runDuration;
    this.hudTimer.textContent = `⏱ ${Math.max(0, t).toFixed(1)}с`;
    this.hudTimer.classList.toggle('urgent', this.state === 'playing' && t <= 5);

    const shownShields = this.state === 'playing' ? this.shields : this.stats.maxShields;
    this.hudShields.textContent = `🛡️ ${shownShields}/${this.stats.maxShields}`;
    this.hudShields.classList.toggle('low', this.state === 'playing' && this.shields <= 1);

    const slamReady = this.state !== 'playing' || this.slamCooldownLeft <= 0.01;
    this.hudSlam.classList.toggle('ready', slamReady);
    this.hudSlam.textContent = slamReady ? '💥 ГОТОВ' : `💥 ${this.slamCooldownLeft.toFixed(1)}с`;

    this.hudRun.textContent = `💎 +${this.runEnergy}`;
    this.hudTotal.textContent = `⚡ ${this.save.energy}`;
    this.hudCombo.textContent = `🔥 x${Math.max(1, this.combo)}`;

    if (this.state === 'playing') {
      const active = this.overdriveTimer > 0;
      const pct = active ? (this.overdriveTimer / 6.0) * 100 : this.overdrive;
      this.overdriveHud.classList.toggle('active', active);
      this.overdriveLabel.textContent = active
        ? `⚡ OVERDRIVE ×2 · ${this.overdriveTimer.toFixed(1)}с`
        : `⚡ OVERDRIVE ${Math.floor(this.overdrive)}%`;
      this.overdriveFill.style.width = `${clamp(pct, 0, 100)}%`;
    }
  }

  private getPlayBounds(): { left: number; right: number; top: number; bottom: number } {
    return {
      left: 24,
      right: Math.max(120, this.width - 24),
      top: 90,
      bottom: Math.max(180, this.height - 24),
    };
  }

  private spawnObject(forcedKind?: ObjKind, customPos?: { x: number; y: number }): void {
    const b = this.getPlayBounds();
    let kind: ObjKind = forcedKind ?? 'crystal';

    if (!forcedKind) {
      const r = Math.random();
      const eliteCount = this.objects.filter((o) => o.kind === 'elite').length;
      const hiveCount = this.objects.filter((o) => o.kind === 'hive').length;
      const maxElites = this.stats.eliteLevel > 0 ? this.stats.eliteLevel + 1 : 0;

      if (this.stats.eliteLevel > 0 && eliteCount < maxElites && r < 0.05 + this.stats.eliteLevel * 0.025) {
        kind = 'elite';
      } else if (hiveCount < 3 && r < 0.12) {
        kind = 'hive';
      } else if (r < 0.18) {
        kind = 'golden';
      } else if (r < 0.24) {
        kind = 'prism';
      } else if (r < 0.39) {
        kind = 'core';
      } else if (r < 0.62) {
        kind = 'gear';
      } else {
        kind = 'crystal';
      }
    }

    const spec = this.getObjectSpec(kind);
    let x = customPos?.x ?? randRange(b.left + spec.radius, b.right - spec.radius);
    let y = customPos?.y ?? randRange(b.top + spec.radius, b.bottom - spec.radius);

    // Avoid spawning right on top of the active field during a run
    if (!customPos && this.state === 'playing') {
      const safeDist =
        kind === 'turret' || kind === 'mine'
          ? this.getActiveFieldRadius() + spec.radius + 95
          : this.getActiveFieldRadius() + spec.radius + 26;
      for (let attempt = 0; attempt < 7; attempt++) {
        if (distSq(x, y, this.fieldX, this.fieldY) > safeDist * safeDist) {
          break;
        }
        x = randRange(b.left + spec.radius, b.right - spec.radius);
        y = randRange(b.top + spec.radius, b.bottom - spec.radius);
      }
    }

    const angle = randRange(0, Math.PI * 2);
    const speed = kind === 'turret' || kind === 'mine' ? randRange(10, 22) : randRange(14, 38);
    this.objects.push({
      id: this.nextObjId++,
      kind,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: spec.radius,
      hp: spec.hp,
      maxHp: spec.hp,
      baseValue: spec.value,
      angle: randRange(0, Math.PI * 2),
      spin: kind === 'turret' ? randRange(-0.6, 0.6) : randRange(-1.4, 1.4),
      color: spec.color,
      accent: spec.accent,
      hitFlash: 0,
      wobble: 0,
      spawnScale: 0.15,
      slamTime: 0,
      slamImpactCd: 0,
      charge: kind === 'turret' ? randRange(0.05, 0.3) : 0,
      pulsePhase: randRange(0, Math.PI * 2),
    });
  }

  private getObjectSpec(kind: ObjKind): {
    radius: number;
    hp: number;
    value: number;
    color: string;
    accent: string;
  } {
    switch (kind) {
      case 'crystal':
        return { radius: 16, hp: 16, value: 6, color: '#38bdf8', accent: '#bae6fd' };
      case 'mini':
        return { radius: 8.5, hp: 7, value: 9, color: '#67e8f9', accent: '#bef264' };
      case 'gear':
        return { radius: 20, hp: 26, value: 12, color: '#4dd4ac', accent: '#a7f3d0' };
      case 'core':
        return { radius: 22, hp: 36, value: 20, color: '#818cf8', accent: '#ddd6fe' };
      case 'hive':
        return { radius: 25, hp: 52, value: 24, color: '#a3e635', accent: '#ecfccb' };
      case 'turret':
        return { radius: 22, hp: 42, value: 44, color: '#f43f5e', accent: '#fda4af' };
      case 'mine':
        return { radius: 20, hp: 34, value: 38, color: '#fb7185', accent: '#fde047' };
      case 'golden':
        return { radius: 21, hp: 44, value: 48, color: '#fbbf24', accent: '#fef08a' };
      case 'prism':
        return { radius: 26, hp: 78, value: 74, color: '#e879f9', accent: '#fbcfe8' };
      case 'elite':
        return { radius: 30, hp: 115, value: 140, color: '#f59e0b', accent: '#67e8f9' };
    }
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.update(dt, now);
    this.render();

    requestAnimationFrame(this.loop);
  };

  private update(dt: number, now: number): void {
    this.fieldPulsePhase += dt * (this.overdriveTimer > 0 ? 7.2 : 4.5);
    this.sawAngle += dt * (this.overdriveTimer > 0 ? 4.4 : 3.1);
    this.screenShake = Math.max(0, this.screenShake - dt * 28);
    this.arenaFlash = Math.max(0, this.arenaFlash - dt * 2.4);

    // Hitstop freeze for tactile impact on big slams & overdrive trigger
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Smooth collector field movement
    const follow = 1 - Math.exp(-dt * 20);
    this.fieldX += (this.pointerX - this.fieldX) * follow;
    this.fieldY += (this.pointerY - this.fieldY) * follow;

    // Update physics of objects even in background (intro/tree) for cozy live canvas
    this.updateObjectsPhysics(dt, now);

    if (this.state !== 'playing') {
      this.updateVfx(dt);
      return;
    }

    // Cooldowns & Overdrive
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.slamCooldownLeft = Math.max(0, this.slamCooldownLeft - dt);

    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      if (this.overdriveTimer === 0) {
        this.overdrive = 0;
      }
    }

    // Run timer
    this.runTimeLeft -= dt;
    if (this.runTimeLeft <= 3 && this.runTimeLeft > 0) {
      const sec = Math.ceil(this.runTimeLeft);
      if (sec < this.lastSecondBeep) {
        this.lastSecondBeep = sec;
        this.audio.tone(540 + (3 - sec) * 90, 0.06, 'sine', 0.05);
      }
    }
    if (this.runTimeLeft <= 0) {
      this.runTimeLeft = 0;
      this.finishRun(false);
      return;
    }

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    // Keep arena stocked
    const targetPop = Math.min(54, Math.floor((this.width * this.height) / 16500) + 22);
    this.spawnTimer -= dt;
    if (this.objects.length < targetPop && this.spawnTimer <= 0) {
      this.spawnObject();
      this.spawnTimer = 0.22;
    }

    // Spawn hostile nodes (turrets & mines) with a readable cap of 3
    this.hostileSpawnTimer -= dt;
    if (this.hostileSpawnTimer <= 0) {
      const hostileCount = this.objects.filter((o) => o.kind === 'turret' || o.kind === 'mine').length;
      if (hostileCount < 3) {
        this.spawnObject(Math.random() < 0.56 ? 'turret' : 'mine');
      }
      this.hostileSpawnTimer = randRange(3.4, 4.8);
    }

    // Pulse field ticks
    this.pulseTickTimer -= dt;
    if (this.pulseTickTimer <= 0) {
      this.pulseTickTimer = this.getActiveTickInterval();
      this.fireFieldPulse(now);
    }

    // Hostile nodes & enemy orbs
    this.updateHostiles(dt, now);
    if (this.state !== 'playing') return;

    // Orbital saws
    if (this.stats.sawCount > 0) {
      this.updateOrbitalSaws(dt, now);
    }

    // Auto drones
    if (this.drones.length > 0) {
      this.updateDrones(dt, now);
    }

    // Singularity skill
    if (this.stats.singularityLevel > 0) {
      this.singularityCooldown -= dt;
      if (this.singularityCooldown <= 0) {
        this.singularityCooldown = 4.0;
        this.spawnSingularity();
      }
    }
    this.updateSingularities(dt, now);

    // Lucky rain skill
    if (this.stats.rainLevel > 0) {
      this.rainCooldown -= dt;
      if (this.rainCooldown <= 0) {
        this.rainCooldown = Math.max(4.5, 9.5 - this.stats.rainLevel * 1.5);
        this.triggerLuckyRain();
      }
    }

    // Shards, sparks, VFX
    this.updateShards(dt, now);
    this.updateSparks(dt);
    this.updateVfx(dt);
    this.updateHud();
  }

  private tryTriggerSlam(now: number): void {
    if (this.state !== 'playing' || this.slamCooldownLeft > 0) return;

    this.slamMaxCooldown = this.getActiveSlamCooldown();
    this.slamCooldownLeft = this.slamMaxCooldown;

    const slamRadius = this.getActiveFieldRadius() * 1.45;
    const isOverdrive = this.overdriveTimer > 0;

    // Shockwave visual burst
    this.waves.push({
      x: this.fieldX,
      y: this.fieldY,
      radius: 16,
      maxRadius: slamRadius,
      color: isOverdrive ? '#fde047' : '#67e8f9',
      life: 0.28,
      maxLife: 0.28,
      lineWidth: 4.5,
    });
    this.waves.push({
      x: this.fieldX,
      y: this.fieldY,
      radius: 8,
      maxRadius: slamRadius * 0.72,
      color: '#ffffff',
      life: 0.2,
      maxLife: 0.2,
      lineWidth: 2.5,
    });
    this.spawnHitParticles(this.fieldX, this.fieldY, isOverdrive ? '#fde047' : '#38bdf8', 16);

    // Clear enemy orbs inside slam radius!
    let deflectedOrbs = 0;
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const orb = this.enemyOrbs[i];
      const rSum = slamRadius + orb.radius;
      if (distSq(this.fieldX, this.fieldY, orb.x, orb.y) <= rSum * rSum) {
        this.spawnHitParticles(orb.x, orb.y, '#67e8f9', 8);
        this.enemyOrbs.splice(i, 1);
        deflectedOrbs++;
      }
    }
    if (deflectedOrbs > 0) {
      this.floats.push({
        x: this.fieldX,
        y: this.fieldY - 30,
        vy: -38,
        text: 'ОТБИТО!',
        color: '#67e8f9',
        scale: 1.05,
        life: 0.65,
        maxLife: 0.65,
      });
    }

    // Snapshot targets inside slam AoE
    const targets: ArenaObject[] = [];
    for (const o of this.objects) {
      if (o.hp <= 0) continue;
      const rSum = slamRadius + o.radius * 0.65;
      if (distSq(this.fieldX, this.fieldY, o.x, o.y) <= rSum * rSum) {
        targets.push(o);
      }
    }

    let kills = 0;
    for (const o of targets) {
      if (o.hp <= 0) continue;
      const dx = o.x - this.fieldX;
      const dy = o.y - this.fieldY;
      const d = Math.hypot(dx, dy) || 1;
      const force = randRange(460, 620) * (1.15 - clamp(d / slamRadius, 0, 0.55));
      o.vx = (dx / d) * force;
      o.vy = (dy / d) * force;
      o.slamTime = 0.65;
      o.slamImpactCd = 0;

      const isCrit = this.stats.critChance > 0 && Math.random() < this.stats.critChance;
      const dmg = isCrit ? this.stats.slamDamage * this.stats.critMult : this.stats.slamDamage;
      this.damageObject(o, dmg, isCrit, now, true);
      if (o.hp <= 0) {
        kills++;
      }
    }

    // Punchy bass synth thump
    this.audio.tone(92, 0.16, 'sine', 0.14, 36);
    this.audio.tone(240, 0.075, 'triangle', 0.08, 72);
    if (kills >= 2) {
      this.audio.tone(148, 0.14, 'sawtooth', 0.07, 48);
    }

    // Hitstop & screen shake
    if (kills >= 2) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
      this.screenShake = Math.min(13, this.screenShake + 9.5);
    } else if (targets.length > 0 || deflectedOrbs > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
      this.screenShake = Math.min(11, this.screenShake + 6.5);
    } else {
      this.screenShake = Math.min(8, this.screenShake + 3.2);
    }
  }

  private triggerOverdrive(): void {
    this.overdrive = 100;
    this.overdriveTimer = 6.0;
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    this.screenShake = Math.min(14, this.screenShake + 10);
    this.arenaFlash = 1.0;
    this.arenaFlashColor = '#fde047';

    this.waves.push({
      x: this.fieldX,
      y: this.fieldY,
      radius: 20,
      maxRadius: Math.max(this.width, this.height) * 0.72,
      color: '#fde047',
      life: 0.52,
      maxLife: 0.52,
      lineWidth: 5,
    });
    this.waves.push({
      x: this.fieldX,
      y: this.fieldY,
      radius: 10,
      maxRadius: Math.max(this.width, this.height) * 0.55,
      color: '#67e8f9',
      life: 0.45,
      maxLife: 0.45,
      lineWidth: 3.5,
    });
    this.floats.push({
      x: this.fieldX,
      y: this.fieldY - 46,
      vy: -32,
      text: '⚡ OVERDRIVE ×2!',
      color: '#fde047',
      scale: 1.55,
      life: 1.25,
      maxLife: 1.25,
    });

    // Celebratory rising chord
    [440, 554, 659, 880].forEach((freq, idx) => {
      window.setTimeout(() => this.audio.tone(freq, 0.14, 'triangle', 0.08, freq * 1.06), idx * 45);
    });
  }

  private updateHostiles(dt: number, now: number): void {
    const b = this.getPlayBounds();

    // Update hostile nodes (turrets & mines)
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const o = this.objects[i];
      if (o.hp <= 0) continue;

      if (o.kind === 'turret') {
        o.charge += dt / 2.65;
        if (o.charge >= 1) {
          o.charge = 0;
          const dx = this.fieldX - o.x;
          const dy = this.fieldY - o.y;
          const d = Math.hypot(dx, dy) || 1;
          const spd = 155;
          this.enemyOrbs.push({
            x: o.x + (dx / d) * (o.radius + 6),
            y: o.y + (dy / d) * (o.radius + 6),
            vx: (dx / d) * spd,
            vy: (dy / d) * spd,
            radius: 7.5,
            life: 5.5,
            maxLife: 5.5,
          });
          this.waves.push({
            x: o.x,
            y: o.y,
            radius: o.radius * 0.5,
            maxRadius: o.radius * 2.2,
            color: '#f43f5e',
            life: 0.22,
            maxLife: 0.22,
          });
          this.audio.tone(480, 0.085, 'sawtooth', 0.05, 290);
        }
      } else if (o.kind === 'mine') {
        const dangerR = 96;
        const d2 = distSq(this.fieldX, this.fieldY, o.x, o.y);
        if (d2 <= dangerR * dangerR) {
          o.charge = Math.min(1, o.charge + dt / 1.35);
          if (now - this.mineWarningBeepAt > 240) {
            this.mineWarningBeepAt = now;
            this.audio.tone(440 + o.charge * 340, 0.05, 'triangle', 0.045);
          }
          if (o.charge >= 1) {
            // Detonate mine against player (no time bonus)
            this.objects.splice(i, 1);
            this.waves.push({
              x: o.x,
              y: o.y,
              radius: 10,
              maxRadius: dangerR * 1.25,
              color: '#fb7185',
              life: 0.34,
              maxLife: 0.34,
              lineWidth: 4,
            });
            this.spawnHitParticles(o.x, o.y, '#fb7185', 16);
            this.damagePlayerShield(o.x, o.y);
            if (this.state !== 'playing') return;
          }
        } else {
          o.charge = Math.max(0, o.charge - dt * 1.15);
        }
      }
    }

    // Update enemy orbs
    const coreHitR = 14;
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const orb = this.enemyOrbs[i];
      orb.life -= dt;
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      if (
        orb.life <= 0 ||
        orb.x < b.left - 24 ||
        orb.x > b.right + 24 ||
        orb.y < b.top - 24 ||
        orb.y > b.bottom + 24
      ) {
        this.enemyOrbs.splice(i, 1);
        continue;
      }

      const rSum = orb.radius + coreHitR;
      if (distSq(orb.x, orb.y, this.fieldX, this.fieldY) <= rSum * rSum) {
        this.enemyOrbs.splice(i, 1);
        this.damagePlayerShield(orb.x, orb.y);
        if (this.state !== 'playing') return;
      }
    }
  }

  private damagePlayerShield(srcX: number, srcY: number): void {
    if (this.invulnTimer > 0 || this.state !== 'playing') return;

    this.shields = Math.max(0, this.shields - 1);
    this.invulnTimer = 1.2;

    // Knockback away from hazard
    const b = this.getPlayBounds();
    const dx = this.fieldX - srcX;
    const dy = this.fieldY - srcY;
    const d = Math.hypot(dx, dy) || 1;
    this.fieldX = clamp(this.fieldX + (dx / d) * 46, b.left + 20, b.right - 20);
    this.fieldY = clamp(this.fieldY + (dy / d) * 46, b.top + 20, b.bottom - 20);

    // Clear nearby enemy orbs for fair breathing room
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const orb = this.enemyOrbs[i];
      if (distSq(orb.x, orb.y, this.fieldX, this.fieldY) < 120 * 120) {
        this.spawnHitParticles(orb.x, orb.y, '#38bdf8', 5);
        this.enemyOrbs.splice(i, 1);
      }
    }

    // Blue hex-shield shatter VFX (0% blood)
    this.waves.push({
      x: this.fieldX,
      y: this.fieldY,
      radius: 14,
      maxRadius: 96,
      color: '#38bdf8',
      life: 0.36,
      maxLife: 0.36,
      sides: 6,
      lineWidth: 3.5,
    });
    this.spawnHitParticles(this.fieldX, this.fieldY, '#38bdf8', 18);
    this.spawnHitParticles(this.fieldX, this.fieldY, '#bae6fd', 10);

    // Shield break synth sound
    this.audio.tone(520, 0.14, 'sawtooth', 0.09, 140);
    this.audio.tone(260, 0.22, 'triangle', 0.09, 85);

    this.screenShake = Math.min(14, this.screenShake + 10);
    this.floats.push({
      x: this.fieldX,
      y: this.fieldY - 26,
      vy: -42,
      text: '🛡️ -1 ЩИТ!',
      color: '#7dd3fc',
      scale: 1.2,
      life: 0.9,
      maxLife: 0.9,
    });

    if (this.shields <= 0) {
      this.finishRun(true);
    }
  }

  private updateObjectsPhysics(dt: number, now: number): void {
    const b = this.getPlayBounds();
    const activeFieldR = this.getActiveFieldRadius();
    const pullRadius = activeFieldR + 140;
    const impactHits: Array<{ obj: ArenaObject; dmg: number; x: number; y: number }> = [];

    for (const o of this.objects) {
      o.spawnScale = Math.min(1, o.spawnScale + dt * 5.2);
      o.hitFlash = Math.max(0, o.hitFlash - dt * 5.5);
      o.wobble = Math.max(0, o.wobble - dt * 6);
      o.slamTime = Math.max(0, o.slamTime - dt);
      o.slamImpactCd = Math.max(0, o.slamImpactCd - dt);
      o.pulsePhase += dt * 5.2;
      o.angle += o.spin * dt;

      // Magnetic gentle pull of crystals (and stronger pull on mini-crystals)
      const pullStrength =
        o.kind === 'mini'
          ? Math.max(95, this.stats.crystalPullStrength * 1.45)
          : this.stats.crystalPullStrength;
      if (this.state === 'playing' && pullStrength > 0 && o.slamTime <= 0) {
        const dx = this.fieldX - o.x;
        const dy = this.fieldY - o.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 144 && d2 < pullRadius * pullRadius) {
          const d = Math.sqrt(d2);
          const pull = (1 - d / pullRadius) * pullStrength;
          o.vx += (dx / d) * pull * dt;
          o.vy += (dy / d) * pull * dt;
        }
      }

      // Gentle damping + speed cap (higher while slammed)
      const damping = o.slamTime > 0 ? 0.985 : 0.96;
      o.vx *= Math.pow(damping, dt * 60 * 0.25);
      o.vy *= Math.pow(damping, dt * 60 * 0.25);

      const maxSpeed = o.slamTime > 0 ? 640 : 260;
      const speed = Math.hypot(o.vx, o.vy);
      if (speed > maxSpeed) {
        o.vx = (o.vx / speed) * maxSpeed;
        o.vy = (o.vy / speed) * maxSpeed;
      }

      o.x += o.vx * dt;
      o.y += o.vy * dt;

      // Wall bounces + bonus wall-slam impact damage
      let wallImpactSpeed = 0;
      if (o.x - o.radius < b.left) {
        wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(o.vx));
        o.x = b.left + o.radius;
        o.vx = Math.abs(o.vx) * 0.85 + 8;
      } else if (o.x + o.radius > b.right) {
        wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(o.vx));
        o.x = b.right - o.radius;
        o.vx = -Math.abs(o.vx) * 0.85 - 8;
      }

      if (o.y - o.radius < b.top) {
        wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(o.vy));
        o.y = b.top + o.radius;
        o.vy = Math.abs(o.vy) * 0.85 + 8;
      } else if (o.y + o.radius > b.bottom) {
        wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(o.vy));
        o.y = b.bottom - o.radius;
        o.vy = -Math.abs(o.vy) * 0.85 - 8;
      }

      if (
        this.state === 'playing' &&
        o.slamTime > 0 &&
        o.slamImpactCd <= 0 &&
        wallImpactSpeed > 145
      ) {
        o.slamImpactCd = 0.12;
        impactHits.push({
          obj: o,
          dmg: this.stats.slamDamage * 0.65,
          x: o.x,
          y: o.y,
        });
      }
    }

    // Circle-circle elastic collisions + slam collision impact damage
    const count = this.objects.length;
    for (let i = 0; i < count; i++) {
      const a = this.objects[i];
      for (let j = i + 1; j < count; j++) {
        const c = this.objects[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const minDist = a.radius + c.radius + 2;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.001 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          const overlap = (minDist - d) * 0.52;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          c.x += nx * overlap;
          c.y += ny * overlap;

          const rvx = c.vx - a.vx;
          const rvy = c.vy - a.vy;
          const relNorm = rvx * nx + rvy * ny;
          if (relNorm < 0) {
            const impulse = -0.85 * relNorm;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            c.vx += nx * impulse;
            c.vy += ny * impulse;

            if (
              this.state === 'playing' &&
              (a.slamTime > 0 || c.slamTime > 0) &&
              relNorm < -115
            ) {
              const mx = (a.x + c.x) * 0.5;
              const my = (a.y + c.y) * 0.5;
              if (a.slamImpactCd <= 0) {
                a.slamImpactCd = 0.12;
                impactHits.push({ obj: a, dmg: this.stats.slamDamage * 0.55, x: mx, y: my });
              }
              if (c.slamImpactCd <= 0) {
                c.slamImpactCd = 0.12;
                impactHits.push({ obj: c, dmg: this.stats.slamDamage * 0.55, x: mx, y: my });
              }
              a.slamTime = Math.max(a.slamTime, 0.25);
              c.slamTime = Math.max(c.slamTime, 0.25);
            }
          }
        }
      }
    }

    // Apply queued wall & collision slam impacts safely outside the physics loop
    for (const hit of impactHits) {
      if (hit.obj.hp <= 0) continue;
      this.spawnHitParticles(hit.x, hit.y, '#67e8f9', 5);
      this.waves.push({
        x: hit.x,
        y: hit.y,
        radius: 6,
        maxRadius: 34,
        color: '#bae6fd',
        life: 0.18,
        maxLife: 0.18,
      });
      this.audio.hit(280);
      this.damageObject(hit.obj, hit.dmg, false, now, true);
    }
  }

  private fireFieldPulse(now: number): void {
    const activeFieldR = this.getActiveFieldRadius();
    const hitTargets: ArenaObject[] = [];
    for (const o of this.objects) {
      const rSum = activeFieldR + o.radius * 0.65;
      if (distSq(this.fieldX, this.fieldY, o.x, o.y) <= rSum * rSum) {
        hitTargets.push(o);
      }
    }

    if (hitTargets.length === 0) return;

    const baseDamage = this.stats.pulseDps * this.stats.tickInterval;
    const beamWidth = 1.6 + this.save.skills.core_power * 0.45;
    let playedHit = false;

    for (const target of hitTargets) {
      if (target.hp <= 0) continue;

      const isCrit = this.stats.critChance > 0 && Math.random() < this.stats.critChance;
      const dmg = isCrit ? baseDamage * this.stats.critMult : baseDamage;

      this.beams.push({
        x1: this.fieldX,
        y1: this.fieldY,
        x2: target.x,
        y2: target.y,
        color: isCrit ? '#fef08a' : this.overdriveTimer > 0 ? '#fde047' : '#38bdf8',
        width: isCrit ? beamWidth + 1.6 : beamWidth,
        life: 0.11,
        maxLife: 0.11,
      });

      this.damageObject(target, dmg, isCrit, now);

      if (!playedHit && now - this.lastHitSoundAt > 75) {
        this.lastHitSoundAt = now;
        playedHit = true;
        this.audio.hit(isCrit ? 340 : 190 + Math.min(this.combo * 8, 120));
      }

      // Chain lightning jumps
      if (this.stats.chainJumps > 0) {
        this.triggerChainLightning(target, dmg * this.stats.chainDamageRatio, now);
      }
    }
  }

  private triggerChainLightning(source: ArenaObject, chainDamage: number, now: number): void {
    const visited = new Set<number>([source.id]);
    let current = source;
    const jumpRangeSq = 185 * 185;

    for (let j = 0; j < this.stats.chainJumps; j++) {
      let best: ArenaObject | null = null;
      let bestD2 = jumpRangeSq;

      for (const candidate of this.objects) {
        if (candidate.hp <= 0 || visited.has(candidate.id)) continue;
        const d2 = distSq(current.x, current.y, candidate.x, candidate.y);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = candidate;
        }
      }

      if (!best) break;
      visited.add(best.id);
      this.spawnLightningArc(current.x, current.y, best.x, best.y, '#a5b4fc');
      this.damageObject(best, chainDamage, false, now);
      current = best;
    }
  }

  private spawnLightningArc(x1: number, y1: number, x2: number, y2: number, color: string): void {
    const segments = 5;
    const points: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const mx = x1 + (x2 - x1) * t + randRange(-12, 12);
      const my = y1 + (y2 - y1) * t + randRange(-12, 12);
      points.push({ x: mx, y: my });
    }
    points.push({ x: x2, y: y2 });
    this.arcs.push({ points, color, life: 0.16, maxLife: 0.16 });
  }

  private updateOrbitalSaws(dt: number, now: number): void {
    for (const [id, cd] of this.sawHitCooldowns.entries()) {
      if (cd - dt <= 0) this.sawHitCooldowns.delete(id);
      else this.sawHitCooldowns.set(id, cd - dt);
    }

    const orbitRadius = this.getActiveFieldRadius() + 24;
    const sawRadius = 15;
    const sawDamage = this.stats.pulseDps * 0.42;

    for (let i = 0; i < this.stats.sawCount; i++) {
      const a = this.sawAngle + (Math.PI * 2 * i) / this.stats.sawCount;
      const sx = this.fieldX + Math.cos(a) * orbitRadius;
      const sy = this.fieldY + Math.sin(a) * orbitRadius;

      for (const o of this.objects) {
        if (o.hp <= 0 || this.sawHitCooldowns.has(o.id)) continue;
        const rSum = sawRadius + o.radius;
        if (distSq(sx, sy, o.x, o.y) <= rSum * rSum) {
          this.sawHitCooldowns.set(o.id, 0.18);
          const isCrit = this.stats.critChance > 0 && Math.random() < this.stats.critChance;
          this.damageObject(o, isCrit ? sawDamage * this.stats.critMult : sawDamage, isCrit, now);
          this.spawnHitParticles(o.x, o.y, '#34d399', 4);
        }
      }
    }
  }

  private updateDrones(dt: number, now: number): void {
    const droneDamage = this.stats.pulseDps * 0.36;

    for (const d of this.drones) {
      d.fireCooldown = Math.max(0, d.fireCooldown - dt);

      let target = this.objects.find((o) => o.id === d.targetId && o.hp > 0) ?? null;
      if (!target && this.objects.length > 0) {
        // Pick nearest crystal
        let bestD2 = Infinity;
        for (const o of this.objects) {
          if (o.hp <= 0) continue;
          const d2 = distSq(d.x, d.y, o.x, o.y);
          if (d2 < bestD2) {
            bestD2 = d2;
            target = o;
          }
        }
        d.targetId = target ? target.id : null;
      }

      if (target) {
        const dx = target.x - d.x;
        const dy = target.y - d.y;
        const dist = Math.hypot(dx, dy) || 1;
        d.angle = Math.atan2(dy, dx);

        const desiredDist = 72;
        if (dist > desiredDist) {
          d.vx += (dx / dist) * 520 * dt;
          d.vy += (dy / dist) * 520 * dt;
        } else {
          // Orbit gently around target
          d.vx += (-dy / dist) * 180 * dt;
          d.vy += (dx / dist) * 180 * dt;
        }

        if (dist < 135 && d.fireCooldown <= 0) {
          d.fireCooldown = 0.24;
          this.beams.push({
            x1: d.x,
            y1: d.y,
            x2: target.x,
            y2: target.y,
            color: '#34d399',
            width: 2.2,
            life: 0.12,
            maxLife: 0.12,
          });
          this.damageObject(target, droneDamage, false, now);
        }
      }

      d.vx *= Math.pow(0.9, dt * 60 * 0.35);
      d.vy *= Math.pow(0.9, dt * 60 * 0.35);
      d.x = clamp(d.x + d.vx * dt, 30, this.width - 30);
      d.y = clamp(d.y + d.vy * dt, 72, this.height - 30);
    }
  }

  private spawnSingularity(): void {
    if (this.objects.length === 0) return;
    // Pick a dense crystal position
    const sample = this.objects[Math.floor(Math.random() * this.objects.length)];
    const radius = 140 + this.stats.singularityLevel * 35;
    this.singularities.push({
      x: sample.x,
      y: sample.y,
      radius,
      life: 2.4,
      maxLife: 2.4,
      tickTimer: 0.2,
      angle: 0,
    });
    this.audio.tone(150, 0.25, 'sine', 0.08, 90);
    this.floats.push({
      x: sample.x,
      y: sample.y - 24,
      vy: -26,
      text: '🌀 Сингулярность!',
      color: '#c084fc',
      scale: 1.05,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  private updateSingularities(dt: number, now: number): void {
    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      s.life -= dt;
      s.angle += dt * 4.5;
      s.tickTimer -= dt;

      if (s.life <= 0) {
        this.singularities.splice(i, 1);
        continue;
      }

      const pullStrength = 280 + this.stats.singularityLevel * 95;
      const doCrush = s.tickTimer <= 0;
      if (doCrush) s.tickTimer = 0.28;
      const crushDmg = this.stats.pulseDps * 0.22 * this.stats.singularityLevel;

      for (const o of this.objects) {
        if (o.hp <= 0) continue;
        const dx = s.x - o.x;
        const dy = s.y - o.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 25 && d2 < s.radius * s.radius) {
          const d = Math.sqrt(d2);
          o.vx += (dx / d) * pullStrength * dt;
          o.vy += (dy / d) * pullStrength * dt;
          if (doCrush && d < s.radius * 0.65) {
            this.damageObject(o, crushDmg, false, now);
          }
        }
      }
    }
  }

  private triggerLuckyRain(): void {
    const b = this.getPlayBounds();
    const count = 4 + this.stats.rainLevel * 2;
    this.audio.tone(660, 0.14, 'triangle', 0.07, 990);
    this.floats.push({
      x: this.width * 0.5,
      y: b.top + 36,
      vy: -18,
      text: '🌠 Счастливый дождь!',
      color: '#fde047',
      scale: 1.25,
      life: 1.15,
      maxLife: 1.15,
    });

    for (let i = 0; i < count; i++) {
      const rx = randRange(b.left + 40, b.right - 40);
      const ry = randRange(b.top + 24, b.top + 95);
      this.spawnObject('golden', { x: rx, y: ry });
      const created = this.objects[this.objects.length - 1];
      if (created) {
        created.vy = randRange(65, 130);
      }
      // Bonus free energy sparks
      this.sparks.push({
        x: rx,
        y: ry,
        vx: randRange(-40, 40),
        vy: randRange(40, 110),
        value: Math.max(2, Math.round(5 * this.stats.valueMult)),
        color: '#fde047',
        radius: 5,
        age: 0,
      });
    }
  }

  private damageObject(
    obj: ArenaObject,
    amount: number,
    isCrit: boolean,
    now: number,
    fromSlam = false,
    chainDepth = 0
  ): void {
    if (obj.hp <= 0) return;
    obj.hp -= amount;
    obj.hitFlash = 1;
    obj.wobble = 1;

    if (isCrit) {
      this.waves.push({
        x: obj.x,
        y: obj.y,
        radius: obj.radius * 0.5,
        maxRadius: obj.radius * 2.2,
        color: '#fef08a',
        life: 0.22,
        maxLife: 0.22,
      });
      this.floats.push({
        x: obj.x + randRange(-8, 8),
        y: obj.y - obj.radius - 4,
        vy: -42,
        text: 'КРИТ!',
        color: '#fef08a',
        scale: 0.92,
        life: 0.55,
        maxLife: 0.55,
      });
    }

    if (obj.hp <= 0) {
      this.shatterObject(obj, now, fromSlam, chainDepth);
    }
  }

  private shatterObject(
    obj: ArenaObject,
    now: number,
    fromSlam = false,
    chainDepth = 0
  ): void {
    const idx = this.objects.indexOf(obj);
    if (idx !== -1) {
      this.objects.splice(idx, 1);
    }

    this.runBroken += 1;
    this.combo += 1;
    this.comboTimer = 2.6;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }

    // Overdrive charge fill (when not already in overdrive)
    if (this.overdriveTimer <= 0) {
      const chargeGain =
        obj.kind === 'elite'
          ? 24
          : obj.kind === 'turret' || obj.kind === 'mine' || obj.kind === 'prism'
            ? 15
            : obj.kind === 'golden' || obj.kind === 'hive'
              ? 13
              : obj.kind === 'mini'
                ? 3.5
                : obj.kind === 'core'
                  ? 8.5
                  : 6;
      this.overdrive = Math.min(100, this.overdrive + chargeGain);
      if (this.overdrive >= 100) {
        this.triggerOverdrive();
      }
    }

    // Combo bonus (up to +100% at x50 combo) × Overdrive ×2
    const comboMult = 1 + Math.min(this.combo, 50) * 0.02;
    const overdriveMult = this.overdriveTimer > 0 ? 2 : 1;
    const totalEnergy = Math.max(
      1,
      Math.round(obj.baseValue * this.stats.valueMult * comboMult * overdriveMult)
    );

    // Hostile node kill bonus: +2.5s bonus time!
    const isHostile = obj.kind === 'turret' || obj.kind === 'mine';
    if (isHostile) {
      this.runTimeLeft += 2.5;
      this.floats.push({
        x: obj.x,
        y: obj.y - 26,
        vy: -52,
        text: '+2.5с',
        color: '#67e8f9',
        scale: 1.32,
        life: 1.05,
        maxLife: 1.05,
      });
      this.audio.tone(740, 0.11, 'sine', 0.08, 1080);
    }

    // Splitting Hive Core: bursts into 7–10 tiny high-value mini-crystals!
    if (obj.kind === 'hive') {
      const miniCount = 7 + Math.floor(Math.random() * 4);
      for (let i = 0; i < miniCount; i++) {
        const a = (Math.PI * 2 * i) / miniCount + randRange(-0.22, 0.22);
        const spd = randRange(135, 245);
        this.spawnObject('mini', {
          x: obj.x + Math.cos(a) * 10,
          y: obj.y + Math.sin(a) * 10,
        });
        const created = this.objects[this.objects.length - 1];
        if (created) {
          created.vx = Math.cos(a) * spd;
          created.vy = Math.sin(a) * spd;
          created.spawnScale = 0.7;
        }
      }
      this.floats.push({
        x: obj.x,
        y: obj.y - 24,
        vy: -44,
        text: 'УЛЕЙ!',
        color: '#bef264',
        scale: 1.15,
        life: 0.85,
        maxLife: 0.85,
      });
    }

    // Spawn collectible energy sparks
    const sparkCount =
      obj.kind === 'elite'
        ? 12
        : obj.kind === 'prism' || isHostile
          ? 8
          : obj.kind === 'golden'
            ? 7
            : obj.kind === 'core' || obj.kind === 'hive'
              ? 5
              : obj.kind === 'mini'
                ? 2
                : 3;
    const perSpark = Math.max(1, Math.floor(totalEnergy / sparkCount));
    let remainder = totalEnergy - perSpark * sparkCount;

    for (let i = 0; i < sparkCount; i++) {
      const a = randRange(0, Math.PI * 2);
      const spd = randRange(70, 195);
      const val = perSpark + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      this.sparks.push({
        x: obj.x,
        y: obj.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        value: val,
        color:
          this.overdriveTimer > 0 || obj.kind === 'golden' || obj.kind === 'elite'
            ? '#fde047'
            : obj.color,
        radius: obj.kind === 'elite' ? 6 : obj.kind === 'mini' ? 3.5 : 4.5,
        age: 0,
      });
    }

    // Visual burst + floating energy popup
    const isBig =
      obj.kind === 'golden' ||
      obj.kind === 'prism' ||
      obj.kind === 'elite' ||
      obj.kind === 'hive' ||
      isHostile;
    this.spawnHitParticles(obj.x, obj.y, obj.color, isBig ? 18 : obj.kind === 'mini' ? 5 : 9);
    this.waves.push({
      x: obj.x,
      y: obj.y,
      radius: obj.radius * 0.4,
      maxRadius: obj.radius * (isBig ? 3.2 : 2.1),
      color: obj.color,
      life: isBig ? 0.34 : 0.22,
      maxLife: isBig ? 0.34 : 0.22,
    });

    this.floats.push({
      x: obj.x,
      y: obj.y - 6,
      vy: -46,
      text: `+${totalEnergy}`,
      color: this.overdriveTimer > 0 || isBig ? '#fde047' : '#e0f2fe',
      scale: isBig ? 1.22 : obj.kind === 'mini' ? 0.84 : 0.96,
      life: 0.78,
      maxLife: 0.78,
    });

    if (isBig) {
      this.screenShake = Math.min(10, this.screenShake + (obj.kind === 'elite' ? 7 : 4.5));
    }

    if (now - this.lastPopSoundAt > 34) {
      this.lastPopSoundAt = now;
      this.audio.pop(this.combo);
    }

    // Chain Shatter Detonation + Shrapnel skill
    if (this.stats.shatterBlastRadius > 0 && chainDepth < 2) {
      const blastR = this.stats.shatterBlastRadius * (fromSlam ? 1.25 : 1.0);
      const blastDmg = this.stats.pulseDps * (fromSlam ? 0.9 : 0.5);
      this.waves.push({
        x: obj.x,
        y: obj.y,
        radius: obj.radius * 0.5,
        maxRadius: blastR,
        color: '#c4b5fd',
        life: 0.24,
        maxLife: 0.24,
        lineWidth: 2.5,
      });
      const neighbors = this.objects.filter(
        (n) => n.hp > 0 && distSq(obj.x, obj.y, n.x, n.y) <= (blastR + n.radius) * (blastR + n.radius)
      );
      for (const n of neighbors) {
        if (n.hp <= 0) continue;
        this.damageObject(n, blastDmg, false, now, fromSlam, chainDepth + 1);
      }
    }

    if (this.stats.shatterShards > 0 && obj.kind !== 'mini') {
      const shardDmg = this.stats.pulseDps * 0.48;
      for (let i = 0; i < this.stats.shatterShards; i++) {
        const a = (Math.PI * 2 * i) / this.stats.shatterShards + randRange(-0.2, 0.2);
        this.shards.push({
          x: obj.x,
          y: obj.y,
          vx: Math.cos(a) * 380,
          vy: Math.sin(a) * 380,
          damage: shardDmg,
          color: '#c4b5fd',
          life: 0.55,
          hitIds: new Set<number>([obj.id]),
        });
      }
    }
  }

  private spawnHitParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = randRange(0, Math.PI * 2);
      const spd = randRange(45, 190);
      const maxLife = randRange(0.24, 0.52);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: randRange(2.2, 5.2),
        color,
        life: maxLife,
        maxLife,
      });
    }
  }

  private updateShards(dt: number, now: number): void {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;

      if (sh.life <= 0) {
        this.shards.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const o of this.objects) {
        if (o.hp <= 0 || sh.hitIds.has(o.id)) continue;
        const rSum = o.radius + 7;
        if (distSq(sh.x, sh.y, o.x, o.y) <= rSum * rSum) {
          sh.hitIds.add(o.id);
          this.damageObject(o, sh.damage, false, now);
          this.spawnHitParticles(sh.x, sh.y, sh.color, 4);
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.shards.splice(i, 1);
      }
    }
  }

  private updateSparks(dt: number): void {
    const magnetSq = this.stats.sparkMagnetRadius * this.stats.sparkMagnetRadius;
    const collectSq = 28 * 28;

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      s.vx *= Math.pow(0.92, dt * 60 * 0.45);
      s.vy *= Math.pow(0.92, dt * 60 * 0.45);

      const dx = this.fieldX - s.x;
      const dy = this.fieldY - s.y;
      const d2 = dx * dx + dy * dy;

      // Always pull sparks smoothly once inside magnet radius or after 0.45s
      if (d2 < magnetSq || s.age > 0.45) {
        const d = Math.sqrt(d2) || 1;
        const accel = s.age > 0.45 ? 1150 : 880;
        s.vx += (dx / d) * accel * dt;
        s.vy += (dy / d) * accel * dt;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (d2 < collectSq) {
        this.runEnergy += s.value;
        this.save.energy += s.value;
        this.sparks.splice(i, 1);
      }
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life -= dt;
      const progress = 1 - w.life / w.maxLife;
      w.radius = w.maxRadius * progress;
      if (w.life <= 0) this.waves.splice(i, 1);
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) this.arcs.splice(i, 1);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.screenShake > 0.1) {
      ctx.translate(
        randRange(-this.screenShake, this.screenShake),
        randRange(-this.screenShake, this.screenShake)
      );
    }

    // Neon-cozy background (golden-cyan pulse during OVERDRIVE)
    const isOverdrive = this.overdriveTimer > 0;
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.75
    );
    bgGrad.addColorStop(0, isOverdrive ? '#1f2b42' : '#16213a');
    bgGrad.addColorStop(1, isOverdrive ? '#0d1526' : '#0b101e');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle Overdrive golden-cyan vignette pulse
    if (isOverdrive || this.arenaFlash > 0.01) {
      const pulseAlpha = isOverdrive
        ? 0.09 + Math.sin(this.fieldPulsePhase * 1.4) * 0.04
        : 0;
      const flashAlpha = this.arenaFlash * 0.16;
      ctx.save();
      ctx.fillStyle = this.arenaFlashColor;
      ctx.globalAlpha = pulseAlpha + flashAlpha;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // Subtle geometric grid
    const step = 48;
    ctx.strokeStyle = isOverdrive ? 'rgba(253, 224, 71, 0.08)' : 'rgba(125, 211, 252, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = step; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Arena play border
    const b = this.getPlayBounds();
    ctx.strokeStyle = isOverdrive ? 'rgba(251, 191, 36, 0.5)' : 'rgba(77, 212, 172, 0.18)';
    ctx.lineWidth = isOverdrive ? 2.5 : 1.5;
    ctx.strokeRect(b.left, b.top, b.right - b.left, b.bottom - b.top);

    // Singularities
    for (const s of this.singularities) {
      this.drawSingularity(ctx, s);
    }

    // Shockwave & hex-shield rings
    for (const w of this.waves) {
      const alpha = clamp(w.life / w.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.lineWidth ?? 2.5;
      if (w.sides && w.sides >= 3) {
        ctx.translate(w.x, w.y);
        this.drawPolygon(ctx, w.sides, w.radius);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Collector field under objects
    if (this.state === 'playing') {
      this.drawCollectorField(ctx);
    }

    // Beams & Chain lightning
    for (const beam of this.beams) {
      const alpha = clamp(beam.life / beam.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = beam.width;
      ctx.shadowColor = beam.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.restore();
    }

    for (const arc of this.arcs) {
      const alpha = clamp(arc.life / arc.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Arena physics objects
    for (const o of this.objects) {
      this.drawObject(ctx, o);
    }

    // Hostile neon orbs
    for (const orb of this.enemyOrbs) {
      ctx.save();
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius + 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shards
    for (const sh of this.shards) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(Math.atan2(sh.vy, sh.vx));
      ctx.fillStyle = sh.color;
      ctx.shadowColor = sh.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-5, 3.5);
      ctx.lineTo(-5, -3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Energy sparks
    for (const s of this.sparks) {
      ctx.save();
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Orbital saws & Drones
    if (this.state === 'playing') {
      if (this.stats.sawCount > 0) this.drawOrbitalSaws(ctx);
      for (const d of this.drones) this.drawDrone(ctx, d);
    }

    // Particles
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating numbers
    for (const f of this.floats) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(14 * f.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCollectorField(ctx: CanvasRenderingContext2D): void {
    const r = this.getActiveFieldRadius();
    const isOverdrive = this.overdriveTimer > 0;
    const pulse = Math.sin(this.fieldPulsePhase) * 3;
    const invulnBlink = this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0;

    ctx.save();
    if (invulnBlink) {
      ctx.globalAlpha = 0.55;
    }

    // Soft fill
    const grad = ctx.createRadialGradient(this.fieldX, this.fieldY, 6, this.fieldX, this.fieldY, r);
    if (isOverdrive) {
      grad.addColorStop(0, 'rgba(253, 224, 71, 0.28)');
      grad.addColorStop(0.65, 'rgba(103, 232, 249, 0.12)');
      grad.addColorStop(1, 'rgba(251, 191, 36, 0.02)');
    } else {
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
      grad.addColorStop(0.7, 'rgba(45, 212, 191, 0.08)');
      grad.addColorStop(1, 'rgba(45, 212, 191, 0.01)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.fieldX, this.fieldY, r, 0, Math.PI * 2);
    ctx.fill();

    // Outer neon ring
    ctx.strokeStyle = isOverdrive ? '#fde047' : '#4dd4ac';
    ctx.lineWidth = isOverdrive ? 3.2 : 2.5;
    ctx.shadowColor = isOverdrive ? '#fbbf24' : '#2dd4bf';
    ctx.shadowBlur = isOverdrive ? 20 : 14;
    ctx.beginPath();
    ctx.arc(this.fieldX, this.fieldY, r + pulse * 0.4, 0, Math.PI * 2);
    ctx.stroke();

    // Shockwave Slam circular charge arc around the outer rim
    const slamReady = this.slamCooldownLeft <= 0.01;
    const slamProgress = slamReady
      ? 1
      : clamp(1 - this.slamCooldownLeft / Math.max(0.1, this.slamMaxCooldown), 0, 1);
    ctx.shadowBlur = slamReady ? 10 : 0;
    ctx.shadowColor = '#67e8f9';
    ctx.strokeStyle = slamReady ? 'rgba(103, 232, 249, 0.85)' : 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = slamReady ? 2.4 : 2.0;
    ctx.beginPath();
    ctx.arc(
      this.fieldX,
      this.fieldY,
      r + 8,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + Math.PI * 2 * slamProgress
    );
    ctx.stroke();

    // Rotating dashed inner arc
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isOverdrive ? 'rgba(253, 224, 71, 0.65)' : 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(this.fieldX, this.fieldY, r * 0.72, this.fieldPulsePhase * 0.35, this.fieldPulsePhase * 0.35 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Magnetic aura ring if field_magnet > 0
    if (this.stats.crystalPullStrength > 0) {
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(this.fieldX, this.fieldY, r + 95, -this.fieldPulsePhase * 0.2, -this.fieldPulsePhase * 0.2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Center emitter core
    const coreR = 7 + this.save.skills.core_power * 0.8;
    ctx.fillStyle = isOverdrive ? '#fef08a' : '#e0f2fe';
    ctx.shadowColor = isOverdrive ? '#fbbf24' : '#38bdf8';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(this.fieldX, this.fieldY, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle shield hex pips around center core
    if (this.shields > 0) {
      ctx.shadowBlur = 6;
      ctx.shadowColor = '#38bdf8';
      ctx.fillStyle = '#7dd3fc';
      const pipOrbit = coreR + 8;
      for (let i = 0; i < this.shields; i++) {
        const a = -Math.PI * 0.5 + (Math.PI * 2 * i) / this.shields + this.fieldPulsePhase * 0.25;
        ctx.beginPath();
        ctx.arc(
          this.fieldX + Math.cos(a) * pipOrbit,
          this.fieldY + Math.sin(a) * pipOrbit,
          2.6,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawOrbitalSaws(ctx: CanvasRenderingContext2D): void {
    const orbitRadius = this.getActiveFieldRadius() + 24;
    for (let i = 0; i < this.stats.sawCount; i++) {
      const a = this.sawAngle + (Math.PI * 2 * i) / this.stats.sawCount;
      const sx = this.fieldX + Math.cos(a) * orbitRadius;
      const sy = this.fieldY + Math.sin(a) * orbitRadius;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(this.sawAngle * 5);
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#34d399';
      ctx.shadowBlur = 10;

      const teeth = 8;
      ctx.beginPath();
      for (let t = 0; t < teeth * 2; t++) {
        const rad = t % 2 === 0 ? 15 : 9;
        const ang = (Math.PI * t) / teeth;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#064e3b';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawDrone(ctx: CanvasRenderingContext2D, d: Drone): void {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = '#6ee7b7';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#34d399';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, 7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawSingularity(ctx: CanvasRenderingContext2D, s: Singularity): void {
    const fade = clamp(s.life / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade * 0.85;
    const grad = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.radius);
    grad.addColorStop(0, 'rgba(192, 132, 252, 0.55)');
    grad.addColorStop(0.5, 'rgba(99, 102, 241, 0.18)');
    grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.fill();

    // Swirl arcs
    ctx.strokeStyle = '#d8b4fe';
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const start = s.angle + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.35 + k * 14, start, start + 1.3);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawObject(ctx: CanvasRenderingContext2D, o: ArenaObject): void {
    const wobbleOffset = o.wobble > 0 ? Math.sin(o.wobble * 34) * 2.6 * o.wobble : 0;
    const hivePulse = o.kind === 'hive' ? 1 + Math.sin(o.pulsePhase) * 0.07 : 1;
    const scale = o.spawnScale * hivePulse * (1 + o.hitFlash * 0.12);
    const hpRatio = clamp(o.hp / o.maxHp, 0, 1);

    // Mine danger zone ring drawn in world space before scaling
    if (o.kind === 'mine' && this.state === 'playing') {
      const dangerR = 96;
      ctx.save();
      ctx.strokeStyle = o.charge > 0.05 ? 'rgba(251, 113, 133, 0.65)' : 'rgba(251, 113, 133, 0.22)';
      ctx.lineWidth = o.charge > 0.05 ? 2 : 1.2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(o.x, o.y, dangerR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (o.charge > 0.02) {
        ctx.fillStyle = `rgba(244, 63, 94, ${0.12 + o.charge * 0.24})`;
        ctx.beginPath();
        ctx.arc(o.x, o.y, dangerR * o.charge, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(o.x + wobbleOffset, o.y);
    ctx.scale(scale, scale);

    ctx.shadowColor = o.hitFlash > 0.2 ? '#ffffff' : o.color;
    ctx.shadowBlur = o.hitFlash > 0.2 ? 18 : 10;

    ctx.save();
    ctx.rotate(o.angle);

    if (o.kind === 'crystal') {
      this.drawPolygon(ctx, 6, o.radius);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (o.kind === 'mini') {
      this.drawPolygon(ctx, 4, o.radius);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (o.kind === 'hive') {
      // Pulsing hexagonal Hive Core with inner honeycomb cells
      this.drawPolygon(ctx, 6, o.radius);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.fillStyle = '#1a2e05';
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * o.radius * 0.38, Math.sin(a) * o.radius * 0.38, o.radius * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (o.kind === 'turret') {
      // Crimson-magenta diamond Turret-Scanner
      this.drawPolygon(ctx, 4, o.radius);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Inner glowing scanner core
      ctx.fillStyle = '#fff1f2';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === 'mine') {
      // Spiked crimson-amber Pulse-Mine
      const spikes = 8;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? o.radius * 1.08 : o.radius * 0.68;
        const a = (Math.PI * i) / spikes;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = o.charge > 0.3 ? '#fef08a' : '#4c0519';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === 'gear') {
      const teeth = 8;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const rad = i % 2 === 0 ? o.radius : o.radius * 0.72;
        const a = (Math.PI * i) / teeth;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius * 0.35, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === 'core') {
      ctx.beginPath();
      ctx.arc(0, 0, o.radius, 0, Math.PI * 2);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      this.drawPolygon(ctx, 4, o.radius * 0.52);
      ctx.fillStyle = '#eef2ff';
      ctx.fill();
    } else if (o.kind === 'golden') {
      // 4-point star + outer halo
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? o.radius : o.radius * 0.48;
        const a = (Math.PI * i) / 4;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = o.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (o.kind === 'prism') {
      // Armored octagon with outer armor shell
      this.drawPolygon(ctx, 8, o.radius);
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : o.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      this.drawPolygon(ctx, 8, o.radius * 0.56);
      ctx.fillStyle = '#3b0764';
      ctx.fill();
    } else if (o.kind === 'elite') {
      // Prismatic elite energy core
      this.drawPolygon(ctx, 6, o.radius);
      const grad = ctx.createLinearGradient(-o.radius, -o.radius, o.radius, o.radius);
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(0.5, '#f472b6');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = o.hitFlash > 0.35 ? '#ffffff' : grad;
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // Turret firing charge ring (clearly readable!)
    if (o.kind === 'turret' && this.state === 'playing') {
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#f43f5e';
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = o.charge > 0.78 ? '#fef08a' : '#fb7185';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 9, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(o.charge, 0, 1));
      ctx.stroke();
    }

    // Subtle HP arc when damaged
    if (hpRatio < 0.99) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 5, -Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, o.radius + 5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * hpRatio);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPolygon(ctx: CanvasRenderingContext2D, sides: number, radius: number): void {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}

new PulseSweepGame();
