import * as THREE from '../vendor/three.module.min.js';
import { SHIP_CLASSES, RIVAL_PALETTES, buildDetailedShip } from './ship_catalog.js';

const RIVAL_CALLSIGNS = [
  'KESTREL-2',
  'BASTION-4',
  'COMET-9',
  'TYPHOON-5',
  'STRIKER-11',
  'VULCAN-6',
];

const UP_VEC = new THREE.Vector3(0, 1, 0);
const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

export class RivalShip {
  constructor(index, world, scene) {
    this.index = index;
    this.world = world;
    this.scene = scene;
    this.name = RIVAL_CALLSIGNS[index % RIVAL_CALLSIGNS.length];

    const classOrder = [1, 3, 2, 4, 0, 2];
    const weaponOrder = ['minigun', 'ram', 'railgun', 'flamethrower', 'autocannon', 'swarm'];
    this.spec = SHIP_CLASSES[classOrder[index % classOrder.length]];
    this.palette = RIVAL_PALETTES[index % RIVAL_PALETTES.length];
    this.weaponId = weaponOrder[index % weaponOrder.length];

    this.isLightweight = this.spec.mass < 1.0;
    this.isHeavy = this.spec.mass >= 1.3;
    this.isBrawler = this.weaponId === 'ram' || this.weaponId === 'flamethrower';

    // Tougher, competitive shields so rivals aren't punching bags
    this.maxHp = Math.round(this.spec.maxHp * 1.25);
    this.hp = this.maxHp;
    this.radius = this.spec.radius;
    this.mass = this.spec.mass;

    const built = buildDetailedShip(this.spec, this.palette, this.weaponId);
    this.mesh = built.mesh;
    this.thrusters = built.thrusters;
    this.muzzleOffsets = built.muzzleOffsets;
    this.spinningParts = built.spinningParts || [];
    this.shieldBubble = built.shieldBubble;
    this.scene.add(this.mesh);

    const startT = 0.015 + Math.floor(index / 2) * 0.014;
    const p = world.curve.getPointAt(startT);
    const tan = world.curve.getTangentAt(startT).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

    const lat = (index % 2 === 0 ? -1 : 1) * (12 + (index % 3) * 6);
    const startX = p.x + right.x * lat;
    const startZ = p.z + right.z * lat;
    const floorY = world.getTerrainHeight(startX, startZ);

    this.altPref = 22 + (index % 3) * 34;
    this.pos = new THREE.Vector3(startX, floorY + this.altPref, startZ);
    this.forward = tan.clone();
    this.smoothedDesiredDir = tan.clone();
    this.vel = tan.clone().multiplyScalar(this.spec.maxSpeed * 0.85);
    this.roll = 0;

    this.nextCheckpoint = 1;
    this.lap = 0;
    this.totalProgress = startT;

    this.lanePref = lat;
    this.weaveTimer = 1 + index * 0.5;
    this.evadeTimer = 0;
    this.evadeDir = 1;
    this.evadeAltBias = 0;
    this.evadeLateral = 0;
    this.evadeSwitchCooldown = 0;
    this.hitFromBehindTimer = 0;
    this.boostTimer = 1.5 + index * 0.6;
    this.ramSurgeTimer = 0;
    this.ramCooldown = 0;
    this.turboTimer = 0;

    this.burnTimer = 0;
    this.burnDps = 0;

    this.alive = true;
    this.respawnTimer = 0;
    this.shieldFlash = 0;
    this.fireCooldown = 0.8 + index * 0.25;
    this.burstRemaining = 0;
    this.missileCooldown = 6 + index * 1.4;
    this.muzzleIdx = 0;

    this.trailPoints = [];
    this.trailMax = 14;
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.trailMax * 3), 3));
    this.trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: this.palette.flame, transparent: true, opacity: 0.42 })
    );
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);

    this._syncMesh(0.016);
  }

  applyBurn(duration, dps) {
    this.burnTimer = Math.max(this.burnTimer, duration);
    this.burnDps = Math.max(this.burnDps, dps);
  }

  damage(amount, attackerPos = null) {
    if (!this.alive) return false;
    this.hp -= amount;
    this.shieldFlash = 1;

    let attackedFromBehind = false;
    if (attackerPos) {
      const toAttacker = new THREE.Vector3().subVectors(attackerPos, this.pos);
      if (toAttacker.lengthSq() > 1e-4) {
        toAttacker.normalize();
        attackedFromBehind = toAttacker.dot(this.forward) < -0.15;
      }
    }

    if (this.isLightweight) {
      if (attackedFromBehind) {
        this.hitFromBehindTimer = 2.4;
        if (this.evadeSwitchCooldown <= 0) {
          this.evadeTimer = 1.05;
          this.evadeDir = Math.random() < 0.5 ? -1 : 1;
          this.evadeAltBias = Math.random() < 0.5 ? -28 : 30;
          this.lanePref = THREE.MathUtils.clamp(this.lanePref + this.evadeDir * 32, -44, 44);
          this.evadeSwitchCooldown = 0.7;
        }
      } else if (this.evadeTimer <= 0 && this.evadeSwitchCooldown <= 0) {
        this.evadeTimer = 0.7;
        this.evadeDir = Math.random() < 0.5 ? -1 : 1;
        this.lanePref = THREE.MathUtils.clamp(this.lanePref + this.evadeDir * 22, -42, 42);
        this.evadeSwitchCooldown = 0.65;
      }
    } else if (this.isHeavy || this.isBrawler) {
      // Heavyweights and brawlers push harder when provoked instead of fleeing
      this.boostTimer = Math.max(this.boostTimer, 1.6);
      if (this.evadeTimer <= 0 && !attackedFromBehind && this.evadeSwitchCooldown <= 0) {
        this.evadeTimer = 0.35;
        this.evadeDir = Math.random() < 0.5 ? -1 : 1;
        this.evadeSwitchCooldown = 0.75;
      }
    } else if (this.evadeTimer <= 0 && this.evadeSwitchCooldown <= 0) {
      this.evadeTimer = 0.75;
      this.evadeDir = Math.random() < 0.5 ? -1 : 1;
      this.lanePref = THREE.MathUtils.clamp(this.lanePref + this.evadeDir * 24, -40, 40);
      this.evadeSwitchCooldown = 0.65;
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.burnTimer = 0;
      this.hitFromBehindTimer = 0;
      this.ramSurgeTimer = 0;
      this.respawnTimer = 10.0; // Meaningful 10-second death penalty!
      this.mesh.visible = false;
      this.trailLine.visible = false;
      return true;
    }
    return false;
  }

  update(dt, elapsed, playerProgress, combatSystem, playerPos, playerCheckpoint, playerVel, playerForward, allRivals = [], leaderProgress = playerProgress) {
    if (!this.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.alive = true;
        this.hp = this.maxHp;
        this.mesh.visible = true;
        this.trailLine.visible = true;
        this.trailPoints.length = 0;

        // If rival fell more than 0.28 lap behind during the 10s downtime, re-enter behind the pack so race stays packed
        const gap = playerProgress - this.totalProgress;
        if (gap > 0.28) {
          const targetT = (((playerProgress - 0.09) % 1) + 1) % 1;
          const pt = this.world.curve.getPointAt(targetT);
          const tan = this.world.curve.getTangentAt(targetT).normalize();
          const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
          const lat = (Math.random() - 0.5) * 32;
          const rx = pt.x + right.x * lat;
          const rz = pt.z + right.z * lat;
          const fy = this.world.getTerrainHeight(rx, rz);
          this.pos.set(rx, Math.min(this.world.maxFlightHeight - 20, fy + 24), rz);
          this.forward.copy(tan);
          this.smoothedDesiredDir.copy(tan);
          this.evadeLateral = 0;
          this.vel.copy(tan).multiplyScalar(this.spec.maxSpeed * 0.9);
          this.nextCheckpoint = Math.max(1, playerCheckpoint);
        } else {
          const cp = this.world.checkpoints[this.nextCheckpoint];
          const fy = this.world.getTerrainHeight(this.pos.x, this.pos.z);
          this.pos.y = Math.min(this.world.maxFlightHeight - 20, Math.max(this.pos.y, fy + 24));
          const dir = new THREE.Vector3().subVectors(cp.pos, this.pos).normalize();
          this.forward.copy(dir);
          this.smoothedDesiredDir.copy(dir);
          this.evadeLateral = 0;
          this.vel.copy(dir).multiplyScalar(this.spec.maxSpeed * 0.85);
        }
      }
      return;
    }

    // Apply burn DOT from flamethrower
    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      if (Math.random() < 0.35) {
        combatSystem.spawnExplosion(this.pos, 0xff6a1a, 2, 0.35);
      }
      const killedByBurn = this.damage(this.burnDps * dt);
      if (killedByBurn) {
        combatSystem.spawnExplosion(this.pos, 0xff6a1a, 28, 1.3);
        return;
      }
    }

    const targetCp = this.world.checkpoints[this.nextCheckpoint];
    const cpDx = this.pos.x - targetCp.pos.x;
    const cpDz = this.pos.z - targetCp.pos.z;
    if (cpDx * cpDx + cpDz * cpDz < targetCp.radius * targetCp.radius) {
      const passedCp = this.nextCheckpoint;
      this.nextCheckpoint = (this.nextCheckpoint + 1) % this.world.checkpoints.length;
      if (passedCp === 0) {
        this.lap += 1;
      }
    }

    // Wind rings give rivals a speed surge too
    for (const ring of this.world.windRings) {
      if (this.turboTimer <= 0 && this.pos.distanceTo(ring.pos) < ring.radius) {
        this.turboTimer = 1.4;
        break;
      }
    }

    this.weaveTimer -= dt;
    if (this.weaveTimer <= 0) {
      this.weaveTimer = 1.6 + Math.random() * 2.2;
      this.lanePref = (Math.random() - 0.5) * 54;
      // Vary vertical flight across low, mid, and high canyon levels
      const tierRoll = Math.random();
      if (tierRoll < 0.35) this.altPref = 18 + Math.random() * 14;
      else if (tierRoll < 0.72) this.altPref = 54 + Math.random() * 26;
      else this.altPref = 96 + Math.random() * 26;
    }
    if (this.evadeTimer > 0) this.evadeTimer -= dt;
    if (this.evadeSwitchCooldown > 0) this.evadeSwitchCooldown -= dt;
    if (this.hitFromBehindTimer > 0) this.hitFromBehindTimer -= dt;
    if (this.ramSurgeTimer > 0) this.ramSurgeTimer -= dt;
    if (this.ramCooldown > 0) this.ramCooldown -= dt;
    if (this.turboTimer > 0) this.turboTimer -= dt;

    const cp = this.world.checkpoints[this.nextCheckpoint];
    const cpRight = new THREE.Vector3(-cp.tan.z, 0, cp.tan.x).normalize();
    const goalPos = cp.pos.clone().addScaledVector(cpRight, this.lanePref);
    const goalGround = this.world.getTerrainHeight(goalPos.x, goalPos.z);
    goalPos.y = THREE.MathUtils.clamp(
      Math.max(goalGround + this.altPref, cp.pos.y - 4),
      goalGround + 14,
      this.world.maxFlightHeight - 16
    );

    const raceDir = new THREE.Vector3().subVectors(goalPos, this.pos).normalize();
    const gapToLeader = Math.max(0, leaderProgress - this.totalProgress);
    const playerGap = playerProgress - this.totalProgress;

    // Приоритет №1 — гонка и кольца скорости! Притягиваемся к кольцам впереди по курсу
    if (!(this.isLightweight && this.hitFromBehindTimer > 0)) {
      let bestRing = null;
      let bestRingDist = 170;
      for (const ring of this.world.windRings) {
        const toRing = new THREE.Vector3().subVectors(ring.pos, this.pos);
        const d = toRing.length();
        if (d < bestRingDist && d > 12 && toRing.divideScalar(d).dot(raceDir) > 0.74) {
          bestRingDist = d;
          bestRing = ring;
        }
      }
      if (bestRing) {
        const ringDir = new THREE.Vector3().subVectors(bestRing.pos, this.pos).normalize();
        const ringPull = gapToLeader > 0.02 ? 0.56 : 0.42;
        raceDir.lerp(ringDir, ringPull).normalize();
      }
    }

    const desiredDir = raceDir.clone();

    // Выбор боевой цели: игрок или ближайший конкурент за лидерство впереди по трассе
    const targetInfo = this._selectCombatTarget(playerPos, playerVel, playerProgress, cp.tan, allRivals);
    const { targetPos, targetVel, targetRival, distTarget, dirToTarget } = targetInfo;

    // Геометрия относительно игрока (для паттернов легковесов при дуэли с игроком)
    const toPlayer = new THREE.Vector3().subVectors(playerPos, this.pos);
    const distPlayer = toPlayer.length();
    const dirToPlayer = distPlayer > 1e-3 ? toPlayer.clone().divideScalar(distPlayer) : this.forward.clone();
    const dirFromPlayer = dirToPlayer.clone().negate();
    const playerAimDot = playerForward ? dirFromPlayer.dot(playerForward) : 1;
    const isPlayerBehindRival = dirToPlayer.dot(this.forward) < -0.2;
    const isFlankingOrBehindPlayer = playerAimDot < 0.35;

    // Легковес чувствует прицел в спину и уходит с линии огня, не теряя темпа вперёд
    if (this.isLightweight && distPlayer < 175 && isPlayerBehindRival && playerAimDot > 0.86) {
      this.hitFromBehindTimer = Math.max(this.hitFromBehindTimer, 0.9);
      if (this.evadeTimer <= 0 && this.evadeSwitchCooldown <= 0) {
        this.evadeTimer = 0.85;
        this.evadeDir = Math.random() < 0.5 ? -1 : 1;
        this.evadeAltBias = Math.random() < 0.5 ? -26 : 28;
        this.evadeSwitchCooldown = 0.65;
      }
    }

    const targetForwardDot = dirToTarget.dot(raceDir);
    let combatSpeedBonus = 0;

    // Боевые паттерны подчинены главной задаче — не терять курс на 1-е место!
    if (this.isLightweight && this.hitFromBehindTimer > 0) {
      const pFwd = playerForward || cp.tan;
      const evadeLateral = new THREE.Vector3().crossVectors(pFwd, UP_VEC).normalize();
      const breakVec = evadeLateral
        .multiplyScalar(this.evadeDir * 1.05)
        .add(new THREE.Vector3(0, this.evadeAltBias * 0.022, 0));
      desiredDir.lerp(raceDir.clone().add(breakVec).normalize(), 0.62).normalize();
      combatSpeedBonus = 0.16;
    } else if (this.isLightweight && !targetRival && isFlankingOrBehindPlayer && distPlayer < 245 && targetForwardDot > 0.05) {
      // Легковес сбоку/сзади от идущего впереди игрока: агрессивно поджимает на обгоне
      const leadPos = targetPos
        .clone()
        .addScaledVector(targetVel, 0.25)
        .addScaledVector(playerForward || cp.tan, -10);
      const huntDir = leadPos.sub(this.pos).normalize();
      desiredDir.lerp(huntDir, distPlayer < 140 ? 0.48 : 0.34).normalize();
      combatSpeedBonus = 0.14;
    } else if (this.weaponId === 'ram' && distTarget < 215 && targetForwardDot > 0.18) {
      // Таран идёт на перехват ТОЛЬКО целей по курсу вперёд (в обгоне или рубке за позицию)
      const leadTime = THREE.MathUtils.clamp(distTarget / 160, 0.05, 0.52);
      const interceptPos = targetPos.clone().addScaledVector(targetVel, leadTime);
      const interceptDir = interceptPos.sub(this.pos).normalize();
      const blend = distTarget < 110 ? 0.56 : 0.40;
      desiredDir.lerp(interceptDir, blend).normalize();
      combatSpeedBonus = 0.12;

      if (distTarget < 120 && dirToTarget.dot(this.forward) > 0.60 && this.ramCooldown <= 0) {
        this.ramSurgeTimer = 0.9;
        this.ramCooldown = 3.0;
      }
    } else if (this.weaponId === 'flamethrower' && distTarget < 200 && targetForwardDot > 0.18) {
      // Огнемёт сближается при обгоне или плотном бое по трассе
      const closeTarget = targetPos.clone().addScaledVector(targetVel, 0.2);
      const closeDir = closeTarget.sub(this.pos).normalize();
      const blend = distTarget < 95 ? 0.54 : 0.38;
      desiredDir.lerp(closeDir, blend).normalize();
      combatSpeedBonus = 0.10;
    } else if ((this.isHeavy || this.weaponId === 'minigun') && distTarget < 225 && targetForwardDot > 0.22) {
      // Тяжеловесы и пулемётчики подрезают впереди идущих, но держат курс на финиш
      const leadPos = targetPos.clone().addScaledVector(targetVel, 0.25);
      const fightDir = leadPos.sub(this.pos).normalize();
      desiredDir.lerp(fightDir, 0.32).normalize();
      combatSpeedBonus = 0.06;
    } else if (distTarget < 200 && targetForwardDot > 0.32) {
      // Остальные классы слегка доворачивают на цель по пути к чекпоинту
      desiredDir.lerp(dirToTarget, 0.20).normalize();
    }

    // Terrain floor, ceiling, and rock pillar avoidance
    const lookX = this.pos.x + this.forward.x * 40;
    const lookZ = this.pos.z + this.forward.z * 40;
    const aheadFloor = this.world.getTerrainHeight(lookX, lookZ);
    if (this.pos.y < aheadFloor + 18) {
      desiredDir.y += ((aheadFloor + 18 - this.pos.y) / 18) * 1.05;
    }
    if (this.pos.y > this.world.maxFlightHeight - 16) {
      desiredDir.y -= ((this.pos.y - (this.world.maxFlightHeight - 16)) / 16) * 0.95;
    }

    for (let i = 0; i < this.world.obstacles.length; i++) {
      const ob = this.world.obstacles[i];
      if (ob.type === 'boxBridge') continue;
      if (this.pos.y < ob.yMin || this.pos.y > ob.yMax) continue;
      const dx = this.pos.x - ob.x;
      const dz = this.pos.z - ob.z;
      const dSq = dx * dx + dz * dz;
      const safeR = ob.radius + 26;
      if (dSq < safeR * safeR && dSq > 1e-4) {
        const d = Math.sqrt(dSq);
        const push = (safeR - d) / safeR;
        desiredDir.x += (dx / d) * push * 2.1;
        desiredDir.z += (dz / d) * push * 2.1;
      }
    }
    desiredDir.normalize();
    this.smoothedDesiredDir.lerp(desiredDir, damp(7.5, dt)).normalize();

    const agilityMult = this.isLightweight && this.hitFromBehindTimer > 0 ? 1.35 : 1.0;
    const turnLambda = (2.1 + this.spec.agility * 1.55) * agilityMult;
    const prevForward = this.forward.clone();
    this.forward.lerp(this.smoothedDesiredDir, damp(turnLambda, dt)).normalize();

    // Гонка за лидерство: отстающие от 1-го места быстрее перезаряжают буст и жмут газ!
    const boostDrainMult = gapToLeader > 0.02 ? 1.45 : 1.0;
    this.boostTimer -= dt * (this.boostTimer > 0 ? 1.0 : boostDrainMult);
    if (this.boostTimer <= -2.8) this.boostTimer = 2.8 + Math.random() * 2.0;
    const isBoosting = this.boostTimer > 0 || this.ramSurgeTimer > 0 || this.turboTimer > 0;

    let speedMult = isBoosting ? 1.10 : 0.99;
    if (gapToLeader > 0.015) {
      // Догоняем 1-е место и цепляемся за лидеров
      speedMult = Math.max(speedMult, 1.13 + Math.min(0.09, gapToLeader * 0.55));
    } else if (playerGap < -0.28) {
      // Лишь при огромном отрыве от игрока чуть выравниваем темп, но не сдаём лидерство на ровном месте
      speedMult = 0.95;
    }
    speedMult += combatSpeedBonus;
    if (this.ramSurgeTimer > 0) speedMult = Math.max(speedMult, 1.30);
    else if (this.turboTimer > 0) speedMult = Math.max(speedMult, 1.22);

    const targetSpeed = this.spec.maxSpeed * speedMult;
    const curSpeed = this.vel.length();
    const newSpeed = THREE.MathUtils.lerp(curSpeed, targetSpeed, damp(3.2, dt));

    const targetEvadeLat =
      this.evadeTimer > 0
        ? this.evadeDir * (this.isLightweight && this.hitFromBehindTimer > 0 ? 32 : 22)
        : 0;
    this.evadeLateral = THREE.MathUtils.lerp(this.evadeLateral, targetEvadeLat, damp(9, dt));

    const desiredVel = this.forward.clone().multiplyScalar(newSpeed);
    if (Math.abs(this.evadeLateral) > 0.1) {
      const right = new THREE.Vector3().crossVectors(this.forward, UP_VEC).normalize();
      desiredVel.addScaledVector(right, this.evadeLateral);
    }

    this.vel.lerp(desiredVel, damp(9.5, dt));
    this.pos.addScaledVector(this.vel, dt);

    const col = this.world.resolveShipCollision(this.pos, this.vel, this.radius, this.mass);
    if (col.collided && this.vel.lengthSq() > 4) {
      const deflectedDir = this.vel.clone().normalize();
      this.forward.lerp(deflectedDir, 0.35).normalize();
      this.smoothedDesiredDir.lerp(deflectedDir, 0.5).normalize();
    }
    if (col.hitSeverity > 0.25) {
      this.damage(col.hitSeverity * 9);
    }

    const yawRate = (prevForward.x * this.forward.z - prevForward.z * this.forward.x) / Math.max(dt, 0.001);
    const evadeRoll = (this.evadeLateral / 28) * (this.hitFromBehindTimer > 0 ? 0.85 : 0.55);
    this.roll = THREE.MathUtils.lerp(
      this.roll,
      THREE.MathUtils.clamp(yawRate * 0.65 - evadeRoll, -1.05, 1.05),
      damp(7.5, dt)
    );

    this._syncMesh(dt, elapsed, isBoosting);

    const rawT = this.world.getClosestTrackT(this.pos);
    this.totalProgress = this.lap + rawT;

    if (this.shieldFlash > 0) {
      this.shieldFlash = Math.max(0, this.shieldFlash - dt * 5);
      this.shieldBubble.material.opacity = this.shieldFlash * 0.55;
    }

    // Archetype & Weapon-Specific Combat AI
    this._updateCombatAI(dt, combatSystem, targetPos, targetVel, targetRival, distTarget, dirToTarget, isFlankingOrBehindPlayer);
  }

  _selectCombatTarget(playerPos, playerVel, playerProgress, cpTan, allRivals) {
    const toPlayer = new THREE.Vector3().subVectors(playerPos, this.pos);
    const distPlayer = toPlayer.length();
    const dirToPlayer = distPlayer > 1e-3 ? toPlayer.clone().divideScalar(distPlayer) : this.forward.clone();
    const playerAheadOrNear = dirToPlayer.dot(cpTan) > -0.18 || (this.totalProgress - playerProgress < 0.035 && distPlayer < 175);

    // Если игрок впереди или рядом в борьбе, держим его в приоритете; иначе ищем впереди идущего бота-лидера!
    if (distPlayer < 235 && playerAheadOrNear) {
      return {
        targetPos: playerPos,
        targetVel: playerVel || new THREE.Vector3(),
        targetRival: null,
        distTarget: distPlayer,
        dirToTarget: dirToPlayer,
      };
    }

    let bestRival = null;
    let bestScore = -Infinity;
    let bestDist = distPlayer;
    let bestDir = dirToPlayer;

    for (const r of allRivals) {
      if (!r.alive || r === this) continue;
      const toR = new THREE.Vector3().subVectors(r.pos, this.pos);
      const d = toR.length();
      if (d > 240 || d < 2) continue;
      const dir = toR.clone().divideScalar(d);
      const fwdDot = dir.dot(cpTan);
      if (fwdDot < 0.1) continue;
      // Приоритет целям выше в таблице и ближе по дистанции
      const leadBonus = r.totalProgress >= this.totalProgress ? 120 : 0;
      const score = leadBonus + fwdDot * 100 - d * 0.45;
      if (score > bestScore) {
        bestScore = score;
        bestRival = r;
        bestDist = d;
        bestDir = dir;
      }
    }

    if (bestRival) {
      return {
        targetPos: bestRival.pos,
        targetVel: bestRival.vel,
        targetRival: bestRival,
        distTarget: bestDist,
        dirToTarget: bestDir,
      };
    }

    return {
      targetPos: playerPos,
      targetVel: playerVel || new THREE.Vector3(),
      targetRival: null,
      distTarget: distPlayer,
      dirToTarget: dirToPlayer,
    };
  }

  _updateCombatAI(dt, combatSystem, targetPos, targetVel, targetRival, distTarget, dirToTarget, isFlankingOrBehindPlayer) {
    const flankAggro = !targetRival && this.isLightweight && isFlankingOrBehindPlayer;
    const fleeing = this.isLightweight && this.hitFromBehindTimer > 0;
    const rateMult = flankAggro ? 0.66 : fleeing ? 1.35 : 1.0;

    // Spin minigun barrels when actively engaging
    if (this.weaponId === 'minigun' && distTarget < 250 && dirToTarget.dot(this.forward) > 0.25) {
      for (const sp of this.spinningParts) {
        sp.rotation.z += dt * 24;
      }
    }

    this.fireCooldown -= dt;
    const maxRange =
      this.weaponId === 'flamethrower'
        ? 98
        : this.weaponId === 'railgun'
        ? 310
        : 255;

    if (this.fireCooldown <= 0 && distTarget < maxRange) {
      const minDot = this.weaponId === 'flamethrower' ? 0.35 : 0.24;
      if (dirToTarget.dot(this.forward) > minDot) {
        const projSpeed =
          this.weaponId === 'railgun'
            ? 620
            : this.weaponId === 'flamethrower'
            ? 175
            : this.weaponId === 'minigun'
            ? 350
            : 340;

        const leadFactor = flankAggro ? 0.82 : this.isHeavy ? 0.68 : 0.58;
        const leadTime = (distTarget / projSpeed) * leadFactor;
        const aimedTarget = targetPos.clone().addScaledVector(targetVel || new THREE.Vector3(), leadTime);
        const rawAimDir = aimedTarget.sub(this.pos).normalize();

        const spread =
          this.weaponId === 'flamethrower'
            ? 0.08
            : this.weaponId === 'railgun'
            ? (flankAggro ? 0.018 : 0.032)
            : this.weaponId === 'minigun'
            ? (flankAggro ? 0.045 : 0.075)
            : flankAggro
            ? 0.038
            : 0.065;

        const aimDir = rawAimDir
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.5) * spread * 0.8,
              (Math.random() - 0.5) * spread
            )
          )
          .normalize();

        const muzzle = this.getMuzzleWorldPos();

        if (this.weaponId === 'flamethrower') {
          this.fireCooldown = (0.085 + Math.random() * 0.03) * rateMult;
          combatSystem.spawnBolt(muzzle, aimDir, false, 0xff6a1a, this, 5.2, {
            kind: 'flame',
            speed: 175,
            life: 0.48,
          });
        } else if (this.weaponId === 'minigun') {
          if (this.burstRemaining <= 0) this.burstRemaining = 5;
          this.burstRemaining -= 1;
          this.fireCooldown = (this.burstRemaining > 0 ? 0.11 : 0.55) * rateMult;
          combatSystem.spawnBolt(muzzle, aimDir, false, this.palette.flame, this, 4.8, {
            kind: 'bolt',
            speed: 350,
          });
        } else if (this.weaponId === 'railgun') {
          this.fireCooldown = (1.25 + Math.random() * 0.45) * rateMult;
          combatSystem.spawnBolt(muzzle, aimDir, false, 0xfff0c2, this, 21, {
            kind: 'rail',
            speed: 620,
          });
        } else if (this.weaponId === 'ram') {
          this.fireCooldown = (0.36 + Math.random() * 0.22) * rateMult;
          combatSystem.spawnBolt(muzzle, aimDir, false, this.palette.flame, this, 7.5, {
            kind: 'bolt',
            speed: 330,
          });
        } else if (this.weaponId === 'swarm') {
          this.fireCooldown = (1.75 + Math.random() * 0.7) * rateMult;
          combatSystem.spawnEnemyMissile(muzzle, aimDir, this.palette.accent, {
            isSwarm: true,
            damage: 12,
            speed: 178,
            turnRate: 4.3,
            target: targetRival,
          });
        } else {
          this.fireCooldown = (0.28 + Math.random() * 0.16) * rateMult;
          combatSystem.spawnBolt(muzzle, aimDir, false, this.palette.flame, this, 9.0, {
            kind: 'bolt',
            speed: 360,
          });
        }
      } else {
        this.fireCooldown = 0.16;
      }
    }

    this.missileCooldown -= dt * (flankAggro ? 1.6 : 1.0);
    if (this.missileCooldown <= 0 && distTarget < 235 && distTarget > 38 && dirToTarget.dot(this.forward) > 0.25) {
      this.missileCooldown = (6.5 + Math.random() * 4.5) * rateMult;
      const launchProb = flankAggro ? 0.85 : this.isHeavy ? 0.75 : 0.65;
      if (Math.random() < launchProb) {
        combatSystem.spawnEnemyMissile(this.pos.clone(), this.forward.clone(), this.palette.accent, {
          target: targetRival,
        });
      }
    }
  }

  getMuzzleWorldPos() {
    const local = this.muzzleOffsets[this.muzzleIdx % this.muzzleOffsets.length] || new THREE.Vector3(0, 0, -2);
    this.muzzleIdx++;
    return local.clone().applyQuaternion(this.mesh.quaternion).add(this.pos);
  }

  _syncMesh(dt, elapsed = 0, boosting = false) {
    this.mesh.position.copy(this.pos);
    const lookTarget = this.pos.clone().add(this.forward);
    this.mesh.lookAt(lookTarget);
    this.mesh.rotateY(Math.PI);
    this.mesh.rotateZ(this.roll);

    const pulse = (boosting ? 1.38 : 0.85) + Math.sin(elapsed * 22 + this.index) * 0.16;
    for (const th of this.thrusters) {
      th.scale.set(1, pulse, 1);
    }

    const tail = this.pos.clone().addScaledVector(this.forward, -3.5);
    this.trailPoints.unshift(tail);
    if (this.trailPoints.length > this.trailMax) this.trailPoints.pop();
    const attr = this.trailLine.geometry.getAttribute('position');
    for (let i = 0; i < this.trailMax; i++) {
      const tp = this.trailPoints[Math.min(i, this.trailPoints.length - 1)] || this.pos;
      attr.setXYZ(i, tp.x, tp.y, tp.z);
    }
    attr.needsUpdate = true;
  }
}
