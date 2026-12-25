import '../../shared/common.css';
import { SynthAudio } from '../../shared/audio';
import { sdk } from '../../shared/sdk';
import {
  computeFarmStats,
  computePathToCitadel,
  computeTowerStats,
  createInitialGrid,
  evaluatePlacement,
  getTileSpeedFactor,
  hasAdjacentWater,
  inBounds,
} from './grid';
import { createRandomPiece, generateHand, getPieceBounds, rotateCellsCW } from './pieces';
import {
  CITADEL_CELLS,
  GRID_SIZE,
  PORTAL_CELLS,
  TILE_META,
  type Enemy,
  type EnemyKind,
  type FloatingText,
  type GamePhase,
  type GridCell,
  type Particle,
  type Piece,
  type PlacementPreview,
  type Projectile,
  type SaveData,
} from './types';

const SAVE_KEY = 'tile-bastion-save-v1';
const VICTORY_WAVE = 8;

const audio = new SynthAudio();

interface SpawnEntry {
  delay: number;
  kind: EnemyKind;
  portalIndex: number;
}

class TileBastionGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  // DOM elements
  private hudWave: HTMLElement;
  private hudGold: HTMLElement;
  private hudHp: HTMLElement;
  private hudBest: HTMLElement;
  private btnMute: HTMLButtonElement;
  private bannerEl: HTMLElement;
  private buildPanelEl: HTMLElement;
  private waveBarEl: HTMLElement;
  private pieceTrayEl: HTMLElement;
  private btnRotate: HTMLButtonElement;
  private btnShop: HTMLButtonElement;
  private btnReward: HTMLButtonElement;
  private btnWave: HTMLButtonElement;
  private btnSpeed: HTMLButtonElement;
  private waveStatusText: HTMLElement;
  private waveEnemiesText: HTMLElement;
  private waveProgressFill: HTMLElement;

  private startOverlay: HTMLElement;
  private shopOverlay: HTMLElement;
  private shopGoldLabel: HTMLElement;
  private shopListEl: HTMLElement;
  private victoryOverlay: HTMLElement;
  private victoryStatsEl: HTMLElement;
  private gameoverOverlay: HTMLElement;
  private gameoverStatsEl: HTMLElement;

  // Layout metrics
  private boardX = 0;
  private boardY = 0;
  private tileSize = 56;
  private boardPx = 448;
  private cssWidth = 500;
  private cssHeight = 500;

  // Game state
  private grid: GridCell[][] = createInitialGrid();
  private phase: GamePhase = 'build';
  private wave = 1;
  private endless = false;
  private gold = 20;
  private hp = 20;
  private maxHp = 20;
  private bestWave = 0;
  private totalGoldEarned = 20;
  private totalPopped = 0;
  private damageUpgradeLevel = 0;
  private rewardedUsedThisWave = false;
  private speedMult = 1;

  // Hand & placement
  private hand: Piece[] = [];
  private selectedPieceIndex = 0;
  private hoverCol = -1;
  private hoverRow = -1;
  private preview: PlacementPreview | null = null;
  private isTouchDragging = false;

  // Cached paths from portals
  private portalPaths: { col: number; row: number }[][] = [];
  private previewPaths: { col: number; row: number }[][] | null = null;

  // Wave entities
  private spawnQueue: SpawnEntry[] = [];
  private spawnTimer = 0;
  private waveTotalEnemies = 0;
  private waveClearedEnemies = 0;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private floatTexts: FloatingText[] = [];
  private nextEnemyId = 1;

  // Animation
  private time = 0;
  private lastFrame = 0;
  private shakeTimer = 0;

  constructor() {
    this.canvas = this.getEl<HTMLCanvasElement>('game-canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    this.ctx = ctx;

    this.hudWave = this.getEl('hud-wave');
    this.hudGold = this.getEl('hud-gold');
    this.hudHp = this.getEl('hud-hp');
    this.hudBest = this.getEl('hud-best');
    this.btnMute = this.getEl<HTMLButtonElement>('btn-mute');
    this.bannerEl = this.getEl('synergy-banner');
    this.buildPanelEl = this.getEl('build-panel');
    this.waveBarEl = this.getEl('wave-bar');
    this.pieceTrayEl = this.getEl('piece-tray');
    this.btnRotate = this.getEl<HTMLButtonElement>('btn-rotate');
    this.btnShop = this.getEl<HTMLButtonElement>('btn-shop');
    this.btnReward = this.getEl<HTMLButtonElement>('btn-reward');
    this.btnWave = this.getEl<HTMLButtonElement>('btn-wave');
    this.btnSpeed = this.getEl<HTMLButtonElement>('btn-speed');
    this.waveStatusText = this.getEl('wave-status-text');
    this.waveEnemiesText = this.getEl('wave-enemies-text');
    this.waveProgressFill = this.getEl('wave-progress-fill');

    this.startOverlay = this.getEl('start-overlay');
    this.shopOverlay = this.getEl('shop-overlay');
    this.shopGoldLabel = this.getEl('shop-gold-label');
    this.shopListEl = this.getEl('shop-list');
    this.victoryOverlay = this.getEl('victory-overlay');
    this.victoryStatsEl = this.getEl('victory-stats');
    this.gameoverOverlay = this.getEl('gameover-overlay');
    this.gameoverStatsEl = this.getEl('gameover-stats');

    const saved = sdk.load<SaveData>(SAVE_KEY, { bestWave: 0 });
    this.bestWave = saved.bestWave;

    this.bindEvents();
    this.resetGame();
    this.resize();
    this.lastFrame = performance.now();
    requestAnimationFrame((now) => this.loop(now));
  }

  private getEl<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Missing element #${id}`);
    }
    return el as T;
  }

  private get globalDamageMult(): number {
    return 1 + this.damageUpgradeLevel * 0.2;
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());

    this.btnMute.addEventListener('click', () => {
      const muted = audio.toggleMute();
      this.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    this.getEl('btn-start').addEventListener('click', () => {
      audio.unlock();
      audio.pop(2);
      this.startOverlay.classList.remove('visible');
    });

    this.btnRotate.addEventListener('click', () => this.rotateSelectedPiece());

    this.btnShop.addEventListener('click', () => this.openShop());
    this.getEl('btn-shop-close').addEventListener('click', () => {
      this.shopOverlay.classList.remove('visible');
    });

    this.btnReward.addEventListener('click', () => {
      void this.claimRewardedGold();
    });

    this.btnWave.addEventListener('click', () => this.startWave());

    this.btnSpeed.addEventListener('click', () => {
      this.speedMult = this.speedMult === 1 ? 2 : 1;
      this.btnSpeed.textContent = `⏩ ${this.speedMult}×`;
      audio.pop(1);
    });

    this.getEl('btn-endless').addEventListener('click', () => {
      this.endless = true;
      this.victoryOverlay.classList.remove('visible');
      this.beginNextBuildPhase();
      audio.upgrade();
    });

    this.getEl('btn-victory-restart').addEventListener('click', () => {
      this.victoryOverlay.classList.remove('visible');
      this.resetGame();
      audio.pop(2);
    });

    this.getEl('btn-gameover-restart').addEventListener('click', () => {
      this.gameoverOverlay.classList.remove('visible');
      this.resetGame();
      audio.pop(2);
    });

    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'build') return;
      if (this.shopOverlay.classList.contains('visible')) {
        if (e.key === 'Escape') this.shopOverlay.classList.remove('visible');
        return;
      }
      if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
        this.rotateSelectedPiece();
      } else if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        const idx = Number(e.key) - 1;
        if (idx < this.hand.length && !this.hand[idx].placed) {
          this.selectPiece(idx);
        }
      } else if (e.key === ' ' && this.allPiecesPlaced()) {
        e.preventDefault();
        this.startWave();
      }
    });

    // Canvas pointer interactions
    this.canvas.addEventListener('pointermove', (e) => {
      const cell = this.pointerToGrid(e.clientX, e.clientY, e.pointerType === 'touch');
      this.updateHover(cell.col, cell.row);
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (!this.isTouchDragging) {
        this.clearHover();
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      audio.unlock();
      if (e.button === 2) {
        e.preventDefault();
        this.rotateSelectedPiece();
        return;
      }
      if (this.phase !== 'build') return;

      const isTouch = e.pointerType === 'touch';
      const cell = this.pointerToGrid(e.clientX, e.clientY, isTouch);
      this.updateHover(cell.col, cell.row);

      if (isTouch) {
        this.isTouchDragging = true;
        this.canvas.setPointerCapture(e.pointerId);
      } else {
        this.tryPlaceSelectedPiece();
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this.isTouchDragging) {
        this.isTouchDragging = false;
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
        const cell = this.pointerToGrid(e.clientX, e.clientY, true);
        this.updateHover(cell.col, cell.row);
        this.tryPlaceSelectedPiece();
        this.clearHover();
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  private resetGame(): void {
    this.grid = createInitialGrid();
    this.phase = 'build';
    this.wave = 1;
    this.endless = false;
    this.gold = 20;
    this.hp = this.maxHp;
    this.totalGoldEarned = 20;
    this.totalPopped = 0;
    this.damageUpgradeLevel = 0;
    this.rewardedUsedThisWave = false;
    this.speedMult = 1;
    this.btnSpeed.textContent = '⏩ 1×';

    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.floatTexts = [];
    this.spawnQueue = [];

    this.hand = generateHand(3, 1);
    this.selectedPieceIndex = 0;
    this.clearHover();
    this.recomputePortalPaths();
    this.syncUI();
  }

  private resize(): void {
    const stage = this.canvas.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const availW = Math.max(260, rect.width - 12);
    const availH = Math.max(260, rect.height - 34);
    const side = Math.floor(Math.min(availW, availH, 600));

    this.cssWidth = side;
    this.cssHeight = side;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${side}px`;
    this.canvas.style.height = `${side}px`;
    this.canvas.width = Math.floor(side * dpr);
    this.canvas.height = Math.floor(side * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = Math.max(12, Math.floor(side * 0.035));
    this.tileSize = Math.floor((side - pad * 2) / GRID_SIZE);
    this.boardPx = this.tileSize * GRID_SIZE;
    this.boardX = Math.floor((side - this.boardPx) / 2);
    this.boardY = Math.floor((side - this.boardPx) / 2);
  }

  private pointerToGrid(clientX: number, clientY: number, isTouch: boolean): { col: number; row: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top - (isTouch ? this.tileSize * 0.55 : 0);

    const piece = this.getSelectedPiece();
    let offsetX = 0;
    let offsetY = 0;
    if (piece) {
      const bounds = getPieceBounds(piece.cells);
      offsetX = ((bounds.w - 1) * this.tileSize) / 2;
      offsetY = ((bounds.h - 1) * this.tileSize) / 2;
    }

    const col = Math.floor((x - this.boardX - offsetX) / this.tileSize + 0.5);
    const row = Math.floor((y - this.boardY - offsetY) / this.tileSize + 0.5);
    return { col, row };
  }

  private getSelectedPiece(): Piece | null {
    const p = this.hand[this.selectedPieceIndex];
    if (!p || p.placed) return null;
    return p;
  }

  private allPiecesPlaced(): boolean {
    return this.hand.every((p) => p.placed);
  }

  private selectPiece(index: number): void {
    const piece = this.hand[index];
    if (!piece || piece.placed) return;
    if (this.selectedPieceIndex === index) {
      this.rotateSelectedPiece();
      return;
    }
    this.selectedPieceIndex = index;
    audio.pop(0);
    this.refreshPreview();
    this.renderPieceTray();
  }

  private rotateSelectedPiece(): void {
    if (this.phase !== 'build') return;
    const piece = this.getSelectedPiece();
    if (!piece) return;
    piece.cells = rotateCellsCW(piece.cells);
    audio.tone(420, 0.05, 'triangle', 0.07, 540);
    this.refreshPreview();
    this.renderPieceTray();
  }

  private updateHover(col: number, row: number): void {
    if (this.phase !== 'build') return;
    if (col === this.hoverCol && row === this.hoverRow) return;
    this.hoverCol = col;
    this.hoverRow = row;
    this.refreshPreview();
  }

  private clearHover(): void {
    this.hoverCol = -1;
    this.hoverRow = -1;
    this.preview = null;
    this.previewPaths = null;
    this.updateBanner();
  }

  private refreshPreview(): void {
    const piece = this.getSelectedPiece();
    if (!piece || this.hoverCol < -2 || this.hoverRow < -2 || this.hoverCol > GRID_SIZE + 1 || this.hoverRow > GRID_SIZE + 1) {
      this.preview = null;
      this.previewPaths = null;
      this.updateBanner();
      return;
    }
    const prev = evaluatePlacement(
      this.grid,
      piece,
      this.hoverCol,
      this.hoverRow,
      this.globalDamageMult
    );
    this.preview = prev;

    if (prev.valid) {
      // Compute live rerouted paths so player sees walls bend enemy routes
      const virtualGrid = this.grid.map((r) => r.map((c) => ({ ...c })));
      for (const c of prev.cells) {
        virtualGrid[c.row][c.col].type = c.type;
      }
      this.previewPaths = PORTAL_CELLS.map((p) =>
        computePathToCitadel(virtualGrid, p.col, p.row)
      );
    } else {
      this.previewPaths = null;
    }
    this.updateBanner();
  }

  private tryPlaceSelectedPiece(): void {
    if (this.phase !== 'build') return;
    const piece = this.getSelectedPiece();
    if (!piece || !this.preview) return;

    if (!this.preview.valid) {
      audio.alert();
      this.shakeTimer = 0.14;
      return;
    }

    for (const c of this.preview.cells) {
      const cell = this.grid[c.row][c.col];
      cell.type = c.type;
      cell.pulse = 1;
      const px = this.boardX + (c.col + 0.5) * this.tileSize;
      const py = this.boardY + (c.row + 0.5) * this.tileSize;
      this.spawnParticles(px, py, TILE_META[c.type].accentColor, 6);
    }

    // Spawn floating synergy tags
    for (const tag of this.preview.tags) {
      const px = this.boardX + (tag.col + 0.5) * this.tileSize;
      const py = this.boardY + (tag.row + 0.35) * this.tileSize;
      this.addFloatingText(px, py, tag.text, tag.color, 1.05);
    }

    piece.placed = true;
    if (this.preview.tags.length > 0) {
      audio.upgrade();
    } else {
      audio.pop(2);
    }

    // Auto-select next unplaced piece
    const nextIdx = this.hand.findIndex((p) => !p.placed);
    this.selectedPieceIndex = nextIdx >= 0 ? nextIdx : 0;

    this.recomputePortalPaths();
    this.clearHover();
    this.syncUI();
  }

  private recomputePortalPaths(): void {
    this.portalPaths = PORTAL_CELLS.map((p) =>
      computePathToCitadel(this.grid, p.col, p.row)
    );
  }

  private openShop(): void {
    if (this.phase !== 'build') return;
    this.renderShop();
    this.shopOverlay.classList.add('visible');
    audio.pop(1);
  }

  private renderShop(): void {
    this.shopGoldLabel.textContent = `Доступно золота: 🪙 ${this.gold}`;
    const dmgCost = 20 + this.damageUpgradeLevel * 15;
    const healCost = 15;
    const pieceCost = 18;
    const rerollCost = 10;
    const hasUnplaced = this.hand.some((p) => !p.placed);

    const items = [
      {
        title: `⚒️ Заточка башен (Ур. ${this.damageUpgradeLevel + 1})`,
        desc: `Все башни наносят +20% урона (сейчас +${this.damageUpgradeLevel * 20}%)`,
        cost: dmgCost,
        disabled: this.gold < dmgCost,
        onBuy: () => {
          this.gold -= dmgCost;
          this.damageUpgradeLevel++;
          audio.upgrade();
          this.addFloatingText(
            this.cssWidth / 2,
            this.cssHeight * 0.45,
            `⚔️ Урон башен +20%!`,
            '#fb923c',
            1.2
          );
        },
      },
      {
        title: '🏰 Починка Цитадели',
        desc: `Восстанавливает +5 HP Цитадели (${this.hp}/${this.maxHp})`,
        cost: healCost,
        disabled: this.gold < healCost || this.hp >= this.maxHp,
        onBuy: () => {
          this.gold -= healCost;
          this.hp = Math.min(this.maxHp, this.hp + 5);
          audio.upgrade();
          this.addFloatingText(
            this.boardX + 4 * this.tileSize,
            this.boardY + 7.2 * this.tileSize,
            `+5 HP 🏰`,
            '#4ade80',
            1.2
          );
        },
      },
      {
        title: '🧩 Дополнительная фигура',
        desc: 'Добавляет +1 случайную фигуру в руку на этот ход',
        cost: pieceCost,
        disabled: this.gold < pieceCost || this.hand.length >= 5,
        onBuy: () => {
          this.gold -= pieceCost;
          this.hand.push(createRandomPiece());
          this.selectedPieceIndex = this.hand.length - 1;
          audio.upgrade();
        },
      },
      {
        title: '🔄 Реролл фигур',
        desc: 'Заменяет все неразмещённые фигуры в руке на новые',
        cost: rerollCost,
        disabled: this.gold < rerollCost || !hasUnplaced,
        onBuy: () => {
          this.gold -= rerollCost;
          this.hand = this.hand.map((p) => (p.placed ? p : createRandomPiece()));
          const nextIdx = this.hand.findIndex((p) => !p.placed);
          this.selectedPieceIndex = nextIdx >= 0 ? nextIdx : 0;
          audio.pop(3);
        },
      },
    ];

    this.shopListEl.innerHTML = '';
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'shop-item';

      const info = document.createElement('div');
      info.className = 'shop-item-info';

      const title = document.createElement('div');
      title.className = 'shop-item-title';
      title.textContent = item.title;

      const desc = document.createElement('div');
      desc.className = 'shop-item-desc';
      desc.textContent = item.desc;

      info.append(title, desc);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shop-buy-btn';
      btn.textContent = `🪙 ${item.cost}`;
      btn.disabled = item.disabled;
      btn.addEventListener('click', () => {
        item.onBuy();
        this.renderShop();
        this.syncUI();
      });

      row.append(info, btn);
      this.shopListEl.appendChild(row);
    }
  }

  private async claimRewardedGold(): Promise<void> {
    if (this.rewardedUsedThisWave || this.phase !== 'build') return;
    this.btnReward.disabled = true;
    const ok = await sdk.showRewardedAd('tile-bastion-gold');
    if (ok) {
      this.rewardedUsedThisWave = true;
      this.gold += 30;
      this.totalGoldEarned += 30;
      audio.win();
      this.addFloatingText(
        this.cssWidth / 2,
        this.cssHeight * 0.4,
        '+30 🪙 (Rewarded)',
        '#fde047',
        1.25
      );
    }
    this.syncUI();
  }

  private startWave(): void {
    if (this.phase !== 'build') return;
    this.shopOverlay.classList.remove('visible');
    this.phase = 'wave';
    this.clearHover();
    this.recomputePortalPaths();

    this.spawnQueue = this.buildWaveSpawnQueue(this.wave);
    this.waveTotalEnemies = this.spawnQueue.length;
    this.waveClearedEnemies = 0;
    this.spawnTimer = 0.25;
    this.enemies = [];
    this.projectiles = [];

    audio.tone(330, 0.12, 'triangle', 0.09, 495);
    this.syncUI();
  }

  private buildWaveSpawnQueue(waveNum: number): SpawnEntry[] {
    const queue: SpawnEntry[] = [];
    const baseCount = 5 + waveNum * 2;
    const interval = Math.max(0.42, 0.95 - waveNum * 0.045);

    for (let i = 0; i < baseCount; i++) {
      let kind: EnemyKind = 'golem';
      if (waveNum >= 2 && i % 4 === 2) {
        kind = 'prism';
      }
      if (waveNum >= 3 && i === baseCount - 1) {
        kind = 'colossus';
      }
      if (waveNum >= 6 && i === Math.floor(baseCount / 2)) {
        kind = 'colossus';
      }
      queue.push({
        delay: i === 0 ? 0.2 : interval,
        kind,
        portalIndex: i % PORTAL_CELLS.length,
      });
    }
    return queue;
  }

  private spawnEnemy(entry: SpawnEntry): void {
    const portal = PORTAL_CELLS[entry.portalIndex];
    const path = this.portalPaths[entry.portalIndex];
    const scale = 1 + (this.wave - 1) * 0.28 + (this.wave > VICTORY_WAVE ? (this.wave - VICTORY_WAVE) * 0.2 : 0);

    let maxHp = Math.round(34 * scale);
    let baseSpeed = 1.05 + Math.min(0.45, this.wave * 0.03);
    let radius = 0.27;
    let reward = 2;
    let damage = 2;
    let color = '#f59e0b';
    let rimColor = '#fef3c7';

    if (entry.kind === 'prism') {
      maxHp = Math.round(22 * scale);
      baseSpeed = 1.55 + Math.min(0.5, this.wave * 0.035);
      radius = 0.22;
      reward = 2;
      damage = 2;
      color = '#ec4899';
      rimColor = '#fbcfe8';
    } else if (entry.kind === 'colossus') {
      maxHp = Math.round(92 * scale);
      baseSpeed = 0.72 + Math.min(0.25, this.wave * 0.02);
      radius = 0.35;
      reward = 6;
      damage = 4;
      color = '#8b5cf6';
      rimColor = '#ddd6fe';
    }

    this.enemies.push({
      id: this.nextEnemyId++,
      kind: entry.kind,
      x: portal.col + 0.5,
      y: portal.row + 0.5,
      hp: maxHp,
      maxHp,
      baseSpeed,
      radius,
      reward,
      damage,
      path: path.length > 0 ? path : [{ col: portal.col, row: portal.row }, CITADEL_CELLS[0]],
      pathIndex: 1,
      slowTimer: 0,
      hitFlash: 0,
      wobble: Math.random() * Math.PI * 2,
      color,
      rimColor,
    });
  }

  private finishWave(): void {
    // Award Farm gold with celebratory floating popups!
    let farmGoldTotal = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = this.grid[r][c];
        if (cell.type === 'farm') {
          const stats = computeFarmStats(this.grid, c, r);
          farmGoldTotal += stats.gold;
          cell.pulse = 1;
          const px = this.boardX + (c + 0.5) * this.tileSize;
          const py = this.boardY + (r + 0.35) * this.tileSize;
          this.addFloatingText(
            px,
            py,
            stats.hasWater ? `+${stats.gold}🪙 ×2!` : `+${stats.gold}🪙`,
            '#fde047',
            1.15
          );
          this.spawnParticles(px, py, '#fde047', 5);
        }
      }
    }

    const waveBonus = 6 + this.wave;
    const totalAward = farmGoldTotal + waveBonus;
    this.gold += totalAward;
    this.totalGoldEarned += totalAward;

    if (this.wave > this.bestWave) {
      this.bestWave = this.wave;
      sdk.save<SaveData>(SAVE_KEY, { bestWave: this.bestWave });
    }

    audio.win();
    this.addFloatingText(
      this.cssWidth / 2,
      this.boardY + this.boardPx * 0.25,
      `Волна ${this.wave} пройдена! +${totalAward}🪙`,
      '#4dd4ac',
      1.25
    );

    if (!this.endless && this.wave === VICTORY_WAVE) {
      this.phase = 'victory';
      this.renderEndStats(this.victoryStatsEl);
      this.victoryOverlay.classList.add('visible');
      this.syncUI();
      return;
    }

    this.beginNextBuildPhase();
  }

  private beginNextBuildPhase(): void {
    this.wave++;
    this.phase = 'build';
    this.rewardedUsedThisWave = false;
    this.hand = generateHand(3, this.wave);
    this.selectedPieceIndex = 0;
    this.projectiles = [];
    this.clearHover();
    this.syncUI();
  }

  private triggerGameOver(): void {
    this.phase = 'gameover';
    const survived = Math.max(0, this.wave - 1);
    if (survived > this.bestWave) {
      this.bestWave = survived;
      sdk.save<SaveData>(SAVE_KEY, { bestWave: this.bestWave });
    }
    audio.alert();
    this.renderEndStats(this.gameoverStatsEl);
    this.gameoverOverlay.classList.add('visible');
    this.syncUI();
  }

  private renderEndStats(container: HTMLElement): void {
    const cleared = this.phase === 'gameover' ? Math.max(0, this.wave - 1) : this.wave;
    container.innerHTML = `
      <div class="stat-box"><strong>${cleared}</strong><small>Волн пройдено</small></div>
      <div class="stat-box"><strong>${this.bestWave}</strong><small>Лучший рекорд</small></div>
      <div class="stat-box"><strong>${this.totalPopped}</strong><small>Големов сбито</small></div>
      <div class="stat-box"><strong>🪙 ${this.totalGoldEarned}</strong><small>Золота добыто</small></div>
    `;
  }

  private syncUI(): void {
    const waveLabel = this.endless ? `🌊 Волна ${this.wave} ∞` : `🌊 Волна ${this.wave}/${VICTORY_WAVE}`;
    this.hudWave.textContent = waveLabel;
    this.hudGold.textContent = `🪙 ${this.gold}`;
    this.hudHp.textContent = `🏰 ${this.hp}/${this.maxHp}`;
    this.hudBest.textContent = `🏆 Рекорд: ${this.bestWave}`;

    const isBuild = this.phase === 'build';
    this.buildPanelEl.classList.toggle('hidden', !isBuild);
    this.waveBarEl.classList.toggle('active', this.phase === 'wave');

    this.btnReward.disabled = this.rewardedUsedThisWave || !isBuild;
    this.btnReward.textContent = this.rewardedUsedThisWave
      ? '✓ Награда получена'
      : '⚡ +30 золота (Rewarded)';

    const allPlaced = this.allPiecesPlaced();
    this.btnWave.classList.toggle('launch-ready', allPlaced);
    this.btnRotate.disabled = !isBuild || this.getSelectedPiece() === null;

    // Show gold hint on Shop button
    this.btnShop.textContent = `🏪 Лавка (🪙${this.gold})`;

    this.renderPieceTray();
    this.updateBanner();
    this.updateWaveProgress();
  }

  private updateBanner(): void {
    this.bannerEl.classList.remove('synergy', 'invalid');
    if (this.phase === 'wave') {
      this.bannerEl.textContent = `⚔️ Волна ${this.wave}: башни и духи леса ведут огонь!`;
      return;
    }
    if (this.preview) {
      if (!this.preview.valid) {
        this.bannerEl.classList.add('invalid');
        this.bannerEl.textContent = 'Нельзя поставить здесь — выбери свободные клетки луга';
        return;
      }
      if (this.preview.summary.length > 0) {
        this.bannerEl.classList.add('synergy');
        this.bannerEl.textContent = `✨ Синергия: ${this.preview.summary.join(' · ')}`;
        return;
      }
      const p = this.getSelectedPiece();
      this.bannerEl.textContent = p ? `Поставить «${p.name}» (R или ПКМ — поворот)` : '';
      return;
    }
    if (this.allPiecesPlaced()) {
      this.bannerEl.classList.add('synergy');
      this.bannerEl.textContent = 'Все фигуры расставлены! Зайди в Лавку или жми «⚔️ ЗАПУСТИТЬ ВОЛНУ»';
    } else {
      const p = this.getSelectedPiece();
      this.bannerEl.textContent = p
        ? `Выбрано: «${p.name}» — наведи на луг и нажми (R — поворот)`
        : 'Выбери фигуру снизу и поставь на луг';
    }
  }

  private updateWaveProgress(): void {
    if (this.phase !== 'wave') return;
    const remaining = this.waveTotalEnemies - this.waveClearedEnemies;
    const pct = this.waveTotalEnemies > 0
      ? Math.round((this.waveClearedEnemies / this.waveTotalEnemies) * 100)
      : 0;
    this.waveStatusText.textContent = `Волна ${this.wave} · Оборона цитадели`;
    this.waveEnemiesText.textContent = `Осталось: ${remaining}/${this.waveTotalEnemies}`;
    this.waveProgressFill.style.width = `${pct}%`;
  }

  private renderPieceTray(): void {
    this.pieceTrayEl.innerHTML = '';
    this.hand.forEach((piece, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'piece-card';
      if (piece.placed) {
        card.classList.add('placed');
        card.disabled = true;
      } else if (index === this.selectedPieceIndex) {
        card.classList.add('selected');
      }

      const bounds = getPieceBounds(piece.cells);
      const gridEl = document.createElement('div');
      gridEl.className = 'piece-grid';
      gridEl.style.gridTemplateColumns = `repeat(${bounds.w}, auto)`;

      const map = new Map<string, string>();
      for (const c of piece.cells) {
        map.set(`${c.dx},${c.dy}`, c.type);
      }

      for (let y = 0; y < bounds.h; y++) {
        for (let x = 0; x < bounds.w; x++) {
          const t = map.get(`${x},${y}`);
          const cellEl = document.createElement('div');
          if (t) {
            const meta = TILE_META[t as keyof typeof TILE_META];
            cellEl.className = 'piece-mini-cell';
            cellEl.style.background = meta.topColor;
            cellEl.textContent = meta.emoji;
          } else {
            cellEl.className = 'piece-mini-empty';
          }
          gridEl.appendChild(cellEl);
        }
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'piece-name';
      nameEl.textContent = piece.placed ? '✓ Поставлено' : `${index + 1}. ${piece.name}`;

      card.append(gridEl, nameEl);
      card.addEventListener('click', () => this.selectPiece(index));
      this.pieceTrayEl.appendChild(card);
    });
  }

  private addFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatTexts.push({
      x,
      y,
      vy: -34,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
      scale,
    });
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 28 + Math.random() * 88;
      const life = 0.32 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 3 + Math.random() * 4.5,
        color,
        alpha: 1,
        life,
        maxLife: life,
      });
    }
  }

  private loop(now: number): void {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    this.update(rawDt);
    this.render();

    requestAnimationFrame((t) => this.loop(t));
  }

  private update(rawDt: number): void {
    const dt = this.phase === 'wave' ? rawDt * this.speedMult : rawDt;
    this.time += rawDt;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);
    }

    // Decay tile pulses
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (this.grid[r][c].pulse > 0) {
          this.grid[r][c].pulse = Math.max(0, this.grid[r][c].pulse - rawDt * 2.4);
        }
      }
    }

    // Update particles & floating texts
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= rawDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.vy += 120 * rawDt;
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life -= rawDt;
      if (ft.life <= 0) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * rawDt;
      ft.vy *= 0.96;
    }

    if (this.phase !== 'wave') return;

    // 1. Spawn enemies
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const next = this.spawnQueue.shift();
        if (next) {
          this.spawnEnemy(next);
          this.spawnTimer = this.spawnQueue.length > 0 ? this.spawnQueue[0].delay : 0;
        }
      }
    }

    // 2. Move enemies along path
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.wobble += dt * 7;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - rawDt * 5);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);

      const curCol = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor(e.x)));
      const curRow = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor(e.y)));
      const curCell = this.grid[curRow][curCol];

      // Water adjacency chill
      if (curCell.type === 'water' || hasAdjacentWater(this.grid, curCol, curRow)) {
        e.slowTimer = Math.max(e.slowTimer, 0.35);
      }

      const tileFactor = getTileSpeedFactor(curCell.type);
      const waterChill = e.slowTimer > 0 && curCell.type !== 'water' ? 0.78 : 1.0;
      const spd = e.baseSpeed * tileFactor * waterChill;

      // Occasional dust sparks when pushing through a wall
      if (curCell.type === 'wall' && Math.random() < dt * 4.5) {
        const px = this.boardX + e.x * this.tileSize;
        const py = this.boardY + e.y * this.tileSize;
        this.spawnParticles(px, py, '#e2e8f0', 2);
      }

      const target = e.path[e.pathIndex];
      if (!target) {
        this.onEnemyReachCitadel(i);
        continue;
      }

      const tx = target.col + 0.5;
      const ty = target.row + 0.5;
      const dx = tx - e.x;
      const dy = ty - e.y;
      const dist = Math.hypot(dx, dy);
      const step = spd * dt;

      if (dist <= step) {
        e.x = tx;
        e.y = ty;
        e.pathIndex++;
        if (e.pathIndex >= e.path.length) {
          this.onEnemyReachCitadel(i);
        }
      } else {
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
      }
    }

    // 3. Towers & Forest wisps fire
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = this.grid[r][c];
        if (cell.type === 'tower') {
          cell.cooldown -= dt;
          if (cell.cooldown <= 0) {
            const stats = computeTowerStats(this.grid, c, r, this.globalDamageMult);
            const target = this.findBestTarget(c + 0.5, r + 0.5, stats.range);
            if (target) {
              cell.cooldown = 1 / stats.fireRate;
              cell.pulse = 0.7;
              this.projectiles.push({
                x: c + 0.5,
                y: r + 0.4,
                vx: 0,
                vy: 0,
                targetId: target.id,
                damage: stats.damage,
                color: stats.forgeCount > 0 ? '#fb923c' : '#38bdf8',
                isWisp: false,
                life: 1.8,
              });
              audio.tone(stats.forgeCount > 0 ? 520 : 620, 0.045, 'triangle', 0.045, 340);
            }
          }
        } else if (cell.type === 'forest') {
          cell.wispCooldown -= dt;
          if (cell.wispCooldown <= 0) {
            const target = this.findBestTarget(c + 0.5, r + 0.5, 2.2);
            if (target) {
              cell.wispCooldown = 2.6;
              cell.pulse = 0.5;
              this.projectiles.push({
                x: c + 0.5,
                y: r + 0.5,
                vx: 0,
                vy: 0,
                targetId: target.id,
                damage: Math.round(7 * this.globalDamageMult),
                color: '#4ade80',
                isWisp: true,
                life: 2.2,
              });
            }
          }
        }
      }
    }

    // 4. Move projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }
      const target = this.enemies.find((e) => e.id === p.targetId);
      if (!target) {
        this.projectiles.splice(i, 1);
        continue;
      }
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const dist = Math.hypot(dx, dy);
      const speed = p.isWisp ? 3.8 : 8.5;
      const step = speed * dt;

      if (dist <= step + target.radius * 0.6) {
        this.damageEnemy(target, p.damage, p.color);
        this.projectiles.splice(i, 1);
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
      }
    }

    // 5. Check wave completion
    if (this.spawnQueue.length === 0 && this.enemies.length === 0 && this.phase === 'wave') {
      this.finishWave();
    }
  }

  private findBestTarget(cx: number, cy: number, range: number): Enemy | null {
    let best: Enemy | null = null;
    let bestProgress = -1;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d <= range) {
        // Prefer enemy furthest along its path (closest to citadel)
        const progress = e.pathIndex + (e.y / GRID_SIZE);
        if (progress > bestProgress) {
          bestProgress = progress;
          best = e;
        }
      }
    }
    return best;
  }

  private damageEnemy(enemy: Enemy, damage: number, sparkColor: string): void {
    enemy.hp -= damage;
    enemy.hitFlash = 1;
    const px = this.boardX + enemy.x * this.tileSize;
    const py = this.boardY + enemy.y * this.tileSize;
    this.spawnParticles(px, py, sparkColor, 4);

    if (enemy.hp <= 0) {
      const idx = this.enemies.indexOf(enemy);
      if (idx !== -1) {
        this.enemies.splice(idx, 1);
      }
      this.waveClearedEnemies++;
      this.totalPopped++;
      this.gold += enemy.reward;
      this.totalGoldEarned += enemy.reward;

      // Golden spark burst (0% blood)
      this.spawnParticles(px, py, '#fde047', 11);
      this.spawnParticles(px, py, enemy.rimColor, 6);
      this.addFloatingText(px, py - 8, `+${enemy.reward}🪙`, '#fde047', 0.95);
      audio.pop(Math.min(10, this.totalPopped % 8));
      this.hudGold.textContent = `🪙 ${this.gold}`;
      this.updateWaveProgress();
    } else {
      audio.hit(210);
    }
  }

  private onEnemyReachCitadel(enemyIndex: number): void {
    const enemy = this.enemies[enemyIndex];
    this.enemies.splice(enemyIndex, 1);
    this.waveClearedEnemies++;

    this.hp = Math.max(0, this.hp - enemy.damage);
    this.shakeTimer = 0.22;
    const px = this.boardX + 4 * this.tileSize;
    const py = this.boardY + 7.4 * this.tileSize;
    this.spawnParticles(px, py, '#fbbf24', 12);
    this.addFloatingText(px, py - 12, `-${enemy.damage} HP`, '#f87171', 1.2);
    audio.alert();

    this.hudHp.textContent = `🏰 ${this.hp}/${this.maxHp}`;
    this.updateWaveProgress();

    if (this.hp <= 0) {
      this.triggerGameOver();
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    ctx.save();
    if (this.shakeTimer > 0) {
      const amp = this.shakeTimer * 18;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    // Cozy diorama wooden/slate board pedestal
    const framePad = 9;
    ctx.fillStyle = '#111a2c';
    this.roundRect(
      ctx,
      this.boardX - framePad,
      this.boardY - framePad,
      this.boardPx + framePad * 2,
      this.boardPx + framePad * 2 + 6,
      18
    );
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Draw 8x8 tiles
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        this.drawTile(c, r, this.grid[r][c]);
      }
    }

    // Draw Citadel merged banner / HP bar
    this.drawCitadelOverlay();

    // Draw enemy marching path preview during Build Phase
    if (this.phase === 'build') {
      const pathsToDraw = this.previewPaths ?? this.portalPaths;
      this.drawPaths(pathsToDraw, this.previewPaths !== null);
    }

    // Draw hover placement preview + tower range + synergy badges
    if (this.phase === 'build' && this.preview) {
      this.drawPlacementPreview(this.preview);
    } else if (
      this.phase === 'build' &&
      inBounds(this.hoverCol, this.hoverRow) &&
      this.grid[this.hoverRow][this.hoverCol].type === 'tower'
    ) {
      // Show range of hovered existing tower
      const stats = computeTowerStats(this.grid, this.hoverCol, this.hoverRow, this.globalDamageMult);
      this.drawRangeCircle(this.hoverCol + 0.5, this.hoverRow + 0.5, stats.range);
    }

    // Draw enemies
    for (const e of this.enemies) {
      this.drawEnemy(e);
    }

    // Draw projectiles
    for (const p of this.projectiles) {
      this.drawProjectile(p);
    }

    // Draw particles
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.alpha);
      ctx.fillStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.life * 8);
      ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    // Draw floating texts
    for (const ft of this.floatTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(13 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(10, 15, 28, 0.9)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTile(col: number, row: number, cell: GridCell): void {
    const ctx = this.ctx;
    const ts = this.tileSize;
    const x = this.boardX + col * ts;
    const y = this.boardY + row * ts;
    const gap = 2;
    const meta = TILE_META[cell.type];

    const lift = cell.pulse > 0 ? Math.sin(cell.pulse * Math.PI) * 3.5 : 0;

    // Empty meadow checkerboard
    if (cell.type === 'empty') {
      const isAlt = (col + row) % 2 === 0;
      ctx.fillStyle = isAlt ? '#27493b' : '#234235';
      this.roundRect(ctx, x + gap, y + gap, ts - gap * 2, ts - gap * 2, 8);
      ctx.fill();
      return;
    }

    // Raised 3D diorama tile lip
    const lipH = 4;
    ctx.fillStyle = meta.sideColor;
    this.roundRect(ctx, x + gap, y + gap + 2 - lift, ts - gap * 2, ts - gap * 2, 9);
    ctx.fill();

    ctx.fillStyle = meta.topColor;
    this.roundRect(ctx, x + gap, y + gap - lipH + 2 - lift, ts - gap * 2, ts - gap * 2 - 2, 9);
    ctx.fill();

    // Subtle top gloss
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    this.roundRect(ctx, x + gap + 3, y + gap - lipH + 4 - lift, ts - gap * 2 - 6, (ts - gap * 2) * 0.34, 6);
    ctx.fill();

    const cx = x + ts / 2;
    const cy = y + ts / 2 - 1 - lift;

    // Special animated accents per tile type
    if (cell.type === 'water') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 1.6;
      const waveOff = Math.sin(this.time * 3 + col + row) * 3;
      ctx.beginPath();
      ctx.arc(cx + waveOff, cy + 4, ts * 0.16, 0.2, Math.PI - 0.2);
      ctx.stroke();
    } else if (cell.type === 'portal') {
      const pulse = 0.24 + Math.sin(this.time * 4 + col) * 0.05;
      ctx.strokeStyle = '#ddd6fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Tile icon
    ctx.font = `${Math.round(ts * 0.44)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.emoji, cx, cy);

    // Synergy indicator badges on placed tiles
    if (cell.type === 'farm') {
      const stats = computeFarmStats(this.grid, col, row);
      if (stats.hasWater) {
        this.drawCornerBadge(x + ts - 12, y + 10 - lift, '×2', '#fde047', '#422006');
      }
    } else if (cell.type === 'tower') {
      const stats = computeTowerStats(this.grid, col, row, this.globalDamageMult);
      if (stats.forgeCount > 0) {
        this.drawCornerBadge(x + ts - 12, y + 10 - lift, `+${stats.forgeCount * 50}%`, '#fb923c', '#431407');
      }
      if (stats.forestCount > 0) {
        this.drawCornerBadge(x + 12, y + 10 - lift, '🎯', '#4ade80', '#052e16');
      }
    }
  }

  private drawCornerBadge(
    x: number,
    y: number,
    text: string,
    bg: string,
    fg: string
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
    const w = Math.max(18, ctx.measureText(text).width + 7);
    ctx.fillStyle = bg;
    this.roundRect(ctx, x - w / 2, y - 7, w, 14, 7);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private drawCitadelOverlay(): void {
    const ctx = this.ctx;
    const ts = this.tileSize;
    const leftX = this.boardX + CITADEL_CELLS[0].col * ts + 6;
    const barW = ts * 2 - 12;
    const barY = this.boardY + 7 * ts + ts - 10;
    const ratio = Math.max(0, this.hp / this.maxHp);

    ctx.fillStyle = 'rgba(10, 15, 28, 0.78)';
    this.roundRect(ctx, leftX, barY, barW, 7, 4);
    ctx.fill();

    ctx.fillStyle = ratio > 0.4 ? '#4ade80' : '#f87171';
    this.roundRect(ctx, leftX + 1, barY + 1, Math.max(0, (barW - 2) * ratio), 5, 3);
    ctx.fill();
  }

  private drawPaths(paths: { col: number; row: number }[][], isPreview: boolean): void {
    const ctx = this.ctx;
    const ts = this.tileSize;
    ctx.save();
    ctx.strokeStyle = isPreview ? 'rgba(253, 224, 71, 0.58)' : 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = isPreview ? 3 : 2.2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -this.time * 24;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const path of paths) {
      if (path.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < path.length; i++) {
        const px = this.boardX + (path[i].col + 0.5) * ts;
        const py = this.boardY + (path[i].row + 0.5) * ts;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPlacementPreview(preview: PlacementPreview): void {
    const ctx = this.ctx;
    const ts = this.tileSize;

    // Draw range circle for any tower inside the preview
    if (preview.valid) {
      const virtualGrid = this.grid.map((r) => r.map((c) => ({ ...c })));
      for (const c of preview.cells) {
        virtualGrid[c.row][c.col].type = c.type;
      }
      for (const c of preview.cells) {
        if (c.type === 'tower') {
          const stats = computeTowerStats(virtualGrid, c.col, c.row, this.globalDamageMult);
          this.drawRangeCircle(c.col + 0.5, c.row + 0.5, stats.range);
        }
      }
    }

    for (const c of preview.cells) {
      if (!inBounds(c.col, c.row)) continue;
      const x = this.boardX + c.col * ts;
      const y = this.boardY + c.row * ts;
      const meta = TILE_META[c.type];

      ctx.save();
      ctx.globalAlpha = preview.valid ? 0.78 : 0.45;
      ctx.fillStyle = c.valid ? meta.topColor : '#ef4444';
      this.roundRect(ctx, x + 2, y + 2, ts - 4, ts - 4, 9);
      ctx.fill();

      ctx.strokeStyle = preview.valid ? '#4dd4ac' : '#f87171';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.font = `${Math.round(ts * 0.42)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.emoji, x + ts / 2, y + ts / 2);
      ctx.restore();
    }

    // Draw live synergy preview tags right on affected tiles
    for (const tag of preview.tags) {
      const px = this.boardX + (tag.col + 0.5) * ts;
      const py = this.boardY + tag.row * ts + 8;
      ctx.save();
      ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
      const w = ctx.measureText(tag.text).width + 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      this.roundRect(ctx, px - w / 2, py - 9, w, 18, 9);
      ctx.fill();
      ctx.strokeStyle = tag.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = tag.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag.text, px, py);
      ctx.restore();
    }
  }

  private drawRangeCircle(gridX: number, gridY: number, rangeTiles: number): void {
    const ctx = this.ctx;
    const cx = this.boardX + gridX * this.tileSize;
    const cy = this.boardY + gridY * this.tileSize;
    const r = rangeTiles * this.tileSize;

    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemy(e: Enemy): void {
    const ctx = this.ctx;
    const ts = this.tileSize;
    const px = this.boardX + e.x * ts;
    const py = this.boardY + e.y * ts - Math.abs(Math.sin(e.wobble)) * 3.5;
    const r = e.radius * ts;

    // Soft ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(px, this.boardY + e.y * ts + r * 0.6, r * 0.85, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);

    const fill = e.hitFlash > 0.2 ? '#ffffff' : e.color;
    ctx.fillStyle = fill;
    ctx.strokeStyle = e.slowTimer > 0 ? '#7dd3fc' : e.rimColor;
    ctx.lineWidth = 2;

    if (e.kind === 'golem') {
      // Faceted stone cube golem
      this.roundRect(ctx, -r, -r, r * 2, r * 2, 5);
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'prism') {
      // Sleek diamond crystal
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(r * 0.95, 0);
      ctx.lineTo(0, r * 1.15);
      ctx.lineTo(-r * 0.95, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Heavy octagon colossus
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const vx = Math.cos(a) * r;
        const vy = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Cute glowing eyes (friendly geometric construct look, 0% blood)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-r * 0.36, -r * 0.16, r * 0.24, r * 0.24);
    ctx.fillRect(r * 0.12, -r * 0.16, r * 0.24, r * 0.24);

    ctx.restore();

    // HP bar above enemy
    if (e.hp < e.maxHp) {
      const bw = r * 2.1;
      const bh = 4.5;
      const bx = px - bw / 2;
      const by = py - r - 9;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(bx + 0.5, by + 0.5, Math.max(0, (bw - 1) * (e.hp / e.maxHp)), bh - 1);
    }
  }

  private drawProjectile(p: Projectile): void {
    const ctx = this.ctx;
    const px = this.boardX + p.x * this.tileSize;
    const py = this.boardY + p.y * this.tileSize;
    const rad = p.isWisp ? 5.5 : 4.5;

    ctx.save();
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, rad * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }
}

new TileBastionGame();
