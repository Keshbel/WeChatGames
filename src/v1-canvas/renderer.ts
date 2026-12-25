import { ELEMENT_META, WALL_MARGIN, WORLD_HEIGHT, WORLD_WIDTH } from './config';
import type { AdaptiveAudioEngine } from './audio';
import type { FeverCorridorEngine } from './engine';
import type { Enemy, RicochetBall, ShootableGate } from './types';

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  isWide: boolean;
}

export class MicroscopeRenderer {
  public computeViewport(canvasW: number, canvasH: number): ViewportTransform {
    const scaleY = canvasH / WORLD_HEIGHT;
    const scaleX = canvasW / WORLD_WIDTH;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (canvasW - WORLD_WIDTH * scale) * 0.5;
    const offsetY = (canvasH - WORLD_HEIGHT * scale) * 0.5;
    return {
      scale,
      offsetX,
      offsetY,
      width: canvasW,
      height: canvasH,
      isWide: canvasW >= WORLD_WIDTH * scale + 330,
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    audio: AdaptiveAudioEngine,
    vp: ViewportTransform
  ): void {
    const beat = audio.getBeatPulse();
    const isGod = engine.godModeTimer > 0;
    const isRiser = engine.godRiserTimer > 0;
    const t = engine.elapsed;

    // 1) Dramatic backdrop — transforms completely during GOD MODE!
    const bgGrad = ctx.createRadialGradient(
      vp.width * 0.5,
      vp.height * 0.52,
      30,
      vp.width * 0.5,
      vp.height * 0.5,
      Math.max(vp.width, vp.height) * 0.74
    );
    if (isGod) {
      bgGrad.addColorStop(0, `rgba(${Math.round(62 + beat * 40)}, ${Math.round(28 + beat * 24)}, ${Math.round(14 + beat * 16)}, 1)`);
      bgGrad.addColorStop(0.5, '#190b22');
      bgGrad.addColorStop(1, '#05020a');
    } else if (isRiser) {
      bgGrad.addColorStop(0, '#2a220c');
      bgGrad.addColorStop(0.6, '#0a0b14');
      bgGrad.addColorStop(1, '#020206');
    } else {
      bgGrad.addColorStop(0, `rgba(9, ${Math.round(36 + beat * 12)}, ${Math.round(54 + beat * 12)}, 1)`);
      bgGrad.addColorStop(0.6, '#04121c');
      bgGrad.addColorStop(1, '#02070c');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, vp.width, vp.height);

    // 2) Parallax microscopic bokeh cells
    ctx.save();
    for (const c of engine.bgCells) {
      const px = c.x * vp.width + Math.sin(t * 0.8 + c.phase) * 16;
      const py = c.y * vp.height;
      ctx.beginPath();
      ctx.arc(px, py, c.radius * (1 + beat * 0.14), 0, Math.PI * 2);
      ctx.fillStyle = isGod
        ? `rgba(255, 206, 86, ${c.alpha * 1.1})`
        : `rgba(82, 232, 255, ${c.alpha})`;
      ctx.fill();
    }
    ctx.restore();

    // 3) Corridor World Transform
    ctx.save();
    const shakeX = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const shakeY = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const pump = isGod ? 1.015 + beat * 0.025 : isRiser ? 1 + (1 - engine.godRiserTimer) * 0.04 : 1 + beat * 0.006;

    ctx.translate(vp.width * 0.5 + shakeX, vp.height * 0.5 + shakeY);
    ctx.scale(pump, pump);
    ctx.translate(-vp.width * 0.5, -vp.height * 0.5);
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);

    // Bio-grid speed lines (hyperspace velocity during God Mode!)
    this.drawBioGrid(ctx, t, beat, isGod);

    // Elastic vessel walls
    this.drawElasticWalls(ctx, engine, t, beat, isGod);

    // Danger Telegraph Rails for Charging Enemies & Aimed Spitters!
    for (const e of engine.enemies) {
      if (e.kind === 'charger' && e.telegraphTimer > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 76, 46, ${0.14 + Math.sin(t * 45) * 0.08})`;
        ctx.fillRect(e.x - e.baseRadius, e.y, e.baseRadius * 2, WORLD_HEIGHT - e.y);
        ctx.strokeStyle = '#ff6b42';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x, WORLD_HEIGHT);
        ctx.stroke();
        ctx.restore();
      } else if (e.kind === 'spitter' && e.telegraphTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.5)';
        ctx.setLineDash([4, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(engine.player.x, engine.player.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // GOD MODE CONTINUOUS MEGA-BEAM!
    if (isGod) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beamW = 76 + beat * 26;
      const g = ctx.createLinearGradient(engine.player.x - beamW * 0.5, 0, engine.player.x + beamW * 0.5, 0);
      g.addColorStop(0, 'rgba(255, 160, 40, 0)');
      g.addColorStop(0.25, 'rgba(255, 198, 72, 0.45)');
      g.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
      g.addColorStop(0.75, 'rgba(255, 198, 72, 0.45)');
      g.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(engine.player.x - beamW * 0.5, 0, beamW, engine.player.y - 10);
      ctx.restore();
    }

    // Bank-shot Aim Laser Trajectory
    if (engine.mode === 'playing') {
      this.drawAimTrajectory(ctx, engine, isGod);
    }

    // Shootable Gates
    for (const g of engine.gates) {
      this.drawShootableGate(ctx, g, beat);
    }

    // DNA Gems
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const gem of engine.gems) {
      ctx.save();
      ctx.translate(gem.x, gem.y);
      ctx.rotate(t * 4 + gem.x * 0.05);
      ctx.fillStyle = gem.color;
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.lineTo(4.2, 0);
      ctx.lineTo(0, 5.5);
      ctx.lineTo(-4.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Shockwaves
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of engine.shockwaves) {
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.lineWidth = sw.lineWidth;
      ctx.stroke();
    }
    ctx.restore();

    // Lightning Arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const a of engine.arcs) {
      const alpha = a.life / a.maxLife;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo((a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 20, (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 20);
      ctx.lineTo(a.x2, a.y2);
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.restore();

    // Enemies
    for (const e of engine.enemies) {
      this.drawEnemy(ctx, e, engine.getEnemyVisualRadius(e));
    }

    // Dodgeable Crimson Enemy Projectiles (bright white core + glowing red ring!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const eb of engine.enemyBullets) {
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 46, 86, 0.38)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius, 0, Math.PI * 2);
      ctx.fillStyle = eb.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();

    // Ricocheting Balls + Ribbon Trails
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of engine.balls) {
      this.drawRicochetBall(ctx, b);
    }
    ctx.restore();

    // Player Immune Cell
    this.drawPlayer(ctx, engine, t, beat, isGod);

    // Particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of engine.particles) {
      ctx.globalAlpha = pt.alpha;
      if (pt.isSpark) {
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.025, pt.y - pt.vy * 0.025);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = pt.radius;
        ctx.lineCap = 'round';
        ctx.stroke();
      } else if (pt.isBubble) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
      }
    }
    ctx.restore();

    // Floating Texts
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of engine.texts) {
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
      ctx.font = `900 ${ft.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    // Danger Membrane Breach Line
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 76, 108, 0.3)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(WALL_MARGIN + 8, WORLD_HEIGHT - 24);
    ctx.lineTo(WORLD_WIDTH - WALL_MARGIN - 8, WORLD_HEIGHT - 24);
    ctx.stroke();
    ctx.restore();

    // Center Banner (with subtitle for Drop Track Name!)
    if (engine.bannerTimer > 0 && engine.mode === 'playing') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.8);
      ctx.fillStyle = 'rgba(5, 14, 24, 0.86)';
      this.roundRect(ctx, 22, 100, WORLD_WIDTH - 44, engine.bannerSub ? 58 : 42, 13);
      ctx.fill();
      ctx.strokeStyle = engine.bannerColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 15.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = engine.bannerColor;
      ctx.fillText(engine.bannerText, WORLD_WIDTH * 0.5, engine.bannerSub ? 120 : 121);
      if (engine.bannerSub) {
        ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#e3f9ff';
        ctx.fillText(engine.bannerSub, WORLD_WIDTH * 0.5, 142);
      }
      ctx.restore();
    }

    if (engine.mode === 'playing') {
      this.drawTopHud(ctx, engine, vp.isWide, beat);
    }

    ctx.restore(); // end world transform

    // 4) God Mode Drop Flash & Golden/Crimson Beat Vignette
    if (engine.godFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 224, 118, ${engine.godFlash * 0.34})`;
      ctx.fillRect(0, 0, vp.width, vp.height);
      ctx.restore();
    }
    if (isGod) {
      const vig = ctx.createRadialGradient(
        vp.width * 0.5,
        vp.height * 0.5,
        vp.height * 0.28,
        vp.width * 0.5,
        vp.height * 0.5,
        vp.width * 0.65
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, `rgba(255, 168, 42, ${0.14 + beat * 0.16})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, vp.width, vp.height);
    }

    if (vp.isWide && engine.mode === 'playing') {
      this.drawSidePanels(ctx, engine, vp, beat);
    }
  }

  private drawBioGrid(ctx: CanvasRenderingContext2D, t: number, beat: number, isGod: boolean): void {
    ctx.save();
    const scroll = (t * (isGod ? 240 : 52)) % 44;
    ctx.strokeStyle = isGod
      ? `rgba(255, 206, 86, ${0.1 + beat * 0.12})`
      : `rgba(76, 224, 255, ${0.045 + beat * 0.03})`;
    ctx.lineWidth = isGod ? 1.4 : 1;
    for (let y = scroll; y < WORLD_HEIGHT; y += 44) {
      ctx.beginPath();
      ctx.moveTo(WALL_MARGIN, y);
      ctx.lineTo(WORLD_WIDTH - WALL_MARGIN, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawElasticWalls(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    t: number,
    beat: number,
    isGod: boolean
  ): void {
    const strokeMain = isGod
      ? `rgba(255, 206, 82, ${0.7 + beat * 0.3})`
      : `rgba(88, 236, 255, ${0.48 + beat * 0.3})`;
    const fillWall = isGod ? 'rgba(130, 74, 20, 0.28)' : 'rgba(22, 118, 146, 0.22)';

    const drawSide = (side: 'left' | 'right') => {
      const isRight = side === 'right';
      const baseEdge = isRight ? WORLD_WIDTH - WALL_MARGIN : WALL_MARGIN;
      const dir = isRight ? -1 : 1;

      const sampleX = (y: number) => {
        let offset =
          Math.sin(y * 0.015 - t * (isGod ? 7.5 : 2.8)) * 4.5 +
          Math.sin(y * 0.04 - t * 3.4) * 2.0 +
          beat * (isGod ? 6.5 : 4.0) * dir;
        for (const rip of engine.ripples) {
          if (rip.side !== side) continue;
          const dy = y - rip.y;
          offset += -dir * rip.strength * 14 * Math.exp(-(dy * dy) / 2200);
        }
        return baseEdge + offset;
      };

      ctx.beginPath();
      ctx.moveTo(isRight ? WORLD_WIDTH : 0, 0);
      for (let y = 0; y <= WORLD_HEIGHT; y += 18) ctx.lineTo(sampleX(y), y);
      ctx.lineTo(isRight ? WORLD_WIDTH : 0, WORLD_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = fillWall;
      ctx.fill();

      ctx.beginPath();
      for (let y = 0; y <= WORLD_HEIGHT; y += 18) {
        const px = sampleX(y);
        if (y === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 3.2 + beat * 2.5;
      ctx.stroke();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const rip of engine.ripples) {
        if (rip.side !== side) continue;
        ctx.beginPath();
        ctx.arc(sampleX(rip.y), rip.y, 12 + (1 - rip.strength) * 20, 0, Math.PI * 2);
        ctx.fillStyle = rip.color;
        ctx.globalAlpha = rip.strength * 0.55;
        ctx.fill();
      }
      ctx.restore();
    };

    drawSide('left');
    drawSide('right');
  }

  private drawAimTrajectory(ctx: CanvasRenderingContext2D, engine: FeverCorridorEngine, isGod: boolean): void {
    const p = engine.player;
    const leftW = WALL_MARGIN + 10;
    const rightW = WORLD_WIDTH - WALL_MARGIN - 10;
    let x = p.x;
    let y = p.y - p.radius * 0.5;
    let dx = Math.cos(p.aimAngle);
    let dy = Math.sin(p.aimAngle);

    ctx.save();
    ctx.strokeStyle = isGod ? 'rgba(255, 220, 102, 0.42)' : 'rgba(120, 249, 255, 0.32)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);

    let remaining = 390;
    let bounces = 0;
    while (remaining > 0 && bounces < 2) {
      let step = remaining;
      let hitWall = false;
      if (dx < -0.001) {
        const distL = (leftW - x) / dx;
        if (distL > 0 && distL < step) {
          step = distL;
          hitWall = true;
        }
      } else if (dx > 0.001) {
        const distR = (rightW - x) / dx;
        if (distR > 0 && distR < step) {
          step = distR;
          hitWall = true;
        }
      }
      x += dx * step;
      y += dy * step;
      ctx.lineTo(x, y);
      remaining -= step;
      if (hitWall) {
        dx = -dx;
        bounces += 1;
      } else {
        break;
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawShootableGate(ctx: CanvasRenderingContext2D, g: ShootableGate, beat: number): void {
    ctx.save();
    const top = g.y - g.h * 0.5;
    const isPositive = g.value > 0;
    const isFusion = g.kind === 'fusion';
    const isGodGate = g.kind === 'godcharge';
    const baseCol = isFusion
      ? '#ff66f5'
      : isGodGate
      ? '#ffd052'
      : isPositive
      ? '#32f5ad'
      : '#ff4e6a';

    ctx.fillStyle = g.hitFlash > 0.2 ? 'rgba(255,255,255,0.45)' : baseCol;
    ctx.globalAlpha = g.hitFlash > 0.2 ? 0.55 : 0.22 + beat * 0.08;
    this.roundRect(ctx, g.x, top, g.w, g.h, 11);
    ctx.fill();

    if (g.value < g.maxValue && g.chargeProgress > 0) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#ffffff';
      this.roundRect(ctx, g.x + 3, top + g.h - 7, (g.w - 6) * g.chargeProgress, 4, 2);
      ctx.fill();
    }

    ctx.globalAlpha = 0.96;
    ctx.strokeStyle = g.hitFlash > 0.2 ? '#ffffff' : baseCol;
    ctx.lineWidth = 2.4;
    this.roundRect(ctx, g.x, top, g.w, g.h, 11);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const valStr = isFusion
      ? g.value > 0
        ? '✦ ГОТОВО!'
        : `ЗАРЯД ${Math.abs(g.value)}`
      : isGodGate
      ? `⚡ +${6 + g.value * 4}%`
      : g.value > 0
      ? `+${g.value}`
      : `${g.value}`;

    ctx.font = '900 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(valStr, g.x + g.w * 0.5, top + 22);

    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = baseCol;
    ctx.fillText(g.label, g.x + g.w * 0.5, top + 44);
    ctx.restore();
  }

  private drawRicochetBall(ctx: CanvasRenderingContext2D, b: RicochetBall): void {
    const meta = ELEMENT_META[b.element];
    if (b.trail.length >= 2) {
      for (let i = 1; i < b.trail.length; i++) {
        const prev = b.trail[i - 1];
        const curr = b.trail[i];
        const frac = i / b.trail.length;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = b.returning ? '#6cf7ff' : b.isGodBall ? '#ffd166' : meta.color;
        ctx.globalAlpha = frac * (b.returning ? 0.35 : 0.78);
        ctx.lineWidth = b.radius * 1.55 * frac;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    ctx.globalAlpha = b.returning ? 0.45 : 0.92;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * (b.isGodBall || meta.isFusion ? 1.8 : 1.35), 0, Math.PI * 2);
    ctx.fillStyle = b.isGodBall ? 'rgba(255, 206, 86, 0.85)' : meta.glow;
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, r: number): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);

    const flash = e.hitFlash > 0.15;
    const col = e.freezeTimer > 0 ? '#8eeaff' : e.burnTimer > 0 ? '#ff9442' : flash ? '#ffffff' : e.color;

    ctx.beginPath();
    ctx.arc(0, 0, r * 1.24, 0, Math.PI * 2);
    ctx.fillStyle = e.glow;
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (e.kind === 'charger') {
      // Sharp downward-pointing spear-charger!
      ctx.rotate(-e.rot); // point straight down
      ctx.beginPath();
      ctx.moveTo(0, r * 1.35);
      ctx.lineTo(r * 0.95, -r * 0.85);
      ctx.lineTo(0, -r * 0.45);
      ctx.lineTo(-r * 0.95, -r * 0.85);
      ctx.closePath();
      ctx.fillStyle = flash || e.telegraphTimer > 0 ? 'rgba(255,255,255,0.88)' : 'rgba(255, 122, 41, 0.48)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (e.kind === 'spitter') {
      // Menacing tri-bladed crimson sniper virus!
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const rad = i % 2 === 0 ? r * 1.25 : r * 0.55;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(255, 59, 92, 0.42)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0f3';
      ctx.fill();
    } else if (e.kind === 'armored') {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.85)' : 'rgba(255, 150, 84, 0.34)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    } else if (e.kind === 'splitter') {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 1.15 : r * 0.62;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.85)' : 'rgba(221, 99, 255, 0.34)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = col;
      ctx.lineWidth = e.kind === 'boss' ? 3.2 : 1.8;
      for (let i = 0; i < e.spikes; i++) {
        const a = (i * Math.PI * 2) / e.spikes;
        const sl = r * (e.kind === 'boss' ? 1.32 : 1.25);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r * 0.85), Math.sin(a) * (r * 0.85));
        ctx.lineTo(Math.cos(a) * sl, Math.sin(a) * sl);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(Math.cos(a) * sl, Math.sin(a) * sl, e.kind === 'boss' ? 4 : 2, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.9)' : e.glow;
      ctx.globalAlpha = flash ? 0.9 : 0.42;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = e.kind === 'boss' ? 3.4 : 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = flash ? '#ffffff' : col;
      ctx.fill();
    }

    if (e.acidStacks > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
      ctx.strokeStyle = '#9bff52';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    }

    ctx.restore();

    // Crisp numeric HP inside enemy (BALL x PIT / Virus War readability!)
    if (e.kind !== 'boss' && e.hp > 0) {
      ctx.save();
      ctx.font = `900 ${e.baseRadius >= 18 ? 11.5 : 9.5}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#07121a';
      ctx.fillText(`${Math.ceil(e.hp)}`, e.x + 1, e.y + 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(e.hp)}`, e.x, e.y);
      ctx.restore();
    }

    if (e.kind === 'boss') {
      const bw = 114;
      const bh = 8;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      this.roundRect(ctx, e.x - bw * 0.5, e.y - r - 18, bw, bh, 3);
      ctx.fill();
      ctx.fillStyle = '#ff3b8e';
      this.roundRect(ctx, e.x - bw * 0.5, e.y - r - 18, bw * ratio, bh, 3);
      ctx.fill();
      ctx.save();
      ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(e.hp)}`, e.x, e.y);
      ctx.restore();
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    t: number,
    beat: number,
    isGod: boolean
  ): void {
    const p = engine.player;
    if (!isGod && p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0) return;

    ctx.save();
    ctx.translate(p.x, p.y + p.recoil * 4.5);

    const haloR = p.radius * (isGod ? 2.8 + beat * 0.65 : 1.9 + beat * 0.35);
    const halo = ctx.createRadialGradient(0, 0, p.radius * 0.3, 0, 0, haloR);
    if (isGod) {
      halo.addColorStop(0, 'rgba(255, 240, 150, 0.88)');
      halo.addColorStop(0.5, 'rgba(255, 148, 42, 0.4)');
      halo.addColorStop(1, 'rgba(255, 148, 42, 0)');
    } else {
      halo.addColorStop(0, 'rgba(120, 248, 255, 0.62)');
      halo.addColorStop(0.6, 'rgba(56, 212, 255, 0.2)');
      halo.addColorStop(1, 'rgba(56, 212, 255, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    const pts = 28;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const w = Math.sin(a * 3 + t * 6.5) * 1.9 + Math.cos(a * 5 - t * 4.5) * 1.2;
      const rad = p.radius + w + beat * (isGod ? 4 : 2);
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = isGod ? 'rgba(255, 236, 150, 0.55)' : 'rgba(155, 246, 255, 0.36)';
    ctx.fill();
    ctx.strokeStyle = isGod ? '#fff0a0' : '#b8faff';
    ctx.lineWidth = isGod ? 3.4 : 2.6;
    ctx.stroke();

    ctx.rotate(p.aimAngle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -p.radius * 1.2);
    ctx.lineTo(7, -p.radius * 0.45);
    ctx.lineTo(-7, -p.radius * 0.45);
    ctx.closePath();
    ctx.fillStyle = isGod ? '#ffe678' : '#78f9ff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, engine: FeverCorridorEngine, isWide: boolean, beat: number): void {
    const isGod = engine.godModeTimer > 0;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 15, 24, 0.8)';
    this.roundRect(ctx, 16, 10, WORLD_WIDTH - 32, isWide ? 48 : 68, 12);
    ctx.fill();
    ctx.strokeStyle = isGod ? 'rgba(255, 206, 86, 0.72)' : 'rgba(92, 232, 255, 0.32)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    for (let i = 0; i < engine.player.maxHp; i++) {
      ctx.beginPath();
      ctx.arc(32 + i * 13, 34, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = i < engine.player.hp ? '#3df5c4' : 'rgba(255,255,255,0.14)';
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isGod ? '#ffe066' : '#b4e8f5';
    ctx.fillText(
      isGod ? `★ РЕЖИМ БОГА: ${engine.godModeTimer.toFixed(1)}с ★` : `ВОЛНА ${engine.wave} · ОРДА: ${engine.enemies.length}`,
      WORLD_WIDTH * 0.5,
      38
    );

    ctx.textAlign = 'right';
    ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#6cf8ff';
    ctx.fillText(`🧬 ${engine.runDna}`, WORLD_WIDTH - 28, 38);

    if (!isWide) {
      ctx.textAlign = 'left';
      ctx.font = `900 ${12.5 + beat * 1.2}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = isGod ? '#ffd166' : '#7ef5ff';
      ctx.fillText(
        isGod ? `♪ ${engine.getSnapshot().dropTrackName}` : `⚡ РЕЖИМ БОГА: ${Math.round(engine.godCharge)}%`,
        28,
        66
      );
      ctx.textAlign = 'right';
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9dd8e6';
      ctx.fillText(`♥ ${engine.getSnapshot().bpm} BPM`, WORLD_WIDTH - 28, 66);
    }
    ctx.restore();
  }

  private drawSidePanels(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    vp: ViewportTransform,
    beat: number
  ): void {
    const margin = 22;
    const panelW = Math.min(246, vp.offsetX - margin * 2);
    if (panelW < 160) return;

    const lx = vp.offsetX - panelW - margin;
    const rx = vp.offsetX + WORLD_WIDTH * vp.scale + margin;
    const topY = 30;
    const isGod = engine.godModeTimer > 0;
    const snap = engine.getSnapshot();

    ctx.save();
    // LEFT: GOD MODE GAUGE + ACTIVE DROP TRACK + EQUALIZER
    ctx.fillStyle = 'rgba(5, 18, 28, 0.8)';
    this.roundRect(ctx, lx, topY, panelW, 250, 16);
    ctx.fill();
    ctx.strokeStyle = isGod ? `rgba(255, 206, 80, ${0.65 + beat * 0.35})` : 'rgba(84, 224, 250, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7bb4c4';
    ctx.fillText(isGod ? 'АКТИВНЫЙ ДРОП-ТРЕК' : 'ЗАРЯД РЕЖИМА БОГА', lx + 16, topY + 24);

    ctx.font = `900 ${Math.round((isGod ? 24 : 34) + beat * 3)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = isGod ? '#ffe066' : engine.godCharge >= 80 ? '#ffab42' : '#78f9ff';
    ctx.fillText(isGod ? `${engine.godModeTimer.toFixed(1)}с` : `${Math.round(engine.godCharge)}%`, lx + 16, topY + 66);

    ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isGod ? '#ffd166' : '#96d5e6';
    ctx.fillText(
      isGod ? `♪ ${snap.dropTrackName}` : engine.godCharge >= 80 ? '[SPACE] МОЖНО ВРУБИТЬ!' : 'Убивай / уворачивайся (GRAZE)',
      lx + 16,
      topY + 90
    );

    // Charge / Timer bar
    const bx = lx + 16;
    const by = topY + 106;
    const bw = panelW - 32;
    const ratio = isGod ? Math.min(1, engine.godModeTimer / 11.5) : engine.godCharge / 100;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    this.roundRect(ctx, bx, by, bw, 12, 6);
    ctx.fill();
    const fg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    fg.addColorStop(0, isGod ? '#ff6a38' : '#4beeff');
    fg.addColorStop(1, isGod ? '#ffe873' : '#ffba42');
    ctx.fillStyle = fg;
    this.roundRect(ctx, bx, by, bw * ratio, 12, 6);
    ctx.fill();

    ctx.font = '800 12.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d8f8ff';
    ctx.fillText(`♥ ${snap.bpm} BPM`, lx + 16, topY + 150);

    for (let i = 0; i < 10; i++) {
      const h = 6 + Math.abs(Math.sin(engine.elapsed * 10 + i * 0.7)) * (8 + beat * (isGod ? 40 : 18));
      ctx.fillStyle = isGod ? '#ffd25a' : '#4ceeff';
      ctx.globalAlpha = 0.45 + beat * 0.55;
      this.roundRect(ctx, bx + i * ((bw - 4) / 10), topY + 228 - h, 10, h, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Elements & Fusions
    const allEls = [...engine.player.fusedElements, ...engine.player.unlockedElements];
    const ey = topY + 266;
    ctx.fillStyle = 'rgba(5, 18, 28, 0.72)';
    this.roundRect(ctx, lx, ey, panelW, 42 + allEls.length * 26, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 224, 250, 0.22)';
    ctx.stroke();
    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7bb4c4';
    ctx.fillText('АРСЕНАЛ ШАРОВ И СИНТЕЗ', lx + 16, ey + 24);
    allEls.forEach((el, idx) => {
      const meta = ELEMENT_META[el];
      ctx.font = meta.isFusion ? '900 12.5px "Segoe UI", system-ui, sans-serif' : '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = meta.color;
      ctx.fillText(`${meta.short}  ${meta.name}`, lx + 16, ey + 48 + idx * 26);
    });

    // RIGHT PANEL
    ctx.fillStyle = 'rgba(5, 18, 28, 0.8)';
    this.roundRect(ctx, rx, topY, panelW, 276, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 224, 250, 0.26)';
    ctx.stroke();

    const drawStat = (label: string, val: string, y: number, col = '#ffffff') => {
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#7bb4c4';
      ctx.fillText(label, rx + 16, y);
      ctx.font = '900 21px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = col;
      ctx.fillText(val, rx + 16, y + 23);
    };

    drawStat('СЧЁТ', Math.floor(engine.score).toLocaleString('ru-RU'), topY + 24, '#ffffff');
    drawStat('ДНК ЗА ЗАБЕГ', `🧬 +${engine.runDna}`, topY + 80, '#6cf8ff');
    drawStat('КОМБО', `×${engine.combo}`, topY + 136, engine.combo >= 25 ? '#ffd052' : '#5ef2ff');
    drawStat('НА ЭКРАНЕ', `${engine.enemies.length} врагов · ${engine.balls.length} шаров`, topY + 192, '#ff8aa0');

    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffb38a';
    ctx.fillText('Осторожно: стрелки и рывки!', rx + 16, topY + 256);

    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}
