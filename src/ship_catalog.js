import * as THREE from '../vendor/three.module.min.js';
import { createHullTextures } from './textures.js';

let cachedHullTex = null;
function getHullTex() {
  if (!cachedHullTex) cachedHullTex = createHullTextures();
  return cachedHullTex;
}

export const SHIP_CLASSES = [
  {
    id: 'striker',
    name: 'STRIKER-07',
    role: 'Сбалансированный',
    desc: 'Аэродинамический перехватчик с разнесёнными турбинами. Ровный баланс скорости, брони и манёвра.',
    hull: 0xe3dcd0,
    secondary: 0x353940,
    accent: 0xd4602a,
    flame: 0xffa642,
    shape: 'striker',
    maxSpeed: 108,
    boostSpeed: 148,
    agility: 1.0,
    maxHp: 125,
    damageMult: 1.0,
    missiles: 4,
    radius: 3.0,
    mass: 1.0,
    stats: { speed: 70, agility: 72, armor: 60, firepower: 70 },
  },
  {
    id: 'kestrel',
    name: 'KESTREL-S',
    role: 'Юркий манёвренный',
    desc: 'Сверхлёгкий болид с обратной стреловидностью. Идеально уходит в узкие расщелины, но тонкая броня.',
    hull: 0xd4be94,
    secondary: 0x2c3029,
    accent: 0x567844,
    flame: 0xffbd54,
    shape: 'kestrel',
    maxSpeed: 105,
    boostSpeed: 144,
    agility: 1.48,
    maxHp: 82,
    damageMult: 0.95,
    missiles: 4,
    radius: 2.5,
    mass: 0.72,
    stats: { speed: 66, agility: 98, armor: 35, firepower: 65 },
  },
  {
    id: 'comet',
    name: 'COMET-R',
    role: 'Быстрый спринтер',
    desc: 'Обтекаемый рекордсмен с гигантским соплом. Король прямых участков, но тугой в поворотах и слабее в бою.',
    hull: 0x354e6b,
    secondary: 0xc5cad1,
    accent: 0xc97336,
    flame: 0xff9b38,
    shape: 'comet',
    maxSpeed: 132,
    boostSpeed: 176,
    agility: 0.72,
    maxHp: 105,
    damageMult: 0.72,
    missiles: 3,
    radius: 2.7,
    mass: 0.9,
    stats: { speed: 98, agility: 46, armor: 52, firepower: 44 },
  },
  {
    id: 'bastion',
    name: 'BASTION-X',
    role: 'Тяжёлый танк',
    desc: 'Двухкорпусный броненосец. Огромный запас прочности и тяжёлая масса, идеален под таран.',
    hull: 0x5a6149,
    secondary: 0x282926,
    accent: 0xc4792b,
    flame: 0xff8329,
    shape: 'bastion',
    maxSpeed: 86,
    boostSpeed: 118,
    agility: 0.68,
    maxHp: 220,
    damageMult: 0.95,
    missiles: 4,
    radius: 3.7,
    mass: 1.8,
    stats: { speed: 44, agility: 44, armor: 98, firepower: 62 },
  },
  {
    id: 'typhoon',
    name: 'TYPHOON-G',
    role: 'Огневая мощь',
    desc: 'Тяжёлый штурмовик. Медлительный как танк, но даёт +35% к урону любого оружия и 6 ракет.',
    hull: 0x6b2f2b,
    secondary: 0x303238,
    accent: 0xd4a148,
    flame: 0xff7b29,
    shape: 'typhoon',
    maxSpeed: 88,
    boostSpeed: 122,
    agility: 0.82,
    maxHp: 140,
    damageMult: 1.35,
    missiles: 6,
    radius: 3.3,
    mass: 1.35,
    stats: { speed: 48, agility: 55, armor: 70, firepower: 98 },
  },
];

export const WEAPON_CLASSES = [
  {
    id: 'autocannon',
    name: 'Автопушка',
    short: 'Пулемёт',
    desc: 'Сбалансированный спаренный калибр. Точная стрельба и стабильный урон на средней дистанции.',
    fireInterval: 0.13,
    damage: 17,
    spread: 0.004,
    speed: 440,
    color: 0xffb85c,
    kind: 'bolt',
  },
  {
    id: 'minigun',
    name: 'Миниган Вулкан',
    short: 'Миниган',
    desc: 'Бешеная скорострельность и вращающийся блок стволов. Меньше урон за пулю, но пилит врагов вблизи.',
    fireInterval: 0.052,
    damage: 7.5,
    spread: 0.024,
    speed: 410,
    color: 0xffd27a,
    kind: 'bolt',
  },
  {
    id: 'flamethrower',
    name: 'Термо-огнемёт',
    short: 'Огнемёт',
    desc: 'Выжигает врага вблизи потоком огня и поджигает корпус на 3 секунды (урон со временем).',
    fireInterval: 0.065,
    damage: 8.5,
    spread: 0.065,
    speed: 175,
    life: 0.44,
    burnDps: 9.5,
    color: 0xff6a1a,
    kind: 'flame',
  },
  {
    id: 'swarm',
    name: 'Рой авто-ракет',
    short: 'Рой ракет',
    desc: 'Запускает пары сбалансированных самонаводящихся микро-ракет. Удобно в манёвренном бою.',
    fireInterval: 0.72,
    damage: 19,
    spread: 0.05,
    speed: 225,
    color: 0xff9f40,
    kind: 'swarm',
  },
  {
    id: 'ram',
    name: 'Силовой таран',
    short: 'Таран',
    desc: 'Усиливает носовой клин (3.2x урон тарана и -65% урона себе). ЛКМ даёт рывок + лёгкие пушки.',
    fireInterval: 0.24,
    damage: 10,
    spread: 0.012,
    speed: 370,
    ramMult: 3.2,
    ramDefense: 0.35,
    color: 0xffe099,
    kind: 'ram',
  },
  {
    id: 'railgun',
    name: 'Рельсотрон',
    short: 'Рельса',
    desc: 'Мощные высокоскоростные пробивные залпы на любую дистанцию с долгой перезарядкой.',
    fireInterval: 0.66,
    damage: 46,
    spread: 0.001,
    speed: 780,
    color: 0xfff0c2,
    kind: 'rail',
  },
];

export const RIVAL_PALETTES = [
  { hull: 0xc9d0d8, secondary: 0x2e333c, accent: 0xb84a27, flame: 0xffa640 },
  { hull: 0x4b5842, secondary: 0x262924, accent: 0xd69638, flame: 0xff9636 },
  { hull: 0x8f3a2e, secondary: 0x2e2a2d, accent: 0xe3b868, flame: 0xffaa44 },
  { hull: 0x394b59, secondary: 0x20262b, accent: 0xd47635, flame: 0xffa042 },
  { hull: 0xc7a97b, secondary: 0x38322c, accent: 0x8a3022, flame: 0xff9030 },
  { hull: 0x514c5e, secondary: 0x25242b, accent: 0xd98a36, flame: 0xffae4a },
];

function createLatheFuselage(radiiProfile, segments = 20) {
  const pts = radiiProfile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateX(-Math.PI / 2); // +Y lathe becomes -Z nose!
  return geo;
}

function createExtrudedWing(points2D, depth = 0.14) {
  const shape = new THREE.Shape();
  shape.moveTo(points2D[0][0], points2D[0][1]);
  for (let i = 1; i < points2D.length; i++) {
    shape.lineTo(points2D[i][0], points2D[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function buildDetailedShip(spec, paletteOverride = null, weaponId = 'autocannon') {
  const pal = paletteOverride || spec;
  const tex = getHullTex();
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: pal.hull,
    roughness: 0.44,
    metalness: 0.42,
    bumpMap: tex.bumpMap,
    bumpScale: 0.035,
    roughnessMap: tex.roughnessMap,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: pal.secondary,
    roughness: 0.34,
    metalness: 0.78,
    bumpMap: tex.bumpMap,
    bumpScale: 0.025,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.38,
    metalness: 0.32,
    bumpMap: tex.bumpMap,
    bumpScale: 0.02,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x16222f,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.86,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x15171b,
    roughness: 0.82,
    metalness: 0.3,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: pal.flame,
    transparent: true,
    opacity: 0.9,
  });

  const thrusters = [];
  const muzzleOffsets = [];
  const spinningParts = [];

  const addThruster = (x, y, z, radius = 0.46, length = 2.1) => {
    const nozzleGeo = createLatheFuselage([
      [radius * 1.15, -0.4],
      [radius * 1.05, 0.0],
      [radius * 0.85, 0.45],
    ], 16);
    const nozzle = new THREE.Mesh(nozzleGeo, metalMat);
    nozzle.position.set(x, y, z);
    root.add(nozzle);

    const core = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.76, 16),
      new THREE.MeshBasicMaterial({ color: pal.flame })
    );
    core.position.set(x, y, z + 0.46);
    root.add(core);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.72, length, 14), flameMat);
    plume.rotation.x = Math.PI / 2;
    plume.position.set(x, y, z + 0.46 + length * 0.48);
    root.add(plume);
    thrusters.push(plume);
  };

  const addCockpit = (x, y, z, sx = 0.68, sy = 0.52, sz = 1.45) => {
    // Pilot seat & helmet visible inside tinted canopy!
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), accentMat);
    helmet.position.set(x, y + 0.02, z - 0.12);
    root.add(helmet);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.14), darkMat);
    visor.position.set(x, y + 0.04, z - 0.28);
    root.add(visor);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.22), darkMat);
    seat.position.set(x, y - 0.08, z + 0.15);
    root.add(seat);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.84, 20, 14), glassMat);
    canopy.scale.set(sx, sy, sz);
    canopy.position.set(x, y, z);
    root.add(canopy);
  };

  const addWeaponMount = (x, y, z) => {
    if (weaponId === 'minigun') {
      const barrelCluster = new THREE.Group();
      barrelCluster.position.set(x, y, z - 0.75);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.4, 8), darkMat);
        b.rotation.x = Math.PI / 2;
        b.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0);
        barrelCluster.add(b);
      }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 12), metalMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.z = -0.35;
      barrelCluster.add(collar);
      root.add(barrelCluster);
      spinningParts.push(barrelCluster);
      muzzleOffsets.push(new THREE.Vector3(x, y, z - 1.5));
    } else if (weaponId === 'flamethrower') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.0, 12), accentMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(x, y, z - 0.3);
      root.add(tank);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.13, 0.45, 12), metalMat);
      bell.rotation.x = Math.PI / 2;
      bell.position.set(x, y, z - 0.95);
      root.add(bell);
      muzzleOffsets.push(new THREE.Vector3(x, y, z - 1.25));
    } else if (weaponId === 'swarm') {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 1.1), metalMat);
      pod.position.set(x, y, z - 0.2);
      root.add(pod);
      for (let r = -1; r <= 1; r += 2) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.15, 8), accentMat);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(x + r * 0.11, y, z - 0.78);
        root.add(cap);
      }
      muzzleOffsets.push(new THREE.Vector3(x, y, z - 0.9));
    } else if (weaponId === 'railgun') {
      for (const r of [-0.07, 0.07]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 2.2), metalMat);
        rail.position.set(x + r, y, z - 1.05);
        root.add(rail);
      }
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.65), accentMat);
      coil.position.set(x, y, z - 0.25);
      root.add(coil);
      muzzleOffsets.push(new THREE.Vector3(x, y, z - 2.2));
    } else {
      // autocannon / ram light cannons
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.65, 10), metalMat);
      housing.rotation.x = Math.PI / 2;
      housing.position.set(x, y, z - 0.2);
      root.add(housing);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 10), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(x, y, z - 0.9);
      root.add(barrel);
      muzzleOffsets.push(new THREE.Vector3(x, y, z - 1.6));
    }
  };

  if (spec.shape === 'striker') {
    const fuseGeo = createLatheFuselage([
      [0.01, 4.4],
      [0.34, 3.1],
      [0.64, 1.4],
      [0.72, -0.4],
      [0.62, -2.0],
      [0.38, -2.6],
    ], 18);
    const fuse = new THREE.Mesh(fuseGeo, hullMat);
    fuse.scale.set(1.05, 0.72, 1);
    root.add(fuse);

    addCockpit(0, 0.42, -0.45, 0.65, 0.52, 1.42);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        createExtrudedWing([[0.55, -0.5], [2.45, 0.3], [2.45, 1.5], [0.55, 1.2]], 0.14),
        hullMat
      );
      if (side < 0) wing.scale.x = -1;
      wing.position.y = 0.05;
      root.add(wing);

      const podGeo = createLatheFuselage([
        [0.44, 1.6],
        [0.56, 0.7],
        [0.54, -1.2],
        [0.42, -2.1],
      ], 16);
      const pod = new THREE.Mesh(podGeo, hullMat);
      pod.position.set(side * 2.25, -0.04, 0.5);
      root.add(pod);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 10, 18), accentMat);
      rim.position.set(side * 2.25, -0.04, -1.1);
      root.add(rim);

      const fin = new THREE.Mesh(
        createExtrudedWing([[0, 0], [0.1, 0], [0.95, 1.2], [0.1, 1.3]], 0.1),
        accentMat
      );
      fin.rotation.z = side * Math.PI * 0.42;
      fin.position.set(side * 2.6, 0.25, 0.9);
      root.add(fin);

      addThruster(side * 2.25, -0.04, 2.55, 0.42, 2.1);
      addWeaponMount(side * 1.35, -0.24, -0.8);
    }

    const tailFin = new THREE.Mesh(
      createExtrudedWing([[0, 0], [1.1, 0.95], [1.1, 1.6], [0, 1.35]], 0.1),
      accentMat
    );
    tailFin.rotation.z = Math.PI / 2;
    tailFin.position.set(0.05, 0.4, 1.0);
    root.add(tailFin);
  } else if (spec.shape === 'kestrel') {
    const fuseGeo = createLatheFuselage([
      [0.01, 4.1],
      [0.28, 2.9],
      [0.58, 1.0],
      [0.64, -0.8],
      [0.45, -2.2],
    ], 16);
    const fuse = new THREE.Mesh(fuseGeo, hullMat);
    fuse.scale.set(0.92, 0.68, 1);
    root.add(fuse);

    addCockpit(0, 0.36, -0.5, 0.56, 0.48, 1.3);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        createExtrudedWing([[0.45, 0.2], [2.5, -1.3], [2.7, -0.5], [0.45, 1.2]], 0.11),
        accentMat
      );
      if (side < 0) wing.scale.x = -1;
      wing.position.y = 0.04;
      root.add(wing);

      const pod = new THREE.Mesh(
        createLatheFuselage([[0.05, 1.2], [0.22, 0.4], [0.22, -0.8], [0.1, -1.1]], 12),
        metalMat
      );
      pod.position.set(side * 2.55, 0, -0.9);
      root.add(pod);

      const vfin = new THREE.Mesh(
        createExtrudedWing([[0, 0], [1.2, 0.5], [1.2, 1.1], [0, 0.85]], 0.09),
        hullMat
      );
      vfin.rotation.z = side < 0 ? Math.PI * 0.72 : Math.PI * 0.28;
      vfin.position.set(side * 0.35, 0.3, 1.1);
      root.add(vfin);

      addThruster(side * 0.4, 0, 2.2, 0.32, 1.75);
      addWeaponMount(side * 0.85, -0.22, -1.15);
    }
  } else if (spec.shape === 'comet') {
    const fuseGeo = createLatheFuselage([
      [0.01, 4.9],
      [0.24, 3.6],
      [0.52, 1.7],
      [0.72, -0.2],
      [0.88, -1.5],
      [0.78, -2.8],
    ], 20);
    const fuse = new THREE.Mesh(fuseGeo, hullMat);
    fuse.scale.set(0.95, 0.78, 1);
    root.add(fuse);

    const cowling = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.14, 10, 20), accentMat);
    cowling.position.set(0, 0, 1.1);
    root.add(cowling);

    addCockpit(0, 0.4, -0.55, 0.54, 0.44, 1.38);

    for (const side of [-1, 1]) {
      const stab = new THREE.Mesh(
        createExtrudedWing([[0.65, 0.6], [2.05, 1.65], [2.05, 2.3], [0.65, 2.2]], 0.1),
        hullMat
      );
      if (side < 0) stab.scale.x = -1;
      stab.position.y = 0.04;
      root.add(stab);

      addWeaponMount(side * 0.7, -0.24, -1.55);
    }

    const fin = new THREE.Mesh(
      createExtrudedWing([[0, 0], [1.2, 1.0], [1.2, 1.7], [0, 1.4]], 0.1),
      accentMat
    );
    fin.rotation.z = Math.PI / 2;
    fin.position.set(0.05, 0.65, 1.0);
    root.add(fin);

    addThruster(0, 0, 2.85, 0.64, 2.9);
  } else if (spec.shape === 'bastion') {
    const bridge = new THREE.Mesh(
      createExtrudedWing([[-1.6, -1.1], [1.6, -1.1], [1.6, 1.8], [-1.6, 1.8]], 0.62),
      metalMat
    );
    bridge.position.y = 0.3;
    root.add(bridge);

    addCockpit(0, 0.62, -0.35, 0.8, 0.54, 1.3);

    for (const side of [-1, 1]) {
      const podGeo = createLatheFuselage([
        [0.45, 3.1],
        [0.85, 2.2],
        [0.92, -0.6],
        [0.84, -2.5],
        [0.68, -2.9],
      ], 14);
      const pod = new THREE.Mesh(podGeo, hullMat);
      pod.scale.set(0.95, 0.85, 1);
      pod.position.set(side * 1.95, -0.05, 0.2);
      root.add(pod);

      const armorPlate = new THREE.Mesh(
        createExtrudedWing([[0, -1.8], [0.55, -1.4], [0.55, 1.8], [0, 2.1]], 0.72),
        accentMat
      );
      if (side < 0) armorPlate.scale.x = -1;
      armorPlate.position.set(side * 2.45, 0.32, 0.2);
      root.add(armorPlate);

      addThruster(side * 1.95, -0.05, 3.05, 0.55, 2.15);
      addWeaponMount(side * 1.95, 0.55, -1.55);
    }
  } else {
    // 'typhoon' - Sculpted Heavy Gunship
    const fuseGeo = createLatheFuselage([
      [0.01, 3.8],
      [0.65, 2.7],
      [0.95, 0.8],
      [0.92, -1.2],
      [0.72, -2.4],
    ], 18);
    const fuse = new THREE.Mesh(fuseGeo, hullMat);
    fuse.scale.set(1.08, 0.75, 1);
    root.add(fuse);

    addCockpit(0, 0.62, -0.5, 0.76, 0.54, 1.35);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        createExtrudedWing([[0.75, -0.7], [3.2, 0.2], [3.2, 1.4], [0.75, 1.4]], 0.18),
        hullMat
      );
      if (side < 0) wing.scale.x = -1;
      wing.position.y = 0.05;
      root.add(wing);

      const missileBox = new THREE.Mesh(
        createExtrudedWing([[0, -0.7], [0.75, -0.7], [0.75, 0.9], [0, 0.9]], 0.48),
        accentMat
      );
      missileBox.position.set(side * 1.25, 0.58, 0.35);
      root.add(missileBox);

      addWeaponMount(side * 1.65, -0.28, -0.95);
      addWeaponMount(side * 2.65, -0.24, -0.6);
      addThruster(side * 1.15, 0, 2.55, 0.46, 2.1);
    }
  }

  // If Ram weapon subclass selected, attach reinforced kinetic ramming prow at nose!
  if (weaponId === 'ram') {
    const prow = new THREE.Mesh(
      createExtrudedWing([[-1.15, 1.2], [0, -1.4], [1.15, 1.2], [0, 0.6]], 0.45),
      accentMat
    );
    prow.position.set(0, 0.15, -3.5);
    root.add(prow);

    const bumper = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.13, 8, 16, Math.PI), metalMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.rotation.z = Math.PI;
    bumper.position.set(0, -0.05, -3.35);
    root.add(bumper);
  }

  // Enable shadow casting & receiving on all ship parts
  root.traverse((obj) => {
    if (obj.isMesh && obj.material !== flameMat) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(spec.radius * 1.32, 16, 12),
    new THREE.MeshBasicMaterial({
      color: pal.flame,
      transparent: true,
      opacity: 0,
      wireframe: true,
    })
  );
  root.add(shieldBubble);

  return {
    mesh: root,
    thrusters,
    muzzleOffsets,
    spinningParts,
    shieldBubble,
  };
}
