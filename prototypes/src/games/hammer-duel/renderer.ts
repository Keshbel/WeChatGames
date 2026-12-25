import type {
  ArenaBounds,
  DebrisPiece,
  DustMote,
  FloatingText,
  Flyer,
  GemId,
  LightningArc,
  Shockwave,
  SmokePuff,
  Spark,
  StonePillar,
  WallGear,
  WeaponInstance,
} from './types';

export interface RenderContextState {
  time: number;
  bounds: ArenaBounds;
  player: Flyer;
  enemies: Flyer[];
  gears: WallGear[];
  pillars: StonePillar[];
  sparks: Spark[];
  smoke: SmokePuff[];
  shockwaves: Shockwave[];
  texts: FloatingText[];
  debris: DebrisPiece[];
  arcs: LightningArc[];
  dust: DustMote[];
  gems: Record<GemId, number>;
  pointer: { x: number; y: number; active: boolean };
  shakeX: number;
  shakeY: number;
  clashFlashAlpha: number;
}

const SHADOW_OX = 14;
const SHADOW_OY = 20;

export function renderArena(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { bounds, time, player, enemies, gears, pillars } = state;
  const w = bounds.width;
  const h = bounds.height;

  ctx.save();
  ctx.translate(state.shakeX, state.shakeY);

  // 1. Warm dusty canyon sky gradient (sepia -> ochre -> rust -> sandstone haze)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#2d1a10');
  skyGrad.addColorStop(0.28, '#5a341c');
  skyGrad.addColorStop(0.62, '#9a5f2f');
  skyGrad.addColorStop(0.88, '#c58746');
  skyGrad.addColorStop(1, '#7a4b25');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-20, -20, w + 40, h + 40);

  // Subtle sun glow upper-left
  const sunGlow = ctx.createRadialGradient(w * 0.22, h * 0.14, 20, w * 0.22, h * 0.14, Math.max(w, h) * 0.65);
  sunGlow.addColorStop(0, 'rgba(255, 224, 152, 0.34)');
  sunGlow.addColorStop(0.35, 'rgba(235, 162, 78, 0.14)');
  sunGlow.addColorStop(1, 'rgba(120, 62, 24, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Parallax offset from player position
  const pxNorm = (player.x - w * 0.5) / Math.max(1, w);
  const pyNorm = (player.y - h * 0.5) / Math.max(1, h);

  // 2. Parallax background stone arches & hanging arena chains
  drawBackgroundArchitecture(ctx, w, h, pxNorm, pyNorm, time);

  // 3. Warm angled sunbeams cutting through dust
  drawSunbeams(ctx, w, h, time);

  // 4. Drifting dust motes (back layer)
  drawDustMotes(ctx, state.dust, time);

  // 5. Stone arena walls, cornice & floor
  drawStoneArenaFrame(ctx, bounds);

  // 6. Spinning iron wall-gears embedded in left/right walls
  for (const gear of gears) {
    drawWallGear(ctx, gear);
  }

  // 7. Soft drop shadows for pillars, flyers & weapons
  for (const pillar of pillars) {
    drawPillarShadow(ctx, pillar);
  }
  drawFlyerAndWeaponsShadow(ctx, player);
  for (const enemy of enemies) {
    drawFlyerAndWeaponsShadow(ctx, enemy);
  }

  // 8. Solid stone pillars
  for (const pillar of pillars) {
    drawStonePillar(ctx, pillar);
  }

  // 9. Smoke puffs behind flyers
  drawSmoke(ctx, state.smoke);

  // 10. Shockwaves
  drawShockwaves(ctx, state.shockwaves);

  // 11. Weapon motion trails
  for (const wp of player.weapons) {
    drawWeaponTrail(ctx, wp, true);
  }
  for (const enemy of enemies) {
    for (const wp of enemy.weapons) {
      drawWeaponTrail(ctx, wp, false);
    }
  }

  // 12. Weapons & chains (enemies first, then player)
  for (const enemy of enemies) {
    for (const wp of enemy.weapons) {
      drawWeapon(ctx, enemy, wp, state.gems, false, time);
    }
  }
  for (const wp of player.weapons) {
    drawWeapon(ctx, player, wp, state.gems, true, time);
  }

  // 13. Flyers (enemies then player)
  for (const enemy of enemies) {
    drawFlyer(ctx, enemy, time);
  }
  drawFlyer(ctx, player, time);

  // 14. Crash debris, sparks, lightning arcs
  drawDebris(ctx, state.debris);
  drawLightningArcs(ctx, state.arcs);
  drawSparks(ctx, state.sparks);

  // 15. Diegetic enemy HP arcs
  for (const enemy of enemies) {
    if (!enemy.dying) {
      drawEnemyHealthBar(ctx, enemy);
    }
  }

  // 16. Floating combat callouts
  drawFloatingTexts(ctx, state.texts);

  // 17. Custom brass reticle
  if (state.pointer.active) {
    drawReticle(ctx, state.pointer.x, state.pointer.y, time);
  }

  // 18. Subtle warm clash flash vignette
  if (state.clashFlashAlpha > 0.01) {
    ctx.fillStyle = `rgba(255, 240, 195, ${state.clashFlashAlpha * 0.24})`;
    ctx.fillRect(-20, -20, w + 40, h + 40);
  }

  ctx.restore();
}

function drawBackgroundArchitecture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxNorm: number,
  pyNorm: number,
  time: number
): void {
  // Distant canyon ridge silhouettes
  ctx.save();
  ctx.translate(-pxNorm * 14, -pyNorm * 8);
  ctx.fillStyle = 'rgba(56, 30, 15, 0.42)';
  ctx.beginPath();
  ctx.moveTo(-40, h);
  ctx.lineTo(-40, h * 0.62);
  ctx.lineTo(w * 0.18, h * 0.52);
  ctx.lineTo(w * 0.34, h * 0.61);
  ctx.lineTo(w * 0.55, h * 0.48);
  ctx.lineTo(w * 0.78, h * 0.58);
  ctx.lineTo(w + 40, h * 0.49);
  ctx.lineTo(w + 40, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Midground giant sandstone colosseum arches
  ctx.save();
  ctx.translate(-pxNorm * 28, -pyNorm * 14);
  const archCount = Math.max(3, Math.round(w / 320));
  const span = (w + 160) / archCount;
  ctx.fillStyle = 'rgba(66, 37, 19, 0.48)';
  ctx.strokeStyle = 'rgba(196, 138, 76, 0.12)';
  ctx.lineWidth = 2;

  for (let i = 0; i < archCount; i++) {
    const cx = -80 + span * (i + 0.5);
    const pillarW = Math.min(54, span * 0.22);
    const archTop = h * 0.22;
    const archR = (span - pillarW) * 0.5;

    // Pillar column
    ctx.fillRect(cx - span * 0.5, archTop, pillarW, h - archTop);
    // Arch spandrel
    ctx.beginPath();
    ctx.moveTo(cx - span * 0.5, 0);
    ctx.lineTo(cx + span * 0.5, 0);
    ctx.lineTo(cx + span * 0.5, archTop + archR);
    ctx.arc(cx, archTop + archR, archR, 0, Math.PI, true);
    ctx.lineTo(cx - span * 0.5, archTop + archR);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Hanging rusted iron arena chains in background
  ctx.save();
  ctx.translate(-pxNorm * 40, -pyNorm * 18);
  const chainXs = [0.16, 0.37, 0.66, 0.85];
  for (let i = 0; i < chainXs.length; i++) {
    const bx = w * chainXs[i];
    const sway = Math.sin(time * (0.7 + i * 0.17) + i * 2.1) * 10;
    const len = h * (0.42 + (i % 2) * 0.16);
    const links = 14;
    ctx.strokeStyle = 'rgba(38, 22, 14, 0.48)';
    ctx.lineWidth = 3.2;
    for (let k = 0; k < links; k++) {
      const t0 = k / links;
      const t1 = (k + 0.72) / links;
      const x0 = bx + sway * t0 * t0;
      const y0 = t0 * len;
      const x1 = bx + sway * t1 * t1;
      const y1 = t1 * len;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    // Iron ring at bottom of hanging chain
    const endX = bx + sway;
    ctx.beginPath();
    ctx.arc(endX, len + 8, 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSunbeams(ctx: CanvasRenderingContext2D, w: number, h: number, time: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const beams = [
    { x: w * 0.14, width: w * 0.16, alpha: 0.08 },
    { x: w * 0.42, width: w * 0.12, alpha: 0.065 },
    { x: w * 0.71, width: w * 0.18, alpha: 0.055 },
  ];
  for (let i = 0; i < beams.length; i++) {
    const b = beams[i];
    const shimmer = 0.85 + 0.15 * Math.sin(time * 0.55 + i * 1.9);
    const grad = ctx.createLinearGradient(b.x, 0, b.x + h * 0.48, h);
    grad.addColorStop(0, `rgba(255, 222, 154, ${b.alpha * shimmer})`);
    grad.addColorStop(0.65, `rgba(232, 165, 82, ${b.alpha * 0.45 * shimmer})`);
    grad.addColorStop(1, 'rgba(200, 125, 55, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(b.x, 0);
    ctx.lineTo(b.x + b.width, 0);
    ctx.lineTo(b.x + b.width + h * 0.44, h);
    ctx.lineTo(b.x + h * 0.34, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawDustMotes(ctx: CanvasRenderingContext2D, dust: DustMote[], time: number): void {
  ctx.save();
  for (const m of dust) {
    const twinkle = 0.55 + 0.45 * Math.sin(time * 1.8 + m.phase);
    ctx.fillStyle = `rgba(255, 228, 170, ${m.alpha * twinkle})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStoneArenaFrame(ctx: CanvasRenderingContext2D, bounds: ArenaBounds): void {
  const { width: w, height: h, left, right, top, bottom } = bounds;

  // Stone walls & floor fill
  const stoneGrad = ctx.createLinearGradient(0, bottom, 0, h);
  stoneGrad.addColorStop(0, '#5a3b24');
  stoneGrad.addColorStop(0.25, '#432a19');
  stoneGrad.addColorStop(1, '#2a190e');

  ctx.fillStyle = '#3c2516';
  // Left wall
  ctx.fillRect(0, 0, left, h);
  // Right wall
  ctx.fillRect(right, 0, w - right, h);
  // Top cornice
  ctx.fillRect(0, 0, w, top);
  // Stone floor
  ctx.fillStyle = stoneGrad;
  ctx.fillRect(0, bottom, w, h - bottom);

  // Carved stone block seams on floor
  ctx.strokeStyle = 'rgba(24, 13, 7, 0.55)';
  ctx.lineWidth = 2;
  const blockW = 78;
  for (let x = left; x < right; x += blockW) {
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Sunlit bevel edge along stone floor & walls
  ctx.strokeStyle = 'rgba(225, 168, 98, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(184, 128, 72, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(left, top, right - left, bottom - top);

  // Riveted brass corner brackets
  ctx.fillStyle = '#8b5e2b';
  const corners = [
    [left, top],
    [right - 14, top],
    [left, bottom - 14],
    [right - 14, bottom - 14],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 14, 14);
    ctx.fillStyle = '#d4a159';
    ctx.beginPath();
    ctx.arc(cx + 7, cy + 7, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8b5e2b';
  }
}

function drawWallGear(ctx: CanvasRenderingContext2D, gear: WallGear): void {
  ctx.save();
  ctx.translate(gear.x, gear.y);

  // Soft shadow behind gear
  ctx.fillStyle = 'rgba(24, 12, 6, 0.42)';
  ctx.beginPath();
  ctx.arc(6, 9, gear.radius + 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(gear.angle);

  // Outer toothed iron ring
  const outerR = gear.radius + 9;
  const innerR = gear.radius - 4;
  ctx.beginPath();
  for (let i = 0; i < gear.teeth; i++) {
    const a0 = (i / gear.teeth) * Math.PI * 2;
    const a1 = ((i + 0.34) / gear.teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / gear.teeth) * Math.PI * 2;
    const a3 = ((i + 0.84) / gear.teeth) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    else ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();

  const gearGrad = ctx.createRadialGradient(-8, -8, 6, 0, 0, outerR);
  gearGrad.addColorStop(0, gear.heat > 0.1 ? '#b86a32' : '#6d625a');
  gearGrad.addColorStop(0.65, '#3b332e');
  gearGrad.addColorStop(1, '#231d1a');
  ctx.fillStyle = gearGrad;
  ctx.fill();
  ctx.strokeStyle = gear.heat > 0.1 ? '#fbbf24' : '#8a7a6a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner brass ring & spokes
  ctx.strokeStyle = '#9e7037';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, gear.radius * 0.58, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * gear.radius * 0.58, Math.sin(a) * gear.radius * 0.58);
    ctx.stroke();
  }

  // Center axle bolt
  ctx.fillStyle = '#c89248';
  ctx.beginPath();
  ctx.arc(0, 0, gear.radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2e1d10';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Heat glow when grinding an enemy
  if (gear.heat > 0.05) {
    ctx.fillStyle = `rgba(255, 168, 52, ${gear.heat * 0.45})`;
    ctx.beginPath();
    ctx.arc(0, 0, outerR + 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPillarShadow(ctx: CanvasRenderingContext2D, pillar: StonePillar): void {
  ctx.save();
  ctx.fillStyle = 'rgba(26, 14, 7, 0.34)';
  ctx.beginPath();
  ctx.arc(pillar.x + SHADOW_OX, pillar.y + SHADOW_OY, pillar.radius * 1.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStonePillar(ctx: CanvasRenderingContext2D, pillar: StonePillar): void {
  ctx.save();
  ctx.translate(pillar.x, pillar.y);

  // Octagonal sandstone column
  const sides = 8;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * pillar.radius;
    const y = Math.sin(a) * pillar.radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(-pillar.radius * 0.3, -pillar.radius * 0.3, 4, 0, 0, pillar.radius);
  grad.addColorStop(0, pillar.hitFlash > 0 ? '#d8b482' : '#9c7147');
  grad.addColorStop(0.65, '#6a492c');
  grad.addColorStop(1, '#3e2918');
  ctx.fillStyle = grad;
  ctx.fill();

  // Riveted brass bumper band
  ctx.strokeStyle = pillar.hitFlash > 0 ? '#fde68a' : '#b78240';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Inner carved medallion
  ctx.strokeStyle = 'rgba(38, 22, 11, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, pillar.radius * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Brass rivets around rim
  ctx.fillStyle = '#e0b36a';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * pillar.radius * 0.78, Math.sin(a) * pillar.radius * 0.78, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawFlyerAndWeaponsShadow(ctx: CanvasRenderingContext2D, flyer: Flyer): void {
  ctx.save();
  ctx.fillStyle = 'rgba(26, 13, 6, 0.30)';
  ctx.strokeStyle = 'rgba(26, 13, 6, 0.28)';

  // Weapon shadows
  for (const wp of flyer.weapons) {
    if (wp.kind === 'chain' && wp.nodes.length > 1) {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(wp.nodes[0].x + SHADOW_OX, wp.nodes[0].y + SHADOW_OY);
      for (let i = 1; i < wp.nodes.length; i++) {
        ctx.lineTo(wp.nodes[i].x + SHADOW_OX, wp.nodes[i].y + SHADOW_OY);
      }
      ctx.stroke();
    } else {
      const rdx = wp.x - flyer.x;
      const rdy = wp.y - flyer.y;
      const rdist = Math.hypot(rdx, rdy);
      const sx = rdist > wp.length * 1.1 ? flyer.x + (rdx / rdist) * wp.length : wp.x;
      const sy = rdist > wp.length * 1.1 ? flyer.y + (rdy / rdist) * wp.length : wp.y;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(flyer.x + SHADOW_OX, flyer.y + SHADOW_OY);
      ctx.lineTo(sx + SHADOW_OX, sy + SHADOW_OY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx + SHADOW_OX, sy + SHADOW_OY, wp.headRadius * 0.95, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.arc(wp.x + SHADOW_OX, wp.y + SHADOW_OY, wp.headRadius * 0.95, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flyer hull shadow
  ctx.beginPath();
  ctx.ellipse(
    flyer.x + SHADOW_OX,
    flyer.y + SHADOW_OY,
    flyer.radius * 1.15,
    flyer.radius * 0.88,
    flyer.dying ? flyer.deathAngle : flyer.tilt,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();
}

function drawWeaponTrail(ctx: CanvasRenderingContext2D, wp: WeaponInstance, isPlayer: boolean): void {
  if (wp.trail.length < 2) return;
  ctx.save();
  for (let i = 1; i < wp.trail.length; i++) {
    const a = wp.trail[i - 1];
    const b = wp.trail[i];
    const t = i / wp.trail.length;
    const hot = b.hot;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, wp.headRadius * (hot ? 0.85 : 0.45) * t);
    if (hot) {
      ctx.strokeStyle = wp.hasFireGem
        ? `rgba(255, 128, 38, ${t * 0.55})`
        : isPlayer
          ? `rgba(255, 220, 120, ${t * 0.5})`
          : `rgba(255, 145, 92, ${t * 0.42})`;
    } else {
      ctx.strokeStyle = isPlayer
        ? `rgba(235, 200, 140, ${t * 0.18})`
        : `rgba(210, 165, 130, ${t * 0.14})`;
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWeapon(
  ctx: CanvasRenderingContext2D,
  flyer: Flyer,
  wp: WeaponInstance,
  gems: Record<GemId, number>,
  isPlayer: boolean,
  time: number
): void {
  ctx.save();
  const isHot = wp.speed >= wp.overchargeSpeed;

  let headX = wp.x;
  let headY = wp.y;

  // Draw chain or rigid haft
  if (wp.kind === 'chain' && wp.nodes.length > 1) {
    // Iron chain links
    for (let i = 1; i < wp.nodes.length; i++) {
      const a = wp.nodes[i - 1];
      const b = wp.nodes[i];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const len = Math.hypot(b.x - a.x, b.y - a.y);

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.strokeStyle = i % 2 === 0 ? '#42362d' : '#705c4a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(4, len * 0.46), 3.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Rigid riveted brass/iron haft — clamp visual endpoint to weapon.length as an absolute safeguard
    const rdx = wp.x - flyer.x;
    const rdy = wp.y - flyer.y;
    const rdist = Math.hypot(rdx, rdy);
    headX = rdist > wp.length * 1.1 ? flyer.x + (rdx / rdist) * wp.length : wp.x;
    headY = rdist > wp.length * 1.1 ? flyer.y + (rdy / rdist) * wp.length : wp.y;

    ctx.strokeStyle = '#332419';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(flyer.x, flyer.y);
    ctx.lineTo(headX, headY);
    ctx.stroke();

    ctx.strokeStyle = wp.style === 'axe' ? '#b8833e' : '#7d7369';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(flyer.x, flyer.y);
    ctx.lineTo(headX, headY);
    ctx.stroke();
  }

  // Draw weapon head
  ctx.translate(headX, headY);
  ctx.rotate(wp.angle);

  // Overcharge or clash glow
  if (isHot || wp.clashFlash > 0.05) {
    const glowR = wp.headRadius * (wp.clashFlash > 0.05 ? 2.1 : 1.7);
    const glowGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, glowR);
    if (wp.clashFlash > 0.05) {
      glowGrad.addColorStop(0, `rgba(255, 255, 240, ${0.85 * wp.clashFlash})`);
      glowGrad.addColorStop(1, 'rgba(255, 210, 120, 0)');
    } else if (wp.hasFireGem) {
      glowGrad.addColorStop(0, 'rgba(255, 130, 35, 0.72)');
      glowGrad.addColorStop(1, 'rgba(255, 70, 15, 0)');
    } else {
      glowGrad.addColorStop(0, 'rgba(255, 220, 130, 0.58)');
      glowGrad.addColorStop(1, 'rgba(255, 175, 65, 0)');
    }
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  const r = wp.headRadius;

  if (wp.style === 'hammer') {
    // Heavy spiked brass war-hammer
    // Rectangular hammer head perpendicular to chain
    ctx.fillStyle = '#3a2b20';
    ctx.strokeStyle = isHot ? '#fde68a' : '#d69f54';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-r * 0.65, -r * 1.15, r * 1.35, r * 2.3, 5);
    ctx.fill();
    ctx.stroke();

    // Brass face plates
    ctx.fillStyle = '#b9823a';
    ctx.fillRect(-r * 0.45, -r * 1.12, r * 0.9, r * 0.34);
    ctx.fillRect(-r * 0.45, r * 0.78, r * 0.9, r * 0.34);

    // Front iron spike
    ctx.fillStyle = '#d6cfc4';
    ctx.beginPath();
    ctx.moveTo(r * 0.68, -r * 0.36);
    ctx.lineTo(r * 1.25, 0);
    ctx.lineTo(r * 0.68, r * 0.36);
    ctx.closePath();
    ctx.fill();
  } else if (wp.style === 'axe' || wp.style === 'champ-cleaver') {
    // Heavy curved Bulat/Damascus war-axe blade
    const isChamp = wp.style === 'champ-cleaver';
    ctx.fillStyle = isChamp ? '#5d2d25' : '#99a3ad';
    ctx.strokeStyle = isHot ? '#fef08a' : '#e5dfd5';
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.35);
    ctx.quadraticCurveTo(r * 0.8, -r * 1.45, r * 1.15, -r * 0.7);
    ctx.quadraticCurveTo(r * 1.45, 0, r * 1.15, r * 0.7);
    ctx.quadraticCurveTo(r * 0.8, r * 1.45, -r * 0.3, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass collar & rivets
    ctx.fillStyle = '#c48b41';
    ctx.fillRect(-r * 0.55, -r * 0.4, r * 0.55, r * 0.8);
    ctx.fillStyle = '#2d1c10';
    ctx.beginPath();
    ctx.arc(-r * 0.25, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (wp.style === 'flail' || wp.style === 'iron-flail' || wp.style === 'champ-mace') {
    // Spiked morningstar / fire-gem flail head
    const spikes = 8;
    ctx.fillStyle = wp.style === 'iron-flail' ? '#4a433d' : '#533424';
    ctx.strokeStyle = isHot ? '#fde047' : '#c5924f';
    ctx.lineWidth = 2;

    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? r * 1.22 : r * 0.78;
      const sx = Math.cos(a) * rad;
      const sy = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Socketed Ruby / Fire Gem
    if (wp.hasFireGem) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 9);
      const gemGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, r * 0.58);
      gemGrad.addColorStop(0, '#fff4c2');
      gemGrad.addColorStop(0.45, '#ff6b1a');
      gemGrad.addColorStop(1, '#9b1c1c');
      ctx.fillStyle = gemGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (wp.style === 'sword') {
    // Duelist rigid curved saber blade
    ctx.fillStyle = '#c4ccd4';
    ctx.strokeStyle = isHot ? '#fde047' : '#f1ece4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 1.6, -4);
    ctx.lineTo(r * 0.85, -7);
    ctx.lineTo(r * 1.35, 0);
    ctx.lineTo(r * 0.85, 6);
    ctx.lineTo(-r * 1.6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass crossguard
    ctx.fillStyle = '#c28a3d';
    ctx.fillRect(-r * 1.7, -11, 6, 22);
  } else if (wp.style === 'lance') {
    // Heavy jousting lance tip
    ctx.fillStyle = '#b4bcc4';
    ctx.strokeStyle = '#efe8de';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 1.4, -7);
    ctx.lineTo(r * 1.45, 0);
    ctx.lineTo(-r * 1.4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brass guard cone
    ctx.fillStyle = '#9c6c31';
    ctx.fillRect(-r * 1.65, -10, 7, 20);
  }

  // Socketed gem indicators on player weapons (Fire / Storm / Gravity)
  if (isPlayer) {
    if (gems.fire > 0 && wp.style !== 'flail') {
      ctx.fillStyle = '#ff6b1a';
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (gems.storm > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawFlyer(ctx: CanvasRenderingContext2D, flyer: Flyer, time: number): void {
  ctx.save();
  ctx.translate(flyer.x, flyer.y);

  const angle = flyer.dying ? flyer.deathAngle : flyer.tilt;
  ctx.rotate(angle);

  const r = flyer.radius;

  // Directional thruster flame at bottom (unless dying)
  if (!flyer.dying) {
    const speed = Math.hypot(flyer.vx, flyer.vy);
    const flameLen = 10 + Math.min(18, speed * 0.03) + Math.sin(time * 42 + flyer.id) * 3;
    const flameGrad = ctx.createLinearGradient(0, r * 0.7, 0, r * 0.7 + flameLen);
    flameGrad.addColorStop(0, '#fff7cc');
    flameGrad.addColorStop(0.45, '#f59e0b');
    flameGrad.addColorStop(1, 'rgba(220, 68, 18, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-7, r * 0.72);
    ctx.lineTo(0, r * 0.72 + flameLen);
    ctx.lineTo(7, r * 0.72);
    ctx.closePath();
    ctx.fill();
  }

  // Top rotor mast & spinning rotor blur
  const mastY = -r * 1.08;
  ctx.strokeStyle = '#3c2a1d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.6);
  ctx.lineTo(0, mastY);
  ctx.stroke();

  const rotorW = r * (1.42 + 0.14 * Math.sin(flyer.rotorPhase * 3.1));
  ctx.fillStyle = flyer.dying ? 'rgba(180, 140, 100, 0.25)' : 'rgba(235, 205, 155, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, mastY, rotorW, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 232, 185, 0.72)';
  ctx.lineWidth = 1.6;
  const bladeSwing = Math.cos(flyer.rotorPhase) * rotorW;
  ctx.beginPath();
  ctx.moveTo(-bladeSwing, mastY);
  ctx.lineTo(bladeSwing, mastY);
  ctx.stroke();

  // Rotor brass hub
  ctx.fillStyle = '#d49d4f';
  ctx.beginPath();
  ctx.arc(0, mastY, 3.8, 0, Math.PI * 2);
  ctx.fill();

  // Outer iron bumper ring
  ctx.fillStyle = flyer.hitFlash > 0 ? '#fff2cc' : '#2d231c';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.12, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main layered riveted brass/iron hull
  const hullGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 3, 0, 0, r * 1.1);
  if (flyer.hitFlash > 0) {
    hullGrad.addColorStop(0, '#ffffff');
    hullGrad.addColorStop(1, '#fbbf24');
  } else {
    hullGrad.addColorStop(0, flyer.trimColor);
    hullGrad.addColorStop(0.55, flyer.hullColor);
    hullGrad.addColorStop(1, '#261a12');
  }
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.98, r * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = flyer.isPlayer ? '#f0c478' : '#8f6b48';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Side exhaust pipes
  ctx.fillStyle = '#473930';
  ctx.fillRect(-r * 1.16, -4, 7, 8);
  ctx.fillRect(r * 1.16 - 7, -4, 7, 8);

  // Champion horned brass crest
  if (flyer.kind === 'champion') {
    ctx.fillStyle = '#d49a45';
    ctx.strokeStyle = '#3b2413';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, -r * 0.65);
    ctx.lineTo(-r * 0.95, -r * 1.18);
    ctx.lineTo(-r * 0.2, -r * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 0.55, -r * 0.65);
    ctx.lineTo(r * 0.95, -r * 1.18);
    ctx.lineTo(r * 0.2, -r * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Rivets along hull band
  ctx.fillStyle = 'rgba(255, 224, 165, 0.65)';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * (r * 0.32), r * 0.44, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glowing cockpit glass
  const glassGrad = ctx.createRadialGradient(-3, -4, 1, 0, -2, r * 0.46);
  glassGrad.addColorStop(0, '#fffbe6');
  glassGrad.addColorStop(0.5, flyer.glassColor);
  glassGrad.addColorStop(1, '#3d1c0a');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.08, r * 0.44, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4a3019';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Specular highlight on cockpit glass
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.14, -r * 0.18, r * 0.13, r * 0.07, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Lancer's front iron buckler shield (world-oriented toward shieldAngle)
  if (flyer.hasShield && !flyer.dying) {
    ctx.save();
    ctx.translate(flyer.x, flyer.y);
    ctx.rotate(flyer.shieldAngle);
    ctx.strokeStyle = '#d6cfc4';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, flyer.radius + 10, -0.82, 0.82);
    ctx.stroke();

    ctx.strokeStyle = '#8b6333';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, flyer.radius + 10, -0.78, 0.78);
    ctx.stroke();
    ctx.restore();
  }
}

function drawEnemyHealthBar(ctx: CanvasRenderingContext2D, enemy: Flyer): void {
  const ratio = Math.max(0, enemy.hp / enemy.maxHp);
  const bw = enemy.kind === 'champion' ? 66 : 44;
  const bh = enemy.kind === 'champion' ? 7 : 5;
  const bx = enemy.x - bw * 0.5;
  const by = enemy.y + enemy.radius + 13;

  ctx.save();
  ctx.fillStyle = 'rgba(28, 16, 9, 0.75)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
  ctx.fillStyle = ratio < 0.4 ? '#ef4444' : enemy.kind === 'champion' ? '#f59e0b' : '#e07a3b';
  ctx.fillRect(bx, by, bw * ratio, bh);

  if (enemy.kind === 'champion') {
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ЧЕМПИОН', enemy.x, by + 18);
  }
  ctx.restore();
}

function drawSmoke(ctx: CanvasRenderingContext2D, smoke: SmokePuff[]): void {
  ctx.save();
  for (const s of smoke) {
    const t = s.life / s.maxLife;
    const alpha = Math.max(0, t * (s.dark ? 0.52 : 0.28));
    ctx.fillStyle = s.dark
      ? `rgba(38, 28, 22, ${alpha})`
      : `rgba(218, 184, 142, ${alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawShockwaves(ctx: CanvasRenderingContext2D, waves: Shockwave[]): void {
  ctx.save();
  for (const sw of waves) {
    const t = sw.life / sw.maxLife;
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = Math.max(0, t * 0.85);
    ctx.lineWidth = sw.lineWidth * t;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSparks(ctx: CanvasRenderingContext2D, sparks: Spark[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const sp of sparks) {
    const t = sp.life / sp.maxLife;
    ctx.globalAlpha = Math.max(0, t);
    ctx.strokeStyle = sp.color;
    ctx.lineWidth = sp.size;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x - sp.vx * 0.024, sp.y - sp.vy * 0.024);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDebris(ctx: CanvasRenderingContext2D, debris: DebrisPiece[]): void {
  ctx.save();
  for (const d of debris) {
    const t = Math.min(1, d.life / Math.max(0.25, d.maxLife * 0.35));
    ctx.save();
    ctx.globalAlpha = Math.max(0, t);
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = d.color;
    ctx.fillRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
    ctx.restore();
  }
  ctx.restore();
}

function drawLightningArcs(ctx: CanvasRenderingContext2D, arcs: LightningArc[]): void {
  ctx.save();
  for (const arc of arcs) {
    if (arc.points.length < 2) continue;
    const t = arc.life / arc.maxLife;
    ctx.globalAlpha = Math.max(0, t);
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(arc.points[0].x, arc.points[0].y);
    for (let i = 1; i < arc.points.length; i++) {
      ctx.lineTo(arc.points[i].x, arc.points[i].y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
}

function drawFloatingTexts(ctx: CanvasRenderingContext2D, texts: FloatingText[]): void {
  ctx.save();
  ctx.textAlign = 'center';
  for (const ft of texts) {
    const t = ft.life / ft.maxLife;
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = `900 ${ft.size}px "Segoe UI", system-ui, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(26, 14, 7, 0.88)';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.restore();
}

function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 1.2);
  ctx.strokeStyle = 'rgba(255, 224, 152, 0.75)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 7, Math.sin(a) * 7);
    ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
    ctx.stroke();
  }
  ctx.restore();
}
