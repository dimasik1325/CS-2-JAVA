// ============================================================
// ARENA STRIKE — practice range / bot mode / sandbox tools
// ============================================================
import * as THREE from 'three';
import { WEAPONS, ENEMY_TYPES } from './config.js';
import { play } from './audio.js';

// ------------------------------------------------------------
// Training dummy (static target that logs accuracy)
// ------------------------------------------------------------
export class TrainingDummy {
  constructor(scene, pos) {
    this.pos = pos.clone();
    this.maxHp = 500;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTime = 0;
    this.hits = 0;
    this.headHits = 0;
    this.damageTaken = 0;
    this.lastHitFlash = 0;

    this.group = new THREE.Group();
    this.group.position.copy(pos);

    // body
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x8899aa,
      roughness: 0.6,
      metalness: 0.3,
      emissive: 0x000000,
    });
    this.bodyMat = bodyMat;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 1.1, 12), bodyMat);
    torso.position.y = 1.0;
    torso.castShadow = true;
    this.group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 12), bodyMat.clone());
    head.position.y = 1.8;
    head.castShadow = true;
    head.name = 'head';
    this.group.add(head);
    this.head = head;

    // base
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.6, 0.15, 16),
      new THREE.MeshStandardMaterial({ color: 0x334455, metalness: 0.5, roughness: 0.5 }),
    );
    base.position.y = 0.075;
    this.group.add(base);

    // HP ring
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.04, 6, 24),
      new THREE.MeshStandardMaterial({ color: 0x44ff88, emissive: 0x228844, emissiveIntensity: 0.6 }),
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.2;
    this.group.add(this.ring);

    scene.add(this.group);
    this.scene = scene;
    this.stats = { shots: 0, hits: 0, headshots: 0, dmg: 0, ttks: [], lastFire: 0 };
  }

  takeDamage(amount, { headshot = false, ttkStart = 0 } = {}) {
    if (!this.alive) return false;
    this.hp -= amount;
    this.hits++;
    this.damageTaken += amount;
    this.stats.hits++;
    this.stats.dmg += amount;
    if (headshot) {
      this.headHits++;
      this.stats.headshots++;
    }
    this.lastHitFlash = 0.12;
    this.bodyMat.emissive.setHex(0x661111);
    this.head.material.emissive.setHex(headshot ? 0x666611 : 0x661111);

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.respawnTime = 3;
      if (ttkStart) {
        this.stats.ttks.push(performance.now() / 1000 - ttkStart);
        if (this.stats.ttks.length > 20) this.stats.ttks.shift();
      }
      return true;
    }
    return false;
  }

  update(dt) {
    if (this.lastHitFlash > 0) {
      this.lastHitFlash -= dt;
      if (this.lastHitFlash <= 0) {
        this.bodyMat.emissive.setHex(0x000000);
        this.head.material.emissive.setHex(0x000000);
      }
    }
    if (!this.alive) {
      this.respawnTime -= dt;
      // sink
      this.group.position.y = this.pos.y - Math.max(0, 1 - this.respawnTime / 3) * 1.2;
      if (this.respawnTime <= 0) {
        this.alive = true;
        this.hp = this.maxHp;
        this.group.position.y = this.pos.y;
        this.ring.material.color.setHex(0x44ff88);
        this.ring.material.emissive.setHex(0x228844);
      }
    } else {
      // ring reflects hp
      const frac = this.hp / this.maxHp;
      this.ring.material.color.setHex(frac > 0.5 ? 0x44ff88 : frac > 0.25 ? 0xddaa22 : 0xdd3333);
      this.ring.rotation.z += dt * 0.5;
    }
  }

  report() {
    const acc = this.stats.shots ? (this.stats.hits / this.stats.shots) * 100 : 0;
    const hs = this.stats.hits ? (this.stats.headshots / this.stats.hits) * 100 : 0;
    const avgTtk = this.stats.ttks.length
      ? this.stats.ttks.reduce((a, b) => a + b, 0) / this.stats.ttks.length
      : 0;
    return {
      shots: this.stats.shots,
      hits: this.stats.hits,
      headshots: this.stats.headshots,
      accuracy: Math.round(acc * 10) / 10,
      headshotPct: Math.round(hs * 10) / 10,
      damage: Math.round(this.stats.dmg),
      avgTtk: Math.round(avgTtk * 100) / 100,
      kills: this.stats.ttks.length,
    };
  }

  clear() {
    this.scene.remove(this.group);
  }
}

// ------------------------------------------------------------
// Moving target track (strafes left-right)
// ------------------------------------------------------------
export class MovingTarget extends TrainingDummy {
  constructor(scene, pos, range = 6) {
    super(scene, pos);
    this.origin = pos.clone();
    this.range = range;
    this.phase = Math.random() * Math.PI * 2;
    this.speed = 2.5 + Math.random() * 2;
    this.mode = 'strafe'; // strafe | circle | vertical
  }

  update(dt) {
    super.update(dt);
    if (!this.alive) return;
    this.phase += dt * this.speed;
    if (this.mode === 'strafe') {
      this.group.position.x = this.origin.x + Math.sin(this.phase) * this.range;
    } else if (this.mode === 'circle') {
      this.group.position.x = this.origin.x + Math.cos(this.phase) * this.range;
      this.group.position.z = this.origin.z + Math.sin(this.phase) * this.range;
    } else if (this.mode === 'vertical') {
      this.group.position.y = this.origin.y + Math.abs(Math.sin(this.phase)) * 3;
    }
    this.pos.copy(this.group.position);
    this.group.rotation.y += dt * 0.8;
  }
}

// ------------------------------------------------------------
// Range mode manager
// ------------------------------------------------------------
export class PracticeRange {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.dummies = [];
    this.active = false;
    this.wave = 0;
    this.spawnTimer = 0;
    this.mode = 'static'; // static | tracking | gauntlet
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.timeLeft = 60;
    this.results = null;
    this.onEvent = null;
  }

  enter(mode = 'static') {
    this.active = true;
    this.mode = mode;
    this.wave = 0;
    this.score = 0;
    this.combo = 0;
    this.timeLeft = mode === 'gauntlet' ? 90 : 0;
    this.results = null;
    this.clearTargets();

    if (mode === 'static') {
      // 3 static dummies
      const positions = [
        new THREE.Vector3(-8, 0, -20),
        new THREE.Vector3(0, 0, -24),
        new THREE.Vector3(8, 0, -20),
      ];
      for (const p of positions) {
        this.dummies.push(new TrainingDummy(this.scene, p));
      }
    } else if (mode === 'tracking') {
      for (let i = 0; i < 4; i++) {
        const t = new MovingTarget(
          this.scene,
          new THREE.Vector3(-10 + i * 6, 0, -18 - (i % 2) * 6),
          4 + i,
        );
        t.mode = i % 2 === 0 ? 'strafe' : 'circle';
        this.dummies.push(t);
      }
    } else if (mode === 'gauntlet') {
      this._spawnGauntlet();
    }
    play('wave_start');
    return this;
  }

  _spawnGauntlet() {
    this.clearTargets();
    this.wave++;
    const count = Math.min(6, 2 + this.wave);
    for (let i = 0; i < count; i++) {
      const t = new MovingTarget(
        this.scene,
        new THREE.Vector3(-12 + (i % 3) * 12, 0, -16 - Math.floor(i / 3) * 8),
        5,
      );
      t.mode = ['strafe', 'circle', 'vertical'][i % 3];
      t.speed = 2 + this.wave * 0.4 + i * 0.3;
      t.maxHp = 200 + this.wave * 50;
      t.hp = t.maxHp;
      this.dummies.push(t);
    }
    this.timeLeft = Math.max(20, 45 - this.wave * 2);
  }

  exit() {
    this.active = false;
    this.results = this.buildReport();
    this.clearTargets();
    return this.results;
  }

  clearTargets() {
    for (const d of this.dummies) d.clear();
    this.dummies = [];
  }

  // raycast against all dummies
  raycast(origin, dir, maxDist = 100) {
    let best = null;
    for (const d of this.dummies) {
      if (!d.alive) continue;
      const h = hitDummy(origin, dir, d, maxDist);
      if (h && (!best || h.t < best.t)) best = h;
    }
    return best;
  }

  onShot(hit, damage) {
    for (const d of this.dummies) {
      if (d.stats) d.stats.shots++;
    }
    if (!hit) {
      this.combo = 0;
      return;
    }
    const died = hit.dummy.takeDamage(damage, { headshot: hit.part === 'head' });
    this.comboTimer = 2;
    this.combo++;
    const pts = Math.round((hit.part === 'head' ? 150 : 100) * (1 + Math.min(2, this.combo * 0.1)));
    this.score += pts;
    if (this.onEvent) {
      this.onEvent({
        type: died ? 'kill' : 'hit',
        headshot: hit.part === 'head',
        points: pts,
        combo: this.combo,
        dummy: hit.dummy,
      });
    }
    if (died) play('kill');
    else if (hit.part === 'head') play('headshot');
    else play('hit');
  }

  update(dt) {
    if (!this.active) return;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    for (const d of this.dummies) d.update(dt);

    if (this.mode === 'gauntlet') {
      this.timeLeft -= dt;
      const allDead = this.dummies.every((d) => !d.alive);
      if (allDead && this.timeLeft > 0) {
        this._spawnGauntlet();
        if (this.onEvent) this.onEvent({ type: 'wave', wave: this.wave, score: this.score });
        play('wave_clear');
      }
      if (this.timeLeft <= 0) {
        this.exit();
        if (this.onEvent) this.onEvent({ type: 'end', ...this.results });
        play('wave_clear');
      }
    }
  }

  buildReport() {
    const all = this.dummies;
    const shots = all.reduce((a, d) => a + d.stats.shots, 0);
    const hits = all.reduce((a, d) => a + d.stats.hits, 0);
    const heads = all.reduce((a, d) => a + d.stats.headshots, 0);
    const dmg = all.reduce((a, d) => a + d.stats.dmg, 0);
    const kills = all.reduce((a, d) => a + d.stats.ttks.length, 0);
    return {
      mode: this.mode,
      score: this.score,
      wave: this.wave,
      shots,
      hits,
      headshots: heads,
      accuracy: shots ? Math.round((hits / shots) * 1000) / 10 : 0,
      headshotPct: hits ? Math.round((heads / hits) * 1000) / 10 : 0,
      damage: Math.round(dmg),
      kills,
      date: new Date().toISOString(),
    };
  }
}

function hitDummy(o, d, dummy, maxT) {
  // approximate as cylinder + head sphere at dummy.pos
  const base = dummy.pos;
  // head sphere
  const headPos = base.clone().add(new THREE.Vector3(0, 1.8, 0));
  const hr = 0.3;
  const oc = o.clone().sub(headPos);
  const a = d.dot(d);
  const b = 2 * oc.dot(d);
  const c = oc.dot(oc) - hr * hr;
  const disc = b * b - 4 * a * c;
  let tHead = null;
  if (disc >= 0) {
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2 * a);
    const t2 = (-b + sq) / (2 * a);
    const t = t1 > 0.01 ? t1 : t2 > 0.01 ? t2 : null;
    if (t !== null && t <= maxT) tHead = t;
  }
  // body cylinder approx: vertical segment
  const bodyCenter = base.clone().add(new THREE.Vector3(0, 1.0, 0));
  const br = 0.45;
  // ray vs infinite cylinder in XZ (ignore y for simplicity, clamp)
  const ox = o.x - bodyCenter.x;
  const oz = o.z - bodyCenter.z;
  const dx = d.x;
  const dz = d.z;
  const A = dx * dx + dz * dz;
  const B = 2 * (ox * dx + oz * dz);
  const C = ox * ox + oz * oz - br * br;
  let tBody = null;
  if (A > 1e-8) {
    const disc2 = B * B - 4 * A * C;
    if (disc2 >= 0) {
      const sq = Math.sqrt(disc2);
      const t1 = (-B - sq) / (2 * A);
      const t2 = (-B + sq) / (2 * A);
      const t = t1 > 0.01 ? t1 : t2 > 0.01 ? t2 : null;
      if (t !== null && t <= maxT) {
        const y = o.y + d.y * t;
        if (y >= base.y && y <= base.y + 1.7) tBody = t;
      }
    }
  }

  if (tHead !== null && (tBody === null || tHead < tBody)) {
    return {
      dummy,
      part: 'head',
      t: tHead,
      point: o.clone().addScaledVector(d, tHead),
    };
  }
  if (tBody !== null) {
    return {
      dummy,
      part: 'body',
      t: tBody,
      point: o.clone().addScaledVector(d, tBody),
    };
  }
  return null;
}

// ------------------------------------------------------------
// Weapon test bench: compare DPS of all weapons on a dummy
// ------------------------------------------------------------
export function simulateWeaponDps(weaponDef, { range = 20, duration = 5, accuracy = 0.75 } = {}) {
  // simple analytic model
  const rpm = weaponDef.rpm || 600;
  const shots = (rpm / 60) * duration;
  const pellets = weaponDef.pellets || 1;
  const perShot = weaponDef.damage * pellets;
  const headMult = weaponDef.headshotMult || 1.5;
  // expected damage with accuracy and 20% headshots
  const expectedPerShot = perShot * accuracy * (0.8 + 0.2 * headMult);
  const total = shots * expectedPerShot;
  const dps = total / duration;

  // reload penalty
  const mag = weaponDef.mag || 30;
  const reload = weaponDef.reload || 2;
  const cycles = duration / ((mag / (rpm / 60)) + reload);
  const timeFiring = duration - cycles * reload;
  const dpsWithReload = (timeFiring / duration) * dps;

  // range falloff (linear to 50% at range)
  const effectiveRange = Math.min(range, weaponDef.range || 50);
  const rangeFactor = 0.5 + 0.5 * Math.min(1, effectiveRange / (weaponDef.range || 50));

  return {
    id: weaponDef.id,
    name: weaponDef.name,
    dps: Math.round(dpsWithReload * rangeFactor),
    burstDps: Math.round(dps),
    ttk100: Math.round((100 / (dpsWithReload * rangeFactor)) * 100) / 100,
    ttk200: Math.round((200 / (dpsWithReload * rangeFactor)) * 100) / 100,
    ttk350: Math.round((350 / (dpsWithReload * rangeFactor)) * 100) / 100,
    sustained: Math.round(dpsWithReload),
    magSize: mag,
    reloadTime: reload,
    effectiveRange: Math.round(effectiveRange),
  };
}

export function weaponTierList() {
  const sims = Object.values(WEAPONS).map((w) => simulateWeaponDps(w, { range: 30, duration: 6 }));
  sims.sort((a, b) => b.dps - a.dps);
  const tiers = { S: [], A: [], B: [], C: [], D: [] };
  const n = sims.length;
  sims.forEach((s, i) => {
    const frac = i / n;
    if (frac < 0.15) tiers.S.push(s);
    else if (frac < 0.35) tiers.A.push(s);
    else if (frac < 0.6) tiers.B.push(s);
    else if (frac < 0.85) tiers.C.push(s);
    else tiers.D.push(s);
  });
  return { sims, tiers };
}

// ------------------------------------------------------------
// Bot enemies for practice: simple state machine vs player
// ------------------------------------------------------------
export class PracticeBot {
  constructor(scene, world, pos, skill = 0.5) {
    this.world = world;
    this.pos = pos.clone();
    this.skill = skill; // 0..1 aim/reflex
    this.hp = 150;
    this.maxHp = 150;
    this.alive = true;
    this.state = 'engage'; // engage | reposition | retreat
    this.stateT = 0;
    this.shootCd = 0;
    this.burst = 0;
    this.yaw = 0;
    this.speed = 4 + skill * 2;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeT = 1;
    this.lastSeen = null;
    this.damageDealt = 0;

    // visual: capsule
    this.group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff6644,
      roughness: 0.5,
      metalness: 0.4,
      emissive: 0x331100,
    });
    this.mat = mat;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.0, 6, 10), mat);
    body.position.y = 1.0;
    body.castShadow = true;
    this.group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), mat.clone());
    head.position.y = 1.75;
    this.group.add(head);
    this.head = head;
    // gun stick
    const gun = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x222222 }),
    );
    gun.position.set(0.3, 1.3, 0.4);
    this.group.add(gun);

    this.group.position.copy(this.pos);
    scene.add(this.group);
    this.scene = scene;

    this.shotsFired = 0;
    this.shotsHit = 0;
  }

  takeDamage(amount) {
    if (!this.alive) return false;
    this.hp -= amount;
    this.mat.emissive.setHex(0x661111);
    if (this.hp <= 0) {
      this.alive = false;
      return true;
    }
    // aggro
    this.state = 'engage';
    this.stateT = 0;
    return false;
  }

  /**
   * Returns shot event or null: { origin, dir, damage, hit }
   * playerPos, playerAlive
   */
  update(dt, playerPos, playerAlive) {
    if (!this.alive) {
      this.group.position.y = this.pos.y - 1;
      this.group.rotation.z = 1.2;
      return null;
    }

    // cool flash
    if (this.mat.emissive.r > 0) {
      this.mat.emissive.multiplyScalar(Math.pow(0.01, dt));
    }

    this.stateT += dt;
    this.shootCd -= dt;
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = 0.8 + Math.random() * 1.6;
      this.strafeDir *= -1;
    }

    const toPlayer = playerPos.clone().sub(this.pos);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dirTo = dist > 0.01 ? toPlayer.clone().normalize() : new THREE.Vector3(0, 0, 1);

    // desired distance depends on skill (better bots keep mid range)
    const desired = 10 + this.skill * 8;

    // movement
    let move = new THREE.Vector3();
    if (this.state === 'engage') {
      if (dist > desired + 4) move.copy(dirTo);
      else if (dist < desired - 4) move.copy(dirTo).negate();
      else {
        // strafe
        move.set(-dirTo.z, 0, dirTo.x).multiplyScalar(this.strafeDir);
      }
      if (this.stateT > 6) {
        this.state = 'reposition';
        this.stateT = 0;
      }
    } else if (this.state === 'reposition') {
      // circle to a new angle
      const ang = this.stateT * 1.5 * this.strafeDir;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      move.set(dirTo.x * c - dirTo.z * s, 0, dirTo.x * s + dirTo.z * c);
      if (this.stateT > 3) {
        this.state = 'engage';
        this.stateT = 0;
      }
    } else if (this.state === 'retreat') {
      move.copy(dirTo).negate();
      if (this.stateT > 2 || dist > desired + 10) {
        this.state = 'engage';
        this.stateT = 0;
      }
    }

    // low hp retreat sometimes
    if (this.hp < this.maxHp * 0.25 && Math.random() < 0.01) {
      this.state = 'retreat';
      this.stateT = 0;
    }

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(this.speed * dt);
      const next = this.pos.clone().add(move);
      const circle = next.clone();
      this.world.resolveCircle(circle, 0.45);
      this.pos.x = circle.x;
      this.pos.z = circle.z;
      const B = this.world.bounds - 1;
      this.pos.x = Math.max(-B, Math.min(B, this.pos.x));
      this.pos.z = Math.max(-B, Math.min(B, this.pos.z));
    }

    // face player
    const targetYaw = Math.atan2(dirTo.x, dirTo.z);
    let dy = targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, 6 * dt);

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;

    // shooting: only if roughly facing and in range
    let shot = null;
    const facing = Math.abs(dy) < 0.35;
    if (playerAlive && facing && dist < 45 && this.shootCd <= 0) {
      // burst pattern
      if (this.burst <= 0) {
        this.burst = 2 + Math.floor(Math.random() * 3);
      }
      const fireRate = 0.12 + (1 - this.skill) * 0.2;
      this.shootCd = fireRate;

      // aim with error based on skill
      const origin = this.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
      const aimAt = playerPos.clone();
      // lead slightly
      aimAt.addScaledVector(dirTo, dist * 0.05 * this.skill);
      const dir = aimAt.sub(origin).normalize();
      // error cone
      const err = (1 - this.skill) * 0.12;
      dir.x += (Math.random() - 0.5) * err;
      dir.y += (Math.random() - 0.5) * err * 0.6;
      dir.z += (Math.random() - 0.5) * err;
      dir.normalize();

      this.shotsFired++;
      const damage = 8 + this.skill * 10;
      shot = { origin, dir, damage, bot: this };

      this.burst--;
      if (this.burst <= 0) {
        this.shootCd = 0.5 + Math.random() * 0.8 - this.skill * 0.3;
      }
      play('weapon:smg');
    }

    return shot;
  }

  accuracy() {
    return this.shotsFired ? (this.shotsHit / this.shotsFired) * 100 : 0;
  }

  clear() {
    this.scene.remove(this.group);
  }
}

// ------------------------------------------------------------
// Bot match manager (practice deathmatch)
// ------------------------------------------------------------
export class BotMatch {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.bots = [];
    this.active = false;
    this.botCount = 3;
    this.skill = 0.5;
    this.respawnTimer = 0;
    this.score = 0;
    this.deaths = 0;
    this.botScore = 0;
    this.timeLeft = 120;
    this.onEvent = null;
  }

  start({ count = 3, skill = 0.5, time = 120 } = {}) {
    this.active = true;
    this.botCount = count;
    this.skill = skill;
    this.timeLeft = time;
    this.score = 0;
    this.deaths = 0;
    this.botScore = 0;
    this.clearBots();
    for (let i = 0; i < count; i++) {
      const pos = this.world.pickSpawn(new THREE.Vector3(), 20);
      this.bots.push(new PracticeBot(this.scene, this.world, pos, skill));
    }
    play('wave_start');
    return this;
  }

  stop() {
    this.active = false;
    this.clearBots();
    return {
      score: this.score,
      deaths: this.deaths,
      botScore: this.botScore,
      timeLeft: Math.round(this.timeLeft),
    };
  }

  clearBots() {
    for (const b of this.bots) b.clear();
    this.bots = [];
  }

  update(dt, playerPos, playerAlive, resolveShot) {
    if (!this.active) return [];
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      const result = this.stop();
      if (this.onEvent) this.onEvent({ type: 'end', ...result });
      return [];
    }

    const shots = [];
    for (const b of this.bots) {
      const shot = b.update(dt, playerPos, playerAlive);
      if (shot) shots.push(shot);
      // respawn dead bots
      if (!b.alive) {
        b._respawnT = (b._respawnT || 0) + dt;
        if (b._respawnT > 4) {
          const pos = this.world.pickSpawn(playerPos, 25);
          b.pos.copy(pos);
          b.hp = b.maxHp;
          b.alive = true;
          b.group.position.copy(pos);
          b.group.rotation.z = 0;
          b._respawnT = 0;
          b.state = 'engage';
          b.stateT = 0;
        }
      }
    }

    // external resolver handles hit tests against player/bots
    if (resolveShot) {
      for (const shot of shots) {
        resolveShot(shot);
      }
    }
    return shots;
  }

  onBotKilled(bot) {
    this.score += 100;
    if (this.onEvent) this.onEvent({ type: 'kill', score: this.score, bot });
    // score for bots when they damage player tracked externally
  }

  onPlayerKilled() {
    this.deaths++;
    this.botScore += 100;
    if (this.onEvent) this.onEvent({ type: 'death', deaths: this.deaths });
  }

  report() {
    return {
      score: this.score,
      deaths: this.deaths,
      botScore: this.botScore,
      bots: this.bots.length,
      skill: this.skill,
      accuracy: this.bots.length
        ? Math.round(this.bots.reduce((a, b) => a + b.accuracy(), 0) / this.bots.length * 10) / 10
        : 0,
    };
  }
}
