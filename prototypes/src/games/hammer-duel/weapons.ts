import type {
  ArenaBounds,
  ChainNode,
  Flyer,
  GemId,
  GemUpgradeSpec,
  StonePillar,
  WeaponId,
  WeaponInstance,
  WeaponSpec,
} from './types';

export const PLAYER_WEAPONS: Record<WeaponId, WeaponSpec> = {
  hammer: {
    id: 'hammer',
    name: 'Тяжёлый Молот',
    shortName: 'Молот (цепь)',
    tag: 'Цепь · Сокрушение',
    icon: '🔨',
    desc: 'Тяжёлый шипованный латунный молот на цепи. Огромная центробежная сила и отбрасывание в шестерни.',
    kind: 'chain',
    length: 122,
    segments: 7,
    headRadius: 21,
    mass: 1.55,
    damageScale: 1.18,
    knockbackScale: 1.45,
    overchargeSpeed: 540,
    hasInnateFire: false,
  },
  axe: {
    id: 'axe',
    name: 'Булатная Секира',
    shortName: 'Секира (рычаг)',
    tag: 'Жёсткий рычаг · Парирование',
    icon: '🪓',
    desc: 'Жёстко закреплённая боевая секира. Вращается от разворота корпуса — чёткие рубящие удары и идеальный скрежет.',
    kind: 'rigid',
    length: 102,
    segments: 1,
    headRadius: 22,
    mass: 1.35,
    damageScale: 1.15,
    knockbackScale: 1.15,
    overchargeSpeed: 490,
    hasInnateFire: false,
  },
  flail: {
    id: 'flail',
    name: 'Огненный Цеп',
    shortName: 'Цеп + Огонь',
    tag: 'Длинный хлыст · Огненный камень',
    icon: '🔥',
    desc: 'Длинный хлыст с рубиновым камнем в навершии. Перегруженный удар вызывает огненную ударную волну!',
    kind: 'chain',
    length: 152,
    segments: 9,
    headRadius: 18,
    mass: 1.15,
    damageScale: 1.0,
    knockbackScale: 1.15,
    overchargeSpeed: 580,
    hasInnateFire: true,
  },
};

export const FORGE_GEMS: GemUpgradeSpec[] = [
  {
    id: 'fire',
    name: 'Огненный камень',
    icon: '🔥',
    desc: 'Усиливает рубиновую вспышку при перегруженном ударе: взрывная волна и поджог рядом стоящих врагов.',
    color: '#fb923c',
  },
  {
    id: 'storm',
    name: 'Грозовой камень',
    icon: '⚡',
    desc: 'Сильные удары выпускают цепную молнию в ближайшего врага, сбивая его тягу и нанося урон.',
    color: '#38bdf8',
  },
  {
    id: 'gravity',
    name: 'Грави-камень',
    icon: '🪨',
    desc: 'Утяжеляет оружие: +24% к отбрасыванию и +16% к урону. Идеально для вбивания врагов в шестерни.',
    color: '#c084fc',
  },
  {
    id: 'armor',
    name: 'Усиление брони',
    icon: '🛡️',
    desc: '+30 к макс. прочности корпуса, ремонт +35 HP и -10% входящего урона.',
    color: '#34d399',
  },
  {
    id: 'dash',
    name: 'Реактивный рывок',
    icon: '💨',
    desc: 'Рывок-выпад перезаряжается быстрее и придаёт оружию мощный дополнительный импульс.',
    color: '#fbbf24',
  },
];

export function createWeaponInstance(
  spec: {
    kind: 'chain' | 'rigid';
    style: WeaponInstance['style'];
    length: number;
    segments: number;
    headRadius: number;
    mass: number;
    damageScale: number;
    knockbackScale: number;
    overchargeSpeed: number;
    hasFireGem: boolean;
  },
  anchorX: number,
  anchorY: number,
  initialAngle = Math.PI * 0.5
): WeaponInstance {
  const nodes: ChainNode[] = [];
  if (spec.kind === 'chain') {
    const segLen = spec.length / spec.segments;
    for (let i = 0; i <= spec.segments; i++) {
      const nx = anchorX + Math.cos(initialAngle) * segLen * i;
      const ny = anchorY + Math.sin(initialAngle) * segLen * i;
      nodes.push({ x: nx, y: ny, px: nx, py: ny });
    }
  }
  const hx = anchorX + Math.cos(initialAngle) * spec.length;
  const hy = anchorY + Math.sin(initialAngle) * spec.length;

  return {
    kind: spec.kind,
    style: spec.style,
    length: spec.length,
    headRadius: spec.headRadius,
    mass: spec.mass,
    damageScale: spec.damageScale,
    knockbackScale: spec.knockbackScale,
    overchargeSpeed: spec.overchargeSpeed,
    hasFireGem: spec.hasFireGem,
    nodes,
    angle: initialAngle,
    angVel: 0,
    x: hx,
    y: hy,
    prevX: hx,
    prevY: hy,
    vx: 0,
    vy: 0,
    speed: 0,
    trail: [],
    clashFlash: 0,
  };
}

export function createPlayerWeapon(
  weaponId: WeaponId,
  anchorX: number,
  anchorY: number,
  gems: Record<GemId, number>
): WeaponInstance {
  const spec = PLAYER_WEAPONS[weaponId];
  const gravLvl = gems.gravity;
  const fireLvl = gems.fire;
  return createWeaponInstance(
    {
      kind: spec.kind,
      style: spec.id,
      length: spec.length,
      segments: spec.segments,
      headRadius: spec.headRadius + gravLvl * 1.4,
      mass: spec.mass * (1 + gravLvl * 0.18),
      damageScale: spec.damageScale * (1 + gravLvl * 0.16),
      knockbackScale: spec.knockbackScale * (1 + gravLvl * 0.24),
      overchargeSpeed: spec.overchargeSpeed,
      hasFireGem: spec.hasInnateFire || fireLvl > 0,
    },
    anchorX,
    anchorY,
    Math.PI * 0.5
  );
}

/**
 * Step weapon physics (Verlet chain or rigid spring-pivoted lever).
 * Uses sub-stepping so fast swings never tunnel or stretch excessively.
 */
export function stepWeaponPhysics(
  flyer: Flyer,
  weapon: WeaponInstance,
  dt: number,
  bounds: ArenaBounds,
  pillars: StonePillar[],
  gravity = 460
): void {
  const prevX = weapon.x;
  const prevY = weapon.y;
  weapon.prevX = prevX;
  weapon.prevY = prevY;
  weapon.clashFlash = Math.max(0, weapon.clashFlash - dt * 4.5);

  // Craft linear acceleration for true Hammerfight inertia whip
  const ax = dt > 0.0001 ? (flyer.vx - flyer.prevVx) / dt : 0;
  const ay = dt > 0.0001 ? (flyer.vy - flyer.prevVy) / dt : 0;

  if (weapon.kind === 'chain') {
    const subSteps = 6;
    const subDt = dt / subSteps;
    const nodes = weapon.nodes;
    const segLen = weapon.length / (nodes.length - 1);
    const drag = 0.995;
    const maxNodeStep = 28; // Hard velocity cap per substep so chains never explode

    for (let s = 0; s < subSteps; s++) {
      // Pin root to flyer center
      nodes[0].x = flyer.x;
      nodes[0].y = flyer.y;
      nodes[0].px = flyer.x;
      nodes[0].py = flyer.y;

      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        let vx = (n.x - n.px) * drag;
        let vy = (n.y - n.py) * drag;
        const stepSpd = Math.hypot(vx, vy);
        if (stepSpd > maxNodeStep) {
          const k = maxNodeStep / stepSpd;
          vx *= k;
          vy *= k;
        }
        n.px = n.x;
        n.py = n.y;
        const gravScale = i === nodes.length - 1 ? 1.1 : 0.65;
        n.x += vx;
        n.y += vy + gravity * gravScale * subDt * subDt;
      }

      // Distance constraints
      for (let iter = 0; iter < 6; iter++) {
        nodes[0].x = flyer.x;
        nodes[0].y = flyer.y;
        for (let i = 1; i < nodes.length; i++) {
          const a = nodes[i - 1];
          const b = nodes[i];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (dist - segLen) / dist;
          if (i === 1) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else {
            const wA = i === nodes.length - 1 ? 0.68 : 0.5;
            const wB = 1 - wA;
            a.x += dx * diff * wA;
            a.y += dy * diff * wA;
            b.x -= dx * diff * wB;
            b.y -= dy * diff * wB;
          }
        }
      }

      // Clean Verlet bounce off arena bounds & stone pillars (updates px/py properly!)
      const head = nodes[nodes.length - 1];
      const pad = weapon.headRadius * 0.85;
      const bounce = 0.55;
      if (head.x < bounds.left + pad) {
        const vx = head.x - head.px;
        head.x = bounds.left + pad;
        head.px = head.x + vx * bounce;
      } else if (head.x > bounds.right - pad) {
        const vx = head.x - head.px;
        head.x = bounds.right - pad;
        head.px = head.x + vx * bounce;
      }
      if (head.y < bounds.top + pad) {
        const vy = head.y - head.py;
        head.y = bounds.top + pad;
        head.py = head.y + vy * bounce;
      } else if (head.y > bounds.bottom - pad) {
        const vy = head.y - head.py;
        head.y = bounds.bottom - pad;
        head.py = head.y + vy * bounce;
      }

      for (const p of pillars) {
        const dx = head.x - p.x;
        const dy = head.y - p.y;
        const minDist = p.radius + weapon.headRadius * 0.85;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const vx = head.x - head.px;
          const vy = head.y - head.py;
          head.x = p.x + nx * minDist;
          head.y = p.y + ny * minDist;
          const dot = vx * nx + vy * ny;
          if (dot < 0) {
            const rvx = vx - (1 + bounce) * dot * nx;
            const rvy = vy - (1 + bounce) * dot * ny;
            head.px = head.x - rvx;
            head.py = head.y - rvy;
          } else {
            head.px = head.x - vx;
            head.py = head.y - vy;
          }
        }
      }
    }

    const head = nodes[nodes.length - 1];
    weapon.x = head.x;
    weapon.y = head.y;
    const neck = nodes[nodes.length - 2];
    weapon.angle = Math.atan2(head.y - neck.y, head.x - neck.x);
  } else {
    // RIGID SPRING-PIVOTED LEVER (Axe, Swordsman Blade, Lancer Lance, Champion Cleaver)
    // True Hammerfight feel: craft acceleration whips the blade around pivot, with subtle trailing drag!
    const subSteps = 4;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const cosA = Math.cos(weapon.angle);
      const sinA = Math.sin(weapon.angle);
      const tx = -sinA;
      const ty = cosA;

      if (weapon.style === 'lance') {
        let diff = flyer.facing - weapon.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        weapon.angVel += diff * 46 * subDt;
        weapon.angVel *= Math.pow(0.06, subDt);
      } else {
        // Real fictitious inertial torque from craft acceleration: tau = -(a · t) / L
        const tangAccel = ax * tx + ay * ty;
        const inertiaTorque = (-tangAccel / Math.max(55, weapon.length)) * 1.45;
        // Mild aerodynamic trailing torque so flying straight trails the blade naturally
        const tangVel = flyer.vx * tx + flyer.vy * ty;
        const trailTorque = (-tangVel / Math.max(55, weapon.length)) * 2.1;
        // Subtle gravity droop when hovering still
        const gravTorque = (Math.cos(weapon.angle) * gravity * 0.35) / weapon.length;

        weapon.angVel += (inertiaTorque + trailTorque + gravTorque) * subDt;
        const damp = weapon.style === 'axe' ? 0.32 : 0.42;
        weapon.angVel *= Math.pow(damp, subDt);
        const maxAng = weapon.style === 'axe' ? 14.0 : 11.0;
        weapon.angVel = Math.max(-maxAng, Math.min(maxAng, weapon.angVel));
      }

      weapon.angle += weapon.angVel * subDt;

      // Resolve rigid weapon wall/pillar contacts cleanly by pushing flyer slightly away (prevents trapping!)
      const hx = flyer.x + Math.cos(weapon.angle) * weapon.length;
      const hy = flyer.y + Math.sin(weapon.angle) * weapon.length;
      const pad = weapon.headRadius * 0.72;
      if (hx < bounds.left + pad) {
        flyer.x += (bounds.left + pad - hx) * 0.35;
        weapon.angVel *= -0.5;
      } else if (hx > bounds.right - pad) {
        flyer.x -= (hx - (bounds.right - pad)) * 0.35;
        weapon.angVel *= -0.5;
      }
      if (hy < bounds.top + pad) {
        flyer.y += (bounds.top + pad - hy) * 0.35;
        weapon.angVel *= -0.5;
      } else if (hy > bounds.bottom - pad) {
        flyer.y -= (hy - (bounds.bottom - pad)) * 0.35;
        weapon.angVel *= -0.5;
      }

      for (const p of pillars) {
        const dx = hx - p.x;
        const dy = hy - p.y;
        const minDist = p.radius + weapon.headRadius * 0.72;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minDist) {
          const nx = dx / d;
          const ny = dy / d;
          const push = (minDist - d) * 0.45;
          flyer.x += nx * push;
          flyer.y += ny * push;
          weapon.angVel *= -0.55;
        }
      }
    }

    // Re-clamp flyer inside arena bounds after any rigid-weapon pushout
    const fPad = flyer.radius + 2;
    flyer.x = Math.max(bounds.left + fPad, Math.min(bounds.right - fPad, flyer.x));
    flyer.y = Math.max(bounds.top + fPad, Math.min(bounds.bottom - fPad, flyer.y));

    weapon.x = flyer.x + Math.cos(weapon.angle) * weapon.length;
    weapon.y = flyer.y + Math.sin(weapon.angle) * weapon.length;
  }

  // Compute head velocity & speed (clamped to prevent spikes/NaN)
  if (dt > 0.0001) {
    const rawVx = (weapon.x - prevX) / dt;
    const rawVy = (weapon.y - prevY) / dt;
    const rawSpd = Math.hypot(rawVx, rawVy);
    const maxWeaponSpd = 1400;
    if (Number.isFinite(rawSpd) && rawSpd > maxWeaponSpd) {
      const k = maxWeaponSpd / rawSpd;
      weapon.vx = rawVx * k;
      weapon.vy = rawVy * k;
      weapon.speed = maxWeaponSpd;
    } else if (Number.isFinite(rawSpd)) {
      weapon.vx = rawVx;
      weapon.vy = rawVy;
      weapon.speed = rawSpd;
    } else {
      weapon.vx = 0;
      weapon.vy = 0;
      weapon.speed = 0;
    }
  }

  // Update motion trail
  const isHot = weapon.speed >= weapon.overchargeSpeed;
  weapon.trail.push({ x: weapon.x, y: weapon.y, hot: isHot });
  const maxTrail = weapon.kind === 'rigid' ? 12 : 14;
  if (weapon.trail.length > maxTrail) {
    weapon.trail.shift();
  }
}

/** Apply an impulse vector directly to a weapon head (properly scaled for 6-substep Verlet!) */
export function applyWeaponImpulse(
  flyer: Flyer,
  weapon: WeaponInstance,
  ix: number,
  iy: number
): void {
  if (weapon.kind === 'chain') {
    const head = weapon.nodes[weapon.nodes.length - 1];
    // Scaled for subDt (~1/360s) so impulses feel crisp without exploding the chain
    const scale = 0.0032;
    head.px -= Math.max(-14, Math.min(14, ix * scale));
    head.py -= Math.max(-14, Math.min(14, iy * scale));
  } else {
    const tx = -Math.sin(weapon.angle);
    const ty = Math.cos(weapon.angle);
    const tang = ix * tx + iy * ty;
    weapon.angVel = Math.max(
      -14,
      Math.min(14, weapon.angVel + (tang / Math.max(45, weapon.length)) * 0.9)
    );
    flyer.vx += ix * 0.18;
    flyer.vy += iy * 0.18;
  }
}
