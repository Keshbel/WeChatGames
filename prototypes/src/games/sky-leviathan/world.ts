import * as THREE from 'three';

interface GearProp {
  mesh: THREE.Group;
  speed: number;
}

export class CanyonWorld {
  readonly group = new THREE.Group();
  private readonly gears: GearProp[] = [];
  private readonly embers: THREE.Points;
  private readonly emberPos: Float32Array;
  private readonly emberVel: Float32Array;
  private readonly emberCount = 220;

  constructor(scene: THREE.Scene) {
    scene.fog = new THREE.FogExp2(0x3a1e24, 0.011);

    // Golden-dusk dieselpunk gradient sky dome with low sun glow
    const skyGeo = new THREE.SphereGeometry(140, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x161430) },
        uMidColor: { value: new THREE.Color(0x7c2d2a) },
        uHorizonColor: { value: new THREE.Color(0xf59e42) },
        uAbyssColor: { value: new THREE.Color(0x1b1018) },
        uSunDir: { value: new THREE.Vector3(0.42, 0.14, -0.9).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uAbyssColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = d.y;
          vec3 col;
          if (h >= 0.0) {
            float t1 = smoothstep(0.0, 0.24, h);
            float t2 = smoothstep(0.22, 0.72, h);
            col = mix(uHorizonColor, uMidColor, t1);
            col = mix(col, uTopColor, t2);
          } else {
            float t = smoothstep(0.0, -0.45, h);
            col = mix(uHorizonColor * 0.82, uAbyssColor, t);
          }

          float sunDot = max(dot(d, uSunDir), 0.0);
          col += vec3(1.0, 0.82, 0.45) * pow(sunDot, 22.0) * 0.65;
          col += vec3(1.0, 0.96, 0.82) * smoothstep(0.9965, 0.9988, sunDot) * 1.1;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(skyMesh);

    // Dramatic dusk lighting
    const hemi = new THREE.HemisphereLight(0xffcf88, 0x2a1528, 0.9);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffb463, 2.5);
    sunLight.position.set(18, 12, 14);
    scene.add(sunLight);

    const brassRim = new THREE.DirectionalLight(0xff6b35, 1.25);
    brassRim.position.set(-20, -6, -12);
    scene.add(brassRim);

    const coolFill = new THREE.DirectionalLight(0x38bdf8, 0.45);
    coolFill.position.set(-10, 14, 10);
    scene.add(coolFill);

    // Distant canyon spires & mesas silhouettes
    this.buildCanyonSpires();

    // Giant slow-turning industrial dieselpunk sky-gears in background
    this.addSkyGear(new THREE.Vector3(-18, -5, -34), 10.5, 16, 0.11, 0x3b2626);
    this.addSkyGear(new THREE.Vector3(22, 7, -44), 14.0, 20, -0.075, 0x322126);
    this.addSkyGear(new THREE.Vector3(4, -14, -29), 7.8, 14, 0.16, 0x452b26);
    this.addSkyGear(new THREE.Vector3(-28, 13, -52), 12.5, 18, -0.06, 0x2c1e28);

    // Drifting glowing embers & canyon dust
    const emberGeo = new THREE.BufferGeometry();
    this.emberPos = new Float32Array(this.emberCount * 3);
    this.emberVel = new Float32Array(this.emberCount * 3);

    for (let i = 0; i < this.emberCount; i++) {
      this.emberPos[i * 3] = (Math.random() - 0.5) * 56;
      this.emberPos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      this.emberPos[i * 3 + 2] = -26 + Math.random() * 34;

      this.emberVel[i * 3] = -0.7 - Math.random() * 1.4;
      this.emberVel[i * 3 + 1] = 0.45 + Math.random() * 1.3;
      this.emberVel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }

    emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xffcf70,
      size: 0.22,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.embers = new THREE.Points(emberGeo, emberMat);
    this.group.add(this.embers);

    scene.add(this.group);
  }

  private buildCanyonSpires(): void {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x341e22,
      roughness: 0.96,
      metalness: 0.06,
      flatShading: true,
    });
    const farRockMat = new THREE.MeshStandardMaterial({
      color: 0x261620,
      roughness: 1.0,
      metalness: 0.04,
      flatShading: true,
    });

    const spires: Array<[number, number, number, number, number, boolean]> = [
      [-28, -22, -26, 5.2, 34, false],
      [-15, -24, -36, 6.8, 32, true],
      [-4, -26, -42, 8.2, 30, true],
      [12, -25, -34, 6.2, 31, false],
      [28, -20, -28, 5.8, 36, false],
      [38, -18, -46, 9.5, 42, true],
      [-42, -16, -48, 10.5, 44, true],
      [2, -28, -22, 4.4, 22, false],
      [-20, -27, -20, 3.8, 20, false],
      [20, -27, -21, 4.2, 21, false],
    ];

    for (const [x, y, z, r, h, far] of spires) {
      const geo = new THREE.CylinderGeometry(r * 0.42, r, h, 7);
      const mesh = new THREE.Mesh(geo, far ? farRockMat : rockMat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = x * 0.37;
      this.group.add(mesh);

      // Flat mesa cap
      const capGeo = new THREE.CylinderGeometry(r * 0.56, r * 0.46, 1.4, 7);
      const cap = new THREE.Mesh(capGeo, far ? farRockMat : rockMat);
      cap.position.set(x, y + h * 0.5, z);
      cap.rotation.y = x * 0.37;
      this.group.add(cap);
    }

    // Subtle horizontal industrial aqueduct / iron bridge silhouettes in the deep canyon
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x2d1d22,
      roughness: 0.8,
      metalness: 0.4,
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(92, 0.9, 1.2), beamMat);
    beam.position.set(0, -13.5, -38);
    this.group.add(beam);
  }

  private addSkyGear(
    pos: THREE.Vector3,
    radius: number,
    teeth: number,
    speed: number,
    color: number
  ): void {
    const gear = new THREE.Group();
    gear.position.copy(pos);

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.72,
      metalness: 0.55,
    });

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, radius * 0.085, 8, 32),
      mat
    );
    gear.add(rim);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, radius * 0.16, 12),
      mat
    );
    hub.rotation.x = Math.PI * 0.5;
    gear.add(hub);

    // Spokes
    const spokeCount = 6;
    const spokeGeo = new THREE.BoxGeometry(radius * 1.9, radius * 0.09, radius * 0.08);
    for (let i = 0; i < spokeCount / 2; i++) {
      const spoke = new THREE.Mesh(spokeGeo, mat);
      spoke.rotation.z = (i * Math.PI) / (spokeCount / 2);
      gear.add(spoke);
    }

    // Teeth
    const toothGeo = new THREE.BoxGeometry(radius * 0.15, radius * 0.24, radius * 0.12);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, mat);
      tooth.position.set(Math.cos(a) * (radius * 1.08), Math.sin(a) * (radius * 1.08), 0);
      tooth.rotation.z = a + Math.PI * 0.5;
      gear.add(tooth);
    }

    this.group.add(gear);
    this.gears.push({ mesh: gear, speed });
  }

  update(dt: number): void {
    for (const g of this.gears) {
      g.mesh.rotation.z += g.speed * dt;
    }

    const posAttr = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.emberCount; i++) {
      let x = this.emberPos[i * 3] + this.emberVel[i * 3] * dt;
      let y = this.emberPos[i * 3 + 1] + this.emberVel[i * 3 + 1] * dt;
      let z = this.emberPos[i * 3 + 2] + this.emberVel[i * 3 + 2] * dt;

      if (x < -28) x = 28;
      if (y > 17) y = -17;
      if (z < -26) z = 8;
      else if (z > 8) z = -26;

      this.emberPos[i * 3] = x;
      this.emberPos[i * 3 + 1] = y;
      this.emberPos[i * 3 + 2] = z;
    }
    posAttr.needsUpdate = true;
  }
}
