import * as THREE from '../vendor/three.module.min.js';

function distToSegmentSq(p, a, b) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ap = new THREE.Vector3().subVectors(p, a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-6) return ap.lengthSq();
  const t = THREE.MathUtils.clamp(ap.dot(ab) / lenSq, 0, 1);
  const closest = a.clone().addScaledVector(ab, t);
  return p.distanceToSquared(closest);
}

export class CombatSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.bolts = [];
    this.missiles = [];
    this.particles = [];
    this.shockwaves = [];

    this.boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 4.2, 6);
    this.boltGeo.rotateX(Math.PI / 2);

    this.railGeo = new THREE.CylinderGeometry(0.24, 0.24, 14.0, 8);
    this.railGeo.rotateX(Math.PI / 2);

    this.flameGeo = new THREE.SphereGeometry(0.95, 8, 8);
    this.missileGeo = new THREE.ConeGeometry(0.36, 2.2, 8);
    this.missileGeo.rotateX(Math.PI / 2);
    this.sparkGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
  }

  spawnBolt(pos, dir, fromPlayer, color = 0xffb84d, owner = null, damage = 18, opts = {}) {
    const kind = opts.kind || 'bolt';
    const geo = kind === 'rail' ? this.railGeo : kind === 'flame' ? this.flameGeo : this.boltGeo;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: kind === 'flame',
      opacity: kind === 'flame' ? 0.85 : 1.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    this.scene.add(mesh);

    const speed = opts.speed || (fromPlayer ? 430 : 230);
    const life = opts.life || (fromPlayer ? 1.15 : 1.85);
    this.bolts.push({
      mesh,
      pos: pos.clone(),
      prevPos: pos.clone(),
      vel: dir.clone().normalize().multiplyScalar(speed),
      fromPlayer,
      owner,
      life,
      maxLife: life,
      damage,
      kind,
      burnDps: opts.burnDps || 0,
      color,
    });
  }

  spawnPlayerMissile(pos, dir, target, opts = {}) {
    const isSwarm = opts.isSwarm || false;
    const mesh = new THREE.Mesh(
      this.missileGeo,
      new THREE.MeshBasicMaterial({ color: isSwarm ? 0xffb55c : 0xffe082 })
    );
    if (isSwarm) mesh.scale.setScalar(0.75);
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    this.scene.add(mesh);

    this.missiles.push({
      mesh,
      pos: pos.clone(),
      prevPos: pos.clone(),
      dir: dir.clone().normalize(),
      speed: opts.speed || 225,
      turnRate: isSwarm ? 4.8 : 6.8,
      fromPlayer: true,
      target,
      life: isSwarm ? 2.8 : 3.8,
      damage: opts.damage || 68,
      color: isSwarm ? 0xff9f40 : 0xffa63b,
      trailTimer: 0,
    });
  }

  spawnEnemyMissile(pos, dir, color = 0xd9483b, opts = {}) {
    const isSwarm = opts.isSwarm || false;
    const mesh = new THREE.Mesh(
      this.missileGeo,
      new THREE.MeshBasicMaterial({ color: isSwarm ? 0xff9f40 : 0xff5a36 })
    );
    if (isSwarm) mesh.scale.setScalar(0.75);
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    this.scene.add(mesh);

    this.missiles.push({
      mesh,
      pos: pos.clone(),
      prevPos: pos.clone(),
      dir: dir.clone().normalize(),
      speed: opts.speed || 158,
      turnRate: opts.turnRate || 3.9,
      fromPlayer: false,
      target: opts.target || null,
      life: isSwarm ? 2.8 : 4.5,
      damage: opts.damage || 26,
      color,
      trailTimer: 0,
    });
  }

  spawnExplosion(pos, color = 0xff8c2b, count = 24, scale = 1.0) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.6, 22),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    ring.position.copy(pos);
    ring.lookAt(pos.clone().add(new THREE.Vector3(0, 1, 0.3)));
    this.scene.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, maxAge: 0.42, scale });

    for (let i = 0; i < count; i++) {
      const pColor = i % 3 === 0 ? 0xffe49e : color;
      const mat = new THREE.MeshBasicMaterial({
        color: pColor,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar((0.55 + Math.random() * 1.2) * scale);
      this.scene.add(mesh);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.35) * 2,
        (Math.random() - 0.5) * 2
      )
        .normalize()
        .multiplyScalar((20 + Math.random() * 55) * scale);

      this.particles.push({
        mesh,
        vel,
        age: 0,
        maxAge: 0.35 + Math.random() * 0.42,
      });
    }
  }

  spawnRockSparks(pos, normal, count = 10) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffb85c : 0xc97b42,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.5 + Math.random() * 0.7);
      this.scene.add(mesh);

      const vel = normal
        .clone()
        .multiplyScalar(18 + Math.random() * 25)
        .add(new THREE.Vector3((Math.random() - 0.5) * 26, Math.random() * 18, (Math.random() - 0.5) * 26));

      this.particles.push({
        mesh,
        vel,
        age: 0,
        maxAge: 0.3 + Math.random() * 0.3,
      });
    }
  }

  _hitsWorld(pos) {
    if (pos.y < this.world.getTerrainHeight(pos.x, pos.z)) return true;
    for (let i = 0; i < this.world.obstacles.length; i++) {
      const ob = this.world.obstacles[i];
      if (ob.type === 'boxBridge') continue;
      if (pos.y < ob.yMin || pos.y > ob.yMax) continue;
      const dx = pos.x - ob.x;
      const dz = pos.z - ob.z;
      if (dx * dx + dz * dz < ob.radius * ob.radius) return true;
    }
    return false;
  }

  update(dt, { rivals, playerPos, playerRadius, playerDodging, onPlayerHit, onEnemyHit, onTakedown, onMissileIntercept }) {
    let incomingMissileThreat = false;

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.prevPos.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      if (b.kind === 'flame') {
        const ageNorm = 1 - b.life / b.maxLife;
        b.mesh.scale.setScalar(0.8 + ageNorm * 3.0);
        b.mesh.material.opacity = (1 - ageNorm) * 0.78;
      }

      let remove = b.life <= 0;

      if (!remove && this._hitsWorld(b.pos)) {
        if (b.kind !== 'flame') this.spawnRockSparks(b.pos, new THREE.Vector3(0, 1, 0), 4);
        remove = true;
      }

      if (!remove && b.fromPlayer) {
        for (const r of rivals) {
          if (!r.alive) continue;
          const hitR = r.radius + (b.kind === 'flame' ? 3.8 : 2.3);
          if (distToSegmentSq(r.pos, b.prevPos, b.pos) < hitR * hitR) {
            if (b.burnDps > 0) r.applyBurn(3.0, b.burnDps);
            const killed = r.damage(b.damage, b.prevPos);
            this.spawnExplosion(b.pos, b.kind === 'flame' ? 0xff6a1a : r.palette.flame, killed ? 32 : 6, killed ? 1.35 : 0.4);
            onEnemyHit(r, b.damage, killed);
            if (killed) onTakedown(r);
            if (b.kind !== 'rail') remove = true;
            break;
          }
        }
        if (!remove && b.kind !== 'flame') {
          for (let mIdx = this.missiles.length - 1; mIdx >= 0; mIdx--) {
            const m = this.missiles[mIdx];
            if (m.fromPlayer) continue;
            if (distToSegmentSq(m.pos, b.prevPos, b.pos) < 4.5 * 4.5) {
              this.spawnExplosion(m.pos, 0xff5a36, 14, 0.75);
              this.scene.remove(m.mesh);
              this.missiles.splice(mIdx, 1);
              onMissileIntercept();
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !b.fromPlayer) {
        const pR = playerRadius + (b.kind === 'flame' ? 2.4 : 1.1);
        if (!playerDodging && distToSegmentSq(playerPos, b.prevPos, b.pos) < pR * pR) {
          if (b.kind === 'flame') {
            this.spawnExplosion(b.pos, 0xff6a1a, 4, 0.35);
          }
          onPlayerHit(b.damage);
          remove = true;
        } else {
          for (const r of rivals) {
            if (!r.alive || r === b.owner) continue;
            const hitR = r.radius + (b.kind === 'flame' ? 3.2 : 1.8);
            if (distToSegmentSq(r.pos, b.prevPos, b.pos) < hitR * hitR) {
              const killed = r.damage(b.damage * 0.25, b.prevPos);
              this.spawnExplosion(b.pos, b.kind === 'flame' ? 0xff6a1a : r.palette.flame, killed ? 26 : 4, killed ? 1.2 : 0.35);
              if (b.kind !== 'rail') remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.scene.remove(b.mesh);
        b.mesh.material.dispose();
        this.bolts.splice(i, 1);
      }
    }

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      m.prevPos.copy(m.pos);

      const targetPos = m.fromPlayer
        ? m.target && m.target.alive
          ? m.target.pos
          : null
        : m.target
        ? m.target.alive
          ? m.target.pos
          : null
        : playerDodging
        ? null
        : playerPos;

      if (targetPos) {
        const desired = new THREE.Vector3().subVectors(targetPos, m.pos).normalize();
        m.dir.lerp(desired, m.turnRate * dt).normalize();
      }

      m.pos.addScaledVector(m.dir, m.speed * dt);
      m.mesh.position.copy(m.pos);
      m.mesh.lookAt(m.pos.clone().add(m.dir));

      m.trailTimer -= dt;
      if (m.trailTimer <= 0) {
        m.trailTimer = 0.032;
        this.spawnExplosion(m.pos, m.color, 1, 0.22);
      }

      let remove = m.life <= 0 || this._hitsWorld(m.pos);
      if (remove && m.life > 0) {
        this.spawnExplosion(m.pos, m.color, 12, 0.7);
      }

      if (!remove && m.fromPlayer) {
        for (const r of rivals) {
          if (!r.alive) continue;
          const hitR = r.radius + 3.2;
          if (distToSegmentSq(r.pos, m.prevPos, m.pos) < hitR * hitR) {
            const killed = r.damage(m.damage, m.prevPos);
            this.spawnExplosion(m.pos, 0xffa43b, 30, 1.4);
            onEnemyHit(r, m.damage, killed);
            if (killed) onTakedown(r);
            remove = true;
            break;
          }
        }
      } else if (!remove && !m.fromPlayer) {
        if (m.target) {
          if (m.target.alive) {
            const hitR = m.target.radius + 3.0;
            if (distToSegmentSq(m.target.pos, m.prevPos, m.pos) < hitR * hitR) {
              m.target.damage(m.damage * 0.35, m.prevPos);
              this.spawnExplosion(m.pos, m.color, 20, 1.0);
              remove = true;
            }
          }
        } else {
          const dPlayer = m.pos.distanceTo(playerPos);
          if (dPlayer < 165) incomingMissileThreat = true;
          const pR = playerRadius + 1.5;
          if (!playerDodging && distToSegmentSq(playerPos, m.prevPos, m.pos) < pR * pR) {
            this.spawnExplosion(m.pos, 0xff5a36, 16, 0.85);
            onPlayerHit(m.damage);
            remove = true;
          }
        }
      }

      if (remove) {
        this.scene.remove(m.mesh);
        m.mesh.material.dispose();
        this.missiles.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y -= 16 * dt;
      p.mesh.material.opacity = 1 - p.age / p.maxAge;
      p.mesh.scale.multiplyScalar(0.97);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = s.age / s.maxAge;
      s.mesh.scale.setScalar((1 + p * 12) * s.scale);
      s.mesh.material.opacity = (1 - p) * 0.8;
    }

    return { incomingMissileThreat };
  }

  clear() {
    for (const b of this.bolts) this.scene.remove(b.mesh);
    for (const m of this.missiles) this.scene.remove(m.mesh);
    for (const p of this.particles) this.scene.remove(p.mesh);
    for (const s of this.shockwaves) this.scene.remove(s.mesh);
    this.bolts.length = 0;
    this.missiles.length = 0;
    this.particles.length = 0;
    this.shockwaves.length = 0;
  }
}
