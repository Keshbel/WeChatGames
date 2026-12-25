import * as THREE from 'three';
import { ForgeState } from './types';
import { VfxSystem } from './vfx';

export const OVERCHARGE_SPEED = 24;
const LINK_COUNT = 5;
const NODE_COUNT = LINK_COUNT + 1;

export class FlailRig {
  readonly nodes: THREE.Vector3[] = [];
  readonly prevNodes: THREE.Vector3[] = [];
  readonly linkMeshes: THREE.Mesh[] = [];
  readonly hammerGroup = new THREE.Group();
  readonly hammerHeadMat: THREE.MeshStandardMaterial;
  readonly hammerRuneMat: THREE.MeshStandardMaterial;
  readonly hammerLight: THREE.PointLight;

  private readonly trailMeshes: THREE.Mesh[] = [];
  private trailIndex = 0;
  private trailTimer = 0;

  readonly velocity = new THREE.Vector3();
  speed = 0;
  isOvercharged = false;
  hitCooldown = 0;

  private readonly scene: THREE.Scene;
  private readonly baseSegLen: number;
  private readonly sideOffset: number;

  constructor(scene: THREE.Scene, startPos: THREE.Vector3, sideOffset = 0) {
    this.scene = scene;
    this.baseSegLen = 0.88;
    this.sideOffset = sideOffset;

    for (let i = 0; i < NODE_COUNT; i++) {
      const p = new THREE.Vector3(
        startPos.x + sideOffset * 0.4,
        startPos.y - i * this.baseSegLen,
        0
      );
      this.nodes.push(p);
      this.prevNodes.push(p.clone());
    }

    const linkGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.72, 6);
    const linkMat = new THREE.MeshStandardMaterial({
      color: 0x6b5b52,
      roughness: 0.48,
      metalness: 0.82,
    });

    for (let i = 0; i < LINK_COUNT; i++) {
      const link = new THREE.Mesh(linkGeo, linkMat);
      scene.add(link);
      this.linkMeshes.push(link);
    }

    // Spiked 3D Brass & Iron Hammer Head
    this.hammerHeadMat = new THREE.MeshStandardMaterial({
      color: 0xb88642,
      roughness: 0.32,
      metalness: 0.85,
      emissive: 0x3b1e06,
      emissiveIntensity: 0.25,
    });
    this.hammerRuneMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.4,
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), this.hammerHeadMat);
    this.hammerGroup.add(core);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.11, 8, 16), this.hammerRuneMat);
    this.hammerGroup.add(band);

    const spikeGeo = new THREE.ConeGeometry(0.18, 0.56, 5);
    const spikeDirs: Array<[number, number, number]> = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [sx, sy, sz] of spikeDirs) {
      const spike = new THREE.Mesh(spikeGeo, this.hammerHeadMat);
      spike.position.set(sx * 0.62, sy * 0.62, sz * 0.62);
      spike.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(sx, sy, sz)
      );
      this.hammerGroup.add(spike);
    }

    this.hammerLight = new THREE.PointLight(0xfbbf24, 0.6, 8);
    this.hammerGroup.add(this.hammerLight);

    scene.add(this.hammerGroup);

    // Pre-allocate glowing 3D spark trail beads
    const trailGeo = new THREE.SphereGeometry(0.26, 8, 8);
    for (let i = 0; i < 12; i++) {
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(trailGeo, tMat);
      m.visible = false;
      scene.add(m);
      this.trailMeshes.push(m);
    }
  }

  get headPos(): THREE.Vector3 {
    return this.nodes[NODE_COUNT - 1];
  }

  getHammerRadius(forge: ForgeState): number {
    return 0.78 * (1 + forge.levels.heavy_hammer * 0.13);
  }

  applyWhipImpulse(dirX: number, dirY: number, strength: number): void {
    const tip = this.prevNodes[NODE_COUNT - 1];
    // Perpendicular whip kick + forward pull
    const perpX = -dirY * (this.sideOffset >= 0 ? 1 : -1);
    const perpY = dirX * (this.sideOffset >= 0 ? 1 : -1);
    tip.x -= (dirX * 0.45 + perpX * 0.72) * strength;
    tip.y -= (dirY * 0.45 + perpY * 0.72) * strength;
  }

  bounceBack(normalX: number, normalY: number, push = 0.42): void {
    const head = this.nodes[NODE_COUNT - 1];
    const prev = this.prevNodes[NODE_COUNT - 1];
    head.x += normalX * push;
    head.y += normalY * push;
    prev.x = head.x - normalX * 0.14;
    prev.y = head.y - normalY * 0.14;
  }

  update(
    dt: number,
    anchorPos: THREE.Vector3,
    forge: ForgeState,
    vfx: VfxSystem
  ): void {
    if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);

    const segLen = this.baseSegLen * (1 + forge.levels.long_chain * 0.18);
    const subSteps = 6;
    const subDt = dt / subSteps;
    const damping = 0.9965;
    const gravityY = -9.5;

    const oldHeadX = this.headPos.x;
    const oldHeadY = this.headPos.y;

    for (let step = 0; step < subSteps; step++) {
      this.nodes[0].set(anchorPos.x + this.sideOffset * 0.35, anchorPos.y - 0.15, 0);
      this.prevNodes[0].copy(this.nodes[0]);

      for (let i = 1; i < NODE_COUNT; i++) {
        const cur = this.nodes[i];
        const prev = this.prevNodes[i];
        const vx = (cur.x - prev.x) * damping;
        const vy = (cur.y - prev.y) * damping;
        prev.copy(cur);
        cur.x += vx;
        cur.y += vy + gravityY * subDt * subDt;
        cur.z = 0;
      }

      // Distance constraints
      for (let iter = 0; iter < 5; iter++) {
        this.nodes[0].set(anchorPos.x + this.sideOffset * 0.35, anchorPos.y - 0.15, 0);
        for (let i = 0; i < LINK_COUNT; i++) {
          const a = this.nodes[i];
          const b = this.nodes[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (dist - segLen) / dist;
          if (i === 0) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else {
            const wA = i === LINK_COUNT - 1 ? 0.68 : 0.5;
            const wB = 1 - wA;
            a.x += dx * diff * wA;
            a.y += dy * diff * wA;
            b.x -= dx * diff * wB;
            b.y -= dy * diff * wB;
          }
        }
      }
    }

    const invDt = dt > 0.0001 ? 1 / dt : 60;
    this.velocity.set(
      (this.headPos.x - oldHeadX) * invDt,
      (this.headPos.y - oldHeadY) * invDt,
      0
    );
    this.speed = Math.hypot(this.velocity.x, this.velocity.y);
    this.isOvercharged = this.speed >= OVERCHARGE_SPEED;

    // Position 3D chain link meshes
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    for (let i = 0; i < LINK_COUNT; i++) {
      const a = this.nodes[i];
      const b = this.nodes[i + 1];
      const mesh = this.linkMeshes[i];
      mesh.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 0);
      dir.subVectors(b, a);
      const len = dir.length() || 0.01;
      mesh.scale.set(1, len / 0.72, 1);
      dir.normalize();
      mesh.quaternion.setFromUnitVectors(up, dir);
    }

    // Position & orient hammer head
    const hammerScale = 1 + forge.levels.heavy_hammer * 0.14;
    const heat = THREE.MathUtils.clamp((this.speed - 11) / (OVERCHARGE_SPEED - 11), 0, 1);
    const pulse = this.isOvercharged ? 1 + Math.sin(performance.now() * 0.025) * 0.07 : 1;
    this.hammerGroup.position.copy(this.headPos);
    this.hammerGroup.scale.setScalar(hammerScale * pulse);
    this.hammerGroup.rotation.z += (2.5 + this.speed * 0.35) * dt;
    this.hammerGroup.rotation.x += (1.2 + this.speed * 0.12) * dt;

    const hasFire = forge.levels.fire_stone > 0;
    if (this.isOvercharged) {
      this.hammerHeadMat.emissive.setHex(hasFire ? 0xff6b1a : 0xfff3b0);
      this.hammerHeadMat.emissiveIntensity = 1.65;
      this.hammerRuneMat.emissive.setHex(0xffffff);
      this.hammerRuneMat.emissiveIntensity = 2.6;
      this.hammerLight.color.setHex(hasFire ? 0xff7b29 : 0xfff3b0);
      this.hammerLight.intensity = 3.2;
    } else {
      this.hammerHeadMat.emissive.setHex(0x8a4208);
      this.hammerHeadMat.emissiveIntensity = 0.22 + heat * 0.75;
      this.hammerRuneMat.emissive.setHex(0xf59e0b);
      this.hammerRuneMat.emissiveIntensity = 0.8 + heat * 1.1;
      this.hammerLight.color.setHex(0xfbbf24);
      this.hammerLight.intensity = 0.5 + heat * 1.4;
    }

    // Update 3D trail beads
    this.trailTimer -= dt;
    if (this.speed > 13 && this.trailTimer <= 0) {
      this.trailTimer = 0.018;
      const bead = this.trailMeshes[this.trailIndex];
      this.trailIndex = (this.trailIndex + 1) % this.trailMeshes.length;
      bead.visible = true;
      bead.position.copy(this.headPos);
      bead.scale.setScalar(this.isOvercharged ? 1.25 * hammerScale : 0.72 * hammerScale);
      const mat = bead.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        this.isOvercharged ? (hasFire ? 0xff8c2b : 0xfffbeb) : 0xfbbf24
      );
      mat.opacity = this.isOvercharged ? 0.85 : 0.45;

      if (this.isOvercharged && Math.random() < 0.65) {
        vfx.spawnSparks(
          this.headPos,
          2,
          hasFire ? 0xff7b29 : 0xfff3b0,
          4.5,
          0.6
        );
      }
    }

    for (const bead of this.trailMeshes) {
      if (!bead.visible) continue;
      const mat = bead.material as THREE.MeshBasicMaterial;
      mat.opacity -= dt * 3.8;
      bead.scale.multiplyScalar(Math.pow(0.18, dt));
      if (mat.opacity <= 0.02) {
        bead.visible = false;
      }
    }
  }

  dispose(): void {
    for (const link of this.linkMeshes) {
      this.scene.remove(link);
    }
    this.scene.remove(this.hammerGroup);
    for (const bead of this.trailMeshes) {
      this.scene.remove(bead);
      (bead.material as THREE.Material).dispose();
    }
  }
}

export class PlayerGyroCraft {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3(-8.5, 0, 0);
  readonly vel = new THREE.Vector3();
  readonly flails: FlailRig[] = [];

  hp = 100;
  maxHp = 100;
  invulnTimer = 0;
  dashCooldown = 0;
  dashMaxCooldown = 1.35;
  private exhaustTimer = 0;

  private readonly rotorHub = new THREE.Group();
  private readonly thrusterFlame: THREE.Mesh;
  private readonly cockpitLight: THREE.PointLight;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd49b4b,
      roughness: 0.34,
      metalness: 0.82,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x3b3036,
      roughness: 0.55,
      metalness: 0.75,
    });
    const cockpitMat = new THREE.MeshStandardMaterial({
      color: 0x38f2d8,
      emissive: 0x14b8a6,
      emissiveIntensity: 1.5,
      roughness: 0.15,
      metalness: 0.25,
    });

    // Main brass hull
    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 1), brassMat);
    hull.scale.set(1.22, 0.82, 0.92);
    this.group.add(hull);

    // Armored nose ring
    const nose = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.11, 8, 16), darkIronMat);
    nose.rotation.y = Math.PI * 0.5;
    nose.position.x = 0.22;
    this.group.add(nose);

    // Glowing turquoise cockpit dome
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), cockpitMat);
    cockpit.position.set(0.18, 0.16, 0.24);
    this.group.add(cockpit);

    // Side stabilizer winglets
    const wingGeo = new THREE.BoxGeometry(0.55, 0.1, 1.35);
    const wings = new THREE.Mesh(wingGeo, brassMat);
    wings.position.set(-0.22, -0.05, 0);
    this.group.add(wings);

    // Engine thruster bell & flame
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.5, 10), darkIronMat);
    bell.rotation.z = Math.PI * 0.5;
    bell.position.set(-0.85, 0, 0);
    this.group.add(bell);

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38f2d8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.thrusterFlame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 8), flameMat);
    this.thrusterFlame.rotation.z = Math.PI * 0.5;
    this.thrusterFlame.position.set(-1.3, 0, 0);
    this.group.add(this.thrusterFlame);

    // Spinning top rotor mast + 3 blades
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.58, 8), darkIronMat);
    mast.position.set(0, 0.65, 0);
    this.group.add(mast);

    this.rotorHub.position.set(0, 0.94, 0);
    const bladeGeo = new THREE.BoxGeometry(2.1, 0.04, 0.16);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(bladeGeo, brassMat);
      blade.rotation.y = (i * Math.PI) / 3;
      this.rotorHub.add(blade);
    }
    this.group.add(this.rotorHub);

    this.cockpitLight = new THREE.PointLight(0x2dd4bf, 2.2, 14);
    this.cockpitLight.position.set(0, 0.2, 0.8);
    this.group.add(this.cockpitLight);

    this.group.position.copy(this.pos);
    scene.add(this.group);

    this.flails.push(new FlailRig(scene, this.pos, 0));
  }

  syncFlailCount(forge: ForgeState): void {
    const desired = forge.levels.second_chain > 0 ? 2 : 1;
    while (this.flails.length < desired) {
      this.flails.push(new FlailRig(this.scene, this.pos, -1));
    }
    while (this.flails.length > desired) {
      const removed = this.flails.pop();
      removed?.dispose();
    }
  }

  reset(forge: ForgeState): void {
    this.hp = this.maxHp;
    this.invulnTimer = 0;
    this.dashCooldown = 0;
    this.pos.set(-8.5, 0, 0);
    this.vel.set(0, 0, 0);
    this.group.position.copy(this.pos);
    this.group.visible = true;

    for (const f of this.flails) f.dispose();
    this.flails.length = 0;
    this.flails.push(new FlailRig(this.scene, this.pos, 0));
    this.syncFlailCount(forge);
  }

  tryWhipDash(targetWorld: THREE.Vector3, forge: ForgeState, vfx: VfxSystem): boolean {
    if (this.dashCooldown > 0) return false;
    const cdMult = Math.max(0.4, 1 - forge.levels.jet_dash * 0.2);
    this.dashMaxCooldown = 1.35 * cdMult;
    this.dashCooldown = this.dashMaxCooldown;
    this.invulnTimer = Math.max(this.invulnTimer, 0.24);

    let dx = targetWorld.x - this.pos.x;
    let dy = targetWorld.y - this.pos.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.25) {
      dx /= len;
      dy /= len;
    } else if (this.vel.length() > 0.5) {
      dx = this.vel.x / this.vel.length();
      dy = this.vel.y / this.vel.length();
    } else {
      dx = 1;
      dy = 0;
    }

    const dashBoost = 24 + forge.levels.jet_dash * 4.5;
    this.vel.x += dx * dashBoost;
    this.vel.y += dy * dashBoost;

    for (const flail of this.flails) {
      flail.applyWhipImpulse(dx, dy, 0.62 + forge.levels.jet_dash * 0.14);
    }

    vfx.spawnRing(this.pos, 0x38f2d8, 0.4, 2.3, 0.25);
    vfx.spawnSparks(this.pos, 10, 0x5eead4, 9);
    return true;
  }

  takeDamage(amount: number, knockX: number, knockY: number, vfx: VfxSystem): boolean {
    if (this.invulnTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.85;
    this.vel.x += knockX;
    this.vel.y += knockY;
    vfx.spawnSparks(this.pos, 14, 0xf87171, 10);
    vfx.spawnRing(this.pos, 0xf87171, 0.4, 2.5, 0.28);
    return true;
  }

  getMaxHammerSpeed(): number {
    let best = 0;
    for (const f of this.flails) {
      if (f.speed > best) best = f.speed;
    }
    return best;
  }

  update(
    dt: number,
    targetWorld: THREE.Vector3,
    forge: ForgeState,
    vfx: VfxSystem,
    boundsX: number,
    boundsY: number
  ): void {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.group.visible = Math.floor(this.invulnTimer * 20) % 2 === 0;
    } else {
      this.group.visible = true;
    }

    if (this.dashCooldown > 0) {
      this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    }

    // Spring-follow mouse/touch pointer on XY battle plane
    const accel = 46 + forge.levels.jet_dash * 8;
    const dx = targetWorld.x - this.pos.x;
    const dy = targetWorld.y - this.pos.y;
    this.vel.x += dx * accel * dt;
    this.vel.y += dy * accel * dt;

    // Velocity damping
    const drag = Math.pow(0.0085, dt);
    this.vel.x *= drag;
    this.vel.y *= drag;

    const maxSpeed = 24 + forge.levels.jet_dash * 3.2;
    const spd = Math.hypot(this.vel.x, this.vel.y);
    if (spd > maxSpeed) {
      const k = maxSpeed / spd;
      this.vel.x *= k;
      this.vel.y *= k;
    }

    this.pos.x = THREE.MathUtils.clamp(this.pos.x + this.vel.x * dt, -boundsX, boundsX);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y + this.vel.y * dt, -boundsY, boundsY);
    this.pos.z = 0;

    this.group.position.copy(this.pos);

    // Banking & tilting with velocity
    const targetRotZ = THREE.MathUtils.clamp(this.vel.y * 0.045, -0.55, 0.55);
    const targetRotX = THREE.MathUtils.clamp(-this.vel.y * 0.03, -0.4, 0.4);
    const targetRotY = this.vel.x < -1.5 ? Math.PI : 0;
    this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, targetRotZ, Math.min(1, dt * 10));
    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, targetRotX, Math.min(1, dt * 10));
    this.group.rotation.y = THREE.MathUtils.lerp(
      this.group.rotation.y,
      targetRotY * 0.22 + THREE.MathUtils.clamp(this.vel.x * 0.035, -0.45, 0.45),
      Math.min(1, dt * 8)
    );

    // Spin top rotor
    this.rotorHub.rotation.y += (24 + spd * 0.9) * dt;

    // Thruster flame scale & cockpit light pulse
    const flameScale = 0.75 + Math.min(1.4, spd * 0.065) + Math.sin(performance.now() * 0.04) * 0.14;
    this.thrusterFlame.scale.set(1, flameScale, 1);
    this.cockpitLight.intensity = 2.0 + Math.min(1.6, spd * 0.08);

    // Exhaust smoke puffs
    this.exhaustTimer -= dt;
    if (this.exhaustTimer <= 0) {
      this.exhaustTimer = spd > 10 ? 0.065 : 0.14;
      const exhaustPos = this.pos.clone().add(new THREE.Vector3(-0.95, -0.05, -0.1));
      vfx.spawnSmoke(
        exhaustPos,
        0x5a4c52,
        0.22,
        0.75,
        0.52,
        new THREE.Vector3(-this.vel.x * 0.12 - 1.2, 0.65, 0)
      );
    }

    // Update physical Verlet flail(s)
    for (const flail of this.flails) {
      flail.update(dt, this.pos, forge, vfx);
    }
  }
}
