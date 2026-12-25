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
  weapon.clashFlash = Math.max(0, weapon.clashFlash - dt * 4.5);

  if (weapon.kind === 'chain') {
    const subSteps = 5;
    const subDt = dt / subSteps;
    const nodes = weapon.nodes;
    const segLen = weapon.length / (nodes.length - 1);
    const drag = 0.994;

    for (let s = 0; s < subSteps; s++) {
      // Pin root to flyer center
      nodes[0].x = flyer.x;
      nodes[0].y = flyer.y;
      nodes[0].px = flyer.x;
      nodes[0].py = flyer.y;

      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const vx = (n.x - n.px) * drag;
        const vy = (n.y - n.py) * drag;
        n.px = n.x;
        n.py = n.y;
        const gravScale = i === nodes.length - 1 ? 1.15 : 0.72;
        n.x += vx;
        n.y += vy + gravity * gravScale * subDt * subDt;
      }

      // Distance constraints
      for (let iter = 0; iter < 5; iter++) {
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
            const wA = i === nodes.length - 1 ? 0.65 : 0.5;
            const wB = 1 - wA;
            a.x += dx * diff * wA;
            a.y += dy * diff * wA;
            b.x -= dx * diff * wB;
            b.y -= dy * diff * wB;
          }
        }
      }

      // Arena bounds & pillar bounce for head
      const head = nodes[nodes.length - 1];
      const pad = weapon.headRadius * 0.85;
      if (head.x < bounds.left + pad) {
        head.x = bounds.left + pad;
      } else if (head.x > bounds.right - pad) {
        head.x = bounds.right - pad;
      }
      if (head.y < bounds.top + pad) {
        head.y = bounds.top + pad;
      } else if (head.y > bounds.bottom - pad) {
        head.y = bounds.bottom - pad;
      }

      for (const p of pillars) {
        const dx = head.x - p.x;
        const dy = head.y - p.y;
        const minDist = p.radius + weapon.headRadius * 0.85;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          head.x = p.x + nx * minDist;
          head.y = p.y + ny * minDist;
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
    // Driven by craft's translational acceleration / velocity cross-product + subtle gravity pendulum
    const subSteps = 4;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const cosA = Math.cos(weapon.angle);
      const sinA = Math.sin(weapon.angle);

      // Tangential unit vector for positive angle rotation
      const tx = -sinA;
      const ty = cosA;

      if (weapon.style === 'lance') {
        // Lancer keeps lance pointed forward toward facing angle with spring tension
        let diff = flyer.facing - weapon.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        weapon.angVel += diff * 42 * subDt;
        weapon.angVel *= Math.pow(0.08, subDt);
      } else {
        // Craft motion induces crisp rotational whip on rigid lever:
        // Moving perpendicular to the blade swings it hard in the travel arc!
        const tangentialSpeed = flyer.vx * tx + flyer.vy * ty;
        const radialSpeed = flyer.vx * cosA + flyer.vy * sinA;

        // Torque from craft movement (inertia + steering)
        const inertiaTorque = (-tangentialSpeed / Math.max(45, weapon.length)) * 10.5;
        // Steering assist: gently align with craft's facing/motion arc when swinging fast
        const motionSpeed = Math.hypot(flyer.vx, flyer.vy);
        let assistTorque = 0;
        if (motionSpeed > 90 && weapon.style === 'axe') {
          // Slight outward centrifugal stabilization
          assistTorque = (radialSpeed / weapon.length) * 0.4;
        }
        // Subtle gravity droop when idle
        const gravTorque = (Math.cos(weapon.angle) * gravity * 0.45) / weapon.length;

        weapon.angVel += (inertiaTorque + assistTorque + gravTorque) * subDt;
        // Angular damping (lower = keeps spin longer like Hammerfight heavy axe!)
        const damp = weapon.style === 'axe' ? 0.24 : 0.35;
        weapon.angVel *= Math.pow(damp, subDt);
        // Clamp max angular speed
        const maxAng = weapon.style === 'axe' ? 14.5 : 11.5;
        weapon.angVel = Math.max(-maxAng, Math.min(maxAng, weapon.angVel));
      }

      weapon.angle += weapon.angVel * subDt;

      // Compute head position and bounce off walls/pillars
      const hx = flyer.x + Math.cos(weapon.angle) * weapon.length;
      const hy = flyer.y + Math.sin(weapon.angle) * weapon.length;
      const pad = weapon.headRadius * 0.75;
      if (
        hx < bounds.left + pad ||
        hx > bounds.right - pad ||
        hy < bounds.top + pad ||
        hy > bounds.bottom - pad
      ) {
        weapon.angVel *= -0.65;
        weapon.angle += weapon.angVel * subDt * 2;
      }

      for (const p of pillars) {
        const dx = hx - p.x;
        const dy = hy - p.y;
        const minDist = p.radius + weapon.headRadius * 0.75;
        if (dx * dx + dy * dy < minDist * minDist) {
          weapon.angVel *= -0.7;
          weapon.angle += weapon.angVel * subDt * 2;
        }
      }
    }

    weapon.x = flyer.x + Math.cos(weapon.angle) * weapon.length;
    weapon.y = flyer.y + Math.sin(weapon.angle) * weapon.length;
  }

  // Compute head velocity & speed
  if (dt > 0.0001) {
    weapon.vx = (weapon.x - prevX) / dt;
    weapon.vy = (weapon.y - prevY) / dt;
    weapon.speed = Math.hypot(weapon.vx, weapon.vy);
  }

  // Update motion trail
  const isHot = weapon.speed >= weapon.overchargeSpeed;
  weapon.trail.push({ x: weapon.x, y: weapon.y, hot: isHot });
  const maxTrail = weapon.kind === 'rigid' ? 12 : 14;
  if (weapon.trail.length > maxTrail) {
    weapon.trail.shift();
  }
}

/** Apply an impulse vector directly to a weapon head (used in clashes & dashes) */
export function applyWeaponImpulse(
  flyer: Flyer,
  weapon: WeaponInstance,
  ix: number,
  iy: number
): void {
  if (weapon.kind === 'chain') {
    const head = weapon.nodes[weapon.nodes.length - 1];
    head.px -= ix * 0.016;
    head.py -= iy * 0.016;
  } else {
    // Project impulse onto tangential direction to kick angular velocity
    const tx = -Math.sin(weapon.angle);
    const ty = Math.cos(weapon.angle);
    const tang = ix * tx + iy * ty;
    weapon.angVel += (tang / Math.max(40, weapon.length)) * 1.15;
    // Also kick parent craft slightly for rigid weapons
    flyer.vx += ix * 0.22;
    flyer.vy += iy * 0.22;
  }
}
