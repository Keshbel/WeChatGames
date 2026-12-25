import {
  GATE_INTERVAL_SEC,
  TEMP_BASE,
  TEMP_MAX,
  TEMP_OVERDRIVE,
  TEMP_OVERHEAT,
  WALL_MARGIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { AdaptiveAudioEngine } from './audio';
import type { FeverCorridorEngine } from './engine';
import type { Enemy, GateOption } from './types';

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
      isWide: canvasW >= WORLD_WIDTH * scale + 320,
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    audio: AdaptiveAudioEngine,
    vp: ViewportTransform
  ): void {
    const beat = audio.getBeatPulse();
    const isOverdrive = engine.feverStage >= 2;
    const isOverheat = engine.feverStage === 3;
    const t = engine.elapsed;

    // 1) Deep dark-field fluorescence background
    const bgGrad = ctx.createRadialGradient(
      vp.width * 0.5,
      vp.height * 0.52,
      40,
      vp.width * 0.5,
      vp.height * 0.5,
      Math.max(vp.width, vp.height) * 0.72
    );
    if (isOverheat) {
      bgGrad.addColorStop(0, `rgba(62, 22, 16, 1)`);
      bgGrad.addColorStop(0.55, `rgba(18, 12, 22, 1)`);
      bgGrad.addColorStop(1, '#050409');
    } else if (isOverdrive) {
      bgGrad.addColorStop(0, `rgba(${Math.round(18 + beat * 24)}, ${Math.round(38 + beat * 16)}, ${Math.round(48 + beat * 14)}, 1)`);
      bgGrad.addColorStop(0.55, '#071722');
      bgGrad.addColorStop(1, '#02070c');
    } else {
      bgGrad.addColorStop(0, `rgba(8, ${Math.round(34 + beat * 10)}, ${Math.round(48 + beat * 10)}, 1)`);
      bgGrad.addColorStop(0.6, '#04121b');
      bgGrad.addColorStop(1, '#02070c');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, vp.width, vp.height);

    // 2) Out-of-focus microscope bokeh particles across entire screen
    ctx.save();
    for (const c of engine.bgCells) {
      const px = c.x * vp.width + Math.sin(t * 0.7 + c.phase) * 14;
      const py = c.y * vp.height;
      ctx.beginPath();
      ctx.arc(px, py, c.radius * (1 + beat * 0.08), 0, Math.PI * 2);
      ctx.fillStyle = isOverdrive
        ? `rgba(255, 196, 98, ${c.alpha * 0.85})`
        : `rgba(88, 228, 255, ${c.alpha})`;
      ctx.fill();
    }
    ctx.restore();

    // 3) World-space corridor render (with subtle beat pump + screen shake)
    ctx.save();
    const shakeX = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const shakeY = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const pump = isOverdrive ? 1 + beat * 0.014 : 1 + beat * 0.005;

    ctx.translate(vp.width * 0.5 + shakeX, vp.height * 0.5 + shakeY);
    ctx.scale(pump, pump);
    ctx.translate(-vp.width * 0.5, -vp.height * 0.5);
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);

    // Subtle corridor interior glow
    const laneGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, 0);
    const edgeTint = isOverheat
      ? 'rgba(255, 96, 56, 0.22)'
      : isOverdrive
      ? 'rgba(255, 196, 76, 0.16)'
      : 'rgba(56, 220, 245, 0.12)';
    laneGrad.addColorStop(0, edgeTint);
    laneGrad.addColorStop(0.22, 'rgba(0,0,0,0)');
    laneGrad.addColorStop(0.78, 'rgba(0,0,0,0)');
    laneGrad.addColorStop(1, edgeTint);
    ctx.fillStyle = laneGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Living capillary vessel walls pulsing to BPM!
    this.drawVesselWalls(ctx, t, beat, isOverdrive, isOverheat);

    // Choice gates
    for (const g of engine.gates) {
      this.drawGatePair(ctx, g.y, g.height, g.left, g.right, t, beat);
    }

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

    // Chain lightning arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const a of engine.arcs) {
      const alpha = a.life / a.maxLife;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      const midX = (a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 18;
      const midY = (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 18;
      ctx.lineTo(midX, midY);
      ctx.lineTo(a.x2, a.y2);
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();

    // Bullets (glowing bioluminescent streams)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of engine.bullets) {
      // Tapered tail
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.032, b.y - b.vy * 0.032);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.radius * 1.35;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.65;
      ctx.stroke();

      // Core orb
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.95;
      ctx.fill();
    }
    ctx.restore();

    // Enemies
    for (const e of engine.enemies) {
      this.drawEnemy(ctx, e, engine.getEnemyVisualRadius(e));
    }

    // Player immune cell + orbiting phagocytes
    this.drawPlayer(ctx, engine, t, beat);

    // Popping particles & micro-bubbles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of engine.particles) {
      ctx.globalAlpha = pt.alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      if (pt.isBubble) {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();
      } else {
        ctx.fillStyle = pt.color;
        ctx.fill();
      }
    }
    ctx.restore();

    // Floating damage / score texts
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of engine.texts) {
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.font = `900 ${ft.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    // Center Banner (Overdrive Drop / Boss Warning)
    if (engine.bannerTimer > 0) {
      ctx.save();
      const alpha = Math.min(1, engine.bannerTimer * 1.8);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(4, 16, 24, 0.72)';
      this.roundRect(ctx, 36, 124, WORLD_WIDTH - 72, 42, 12);
      ctx.fill();
      ctx.strokeStyle = engine.bannerColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.font = '900 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = engine.bannerColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(engine.bannerText, WORLD_WIDTH * 0.5, 145);
      ctx.restore();
    }

    // In-corridor Top HUD bar (Gate progress + HP + compact Temp on narrow screens)
    this.drawCorridorTopBar(ctx, engine, vp.isWide, beat);

    ctx.restore(); // end world transform

    // 4) Overdrive ignition flash / overheat vignette
    if (engine.overdriveFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 210, 100, ${engine.overdriveFlash * 0.24})`;
      ctx.fillRect(0, 0, vp.width, vp.height);
      ctx.restore();
    }
    if (isOverheat) {
      const vig = ctx.createRadialGradient(
        vp.width * 0.5,
        vp.height * 0.5,
        vp.height * 0.3,
        vp.width * 0.5,
        vp.height * 0.5,
        vp.width * 0.65
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, `rgba(255, 72, 36, ${0.18 + beat * 0.16})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, vp.width, vp.height);
    }

    // 5) Wide-screen Steam-style side telemetry panels
    if (vp.isWide) {
      this.drawSidePanels(ctx, engine, vp, beat);
    }
  }

  private drawVesselWalls(
    ctx: CanvasRenderingContext2D,
    t: number,
    beat: number,
    isOverdrive: boolean,
    isOverheat: boolean
  ): void {
    const strokeMain = isOverheat
      ? `rgba(255, 118, 72, ${0.62 + beat * 0.35})`
      : isOverdrive
      ? `rgba(255, 206, 86, ${0.55 + beat * 0.35})`
      : `rgba(82, 232, 255, ${0.42 + beat * 0.28})`;

    const fillWall = isOverheat
      ? 'rgba(120, 32, 22, 0.26)'
      : isOverdrive
      ? 'rgba(110, 74, 24, 0.2)'
      : 'rgba(28, 128, 152, 0.2)';

    const drawSide = (isRight: boolean) => {
      const baseEdge = isRight ? WORLD_WIDTH - WALL_MARGIN : WALL_MARGIN;
      const dir = isRight ? -1 : 1;

      ctx.beginPath();
      ctx.moveTo(isRight ? WORLD_WIDTH : 0, 0);
      for (let y = 0; y <= WORLD_HEIGHT; y += 26) {
        const wave =
          Math.sin(y * 0.016 - t * (isOverdrive ? 5.2 : 2.6)) * 5.5 +
          Math.sin(y * 0.042 - t * 3.1) * 2.5 +
          beat * 4.5 * dir;
        ctx.lineTo(baseEdge + wave, y);
      }
      ctx.lineTo(isRight ? WORLD_WIDTH : 0, WORLD_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = fillWall;
      ctx.fill();

      // Inner glowing membrane line
      ctx.beginPath();
      for (let y = 0; y <= WORLD_HEIGHT; y += 26) {
        const wave =
          Math.sin(y * 0.016 - t * (isOverdrive ? 5.2 : 2.6)) * 5.5 +
          Math.sin(y * 0.042 - t * 3.1) * 2.5 +
          beat * 4.5 * dir;
        if (y === 0) ctx.moveTo(baseEdge + wave, y);
        else ctx.lineTo(baseEdge + wave, y);
      }
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 3 + beat * 2;
      ctx.stroke();
    };

    drawSide(false);
    drawSide(true);
  }

  private drawGatePair(
    ctx: CanvasRenderingContext2D,
    y: number,
    h: number,
    left: GateOption,
    right: GateOption,
    t: number,
    beat: number
  ): void {
    const innerLeft = WALL_MARGIN + 8;
    const innerRight = WORLD_WIDTH - WALL_MARGIN - 8;
    const midX = WORLD_WIDTH * 0.5;
    const gap = 8;
    const halfW = midX - innerLeft - gap * 0.5;

    const drawHalf = (x: number, w: number, opt: GateOption) => {
      ctx.save();
      const top = y - h * 0.5;
      ctx.fillStyle = opt.glow;
      ctx.globalAlpha = 0.34 + beat * 0.14;
      this.roundRect(ctx, x, top, w, h, 10);
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = opt.color;
      ctx.lineWidth = 2.4 + (opt.isHot ? Math.sin(t * 10) * 0.8 : 0);
      this.roundRect(ctx, x, top, w, h, 10);
      ctx.stroke();

      // Crisp symbol + label
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(opt.symbol, x + w * 0.5, top + 22);

      ctx.fillStyle = opt.color;
      ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(opt.label, x + w * 0.5, top + 44);
      ctx.restore();
    };

    drawHalf(innerLeft, halfW, left);
    drawHalf(midX + gap * 0.5, innerRight - (midX + gap * 0.5), right);
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, r: number): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);

    const flash = e.hitFlash > 0.15;
    const col = e.freezeTimer > 0 ? '#8be8ff' : flash ? '#ffffff' : e.color;

    // Outer bioluminescent aura
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    ctx.fillStyle = e.freezeTimer > 0 ? 'rgba(139, 232, 255, 0.22)' : e.glow;
    ctx.globalAlpha = 0.32;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (e.kind === 'hex') {
      // Translucent glowing icosahedron/hexagon
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.85)' : 'rgba(229, 107, 255, 0.32)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Inner crystal core
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    } else {
      // Spiky stylized virus / Mega-Pathogen
      ctx.strokeStyle = col;
      ctx.lineWidth = e.kind === 'boss' ? 3 : 2;
      for (let i = 0; i < e.spikes; i++) {
        const a = (i * Math.PI * 2) / e.spikes;
        const spikeLen = r * (e.kind === 'boss' ? 1.32 : 1.28);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r * 0.85), Math.sin(a) * (r * 0.85));
        ctx.lineTo(Math.cos(a) * spikeLen, Math.sin(a) * spikeLen);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(Math.cos(a) * spikeLen, Math.sin(a) * spikeLen, e.kind === 'boss' ? 4 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      }

      // Translucent membrane body
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.9)' : e.glow;
      ctx.globalAlpha = flash ? 0.9 : 0.42;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = e.kind === 'boss' ? 3.2 : 2;
      ctx.stroke();

      // Nucleus
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = flash ? '#ffffff' : col;
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Boss HP arc / bar
    if (e.kind === 'boss') {
      const bw = 96;
      const bh = 7;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      this.roundRect(ctx, e.x - bw * 0.5, e.y - r - 22, bw, bh, 4);
      ctx.fill();
      ctx.fillStyle = '#ff5e9c';
      this.roundRect(ctx, e.x - bw * 0.5, e.y - r - 22, bw * ratio, bh, 4);
      ctx.fill();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: FeverCorridorEngine, t: number, beat: number): void {
    const p = engine.player;
    const isOverdrive = engine.feverStage >= 2;
    const blink = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0;
    if (blink) return;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Outer energy halo pulsing to BPM
    const haloR = p.radius * (1.85 + beat * 0.35);
    const halo = ctx.createRadialGradient(0, 0, p.radius * 0.4, 0, 0, haloR);
    if (isOverdrive) {
      halo.addColorStop(0, 'rgba(255, 224, 118, 0.65)');
      halo.addColorStop(0.55, 'rgba(255, 146, 56, 0.25)');
      halo.addColorStop(1, 'rgba(255, 146, 56, 0)');
    } else {
      halo.addColorStop(0, 'rgba(130, 248, 255, 0.55)');
      halo.addColorStop(0.6, 'rgba(56, 212, 255, 0.18)');
      halo.addColorStop(1, 'rgba(56, 212, 255, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Organic wobbling translucent cell membrane
    ctx.beginPath();
    const pts = 24;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wobble = Math.sin(a * 3 + t * 6) * 1.8 + Math.cos(a * 5 - t * 4) * 1.1;
      const rad = p.radius + wobble + beat * 1.8;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = isOverdrive ? 'rgba(255, 232, 166, 0.38)' : 'rgba(166, 246, 255, 0.34)';
    ctx.fill();
    ctx.strokeStyle = isOverdrive ? '#ffe38a' : '#b8faff';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Bright glowing nucleus
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Muzzle flash
    if (p.muzzleFlash > 0.1) {
      ctx.beginPath();
      ctx.arc(0, -p.radius * 0.9, 8 * p.muzzleFlash, 0, Math.PI * 2);
      ctx.fillStyle = isOverdrive ? '#ffe078' : '#8ef8ff';
      ctx.globalAlpha = p.muzzleFlash * 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Orbiting phagocyte helper spheres
    const orbDist = p.radius + 22;
    for (let i = 0; i < p.orbs; i++) {
      const a = p.orbAngle + (i * Math.PI * 2) / p.orbs;
      const ox = Math.cos(a) * orbDist;
      const oy = Math.sin(a) * orbDist;
      ctx.beginPath();
      ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isOverdrive ? '#ffd266' : '#6cf5ff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox, oy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCorridorTopBar(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    isWide: boolean,
    beat: number
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 15, 22, 0.72)';
    this.roundRect(ctx, 18, 12, WORLD_WIDTH - 36, isWide ? 48 : 66, 12);
    ctx.fill();
    ctx.strokeStyle = engine.feverStage >= 2 ? 'rgba(255, 198, 86, 0.55)' : 'rgba(92, 232, 255, 0.3)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Gate countdown progress bar
    const progress = 1 - Math.max(0, Math.min(1, engine.gateTimer / GATE_INTERVAL_SEC));
    const barX = 112;
    const barW = WORLD_WIDTH - 224;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    this.roundRect(ctx, barX, 23, barW, 6, 3);
    ctx.fill();
    ctx.fillStyle = engine.feverStage >= 2 ? '#ffcb52' : '#4ceeff';
    this.roundRect(ctx, barX, 23, barW * progress, 6, 3);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#b4e4ef';
    ctx.fillText(`ВОРОТА: ${Math.ceil(engine.gateTimer)}с`, WORLD_WIDTH * 0.5, 44);

    // HP hearts / shield pips (left)
    for (let i = 0; i < engine.player.maxHp; i++) {
      ctx.beginPath();
      ctx.arc(34 + i * 14, 34, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = i < engine.player.hp ? '#44f5c8' : 'rgba(255,255,255,0.14)';
      ctx.fill();
    }

    // Score (right)
    ctx.textAlign = 'right';
    ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.floor(engine.score)}`, WORLD_WIDTH - 30, 38);

    // On mobile/narrow viewports, also show Temperature + BPM inline
    if (!isWide) {
      const tempCol =
        engine.feverStage === 3 ? '#ff6947' : engine.feverStage === 2 ? '#ffd052' : '#7ef5ff';
      ctx.textAlign = 'left';
      ctx.font = `900 ${13 + beat * 1.5}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = tempCol;
      ctx.fillText(`🌡 ${engine.temp.toFixed(1)}°`, 30, 66);

      ctx.textAlign = 'right';
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9dd8e6';
      ctx.fillText(
        engine.feverStage >= 2 ? `🔥 OVERDRIVE · ${engine.getBpm()} BPM` : `♥ ${engine.getBpm()} BPM`,
        WORLD_WIDTH - 30,
        66
      );
    }
    ctx.restore();
  }

  private drawSidePanels(
    ctx: CanvasRenderingContext2D,
    engine: FeverCorridorEngine,
    vp: ViewportTransform,
    beat: number
  ): void {
    const margin = 24;
    const leftW = Math.min(230, vp.offsetX - margin * 2);
    if (leftW < 150) return;

    const lx = vp.offsetX - leftW - margin;
    const rx = vp.offsetX + WORLD_WIDTH * vp.scale + margin;
    const topY = 36;

    // LEFT PANEL: Thermometer + BPM + Active Mutations
    ctx.save();
    ctx.fillStyle = 'rgba(6, 20, 30, 0.72)';
    this.roundRect(ctx, lx, topY, leftW, 250, 16);
    ctx.fill();
    ctx.strokeStyle =
      engine.feverStage >= 2 ? `rgba(255, 196, 78, ${0.5 + beat * 0.4})` : 'rgba(84, 224, 250, 0.25)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7bb4c4';
    ctx.fillText('ТЕМПЕРАТУРА ОРГАНИЗМА', lx + 16, topY + 26);

    const tempCol =
      engine.feverStage === 3
        ? '#ff6745'
        : engine.feverStage === 2
        ? '#ffd052'
        : engine.feverStage === 1
        ? '#6cf7cc'
        : '#7ceeff';
    ctx.font = `900 ${Math.round(34 + beat * 3)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = tempCol;
    ctx.fillText(`${engine.temp.toFixed(1)}°`, lx + 16, topY + 68);

    const stageLabel =
      engine.feverStage === 3
        ? 'ПЕРЕГРЕВ · ×3 УРОН!'
        : engine.feverStage === 2
        ? 'ЦИТОКИНОВЫЙ ШТОРМ!'
        : engine.feverStage === 1
        ? 'ЖАР НАРАСТАЕТ'
        : 'НОРМА';
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = tempCol;
    ctx.fillText(stageLabel, lx + 16, topY + 90);

    // Thermometer bar with threshold markers
    const barX = lx + 16;
    const barY = topY + 106;
    const barW = leftW - 32;
    const barH = 12;
    const norm = Math.max(0, Math.min(1, (engine.temp - TEMP_BASE) / (TEMP_MAX - TEMP_BASE)));
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    this.roundRect(ctx, barX, barY, barW, barH, 6);
    ctx.fill();
    const fillGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    fillGrad.addColorStop(0, '#4beeff');
    fillGrad.addColorStop(0.55, '#59f5a8');
    fillGrad.addColorStop(0.75, '#ffb83d');
    fillGrad.addColorStop(1, '#ff4d3b');
    ctx.fillStyle = fillGrad;
    this.roundRect(ctx, barX, barY, barW * norm, barH, 6);
    ctx.fill();

    // 39.5° marker
    const dropMarkX = barX + barW * ((TEMP_OVERDRIVE - TEMP_BASE) / (TEMP_MAX - TEMP_BASE));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(dropMarkX - 1, barY - 3, 2, barH + 6);

    const overheatMarkX = barX + barW * ((TEMP_OVERHEAT - TEMP_BASE) / (TEMP_MAX - TEMP_BASE));
    ctx.fillStyle = '#ff6745';
    ctx.fillRect(overheatMarkX - 1, barY - 3, 2, barH + 6);

    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#9ac6d4';
    ctx.fillText('39.5° ДРОП', dropMarkX - 24, barY + 26);

    // Live BPM pulse indicator
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d8f8ff';
    ctx.fillText(`♥ ПУЛЬС: ${engine.getBpm()} BPM`, lx + 16, topY + 168);

    // Beat equalizer bars
    for (let i = 0; i < 10; i++) {
      const h = 6 + Math.abs(Math.sin(engine.elapsed * 8 + i * 0.7)) * (8 + beat * (engine.feverStage >= 2 ? 32 : 16));
      ctx.fillStyle = engine.feverStage >= 2 ? '#ffcb52' : '#4ceeff';
      ctx.globalAlpha = 0.45 + beat * 0.5;
      this.roundRect(ctx, lx + 16 + i * ((barW - 4) / 10), topY + 228 - h, 10, h, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Active Mutations list below
    const buffs = Array.from(engine.activeBuffs.values());
    if (buffs.length > 0) {
      const by = topY + 268;
      ctx.fillStyle = 'rgba(6, 20, 30, 0.65)';
      this.roundRect(ctx, lx, by, leftW, 38 + buffs.length * 28, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(84, 224, 250, 0.2)';
      ctx.stroke();

      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#7bb4c4';
      ctx.fillText('АКТИВНЫЕ МУТАЦИИ', lx + 16, by + 22);
      buffs.forEach((b, idx) => {
        const y = by + 48 + idx * 28;
        ctx.font = '800 12.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = b.color;
        ctx.fillText(`${b.symbol} ${b.label}`, lx + 16, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`×${b.stacks}`, lx + leftW - 16, y);
        ctx.textAlign = 'left';
      });
    }

    // RIGHT PANEL: Score / Combo / Stats
    ctx.fillStyle = 'rgba(6, 20, 30, 0.72)';
    this.roundRect(ctx, rx, topY, leftW, 210, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 224, 250, 0.25)';
    ctx.stroke();

    const drawStat = (label: string, val: string, y: number, col = '#ffffff') => {
      ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#7bb4c4';
      ctx.fillText(label, rx + 16, y);
      ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = col;
      ctx.fillText(val, rx + 16, y + 24);
    };

    drawStat('СЧЁТ', `${Math.floor(engine.score).toLocaleString('ru-RU')}`, topY + 26, '#ffffff');
    drawStat('КОМБО', `×${engine.combo}`, topY + 84, engine.combo >= 15 ? '#ffd052' : '#5ef2ff');
    drawStat('УНИЧТОЖЕНО', `${engine.kills}`, topY + 142, '#7dffb3');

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
