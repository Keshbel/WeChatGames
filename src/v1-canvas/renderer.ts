import { ELEMENT_META, WALL_MARGIN, WORLD_HEIGHT, WORLD_WIDTH } from './config';
import type { AdaptiveAudioEngine } from '../game/audio';
import type { PrePixi2DEngine } from './engine';
import type { Enemy, RicochetBall, ShootableGate } from './types';

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  isWide: boolean;
}

export class FullPrePixi2DRenderer {
  public computeViewport(canvasW: number, canvasH: number): ViewportTransform {
    const scale = Math.min(canvasW / WORLD_WIDTH, canvasH / WORLD_HEIGHT);
    const offsetX = (canvasW - WORLD_WIDTH * scale) * 0.5;
    const offsetY = (canvasH - WORLD_HEIGHT * scale) * 0.5;
    return { scale, offsetX, offsetY, width: canvasW, height: canvasH, isWide: canvasW >= WORLD_WIDTH * scale + 310 };
  }

  public render(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, audio: AdaptiveAudioEngine, vp: ViewportTransform): void {
    const beat = audio.getBeatPulse();
    const isGod = engine.godModeTimer > 0;
    const isRiser = engine.godRiserTimer > 0;
    const t = engine.elapsed;

    ctx.fillStyle = isGod ? '#080310' : '#02070c';
    ctx.fillRect(0, 0, vp.width, vp.height);

    ctx.save();
    for (const c of engine.bgCells) {
      ctx.beginPath();
      ctx.arc(c.x * vp.width + Math.sin(t * 0.7 + c.phase) * 18, c.y * vp.height, c.radius * (1 + beat * 0.1), 0, Math.PI * 2);
      ctx.fillStyle = isGod ? `rgba(255, 198, 86, ${c.alpha * 0.7})` : `rgba(52, 180, 215, ${c.alpha * 0.65})`;
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    const shakeX = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const shakeY = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const pump = isGod ? 1.012 + beat * 0.02 : isRiser ? 1 + (1 - engine.godRiserTimer) * 0.035 : 1 + beat * 0.004;

    ctx.translate(vp.width * 0.5 + shakeX, vp.height * 0.5 + shakeY);
    ctx.scale(pump, pump);
    ctx.translate(-vp.width * 0.5, -vp.height * 0.5);
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);

    this.drawVesselInterior(ctx, t, beat, isGod, isRiser);
    this.drawElasticWalls(ctx, engine, t, beat, isGod);

    for (const e of engine.enemies) {
      if (e.kind === 'charger' && e.telegraphTimer > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 58, 36, ${0.18 + Math.sin(t * 45) * 0.08})`;
        ctx.fillRect(e.x - e.baseRadius, e.y, e.baseRadius * 2, WORLD_HEIGHT - e.y);
        ctx.strokeStyle = '#ff5738';
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x, WORLD_HEIGHT);
        ctx.stroke();
        ctx.restore();
      } else if (e.kind === 'spitter' && e.telegraphTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 42, 76, 0.65)';
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(engine.player.x, engine.player.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (isGod) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beamW = 86 + beat * 26;
      const g = ctx.createLinearGradient(engine.player.x - beamW * 0.5, 0, engine.player.x + beamW * 0.5, 0);
      g.addColorStop(0, 'rgba(255, 160, 40, 0)');
      g.addColorStop(0.25, 'rgba(255, 206, 78, 0.42)');
      g.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
      g.addColorStop(0.75, 'rgba(255, 206, 78, 0.42)');
      g.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(engine.player.x - beamW * 0.5, 0, beamW, engine.player.y - 12);
      ctx.restore();
    }

    if (engine.mode === 'playing') this.drawAimTrajectory(ctx, engine, isGod);
    this.drawBreachLine(ctx, engine, t);

    for (const g of engine.gates) this.drawShootableGate(ctx, g, beat);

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
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of engine.shockwaves) {
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.alpha * 0.75);
      ctx.lineWidth = sw.lineWidth;
      ctx.stroke();
    }
    for (const a of engine.arcs) {
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo((a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 18, (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 18);
      ctx.lineTo(a.x2, a.y2);
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = a.life / a.maxLife;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();

    for (const e of engine.enemies) this.drawEnemy(ctx, e, engine.getEnemyVisualRadius(e));
    for (const b of engine.balls) this.drawRicochetBall(ctx, b);
    this.drawPlayer(ctx, engine, t, beat, isGod);
    for (const eb of engine.enemyBullets) this.drawEnemyHazardBullet(ctx, eb.x, eb.y, eb.radius, t);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of engine.particles) {
      ctx.globalAlpha = pt.alpha * 0.85;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of engine.texts) {
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
      ctx.font = `900 ${ft.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#040a10';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    if (engine.bannerTimer > 0 && engine.mode === 'playing') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.8);
      ctx.fillStyle = 'rgba(4, 12, 22, 0.88)';
      this.roundRect(ctx, 84, 88, WORLD_WIDTH - 168, engine.bannerSub ? 56 : 40, 13);
      ctx.fill();
      ctx.strokeStyle = engine.bannerColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 15.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = engine.bannerColor;
      ctx.fillText(engine.bannerText, WORLD_WIDTH * 0.5, engine.bannerSub ? 107 : 108);
      if (engine.bannerSub) {
        ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#e3f9ff';
        ctx.fillText(engine.bannerSub, WORLD_WIDTH * 0.5, 128);
      }
      ctx.restore();
    }

    if (engine.mode === 'playing') this.drawTopHud(ctx, engine, vp.isWide, beat);
    ctx.restore();

    if (engine.godFlash > 0) {
      ctx.fillStyle = `rgba(255, 224, 118, ${engine.godFlash * 0.3})`;
      ctx.fillRect(0, 0, vp.width, vp.height);
    }
    if (vp.isWide && engine.mode === 'playing') this.drawSidePanels(ctx, engine, vp, beat);
  }

  private drawVesselInterior(ctx: CanvasRenderingContext2D, t: number, beat: number, isGod: boolean, isRiser: boolean): void {
    const cyl = ctx.createLinearGradient(0, 0, WORLD_WIDTH, 0);
    if (isGod) {
      cyl.addColorStop(0, '#1c0b1e');
      cyl.addColorStop(0.5, `rgba(${Math.round(52 + beat * 24)}, 22, 34, 1)`);
      cyl.addColorStop(1, '#1c0b1e');
    } else if (isRiser) {
      cyl.addColorStop(0, '#090912');
      cyl.addColorStop(0.5, '#1e1910');
      cyl.addColorStop(1, '#090912');
    } else {
      cyl.addColorStop(0, '#04121d');
      cyl.addColorStop(0.5, `rgba(11, ${Math.round(44 + beat * 8)}, ${Math.round(64 + beat * 10)}, 1)`);
      cyl.addColorStop(1, '#04121d');
    }
    ctx.fillStyle = cyl;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.save();
    const speed = isGod ? 340 : 95;
    for (let i = 0; i < 14; i++) {
      const fx = WALL_MARGIN + 35 + ((i * 89) % (WORLD_WIDTH - WALL_MARGIN * 2 - 70));
      const fy = ((t * speed * (0.7 + (i % 3) * 0.25) + i * 137) % (WORLD_HEIGHT + 160)) - 80;
      const len = isGod ? 110 : 62;
      const grad = ctx.createLinearGradient(fx, fy - len, fx, fy);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, isGod ? 'rgba(255, 206, 92, 0.14)' : 'rgba(84, 215, 245, 0.1)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2 + (i % 2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy - len);
      ctx.lineTo(fx + Math.sin(t * 2 + i) * 6, fy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawElasticWalls(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, t: number, beat: number, isGod: boolean): void {
    const strokeMain = isGod ? `rgba(255, 210, 92, ${0.75 + beat * 0.25})` : `rgba(82, 234, 255, ${0.58 + beat * 0.28})`;
    const outerTissue = isGod ? '#2a121b' : '#092738';
    const innerMembrane = isGod ? 'rgba(180, 102, 28, 0.34)' : 'rgba(28, 148, 178, 0.32)';

    const drawSide = (side: 'left' | 'right') => {
      const isRight = side === 'right';
      const baseEdge = isRight ? WORLD_WIDTH - WALL_MARGIN : WALL_MARGIN;
      const dir = isRight ? -1 : 1;
      const sampleX = (y: number) => {
        let off = Math.sin(y * 0.014 - t * (isGod ? 7.5 : 2.6)) * 5.0 + Math.sin(y * 0.036 - t * 3.2) * 2.2 + beat * 3.5 * dir;
        for (const rip of engine.ripples) {
          if (rip.side !== side) continue;
          const dy = y - rip.y;
          off += -dir * rip.strength * 15 * Math.exp(-(dy * dy) / 2200);
        }
        return baseEdge + off;
      };

      ctx.beginPath();
      ctx.moveTo(isRight ? WORLD_WIDTH : 0, 0);
      for (let y = 0; y <= WORLD_HEIGHT; y += 18) ctx.lineTo(sampleX(y), y);
      ctx.lineTo(isRight ? WORLD_WIDTH : 0, WORLD_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = outerTissue;
      ctx.fill();

      ctx.beginPath();
      for (let y = 0; y <= WORLD_HEIGHT; y += 18) {
        const px = sampleX(y);
        if (y === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      for (let y = WORLD_HEIGHT; y >= 0; y -= 18) ctx.lineTo(sampleX(y) - dir * 16, y);
      ctx.closePath();
      ctx.fillStyle = innerMembrane;
      ctx.fill();

      const scroll = (t * (isGod ? 180 : 48)) % 92;
      for (let y = scroll - 92; y < WORLD_HEIGHT + 40; y += 92) {
        const cx = sampleX(y) - dir * 20;
        ctx.beginPath();
        ctx.ellipse(cx, y, 6, 13, 0, 0, Math.PI * 2);
        ctx.fillStyle = isGod ? 'rgba(255, 198, 92, 0.25)' : 'rgba(92, 232, 255, 0.22)';
        ctx.fill();
        ctx.strokeStyle = isGod ? 'rgba(255, 210, 120, 0.35)' : 'rgba(130, 245, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.beginPath();
      for (let y = 0; y <= WORLD_HEIGHT; y += 18) {
        const px = sampleX(y);
        if (y === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 3.5 + beat * 2;
      ctx.stroke();
    };
    drawSide('left');
    drawSide('right');
  }

  private drawBreachLine(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, t: number): void {
    const y = WORLD_HEIGHT - 28;
    const anyClose = engine.enemies.some((e) => e.y > WORLD_HEIGHT - 190);
    const pulse = anyClose ? 0.55 + Math.sin(t * 16) * 0.3 : 0.28;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 58, 92, ${pulse})`;
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = anyClose ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.moveTo(WALL_MARGIN + 8, y);
    ctx.lineTo(WORLD_WIDTH - WALL_MARGIN - 8, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255, 118, 138, ${anyClose ? 0.9 : 0.42})`;
    ctx.fillText('⚠ ЛИНИЯ ПРОРЫВА — НЕ ПРОПУСКАЙ ВИРУСЫ НИЖЕ ⚠', WORLD_WIDTH * 0.5, y + 14);
    ctx.restore();
  }

  private drawAimTrajectory(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, isGod: boolean): void {
    const p = engine.player;
    const leftW = WALL_MARGIN + 10;
    const rightW = WORLD_WIDTH - WALL_MARGIN - 10;
    let x = p.x;
    let y = p.y - p.radius * 0.5;
    let dx = Math.cos(p.aimAngle);
    let dy = Math.sin(p.aimAngle);
    ctx.save();
    ctx.strokeStyle = isGod ? 'rgba(255, 224, 110, 0.42)' : 'rgba(92, 245, 255, 0.34)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    let rem = 440;
    let b = 0;
    while (rem > 0 && b < 2) {
      let step = rem;
      let hit = false;
      if (dx < -0.001) {
        const dL = (leftW - x) / dx;
        if (dL > 0 && dL < step) { step = dL; hit = true; }
      } else if (dx > 0.001) {
        const dR = (rightW - x) / dx;
        if (dR > 0 && dR < step) { step = dR; hit = true; }
      }
      x += dx * step;
      y += dy * step;
      ctx.lineTo(x, y);
      rem -= step;
      if (hit) { dx = -dx; b++; } else break;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawShootableGate(ctx: CanvasRenderingContext2D, g: ShootableGate, beat: number): void {
    ctx.save();
    const top = g.y - g.h * 0.5;
    const baseCol = g.kind === 'fusion' ? '#c084ff' : g.kind === 'godcharge' ? '#ffd052' : g.value > 0 ? '#32f5ad' : '#ff4e6a';
    ctx.fillStyle = g.hitFlash > 0.2 ? 'rgba(255,255,255,0.42)' : baseCol;
    ctx.globalAlpha = g.hitFlash > 0.2 ? 0.5 : 0.18 + beat * 0.06;
    this.roundRect(ctx, g.x, top, g.w, g.h, 11);
    ctx.fill();
    if (g.value < g.maxValue && g.chargeProgress > 0) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#ffffff';
      this.roundRect(ctx, g.x + 4, top + g.h - 7, (g.w - 8) * g.chargeProgress, 4, 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.96;
    ctx.strokeStyle = g.hitFlash > 0.2 ? '#ffffff' : baseCol;
    ctx.lineWidth = 2.4;
    this.roundRect(ctx, g.x, top, g.w, g.h, 11);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const valStr = g.kind === 'fusion' ? (g.value > 0 ? '✦ ГОТОВО!' : `ЗАРЯД ${Math.abs(g.value)}`) : g.kind === 'godcharge' ? `⚡ +${6 + g.value * 4}%` : g.value > 0 ? `+${g.value}` : `${g.value}`;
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
    ctx.save();
    if (b.trail.length >= 2) {
      for (let i = 1; i < b.trail.length; i++) {
        const prev = b.trail[i - 1];
        const curr = b.trail[i];
        const frac = i / b.trail.length;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = b.returning ? '#46e5ff' : b.isGodBall ? '#ffe46b' : meta.color;
        ctx.globalAlpha = frac * (b.returning ? 0.28 : 0.6);
        ctx.lineWidth = b.radius * 1.35 * frac;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    ctx.globalAlpha = b.returning ? 0.5 : 0.96;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = b.isGodBall ? '#ffe875' : meta.color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemyHazardBullet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 7);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 0, 6, 0.85)';
    ctx.fill();
    ctx.strokeStyle = '#ff1e42';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 1.35 : r * 0.55;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = '#ff264b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = '#fff5f7';
    ctx.fill();
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, r: number): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);
    const flash = e.hitFlash > 0.15;
    const col = flash ? '#ffffff' : e.color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 6, 14, 0.72)';
    ctx.fill();

    if (e.kind === 'charger') {
      ctx.rotate(-e.rot);
      ctx.beginPath();
      ctx.moveTo(0, r * 1.38);
      ctx.lineTo(r * 0.96, -r * 0.85);
      ctx.lineTo(0, -r * 0.42);
      ctx.lineTo(-r * 0.96, -r * 0.85);
      ctx.closePath();
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(255, 112, 36, 0.55)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    } else if (e.kind === 'armored') {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(235, 131, 66, 0.45)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (e.kind === 'splitter' || e.kind === 'spitter') {
      const pts = e.kind === 'spitter' ? 6 : 10;
      ctx.beginPath();
      for (let i = 0; i < pts; i++) {
        const a = (i * Math.PI * 2) / pts;
        const rad = i % 2 === 0 ? r * 1.2 : r * 0.6;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? '#ffffff' : e.glow;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      for (let i = 0; i < e.spikes; i++) {
        const a = (i * Math.PI * 2) / e.spikes;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r * 0.85), Math.sin(a) * (r * 0.85));
        ctx.lineTo(Math.cos(a) * (r * 1.24), Math.sin(a) * (r * 1.24));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = flash ? '#ffffff' : e.glow;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.restore();

    if (e.hp > 0) {
      ctx.save();
      ctx.font = `900 ${e.baseRadius >= 18 ? 11.5 : 10}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#04080e';
      ctx.fillText(`${Math.ceil(e.hp)}`, e.x + 1, e.y + 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(e.hp)}`, e.x, e.y);
      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, t: number, beat: number, isGod: boolean): void {
    const p = engine.player;
    ctx.save();
    ctx.translate(p.x, p.y + p.recoil * 4.5);

    const segSpan = (Math.PI * 2) / p.maxHp - 0.22;
    for (let i = 0; i < p.maxHp; i++) {
      const start = -Math.PI / 2 + i * ((Math.PI * 2) / p.maxHp) + 0.11;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 11, start, start + segSpan);
      ctx.strokeStyle = isGod ? '#ffe875' : i < p.hp ? (p.hp === 1 ? '#ff4d6d' : '#38f7c4') : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = i < p.hp ? 4.2 : 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const rad = p.radius + Math.sin(a * 3 + t * 6.5) * 1.8 + beat * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = isGod ? 'rgba(255, 236, 150, 0.55)' : 'rgba(92, 242, 255, 0.38)';
    ctx.fill();
    ctx.strokeStyle = isGod ? '#fff0a0' : '#d2fcff';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, _isWide: boolean, _beat: number): void {
    const isGod = engine.godModeTimer > 0;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 15, 24, 0.84)';
    this.roundRect(ctx, 20, 10, WORLD_WIDTH - 40, 50, 12);
    ctx.fill();
    ctx.strokeStyle = isGod ? 'rgba(255, 206, 86, 0.72)' : 'rgba(92, 232, 255, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = engine.player.hp <= 1 ? '#ff4d6d' : '#40f7c4';
    ctx.fillText(`ЩИТ ${'♥'.repeat(engine.player.hp)}${'♡'.repeat(Math.max(0, engine.player.maxHp - engine.player.hp))}`, 34, 40);

    ctx.textAlign = 'center';
    ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isGod ? '#ffe066' : '#c6f1fc';
    ctx.fillText(isGod ? `★ РЕЖИМ БОГА: ${engine.godModeTimer.toFixed(1)}с ★` : `ВОЛНА ${engine.wave} · ВРАГОВ: ${engine.enemies.length}`, WORLD_WIDTH * 0.5, 40);

    ctx.textAlign = 'right';
    ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#6cf8ff';
    ctx.fillText(`🧬 ${engine.runDna}`, WORLD_WIDTH - 34, 40);
    ctx.restore();
  }

  private drawSidePanels(ctx: CanvasRenderingContext2D, engine: PrePixi2DEngine, vp: ViewportTransform, beat: number): void {
    const margin = 18;
    const panelW = Math.min(230, vp.offsetX - margin * 2);
    if (panelW < 145) return;
    const lx = vp.offsetX - panelW - margin;
    const rx = vp.offsetX + WORLD_WIDTH * vp.scale + margin;
    const topY = 26;
    const isGod = engine.godModeTimer > 0;
    const snap = engine.getSnapshot();

    ctx.save();
    ctx.fillStyle = 'rgba(5, 18, 28, 0.82)';
    this.roundRect(ctx, lx, topY, panelW, 244, 16);
    ctx.fill();
    ctx.strokeStyle = isGod ? 'rgba(255, 206, 80, 0.85)' : 'rgba(84, 224, 250, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7bb4c4';
    ctx.fillText(isGod ? 'АКТИВНЫЙ ДРОП-ТРЕК' : 'ЗАРЯД РЕЖИМА БОГА', lx + 14, topY + 24);
    ctx.font = `900 ${Math.round((isGod ? 24 : 32) + beat * 3)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = isGod ? '#ffe066' : '#78f9ff';
    ctx.fillText(isGod ? `${engine.godModeTimer.toFixed(1)}с` : `${Math.round(engine.godCharge)}%`, lx + 14, topY + 62);
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isGod ? '#ffd166' : '#96d5e6';
    ctx.fillText(isGod ? `♪ ${snap.dropTrackName}` : 'Набери 100% для ДРОПА', lx + 14, topY + 86);

    const bx = lx + 14;
    const bw = panelW - 28;
    const ratio = isGod ? Math.min(1, engine.godModeTimer / 11.5) : engine.godCharge / 100;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    this.roundRect(ctx, bx, topY + 102, bw, 11, 5);
    ctx.fill();
    ctx.fillStyle = isGod ? '#ffe873' : '#4beeff';
    this.roundRect(ctx, bx, topY + 102, bw * ratio, 11, 5);
    ctx.fill();

    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d8f8ff';
    ctx.fillText(`♥ ${snap.bpm} BPM`, lx + 14, topY + 146);

    const ly = topY + 260;
    ctx.fillStyle = 'rgba(5, 18, 28, 0.76)';
    this.roundRect(ctx, lx, ly, panelW, 96, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 224, 250, 0.22)';
    ctx.stroke();
    ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7bb4c4';
    ctx.fillText('КАК ЧИТАТЬ БОЙ', lx + 14, ly + 22);
    ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#4ff7ff';
    ctx.fillText('● Голубые/зелёные — ТВОИ шары', lx + 14, ly + 46);
    ctx.fillStyle = '#ff3358';
    ctx.fillText('✦ Красные звёзды — ОПАСНОСТЬ', lx + 14, ly + 68);
    ctx.fillStyle = '#38f7c4';
    ctx.fillText('◔ Кольцо вокруг клетки — ТВОЁ HP', lx + 14, ly + 86);

    ctx.fillStyle = 'rgba(5, 18, 28, 0.82)';
    this.roundRect(ctx, rx, topY, panelW, 240, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 224, 250, 0.26)';
    ctx.stroke();
    const drawStat = (label: string, val: string, y: number, col = '#ffffff') => {
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#7bb4c4';
      ctx.fillText(label, rx + 14, y);
      ctx.font = '900 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = col;
      ctx.fillText(val, rx + 14, y + 22);
    };
    drawStat('СЧЁТ', Math.floor(engine.score).toLocaleString('ru-RU'), topY + 24, '#ffffff');
    drawStat('ДНК ЗА ЗАБЕГ', `🧬 +${engine.runDna}`, topY + 78, '#6cf8ff');
    drawStat('КОМБО', `×${engine.combo}`, topY + 132, engine.combo >= 25 ? '#ffd052' : '#5ef2ff');
    drawStat('ШАРОВ В ПОЛЁТЕ', `${engine.balls.length}`, topY + 186, '#4ff7ff');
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
