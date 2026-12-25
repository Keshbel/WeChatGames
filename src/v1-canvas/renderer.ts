import { ELEMENT_META, WALL_MARGIN, WORLD_HEIGHT, WORLD_WIDTH } from '../game/config';
import type { AdaptiveAudioEngine } from '../game/audio';
import type { FeverCorridorEngine } from '../game/engine';
import type { Enemy, Projectile, ShootableGate } from '../game/types';

export interface CanvasViewport {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

// Preserved pure 2D Canvas renderer (before PixiJS migration) for side-by-side comparison
export class Archived2DCanvasRenderer {
  public computeViewport(canvasW: number, canvasH: number): CanvasViewport {
    const scale = Math.min(canvasW / WORLD_WIDTH, canvasH / WORLD_HEIGHT);
    return {
      scale,
      offsetX: (canvasW - WORLD_WIDTH * scale) * 0.5,
      offsetY: (canvasH - WORLD_HEIGHT * scale) * 0.5,
      width: canvasW,
      height: canvasH,
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    audio: AdaptiveAudioEngine,
    vp: CanvasViewport
  ): void {
    const beat = audio.getBeatPulse();
    const isGod = engine.godModeTimer > 0;
    const t = engine.elapsed;

    ctx.fillStyle = isGod ? '#080310' : '#02070c';
    ctx.fillRect(0, 0, vp.width, vp.height);

    ctx.save();
    const sx = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const sy = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    ctx.translate(vp.offsetX + sx, vp.offsetY + sy);
    ctx.scale(vp.scale, vp.scale);

    // Cylindrical interior shading
    const cyl = ctx.createLinearGradient(0, 0, WORLD_WIDTH, 0);
    cyl.addColorStop(0, '#04121d');
    cyl.addColorStop(0.5, isGod ? '#341622' : '#0b2c40');
    cyl.addColorStop(1, '#04121d');
    ctx.fillStyle = cyl;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Living vessel walls
    for (const side of ['left', 'right'] as const) {
      const isR = side === 'right';
      const base = isR ? WORLD_WIDTH - WALL_MARGIN : WALL_MARGIN;
      const dir = isR ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(isR ? WORLD_WIDTH : 0, 0);
      for (let y = 0; y <= WORLD_HEIGHT; y += 22) {
        ctx.lineTo(base + Math.sin(y * 0.015 - t * 3) * 5 + beat * 4 * dir, y);
      }
      ctx.lineTo(isR ? WORLD_WIDTH : 0, WORLD_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = isGod ? '#2a121b' : '#092738';
      ctx.fill();
      ctx.strokeStyle = isGod ? '#ffd052' : '#52eaff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Mega-beam
    if (isGod) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 206, 86, 0.45)';
      ctx.fillRect(engine.player.x - 45, 0, 90, engine.player.y);
      ctx.restore();
    }

    // Gates
    for (const g of engine.gates) this.drawGate(ctx, g);

    // Enemies
    for (const e of engine.enemies) this.drawEnemy(ctx, e, engine.getEnemyVisualRadius(e));

    // Player shots
    for (const b of engine.shots) this.drawShot(ctx, b);

    // Player cell + diegetic shield ring
    this.drawPlayer(ctx, engine, t, isGod);

    // Crimson spiky enemy bullets
    for (const eb of engine.enemyBullets) {
      ctx.save();
      ctx.translate(eb.x, eb.y);
      ctx.rotate(t * 7);
      ctx.beginPath();
      ctx.arc(0, 0, eb.radius * 1.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(18,0,6,0.85)';
      ctx.fill();
      ctx.strokeStyle = '#ff1e42';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? eb.radius * 1.35 : eb.radius * 0.55;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = '#ff264b';
      ctx.fill();
      ctx.restore();
    }

    // Compact top HUD
    ctx.fillStyle = 'rgba(4,15,24,0.8)';
    ctx.fillRect(20, 12, WORLD_WIDTH - 40, 44);
    ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#38f7c4';
    ctx.textAlign = 'left';
    ctx.fillText(`ЩИТ ${'♥'.repeat(engine.player.hp)}`, 34, 40);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(`2D CANVAS АРХИВ · СЧЁТ: ${Math.floor(engine.score)}`, WORLD_WIDTH * 0.5, 40);
    ctx.fillStyle = '#6cf8ff';
    ctx.textAlign = 'right';
    ctx.fillText(`🧬 ${engine.runDna}`, WORLD_WIDTH - 34, 40);

    ctx.restore();
  }

  private drawGate(ctx: CanvasRenderingContext2D, g: ShootableGate): void {
    const col = g.value > 0 ? '#32f5ad' : '#ff4e6a';
    ctx.save();
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(g.x, g.y - g.h * 0.5, g.w, g.h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(g.x, g.y - g.h * 0.5, g.w, g.h);
    ctx.textAlign = 'center';
    ctx.font = '900 18px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${g.value > 0 ? `+${g.value}` : g.value} ${g.label}`, g.x + g.w * 0.5, g.y + 6);
    ctx.restore();
  }

  private drawShot(ctx: CanvasRenderingContext2D, b: Projectile): void {
    const col = b.isGodShot ? '#ffe673' : ELEMENT_META[b.element].color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, r: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.fillStyle = e.hitFlash > 0.2 ? '#ffffff' : e.color;
    ctx.globalAlpha = 0.65;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.font = '900 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.ceil(e.hp)}`, e.x, e.y);
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: FeverCorridorEngine, t: number, isGod: boolean): void {
    const p = engine.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    const span = (Math.PI * 2) / p.maxHp - 0.22;
    for (let i = 0; i < p.maxHp; i++) {
      const st = -Math.PI / 2 + i * ((Math.PI * 2) / p.maxHp) + 0.11;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 11, st, st + span);
      ctx.strokeStyle = i < p.hp ? '#38f7c4' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + Math.sin(t * 6) * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = isGod ? 'rgba(255,224,118,0.6)' : 'rgba(79,247,255,0.45)';
    ctx.fill();
    ctx.strokeStyle = '#d2fcff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }
}
