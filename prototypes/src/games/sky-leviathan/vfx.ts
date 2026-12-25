import * as THREE from 'three';

interface SparkItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: THREE.Vector3;
}

interface SmokeItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface RingItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface DebrisItem {
  object: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  smokeTimer: number;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly sparks: SparkItem[] = [];
  private readonly smokes: SmokeItem[] = [];
  private readonly rings: RingItem[] = [];
  private readonly debris: DebrisItem[] = [];

  private readonly sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  private readonly smokeGeo = new THREE.IcosahedronGeometry(0.32, 1);
  private readonly ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawnSparks(
    pos: THREE.Vector3,
    count: number,
    color = 0xfde047,
    speed = 11,
    spread = 1.0
  ): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      const scale = 0.6 + Math.random() * 1.1;
      mesh.scale.set(scale, scale * 1.8, scale);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.85) * spread;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        Math.sin(angle) * spd + 1.5,
        (Math.random() - 0.5) * spd * 0.55
      );
      const maxLife = 0.28 + Math.random() * 0.34;
      this.sparks.push({
        mesh,
        vel,
        life: maxLife,
        maxLife,
        gravity: -16,
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
      });
    }
  }

  spawnSmoke(
    pos: THREE.Vector3,
    color = 0x2d2428,
    startScale = 0.45,
    endScale = 1.8,
    life = 0.9,
    vel?: THREE.Vector3
  ): void {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);

    const v = vel
      ? vel.clone()
      : new THREE.Vector3(
          (Math.random() - 0.5) * 1.6,
          1.4 + Math.random() * 1.5,
          (Math.random() - 0.5) * 1.1
        );

    this.smokes.push({
      mesh,
      vel: v,
      life,
      maxLife: life,
      startScale,
      endScale,
    });
  }

  spawnRing(
    pos: THREE.Vector3,
    color = 0xfde047,
    startScale = 0.5,
    endScale = 3.2,
    life = 0.32
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y, pos.z + 0.15);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);

    this.rings.push({
      mesh,
      life,
      maxLife: life,
      startScale,
      endScale,
    });
  }

  spawnExplosion(pos: THREE.Vector3, color = 0xfb923c, scale = 1.0): void {
    this.spawnRing(pos, color, 0.5 * scale, 4.2 * scale, 0.36);
    this.spawnRing(pos, 0xfffbeb, 0.3 * scale, 2.5 * scale, 0.24);
    this.spawnSparks(pos, Math.round(18 * scale), 0xfde047, 13 * scale);
    this.spawnSparks(pos, Math.round(10 * scale), color, 9 * scale);
    for (let i = 0; i < Math.round(5 * scale); i++) {
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 0.9 * scale,
        (Math.random() - 0.5) * 0.9 * scale,
        (Math.random() - 0.5) * 0.5
      );
      this.spawnSmoke(
        pos.clone().add(offset),
        i % 2 === 0 ? 0x261d22 : 0x5c2b1e,
        0.55 * scale,
        2.3 * scale,
        0.85 + Math.random() * 0.45
      );
    }
  }

  addDebris(
    object: THREE.Object3D,
    impulse: THREE.Vector3,
    rotVel?: THREE.Vector3,
    life = 3.6
  ): void {
    this.scene.add(object);
    this.debris.push({
      object,
      vel: impulse.clone(),
      rotVel: rotVel
        ? rotVel.clone()
        : new THREE.Vector3(
            (Math.random() - 0.5) * 7,
            (Math.random() - 0.5) * 7,
            (Math.random() - 0.5) * 9
          ),
      life,
      smokeTimer: 0,
    });
  }

  update(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      s.vel.y += s.gravity * dt;
      s.vel.multiplyScalar(Math.pow(0.28, dt));
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      const t = s.life / s.maxLife;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = t;
    }

    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const sm = this.smokes[i];
      sm.life -= dt;
      if (sm.life <= 0) {
        this.scene.remove(sm.mesh);
        (sm.mesh.material as THREE.Material).dispose();
        this.smokes.splice(i, 1);
        continue;
      }
      sm.mesh.position.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(Math.pow(0.55, dt));
      const progress = 1 - sm.life / sm.maxLife;
      const sc = THREE.MathUtils.lerp(sm.startScale, sm.endScale, progress);
      sm.mesh.scale.setScalar(sc);
      (sm.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - progress) * 0.62;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      const sc = THREE.MathUtils.lerp(r.startScale, r.endScale, eased);
      r.mesh.scale.setScalar(sc);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.object);
        this.debris.splice(i, 1);
        continue;
      }
      d.vel.y -= 17.5 * dt;
      d.object.position.addScaledVector(d.vel, dt);
      d.object.rotation.x += d.rotVel.x * dt;
      d.object.rotation.y += d.rotVel.y * dt;
      d.object.rotation.z += d.rotVel.z * dt;

      d.smokeTimer -= dt;
      if (d.smokeTimer <= 0) {
        d.smokeTimer = 0.085;
        this.spawnSmoke(
          d.object.position,
          0x241c20,
          0.32,
          1.3,
          0.65,
          new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.9, 0)
        );
      }
    }
  }

  clearAll(): void {
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.sparks.length = 0;

    for (const sm of this.smokes) {
      this.scene.remove(sm.mesh);
      (sm.mesh.material as THREE.Material).dispose();
    }
    this.smokes.length = 0;

    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;

    for (const d of this.debris) {
      this.scene.remove(d.object);
    }
    this.debris.length = 0;
  }
}
