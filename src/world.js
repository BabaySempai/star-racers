import * as THREE from '../vendor/three.module.min.js';
import { createRockTextures } from './textures.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

function fbm(x, z) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise(x * freq, z * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return v;
}

function buildSculptedRockGeo(radiusTop, radiusBottom, height, seed) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 18, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const hNorm = (vy + height * 0.5) / height;
    // Sedimentary terrace ledges + organic crags
    const terrace = Math.sin(hNorm * 16 + seed) * 0.08;
    const ridge = Math.sin(ang * 3 + seed * 2.1) * 0.14 + Math.cos(ang * 5 - hNorm * 6 + seed) * 0.09;
    const scale = 1 + terrace + ridge;
    pos.setX(i, vx * scale);
    pos.setZ(i, vz * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export class CanyonWorld {
  constructor(scene) {
    this.scene = scene;
    this.worldSize = 3000;
    this.halfWorld = 1500;
    this.gridRes = 240;
    this.heights = new Float32Array((this.gridRes + 1) * (this.gridRes + 1));

    this.rockTex = createRockTextures();
    this.checkpoints = [];
    this.obstacles = [];
    this.windRings = [];
    this.maxFlightHeight = 172;

    this._buildRouteCurves();
    this._buildSkyAndLighting();
    this._buildHeightfieldTerrain();
    this._buildRockPillarsAndArches();
    this._buildCheckpointsAndWindRings();
    this._buildAtmosphericDust();
  }

  _buildRouteCurves() {
    const mainPts = [
      new THREE.Vector3(0, 24, 0),
      new THREE.Vector3(20, 24, -360),
      new THREE.Vector3(240, 28, -720),
      new THREE.Vector3(640, 34, -840),
      new THREE.Vector3(980, 26, -540),
      new THREE.Vector3(940, 20, -100),
      new THREE.Vector3(1020, 24, 380),
      new THREE.Vector3(780, 36, 780),
      new THREE.Vector3(300, 30, 880),
      new THREE.Vector3(-180, 22, 660),
      new THREE.Vector3(-640, 34, 720),
      new THREE.Vector3(-960, 28, 340),
      new THREE.Vector3(-880, 22, -160),
      new THREE.Vector3(-540, 26, -540),
      new THREE.Vector3(-240, 22, -160),
      new THREE.Vector3(-70, 24, 240),
    ];
    this.curve = new THREE.CatmullRomCurve3(mainPts, true, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();

    const passA = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(640, 24, -840),
        new THREE.Vector3(680, 24, -420),
        new THREE.Vector3(740, 22, -60),
        new THREE.Vector3(940, 20, -100),
      ],
      false
    );
    const passB = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(300, 24, 880),
        new THREE.Vector3(-80, 22, 420),
        new THREE.Vector3(-420, 24, 360),
        new THREE.Vector3(-960, 26, 340),
      ],
      false
    );

    this.carveSamples = [];
    for (let i = 0; i < 320; i++) {
      const p = this.curve.getPointAt(i / 320);
      this.carveSamples.push({ x: p.x, z: p.z, width: 78 });
    }
    for (let i = 0; i <= 40; i++) {
      const pA = passA.getPointAt(i / 40);
      this.carveSamples.push({ x: pA.x, z: pA.z, width: 52 });
      const pB = passB.getPointAt(i / 40);
      this.carveSamples.push({ x: pB.x, z: pB.z, width: 54 });
    }

    this.trackSamples = [];
    for (let i = 0; i < 400; i++) {
      const t = i / 400;
      this.trackSamples.push({
        t,
        pos: this.curve.getPointAt(t),
        tan: this.curve.getTangentAt(t).normalize(),
      });
    }
  }

  _buildSkyAndLighting() {
    this.scene.fog = new THREE.FogExp2(0xc7895c, 0.00052);

    const skyGeo = new THREE.SphereGeometry(2400, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x283e5c) },
        midColor: { value: new THREE.Color(0x9a645a) },
        horizonColor: { value: new THREE.Color(0xe6a46a) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.24, h));
          col = mix(col, topColor, smoothstep(0.22, 0.72, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(170, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe6ba, fog: false })
    );
    sunDisc.position.set(1250, 380, -1550);
    sunDisc.lookAt(0, 40, 0);
    this.scene.add(sunDisc);

    const hemi = new THREE.HemisphereLight(0xf7d2a8, 0x5c3626, 0.9);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe7c2, 2.05);
    this.sunLight.position.set(220, 260, -240);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 760;
    const d = 190;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const fill = new THREE.DirectionalLight(0x88a4c4, 0.45);
    fill.position.set(-600, 260, 700);
    this.scene.add(fill);
  }

  _computeRawHeight(x, z) {
    let minFactor = 2.0;
    for (let i = 0; i < this.carveSamples.length; i++) {
      const s = this.carveSamples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const norm = d / s.width;
      if (norm < minFactor) minFactor = norm;
    }

    const wallT = THREE.MathUtils.clamp((minFactor - 0.65) / 0.85, 0, 1);
    const smoothWall = wallT * wallT * (3 - 2 * wallT);

    const largeNoise = fbm(x * 0.0032 + 12.4, z * 0.0032 + 5.7);
    const detailNoise = fbm(x * 0.015 + 3.1, z * 0.015 + 9.2);

    const floorHeight = detailNoise * 6.0;
    const cliffHeight = 255 + largeNoise * 135 + detailNoise * 28;

    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const rimBoost = THREE.MathUtils.clamp((edgeDist - 1220) / 220, 0, 1) * 140;

    return THREE.MathUtils.lerp(floorHeight, cliffHeight, smoothWall) + rimBoost;
  }

  _buildHeightfieldTerrain() {
    const N = this.gridRes;
    const step = this.worldSize / N;

    const positions = new Float32Array((N + 1) * (N + 1) * 3);
    const uvs = new Float32Array((N + 1) * (N + 1) * 2);
    const colors = new Float32Array((N + 1) * (N + 1) * 3);
    const indices = [];

    const colSand = new THREE.Color(0xd9b388);
    const colOchre = new THREE.Color(0xb87554);
    const colCliff = new THREE.Color(0x8a4e3c);
    const colPlateau = new THREE.Color(0xa16249);
    const tmpCol = new THREE.Color();

    for (let iz = 0; iz <= N; iz++) {
      const z = -this.halfWorld + iz * step;
      for (let ix = 0; ix <= N; ix++) {
        const x = -this.halfWorld + ix * step;
        const h = this._computeRawHeight(x, z);
        const idx = iz * (N + 1) + ix;
        this.heights[idx] = h;

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = h;
        positions[idx * 3 + 2] = z;

        uvs[idx * 2] = ix / N;
        uvs[idx * 2 + 1] = iz / N;

        if (h < 14) {
          tmpCol.copy(colSand).lerp(colOchre, h / 14);
        } else if (h < 145) {
          tmpCol.copy(colOchre).lerp(colCliff, (h - 14) / 131);
        } else {
          tmpCol.copy(colCliff).lerp(colPlateau, Math.min(1, (h - 145) / 140));
        }

        colors[idx * 3] = tmpCol.r;
        colors[idx * 3 + 1] = tmpCol.g;
        colors[idx * 3 + 2] = tmpCol.b;
      }
    }

    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iz * (N + 1) + ix;
        const b = a + 1;
        const c = (iz + 1) * (N + 1) + ix;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.rockTex.map,
      bumpMap: this.rockTex.bumpMap,
      bumpScale: 2.2,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  getTerrainHeight(x, z) {
    const N = this.gridRes;
    const fx = ((x + this.halfWorld) / this.worldSize) * N;
    const fz = ((z + this.halfWorld) / this.worldSize) * N;

    const ix = THREE.MathUtils.clamp(Math.floor(fx), 0, N - 1);
    const iz = THREE.MathUtils.clamp(Math.floor(fz), 0, N - 1);
    const tx = THREE.MathUtils.clamp(fx - ix, 0, 1);
    const tz = THREE.MathUtils.clamp(fz - iz, 0, 1);

    const stride = N + 1;
    const h00 = this.heights[iz * stride + ix];
    const h10 = this.heights[iz * stride + ix + 1];
    const h01 = this.heights[(iz + 1) * stride + ix];
    const h11 = this.heights[(iz + 1) * stride + ix + 1];

    const h0 = h00 * (1 - tx) + h10 * tx;
    const h1 = h01 * (1 - tx) + h11 * tx;
    return h0 * (1 - tz) + h1 * tz;
  }

  getTerrainNormal(x, z) {
    const eps = 3.5;
    const hL = this.getTerrainHeight(x - eps, z);
    const hR = this.getTerrainHeight(x + eps, z);
    const hD = this.getTerrainHeight(x, z - eps);
    const hU = this.getTerrainHeight(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  }

  _buildRockPillarsAndArches() {
    const rand = mulberry32(7719);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xb57654,
      map: this.rockTex.map,
      bumpMap: this.rockTex.bumpMap,
      bumpScale: 1.8,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: false,
    });

    for (let i = 0; i < 28; i++) {
      const t = ((i + 0.35) / 28 + 0.04) % 1;
      const p = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

      const offsetSide = (i % 3 === 0 ? 0 : i % 2 === 0 ? 1 : -1) * (15 + rand() * 23);
      const rx = p.x + right.x * offsetSide;
      const rz = p.z + right.z * offsetSide;
      const floorY = this.getTerrainHeight(rx, rz);

      const radius = 8.5 + rand() * 9.0;
      const height = 240 + rand() * 90;

      const geo = buildSculptedRockGeo(radius * 0.62, radius * 1.18, height, i * 1.7);
      const mesh = new THREE.Mesh(geo, rockMat);
      mesh.position.set(rx, floorY + height * 0.45, rz);
      mesh.rotation.y = rand() * Math.PI;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      this.obstacles.push({
        x: rx,
        z: rz,
        radius: radius * 0.92,
        yMin: floorY - 5,
        yMax: floorY + height * 0.95,
      });
    }

    // Organic sculpted stone arches spanning across the canyon
    const archTs = [0.09, 0.25, 0.42, 0.58, 0.74, 0.9];
    for (let idx = 0; idx < archTs.length; idx++) {
      const t = archTs[idx];
      const p = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

      const spanHalf = 48;
      const archY = this.getTerrainHeight(p.x, p.z) + 64;

      for (const side of [-1, 1]) {
        const px = p.x + right.x * side * spanHalf;
        const pz = p.z + right.z * side * spanHalf;
        const fy = this.getTerrainHeight(px, pz);
        const legH = archY - fy + 16;

        const legGeo = buildSculptedRockGeo(10, 15, legH, idx * 3 + side);
        const leg = new THREE.Mesh(legGeo, rockMat);
        leg.position.set(px, fy + legH * 0.5, pz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        this.scene.add(leg);

        this.obstacles.push({
          x: px,
          z: pz,
          radius: 13.0,
          yMin: fy - 5,
          yMax: fy + legH,
        });
      }

      // Curved sandstone bridge span
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-spanHalf - 6, -4, 0),
        new THREE.Vector3(-spanHalf * 0.45, 5, 0),
        new THREE.Vector3(0, 8, 0),
        new THREE.Vector3(spanHalf * 0.45, 5, 0),
        new THREE.Vector3(spanHalf + 6, -4, 0),
      ]);
      const bridgeGeo = new THREE.TubeGeometry(archCurve, 20, 8.5, 10, false);
      const bridge = new THREE.Mesh(bridgeGeo, rockMat);
      bridge.position.set(p.x, archY + 4, p.z);
      bridge.lookAt(p.x + tan.x, archY + 4, p.z + tan.z);
      bridge.castShadow = true;
      bridge.receiveShadow = true;
      this.scene.add(bridge);

      this.obstacles.push({
        type: 'boxBridge',
        x: p.x,
        y: archY + 8,
        z: p.z,
        right: right.clone(),
        tan: tan.clone(),
        halfWidth: spanHalf + 8,
        halfHeight: 8.0,
        halfDepth: 10,
      });
    }
  }

  _buildCheckpointsAndWindRings() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.48, metalness: 0.72 });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x9b5a3d,
      map: this.rockTex.map,
      bumpMap: this.rockTex.bumpMap,
      bumpScale: 1.2,
      roughness: 0.85,
    });

    const count = 10;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const pos = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();

      const floorY = this.getTerrainHeight(pos.x, pos.z);
      const gatePos = new THREE.Vector3(pos.x, Math.max(floorY + 22, pos.y), pos.z);

      const group = new THREE.Group();
      group.position.copy(gatePos);
      group.lookAt(gatePos.clone().add(tan));

      const isStart = i === 0;
      const beaconColor = isStart ? 0xffb347 : 0xe58a3c;
      const halfSpan = 42;
      const towerH = 210;

      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.2, towerH, 12), stoneMat);
        tower.position.set(side * halfSpan, towerH * 0.42, 0);
        tower.castShadow = true;
        group.add(tower);

        for (const hFrac of [0.22, 0.52, 0.82]) {
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(2.4, 12, 10),
            new THREE.MeshBasicMaterial({ color: beaconColor })
          );
          beacon.position.set(side * halfSpan, towerH * hFrac, 0);
          group.add(beacon);
        }
      }

      if (isStart) {
        const gantry = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, halfSpan * 2 + 6, 12), steelMat);
        gantry.rotation.z = Math.PI / 2;
        gantry.position.set(0, towerH * 0.52, 0);
        gantry.castShadow = true;
        group.add(gantry);
      }

      this.scene.add(group);
      this.checkpoints.push({
        index: i,
        t,
        pos: gatePos,
        tan,
        radius: 86,
      });
    }

    const ringSpecs = [
      { t: 0.05, tier: 0 },
      { t: 0.13, tier: 1 },
      { t: 0.21, tier: 2 },
      { t: 0.29, tier: 1 },
      { t: 0.37, tier: 0 },
      { t: 0.45, tier: 2 },
      { t: 0.53, tier: 1 },
      { t: 0.61, tier: 0 },
      { t: 0.69, tier: 2 },
      { t: 0.77, tier: 1 },
      { t: 0.86, tier: 2 },
      { t: 0.94, tier: 0 },
    ];
    const rand = mulberry32(9012);
    for (const spec of ringSpecs) {
      const p = this.curve.getPointAt(spec.t);
      const tan = this.curve.getTangentAt(spec.t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

      let lat = (rand() - 0.5) * 44;
      let rx = p.x + right.x * lat;
      let rz = p.z + right.z * lat;

      // Nudge away from any rock pillar so rings are always cleanly flyable
      for (const ob of this.obstacles) {
        if (ob.type === 'boxBridge') continue;
        const dx = rx - ob.x;
        const dz = rz - ob.z;
        const minClr = ob.radius + 15;
        if (dx * dx + dz * dz < minClr * minClr) {
          lat += lat >= 0 ? 22 : -22;
          rx = p.x + right.x * lat;
          rz = p.z + right.z * lat;
        }
      }

      const fy = this.getTerrainHeight(rx, rz);
      let altOffset = 18 + rand() * 10;
      if (spec.tier === 1) altOffset = 58 + rand() * 22;
      else if (spec.tier === 2) altOffset = 108 + rand() * 24;

      const rPos = new THREE.Vector3(rx, Math.min(this.maxFlightHeight - 18, fy + altOffset), rz);

      const group = new THREE.Group();
      group.position.copy(rPos);
      group.lookAt(rPos.clone().add(tan));

      const outerColor = spec.tier === 2 ? 0xffb85c : spec.tier === 1 ? 0xee9f45 : 0xe68c3e;
      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(9.6, 0.52, 10, 32),
        new THREE.MeshBasicMaterial({ color: outerColor, transparent: true, opacity: 0.78 })
      );
      group.add(outer);

      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(7.6, 0.26, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xffe6ad, transparent: true, opacity: 0.88 })
      );
      group.add(inner);

      this.scene.add(group);
      this.windRings.push({
        pos: rPos,
        tier: spec.tier,
        radius: 13.0,
        group,
        inner,
        cooldown: 0,
      });
    }
  }

  _buildAtmosphericDust() {
    const count = 600;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 420;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 140;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 420;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf7dfc2,
      size: 0.9,
      transparent: true,
      opacity: 0.38,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  resolveShipCollision(pos, vel, shipRadius, mass = 1.0) {
    let hitSeverity = 0;
    let collided = false;
    const hitNormal = new THREE.Vector3();

    const applySurfaceResponse = (normal, speedThreshold = 18, impactDiv = 26) => {
      collided = true;
      const vn = vel.dot(normal);
      if (vn < 0) {
        const impactSpeed = -vn;
        if (impactSpeed >= speedThreshold) {
          hitSeverity = Math.max(hitSeverity, impactSpeed / (impactDiv * mass));
          hitNormal.copy(normal);
          vel.addScaledVector(normal, -1.32 * vn);
          vel.multiplyScalar(0.86);
        } else {
          // Smooth wall/floor slide without high-frequency bounce chatter
          vel.addScaledVector(normal, -1.02 * vn);
          vel.multiplyScalar(0.985);
        }
      }
    };

    const groundY = this.getTerrainHeight(pos.x, pos.z);
    if (pos.y - shipRadius < groundY) {
      if (groundY + shipRadius > this.maxFlightHeight - 2) {
        // Верхняя часть стены каньона: плавно выталкиваем по горизонтали в русло, не поднимаясь выше потолка
        const normal = this.getTerrainNormal(pos.x, pos.z);
        let hx = normal.x;
        let hz = normal.z;
        let hLen = Math.hypot(hx, hz);
        if (hLen < 0.08) {
          // Запасной вектор строго внутрь ближайшего участка трассы
          const bestT = this.getClosestTrackT(pos);
          const pt = this.curve.getPointAt(bestT);
          hx = pt.x - pos.x;
          hz = pt.z - pos.z;
          hLen = Math.hypot(hx, hz);
        }
        if (hLen > 1e-4) {
          hx /= hLen;
          hz /= hLen;
          for (let step = 0; step < 6; step++) {
            const curG = this.getTerrainHeight(pos.x, pos.z);
            if (curG + shipRadius <= this.maxFlightHeight - 2 && pos.y - shipRadius >= curG) break;
            pos.x += hx * 1.4;
            pos.z += hz * 1.4;
          }
          const hNorm = new THREE.Vector3(hx, 0, hz);
          applySurfaceResponse(hNorm, 18, 28);
        }
      } else {
        const normal = this.getTerrainNormal(pos.x, pos.z);
        const penetration = groundY - (pos.y - shipRadius);
        pos.y = groundY + shipRadius + 0.08;

        if (vel.dot(normal) < 0) {
          applySurfaceResponse(normal, 18, 28);
        } else if (penetration > 1.5) {
          vel.y = Math.max(vel.y, 8);
          collided = true;
        }
      }
    }

    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      if (ob.type === 'boxBridge') {
        const rel = new THREE.Vector3(pos.x - ob.x, pos.y - ob.y, pos.z - ob.z);
        const lx = rel.dot(ob.right);
        const lz = rel.dot(ob.tan);
        const ly = rel.y;
        if (
          Math.abs(lx) < ob.halfWidth + shipRadius &&
          Math.abs(ly) < ob.halfHeight + shipRadius &&
          Math.abs(lz) < ob.halfDepth + shipRadius
        ) {
          const pushDown = ly < 0 ? -1 : 1;
          pos.y = ob.y + pushDown * (ob.halfHeight + shipRadius + 0.15);
          applySurfaceResponse(new THREE.Vector3(0, pushDown, 0), 16, 25);
        }
        continue;
      }

      if (pos.y + shipRadius < ob.yMin || pos.y - shipRadius > ob.yMax) continue;
      const dx = pos.x - ob.x;
      const dz = pos.z - ob.z;
      const minDist = ob.radius + shipRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-5) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        pos.x = ob.x + nx * (minDist + 0.12);
        pos.z = ob.z + nz * (minDist + 0.12);

        const n = new THREE.Vector3(nx, 0.08, nz).normalize();
        applySurfaceResponse(n, 16, 24);
      }
    }

    if (pos.y > this.maxFlightHeight) {
      pos.y = this.maxFlightHeight;
      if (vel.y > 0) vel.y = 0;
    }

    return { hitSeverity, hitNormal, collided };
  }

  getClosestTrackT(pos) {
    let bestT = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.trackSamples.length; i++) {
      const s = this.trackSamples[i];
      const dx = s.pos.x - pos.x;
      const dz = s.pos.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestT = s.t;
      }
    }
    return bestT;
  }

  update(dt, focusPos) {
    for (const r of this.windRings) {
      r.inner.rotation.z += dt * 1.4;
      if (r.cooldown > 0) r.cooldown = Math.max(0, r.cooldown - dt);
    }
    if (focusPos && this.sunLight) {
      this.sunLight.target.position.copy(focusPos);
      this.sunLight.position.set(focusPos.x + 220, focusPos.y + 260, focusPos.z - 250);
      if (this.dustPoints) {
        this.dustPoints.position.set(focusPos.x, focusPos.y, focusPos.z);
      }
    }
  }
}
