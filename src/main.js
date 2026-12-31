import * as THREE from '../vendor/three.module.min.js';
import { CanyonWorld } from './world.js';
import { SHIP_CLASSES, WEAPON_CLASSES, buildDetailedShip } from './ship_catalog.js';
import { RivalShip } from './rivals.js';
import { CombatSystem } from './combat.js';
import { SoundEngine } from './audio.js';

const TOTAL_LAPS = 2;
const RIVAL_COUNT = 6;
const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

class StarRacersGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.4, 3200);

    this.audio = new SoundEngine();
    this.world = new CanyonWorld(this.scene);
    this.combat = new CombatSystem(this.scene, this.world);

    this.selectedClassIndex = 0;
    this.selectedWeaponIndex = 0;
    this.playerVisual = null;
    this.playerShipRoot = new THREE.Group();
    this.scene.add(this.playerShipRoot);

    this.rivals = [];
    this.keys = new Set();
    this.mouseDown = false;

    this.state = 'menu';
    this.elapsed = 0;
    this.raceTime = 0;
    this.countdownTimer = 0;
    this.lastBeepSecond = 4;

    this.player = {
      spec: SHIP_CLASSES[0],
      weapon: WEAPON_CLASSES[0],
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      forward: new THREE.Vector3(0, 0, -1),
      aimYaw: 0,
      aimPitch: 0,
      roll: 0,
      shield: 125,
      maxShield: 125,
      boost: 100,
      boostExhausted: false,
      missiles: 4,
      missileRecharge: 0,
      overheatTimer: 0, // 6-second recovery penalty if destroyed
      dodgeTimer: 0,
      dodgeDir: 1,
      turboTimer: 0,
      ramSurgeTimer: 0,
      ramCooldown: 0,
      fireCooldown: 0,
      muzzleIdx: 0,
      nextCheckpoint: 1,
      lap: 0,
      totalProgress: 0,
      score: 0,
      kills: 0,
      damageFlash: 0,
      hitmarkerTimer: 0,
      camShake: 0,
      shieldFlash: 0,
      lockedTarget: null,
    };

    this.camPos = new THREE.Vector3();
    this.camDir = new THREE.Vector3(0, 0, -1);
    this.camLookDir = new THREE.Vector3(0, 0, -1);
    this.camDist = 13.5;
    this.camArmDist = 13.5;
    this.camMinY = 0;
    this.bannerTimer = 0;

    this._cacheDom();
    this._buildSelectors();
    this._rebuildLoadoutVisual();
    this._bindEvents();
    this._spawnRivals();
    this._positionInHangar();

    this.lastTime = performance.now();
    requestAnimationFrame((now) => this._loop(now));
  }

  _cacheDom() {
    this.dom = {
      hud: document.getElementById('hud'),
      menu: document.getElementById('menu-overlay'),
      pause: document.getElementById('pause-overlay'),
      finish: document.getElementById('finish-overlay'),
      countdown: document.getElementById('countdown'),
      damageFlash: document.getElementById('damage-flash'),
      targetLayer: document.getElementById('target-layer'),
      waypoint: document.getElementById('waypoint-marker'),
      wpDist: document.getElementById('wp-dist'),
      eventBanner: document.getElementById('event-banner'),
      missileAlert: document.getElementById('missile-alert'),
      hitmarker: document.getElementById('hitmarker'),
      pos: document.getElementById('hud-pos'),
      lap: document.getElementById('hud-lap'),
      time: document.getElementById('hud-time'),
      score: document.getElementById('hud-score'),
      kills: document.getElementById('hud-kills'),
      shipName: document.getElementById('hud-ship-name'),
      hpStatus: document.getElementById('hud-hp-status'),
      shieldPct: document.getElementById('hud-shield-pct'),
      boostPct: document.getElementById('hud-boost-pct'),
      barShield: document.getElementById('bar-shield'),
      barBoost: document.getElementById('bar-boost'),
      missilePips: document.getElementById('missile-pips'),
      minimap: document.getElementById('minimap'),
      shipSelector: document.getElementById('ship-selector'),
      weaponSelector: document.getElementById('weapon-selector'),
      selName: document.getElementById('sel-name'),
      selRole: document.getElementById('sel-role'),
      selDesc: document.getElementById('sel-desc'),
      selWeaponDesc: document.getElementById('sel-weapon-desc'),
      statSpeed: document.getElementById('stat-speed'),
      statAgility: document.getElementById('stat-agility'),
      statArmor: document.getElementById('stat-armor'),
      statFire: document.getElementById('stat-fire'),
      finShip: document.getElementById('fin-ship'),
      finPlace: document.getElementById('finish-place'),
      finTime: document.getElementById('fin-time'),
      finKills: document.getElementById('fin-kills'),
      finScore: document.getElementById('fin-score'),
    };
    this.minimapCtx = this.dom.minimap.getContext('2d');
  }

  _buildSelectors() {
    this.dom.shipSelector.innerHTML = '';
    SHIP_CLASSES.forEach((sc, idx) => {
      const btn = document.createElement('div');
      btn.className = 'ship-tab';
      btn.innerHTML = `${sc.name.split('-')[0]}<small>${sc.role.split(' ')[0]}</small>`;
      btn.addEventListener('click', () => {
        this.selectedClassIndex = idx;
        this._rebuildLoadoutVisual();
      });
      this.dom.shipSelector.appendChild(btn);
    });

    this.dom.weaponSelector.innerHTML = '';
    WEAPON_CLASSES.forEach((wc, idx) => {
      const btn = document.createElement('div');
      btn.className = 'ship-tab';
      btn.innerHTML = `${wc.short}`;
      btn.addEventListener('click', () => {
        this.selectedWeaponIndex = idx;
        this._rebuildLoadoutVisual();
      });
      this.dom.weaponSelector.appendChild(btn);
    });
  }

  _rebuildLoadoutVisual() {
    const spec = SHIP_CLASSES[this.selectedClassIndex];
    const weapon = WEAPON_CLASSES[this.selectedWeaponIndex];
    this.player.spec = spec;
    this.player.weapon = weapon;

    Array.from(this.dom.shipSelector.children).forEach((el, i) => {
      el.classList.toggle('active', i === this.selectedClassIndex);
    });
    Array.from(this.dom.weaponSelector.children).forEach((el, i) => {
      el.classList.toggle('active', i === this.selectedWeaponIndex);
    });

    this.dom.selName.textContent = spec.name;
    this.dom.selRole.textContent = `${spec.role} · ${weapon.name}`;
    this.dom.selDesc.textContent = spec.desc;
    this.dom.selWeaponDesc.textContent = `Оружие: ${weapon.desc}`;
    this.dom.statSpeed.style.width = `${spec.stats.speed}%`;
    this.dom.statAgility.style.width = `${spec.stats.agility}%`;
    this.dom.statArmor.style.width = `${spec.stats.armor}%`;
    this.dom.statFire.style.width = `${spec.stats.firepower}%`;

    while (this.playerShipRoot.children.length > 0) {
      this.playerShipRoot.remove(this.playerShipRoot.children[0]);
    }
    this.playerVisual = buildDetailedShip(spec, null, weapon.id);
    this.playerShipRoot.add(this.playerVisual.mesh);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.state === 'racing' || this.state === 'countdown') {
        if (e.code === 'KeyQ') this._fireMissile();
        if (e.code === 'Space') {
          e.preventDefault();
          this._triggerDodge();
        }
        if (e.code === 'KeyM') {
          const on = this.audio.toggleMusic();
          this._showBanner(on ? 'МУЗЫКА ВКЛ' : 'МУЗЫКА ВЫКЛ');
        }
      }
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    window.addEventListener('mousemove', (e) => {
      if (this.state !== 'racing' && this.state !== 'countdown') return;
      if (document.pointerLockElement === this.canvas) {
        const sens = 0.0021;
        this.player.aimYaw -= e.movementX * sens;
        this.player.aimPitch -= e.movementY * sens;
      } else {
        const nx = (e.clientX / window.innerWidth - 0.5) * 2;
        const ny = (e.clientY / window.innerHeight - 0.5) * 2;
        this.player.aimYaw -= nx * 0.025;
        this.player.aimPitch = THREE.MathUtils.clamp(-ny * 0.55, -0.55, 0.55);
      }
      this.player.aimPitch = THREE.MathUtils.clamp(this.player.aimPitch, -0.62, 0.62);
    });

    window.addEventListener('mousedown', (e) => {
      if (this.state !== 'racing') return;
      if (e.button === 0) {
        this.mouseDown = true;
        if (document.pointerLockElement !== this.canvas) {
          this.canvas.requestPointerLock?.();
        }
      } else if (e.button === 2) {
        this._fireMissile();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.state === 'racing') {
        this.state = 'paused';
        this.mouseDown = false;
        this.dom.pause.classList.remove('hidden');
        this.audio.setEngineState(0, false, false);
      }
    });

    document.getElementById('btn-launch').addEventListener('click', () => this.startRace());
    document.getElementById('btn-resume').addEventListener('click', () => {
      this.dom.pause.classList.add('hidden');
      this.state = 'racing';
      this.canvas.requestPointerLock?.();
    });
    document.getElementById('btn-to-hangar').addEventListener('click', () => this._returnToHangar());
    document.getElementById('btn-finish-restart').addEventListener('click', () => {
      this.dom.finish.classList.add('hidden');
      this.startRace();
    });
    document.getElementById('btn-finish-hangar').addEventListener('click', () => this._returnToHangar());
  }

  _spawnRivals() {
    for (const r of this.rivals) {
      this.scene.remove(r.mesh);
      this.scene.remove(r.trailLine);
    }
    this.rivals = [];
    for (let i = 0; i < RIVAL_COUNT; i++) {
      this.rivals.push(new RivalShip(i, this.world, this.scene));
    }
  }

  _positionInHangar() {
    const startPt = this.world.curve.getPointAt(0);
    const tan = this.world.curve.getTangentAt(0).normalize();
    const floorY = this.world.getTerrainHeight(startPt.x, startPt.z);

    this.playerShipRoot.position.set(startPt.x, floorY + 18, startPt.z);
    this.playerShipRoot.lookAt(startPt.x + tan.x, floorY + 18, startPt.z + tan.z);
    this.playerShipRoot.rotateY(Math.PI);
  }

  _returnToHangar() {
    document.exitPointerLock?.();
    this.state = 'menu';
    this.mouseDown = false;
    this.audio.setEngineState(0, false, false);
    this.dom.pause.classList.add('hidden');
    this.dom.finish.classList.add('hidden');
    this.dom.hud.classList.add('hidden');
    this.dom.waypoint.classList.add('hidden');
    this.dom.targetLayer.innerHTML = '';
    this.dom.menu.classList.remove('hidden');
    this._positionInHangar();
  }

  startRace() {
    this.audio.init();
    this.combat.clear();
    this._spawnRivals();

    const spec = SHIP_CLASSES[this.selectedClassIndex];
    const weapon = WEAPON_CLASSES[this.selectedWeaponIndex];
    const startPt = this.world.curve.getPointAt(0.992);
    const tan = this.world.curve.getTangentAt(0.992).normalize();
    const floorY = this.world.getTerrainHeight(startPt.x, startPt.z);

    const yaw = Math.atan2(-tan.x, -tan.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(tan.y, -0.5, 0.5));

    Object.assign(this.player, {
      spec,
      weapon,
      pos: new THREE.Vector3(startPt.x, floorY + 18, startPt.z),
      vel: new THREE.Vector3(),
      forward: tan.clone(),
      aimYaw: yaw,
      aimPitch: pitch,
      roll: 0,
      shield: spec.maxHp,
      maxShield: spec.maxHp,
      boost: 100,
      boostExhausted: false,
      missiles: spec.missiles,
      missileRecharge: 0,
      overheatTimer: 0,
      dodgeTimer: 0,
      turboTimer: 0,
      ramSurgeTimer: 0,
      ramCooldown: 0,
      fireCooldown: 0,
      nextCheckpoint: 1,
      lap: 0,
      totalProgress: -0.008,
      score: 0,
      kills: 0,
      damageFlash: 0,
      hitmarkerTimer: 0,
      camShake: 0,
      shieldFlash: 0,
    });

    this.raceTime = 0;
    this.countdownTimer = 2.6;
    this.lastBeepSecond = 4;
    this.state = 'countdown';

    this.dom.shipName.textContent = `${spec.name} // ${weapon.short}`;
    this.dom.menu.classList.add('hidden');
    this.dom.pause.classList.add('hidden');
    this.dom.finish.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');
    this.dom.waypoint.classList.remove('hidden');
    this.dom.countdown.classList.remove('hidden');

    this._syncPlayerVisualAndCamera(0.016, true);
    this._updateTargetsAndHUD();
    this.canvas.requestPointerLock?.();
  }

  _showBanner(text) {
    this.dom.eventBanner.textContent = text;
    this.dom.eventBanner.classList.remove('hidden');
    this.bannerTimer = 1.8;
  }

  _triggerDodge() {
    if (this.player.dodgeTimer > 0 || this.player.overheatTimer > 0) return;
    this.player.dodgeTimer = 0.44;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    this.player.dodgeDir = left ? -1 : right ? 1 : Math.random() < 0.5 ? -1 : 1;
    this.audio.playBeep(true);
  }

  _getAimDir() {
    const euler = new THREE.Euler(this.player.aimPitch, this.player.aimYaw, 0, 'YXZ');
    return new THREE.Vector3(0, 0, -1).applyEuler(euler).normalize();
  }

  _fireMissile() {
    if (this.state !== 'racing' || this.player.overheatTimer > 0) return;
    if (this.player.missiles <= 0) return;

    this.player.missiles -= 1;
    const dir = this._getAimDir();
    const spawnPos = this.player.pos.clone().addScaledVector(this.player.forward, 3.2);
    this.combat.spawnPlayerMissile(spawnPos, dir, this.player.lockedTarget);
    this.audio.playMissileLaunch();
  }

  _firePrimaryWeapon(aimDir) {
    const p = this.player;
    const w = p.weapon;
    const dmg = w.damage * p.spec.damageMult;

    if (w.kind === 'ram' && p.ramCooldown <= 0) {
      p.ramSurgeTimer = 0.65;
      p.ramCooldown = 2.1;
      this.audio.playBoostRing();
    }

    const muzzles = this.playerVisual.muzzleOffsets;
    const mOffset = muzzles[p.muzzleIdx % muzzles.length] || new THREE.Vector3(0, 0, -2);
    p.muzzleIdx++;
    const muzzleWorld = mOffset.clone().applyQuaternion(this.playerShipRoot.quaternion).add(p.pos);

    const convergePt = this.camera.position.clone().addScaledVector(aimDir, 180);
    const baseDir = convergePt.sub(muzzleWorld).normalize();
    if (w.spread > 0) {
      baseDir
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * w.spread,
            (Math.random() - 0.5) * w.spread,
            (Math.random() - 0.5) * w.spread
          )
        )
        .normalize();
    }

    if (w.kind === 'swarm') {
      // Launch pair of balanced micro-missiles!
      const sideVec = new THREE.Vector3().crossVectors(baseDir, new THREE.Vector3(0, 1, 0)).normalize();
      for (const s of [-1, 1]) {
        const mDir = baseDir.clone().addScaledVector(sideVec, s * 0.08).normalize();
        const mPos = muzzleWorld.clone().addScaledVector(sideVec, s * 1.1);
        this.combat.spawnPlayerMissile(mPos, mDir, p.lockedTarget, {
          isSwarm: true,
          damage: dmg,
          speed: w.speed,
        });
      }
      this.audio.playMissileLaunch();
      return;
    }

    this.combat.spawnBolt(muzzleWorld, baseDir, true, w.color, null, dmg, {
      kind: w.kind,
      speed: w.speed,
      life: w.life,
      burnDps: w.burnDps || 0,
    });
    this.audio.playShot(w.kind === 'rail' || p.spec.id === 'typhoon');
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.state === 'menu') {
      this.world.update(dt, this.playerShipRoot.position);
      const shipPos = this.playerShipRoot.position;
      this.playerShipRoot.rotation.y += dt * 0.45;
      const hoverY = Math.sin(this.elapsed * 2.1) * 0.45;
      this.playerVisual.mesh.position.y = hoverY;
      for (const th of this.playerVisual.thrusters) {
        th.scale.set(1, 0.75 + Math.sin(this.elapsed * 18) * 0.15, 1);
      }
      for (const sp of this.playerVisual.spinningParts) {
        sp.rotation.z += dt * 4.0;
      }

      this.camera.position.set(shipPos.x - 5.2, shipPos.y + 3.2, shipPos.z + 10.5);
      this.camera.lookAt(shipPos.x - 2.6, shipPos.y + 0.4, shipPos.z);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      const sec = Math.ceil(this.countdownTimer);
      if (sec !== this.lastBeepSecond && sec >= 1) {
        this.lastBeepSecond = sec;
        this.dom.countdown.textContent = String(sec);
        this.audio.playBeep(false);
      }
      if (this.countdownTimer <= 0) {
        this.state = 'racing';
        this.dom.countdown.textContent = 'ВПЕРЁД!';
        this.audio.playBeep(true);
        setTimeout(() => this.dom.countdown.classList.add('hidden'), 600);
      }
      this._syncPlayerVisualAndCamera(dt, false);
      this.world.update(dt, this.player.pos);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'racing') {
      this._updateRacing(dt);
    }

    this.world.update(dt, this.player.pos);
    this.renderer.render(this.scene, this.camera);
  }

  _updateRacing(dt) {
    this.raceTime += dt;
    const p = this.player;
    const spec = p.spec;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.dom.eventBanner.classList.add('hidden');
    }

    if (p.missiles < spec.missiles) {
      p.missileRecharge += dt;
      if (p.missileRecharge >= 5.5) {
        p.missileRecharge = 0;
        p.missiles += 1;
      }
    }

    if (p.ramCooldown > 0) p.ramCooldown -= dt;
    if (p.ramSurgeTimer > 0) p.ramSurgeTimer -= dt;

    // 6-second serious crash/shutdown penalty if player shield drops to 0
    if (p.overheatTimer > 0) {
      p.overheatTimer -= dt;
      if (Math.random() < 0.4) {
        this.combat.spawnExplosion(p.pos, 0x6b4532, 2, 0.35);
      }
      if (p.overheatTimer <= 0) {
        p.shield = p.maxShield * 0.75;
        this._showBanner('СИСТЕМЫ ВОССТАНОВЛЕНЫ');
      }
    } else {
      p.shield = Math.min(p.maxShield, p.shield + dt * 2.0);
    }

    const aimDir = this._getAimDir();
    const prevFwd = p.forward.clone();
    const turnLambda = 2.6 + spec.agility * 2.6;
    p.forward.lerp(aimDir, damp(turnLambda, dt)).normalize();

    const accelKey = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const brakeKey = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const leftKey = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const rightKey = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (p.boost <= 0.5) p.boostExhausted = true;
    else if (p.boost >= 18) p.boostExhausted = false;
    const boostKey = shiftHeld && !p.boostExhausted && p.overheatTimer <= 0;

    if (p.turboTimer > 0) p.turboTimer -= dt;

    let targetSpeed = spec.maxSpeed * 0.72;
    if (p.overheatTimer > 0) targetSpeed = spec.maxSpeed * 0.35;
    else if (p.ramSurgeTimer > 0) targetSpeed = spec.boostSpeed * 1.18;
    else if (p.turboTimer > 0) targetSpeed = spec.boostSpeed * 1.15;
    else if (boostKey) targetSpeed = spec.boostSpeed;
    else if (accelKey) targetSpeed = spec.maxSpeed;
    else if (brakeKey) targetSpeed = spec.maxSpeed * 0.42;

    const curSpeed = p.vel.length();
    const accelLambda = (boostKey || p.turboTimer > 0 || p.ramSurgeTimer > 0 ? 4.2 : 2.6) * (0.75 + spec.agility * 0.25);
    const desiredVel = p.forward.clone().multiplyScalar(THREE.MathUtils.lerp(curSpeed, targetSpeed, damp(accelLambda, dt)));

    const worldUp = new THREE.Vector3(0, 1, 0);
    const shipRight = new THREE.Vector3().crossVectors(p.forward, worldUp).normalize();
    const strafeInput = (rightKey ? 1 : 0) - (leftKey ? 1 : 0);
    if (p.dodgeTimer > 0) {
      p.dodgeTimer -= dt;
      desiredVel.addScaledVector(shipRight, p.dodgeDir * 44 * (0.7 + spec.agility * 0.3));
    } else if (strafeInput !== 0) {
      desiredVel.addScaledVector(shipRight, strafeInput * 28 * spec.agility);
    }

    if (p.pos.y >= this.world.maxFlightHeight - 0.5 && desiredVel.y > 0) {
      desiredVel.y = 0;
    }

    p.vel.lerp(desiredVel, damp(7.5, dt));
    p.pos.addScaledVector(p.vel, dt);

    if (boostKey && p.overheatTimer <= 0) {
      p.boost = Math.max(0, p.boost - dt * 24);
    } else {
      p.boost = Math.min(100, p.boost + dt * 12);
    }

    const col = this.world.resolveShipCollision(p.pos, p.vel, spec.radius, spec.mass);
    if (col.hitSeverity > 0.28) {
      this.combat.spawnRockSparks(p.pos, col.hitNormal, 10);
      this.audio.playImpact(col.hitSeverity);
      p.camShake = Math.min(1.0, col.hitSeverity * 0.85);
      if (col.hitSeverity > 0.35 && p.overheatTimer <= 0) {
        const ramDef = p.weapon.ramDefense || 1.0;
        const dmg = ((col.hitSeverity * 20) / spec.mass) * ramDef;
        this._applyPlayerDamage(dmg);
      }
    }

    // Solid ship-to-ship collision & Ram Weapon synergy
    for (const r of this.rivals) {
      if (!r.alive) continue;
      const diff = new THREE.Vector3().subVectors(p.pos, r.pos);
      const minDist = spec.radius + r.radius;
      const distSq = diff.lengthSq();
      if (distSq < minDist * minDist && distSq > 1e-4) {
        const dist = Math.sqrt(distSq);
        const normal = diff.divideScalar(dist);
        const overlap = minDist - dist;
        const totalMass = spec.mass + r.mass;
        p.pos.addScaledVector(normal, overlap * (r.mass / totalMass));
        r.pos.addScaledVector(normal, -overlap * (spec.mass / totalMass));

        p.vel.addScaledVector(normal, 14 * (r.mass / totalMass));
        r.vel.addScaledVector(normal, -26 * (spec.mass / totalMass));

        this.combat.spawnRockSparks(p.pos.clone().addScaledVector(normal, -spec.radius), normal, 10);
        this.audio.playImpact(0.75);
        p.camShake = 0.25;

        const ramMult = p.weapon.ramMult || 1.0;
        const ramDef = p.weapon.ramDefense || 1.0;
        const rivalRamMult = r.weaponId === 'ram' ? (r.ramSurgeTimer > 0 ? 2.5 : 1.85) : 1.0;
        const rivalRamDef = r.weaponId === 'ram' ? 0.45 : 1.0;

        const ramDmgToRival = 16 * (spec.mass / r.mass) * ramMult * (p.ramSurgeTimer > 0 ? 1.5 : 1.0) * rivalRamDef;
        const killed = r.damage(ramDmgToRival, p.pos);
        if (killed) {
          this.combat.spawnExplosion(r.pos, r.palette.flame, 32, 1.4);
          this.audio.playExplosion();
          p.kills += 1;
          p.score += 500;
          this._showBanner(`ТАРАН! ${r.name} УНИЧТОЖЕН +500`);
        }
        this._applyPlayerDamage(7 * (r.mass / spec.mass) * ramDef * rivalRamMult);
      }
    }

    // Rival-to-rival ship separation so brawlers don't overlap
    for (let i = 0; i < this.rivals.length; i++) {
      const a = this.rivals[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.rivals.length; j++) {
        const b = this.rivals[j];
        if (!b.alive) continue;
        const diff = new THREE.Vector3().subVectors(a.pos, b.pos);
        const minDist = a.radius + b.radius;
        const distSq = diff.lengthSq();
        if (distSq < minDist * minDist && distSq > 1e-4) {
          const dist = Math.sqrt(distSq);
          const normal = diff.divideScalar(dist);
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;
          a.pos.addScaledVector(normal, overlap * (b.mass / totalMass));
          b.pos.addScaledVector(normal, -overlap * (a.mass / totalMass));
          a.vel.addScaledVector(normal, 14 * (b.mass / totalMass));
          b.vel.addScaledVector(normal, -14 * (a.mass / totalMass));
        }
      }
    }

    const cp = this.world.checkpoints[p.nextCheckpoint];
    const cpDx = p.pos.x - cp.pos.x;
    const cpDz = p.pos.z - cp.pos.z;
    if (cpDx * cpDx + cpDz * cpDz < cp.radius * cp.radius) {
      const passedCp = p.nextCheckpoint;
      p.nextCheckpoint = (p.nextCheckpoint + 1) % this.world.checkpoints.length;
      if (passedCp === 0) {
        p.lap += 1;
        if (p.lap >= TOTAL_LAPS) {
          this._finishRace();
          return;
        }
        this._showBanner(`КРУГ ${p.lap + 1} / ${TOTAL_LAPS}`);
        this.audio.playBoostRing();
      }
    }

    const rawT = this.world.getClosestTrackT(p.pos);
    const adjT = p.lap === 0 && p.nextCheckpoint === 1 && rawT > 0.85 ? rawT - 1 : rawT;
    p.totalProgress = p.lap + adjT;

    for (const ring of this.world.windRings) {
      if (ring.cooldown > 0) continue;
      if (p.pos.distanceTo(ring.pos) < ring.radius) {
        ring.cooldown = 2.0;
        p.turboTimer = 1.8;
        p.boost = Math.min(100, p.boost + 35);
        p.shield = Math.min(p.maxShield, p.shield + 20);
        p.score += 100;
        this._showBanner('ПОТОК ВЕТРА +100');
        this.audio.playBoostRing();
      }
    }

    const yawRate = (prevFwd.x * p.forward.z - prevFwd.z * p.forward.x) / Math.max(dt, 0.001);
    let targetRoll = THREE.MathUtils.clamp(yawRate * 0.65 - strafeInput * 0.42, -0.78, 0.78);
    if (p.dodgeTimer > 0) {
      const prog = 1 - p.dodgeTimer / 0.44;
      targetRoll = p.dodgeDir * prog * Math.PI * 2;
    }
    p.roll = p.dodgeTimer > 0 ? targetRoll : THREE.MathUtils.lerp(p.roll, targetRoll, damp(8.5, dt));

    p.camShake = Math.max(0, p.camShake - dt * 2.8);
    if (p.shieldFlash > 0) {
      p.shieldFlash = Math.max(0, p.shieldFlash - dt * 5);
      this.playerVisual.shieldBubble.material.opacity = p.shieldFlash * 0.55;
    }

    this._syncPlayerVisualAndCamera(dt, false, boostKey || p.turboTimer > 0 || p.ramSurgeTimer > 0);

    const speedNorm = THREE.MathUtils.clamp(p.vel.length() / spec.boostSpeed, 0, 1);
    this.audio.setEngineState(speedNorm, boostKey || p.turboTimer > 0, true);

    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (this.mouseDown && p.fireCooldown <= 0 && p.overheatTimer <= 0) {
      p.fireCooldown = p.weapon.fireInterval;
      this._firePrimaryWeapon(aimDir);
    }

    if (this.mouseDown && p.weapon.id === 'minigun') {
      for (const sp of this.playerVisual.spinningParts) {
        sp.rotation.z += dt * 28;
      }
    }

    let leaderProgress = p.totalProgress;
    for (const r of this.rivals) {
      if (r.alive && r.totalProgress > leaderProgress) leaderProgress = r.totalProgress;
    }

    for (const r of this.rivals) {
      r.update(dt, this.elapsed, p.totalProgress, this.combat, p.pos, p.nextCheckpoint, p.vel, p.forward, this.rivals, leaderProgress);
    }

    const { incomingMissileThreat } = this.combat.update(dt, {
      rivals: this.rivals,
      playerPos: p.pos,
      playerRadius: spec.radius,
      playerDodging: p.dodgeTimer > 0,
      onPlayerHit: (dmg) => this._applyPlayerDamage(dmg),
      onEnemyHit: (_enemy, _dmg, killed) => {
        p.hitmarkerTimer = 0.14;
        this.audio.playHitmarker(killed);
      },
      onTakedown: (rival) => {
        p.kills += 1;
        p.score += 500;
        p.boost = Math.min(100, p.boost + 35);
        this.audio.playExplosion();
        this._showBanner(`СБИТ ${rival.name} (+10с ШТРАФ)`);
      },
      onMissileIntercept: () => {
        p.score += 150;
        this.audio.playExplosion();
        this._showBanner('РАКЕТА ПЕРЕХВАЧЕНА +150');
      },
    });

    this.dom.missileAlert.classList.toggle('hidden', !incomingMissileThreat);

    if (p.damageFlash > 0) p.damageFlash = Math.max(0, p.damageFlash - dt * 3.2);
    this.dom.damageFlash.style.opacity = String(p.damageFlash * 0.8);

    if (p.hitmarkerTimer > 0) {
      p.hitmarkerTimer -= dt;
      this.dom.hitmarker.classList.add('active');
    } else {
      this.dom.hitmarker.classList.remove('active');
    }

    this._updateTargetsAndHUD();
  }

  _applyPlayerDamage(dmg) {
    const p = this.player;
    if (p.overheatTimer > 0) return;
    p.shield -= dmg;
    p.damageFlash = 1;
    p.shieldFlash = 1;
    this.audio.playDamage();
    if (p.shield <= 0) {
      p.shield = 0;
      p.overheatTimer = 6.0;
      this.audio.playExplosion();
      this._showBanner('АВАРИЙНЫЙ СБОЙ ЩИТА — 6с!');
    }
  }

  _syncPlayerVisualAndCamera(dt, snap = false, boosting = false) {
    const p = this.player;
    this.playerVisual.mesh.position.set(0, 0, 0);
    this.playerShipRoot.position.copy(p.pos);
    this.playerShipRoot.lookAt(p.pos.clone().add(p.forward));
    this.playerShipRoot.rotateY(Math.PI);
    this.playerShipRoot.rotateZ(p.roll);

    const thrustScale = (boosting ? 1.42 : 0.9) + Math.sin(this.elapsed * 16) * 0.07;
    for (const th of this.playerVisual.thrusters) {
      th.scale.set(1, thrustScale, 1);
    }

    const aimDir = this._getAimDir();
    const targetCamDist = 13.5 + (boosting ? 2.2 : 0);
    if (snap) {
      this.camDir.copy(aimDir);
      this.camLookDir.copy(aimDir);
      this.camDist = targetCamDist;
      this.camArmDist = targetCamDist;
      this.camMinY = p.pos.y;
    } else {
      this.camDir.lerp(aimDir, damp(16, dt)).normalize();
      this.camLookDir.lerp(aimDir, damp(22, dt)).normalize();
      this.camDist = THREE.MathUtils.lerp(this.camDist, targetCamDist, damp(7, dt));
    }

    const anchor = p.pos.clone().add(new THREE.Vector3(0, 3.6, 0));
    let safeDist = this.camDist;
    let floorUnderCam = 2;

    // Spring-Arm проверка: если за спиной высокая скала, прижимаем камеру к кораблю, не выкидывая её на 300м вверх
    for (const frac of [0.35, 0.55, 0.75, 0.9, 1.0]) {
      const testDist = this.camDist * frac;
      const sample = anchor.clone().addScaledVector(this.camDir, -testDist);
      const h = this.world.getTerrainHeight(sample.x, sample.z) + 2.2;
      if (h > sample.y) {
        if (h > p.pos.y + 8) {
          safeDist = Math.min(safeDist, Math.max(5.5, testDist - 1.5));
          break;
        }
        floorUnderCam = Math.max(floorUnderCam, h);
      }
    }

    if (snap || safeDist < this.camArmDist) {
      this.camArmDist = safeDist;
    } else {
      this.camArmDist = THREE.MathUtils.lerp(this.camArmDist, safeDist, damp(10, dt));
    }

    const desiredCamPos = anchor.clone().addScaledVector(this.camDir, -this.camArmDist);
    const maxCamY = Math.min(p.pos.y + 16, this.world.maxFlightHeight + 10);
    const clampedFloor = Math.min(floorUnderCam, maxCamY);

    if (snap || clampedFloor > this.camMinY) {
      this.camMinY = clampedFloor;
    } else {
      this.camMinY = THREE.MathUtils.lerp(this.camMinY, clampedFloor, damp(8, dt));
    }
    desiredCamPos.y = THREE.MathUtils.clamp(Math.max(desiredCamPos.y, this.camMinY), 2, maxCamY);
    this.camPos.copy(desiredCamPos);

    const shakeOffset =
      p.camShake > 0
        ? new THREE.Vector3(
            (Math.random() - 0.5) * p.camShake * 0.65,
            (Math.random() - 0.5) * p.camShake * 0.65,
            0
          )
        : new THREE.Vector3();

    this.camera.position.copy(this.camPos).add(shakeOffset);
    const lookTarget = p.pos.clone().addScaledVector(this.camLookDir, 85).add(new THREE.Vector3(0, 1.5, 0));
    this.camera.lookAt(lookTarget);

    const targetFov = boosting ? 76 : 68;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, damp(6, dt));
    this.camera.updateProjectionMatrix();
  }

  _updateTargetsAndHUD() {
    const p = this.player;
    let place = 1;
    for (const r of this.rivals) {
      if (r.totalProgress > p.totalProgress) place++;
    }

    this.dom.pos.innerHTML = `${place}<small>/${RIVAL_COUNT + 1}</small>`;
    this.dom.lap.textContent = `${Math.min(p.lap + 1, TOTAL_LAPS)} / ${TOTAL_LAPS}`;
    this.dom.time.textContent = this._formatTime(this.raceTime);
    this.dom.score.textContent = String(p.score);
    this.dom.kills.textContent = String(p.kills);

    const curHp = Math.max(0, Math.round(p.shield));
    const maxHp = Math.max(1, Math.round(p.maxShield));
    const shieldPct = Math.max(0, Math.round((p.shield / p.maxShield) * 100));
    const boostPct = Math.round(p.boost);

    this.dom.shieldPct.textContent =
      p.overheatTimer > 0
        ? `0 / ${maxHp} (СБОЙ)`
        : `${curHp} / ${maxHp} (${shieldPct}%)`;
    this.dom.boostPct.textContent = `${boostPct}%`;
    this.dom.barShield.style.width = `${shieldPct}%`;
    this.dom.barBoost.style.width = `${boostPct}%`;

    const isCrit = p.overheatTimer > 0 || shieldPct <= 28;
    const isWarn = !isCrit && shieldPct <= 58;
    this.dom.barShield.classList.toggle('warn', isWarn);
    this.dom.barShield.classList.toggle('critical', isCrit);
    this.dom.hpStatus.classList.toggle('warn', isWarn);
    this.dom.hpStatus.classList.toggle('critical', isCrit);

    if (p.overheatTimer > 0) {
      this.dom.hpStatus.textContent = `СБОЙ ${p.overheatTimer.toFixed(1)}с`;
    } else if (isCrit) {
      this.dom.hpStatus.textContent = 'КРИТИЧНО!';
    } else if (isWarn) {
      this.dom.hpStatus.textContent = 'ОСТОРОЖНО';
    } else {
      this.dom.hpStatus.textContent = 'ГОТОВ К БОЮ';
    }

    let pipsHtml = '';
    for (let i = 0; i < p.spec.missiles; i++) {
      pipsHtml += `<div class="missile-pip ${i < p.missiles ? '' : 'empty'}"></div>`;
    }
    this.dom.missilePips.innerHTML = pipsHtml;

    const cp = this.world.checkpoints[p.nextCheckpoint];
    const cpDist = Math.round(p.pos.distanceTo(cp.pos));
    this.dom.wpDist.textContent = `${cpDist}м`;

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const toCp = new THREE.Vector3().subVectors(cp.pos, this.camera.position).normalize();
    const wpProj = cp.pos.clone().project(this.camera);
    let wx = (wpProj.x * 0.5 + 0.5) * window.innerWidth;
    let wy = (-wpProj.y * 0.5 + 0.5) * window.innerHeight;
    if (toCp.dot(camDir) < 0) {
      wx = window.innerWidth - wx;
      wy = window.innerHeight - 60;
    }
    wx = THREE.MathUtils.clamp(wx, 44, window.innerWidth - 44);
    wy = THREE.MathUtils.clamp(wy, 68, window.innerHeight - 44);
    this.dom.waypoint.style.left = `${wx}px`;
    this.dom.waypoint.style.top = `${wy}px`;

    let bestLock = null;
    let bestScore = -1;
    let html = '';

    for (const r of this.rivals) {
      if (!r.alive) continue;
      const toR = new THREE.Vector3().subVectors(r.pos, this.camera.position);
      const dist = toR.length();
      if (dist > 340 || dist < 6) continue;
      const dir = toR.clone().divideScalar(dist);
      const dot = dir.dot(camDir);
      if (dot < 0.45) continue;

      const proj = r.pos.clone().project(this.camera);
      if (proj.z > 1) continue;

      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;

      if (dot > 0.91 && dist < 270) {
        const metric = dot - dist * 0.0008;
        if (metric > bestScore) {
          bestScore = metric;
          bestLock = r;
        }
      }

      const hpPct = Math.max(0, Math.round((r.hp / r.maxHp) * 100));
      html += `
        <div class="target-box ${bestLock === r ? 'locked' : ''}" style="left:${sx}px;top:${sy}px;">
          <div class="target-meta">
            ${r.name} · ${Math.round(dist)}м
            <div class="target-hp"><div style="width:${hpPct}%"></div></div>
          </div>
        </div>
      `;
    }
    p.lockedTarget = bestLock;
    this.dom.targetLayer.innerHTML = html;

    this._drawMinimap();
  }

  _drawMinimap() {
    const ctx = this.minimapCtx;
    const w = this.dom.minimap.width;
    const h = this.dom.minimap.height;
    ctx.clearRect(0, 0, w, h);

    const mapX = (x) => ((x + 1250) / 2500) * (w - 18) + 9;
    const mapY = (z) => ((z + 1150) / 2300) * (h - 18) + 9;

    ctx.strokeStyle = 'rgba(212, 168, 114, 0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const pt = this.world.curve.getPointAt(i / 100);
      const px = mapX(pt.x);
      const py = mapY(pt.z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    const cp = this.world.checkpoints[this.player.nextCheckpoint];
    ctx.strokeStyle = '#f0b254';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(mapX(cp.pos.x), mapY(cp.pos.z), 5.5, 0, Math.PI * 2);
    ctx.stroke();

    for (const r of this.rivals) {
      if (!r.alive) continue;
      ctx.fillStyle = `#${r.palette.accent.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(mapX(r.pos.x), mapY(r.pos.z), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fff5e4';
    ctx.strokeStyle = '#d96a2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mapX(this.player.pos.x), mapY(this.player.pos.z), 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  _finishRace() {
    this.state = 'finished';
    document.exitPointerLock?.();
    this.mouseDown = false;
    this.audio.setEngineState(0, false, false);

    let place = 1;
    for (const r of this.rivals) {
      if (r.totalProgress > this.player.totalProgress) place++;
    }
    const bonus = Math.max(0, (RIVAL_COUNT + 2 - place) * 500);
    const totalScore = this.player.score + bonus;

    this.dom.hud.classList.add('hidden');
    this.dom.waypoint.classList.add('hidden');
    this.dom.targetLayer.innerHTML = '';
    this.dom.finish.classList.remove('hidden');

    this.dom.finShip.textContent = `${this.player.spec.name} // ${this.player.weapon.short}`;
    this.dom.finPlace.textContent = `${place} МЕСТО!`;
    this.dom.finTime.textContent = this._formatTime(this.raceTime);
    this.dom.finKills.textContent = String(this.player.kills);
    this.dom.finScore.textContent = String(totalScore);
  }

  _formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ds = Math.floor((sec * 10) % 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ds}`;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new StarRacersGame();
});
