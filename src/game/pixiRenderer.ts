import * as PIXI from 'pixi.js';
import { ELEMENT_META, WALL_MARGIN, WORLD_HEIGHT, WORLD_WIDTH } from './config';
import type { AdaptiveAudioEngine } from './audio';
import type { FeverCorridorEngine } from './engine';
import type { EnemyKind } from './types';

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

// Converts pure #000000 black background of our studio sprites into silky-smooth RGBA alpha!
async function loadKeyedTexture(url: string, keyBlack: boolean): Promise<PIXI.Texture> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = url;
  });

  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  if (keyBlack) {
    const imgData = ctx.getImageData(0, 0, c.width, c.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const maxC = Math.max(r, g, b);
      if (maxC <= 12) {
        d[i + 3] = 0;
      } else if (maxC < 52) {
        const alpha = (maxC - 12) / 40;
        d[i + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return PIXI.Texture.from(c);
}

// Generates a crisp soft radial glow texture on the GPU for additive bloom halos
function createGlowTexture(): PIXI.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return PIXI.Texture.from(c);
}

export class PixiMicroscopeRenderer {
  public app!: PIXI.Application;
  public vp: ViewportTransform = { scale: 1, offsetX: 0, offsetY: 0, width: 1280, height: 800 };

  private worldContainer!: PIXI.Container;
  private bgTile!: PIXI.TilingSprite;
  private bgOverlay!: PIXI.Graphics;
  private telegraphGfx!: PIXI.Graphics;
  private gateLayer!: PIXI.Container;
  private enemyLayer!: PIXI.Container;
  private fxGfx!: PIXI.Graphics;
  private hazardGfx!: PIXI.Graphics;
  private playerHalo!: PIXI.Sprite;
  private playerSprite!: PIXI.Sprite;
  private playerShieldGfx!: PIXI.Graphics;
  private labelLayer!: PIXI.Container;
  private godFlashOverlay!: PIXI.Graphics;

  private textures: Record<string, PIXI.Texture> = {};
  private enemySprites: Map<number, { sprite: PIXI.Sprite; hpText: PIXI.Text }> = new Map();
  private gateViews: Map<number, { gfx: PIXI.Graphics; valText: PIXI.Text; lblText: PIXI.Text }> = new Map();
  private floatingViews: PIXI.Text[] = [];

  public async init(container: HTMLElement): Promise<void> {
    this.app = new PIXI.Application();
    await this.app.init({
      resizeTo: window,
      backgroundColor: 0x02070c,
      antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
    });
    container.prepend(this.app.canvas);
    this.app.canvas.id = 'game-canvas';

    // Load studio generated art textures + smooth black-to-alpha keying!
    const [playerTex, swarmTex, armoredTex, spitterTex, chargerTex, bossTex, bgTex] = await Promise.all([
      loadKeyedTexture('/sprites/player_cell.jpg', true),
      loadKeyedTexture('/sprites/enemy_swarm.jpg', true),
      loadKeyedTexture('/sprites/enemy_armored.jpg', true),
      loadKeyedTexture('/sprites/enemy_spitter.jpg', true),
      loadKeyedTexture('/sprites/enemy_charger.jpg', true),
      loadKeyedTexture('/sprites/enemy_boss.jpg', true),
      loadKeyedTexture('/sprites/vessel_bg.jpg', false),
    ]);

    this.textures = {
      player: playerTex,
      swarm: swarmTex,
      splitter: swarmTex,
      tank: bossTex,
      armored: armoredTex,
      spitter: spitterTex,
      charger: chargerTex,
      boss: bossTex,
      bg: bgTex,
      glow: createGlowTexture(),
    };

    // Build layered WebGL scene graph
    this.worldContainer = new PIXI.Container();
    const mask = new PIXI.Graphics();
    mask.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT).fill(0xffffff);
    this.worldContainer.addChild(mask);
    this.worldContainer.mask = mask;
    this.app.stage.addChild(this.worldContainer);

    // 1) Rich scrolling living microscopic vessel background
    this.bgTile = new PIXI.TilingSprite({
      texture: this.textures.bg,
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
    });
    this.bgTile.tileScale.set(WORLD_WIDTH / this.textures.bg.width);
    this.worldContainer.addChild(this.bgTile);

    this.bgOverlay = new PIXI.Graphics();
    this.worldContainer.addChild(this.bgOverlay);

    // 2) Telegraphs, Aim line, Breach line
    this.telegraphGfx = new PIXI.Graphics();
    this.worldContainer.addChild(this.telegraphGfx);

    // 3) Gates
    this.gateLayer = new PIXI.Container();
    this.worldContainer.addChild(this.gateLayer);

    // 4) Enemy Sprites
    this.enemyLayer = new PIXI.Container();
    this.worldContainer.addChild(this.enemyLayer);

    // 5) Player Halo + Shield Ring + Hero Cell Sprite
    this.playerHalo = new PIXI.Sprite(this.textures.glow);
    this.playerHalo.anchor.set(0.5);
    this.playerHalo.blendMode = 'add';
    this.worldContainer.addChild(this.playerHalo);

    this.playerShieldGfx = new PIXI.Graphics();
    this.worldContainer.addChild(this.playerShieldGfx);

    this.playerSprite = new PIXI.Sprite(this.textures.player);
    this.playerSprite.anchor.set(0.5);
    this.worldContainer.addChild(this.playerSprite);

    // 6) Additive GPU VFX layer (Player plasma shots, God Mode Mega-Beam, shockwaves, arcs, sparks)
    this.fxGfx = new PIXI.Graphics();
    this.fxGfx.blendMode = 'add';
    this.worldContainer.addChild(this.fxGfx);

    // 7) High-Contrast Hazard Layer (Crimson enemy bullets ALWAYS crisp on top!)
    this.hazardGfx = new PIXI.Graphics();
    this.worldContainer.addChild(this.hazardGfx);

    // 8) Crisp floating damage / status labels
    this.labelLayer = new PIXI.Container();
    this.worldContainer.addChild(this.labelLayer);

    // 9) Full-screen flash overlay
    this.godFlashOverlay = new PIXI.Graphics();
    this.app.stage.addChild(this.godFlashOverlay);

    this.resize();
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const scale = Math.min(w / WORLD_WIDTH, h / WORLD_HEIGHT);
    const offsetX = (w - WORLD_WIDTH * scale) * 0.5;
    const offsetY = (h - WORLD_HEIGHT * scale) * 0.5;
    this.vp = { scale, offsetX, offsetY, width: w, height: h };
  }

  public clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    return {
      x: (clientX - this.vp.offsetX) / this.vp.scale,
      y: (clientY - this.vp.offsetY) / this.vp.scale,
    };
  }

  public render(engine: FeverCorridorEngine, audio: AdaptiveAudioEngine): void {
    if (!this.worldContainer) return;
    const beat = audio.getBeatPulse();
    const isGod = engine.godModeTimer > 0;
    const isRiser = engine.godRiserTimer > 0;
    const t = engine.elapsed;

    // Beat camera pump + micro screen shake
    const shakeX = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const shakeY = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const pump = isGod ? 1.01 + beat * 0.024 : isRiser ? 1 + (1 - engine.godRiserTimer) * 0.035 : 1 + beat * 0.005;

    const scaledW = WORLD_WIDTH * this.vp.scale * pump;
    const scaledH = WORLD_HEIGHT * this.vp.scale * pump;
    this.worldContainer.scale.set(this.vp.scale * pump);
    this.worldContainer.position.set(
      (this.vp.width - scaledW) * 0.5 + shakeX,
      (this.vp.height - scaledH) * 0.5 + shakeY
    );

    // 1) Scroll living vessel background texture + God Mode golden-crimson color tint!
    this.bgTile.tilePosition.y += isGod ? 7.5 : 1.85;
    this.bgTile.tint = isGod ? 0xffb366 : isRiser ? 0xc09060 : 0xd8f6ff;

    this.bgOverlay.clear();
    if (isGod) {
      this.bgOverlay.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT).fill({ color: 0xff8c24, alpha: 0.07 + beat * 0.09 });
    }
    // Glowing wall impact ripples
    for (const rip of engine.ripples) {
      const rx = rip.side === 'left' ? WALL_MARGIN : WORLD_WIDTH - WALL_MARGIN;
      this.bgOverlay
        .circle(rx, rip.y, 16 + (1 - rip.strength) * 28)
        .fill({ color: rip.color, alpha: rip.strength * 0.45 });
    }

    // 2) Telegraphs + Aim Line + Breach Warning Line
    this.telegraphGfx.clear();

    // Breach line at bottom
    const breachY = WORLD_HEIGHT - 28;
    const anyClose = engine.enemies.some((e) => e.y > WORLD_HEIGHT - 200);
    this.telegraphGfx
      .moveTo(WALL_MARGIN, breachY)
      .lineTo(WORLD_WIDTH - WALL_MARGIN, breachY)
      .stroke({ color: 0xff3358, width: anyClose ? 3 : 1.5, alpha: anyClose ? 0.75 : 0.3 });

    // Charger red warning rails & Spitter laser sights
    for (const e of engine.enemies) {
      if (e.kind === 'charger' && e.telegraphTimer > 0) {
        this.telegraphGfx
          .rect(e.x - e.baseRadius, e.y, e.baseRadius * 2, WORLD_HEIGHT - e.y)
          .fill({ color: 0xff3b28, alpha: 0.16 + Math.sin(t * 40) * 0.07 });
        this.telegraphGfx
          .moveTo(e.x, e.y)
          .lineTo(e.x, WORLD_HEIGHT)
          .stroke({ color: 0xff6b42, width: 2.5, alpha: 0.85 });
      } else if (e.kind === 'spitter' && e.telegraphTimer > 0) {
        this.telegraphGfx
          .moveTo(e.x, e.y)
          .lineTo(engine.player.x, engine.player.y)
          .stroke({ color: 0xff3358, width: 1.6, alpha: 0.65 });
      }
    }

    // Aim trajectory line (bank-shot preview when Ricochet modifier is unlocked!)
    if (engine.mode === 'playing') {
      const p = engine.player;
      let ax = p.x;
      let ay = p.y - p.radius;
      let adx = Math.cos(p.aimAngle);
      let ady = Math.sin(p.aimAngle);
      const maxBounces = p.bounces > 0 ? 1 : 0;
      let rem = 420;
      let bCount = 0;
      this.telegraphGfx.moveTo(ax, ay);
      while (rem > 0) {
        let step = rem;
        let hitW = false;
        if (bCount < maxBounces) {
          if (adx < -0.001) {
            const dL = (WALL_MARGIN + 10 - ax) / adx;
            if (dL > 0 && dL < step) {
              step = dL;
              hitW = true;
            }
          } else if (adx > 0.001) {
            const dR = (WORLD_WIDTH - WALL_MARGIN - 10 - ax) / adx;
            if (dR > 0 && dR < step) {
              step = dR;
              hitW = true;
            }
          }
        }
        ax += adx * step;
        ay += ady * step;
        this.telegraphGfx.lineTo(ax, ay);
        rem -= step;
        if (hitW) {
          adx = -adx;
          bCount++;
        } else break;
      }
      this.telegraphGfx.stroke({ color: isGod ? 0xffe066 : 0x4ff7ff, width: 1.8, alpha: 0.28 });
    }

    // 3) Sync Shootable Gates
    const activeGateIds = new Set<number>();
    for (const g of engine.gates) {
      activeGateIds.add(g.id);
      let view = this.gateViews.get(g.id);
      if (!view) {
        const gfx = new PIXI.Graphics();
        const valText = new PIXI.Text({
          text: '',
          style: { fontFamily: 'Segoe UI, system-ui, sans-serif', fontSize: 21, fontWeight: '900', fill: 0xffffff },
        });
        valText.anchor.set(0.5);
        const lblText = new PIXI.Text({
          text: '',
          style: { fontFamily: 'Segoe UI, system-ui, sans-serif', fontSize: 11, fontWeight: '800', fill: 0xffffff },
        });
        lblText.anchor.set(0.5);
        this.gateLayer.addChild(gfx, valText, lblText);
        view = { gfx, valText, lblText };
        this.gateViews.set(g.id, view);
      }

      const isPos = g.value > 0;
      const colHex =
        g.kind === 'fusion'
          ? 0xb482ff
          : g.kind === 'godcharge'
          ? 0xffd052
          : g.kind === 'ricochet'
          ? 0x4ff7ff
          : isPos
          ? 0x32f5ad
          : 0xff4e6a;

      const top = g.y - g.h * 0.5;
      view.gfx.clear();
      view.gfx
        .roundRect(g.x, top, g.w, g.h, 12)
        .fill({ color: g.hitFlash > 0.2 ? 0xffffff : colHex, alpha: g.hitFlash > 0.2 ? 0.45 : 0.2 + beat * 0.06 })
        .stroke({ color: g.hitFlash > 0.2 ? 0xffffff : colHex, width: 2.5, alpha: 0.95 });

      if (g.value < g.maxValue && g.chargeProgress > 0) {
        view.gfx
          .roundRect(g.x + 6, top + g.h - 8, (g.w - 12) * g.chargeProgress, 4, 2)
          .fill({ color: 0xffffff, alpha: 0.8 });
      }

      const valStr =
        g.kind === 'fusion'
          ? g.value > 0
            ? '✦ ГОТОВО!'
            : `ЗАРЯД ${Math.abs(g.value)}`
          : g.kind === 'godcharge'
          ? `⚡ +${10 + g.value * 6}%`
          : g.value > 0
          ? `+${g.value}`
          : `${g.value}`;

      view.valText.text = valStr;
      view.valText.position.set(g.x + g.w * 0.5, top + 22);
      view.lblText.text = g.label;
      view.lblText.style.fill = colHex;
      view.lblText.position.set(g.x + g.w * 0.5, top + 45);
    }
    for (const [id, view] of this.gateViews) {
      if (!activeGateIds.has(id)) {
        this.gateLayer.removeChild(view.gfx, view.valText, view.lblText);
        view.gfx.destroy();
        view.valText.destroy();
        view.lblText.destroy();
        this.gateViews.delete(id);
      }
    }

    // 4) Sync Studio Enemy Sprites + Crisp HP Numbers!
    const activeEnemyIds = new Set<number>();
    for (const e of engine.enemies) {
      activeEnemyIds.add(e.id);
      let entry = this.enemySprites.get(e.id);
      if (!entry) {
        const tex = this.getEnemyTexture(e.kind);
        const sprite = new PIXI.Sprite(tex);
        sprite.anchor.set(0.5);
        const hpText = new PIXI.Text({
          text: '',
          style: {
            fontFamily: 'Segoe UI, system-ui, sans-serif',
            fontSize: e.kind === 'boss' ? 16 : 11.5,
            fontWeight: '900',
            fill: 0xffffff,
            stroke: { color: 0x050910, width: 3.5 },
          },
        });
        hpText.anchor.set(0.5);
        this.enemyLayer.addChild(sprite, hpText);
        entry = { sprite, hpText };
        this.enemySprites.set(e.id, entry);
      }

      const visR = engine.getEnemyVisualRadius(e);
      // Scale studio sprite generously so spikes & glow look rich and crisp!
      const targetSize = visR * (e.kind === 'boss' ? 2.8 : 2.95);
      entry.sprite.width = targetSize;
      entry.sprite.height = targetSize;
      entry.sprite.position.set(e.x, e.y);
      entry.sprite.rotation = e.kind === 'charger' ? 0 : e.rot;

      // Status / Hit Flash tint
      if (e.hitFlash > 0.2) entry.sprite.tint = 0xffffff;
      else if (e.freezeTimer > 0) entry.sprite.tint = 0x80ecff;
      else if (e.acidStacks > 0) entry.sprite.tint = 0x9bff75;
      else if (e.kind === 'splitter') entry.sprite.tint = 0xee88ff;
      else entry.sprite.tint = 0xffffff;

      // Hit flash brightness pop
      entry.sprite.alpha = e.hitFlash > 0.2 ? 1.0 : 0.96;

      entry.hpText.text = `${Math.ceil(e.hp)}`;
      entry.hpText.position.set(e.x, e.y + visR * 0.92);
    }

    for (const [id, entry] of this.enemySprites) {
      if (!activeEnemyIds.has(id)) {
        this.enemyLayer.removeChild(entry.sprite, entry.hpText);
        entry.sprite.destroy();
        entry.hpText.destroy();
        this.enemySprites.delete(id);
      }
    }

    // 5) Player Studio Cell Sprite + Diegetic Shield HP Ring!
    const p = engine.player;
    const py = p.y + p.recoil * 5;
    const blink = !isGod && p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0;

    this.playerHalo.position.set(p.x, py);
    const haloSize = p.radius * (isGod ? 8.2 + beat * 2.2 : 5.0 + beat * 0.8);
    this.playerHalo.width = haloSize;
    this.playerHalo.height = haloSize;
    this.playerHalo.tint = isGod ? 0xffcf52 : 0x4ff7ff;
    this.playerHalo.alpha = isGod ? 0.65 + beat * 0.25 : 0.42;

    this.playerSprite.visible = !blink;
    this.playerSprite.position.set(p.x, py);
    const cellSize = p.radius * (isGod ? 3.55 + beat * 0.22 : 3.25 + beat * 0.08);
    this.playerSprite.width = cellSize;
    this.playerSprite.height = cellSize;
    this.playerSprite.rotation = p.aimAngle + Math.PI / 2;
    this.playerSprite.tint = isGod ? 0xfff0a8 : 0xffffff;

    // Diegetic Emerald Shield HP Arcs right around the player!
    this.playerShieldGfx.clear();
    const segs = p.maxHp;
    const gap = 0.22;
    const span = (Math.PI * 2) / segs - gap;
    const ringR = p.radius + 17;
    for (let i = 0; i < segs; i++) {
      const start = -Math.PI / 2 + i * ((Math.PI * 2) / segs) + gap * 0.5;
      const col = isGod ? 0xffe875 : i < p.hp ? (p.hp === 1 ? 0xff4d6d : 0x38f7c4) : 0x264454;
      this.playerShieldGfx
        .arc(p.x, py, ringR, start, start + span)
        .stroke({ color: col, width: i < p.hp ? 4.5 : 2, alpha: i < p.hp ? 0.95 : 0.35, cap: 'round' });
    }

    // 6) Additive GPU FX Layer (Mega-Beam, Player Plasma Shots, DNA Gems, Shockwaves, Arcs, Sparks)
    this.fxGfx.clear();

    if (isGod) {
      const bw = 88 + beat * 28;
      this.fxGfx.rect(p.x - bw * 0.5, 0, bw, py - 14).fill({ color: 0xffb838, alpha: 0.36 });
      this.fxGfx.rect(p.x - bw * 0.22, 0, bw * 0.44, py - 14).fill({ color: 0xffffff, alpha: 0.72 });
    }

    // DNA Gems
    for (const g of engine.gems) {
      this.fxGfx
        .poly([g.x, g.y - 6, g.x + 4.5, g.y, g.x, g.y + 6, g.x - 4.5, g.y])
        .fill({ color: g.color, alpha: 0.95 });
    }

    // Player Shots (strictly COOL luminous colors — clean plasma bolts/orbs!)
    for (const b of engine.shots) {
      const col = b.isGodShot ? 0xffe673 : ELEMENT_META[b.element].hex;
      if (b.trail.length >= 2) {
        const tail = b.trail[0];
        this.fxGfx
          .moveTo(tail.x, tail.y)
          .lineTo(b.x, b.y)
          .stroke({ color: col, width: b.radius * 1.4, alpha: 0.65, cap: 'round' });
      }
      this.fxGfx.circle(b.x, b.y, b.radius * 1.55).fill({ color: col, alpha: 0.42 });
      this.fxGfx.circle(b.x, b.y, b.radius * 0.85).fill({ color: 0xffffff, alpha: 0.98 });
    }

    // Shockwaves
    for (const sw of engine.shockwaves) {
      this.fxGfx.circle(sw.x, sw.y, sw.radius).stroke({ color: sw.color, width: sw.lineWidth, alpha: sw.alpha * 0.8 });
    }

    // Lightning Arcs
    for (const a of engine.arcs) {
      this.fxGfx
        .moveTo(a.x1, a.y1)
        .lineTo((a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 18, (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 18)
        .lineTo(a.x2, a.y2)
        .stroke({ color: a.color, width: 3.2, alpha: a.life / a.maxLife });
    }

    // Particles
    for (const pt of engine.particles) {
      if (pt.isSpark) {
        this.fxGfx
          .moveTo(pt.x, pt.y)
          .lineTo(pt.x - pt.vx * 0.025, pt.y - pt.vy * 0.025)
          .stroke({ color: pt.color, width: pt.radius, alpha: pt.alpha, cap: 'round' });
      } else {
        this.fxGfx.circle(pt.x, pt.y, pt.radius).stroke({ color: pt.color, width: 1.6, alpha: pt.alpha });
      }
    }

    // 7) HIGH-CONTRAST CRIMSON ENEMY HAZARD BULLETS (Dark backing + Sharp Red 4-point Star!)
    this.hazardGfx.clear();
    for (const eb of engine.enemyBullets) {
      this.hazardGfx
        .circle(eb.x, eb.y, eb.radius * 1.45)
        .fill({ color: 0x120006, alpha: 0.88 })
        .stroke({ color: 0xff1e42, width: 2.2 });

      const pts: number[] = [];
      for (let i = 0; i < 8; i++) {
        const a = t * 7 + (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? eb.radius * 1.4 : eb.radius * 0.55;
        pts.push(eb.x + Math.cos(a) * rad, eb.y + Math.sin(a) * rad);
      }
      this.hazardGfx.poly(pts).fill({ color: 0xff2448, alpha: 1 });
      this.hazardGfx.circle(eb.x, eb.y, eb.radius * 0.4).fill({ color: 0xffffff, alpha: 1 });
    }

    // 8) Floating Damage / Pickup Texts (pooled PIXI.Text)
    while (this.floatingViews.length < engine.texts.length) {
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: 'Segoe UI, system-ui, sans-serif',
          fontSize: 13,
          fontWeight: '900',
          fill: 0xffffff,
          stroke: { color: 0x040910, width: 3 },
        },
      });
      txt.anchor.set(0.5);
      this.labelLayer.addChild(txt);
      this.floatingViews.push(txt);
    }
    for (let i = 0; i < this.floatingViews.length; i++) {
      const v = this.floatingViews[i];
      if (i < engine.texts.length) {
        const ft = engine.texts[i];
        v.visible = true;
        v.text = ft.text;
        v.position.set(ft.x, ft.y);
        v.style.fill = ft.color;
        v.style.fontSize = ft.size;
        v.alpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
      } else {
        v.visible = false;
      }
    }

    // 9) God Mode Flash
    this.godFlashOverlay.clear();
    if (engine.godFlash > 0) {
      this.godFlashOverlay
        .rect(0, 0, this.vp.width, this.vp.height)
        .fill({ color: 0xffe078, alpha: engine.godFlash * 0.3 });
    }
  }

  private getEnemyTexture(kind: EnemyKind): PIXI.Texture {
    return this.textures[kind] || this.textures.swarm;
  }
}
