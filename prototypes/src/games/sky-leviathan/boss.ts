import * as THREE from 'three';
import { BossTierConfig } from './types';
import { VfxSystem } from './vfx';

export interface ArmorPlate {
  id: number;
  mesh: THREE.Group;
  plateMat: THREE.MeshStandardMaterial;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  flashTimer: number;
  radius: number;
  sectorAngle: number;
  worldPos: THREE.Vector3;
}

export interface BossTurbine {
  id: number;
  side: -1 | 1;
  socketGroup: THREE.Group;
  detachableGroup: THREE.Group;
  fanHub: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  flashTimer: number;
  smokeTimer: number;
  radius: number;
  worldPos: THREE.Vector3;
}

export interface BossCannon {
  id: number;
  group: THREE.Group;
  chargeOrb: THREE.Mesh;
  chargeMat: THREE.MeshBasicMaterial;
  cooldown: number;
  chargeTimer: number;
  stunTimer: number;
  salvoLeft: number;
  salvoDelay: number;
  radius: number;
  worldPos: THREE.Vector3;
}

export interface PlasmaShell {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  parried: boolean;
  damage: number;
  radius: number;
  life: number;
}

export interface EscortDrone {
  mesh: THREE.Group;
  halo: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  launched: boolean;
  launchTimer: number;
  hp: number;
  radius: number;
}

export interface BossFireEvent {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
}

export class SkyLeviathanBoss {
  readonly group = new THREE.Group();
  readonly config: BossTierConfig;

  readonly pos = new THREE.Vector3(6.5, 1.0, 0);
  readonly vel = new THREE.Vector3();

  coreHp: number;
  readonly coreMaxHp: number;
  coreFlashTimer = 0;
  coreShieldBroken = false;

  readonly plates: ArmorPlate[] = [];
  readonly turbines: BossTurbine[] = [];
  readonly cannons: BossCannon[] = [];

  private readonly coreMesh: THREE.Mesh;
  private readonly coreMat: THREE.MeshStandardMaterial;
  private readonly shieldMesh: THREE.Mesh;
  private readonly coreLight: THREE.PointLight;
  private readonly scene: THREE.Scene;

  private orbitPhase = 0;
  private droneTimer: number;
  private tiltAngle = 0;
  private targetTilt = 0;

  // Crash sequence state
  dying = false;
  deathTimer = 0;
  private deathBoomTimer = 0;

  constructor(scene: THREE.Scene, config: BossTierConfig) {
    this.scene = scene;
    this.config = config;
    this.coreHp = config.coreHp;
    this.coreMaxHp = config.coreHp;
    this.droneTimer = config.droneCooldown * 0.65;

    this.group.scale.setScalar(config.scale);

    const hullMat = new THREE.MeshStandardMaterial({
      color: config.hullColor,
      roughness: 0.62,
      metalness: 0.68,
    });
    const trimBrassMat = new THREE.MeshStandardMaterial({
      color: config.brassColor,
      roughness: 0.36,
      metalness: 0.84,
    });

    // Main looming dieselpunk airship hull
    const mainHull = new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 1), hullMat);
    mainHull.scale.set(1.55, 0.92, 0.72);
    this.group.add(mainHull);

    // Armored spine ribs
    const ribGeo = new THREE.TorusGeometry(2.35, 0.16, 8, 20);
    for (const rx of [-1.7, 0, 1.7]) {
      const rib = new THREE.Mesh(ribGeo, trimBrassMat);
      rib.rotation.y = Math.PI * 0.5;
      rib.position.x = rx;
      rib.scale.set(0.62, 0.95, 1);
      this.group.add(rib);
    }

    // Upper command bridge & smokestacks
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 1.1), hullMat);
    bridge.position.set(0, 2.35, -0.1);
    this.group.add(bridge);

    const stackGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.0, 8);
    for (const sx of [-0.55, 0.55]) {
      const stack = new THREE.Mesh(stackGeo, trimBrassMat);
      stack.position.set(sx, 2.95, -0.2);
      this.group.add(stack);
    }

    // Lower armored keel fin
    const keel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 0.5), hullMat);
    keel.position.set(0, -2.35, -0.15);
    this.group.add(keel);

    // Glowing Reactor Core inside the center
    this.coreMat = new THREE.MeshStandardMaterial({
      color: config.coreColor,
      emissive: config.coreColor,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.2,
    });
    this.coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), this.coreMat);
    this.coreMesh.position.set(0, 0, 0.85);
    this.group.add(this.coreMesh);

    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.14, 8, 20), trimBrassMat);
    coreRing.position.set(0, 0, 0.85);
    this.group.add(coreRing);

    // Hexagonal energy shield over reactor core (drops once >= 2 plates ripped off)
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.62, 1), shieldMat);
    this.shieldMesh.position.set(0, 0, 0.92);
    this.group.add(this.shieldMesh);

    this.coreLight = new THREE.PointLight(config.coreColor, 3.2, 20);
    this.coreLight.position.set(0, 0, 2.2);
    this.group.add(this.coreLight);

    // 6 Heavy Brass Armor Plates around the hull
    const plateLayouts: Array<[number, number, number]> = [
      [-2.75, 1.55, 0.48],
      [0.0, 2.15, 0.0],
      [2.75, 1.55, -0.48],
      [-2.75, -1.55, -0.48],
      [0.0, -2.15, 0.0],
      [2.75, -1.55, 0.48],
    ];

    plateLayouts.forEach(([px, py, rotZ], idx) => {
      const plateGroup = new THREE.Group();
      plateGroup.position.set(px, py, 0.72);
      plateGroup.rotation.z = rotZ;

      const plateMat = new THREE.MeshStandardMaterial({
        color: config.brassColor,
        roughness: 0.36,
        metalness: 0.82,
        emissive: 0x220c04,
        emissiveIntensity: 0.15,
      });

      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.92, 0.42), plateMat);
      plateGroup.add(slab);

      const bevelTrim = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 0.48), hullMat);
      plateGroup.add(bevelTrim);

      // Corner rivets
      const rivetGeo = new THREE.SphereGeometry(0.09, 6, 6);
      for (const [rx, ry] of [
        [-0.78, 0.3],
        [0.78, 0.3],
        [-0.78, -0.3],
        [0.78, -0.3],
      ]) {
        const rivet = new THREE.Mesh(rivetGeo, trimBrassMat);
        rivet.position.set(rx, ry, 0.24);
        plateGroup.add(rivet);
      }

      this.group.add(plateGroup);
      this.plates.push({
        id: idx,
        mesh: plateGroup,
        plateMat,
        hp: config.plateHp,
        maxHp: config.plateHp,
        destroyed: false,
        flashTimer: 0,
        radius: 1.12 * config.scale,
        sectorAngle: Math.atan2(py, px),
        worldPos: new THREE.Vector3(),
      });
    });

    // 2 Spinning Side Turbines
    const turbineSides: Array<-1 | 1> = [-1, 1];
    turbineSides.forEach((side, idx) => {
      const socketGroup = new THREE.Group();
      socketGroup.position.set(side * 4.55, 0.15, 0.1);
      this.group.add(socketGroup);

      // Mounting strut stays on boss
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.48, 0.45), hullMat);
      strut.position.set(-side * 0.55, 0, 0);
      socketGroup.add(strut);

      const detachableGroup = new THREE.Group();
      socketGroup.add(detachableGroup);

      const tMat = new THREE.MeshStandardMaterial({
        color: config.brassColor,
        roughness: 0.38,
        metalness: 0.85,
        emissive: 0x1a0b04,
        emissiveIntensity: 0.15,
      });

      const cowling = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 1.35, 12, 1, true),
        tMat
      );
      cowling.rotation.z = Math.PI * 0.5;
      detachableGroup.add(cowling);

      const glowRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.88, 0.1, 8, 16),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      glowRing.rotation.y = Math.PI * 0.5;
      detachableGroup.add(glowRing);

      const fanHub = new THREE.Group();
      const bladeGeo = new THREE.BoxGeometry(0.12, 1.72, 0.24);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(bladeGeo, hullMat);
        blade.rotation.x = (b * Math.PI) / 4;
        fanHub.add(blade);
      }
      detachableGroup.add(fanHub);

      this.turbines.push({
        id: idx,
        side,
        socketGroup,
        detachableGroup,
        fanHub,
        mat: tMat,
        hp: config.turbineHp,
        maxHp: config.turbineHp,
        destroyed: false,
        flashTimer: 0,
        smokeTimer: 0,
        radius: 1.15 * config.scale,
        worldPos: new THREE.Vector3(),
      });
    });

    // 2 Plasma Cannons
    const cannonPositions: Array<[number, number]> = [
      [-1.75, -0.75],
      [1.75, -0.75],
    ];
    cannonPositions.forEach(([cx, cy], idx) => {
      const cGroup = new THREE.Group();
      cGroup.position.set(cx, cy, 1.05);

      const turretBase = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), hullMat);
      cGroup.add(turretBase);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.25, 8), trimBrassMat);
      barrel.rotation.z = -Math.PI * 0.5;
      barrel.position.set(0.55, 0, 0);
      cGroup.add(barrel);

      const chargeMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const chargeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), chargeMat);
      chargeOrb.position.set(1.22, 0, 0);
      cGroup.add(chargeOrb);

      this.group.add(cGroup);
      this.cannons.push({
        id: idx,
        group: cGroup,
        chargeOrb,
        chargeMat,
        cooldown: config.cannonCooldown * (0.6 + idx * 0.55),
        chargeTimer: 0,
        stunTimer: 0,
        salvoLeft: 0,
        salvoDelay: 0,
        radius: 0.72 * config.scale,
        worldPos: new THREE.Vector3(),
      });
    });

    this.group.position.copy(this.pos);
    scene.add(this.group);
    this.syncWorldPositions();
  }

  getBrokenPlateCount(): number {
    let count = 0;
    for (const p of this.plates) if (p.destroyed) count++;
    return count;
  }

  getIntactTurbineCount(): number {
    let count = 0;
    for (const t of this.turbines) if (!t.destroyed) count++;
    return count;
  }

  isCoreFullyExposed(): boolean {
    return this.getBrokenPlateCount() >= 2;
  }

  canHitCoreFromPosition(hitPos: THREE.Vector3): { allowed: boolean; multiplier: number } {
    if (this.isCoreFullyExposed()) {
      return { allowed: true, multiplier: 1.0 };
    }
    const broken = this.plates.filter((p) => p.destroyed);
    if (broken.length === 0) {
      return { allowed: false, multiplier: 0 };
    }
    // Check if hit enters through the angular gap of a broken plate
    const hitAngle = Math.atan2(hitPos.y - this.pos.y, hitPos.x - this.pos.x);
    for (const p of broken) {
      let diff = Math.abs(hitAngle - p.sectorAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < 0.65) {
        return { allowed: true, multiplier: 0.65 };
      }
    }
    return { allowed: false, multiplier: 0 };
  }

  damagePlate(
    plate: ArmorPlate,
    amount: number,
    hitDir: THREE.Vector3,
    vfx: VfxSystem
  ): { broken: boolean; shieldJustDropped: boolean } {
    if (plate.destroyed) return { broken: false, shieldJustDropped: false };

    plate.hp -= amount;
    plate.flashTimer = 0.14;

    if (plate.hp <= 0) {
      plate.destroyed = true;
      // Detach 3D plate mesh in world space so it physically tumbles into the canyon!
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      plate.mesh.getWorldPosition(wp);
      plate.mesh.getWorldQuaternion(wq);
      plate.mesh.getWorldScale(ws);

      this.group.remove(plate.mesh);
      plate.mesh.position.copy(wp);
      plate.mesh.quaternion.copy(wq);
      plate.mesh.scale.copy(ws);

      const impulse = new THREE.Vector3(
        hitDir.x * 5.5 + (Math.random() - 0.5) * 3,
        hitDir.y * 4.5 + 3.2,
        1.2 + Math.random() * 1.5
      );
      vfx.addDebris(plate.mesh, impulse, undefined, 4.0);
      vfx.spawnExplosion(wp, 0xfbbf24, 1.05);

      let shieldJustDropped = false;
      if (!this.coreShieldBroken && this.isCoreFullyExposed()) {
        this.coreShieldBroken = true;
        this.shieldMesh.visible = false;
        shieldJustDropped = true;
        vfx.spawnRing(this.pos, 0x38bdf8, 0.8, 5.2, 0.45);
        vfx.spawnSparks(this.pos, 26, 0x5eead4, 14);
      }
      return { broken: true, shieldJustDropped };
    }

    return { broken: false, shieldJustDropped: false };
  }

  damageTurbine(
    turbine: BossTurbine,
    amount: number,
    hitDir: THREE.Vector3,
    vfx: VfxSystem
  ): boolean {
    if (turbine.destroyed) return false;
    turbine.hp -= amount;
    turbine.flashTimer = 0.14;

    if (turbine.hp <= 0) {
      turbine.destroyed = true;

      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      turbine.detachableGroup.getWorldPosition(wp);
      turbine.detachableGroup.getWorldQuaternion(wq);
      turbine.detachableGroup.getWorldScale(ws);

      turbine.socketGroup.remove(turbine.detachableGroup);
      turbine.detachableGroup.position.copy(wp);
      turbine.detachableGroup.quaternion.copy(wq);
      turbine.detachableGroup.scale.copy(ws);

      const impulse = new THREE.Vector3(
        hitDir.x * 4 + turbine.side * 4.5,
        3.5,
        1.0
      );
      vfx.addDebris(turbine.detachableGroup, impulse, undefined, 4.2);
      vfx.spawnExplosion(wp, 0xf97316, 1.25);

      // Recalculate permanent lean/tilt toward broken turbine side
      this.recalcTilt();
      return true;
    }
    return false;
  }

  damageCore(amount: number, vfx: VfxSystem): boolean {
    if (this.dying) return false;
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.coreFlashTimer = 0.16;

    if (this.coreHp <= 0) {
      this.dying = true;
      this.deathTimer = 2.35;
      this.deathBoomTimer = 0.05;
      vfx.spawnExplosion(this.pos, this.config.coreColor, 1.8);
      return true;
    }
    return false;
  }

  private recalcTilt(): void {
    let tilt = 0;
    for (const t of this.turbines) {
      if (t.destroyed) {
        tilt -= t.side * 0.24;
      }
    }
    this.targetTilt = tilt;
  }

  syncWorldPositions(): void {
    this.group.updateMatrixWorld(true);
    for (const p of this.plates) {
      if (!p.destroyed) {
        p.mesh.getWorldPosition(p.worldPos);
      }
    }
    for (const t of this.turbines) {
      t.socketGroup.getWorldPosition(t.worldPos);
    }
    for (const c of this.cannons) {
      c.group.getWorldPosition(c.worldPos);
    }
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    vfx: VfxSystem,
    onFire: (ev: BossFireEvent) => void,
    onSpawnDrone: (pos: THREE.Vector3) => void
  ): boolean {
    if (this.dying) {
      this.deathTimer -= dt;
      this.deathBoomTimer -= dt;
      this.vel.y -= 7.8 * dt;
      this.pos.addScaledVector(this.vel, dt);
      this.group.position.copy(this.pos);
      this.group.rotation.z += (this.targetTilt >= 0 ? 0.55 : -0.55) * dt;
      this.group.rotation.x += 0.35 * dt;

      if (this.deathBoomTimer <= 0) {
        this.deathBoomTimer = 0.22;
        const offset = new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          (Math.random() - 0.5) * 3.5,
          0.6
        );
        vfx.spawnExplosion(this.pos.clone().add(offset), 0xfb923c, 1.15);
      }
      return this.deathTimer <= 0;
    }

    // Turbine speed penalty: each broken turbine slows boss by 30%
    const intactTurbines = this.getIntactTurbineCount();
    const speedFactor = 0.4 + intactTurbines * 0.3;

    this.orbitPhase += dt * (0.55 + this.config.tier * 0.06) * speedFactor;
    const targetX = Math.cos(this.orbitPhase * 0.85) * 5.2 + 1.8;
    const targetY = Math.sin(this.orbitPhase * 1.35) * 3.4 + 0.8;

    const moveSpd = this.config.moveSpeed * speedFactor;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, (targetX - this.pos.x) * moveSpd * 0.65, dt * 2.5);
    this.vel.y = THREE.MathUtils.lerp(this.vel.y, (targetY - this.pos.y) * moveSpd * 0.65, dt * 2.5);
    this.pos.addScaledVector(this.vel, dt);
    this.pos.z = 0;

    this.tiltAngle = THREE.MathUtils.lerp(this.tiltAngle, this.targetTilt, dt * 3.2);
    this.group.position.copy(this.pos);
    this.group.rotation.z = this.tiltAngle + Math.sin(this.orbitPhase * 2) * 0.035;
    this.group.rotation.y = Math.sin(this.orbitPhase * 0.9) * 0.09;

    // Core pulse & flash
    this.coreMesh.rotation.y += dt * 1.4;
    this.coreMesh.rotation.x += dt * 0.7;
    if (this.coreFlashTimer > 0) {
      this.coreFlashTimer = Math.max(0, this.coreFlashTimer - dt);
      this.coreMat.emissive.setHex(0xffffff);
      this.coreMat.emissiveIntensity = 4.5;
    } else {
      this.coreMat.emissive.setHex(this.config.coreColor);
      this.coreMat.emissiveIntensity =
        (this.isCoreFullyExposed() ? 2.8 : 1.7) + Math.sin(performance.now() * 0.008) * 0.4;
    }
    this.coreLight.intensity = this.isCoreFullyExposed() ? 4.2 : 2.5;

    if (this.shieldMesh.visible) {
      this.shieldMesh.rotation.y -= dt * 0.9;
      this.shieldMesh.rotation.z += dt * 0.45;
    }

    // Armor plates hit flash & crack heat glow
    for (const p of this.plates) {
      if (p.destroyed) continue;
      const dmgRatio = 1 - p.hp / p.maxHp;
      if (p.flashTimer > 0) {
        p.flashTimer = Math.max(0, p.flashTimer - dt);
        p.plateMat.emissive.setHex(0xfffbeb);
        p.plateMat.emissiveIntensity = 2.6;
      } else {
        p.plateMat.emissive.setHex(dmgRatio > 0.35 ? 0xd9480f : 0x220c04);
        p.plateMat.emissiveIntensity = 0.15 + dmgRatio * 1.25;
      }
    }

    // Turbines spin or belch dark smoke when broken
    for (const t of this.turbines) {
      if (!t.destroyed) {
        t.fanHub.rotation.x += dt * 18;
        if (t.flashTimer > 0) {
          t.flashTimer = Math.max(0, t.flashTimer - dt);
          t.mat.emissive.setHex(0xfffbeb);
          t.mat.emissiveIntensity = 2.5;
        } else {
          const dmgRatio = 1 - t.hp / t.maxHp;
          t.mat.emissive.setHex(dmgRatio > 0.3 ? 0xea580c : 0x1a0b04);
          t.mat.emissiveIntensity = 0.15 + dmgRatio * 1.1;
        }
      } else {
        t.smokeTimer -= dt;
        if (t.smokeTimer <= 0) {
          t.smokeTimer = 0.095;
          vfx.spawnSmoke(
            t.worldPos,
            0x1c1519,
            0.55,
            2.4,
            1.15,
            new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.3 + Math.random(), 0)
          );
        }
      }
    }

    this.syncWorldPositions();

    // Plasma cannons aiming, telegraphing & firing
    for (const c of this.cannons) {
      const aimAngle = Math.atan2(
        playerPos.y - c.worldPos.y,
        playerPos.x - c.worldPos.x
      );
      c.group.rotation.z = aimAngle - this.group.rotation.z;

      if (c.stunTimer > 0) {
        c.stunTimer = Math.max(0, c.stunTimer - dt);
        c.chargeTimer = 0;
        c.salvoLeft = 0;
        c.chargeMat.opacity = 0;
        continue;
      }

      if (c.salvoLeft > 0) {
        c.salvoDelay -= dt;
        if (c.salvoDelay <= 0) {
          c.salvoLeft--;
          c.salvoDelay = 0.28;
          const dir = new THREE.Vector3(
            playerPos.x - c.worldPos.x,
            playerPos.y - c.worldPos.y,
            0
          ).normalize();
          const muzzle = c.worldPos.clone().addScaledVector(dir, 1.25 * this.config.scale);
          onFire({ pos: muzzle, dir });
        }
        continue;
      }

      if (c.chargeTimer > 0) {
        c.chargeTimer -= dt;
        const progress = 1 - Math.max(0, c.chargeTimer) / 0.92;
        c.chargeMat.opacity = 0.35 + progress * 0.65;
        c.chargeOrb.scale.setScalar(0.55 + progress * 1.15);
        if (c.chargeTimer <= 0) {
          c.chargeMat.opacity = 0;
          c.salvoLeft = this.config.cannonSalvo;
          c.salvoDelay = 0;
          c.cooldown = this.config.cannonCooldown * (0.88 + Math.random() * 0.28);
        }
      } else {
        c.cooldown -= dt;
        if (c.cooldown <= 0) {
          c.chargeTimer = 0.92;
        }
      }
    }

    // Escort drones spawn
    this.droneTimer -= dt;
    if (this.droneTimer <= 0) {
      this.droneTimer = this.config.droneCooldown;
      const spawnPos = this.pos.clone().add(new THREE.Vector3(0, -2.6 * this.config.scale, 0));
      onSpawnDrone(spawnPos);
    }

    return false;
  }

  dispose(): void {
    this.scene.remove(this.group);
  }
}

export function createPlasmaShell(
  scene: THREE.Scene,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  speed: number,
  damage: number
): PlasmaShell {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff1f2 });
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), coreMat);
  const outer = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 10), outerMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 6, 14), outerMat);
  group.add(core, outer, ring);
  group.position.copy(pos);
  scene.add(group);

  return {
    mesh: group,
    pos: pos.clone(),
    vel: dir.clone().multiplyScalar(speed),
    parried: false,
    damage,
    radius: 0.62,
    life: 5.5,
  };
}

export function createEscortDrone(scene: THREE.Scene, pos: THREE.Vector3): EscortDrone {
  const group = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd49b4b,
    roughness: 0.35,
    metalness: 0.85,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 1), brassMat);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), eyeMat);
  eye.position.set(0, 0, 0.45);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.07, 6, 16), brassMat);
  halo.rotation.x = Math.PI * 0.42;

  group.add(body, eye, halo);
  group.position.copy(pos);
  scene.add(group);

  return {
    mesh: group,
    halo,
    pos: pos.clone(),
    vel: new THREE.Vector3((Math.random() - 0.5) * 4, -3.5, 0),
    launched: false,
    launchTimer: 0,
    hp: 40,
    radius: 0.72,
  };
}
