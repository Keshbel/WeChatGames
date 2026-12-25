import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BREACH_Z, CORRIDOR_HALF_W, ORB_META, PLAYER_Z } from './config3d';
import type { AdaptiveAudioEngine } from './audio';
import type { Corridor3DEngine } from './engine3d';
import type { Enemy3DKind } from './types3d';

function createStoneFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#131722';
  ctx.fillRect(0, 0, 512, 512);

  // Carved stone slabs
  const rows = 4;
  const cols = 4;
  const cw = 512 / cols;
  const ch = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const ox = (r % 2) * (cw * 0.5);
      const x = (col * cw + ox) % 512;
      const y = r * ch;
      const shade = 19 + ((r * 7 + col * 13) % 10);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 13})`;
      ctx.fillRect(x + 3, y + 3, cw - 6, ch - 6);
      if (x + cw > 512) {
        ctx.fillRect(x - 512 + 3, y + 3, cw - 6, ch - 6);
      }
    }
  }

  // Subtle carved stone mortar & faint rune seam
  ctx.strokeStyle = 'rgba(42, 74, 96, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * ch);
    ctx.lineTo(512, i * ch);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(72, 220, 255, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 12);
  return tex;
}

export class Catacomb3DRenderer {
  public renderer!: THREE.WebGLRenderer;
  public camera!: THREE.PerspectiveCamera;
  public scene!: THREE.Scene;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;

  // Crisp 2D HUD projection overlay for HP numbers, Gate labels, Floating damage
  private labelCanvas!: HTMLCanvasElement;
  private labelCtx!: CanvasRenderingContext2D;

  private floorTex!: THREE.CanvasTexture;
  private arches: THREE.Group[] = [];
  private brazierLights: THREE.PointLight[] = [];
  private brazierMats: THREE.MeshStandardMaterial[] = [];
  private hemiLight!: THREE.HemisphereLight;
  private heroLight!: THREE.PointLight;

  private heroGroup!: THREE.Group;
  private heroBodyMat!: THREE.MeshStandardMaterial;
  private heroShieldMeshes: THREE.Mesh[] = [];
  private aimLine!: THREE.Line;
  private godBeamGroup!: THREE.Group;
  private breachMat!: THREE.MeshBasicMaterial;

  // Dynamic entity pools/maps
  private enemyMeshes: Map<number, { group: THREE.Group; mat: THREE.MeshStandardMaterial }> = new Map();
  private orbMeshes: Map<number, THREE.Mesh> = new Map();
  private enemyShotMeshes: Map<number, THREE.Mesh> = new Map();
  private gateMeshes: Map<number, { group: THREE.Group; panelMat: THREE.MeshBasicMaterial; bar: THREE.Mesh }> = new Map();
  private gemMeshes: Map<number, THREE.Mesh> = new Map();
  private debrisPool: THREE.Mesh[] = [];
  private ringPool: THREE.Mesh[] = [];
  private arcLines: THREE.Line[] = [];
  private telegraphPool: THREE.Mesh[] = [];
  private wallFlashPool: THREE.Mesh[] = [];

  // Shared geometries for silky 60 FPS GPU instancing/reuse
  private geoOrb = new THREE.IcosahedronGeometry(1, 2);
  private geoImp = new THREE.OctahedronGeometry(1, 0);
  private geoGolem = new THREE.BoxGeometry(1.9, 1.9, 1.9);
  private geoObelisk = new THREE.ConeGeometry(0.9, 2.6, 5);
  private geoJugg = new THREE.ConeGeometry(1.0, 2.4, 4);
  private geoBoss = new THREE.IcosahedronGeometry(2.2, 1);
  private geoBossRing = new THREE.TorusGeometry(3.2, 0.22, 8, 28);
  private geoEnemyShot = new THREE.OctahedronGeometry(1, 0);
  private geoGem = new THREE.OctahedronGeometry(0.36, 0);
  private geoDebris = new THREE.TetrahedronGeometry(1, 0);
  private geoRing = new THREE.RingGeometry(0.78, 1.0, 28);

  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ndc = new THREE.Vector2();
  private hitPt = new THREE.Vector3();
  private projVec = new THREE.Vector3();

  public init(container: HTMLElement): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070912);
    this.scene.fog = new THREE.FogExp2(0x070912, 0.022);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 130);
    // Iconic ~34° angled 3rd-person corridor perspective (KORRIDOR × BALL x PIT!)
    this.camera.position.set(0, 12.2, 20.6);
    this.camera.lookAt(0, 0.6, -9.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.id = 'game-canvas';
    container.prepend(this.renderer.domElement);

    // 2D overlay canvas strictly for sharp floating labels / HP / gate numbers
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.id = 'label-canvas';
    this.labelCtx = this.labelCanvas.getContext('2d')!;
    this.renderer.domElement.after(this.labelCanvas);

    // Post-processing with real UnrealBloomPass!
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.72, // strength
      0.42, // radius
      0.32  // threshold
    );
    this.composer.addPass(this.bloom);

    this.buildLighting();
    this.buildCatacombEnvironment();
    this.buildHeroMesh();
    this.buildAimAndBeam();
    this.initPools();
    this.resize();
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0x5288b8, 0x161224, 1.05);
    this.scene.add(this.hemiLight);

    const dir = new THREE.DirectionalLight(0xa8d8ff, 1.15);
    dir.position.set(8, 24, 16);
    this.scene.add(dir);

    this.heroLight = new THREE.PointLight(0x4ff7ff, 12, 18, 1.6);
    this.heroLight.position.set(0, 2.5, PLAYER_Z);
    this.scene.add(this.heroLight);
  }

  private buildCatacombEnvironment(): void {
    // 1) Carved Stone Floor
    this.floorTex = createStoneFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      roughness: 0.62,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR_HALF_W * 2 + 1.2, 84), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -18);
    this.scene.add(floor);

    // 2) Continuous Dark Stone Side Walls + Glowing Bounce Rails
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x141824, roughness: 0.85, metalness: 0.15 });
    const railMat = new THREE.MeshBasicMaterial({ color: 0x2688a8, transparent: true, opacity: 0.65 });
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.5, 86), wallMat);
      wall.position.set(side * (CORRIDOR_HALF_W + 0.8), 4.25, -18);
      this.scene.add(wall);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 86), railMat);
      rail.position.set(side * (CORRIDOR_HALF_W - 0.05), 0.95, -18);
      this.scene.add(rail);
    }

    // 3) Glowing Red Breach Line across floor near player
    this.breachMat = new THREE.MeshBasicMaterial({ color: 0xff2b4e, transparent: true, opacity: 0.65 });
    const breachMesh = new THREE.Mesh(new THREE.BoxGeometry(CORRIDOR_HALF_W * 2, 0.08, 0.22), this.breachMat);
    breachMesh.position.set(0, 0.06, BREACH_Z);
    this.scene.add(breachMesh);

    // 4) 9 Scrolling Monolithic 3D Catacomb Stone Pillars & Open-Top Vault Spurs + Rune Braziers!
    // Open-top vaulted ribs keep the camera sightline to the entire 3D horde 100% unobstructed!
    const pillarGeo = new THREE.BoxGeometry(1.6, 8.2, 1.8);
    const spurGeo = new THREE.BoxGeometry(2.4, 0.9, 1.4);
    const brazierGeo = new THREE.OctahedronGeometry(0.48, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.78, metalness: 0.22 });

    for (let i = 0; i < 9; i++) {
      const arch = new THREE.Group();
      const leftP = new THREE.Mesh(pillarGeo, stoneMat);
      leftP.position.set(-CORRIDOR_HALF_W - 0.35, 4.1, 0);
      const rightP = new THREE.Mesh(pillarGeo, stoneMat);
      rightP.position.set(CORRIDOR_HALF_W + 0.35, 4.1, 0);

      // Angled broken gothic vault spurs framing left & right edges without blocking the center!
      const leftSpur = new THREE.Mesh(spurGeo, stoneMat);
      leftSpur.position.set(-CORRIDOR_HALF_W + 0.55, 7.6, 0);
      leftSpur.rotation.z = 0.42;
      const rightSpur = new THREE.Mesh(spurGeo, stoneMat);
      rightSpur.position.set(CORRIDOR_HALF_W - 0.55, 7.6, 0);
      rightSpur.rotation.z = -0.42;

      const bMat = new THREE.MeshStandardMaterial({
        color: 0xffaa44,
        emissive: 0xff8822,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      this.brazierMats.push(bMat);

      const leftB = new THREE.Mesh(brazierGeo, bMat);
      leftB.position.set(-CORRIDOR_HALF_W + 0.55, 3.6, 0);
      const rightB = new THREE.Mesh(brazierGeo, bMat);
      rightB.position.set(CORRIDOR_HALF_W - 0.55, 3.6, 0);

      arch.add(leftP, rightP, leftSpur, rightSpur, leftB, rightB);

      // Add real dynamic point lights on every 3rd arch for rich dramatic shadows!
      if (i % 3 === 0) {
        const pt = new THREE.PointLight(0xff8c38, 16, 26, 1.5);
        pt.position.set(0, 5.2, 0);
        arch.add(pt);
        this.brazierLights.push(pt);
      }

      arch.position.z = -48 + i * 8;
      this.scene.add(arch);
      this.arches.push(arch);
    }
  }

  private buildHeroMesh(): void {
    this.heroGroup = new THREE.Group();

    // Sleek obsidian-and-cyan floating rune construct
    this.heroBodyMat = new THREE.MeshStandardMaterial({
      color: 0x1b2c3d,
      emissive: 0x1688a8,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.7,
    });
    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), this.heroBodyMat);
    hull.scale.set(1.05, 0.75, 1.35);
    hull.position.y = 1.0;

    // Bright cyan inner core
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xaefcff })
    );
    core.position.y = 1.15;

    // Forward aiming rune barrel
    const barrel = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 1.2, 6),
      new THREE.MeshBasicMaterial({ color: 0x52f7ff })
    );
    barrel.rotation.x = -Math.PI / 2;
    barrel.position.set(0, 1.0, -1.05);

    this.heroGroup.add(hull, core, barrel);

    // Diegetic 3D Shield HP Arcs orbiting hero's base!
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(
        new THREE.RingGeometry(1.38, 1.62, 10, 1, 0, Math.PI * 0.35),
        new THREE.MeshBasicMaterial({ color: 0x38f7c4, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      seg.rotation.x = -Math.PI / 2;
      seg.position.y = 0.14;
      this.heroGroup.add(seg);
      this.heroShieldMeshes.push(seg);
    }

    this.heroGroup.position.set(0, 0, PLAYER_Z);
    this.scene.add(this.heroGroup);
  }

  private buildAimAndBeam(): void {
    // Glowing 3D Bank-Shot Aim Line (shows reflection off 3D stone walls!)
    const aimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const aimMat = new THREE.LineBasicMaterial({ color: 0x5cf7ff, transparent: true, opacity: 0.55 });
    this.aimLine = new THREE.Line(aimGeo, aimMat);
    this.scene.add(this.aimLine);

    // Massive 3D Golden God-Mode Mega-Beam!
    this.godBeamGroup = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.75, 58, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb838, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    outer.rotation.x = Math.PI / 2;
    outer.position.set(0, 1.1, -29);

    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 58, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    inner.rotation.x = Math.PI / 2;
    inner.position.set(0, 1.1, -29);

    this.godBeamGroup.add(outer, inner);
    this.godBeamGroup.visible = false;
    this.scene.add(this.godBeamGroup);
  }

  private initPools(): void {
    for (let i = 0; i < 220; i++) {
      const m = new THREE.Mesh(
        this.geoDebris,
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.65, roughness: 0.4 })
      );
      m.visible = false;
      this.scene.add(m);
      this.debrisPool.push(m);
    }

    for (let i = 0; i < 40; i++) {
      const r = new THREE.Mesh(
        this.geoRing,
        new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
      );
      r.rotation.x = -Math.PI / 2;
      r.visible = false;
      this.scene.add(r);
      this.ringPool.push(r);
    }

    for (let i = 0; i < 36; i++) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x66ddff, transparent: true }));
      l.visible = false;
      this.scene.add(l);
      this.arcLines.push(l);
    }

    for (let i = 0; i < 12; i++) {
      const t = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 56),
        new THREE.MeshBasicMaterial({ color: 0xff3b28, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
      );
      t.rotation.x = -Math.PI / 2;
      t.position.y = 0.08;
      t.visible = false;
      this.scene.add(t);
      this.telegraphPool.push(t);
    }

    for (let i = 0; i < 18; i++) {
      const wf = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x4ff7ff, transparent: true, opacity: 0.7 })
      );
      wf.scale.set(0.25, 1.2, 1.8);
      wf.visible = false;
      this.scene.add(wf);
      this.wallFlashPool.push(wf);
    }
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.labelCanvas.width = Math.floor(w * dpr);
    this.labelCanvas.height = Math.floor(h * dpr);
    this.labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public screenToFloor(clientX: number, clientY: number): { x: number; z: number } | null {
    this.ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.floorPlane, this.hitPt)) {
      return { x: this.hitPt.x, z: this.hitPt.z };
    }
    return null;
  }

  private projectToScreen(x: number, y: number, z: number): { sx: number; sy: number; visible: boolean } {
    this.projVec.set(x, y, z).project(this.camera);
    const sx = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    return { sx, sy, visible: this.projVec.z < 1 && this.projVec.z > -1 };
  }

  public render(engine: Corridor3DEngine, audio: AdaptiveAudioEngine): void {
    const beat = audio.getBeatPulse();
    const isGod = engine.godModeTimer > 0;
    const isRiser = engine.godRiserTimer > 0;
    const t = engine.elapsed;

    // 1) Dynamic Camera FOV Warp + Banking + Shake!
    const targetFov = isGod ? 72 + beat * 4.5 : isRiser ? 50 : 56 + beat * 1.2;
    this.camera.fov += (targetFov - this.camera.fov) * 0.12;
    this.camera.updateProjectionMatrix();

    const shakeX = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    const shakeY = engine.shake > 0 ? (Math.random() - 0.5) * engine.shake : 0;
    this.camera.position.x += (engine.hero.x * 0.24 - this.camera.position.x) * 0.1;
    this.camera.position.set(this.camera.position.x + shakeX, 12.2 + shakeY, 20.6);
    this.camera.lookAt(engine.hero.x * 0.14, 0.7, -9.5);

    // 2) Scroll 3D Catacomb Floor & Arches!
    const scrollSpd = isGod ? 0.52 : 0.16;
    this.floorTex.offset.y += scrollSpd * 0.25;
    for (const arch of this.arches) {
      arch.position.z += scrollSpd * 0.9;
      if (arch.position.z > 22) arch.position.z -= 72;
    }

    // Dynamic Catacomb Lighting & Bloom synced to Bass Beat + God Mode!
    this.bloom.strength = isGod ? 1.15 + beat * 0.45 : 0.68 + beat * 0.2;
    const brazierCol = isGod ? 0xffd24c : 0xff7e26;
    for (const m of this.brazierMats) {
      m.emissive.setHex(brazierCol);
      m.emissiveIntensity = isGod ? 3.2 + beat * 2.0 : 1.6 + beat * 1.2;
    }
    for (const l of this.brazierLights) {
      l.color.setHex(brazierCol);
      l.intensity = isGod ? 28 + beat * 18 : 14 + beat * 6;
    }
    this.heroLight.color.setHex(isGod ? 0xffd15c : 0x4ff7ff);
    this.heroLight.position.set(engine.hero.x, 2.4, engine.hero.z);

    // 3) Sync Hero 3D Mesh + Diegetic Shield Ring
    const h = engine.hero;
    const blink = !isGod && h.invulnTimer > 0 && Math.floor(h.invulnTimer * 18) % 2 === 0;
    this.heroGroup.visible = !blink;
    this.heroGroup.position.set(h.x, 0, h.z + h.recoil * 0.3);
    this.heroGroup.rotation.y = -h.aimAngle;
    this.heroGroup.rotation.z = -h.vx * 0.018;
    this.heroBodyMat.emissive.setHex(isGod ? 0xffbb33 : 0x1688a8);
    this.heroBodyMat.emissiveIntensity = isGod ? 2.4 : 0.9;

    // Diegetic Shield Arcs
    const segSpan = (Math.PI * 2) / h.maxHp;
    for (let i = 0; i < this.heroShieldMeshes.length; i++) {
      const seg = this.heroShieldMeshes[i];
      if (i < h.maxHp) {
        seg.visible = true;
        seg.rotation.z = i * segSpan + t * 0.5;
        const mat = seg.material as THREE.MeshBasicMaterial;
        mat.color.setHex(isGod ? 0xffe875 : i < h.hp ? (h.hp === 1 ? 0xff4060 : 0x38f7c4) : 0x203542);
        mat.opacity = i < h.hp ? 0.92 : 0.25;
      } else {
        seg.visible = false;
      }
    }

    // 4) Update 3D Bank-Shot Aim Line (shows exact wall reflection!)
    this.aimLine.visible = engine.mode === 'playing';
    if (this.aimLine.visible) {
      const posAttr = this.aimLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const sx = h.x;
      const sz = h.z - 0.9;
      let dx = Math.sin(h.aimAngle);
      let dz = -Math.cos(h.aimAngle);
      const wallX = CORRIDOR_HALF_W - 0.35;
      let dist1 = 36;
      let hitWall = false;
      if (dx < -0.001) {
        const dL = (-wallX - sx) / dx;
        if (dL > 0 && dL < dist1) {
          dist1 = dL;
          hitWall = true;
        }
      } else if (dx > 0.001) {
        const dR = (wallX - sx) / dx;
        if (dR > 0 && dR < dist1) {
          dist1 = dR;
          hitWall = true;
        }
      }
      const mx = sx + dx * dist1;
      const mz = sz + dz * dist1;
      const rem = hitWall ? 22 : 0;
      const ex = mx + (hitWall ? -dx * rem : 0);
      const ez = mz + dz * rem;

      posAttr.setXYZ(0, sx, 0.85, sz);
      posAttr.setXYZ(1, mx, 0.85, mz);
      posAttr.setXYZ(2, ex, 0.85, ez);
      posAttr.needsUpdate = true;
    }

    // God-Mode 3D Mega-Beam
    this.godBeamGroup.visible = isGod;
    if (isGod) {
      this.godBeamGroup.position.set(h.x, 0, h.z);
      const s = 1 + beat * 0.28;
      this.godBeamGroup.scale.set(s, s, 1);
    }

    // 5) Sync 3D Enemies
    const activeE = new Set<number>();
    for (const e of engine.enemies) {
      activeE.add(e.id);
      let entry = this.enemyMeshes.get(e.id);
      if (!entry) {
        entry = this.createEnemyMesh(e.kind);
        this.scene.add(entry.group);
        this.enemyMeshes.set(e.id, entry);
      }
      entry.group.position.set(e.x, e.y, e.z);
      entry.group.rotation.y = e.kind === 'juggernaut' ? 0 : e.rotY;
      const swell = 1 + (1 - Math.max(0, e.hp) / e.maxHp) * 0.14;
      entry.group.scale.setScalar(swell);

      if (e.hitFlash > 0.2) {
        entry.mat.emissive.setHex(0xffffff);
        entry.mat.emissiveIntensity = 2.6;
      } else if (e.freezeTimer > 0) {
        entry.mat.emissive.setHex(0x66e8ff);
        entry.mat.emissiveIntensity = 1.4;
      } else {
        entry.mat.emissive.setHex(this.enemyEmissive(e.kind));
        entry.mat.emissiveIntensity = e.kind === 'boss' ? 1.8 : 1.05;
      }
    }
    for (const [id, entry] of this.enemyMeshes) {
      if (!activeE.has(id)) {
        this.scene.remove(entry.group);
        this.enemyMeshes.delete(id);
      }
    }

    // 6) Sync 3D Orbs (Strictly cool luminous spheres!)
    const activeO = new Set<number>();
    for (const o of engine.orbs) {
      activeO.add(o.id);
      let mesh = this.orbMeshes.get(o.id);
      if (!mesh) {
        const col = o.isGod ? 0xffe46b : ORB_META[o.element].hex;
        mesh = new THREE.Mesh(this.geoOrb, new THREE.MeshBasicMaterial({ color: col }));
        this.scene.add(mesh);
        this.orbMeshes.set(o.id, mesh);
      }
      mesh.position.set(o.x, o.y, o.z);
      mesh.scale.setScalar(o.radius);
    }
    for (const [id, mesh] of this.orbMeshes) {
      if (!activeO.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.orbMeshes.delete(id);
      }
    }

    // 7) Sync High-Contrast Crimson 3D Enemy Shots
    const activeES = new Set<number>();
    for (const es of engine.enemyShots) {
      activeES.add(es.id);
      let mesh = this.enemyShotMeshes.get(es.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          this.geoEnemyShot,
          new THREE.MeshStandardMaterial({ color: 0xff1e42, emissive: 0xff1e42, emissiveIntensity: 3.0 })
        );
        this.scene.add(mesh);
        this.enemyShotMeshes.set(es.id, mesh);
      }
      mesh.position.set(es.x, es.y, es.z);
      mesh.scale.setScalar(es.radius * 1.15);
      mesh.rotation.set(t * 6, t * 7, 0);
    }
    for (const [id, mesh] of this.enemyShotMeshes) {
      if (!activeES.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.enemyShotMeshes.delete(id);
      }
    }

    // 8) Sync Monolithic 3D Rune Gates
    const activeG = new Set<number>();
    for (const g of engine.gates) {
      activeG.add(g.id);
      let gv = this.gateMeshes.get(g.id);
      if (!gv) {
        gv = this.createGateMesh(g.w);
        this.scene.add(gv.group);
        this.gateMeshes.set(g.id, gv);
      }
      gv.group.position.set(g.x, 0, g.z);
      const col =
        g.kind === 'fusion'
          ? 0xc084ff
          : g.kind === 'godcharge'
          ? 0xffd052
          : g.kind === 'bounces'
          ? 0x4ff7ff
          : g.value > 0
          ? 0x32f5ad
          : 0xff3b5c;
      gv.panelMat.color.setHex(g.hitFlash > 0.2 ? 0xffffff : col);
      gv.panelMat.opacity = g.hitFlash > 0.2 ? 0.55 : 0.22 + beat * 0.08;
      gv.bar.scale.x = Math.max(0.01, g.charge);
      gv.bar.visible = g.value < g.maxValue && g.charge > 0;
    }
    for (const [id, gv] of this.gateMeshes) {
      if (!activeG.has(id)) {
        this.scene.remove(gv.group);
        this.gateMeshes.delete(id);
      }
    }

    // 9) Sync 3D DNA / Rune Gems
    const activeGem = new Set<number>();
    for (const gm of engine.gems) {
      activeGem.add(gm.id);
      let mesh = this.gemMeshes.get(gm.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.geoGem, new THREE.MeshBasicMaterial({ color: gm.color }));
        this.scene.add(mesh);
        this.gemMeshes.set(gm.id, mesh);
      }
      mesh.position.set(gm.x, gm.y, gm.z);
      mesh.rotation.y = t * 5;
    }
    for (const [id, mesh] of this.gemMeshes) {
      if (!activeGem.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.gemMeshes.delete(id);
      }
    }

    // 10) Sync Pools: 3D Shatter Debris, Shock Rings, Lightning Arcs, Charger Telegraphs, Wall Flashes
    for (let i = 0; i < this.debrisPool.length; i++) {
      const m = this.debrisPool[i];
      if (i < engine.debris.length) {
        const d = engine.debris[i];
        m.visible = true;
        m.position.set(d.x, d.y, d.z);
        m.rotation.set(d.rx, d.ry, 0);
        const s = d.scale * Math.min(1, (d.life / d.maxLife) * 2);
        m.scale.setScalar(Math.max(0.01, s));
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(d.color);
        mat.emissive.setHex(d.color);
      } else {
        m.visible = false;
      }
    }

    for (let i = 0; i < this.ringPool.length; i++) {
      const m = this.ringPool[i];
      if (i < engine.rings.length) {
        const r = engine.rings[i];
        m.visible = true;
        m.position.set(r.x, r.y, r.z);
        m.scale.setScalar(r.radius);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.setHex(r.color);
        mat.opacity = Math.max(0, r.alpha);
      } else {
        m.visible = false;
      }
    }

    for (let i = 0; i < this.arcLines.length; i++) {
      const l = this.arcLines[i];
      if (i < engine.arcs.length) {
        const a = engine.arcs[i];
        l.visible = true;
        const pos = l.geometry.getAttribute('position') as THREE.BufferAttribute;
        pos.setXYZ(0, a.x1, a.y1, a.z1);
        pos.setXYZ(1, (a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 0.9, (a.y1 + a.y2) * 0.5 + 0.5, (a.z1 + a.z2) * 0.5);
        pos.setXYZ(2, a.x2, a.y2, a.z2);
        pos.needsUpdate = true;
        const mat = l.material as THREE.LineBasicMaterial;
        mat.color.setHex(a.color);
        mat.opacity = a.life / a.maxLife;
      } else {
        l.visible = false;
      }
    }

    let teleIdx = 0;
    for (const e of engine.enemies) {
      if (e.kind === 'juggernaut' && e.telegraphTimer > 0 && teleIdx < this.telegraphPool.length) {
        const tm = this.telegraphPool[teleIdx++];
        tm.visible = true;
        tm.position.set(e.x, 0.08, e.z + 28);
        (tm.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(t * 36) * 0.1;
      }
    }
    for (let i = teleIdx; i < this.telegraphPool.length; i++) this.telegraphPool[i].visible = false;

    for (let i = 0; i < this.wallFlashPool.length; i++) {
      const wf = this.wallFlashPool[i];
      if (i < engine.wallFlashes.length) {
        const f = engine.wallFlashes[i];
        wf.visible = true;
        wf.position.set(f.side === 'left' ? -CORRIDOR_HALF_W + 0.1 : CORRIDOR_HALF_W - 0.1, 1.0, f.z);
        const mat = wf.material as THREE.MeshBasicMaterial;
        mat.color.setHex(f.color);
        mat.opacity = f.strength * 0.85;
      } else {
        wf.visible = false;
      }
    }

    // 11) Render 3D Scene with UnrealBloomPass!
    this.composer.render();

    // 12) Render Razor-Sharp 2D Projected Labels (HP, Gate Text, Floating Damage)
    this.render2DLabels(engine);
  }

  private createEnemyMesh(kind: Enemy3DKind): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
    const group = new THREE.Group();
    const em = this.enemyEmissive(kind);
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'golem' ? 0x261d1c : 0x2c1420,
      emissive: em,
      emissiveIntensity: 1.1,
      roughness: 0.35,
      metalness: 0.45,
      flatShading: true,
    });

    if (kind === 'imp') {
      group.add(new THREE.Mesh(this.geoImp, mat));
    } else if (kind === 'golem') {
      // Heavy 3D Dungeon Brick-Golem with glowing amber rune strip!
      const block = new THREE.Mesh(this.geoGolem, mat);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.32, 2.0),
        new THREE.MeshBasicMaterial({ color: 0xffaa38 })
      );
      group.add(block, band);
    } else if (kind === 'obelisk') {
      const pyr = new THREE.Mesh(this.geoObelisk, mat);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.08, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0xff3878 })
      );
      ring.rotation.x = Math.PI / 2;
      group.add(pyr, ring);
    } else if (kind === 'juggernaut') {
      const spear = new THREE.Mesh(this.geoJugg, mat);
      spear.rotation.x = Math.PI / 2;
      group.add(spear);
    } else {
      const core = new THREE.Mesh(this.geoBoss, mat);
      const r1 = new THREE.Mesh(this.geoBossRing, new THREE.MeshBasicMaterial({ color: 0xff3b8e }));
      const r2 = new THREE.Mesh(this.geoBossRing, new THREE.MeshBasicMaterial({ color: 0xffcf52 }));
      r2.rotation.x = Math.PI / 2;
      group.add(core, r1, r2);
    }

    return { group, mat };
  }

  private enemyEmissive(kind: Enemy3DKind): number {
    if (kind === 'golem') return 0xd9661a;
    if (kind === 'obelisk') return 0xaa32e8;
    if (kind === 'juggernaut') return 0xff5a1f;
    if (kind === 'boss') return 0xff267a;
    return 0xe62e58;
  }

  private createGateMesh(w: number): { group: THREE.Group; panelMat: THREE.MeshBasicMaterial; bar: THREE.Mesh } {
    const group = new THREE.Group();
    const h = 3.8;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x22293a, roughness: 0.6, metalness: 0.4 });
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.45), frameMat);
    leftPost.position.set(-w * 0.5 + 0.18, h * 0.5, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.45), frameMat);
    rightPost.position.set(w * 0.5 - 0.18, h * 0.5, 0);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, 0.45), frameMat);
    topBar.position.set(0, h, 0);

    const panelMat = new THREE.MeshBasicMaterial({ color: 0x32f5ad, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, h - 0.3), panelMat);
    panel.position.set(0, h * 0.5, 0);

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.6, 0.22, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    bar.position.set(0, 0.3, 0.12);

    group.add(leftPost, rightPost, topBar, panel, bar);
    return { group, panelMat, bar };
  }

  private render2DLabels(engine: Corridor3DEngine): void {
    const ctx = this.labelCtx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (engine.mode !== 'playing') return;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1) Crisp Gate Labels projected onto 3D archways
    for (const g of engine.gates) {
      const p = this.projectToScreen(g.x, 2.5, g.z);
      if (!p.visible) continue;
      const valStr =
        g.kind === 'fusion'
          ? g.value > 0
            ? '✦ ГОТОВО!'
            : `ЗАРЯД ${Math.abs(g.value)}`
          : g.kind === 'godcharge'
          ? `⚡ +${12 + g.value * 6}%`
          : g.value > 0
          ? `+${g.value}`
          : `${g.value}`;

      ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#050810';
      ctx.fillText(valStr, p.sx + 2, p.sy - 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(valStr, p.sx, p.sy - 10);

      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#050810';
      ctx.fillText(g.label, p.sx + 1, p.sy + 14);
      ctx.fillStyle = g.value > 0 || g.kind === 'godcharge' || g.kind === 'bounces' ? '#9cfcff' : '#ff8ca0';
      ctx.fillText(g.label, p.sx, p.sy + 13);
    }

    // 2) Crisp Enemy HP numbers
    for (const e of engine.enemies) {
      if (e.z < -39) continue;
      const p = this.projectToScreen(e.x, e.y + e.radius + 0.55, e.z);
      if (!p.visible) continue;
      ctx.font = `900 ${e.kind === 'boss' ? 18 : 12}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#040810';
      ctx.fillText(`${Math.ceil(e.hp)}`, p.sx + 1, p.sy + 1);
      ctx.fillStyle = e.kind === 'boss' ? '#ffe066' : '#ffffff';
      ctx.fillText(`${Math.ceil(e.hp)}`, p.sx, p.sy);
    }

    // 3) Floating Damage / Graze / Buff pops
    for (const pop of engine.pops) {
      const p = this.projectToScreen(pop.x, pop.y, pop.z);
      if (!p.visible) continue;
      ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.5);
      ctx.font = `900 ${pop.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#040810';
      ctx.fillText(pop.text, p.sx + 1, p.sy + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, p.sx, p.sy);
    }
    ctx.globalAlpha = 1;
  }
}
