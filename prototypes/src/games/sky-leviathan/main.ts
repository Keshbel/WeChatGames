import * as THREE from 'three';
import '../../shared/common.css';
import { SynthAudio } from '../../shared/audio';
import { sdk } from '../../shared/sdk';
import {
  BossTierConfig,
  ForgeState,
  SAVE_KEY,
  SaveData,
  UPGRADE_DEFS,
  UpgradeDef,
  UpgradeId,
  getBossConfig,
  romanTier,
} from './types';
import { VfxSystem } from './vfx';
import { CanyonWorld } from './world';
import { OVERCHARGE_SPEED, PlayerGyroCraft } from './player';
import {
  EscortDrone,
  PlasmaShell,
  SkyLeviathanBoss,
  createEscortDrone,
  createPlasmaShell,
} from './boss';

type GameState = 'start' | 'playing' | 'boss_dying' | 'draft' | 'gameover';

interface FloatingCallout {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  vy: number;
  life: number;
  maxLife: number;
}

const DEFAULT_SAVE: SaveData = {
  bestTier: 1,
  bossesDefeated: 0,
};

function makeEmptyForge(): ForgeState {
  return {
    levels: {
      second_chain: 0,
      fire_stone: 0,
      heavy_hammer: 0,
      jet_dash: 0,
      long_chain: 0,
      prism_parry: 0,
    },
  };
}

class SkyLeviathanGame {
  private readonly canvas = document.getElementById('viewport') as HTMLCanvasElement;
  private readonly calloutLayer = document.getElementById('callout-layer') as HTMLDivElement;
  private readonly bannerEl = document.getElementById('banner-announce') as HTMLDivElement;

  private readonly hudHp = document.getElementById('hud-hp') as HTMLDivElement;
  private readonly hudSpeed = document.getElementById('hud-speed') as HTMLDivElement;
  private readonly hudDash = document.getElementById('hud-dash') as HTMLDivElement;
  private readonly btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private readonly controlsHint = document.getElementById('controls-hint') as HTMLDivElement;

  private readonly bossHud = document.getElementById('boss-hud') as HTMLDivElement;
  private readonly bossNameEl = document.getElementById('boss-name') as HTMLDivElement;
  private readonly bossCoreStateEl = document.getElementById('boss-core-state') as HTMLDivElement;
  private readonly bossBarFill = document.getElementById('boss-bar-fill') as HTMLDivElement;
  private readonly bossBarLag = document.getElementById('boss-bar-lag') as HTMLDivElement;
  private readonly bossPlatesInfo = document.getElementById('boss-plates-info') as HTMLSpanElement;
  private readonly bossTurbinesInfo = document.getElementById('boss-turbines-info') as HTMLSpanElement;
  private readonly bossTierInfo = document.getElementById('boss-tier-info') as HTMLSpanElement;

  private readonly startOverlay = document.getElementById('start-overlay') as HTMLDivElement;
  private readonly startBest = document.getElementById('start-best') as HTMLParagraphElement;
  private readonly btnStart = document.getElementById('btn-start') as HTMLButtonElement;

  private readonly draftOverlay = document.getElementById('draft-overlay') as HTMLDivElement;
  private readonly draftBadge = document.getElementById('draft-badge') as HTMLDivElement;
  private readonly draftStats = document.getElementById('draft-stats') as HTMLParagraphElement;
  private readonly draftGrid = document.getElementById('draft-grid') as HTMLDivElement;
  private readonly nextBossPreview = document.getElementById('next-boss-preview') as HTMLDivElement;
  private readonly btnRewardedForge = document.getElementById('btn-rewarded-forge') as HTMLButtonElement;

  private readonly gameoverOverlay = document.getElementById('gameover-overlay') as HTMLDivElement;
  private readonly gameoverSummary = document.getElementById('gameover-summary') as HTMLParagraphElement;
  private readonly btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;

  private readonly audio = new SynthAudio();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world: CanyonWorld;
  private readonly vfx: VfxSystem;
  private readonly player: PlayerGyroCraft;

  private readonly reticle: THREE.Mesh;
  private readonly raycaster = new THREE.Raycaster();
  private readonly battlePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly pointerNdc = new THREE.Vector2(-0.3, 0);
  private readonly pointerWorld = new THREE.Vector3(-8.5, 0, 0);

  private boss: SkyLeviathanBoss | null = null;
  private shells: PlasmaShell[] = [];
  private drones: EscortDrone[] = [];
  private callouts: FloatingCallout[] = [];

  private state: GameState = 'start';
  private saveData: SaveData = sdk.load<SaveData>(SAVE_KEY, DEFAULT_SAVE);
  private forge: ForgeState = makeEmptyForge();
  private currentTier = 1;
  private runBossesDefeated = 0;
  private runPlatesBroken = 0;
  private runParries = 0;
  private rewardedUsedThisDraft = false;

  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private bannerTimer = 0;
  private hintTimer = 8.0;
  private lastTime = performance.now();

  private readonly camTarget = new THREE.Vector3(0, 0, 22);
  private readonly camLookAt = new THREE.Vector3(0, 0, 0);

  private readonly boundsX = 16.5;
  private readonly boundsY = 9.4;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.5,
      260
    );
    this.camera.position.set(0, 1.5, 24);

    this.world = new CanyonWorld(this.scene);
    this.vfx = new VfxSystem(this.scene);
    this.player = new PlayerGyroCraft(this.scene);

    // 3D targeting reticle on Z=0 battle plane
    const retMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 20), retMat);
    this.reticle.position.set(-8.5, 0, 0.25);
    this.scene.add(this.reticle);

    // Spawn preview boss in background for dramatic title screen
    this.spawnBoss(1);
    this.updateStartBestText();
    this.bindEvents();
    this.loop(performance.now());
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const updatePointer = (clientX: number, clientY: number): void => {
      this.pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
      this.pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
      this.updatePointerWorld();
    };

    window.addEventListener('pointermove', (e) => {
      updatePointer(e.clientX, e.clientY);
    });

    window.addEventListener('pointerdown', (e) => {
      updatePointer(e.clientX, e.clientY);
      if (this.state !== 'playing') return;
      if ((e.target as HTMLElement).closest('button, a, .overlay')) return;
      this.audio.unlock();
      this.triggerDash();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.state === 'playing') {
        e.preventDefault();
        this.audio.unlock();
        this.triggerDash();
      }
    });

    this.btnStart.addEventListener('click', () => {
      this.audio.unlock();
      this.startNewRun();
    });

    this.btnRestart.addEventListener('click', () => {
      this.audio.unlock();
      this.startNewRun();
    });

    this.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.btnMute.textContent = muted ? '🔇 Без звука' : '🔊 Звук';
    });

    this.btnRewardedForge.addEventListener('click', async () => {
      if (this.rewardedUsedThisDraft) return;
      const ok = await sdk.showRewardedAd('sky_leviathan_forge_reroll');
      if (!ok) return;
      this.rewardedUsedThisDraft = true;
      this.btnRewardedForge.disabled = true;
      this.btnRewardedForge.textContent = '✓ +45 HP восстановлено и кузница обновлена';
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
      this.audio.upgrade();
      this.populateDraftCards();
    });
  }

  private updatePointerWorld(): void {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.battlePlane, hit)) {
      this.pointerWorld.set(
        THREE.MathUtils.clamp(hit.x, -this.boundsX, this.boundsX),
        THREE.MathUtils.clamp(hit.y, -this.boundsY, this.boundsY),
        0
      );
    }
  }

  private updateStartBestText(): void {
    if (this.saveData.bossesDefeated > 0) {
      this.startBest.textContent = `Рекорд охоты: Тир ${romanTier(this.saveData.bestTier)} · Повержено Левиафанов: ${this.saveData.bossesDefeated}`;
    } else {
      this.startBest.textContent = 'Первая вылазка: одолей Броненосца «Гром»';
    }
  }

  private startNewRun(): void {
    this.forge = makeEmptyForge();
    this.currentTier = 1;
    this.runBossesDefeated = 0;
    this.runPlatesBroken = 0;
    this.runParries = 0;
    this.hintTimer = 7.5;
    this.controlsHint.classList.remove('hidden');

    this.clearProjectilesAndDrones();
    this.vfx.clearAll();
    this.player.reset(this.forge);
    this.spawnBoss(1);

    this.setOverlay(null);
    this.state = 'playing';
    this.bossHud.classList.remove('hidden');
    this.showBanner(`Тир I · ${this.boss?.config.name ?? ''}`, 2.1);
    this.audio.upgrade();
  }

  private spawnBoss(tier: number): void {
    if (this.boss) {
      this.boss.dispose();
      this.boss = null;
    }
    const cfg = getBossConfig(tier);
    this.boss = new SkyLeviathanBoss(this.scene, cfg);
    this.updateBossHud(cfg);
  }

  private clearProjectilesAndDrones(): void {
    for (const s of this.shells) {
      this.scene.remove(s.mesh);
    }
    this.shells.length = 0;

    for (const d of this.drones) {
      this.scene.remove(d.mesh);
    }
    this.drones.length = 0;
  }

  private setOverlay(active: 'start' | 'draft' | 'gameover' | null): void {
    this.startOverlay.classList.toggle('visible', active === 'start');
    this.draftOverlay.classList.toggle('visible', active === 'draft');
    this.gameoverOverlay.classList.toggle('visible', active === 'gameover');
    document.body.classList.toggle('modal-open', active !== null);
    this.reticle.visible = active === null;
  }

  private showBanner(text: string, duration = 2.0): void {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('visible');
    this.bannerTimer = duration;
  }

  private spawnCallout(text: string, worldPos: THREE.Vector3, color = '#fde047', big = false): void {
    const el = document.createElement('div');
    el.className = big ? 'float-callout big' : 'float-callout';
    el.textContent = text;
    el.style.color = color;
    this.calloutLayer.appendChild(el);
    this.callouts.push({
      el,
      worldPos: worldPos.clone(),
      vy: big ? 2.4 : 1.9,
      life: big ? 1.15 : 0.85,
      maxLife: big ? 1.15 : 0.85,
    });
  }

  private triggerDash(): void {
    if (this.player.tryWhipDash(this.pointerWorld, this.forge, this.vfx)) {
      this.audio.tone(240, 0.11, 'sawtooth', 0.075, 520);
      this.addShake(0.28);
    }
  }

  private addShake(amount: number): void {
    this.shakeIntensity = Math.min(1.6, Math.max(this.shakeIntensity, amount));
  }

  private triggerHitstop(seconds: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  private playMetalClang(high = false): void {
    this.audio.tone(high ? 920 : 520, 0.12, 'triangle', 0.1, high ? 1380 : 280);
    this.audio.tone(high ? 1480 : 780, 0.08, 'sine', 0.06, high ? 1960 : 420);
  }

  private playHeavySmash(): void {
    this.audio.tone(135, 0.15, 'sawtooth', 0.11, 52);
    this.audio.tone(420, 0.09, 'triangle', 0.08, 180);
  }

  private openForgeDraft(): void {
    this.state = 'draft';
    this.rewardedUsedThisDraft = false;
    this.btnRewardedForge.disabled = false;
    this.btnRewardedForge.textContent = '⚡ +45 HP и переброс кузницы (Rewarded)';

    const defeatedName = this.boss?.config.name ?? 'Левиафан';
    this.draftBadge.textContent = `${defeatedName} повержен!`;
    this.draftStats.textContent = `Побеждено боссов: ${this.runBossesDefeated} · Сорвано плит: ${this.runPlatesBroken} · Парирований: ${this.runParries}`;

    const nextCfg = getBossConfig(this.currentTier + 1);
    this.nextBossPreview.innerHTML = `<b>Следующая цель (Тир ${romanTier(nextCfg.tier)}):</b> ${nextCfg.name} — ${nextCfg.subtitle}`;

    this.populateDraftCards();
    this.setOverlay('draft');
  }

  private populateDraftCards(): void {
    this.draftGrid.innerHTML = '';
    const available = UPGRADE_DEFS.filter(
      (def) => this.forge.levels[def.id] < def.maxLevel
    );

    const picks: UpgradeDef[] = [];
    const pool = [...available];
    while (picks.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }

    if (picks.length === 0) {
      // Fallback full heal + damage boost card if all upgrades maxed
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.innerHTML = `
        <div class="draft-icon">🔥</div>
        <div class="draft-name">Закалка Кузницы</div>
        <div class="draft-lvl">Полный ремонт</div>
        <div class="draft-desc">Восстанавливает +50 HP гиролёта перед следующим Левиафаном.</div>
      `;
      card.addEventListener('click', () => {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 50);
        this.advanceToNextBoss();
      });
      this.draftGrid.appendChild(card);
      return;
    }

    for (const def of picks) {
      const nextLvl = this.forge.levels[def.id] + 1;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.innerHTML = `
        <div class="draft-icon">${def.icon}</div>
        <div class="draft-name">${def.name}</div>
        <div class="draft-lvl">Уровень ${nextLvl}/${def.maxLevel}</div>
        <div class="draft-desc">${def.desc(nextLvl)}</div>
      `;
      card.addEventListener('click', () => {
        this.applyUpgrade(def.id);
        this.advanceToNextBoss();
      });
      this.draftGrid.appendChild(card);
    }
  }

  private applyUpgrade(id: UpgradeId): void {
    this.forge.levels[id] += 1;
    this.player.syncFlailCount(this.forge);
    // Small repair between bosses
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
    this.audio.upgrade();
  }

  private advanceToNextBoss(): void {
    this.currentTier += 1;
    this.clearProjectilesAndDrones();
    this.spawnBoss(this.currentTier);
    this.setOverlay(null);
    this.state = 'playing';
    this.bossHud.classList.remove('hidden');
    this.showBanner(`Тир ${romanTier(this.currentTier)} · ${this.boss?.config.name ?? ''}`, 2.2);
  }

  private triggerGameOver(): void {
    this.state = 'gameover';
    this.bossHud.classList.add('hidden');
    this.audio.alert();
    this.saveProgress();
    this.gameoverSummary.textContent =
      `Достигнут Тир ${romanTier(this.currentTier)} (${this.boss?.config.name ?? ''}) · Повержено Левиафанов: ${this.runBossesDefeated} · Сорвано плит: ${this.runPlatesBroken} · Парирований: ${this.runParries}. Рекорд: Тир ${romanTier(this.saveData.bestTier)}.`;
    this.setOverlay('gameover');
  }

  private saveProgress(): void {
    if (this.currentTier > this.saveData.bestTier) {
      this.saveData.bestTier = this.currentTier;
    }
    this.saveData.bossesDefeated = Math.max(
      this.saveData.bossesDefeated,
      this.runBossesDefeated
    );
    sdk.save(SAVE_KEY, this.saveData);
    this.updateStartBestText();
  }

  private applyFireStoneBlast(origin: THREE.Vector3): void {
    const lvl = this.forge.levels.fire_stone;
    if (lvl <= 0 || !this.boss) return;

    const blastRadius = 2.8 + lvl * 0.7;
    const blastDmg = 28 + lvl * 18;
    this.vfx.spawnRing(origin, 0xf97316, 0.4, blastRadius * 1.15, 0.34);
    this.vfx.spawnSparks(origin, 14, 0xfb923c, 12);

    for (const plate of this.boss.plates) {
      if (plate.destroyed) continue;
      if (plate.worldPos.distanceTo(origin) <= blastRadius) {
        const dir = plate.worldPos.clone().sub(origin).normalize();
        const res = this.boss.damagePlate(plate, blastDmg, dir, this.vfx);
        if (res.broken) {
          this.onPlateBroken(plate.worldPos, res.shieldJustDropped);
        }
      }
    }

    for (const drone of this.drones) {
      if (!drone.launched && drone.pos.distanceTo(origin) <= blastRadius) {
        drone.hp -= blastDmg;
      }
    }
  }

  private onPlateBroken(pos: THREE.Vector3, shieldJustDropped: boolean): void {
    this.runPlatesBroken++;
    this.triggerHitstop(0.055);
    this.addShake(0.85);
    this.playHeavySmash();
    this.spawnCallout('БРОНЯ СОРВАНА!', pos, '#fde047', true);
    if (shieldJustDropped) {
      this.showBanner('🔥 ЯДРО ОТКРЫТО!', 1.8);
      this.audio.win();
    }
  }

  private onBossDefeated(): void {
    this.state = 'boss_dying';
    this.runBossesDefeated++;
    this.clearProjectilesAndDrones();
    this.saveProgress();
    this.triggerHitstop(0.065);
    this.addShake(1.4);
    this.audio.win();
    this.showBanner(`⚡ ${this.boss?.config.name ?? 'ЛЕВИАФАН'} ПОВЕРЖЕН!`, 2.2);
  }

  private handleCombatCollisions(): void {
    if (!this.boss || this.boss.dying) return;
    const boss = this.boss;

    const heavyMult = 1 + this.forge.levels.heavy_hammer * 0.32;
    const parryRadiusBonus = this.forge.levels.prism_parry * 0.32;
    const parryDamageMult = 1 + this.forge.levels.prism_parry * 0.45;

    // 1. Hammer vs Plasma Shells (PARRY!)
    for (const flail of this.player.flails) {
      const hPos = flail.headPos;
      const hRad = flail.getHammerRadius(this.forge);

      for (const shell of this.shells) {
        if (shell.parried) continue;
        const dist = hPos.distanceTo(shell.pos);
        if (dist <= hRad + shell.radius + 0.35 + parryRadiusBonus) {
          shell.parried = true;
          shell.life = 3.2;
          shell.damage = Math.round(78 * parryDamageMult);
          const toBoss = boss.pos.clone().sub(shell.pos).normalize();
          const newSpeed = Math.max(24, shell.vel.length() * 2.4);
          shell.vel.copy(toBoss.multiplyScalar(newSpeed));

          // Recolor shell to bright cyan-gold
          shell.mesh.children.forEach((child) => {
            const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
            if (m && m.color) m.color.setHex(0x38f2d8);
          });

          this.runParries++;
          this.triggerHitstop(0.045);
          this.addShake(0.62);
          this.playMetalClang(true);
          this.vfx.spawnRing(shell.pos, 0x38f2d8, 0.4, 3.2, 0.3);
          this.vfx.spawnSparks(shell.pos, 16, 0x5eead4, 13);
          this.spawnCallout('ПАРИРОВАНИЕ!', shell.pos, '#5eead4', true);
        }
      }

      // 2. Hammer vs Escort Drones (smash them into the Leviathan!)
      for (const drone of this.drones) {
        if (drone.launched) continue;
        const dist = hPos.distanceTo(drone.pos);
        if (dist <= hRad + drone.radius && flail.speed > 7.5) {
          drone.launched = true;
          drone.launchTimer = 2.0;
          const toBoss = boss.pos.clone().sub(drone.pos).normalize();
          drone.vel.copy(toBoss.multiplyScalar(22 + flail.speed * 0.4));
          this.triggerHitstop(0.035);
          this.addShake(0.45);
          this.playMetalClang(false);
          this.vfx.spawnSparks(drone.pos, 12, 0xfde047, 10);
          this.spawnCallout('В ЛЕВИАФАНА!', drone.pos, '#fdba74', false);
        }
      }

      // 3. Hammer vs Boss Components (only when moving fast enough & off hit cooldown)
      if (flail.hitCooldown > 0 || flail.speed < 8.5) continue;

      const overcharge = flail.isOvercharged;
      const baseDmg = (18 + flail.speed * 1.45) * heavyMult * (overcharge ? 1.65 : 1.0);
      const hitDir = flail.velocity.clone().normalize();
      let hitSomething = false;

      // 3a. Armor Plates
      for (const plate of boss.plates) {
        if (plate.destroyed) continue;
        const dist = hPos.distanceTo(plate.worldPos);
        if (dist <= hRad + plate.radius) {
          const dmg = Math.round(baseDmg);
          const res = boss.damagePlate(plate, dmg, hitDir, this.vfx);
          flail.hitCooldown = 0.18;
          const n = hPos.clone().sub(plate.worldPos).normalize();
          flail.bounceBack(n.x, n.y, 0.48);
          hitSomething = true;

          if (res.broken) {
            this.onPlateBroken(plate.worldPos, res.shieldJustDropped);
          } else {
            this.playMetalClang(overcharge);
            this.vfx.spawnSparks(hPos, overcharge ? 16 : 9, overcharge ? 0xfff3b0 : 0xfbbf24, 11);
            if (overcharge) {
              this.triggerHitstop(0.042);
              this.addShake(0.55);
              this.vfx.spawnRing(hPos, 0xfde047, 0.3, 2.6, 0.25);
              this.spawnCallout(`КРИТ! ${dmg}`, plate.worldPos, '#fef08a', true);
            } else {
              this.addShake(0.22);
              this.spawnCallout(`${dmg}`, plate.worldPos, '#fcd34d', false);
            }
          }

          if (overcharge && this.forge.levels.fire_stone > 0) {
            this.applyFireStoneBlast(plate.worldPos);
          }
          break;
        }
      }
      if (hitSomething) continue;

      // 3b. Side Turbines
      for (const turbine of boss.turbines) {
        if (turbine.destroyed) continue;
        const dist = hPos.distanceTo(turbine.worldPos);
        if (dist <= hRad + turbine.radius) {
          const dmg = Math.round(baseDmg * 1.05);
          const broken = boss.damageTurbine(turbine, dmg, hitDir, this.vfx);
          flail.hitCooldown = 0.18;
          const n = hPos.clone().sub(turbine.worldPos).normalize();
          flail.bounceBack(n.x, n.y, 0.48);
          hitSomething = true;

          if (broken) {
            this.triggerHitstop(0.058);
            this.addShake(0.95);
            this.playHeavySmash();
            this.spawnCallout('ТУРБИНА РАЗБИТА!', turbine.worldPos, '#fb923c', true);
          } else {
            this.playMetalClang(overcharge);
            this.vfx.spawnSparks(hPos, overcharge ? 15 : 8, 0xfb923c, 11);
            if (overcharge) {
              this.triggerHitstop(0.04);
              this.addShake(0.52);
              this.spawnCallout(`КРИТ! ${dmg}`, turbine.worldPos, '#fdba74', true);
            } else {
              this.addShake(0.24);
              this.spawnCallout(`${dmg}`, turbine.worldPos, '#fed7aa', false);
            }
          }

          if (overcharge && this.forge.levels.fire_stone > 0) {
            this.applyFireStoneBlast(turbine.worldPos);
          }
          break;
        }
      }
      if (hitSomething) continue;

      // 3c. Plasma Cannons (interrupt charge / stun)
      for (const cannon of boss.cannons) {
        if (cannon.stunTimer > 0) continue;
        const dist = hPos.distanceTo(cannon.worldPos);
        if (dist <= hRad + cannon.radius) {
          cannon.stunTimer = 3.2;
          cannon.chargeTimer = 0;
          cannon.salvoLeft = 0;
          flail.hitCooldown = 0.18;
          const n = hPos.clone().sub(cannon.worldPos).normalize();
          flail.bounceBack(n.x, n.y, 0.42);
          this.playMetalClang(true);
          this.vfx.spawnSparks(cannon.worldPos, 14, 0xf43f5e, 10);
          this.spawnCallout('ПУШКА СБИТА!', cannon.worldPos, '#fda4af', false);
          hitSomething = true;
          break;
        }
      }
      if (hitSomething) continue;

      // 3d. Reactor Core
      const coreDist = hPos.distanceTo(boss.pos);
      if (coreDist <= hRad + 1.48 * boss.config.scale) {
        const access = boss.canHitCoreFromPosition(hPos);
        flail.hitCooldown = 0.2;
        const n = hPos.clone().sub(boss.pos).normalize();
        flail.bounceBack(n.x, n.y, 0.55);

        if (!access.allowed) {
          this.audio.tone(180, 0.08, 'sine', 0.07, 130);
          this.vfx.spawnRing(hPos, 0x38bdf8, 0.25, 1.8, 0.22);
          this.spawnCallout('ЩИТ! СОРВИ 2 ПЛИТЫ', boss.pos, '#7dd3fc', false);
        } else {
          const dmg = Math.round(baseDmg * 1.45 * access.multiplier);
          const killed = boss.damageCore(dmg, this.vfx);
          this.playHeavySmash();
          this.vfx.spawnSparks(boss.pos, overcharge ? 22 : 12, boss.config.coreColor, 13);
          this.vfx.spawnRing(boss.pos, boss.config.coreColor, 0.4, 3.3, 0.3);
          this.triggerHitstop(overcharge ? 0.055 : 0.032);
          this.addShake(overcharge ? 0.85 : 0.45);
          this.spawnCallout(
            overcharge ? `ЯДРО КРИТ! ${dmg}` : `ЯДРО ${dmg}`,
            boss.pos,
            '#5eead4',
            overcharge
          );
          if (overcharge && this.forge.levels.fire_stone > 0) {
            this.applyFireStoneBlast(boss.pos);
          }
          if (killed) {
            this.onBossDefeated();
            return;
          }
        }
      }
    }

    // 4. Player hull vs Boss hull contact
    const playerBossDist = this.player.pos.distanceTo(boss.pos);
    if (playerBossDist < 2.85 * boss.config.scale) {
      const push = this.player.pos.clone().sub(boss.pos).normalize();
      if (this.player.takeDamage(14, push.x * 16, push.y * 16, this.vfx)) {
        this.addShake(0.65);
        this.audio.alert();
        this.spawnCallout('-14 HP', this.player.pos, '#f87171', false);
        if (this.player.hp <= 0) {
          this.triggerGameOver();
          return;
        }
      }
    }
  }

  private updateShellsAndDrones(dt: number): void {
    const boss = this.boss;

    // Update Plasma Shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.z += dt * 8;
      s.mesh.rotation.x += dt * 5;

      let remove = s.life <= 0 || Math.abs(s.pos.x) > 24 || Math.abs(s.pos.y) > 16;

      if (!remove && !s.parried && this.state === 'playing') {
        if (s.pos.distanceTo(this.player.pos) < s.radius + 0.72) {
          const push = s.vel.clone().normalize();
          if (this.player.takeDamage(s.damage, push.x * 10, push.y * 10, this.vfx)) {
            this.addShake(0.55);
            this.audio.alert();
            this.spawnCallout(`-${s.damage} HP`, this.player.pos, '#f87171', false);
            if (this.player.hp <= 0) {
              this.triggerGameOver();
            }
          }
          remove = true;
        }
      } else if (!remove && s.parried && boss && !boss.dying) {
        // Parried shell slams into nearest intact plate or directly into core!
        let hitTarget = false;
        for (const plate of boss.plates) {
          if (plate.destroyed) continue;
          if (s.pos.distanceTo(plate.worldPos) < s.radius + plate.radius) {
            const res = boss.damagePlate(plate, s.damage, s.vel.clone().normalize(), this.vfx);
            this.vfx.spawnExplosion(plate.worldPos, 0x38f2d8, 0.95);
            this.addShake(0.6);
            if (res.broken) {
              this.onPlateBroken(plate.worldPos, res.shieldJustDropped);
            } else {
              this.playHeavySmash();
              this.spawnCallout(`ОТБИТО! ${s.damage}`, plate.worldPos, '#5eead4', true);
            }
            hitTarget = true;
            break;
          }
        }
        if (!hitTarget && s.pos.distanceTo(boss.pos) < 1.85 * boss.config.scale) {
          const coreDmg = Math.round(s.damage * (boss.isCoreFullyExposed() ? 1.35 : 0.75));
          const killed = boss.damageCore(coreDmg, this.vfx);
          this.vfx.spawnExplosion(boss.pos, 0x38f2d8, 1.15);
          this.playHeavySmash();
          this.addShake(0.75);
          this.spawnCallout(`ОТБИТО В ЯДРО! ${coreDmg}`, boss.pos, '#5eead4', true);
          if (killed) this.onBossDefeated();
          hitTarget = true;
        }
        if (hitTarget) remove = true;
      }

      if (remove) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }

    // Update Escort Drones
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      d.halo.rotation.z += dt * 7;

      if (d.launched) {
        d.launchTimer -= dt;
        d.pos.addScaledVector(d.vel, dt);
        d.mesh.position.copy(d.pos);
        d.mesh.rotation.z += dt * 15;

        if (boss && !boss.dying && d.pos.distanceTo(boss.pos) < 3.1 * boss.config.scale) {
          // Detonate drone on Leviathan!
          const droneDmg = 95;
          let hitPlate = false;
          for (const plate of boss.plates) {
            if (plate.destroyed) continue;
            if (plate.worldPos.distanceTo(d.pos) < 2.1 * boss.config.scale) {
              const res = boss.damagePlate(plate, droneDmg, d.vel.clone().normalize(), this.vfx);
              if (res.broken) this.onPlateBroken(plate.worldPos, res.shieldJustDropped);
              hitPlate = true;
              break;
            }
          }
          if (!hitPlate) {
            const killed = boss.damageCore(boss.isCoreFullyExposed() ? droneDmg : 45, this.vfx);
            if (killed) this.onBossDefeated();
          }
          this.vfx.spawnExplosion(d.pos, 0xfb923c, 1.25);
          this.playHeavySmash();
          this.addShake(0.7);
          this.spawnCallout('ТАРАН ДРОНОМ!', d.pos, '#fb923c', true);
          this.scene.remove(d.mesh);
          this.drones.splice(i, 1);
          continue;
        }

        if (d.launchTimer <= 0) {
          this.vfx.spawnExplosion(d.pos, 0xfb923c, 0.7);
          this.scene.remove(d.mesh);
          this.drones.splice(i, 1);
          continue;
        }
      } else {
        if (d.hp <= 0) {
          this.vfx.spawnExplosion(d.pos, 0xfb923c, 0.8);
          this.scene.remove(d.mesh);
          this.drones.splice(i, 1);
          continue;
        }
        const toPlayer = this.player.pos.clone().sub(d.pos);
        const dist = toPlayer.length() || 0.01;
        toPlayer.divideScalar(dist);
        d.vel.lerp(toPlayer.multiplyScalar(4.4), dt * 2.2);
        d.pos.addScaledVector(d.vel, dt);
        d.pos.z = 0;
        d.mesh.position.copy(d.pos);

        if (this.state === 'playing' && dist < d.radius + 0.75) {
          if (this.player.takeDamage(12, d.vel.x * 2, d.vel.y * 2, this.vfx)) {
            this.addShake(0.45);
            this.audio.alert();
            this.spawnCallout('-12 HP', this.player.pos, '#f87171', false);
            if (this.player.hp <= 0) this.triggerGameOver();
          }
          this.vfx.spawnExplosion(d.pos, 0xf97316, 0.75);
          this.scene.remove(d.mesh);
          this.drones.splice(i, 1);
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const bossPos = this.boss ? this.boss.pos : new THREE.Vector3(4, 0, 0);
    const midX = (this.player.pos.x * 0.48 + bossPos.x * 0.52) * 0.45;
    const midY = (this.player.pos.y * 0.48 + bossPos.y * 0.52) * 0.42;

    const separation = this.player.pos.distanceTo(bossPos);
    const maxHammerSpd = this.player.getMaxHammerSpeed();
    const zoomZ = THREE.MathUtils.clamp(21.5 + separation * 0.32 + Math.min(2.2, maxHammerSpd * 0.045), 21.5, 29.5);

    this.camTarget.set(midX, midY + 0.9, zoomZ);
    this.camera.position.lerp(this.camTarget, Math.min(1, dt * 4.5));

    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 1.1;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 1.1;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    }

    this.camLookAt.lerp(new THREE.Vector3(midX * 0.85, midY * 0.85, 0), Math.min(1, dt * 5));
    this.camera.lookAt(this.camLookAt);
  }

  private updateHud(): void {
    const hp = Math.ceil(this.player.hp);
    this.hudHp.textContent = `🛡️ ${hp}/${this.player.maxHp}`;
    this.hudHp.classList.toggle('low', hp <= 30);

    const spd = Math.round(this.player.getMaxHammerSpeed() * 1.8);
    const hot = this.player.getMaxHammerSpeed() >= OVERCHARGE_SPEED;
    this.hudSpeed.textContent = hot ? `🔥 CRIT! ${spd} м/с` : `⚒️ ${spd} м/с`;
    this.hudSpeed.classList.toggle('hot', hot);

    if (this.player.dashCooldown <= 0.02) {
      this.hudDash.textContent = '⚡ РЫВОК ГОТОВ';
      this.hudDash.classList.remove('cooldown');
    } else {
      this.hudDash.textContent = `⏳ РЫВОК ${this.player.dashCooldown.toFixed(1)}с`;
      this.hudDash.classList.add('cooldown');
    }

    if (this.boss) {
      this.updateBossHud(this.boss.config);
    }
  }

  private updateBossHud(cfg: BossTierConfig): void {
    if (!this.boss) return;
    this.bossNameEl.textContent = cfg.name;
    this.bossTierInfo.textContent = `Тир ${romanTier(cfg.tier)}`;

    const pct = Math.max(0, Math.min(100, (this.boss.coreHp / this.boss.coreMaxHp) * 100));
    this.bossBarFill.style.width = `${pct}%`;
    this.bossBarLag.style.width = `${pct}%`;

    const intactPlates = 6 - this.boss.getBrokenPlateCount();
    const intactTurbines = this.boss.getIntactTurbineCount();
    this.bossPlatesInfo.textContent = `🛡️ Броня: ${intactPlates}/6`;
    this.bossTurbinesInfo.textContent = `⚙️ Турбины: ${intactTurbines}/2`;

    const exposed = this.boss.isCoreFullyExposed();
    this.bossCoreStateEl.textContent = exposed ? '🔥 ЯДРО ОТКРЫТО!' : '🔒 ЯДРО ЗАЩИЩЕНО';
    this.bossCoreStateEl.classList.toggle('exposed', exposed);
  }

  private updateCallouts(dt: number): void {
    const projected = new THREE.Vector3();
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        c.el.remove();
        this.callouts.splice(i, 1);
        continue;
      }
      c.worldPos.y += c.vy * dt;
      projected.copy(c.worldPos).project(this.camera);
      const sx = (projected.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-projected.y * 0.5 + 0.5) * window.innerHeight;
      c.el.style.left = `${sx}px`;
      c.el.style.top = `${sy}px`;
      c.el.style.opacity = `${Math.min(1, (c.life / c.maxLife) * 1.4)}`;
    }
  }

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.045, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= rawDt;
      if (this.bannerTimer <= 0) {
        this.bannerEl.classList.remove('visible');
      }
    }

    if (this.state === 'playing' && this.hintTimer > 0) {
      this.hintTimer -= rawDt;
      if (this.hintTimer <= 0) {
        this.controlsHint.classList.add('hidden');
      }
    }

    // Hitstop freezes simulation briefly for visceral impact while keeping camera shake alive
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateCamera(rawDt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.world.update(rawDt);
    this.vfx.update(rawDt);

    if (this.state === 'playing' || this.state === 'boss_dying') {
      this.updatePointerWorld();
      this.reticle.position.set(this.pointerWorld.x, this.pointerWorld.y, 0.25);
      this.reticle.rotation.z += rawDt * 2.2;

      this.player.update(
        rawDt,
        this.pointerWorld,
        this.forge,
        this.vfx,
        this.boundsX,
        this.boundsY
      );

      if (this.boss) {
        const finishedCrash = this.boss.update(
          rawDt,
          this.player.pos,
          this.vfx,
          (ev) => {
            if (this.state !== 'playing') return;
            const speed = 11.2 + Math.min(4.5, this.currentTier * 0.85);
            const dmg = 14 + Math.min(10, (this.currentTier - 1) * 2);
            this.shells.push(createPlasmaShell(this.scene, ev.pos, ev.dir, speed, dmg));
            this.audio.tone(360, 0.09, 'sawtooth', 0.06, 170);
          },
          (spawnPos) => {
            if (this.state !== 'playing' || this.drones.length >= 2) return;
            this.drones.push(createEscortDrone(this.scene, spawnPos));
          }
        );

        if (finishedCrash && this.state === 'boss_dying') {
          this.openForgeDraft();
        }
      }

      if (this.state === 'playing') {
        this.handleCombatCollisions();
      }
      this.updateShellsAndDrones(rawDt);
      this.updateHud();
    } else if (this.state === 'start' && this.boss) {
      // Gentle atmospheric idle hover on title screen
      this.boss.pos.x = 5.5 + Math.sin(now * 0.0007) * 1.4;
      this.boss.pos.y = 0.8 + Math.cos(now * 0.0011) * 0.7;
      this.boss.group.position.copy(this.boss.pos);
      this.boss.group.rotation.y = Math.sin(now * 0.0005) * 0.16;
      for (const t of this.boss.turbines) {
        t.fanHub.rotation.x += rawDt * 14;
      }
      this.player.pos.set(-7.2, Math.sin(now * 0.0014) * 0.75, 0);
      this.player.group.position.copy(this.player.pos);
      this.player.update(rawDt, this.player.pos, this.forge, this.vfx, this.boundsX, this.boundsY);
    }

    this.updateCamera(rawDt);
    this.updateCallouts(rawDt);
    this.renderer.render(this.scene, this.camera);
  };
}

new SkyLeviathanGame();
