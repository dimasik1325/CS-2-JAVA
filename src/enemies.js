// ============================================================
// ARENA STRIKE — enemies: AI, waves, bosses, elites
// Features: #41 bosses, #42 elites, #43-47 types, #48 hp bars
// ============================================================
import * as THREE from 'three';
import { ENEMY_TYPES, DIFFICULTIES } from './config.js';
import { play, playAt } from './audio.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

// ------------------------------------------------------------
// Single enemy
// ------------------------------------------------------------
let ENEMY_UID = 1;

export class Enemy {
  constructor(typeId, world, opts = {}) {
    const def = ENEMY_TYPES[typeId] || ENEMY_TYPES.grunt;
    this.uid = ENEMY_UID++;
    this.typeId = typeId;
    this.def = def;
    this.world = world;

    const diff = DIFFICULTIES[opts.difficulty || 'normal'] || DIFFICULTIES.normal;
    this.maxHp = def.hp * diff.hpMul * (opts.hpMul || 1);
    this.hp = this.maxHp;
    this.speed = def.speed * (opts.speedMul || 1);
    this.damage = def.damage * diff.dmgMul;
    this.scoreValue = Math.round(def.score * diff.scoreMul);
    this.xpValue = def.xp;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.alive = true;
    this.radius = 0.5 * def.scale;
    this.eyeHeight = 1.6 * def.scale;
    this.scale = def.scale;

    // state machine
    this.state = 'spawning'; // spawning | chase | attack | strafe | flee | dead
    this.stateT = 0;
    this.attackCd = 0;
    this.spawningT = opts.spawnDelay || 0.4;
    this.spawnAlpha = 0;

    // ranged
    this.ranged = !!def.ranged;
    this.keepDistance = def.keepDistance || (def.ranged ? 18 : 0);
    this.projectileSpeed = def.projectileSpeed || 30;

    // flying
    this.flying = !!def.flying;
    this.hoverHeight = def.hoverHeight || 6;

    // suicide bomber
    this.suicide = !!def.suicide;
    this.explodeTimer = -1;

    // healer
    this.healPulse = 0;

    // elite modifiers (Feature #42)
    this.elite = null;
    if (opts.elite) {
      this.elite = opts.elite; // {name, hpMul, speedMul, dmgMul, scoreMul}
      this.maxHp *= opts.elite.hpMul || 2;
      this.hp = this.maxHp;
      this.speed *= opts.elite.speedMul || 1.2;
      this.damage *= opts.elite.dmgMul || 1.5;
      this.scoreValue = Math.round(this.scoreValue * (opts.elite.scoreMul || 2));
    }

    // boss
    this.isBoss = !!def.boss;
    this.summonCd = 5;
    this.phase = 0;

    // visuals
    this.group = new THREE.Group();
    this.mesh = null;
    this.hpBar = null;
    this.flashT = 0;
    this.deathT = 0;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeT = 1 + Math.random() * 2;
    this.pathJitter = Math.random() * 10;
    this.stuckT = 0;
    this.lastPos = new THREE.Vector3();

    // hit parts
    this.headY = 1.55 * def.scale;
    this.bodyY = 0.9 * def.scale;

    // hit feedback
    this.hitFlash = 0;
    this.kb = new THREE.Vector3();
    this.kbDecay = 0;
  }

  spawnAt(pos) {
    this.pos.copy(pos);
    if (this.flying) this.pos.y = this.hoverHeight;
    else this.pos.y = 0;
    this.lastPos.copy(this.pos);
    this.state = 'spawning';
    this.spawningT = 0.45;
    this.spawnAlpha = 0;
  }

  attachModel(model) {
    this.mesh = model;
    if (model) {
      model.scale.setScalar(this.scale);
      this.group.add(model);
      // build hp bar (Feature #48)
      this._buildHpBar();
    }
    this.world.root.add(this.group);
    this.group.position.copy(this.pos);
  }

  _buildHpBar() {
    const w = 1.1 * this.scale;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 10;
    this._hpCanvas = canvas;
    this._hpCtx = canvas.getContext('2d');
    this._hpTex = new THREE.CanvasTexture(canvas);
    this._hpTex.minFilter = THREE.LinearFilter;

    const mat = new THREE.SpriteMaterial({
      map: this._hpTex,
      transparent: true,
      depthTest: false,
    });
    this.hpBar = new THREE.Sprite(mat);
    this.hpBar.scale.set(w, 0.16 * this.scale, 1);
    this.hpBar.position.y = (this.headY + 0.45) * this.scale;
    this.hpBar.visible = false;
    this.group.add(this.hpBar);
    this._hpBarW = w;
    this._drawHpBar();
  }

  _drawHpBar() {
    if (!this._hpCtx) return;
    const g = this._hpCtx;
    const frac = Math.max(0, this.hp / this.maxHp);
    g.clearRect(0, 0, 64, 10);
    // bg
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillRect(0, 0, 64, 10);
    // fill
    const color = this.isBoss ? '#ff2266'
      : this.elite ? '#ffaa00'
      : frac > 0.5 ? '#44dd66'
      : frac > 0.25 ? '#ddaa22'
      : '#dd3333';
    g.fillStyle = color;
    g.fillRect(1, 1, 62 * frac, 8);
    // border
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, 63, 9);
    if (this._hpTex) this._hpTex.needsUpdate = true;
  }

  // ---------- damage ----------
  takeDamage(amount, info = {}) {
    if (!this.alive) return false;
    this.hp -= amount;
    this.hitFlash = 0.12;
    // knockback
    if (info.dir && !this.def.knockResist) {
      this.kb.addScaledVector(info.dir, Math.min(3, amount * 0.04));
      this.kbDecay = 0.3;
    }
    // show hp bar on hit
    if (this.hpBar) this.hpBar.visible = true;
    this._drawHpBar();

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.state = 'dead';
      this.deathT = 0.7;
      return true;
    }
    return false;
  }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this._drawHpBar();
  }

  // ---------- main update ----------
  update(dt, ctx) {
    if (!this.alive) {
      // death animation: sink + fade
      this.deathT -= dt;
      const t = Math.max(0, this.deathT / 0.7);
      this.group.position.y = this.pos.y - (1 - t) * 1.5;
      this.group.rotation.z = (1 - t) * 1.4;
      if (this.mesh) {
        this.mesh.traverse?.((o) => {
          if (o.isMesh && o.material) {
            o.material.transparent = true;
            o.material.opacity = t;
          }
        });
      }
      if (this.hpBar) this.hpBar.visible = false;
      return this.deathT <= 0;
    }

    const player = ctx.player;
    const world = this.world;
    const toPlayer = _v1.copy(player.pos).sub(this.pos);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dirToPlayer = dist > 0.001 ? _v2.copy(toPlayer).divideScalar(dist) : _v2.set(0, 0, 1);

    // spawn fade-in
    if (this.state === 'spawning') {
      this.spawningT -= dt;
      this.spawnAlpha = 1 - Math.max(0, this.spawningT / 0.45);
      // scale up
      if (this.mesh) this.mesh.scale.setScalar(this.scale * (0.2 + 0.8 * this.spawnAlpha));
      if (this.spawningT <= 0) {
        this.state = 'chase';
        if (this.mesh) this.mesh.scale.setScalar(this.scale);
      }
      this.group.position.copy(this.pos);
      this.group.rotation.y = this.yaw;
      return true;
    }

    this.stateT += dt;
    if (this.attackCd > 0) this.attackCd -= dt;

    // knockback decay
    if (this.kbDecay > 0) {
      this.kbDecay -= dt;
      this.pos.addScaledVector(this.kb, dt);
      this.kb.multiplyScalar(Math.pow(0.05, dt));
    }

    // ----- state machine -----
    const attackRange = this.def.attackRange;
    const desired = this.keepDistance || attackRange * 0.85;

    if (this.suicide && dist < attackRange && this.explodeTimer < 0) {
      // arm fuse
      this.explodeTimer = 0.7;
      this.state = 'attack';
    }

    if (this.explodeTimer >= 0) {
      this.explodeTimer -= dt;
      // blink
      if (this.mesh) {
        const on = Math.floor(this.explodeTimer * 12) % 2 === 0;
        this.mesh.traverse?.((o) => {
          if (o.isMesh && o.material && o.material.emissive) {
            o.material.emissive.setHex(on ? 0xff4400 : 0x000000);
          }
        });
      }
      if (this.explodeTimer <= 0) {
        // BOOM
        this.alive = false;
        this.state = 'dead';
        this.deathT = 0.05;
        ctx.onEnemySuicide?.(this);
        return true;
      }
    }

    switch (this.state) {
      case 'chase': {
        if (dist <= attackRange && this.attackCd <= 0) {
          this.state = this.ranged && this.keepDistance ? 'strafe' : 'attack';
          this.stateT = 0;
        } else if (this.ranged && dist < this.keepDistance * 0.55) {
          this.state = 'strafe';
          this.stateT = 0;
        } else {
          // move toward player (or keep distance if ranged)
          let moveDir = dirToPlayer;
          if (this.ranged && dist < desired) {
            moveDir = _v3.copy(dirToPlayer).negate();
          }
          // healer: don't rush in
          if (this.def.support && dist < 10) {
            moveDir = _v3.copy(dirToPlayer).negate();
          }
          this._moveToward(moveDir, dt, world);
        }
        break;
      }
      case 'strafe': {
        // side-step while keeping range
        const side = _v3.set(-dirToPlayer.z, 0, dirToPlayer.x).multiplyScalar(this.strafeDir);
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = 1 + Math.random() * 2;
          this.strafeDir *= -1;
        }
        // blend side + keep distance
        const keep = dist < desired - 2 ? -1 : (dist > desired + 3 ? 1 : 0);
        const move = side.addScaledVector(dirToPlayer, keep * 0.7).normalize();
        this._moveToward(move, dt, world);

        // attack when ready
        if (this.attackCd <= 0 && dist < attackRange) {
          this.state = 'attack';
          this.stateT = 0;
        } else if (this.stateT > 3) {
          this.state = 'chase';
          this.stateT = 0;
        }
        break;
      }
      case 'attack': {
        // face player
        this.yaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);

        if (this.attackCd <= 0) {
          if (this.ranged) {
            ctx.spawnEnemyProjectile?.(this, dirToPlayer.clone());
            this.attackCd = this.def.attackCd;
          } else if (dist <= this.def.attackRange + 0.4) {
            // melee hit
            ctx.onEnemyMelee?.(this);
            this.attackCd = this.def.attackCd;
            this.state = 'chase';
            this.stateT = 0;
          } else {
            this.state = 'chase';
            this.stateT = 0;
          }
        } else if (this.stateT > 0.35) {
          // recover
          if (!this.ranged) {
            this.state = 'chase';
            this.stateT = 0;
          }
        }

        // healer pulse (Feature #46)
        if (this.def.support && this.attackCd <= 0) {
          ctx.healPulse?.(this);
          this.attackCd = this.def.attackCd;
        }

        // boss summon (boss_archon)
        if (this.def.summon && this.summonCd <= 0) {
          ctx.summonMinions?.(this, this.def.summon, 3);
          this.summonCd = 8;
        }
        break;
      }
      default:
        this.state = 'chase';
    }

    if (this.summonCd > 0) this.summonCd -= dt;

    // healer auto-pulse
    if (this.def.support) {
      this.healPulse -= dt;
      if (this.healPulse <= 0 && dist < (this.def.healRadius || 12)) {
        ctx.healPulse?.(this);
        this.healPulse = this.def.attackCd;
      }
    }

    // flying hover
    if (this.flying) {
      const targetY = this.hoverHeight + Math.sin(performance.now() * 0.002 + this.pathJitter) * 0.8;
      this.pos.y += (targetY - this.pos.y) * Math.min(1, 3 * dt);
    } else {
      // stick to ground
      const gh = world.groundHeight(this.pos.x, this.pos.z);
      this.pos.y += (gh - this.pos.y) * Math.min(1, 12 * dt);
    }

    // face movement/player
    if (this.state !== 'attack') {
      const targetYaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);
      let dy = targetYaw - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += dy * Math.min(1, 8 * dt);
    }

    // hit flash
    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      if (this.mesh) {
        const on = this.hitFlash > 0;
        this.mesh.traverse?.((o) => {
          if (o.isMesh && o.material) {
            if (on && o.material.emissive) o.material.emissive.setHex(0x661111);
            else if (!on && o.material.emissive && !this.suicide) o.material.emissive.setHex(0x000000);
          }
        });
      }
    }

    // stuck detection
    if (this.pos.distanceToSquared(this.lastPos) < 0.0001 && this.state === 'chase') {
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        // random nudge
        this.pos.x += (Math.random() - 0.5) * 2;
        this.pos.z += (Math.random() - 0.5) * 2;
        this.stuckT = 0;
      }
    } else {
      this.stuckT = 0;
      this.lastPos.copy(this.pos);
    }

    // update group
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;

    // hp bar: visible if damaged or boss/elite
    if (this.hpBar) {
      const shouldShow = this.hp < this.maxHp || this.isBoss || this.elite;
      this.hpBar.visible = shouldShow;
      if (shouldShow) {
        // always face camera — sprite does that
        const frac = Math.max(0, this.hp / this.maxHp);
        this.hpBar.scale.x = this._hpBarW * (0.3 + 0.7 * frac);
      }
    }

    return true; // still alive
  }

  _moveToward(dir, dt, world) {
    const sp = this.speed;
    this.vel.x = dir.x * sp;
    this.vel.z = dir.z * sp;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // collide
    const circle = _v3.copy(this.pos);
    const hit = world.resolveCircle(circle, this.radius);
    if (hit) {
      this.pos.x = circle.x;
      this.pos.z = circle.z;
    }
    // world bounds
    const B = world.bounds;
    this.pos.x = Math.max(-B, Math.min(B, this.pos.x));
    this.pos.z = Math.max(-B, Math.min(B, this.pos.z));
  }

  dispose(scene) {
    if (this.hpBar) {
      this._hpTex?.dispose?.();
      this.hpBar.material?.dispose?.();
    }
    scene.remove(this.group);
  }
}

// ------------------------------------------------------------
// Wave director (Feature #82)
// ------------------------------------------------------------
export class WaveDirector {
  constructor() {
    this.wave = 0;
    this.alive = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.betweenWaves = false;
    this.intermission = 0;
    this.totalSpawned = 0;
    this.totalKilled = 0;
    this.difficulty = 'normal';
    this.bossWaves = new Set([5, 10, 15, 20, 25, 30]); // Feature #41
    this.eliteChanceBase = 0.08;
  }

  startFirstWave() {
    this.wave = 0;
    this._nextWave();
  }

  _nextWave() {
    this.wave++;
    this.spawnQueue = [];
    this.totalSpawned = 0;
    this.totalKilled = 0;

    const w = this.wave;
    const isBoss = this.bossWaves.has(w);

    // composition grows with wave
    const baseCount = Math.min(40, 5 + Math.floor(w * 1.7));
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const count = Math.round(baseCount * diff.spawnMul);

    const pool = this._availableTypes(w);
    for (let i = 0; i < count; i++) {
      const type = this._pickWeighted(pool);
      // boss injection
      if (isBoss && i === 0) {
        this.spawnQueue.push({ type: w >= 15 ? 'boss_archon' : 'boss_warlord', delay: 1.5, elite: null });
      } else {
        // Feature #42: elites
        let elite = null;
        const eliteChance = this.eliteChanceBase + w * 0.01;
        if (Math.random() < eliteChance && !ENEMY_TYPES[type].boss) {
          const elites = [
            { name: 'Бронированный', hpMul: 2.5, speedMul: 0.9, dmgMul: 1.3, scoreMul: 2.5 },
            { name: 'Разгонный', hpMul: 1.2, speedMul: 1.6, dmgMul: 1.2, scoreMul: 2.2 },
            { name: 'Яростный', hpMul: 1.5, speedMul: 1.1, dmgMul: 2.0, scoreMul: 2.8 },
            { name: 'Теневой', hpMul: 1.3, speedMul: 1.3, dmgMul: 1.5, scoreMul: 2.4 },
          ];
          elite = elites[(Math.random() * elites.length) | 0];
        }
        this.spawnQueue.push({
          type,
          delay: 0.15 + Math.random() * 0.6,
          elite,
        });
      }
    }

    // sort by delay
    this.spawnQueue.sort((a, b) => a.delay - b.delay);
    this.alive = 0;
    this.betweenWaves = false;
    this.spawnTimer = 0.5; // initial pause
  }

  _availableTypes(wave) {
    const types = [];
    for (const [id, def] of Object.entries(ENEMY_TYPES)) {
      if (def.boss) continue;
      if (wave >= def.minWave) {
        // weight
        for (let i = 0; i < def.weight; i++) types.push(id);
      }
    }
    return types.length ? types : ['grunt'];
  }

  _pickWeighted(pool) {
    return pool[(Math.random() * pool.length) | 0];
  }

  /**
   * dt, spawnFn(type, elite, isBoss) -> enemy or null
   * returns { waveComplete, bossAlive, remaining }
   */
  update(dt, spawnFn) {
    if (this.betweenWaves) {
      this.intermission -= dt;
      if (this.intermission <= 0) {
        this._nextWave();
      }
      return { waveComplete: false, intermission: this.intermission, spawning: false };
    }

    // spawn from queue
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      while (this.spawnTimer <= 0 && this.spawnQueue.length > 0) {
        const item = this.spawnQueue.shift();
        const isBoss = !!(ENEMY_TYPES[item.type] && ENEMY_TYPES[item.type].boss);
        const ok = spawnFn(item.type, item.elite, isBoss);
        if (ok) this.totalSpawned++;
        this.spawnTimer += item.delay;
        if (this.spawnQueue.length === 0) break;
      }
    }

    const remaining = this.spawnQueue.length + this.alive;
    const waveComplete = remaining === 0 && this.totalSpawned > 0;

    if (waveComplete) {
      this.betweenWaves = true;
      this.intermission = 6;
    }

    return { waveComplete, remaining, spawning: this.spawnQueue.length > 0 };
  }

  notifyKilled() {
    this.alive = Math.max(0, this.alive - 1);
    this.totalKilled++;
  }

  notifySpawned() {
    this.alive++;
  }

  get progress() {
    if (this.betweenWaves) return 1;
    const total = this.totalSpawned;
    if (total === 0) return 0;
    const done = total - this.alive - this.spawnQueue.length;
    return Math.max(0, Math.min(1, done / total));
  }
}

// ------------------------------------------------------------
// Enemy manager: pool, raycast, projectiles
// ------------------------------------------------------------
export class EnemyManager {
  constructor(scene, world, modelFactory) {
    this.scene = scene;
    this.world = world;
    this.modelFactory = modelFactory;
    this.list = [];
    this.director = new WaveDirector();
    this.projectiles = [];
    this.projGeo = new THREE.SphereGeometry(0.12, 8, 8);
    this.onKills = [];
    this.onDamaged = [];
    this.difficulty = 'normal';
    this.friendlyFireBlocks = true;
  }

  reset() {
    for (const e of this.list) e.dispose(this.scene);
    this.list = [];
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    this.director = new WaveDirector();
    this.director.difficulty = this.difficulty;
  }

  spawnOne(type, elite, isBoss) {
    const spawnPos = this.world.pickSpawn(
      this._playerPos || new THREE.Vector3(),
      isBoss ? 25 : 18,
    );
    const enemy = new Enemy(type, this.world, { elite, difficulty: this.difficulty });
    enemy.spawnAt(spawnPos);

    // model
    const model = this.modelFactory ? this.modelFactory(type, enemy) : this._fallbackModel(enemy);
    enemy.attachModel(model);

    this.list.push(enemy);
    this.director.notifySpawned();
    return true;
  }

  _fallbackModel(enemy) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.35 * enemy.scale, 1.0 * enemy.scale, 6, 10),
      new THREE.MeshStandardMaterial({ color: enemy.def.color, roughness: 0.7 }),
    );
    body.position.y = 0.9 * enemy.scale;
    body.castShadow = true;
    g.add(body);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * enemy.scale, 10, 10),
      new THREE.MeshStandardMaterial({ color: enemy.def.color, roughness: 0.6 }),
    );
    head.position.y = 1.7 * enemy.scale;
    head.castShadow = true;
    head.name = 'head';
    g.add(head);
    // elite ring
    if (enemy.elite) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5 * enemy.scale, 0.05, 6, 20),
        new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xffaa00, emissiveIntensity: 0.8 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.1;
      g.add(ring);
    }
    if (enemy.isBoss) {
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(0.3 * enemy.scale, 0.5 * enemy.scale, 5),
        new THREE.MeshStandardMaterial({ color: 0xffdd00, emissive: 0x664400 }),
      );
      crown.position.y = 2.1 * enemy.scale;
      g.add(crown);
    }
    return g;
  }

  // raycast against all enemies; returns sorted hits
  raycastAll(origin, dir, maxDist = 200) {
    const hits = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      // approximate: capsule as vertical cylinder + sphere head
      const h = hitEnemyCapsule(origin, dir, e, maxDist);
      if (h) hits.push(h);
    }
    hits.sort((a, b) => a.t - b.t);
    return hits;
  }

  update(dt, ctx) {
    this._playerPos = ctx.player.pos;

    // director spawns
    const res = this.director.update(dt, (type, elite, boss) => this.spawnOne(type, elite, boss));

    // enemies
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      const keep = e.update(dt, ctx);
      if (!keep) {
        e.dispose(this.scene);
        this.list.splice(i, 1);
      }
    }

    // enemy projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.pos.addScaledVector(p.dir, p.speed * dt);
      p.mesh.position.copy(p.pos);

      // hit player?
      const d = p.pos.distanceTo(ctx.player.pos);
      if (d < 0.7 && ctx.player.alive) {
        ctx.onPlayerHitByProjectile?.(p);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      // hit world?
      const hit = this.world.raycast(p.pos.clone().addScaledVector(p.dir, -p.speed * dt), p.dir, p.speed * dt + 0.3);
      if (hit) {
        // spark
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    return res;
  }

  spawnProjectile(from, dir, speed = 30, damage = 10, color = 0xff6644) {
    const mesh = new THREE.Mesh(
      this.projGeo,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.2,
      }),
    );
    mesh.position.copy(from);
    const light = new THREE.PointLight(color, 0.8, 5);
    mesh.add(light);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh, pos: from.clone(), dir: dir.clone().normalize(),
      speed, damage, life: 3,
    });
  }

  // count alive by filter
  count(fn) {
    let n = 0;
    for (const e of this.list) if (e.alive && (!fn || fn(e))) n++;
    return n;
  }

  nearest(pos, maxDist = 999) {
    let best = null, bestD = maxDist;
    for (const e of this.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(pos);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  // for heal pulse
  alliesNear(pos, radius) {
    const out = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      if (e.pos.distanceTo(pos) <= radius) out.push(e);
    }
    return out;
  }

  killAll(score = false) {
    const killed = [];
    for (const e of this.list) {
      if (e.alive) {
        e.alive = false;
        e.state = 'dead';
        e.deathT = 0.3;
        killed.push(e);
      }
    }
    return killed;
  }
}

// ---------- capsule raycast ----------
function hitEnemyCapsule(o, d, e, maxT) {
  // transform ray to enemy local (yaw only)
  const cy = Math.cos(-e.yaw);
  const sy = Math.sin(-e.yaw);
  const ox = o.x - e.pos.x;
  const oy = o.y - e.pos.y;
  const oz = o.z - e.pos.z;
  const lox = ox * cy - oz * sy;
  const loz = ox * sy + oz * cy;
  const loy = oy;
  const ldx = d.x * cy - d.z * sy;
  const ldz = d.x * sy + d.z * cy;
  const ldy = d.y;

  // body cylinder: radius r, from y=0 to y=bodyH
  const r = e.radius * 1.1;
  const bodyH = e.headY * 0.85;

  // 2D circle intersection in XZ
  const a = ldx * ldx + ldz * ldz;
  const b = 2 * (lox * ldx + loz * ldz);
  const c = lox * lox + loz * loz - r * r;

  let tBody = null;
  if (a > 1e-8) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      const t = t1 > 0.01 ? t1 : (t2 > 0.01 ? t2 : null);
      if (t !== null && t <= maxT) {
        const y = loy + ldy * t;
        if (y >= -0.1 && y <= bodyH) tBody = t;
      }
    }
  }

  // head sphere
  const hx = 0, hy = e.headY, hz = 0;
  const hr = 0.28 * e.scale + 0.08;
  const ocx = lox - hx, ocy = loy - hy, ocz = loz - hz;
  const ha = ldx * ldx + ldy * ldy + ldz * ldz;
  const hb = 2 * (ocx * ldx + ocy * ldy + ocz * ldz);
  const hc = ocx * ocx + ocy * ocy + ocz * ocz - hr * hr;
  let tHead = null;
  if (ha > 1e-8) {
    const disc = hb * hb - 4 * ha * hc;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-hb - sq) / (2 * ha);
      const t2 = (-hb + sq) / (2 * ha);
      const t = t1 > 0.01 ? t1 : (t2 > 0.01 ? t2 : null);
      if (t !== null && t <= maxT) tHead = t;
    }
  }

  // pick nearest
  if (tHead !== null && (tBody === null || tHead < tBody)) {
    return {
      enemy: e,
      t: tHead,
      part: 'head',
      point: new THREE.Vector3(
        e.pos.x + d.x * tHead,
        e.pos.y + e.headY,
        e.pos.z + d.z * tHead,
      ),
    };
  }
  if (tBody !== null) {
    return {
      enemy: e,
      t: tBody,
      part: 'body',
      point: new THREE.Vector3(
        e.pos.x + d.x * tBody,
        e.pos.y + Math.min(bodyH, Math.max(0.2, loy + ldy * tBody)),
        e.pos.z + d.z * tBody,
      ),
    };
  }
  return null;
}
