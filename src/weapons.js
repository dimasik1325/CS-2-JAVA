// ============================================================
// ARENA STRIKE — weapons / ballistics
// Features: #17-20 new guns, #21-26 attachments, #27 recoil,
//           #75 ADS zoom, #76 spread bloom, #77 penetration,
//           #78 splash, #80 laser, #81 auto-reload,
//           #92 skins, #93 melee, #94 grenades
// ============================================================
import * as THREE from 'three';
import { WEAPONS, ATTACHMENTS, SKINS } from './config.js';
import { play, playAt } from './audio.js';

// ------------------------------------------------------------
// Per-weapon runtime state
// ------------------------------------------------------------
export class WeaponRuntime {
  constructor(defId) {
    this.defId = defId;
    this.def = WEAPONS[defId];
    if (!this.def) throw new Error('unknown weapon ' + defId);

    // attachments (Feature #21..#25)
    this.attachments = new Set();
    // skin (Feature #27/#92)
    this.skin = 'classic';

    this.ammo = this.magSize;
    this.reserveAmmo = this.def.reserve;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.drawT = 0;
    this.adsT = 0; // 0..1
    this.adsing = false;
    this.bloom = 0;         // Feature #76
    this.recoilIdx = 0;     // Feature #27 pattern
    this.triggerHeld = false;
    this.triggerEdge = false;
    this.shotsFired = 0;
    this.killsNoReload = 0;
    this.switchT = 0;
    this.meleeCooldown = 0;
    this.grenadeCooldown = 0;
    this.grenades = 3;
    this.maxGrenades = 3;
    this.altMode = false;
  }

  // derived stats with attachments applied
  get magSize() {
    let m = this.def.mag;
    if (this.attachments.has('extmag')) {
      const bonus = ATTACHMENTS.extmag.magBonus || 0.4;
      m = Math.round(m * (1 + bonus));
    }
    return m;
  }

  get adsZoom() {
    let z = this.def.adsZoom || 1.2;
    const sight = ATTACHMENTS.reddot;
    if (this.attachments.has('reddot')) z += 0.05;
    if (this.attachments.has('scope')) z += 0.8;
    return z;
  }

  get spread() {
    let s = this.def.spread;
    if (this.attachments.has('reddot')) s *= 0.9;
    if (this.attachments.has('grip')) s *= 0.9;
    if (this.attachments.has('laser')) s *= 0.95;
    // bloom adds
    s += this.bloom;
    // ADS reduces
    if (this.adsing) s *= 0.45;
    return s;
  }

  get hipSpread() {
    let s = this.def.moveSpread;
    if (this.attachments.has('laser')) s *= (ATTACHMENTS.laser.hipSpreadMul || 0.7);
    return s;
  }

  get recoilMul() {
    let r = 1;
    if (this.attachments.has('grip')) r *= (ATTACHMENTS.grip.recoilMul || 0.75);
    return r;
  }

  get damage() {
    let d = this.def.damage;
    if (this.attachments.has('silencer')) d *= (ATTACHMENTS.silencer.damageMul || 0.92);
    return d;
  }

  get headshotMult() {
    let m = this.def.headshotMult || 1.5;
    return m;
  }

  get noiseMul() {
    return this.attachments.has('silencer') ? 0.4 : 1;
  }

  get canFire() {
    return !this.reloading && this.cooldown <= 0 && this.drawT <= 0 && this.ammo > 0;
  }

  attach(id) {
    if (!ATTACHMENTS[id]) return false;
    if (this.def.attachments && !this.def.attachments.includes(id)) return false;
    this.attachments.add(id);
    // refresh mag size, refill if grew
    return true;
  }

  detach(id) { this.attachments.delete(id); }

  setSkin(id) {
    if (!SKINS[id]) return false;
    this.skin = id;
    return true;
  }

  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.drawT > 0) this.drawT -= dt;
    if (this.meleeCooldown > 0) this.meleeCooldown -= dt;
    if (this.grenadeCooldown > 0) this.grenadeCooldown -= dt;

    // reload progress
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const need = this.magSize - this.ammo;
        const take = Math.min(need, this.reserveAmmo);
        this.ammo += take;
        this.reserveAmmo -= take;
        this.reloading = false;
        this.recoilIdx = 0;
        play('reload_end');
      }
    }

    // ADS blend
    const adsTarget = this.adsing ? 1 : 0;
    this.adsT += (adsTarget - this.adsT) * Math.min(1, 12 * dt);

    // bloom decay (Feature #76)
    this.bloom = Math.max(0, this.bloom - dt * 0.12);

    // switch timer
    if (this.switchT > 0) this.switchT -= dt;
  }

  startReload(perks) {
    if (this.reloading || this.ammo >= this.magSize || this.reserveAmmo <= 0) return false;
    this.reloading = true;
    let t = this.def.reload;
    if (perks && perks.has('quickhands')) t *= 0.7;
    this.reloadT = t;
    play('reload_start');
    return true;
  }

  cancelReload() {
    this.reloading = false;
  }

  // consume ammo; returns false if empty
  consume(perks) {
    if (this.ammo <= 0) return false;
    this.ammo--;
    const rpm = this.def.rpm * ((perks && perks.has('bulletstorm')) ? 1.25 : 1);
    this.cooldown = 60 / rpm;
    this.bloom = Math.min(0.06, this.bloom + 0.004 + (this.def.pellets > 1 ? 0.01 : 0));
    this.shotsFired++;
    this.triggerEdge = false;
    return true;
  }

  refillAll() {
    this.ammo = this.magSize;
    this.reserveAmmo = this.def.reserve;
  }

  addAmmo(fraction, perks) {
    const mul = perks && perks.has('scavenger') ? 1.5 : 1;
    const add = Math.round(this.def.reserve * fraction * mul);
    this.reserveAmmo = Math.min(this.def.reserve * 2, this.reserveAmmo + add);
  }

  // Feature #81: auto-reload when dry
  maybeAutoReload(perks) {
    if (this.ammo === 0 && !this.reloading && this.reserveAmmo > 0) {
      this.startReload(perks);
      return true;
    }
    return false;
  }

  // Feature #27: recoil pattern sample (deterministic per weapon)
  nextRecoil(perks) {
    const pattern = RECOIL_PATTERNS[this.defId] || RECOIL_PATTERNS.default;
    const i = Math.min(this.recoilIdx, pattern.length - 1);
    this.recoilIdx++;
    const mul = this.recoilMul * (perks && perks.has('combatspeed') ? 0.85 : 1);
    return {
      h: pattern[i][0] * mul,
      v: pattern[i][1] * mul,
    };
  }

  resetRecoilPattern() {
    this.recoilIdx = 0;
  }
}

// Feature #27: per-weapon recoil patterns (x = horizontal, y = vertical kick)
export const RECOIL_PATTERNS = {
  pistol: [
    [0, 1], [0.1, 1.1], [-0.15, 1.0], [0.2, 1.2], [-0.1, 0.9],
    [0.15, 1.1], [-0.2, 1.0], [0.1, 1.15], [-0.1, 0.95], [0.05, 1.0],
  ],
  revolver: [
    [0, 1.6], [0.3, 1.4], [-0.35, 1.5], [0.25, 1.3], [-0.2, 1.45],
    [0.15, 1.35], [-0.1, 1.5], [0.2, 1.3], [-0.15, 1.4], [0.1, 1.35],
  ],
  ak47: [
    [0, 1], [0.08, 1.05], [0.18, 1.1], [0.28, 1.0], [0.15, 1.15],
    [-0.1, 1.05], [-0.22, 1.1], [-0.3, 1.0], [-0.15, 1.12], [0.0, 1.08],
    [0.12, 1.05], [0.2, 1.1], [0.1, 1.0], [-0.05, 1.12], [-0.18, 1.06],
    [-0.08, 1.1], [0.05, 1.04], [0.14, 1.08], [0.06, 1.0], [-0.02, 1.1],
  ],
  smg: [
    [0, 0.85], [0.1, 0.9], [0.2, 0.85], [0.15, 0.95], [0.0, 0.88],
    [-0.12, 0.9], [-0.18, 0.85], [-0.1, 0.92], [0.05, 0.86], [0.12, 0.9],
  ],
  lmg: [
    [0, 1.1], [0.12, 1.15], [0.25, 1.05], [0.3, 1.2], [0.1, 1.1],
    [-0.15, 1.15], [-0.28, 1.05], [-0.32, 1.18], [-0.1, 1.1], [0.05, 1.14],
    [0.18, 1.08], [0.28, 1.16], [0.12, 1.05], [-0.08, 1.12], [-0.2, 1.08],
  ],
  shotgun: [
    [0, 2.2], [0.2, 2.0], [-0.25, 2.1], [0.15, 1.95], [-0.1, 2.05],
    [0.3, 1.9], [-0.2, 2.1], [0.1, 2.0], [0, 2.05], [-0.15, 1.95],
  ],
  sniper: [
    [0, 3.0], [0.5, 2.4], [-0.5, 2.6], [0.3, 2.2], [-0.2, 2.5],
    [0.4, 2.3], [-0.35, 2.45], [0.15, 2.35], [-0.1, 2.55], [0, 2.4],
  ],
  rocket: [
    [0, 2.8], [0.4, 2.0], [-0.4, 2.2], [0.2, 1.8], [-0.15, 2.1],
    [0.3, 1.9], [-0.25, 2.0], [0.1, 1.95], [0, 2.0], [-0.1, 1.9],
  ],
  default: [
    [0, 1], [0.1, 1], [-0.1, 1], [0.15, 1], [-0.1, 1],
    [0.05, 1], [-0.15, 1], [0.1, 1], [0, 1], [-0.05, 1],
  ],
};

// ------------------------------------------------------------
// Weapon inventory (slots + switching)
// ------------------------------------------------------------
export class WeaponSystem {
  constructor() {
    this.slots = { primary: null, secondary: null };
    this.activeSlot = 'primary';
    this.owned = new Set(['ak47', 'pistol']);
    this.runtimes = {};
    this.unlocked = new Set(['ak47', 'pistol']);
    this.level = 0;
    this.selectedSkins = {};
    this.selectedAttachments = {};
  }

  get active() {
    return this.slots[this.activeSlot];
  }

  ensureRuntime(id) {
    if (!this.runtimes[id]) {
      this.runtimes[id] = new WeaponRuntime(id);
      // re-apply saved attachments/skin
      const savedA = this.selectedAttachments[id];
      if (savedA) for (const a of savedA) this.runtimes[id].attach(a);
      const savedS = this.selectedSkins[id];
      if (savedS) this.runtimes[id].setSkin(savedS);
    }
    return this.runtimes[id];
  }

  // unlock by level (Features #17..#20)
  syncUnlocks(level) {
    this.level = level;
    for (const [id, def] of Object.entries(WEAPONS)) {
      if (level >= def.unlockLevel) {
        this.unlocked.add(id);
      }
    }
  }

  equipLoadout(primaryId, secondaryId = 'pistol') {
    this.slots.primary = this.ensureRuntime(primaryId in WEAPONS ? primaryId : 'ak47');
    this.slots.secondary = this.ensureRuntime(secondaryId in WEAPONS ? secondaryId : 'pistol');
    this.slots.primary.drawT = this.slots.primary.def.drawTime;
    this.slots.secondary.drawT = 0;
    this.activeSlot = 'primary';
  }

  switchSlot(slot) {
    if (slot === this.activeSlot || !this.slots[slot]) return false;
    const cur = this.active;
    if (cur) {
      cur.cancelReload();
      cur.adsing = false;
      cur.triggerHeld = false;
      cur.switchT = 0.2;
    }
    this.activeSlot = slot;
    const next = this.active;
    if (next) {
      next.drawT = next.def.drawTime;
      next.adsing = false;
      next.adsT = 0;
      next.resetRecoilPattern();
      play('click');
    }
    return true;
  }

  cycleWeapon(dir) {
    // among owned in slot? simple primary/secondary toggle
    if (dir > 0) return this.switchSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
    return this.switchSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
  }

  update(dt, input, player, perks) {
    for (const rt of Object.values(this.runtimes)) {
      rt.update(dt);
    }
    const w = this.active;
    if (!w || !player.alive) return null;

    // ADS (Feature #75)
    w.adsing = !!input.ads && !w.reloading && w.drawT <= 0 && player.onGround;
    if (input.adsPressed) {
      // toggle for sniper-like handled by hold
    }

    // trigger
    w.triggerHeld = !!input.fire;

    const events = [];

    // auto-reload (Feature #81)
    if (w.ammo === 0 && !w.reloading) {
      if (w.startReload(perks)) {
        events.push({ type: 'reload_start' });
      } else if (w.reserveAmmo <= 0) {
        // dry click
        if (w.triggerEdge || w.cooldown <= 0) {
          play('dryfire');
          w.cooldown = 0.3;
        }
      }
    }

    // reload key
    if (input.reload && !w.reloading) {
      if (w.startReload(perks)) events.push({ type: 'reload_start' });
    }

    // fire
    const wantFire = w.def.auto ? w.triggerHeld : (w.triggerEdge || w.triggerHeld);
    w.triggerEdge = false;

    if (wantFire && w.canFire) {
      if (w.consume(perks)) {
        events.push({ type: 'fire', weapon: w });
        // pattern recoil
        const rec = w.nextRecoil(perks);
        events.push({ type: 'recoil', ...rec });
        // muzzle sound
        play('weapon:' + (w.def.sound || 'rifle'));
      }
    }

    // melee (Feature #93)
    if (input.melee && w.meleeCooldown <= 0) {
      w.meleeCooldown = 0.55;
      events.push({ type: 'melee' });
      play('melee_swing');
    }

    // grenade (Feature #94)
    if (input.grenade && w.grenades > 0 && w.grenadeCooldown <= 0) {
      w.grenades--;
      w.grenadeCooldown = 1.0;
      events.push({ type: 'grenade' });
      play('grenade_throw');
    }

    // switch keys
    if (input.switchPrimary) this.switchSlot('primary');
    if (input.switchSecondary) this.switchSlot('secondary');
    if (input.switchPrev || input.switchNext) this.cycleWeapon(input.switchNext ? 1 : -1);

    return events;
  }

  onWeaponSwitchReset(perks) {
    const w = this.active;
    if (w) w.resetRecoilPattern();
  }

  // save/load meta
  serialize() {
    const att = {};
    for (const [id, rt] of Object.entries(this.runtimes)) {
      if (rt.attachments.size) att[id] = [...rt.attachments];
    }
    return {
      owned: [...this.unlocked],
      selectedSkins: { ...this.selectedSkins },
      selectedAttachments: att,
      primary: this.slots.primary ? this.slots.primary.defId : 'ak47',
      secondary: this.slots.secondary ? this.slots.secondary.defId : 'pistol',
    };
  }

  deserialize(data) {
    if (!data) return;
    if (data.owned) this.unlocked = new Set(data.owned);
    if (data.selectedSkins) this.selectedSkins = data.selectedSkins;
    if (data.selectedAttachments) this.selectedAttachments = data.selectedAttachments;
    this.equipLoadout(
      (data.primary && WEAPONS[data.primary]) ? data.primary : 'ak47',
      (data.secondary && WEAPONS[data.secondary]) ? data.secondary : 'pistol',
    );
  }
}

// ------------------------------------------------------------
// Ballistics / hitscan resolution
// ------------------------------------------------------------
const _ray = new THREE.Raycaster();
const _sphere = new THREE.Sphere();

/**
 * Resolve one bullet.
 * world: World instance, enemies: EnemyManager, origin/dir: THREE.Vector3
 * returns { hitEnemy, headshot, point, normal, surface, penetrated }
 */
export function fireBullet(world, enemies, origin, dir, weapon, damage, opts = {}) {
  const range = weapon.def ? weapon.def.range : 80;
  const pellets = weapon.def ? weapon.def.pellets : 1;
  const penetrate = weapon.def ? weapon.def.penetrable : false;
  const results = [];

  for (let p = 0; p < pellets; p++) {
    // spread
    let d = dir.clone();
    const spread = opts.spread || 0;
    if (spread > 0) {
      d.x += (Math.random() - 0.5) * spread * 2;
      d.y += (Math.random() - 0.5) * spread * 2;
      d.z += (Math.random() - 0.5) * spread * 2;
      d.normalize();
    }

    // world geometry first (so bullets don't pass through walls)
    const worldHit = world.raycast(origin, d, range);
    const worldT = worldHit ? worldHit.t : range;

    // enemies
    const enemyHits = enemies.raycastAll(origin, d, worldT);

    let consumed = 0;
    for (const eh of enemyHits) {
      if (consumed >= (penetrate ? 3 : 1)) break;
      const mult = weapon.def && weapon.def.headshotMult ? weapon.def.headshotMult : 1.5;
      const isHead = eh.part === 'head';
      let dmg = damage * (isHead ? mult : 1);
      // executioner perk bonus on low hp target
      if (opts.perks && opts.perks.has('executioner') && eh.enemy.hp / eh.enemy.maxHp < 0.35) {
        dmg *= 1.5;
      }
      if (opts.powerDmg) dmg *= 2;

      const died = eh.enemy.takeDamage(dmg, {
        headshot: isHead,
        source: 'bullet',
        dir: d.clone(),
      });

      results.push({
        enemy: eh.enemy,
        headshot: isHead,
        point: eh.point.clone(),
        damage: dmg,
        died,
        distance: eh.t,
      });

      // continue through if penetrating and enemy not dead? CS-style: pen through corpses/enemies
      consumed++;
      if (!penetrate) break;
      // reduce damage for next target
      dmg *= 0.55;
    }

    // pick nearest between world & enemy
    const firstEnemy = results.length ? results[results.length - 1] : null;
    // simplify: if any enemy hit before wall, register; else wall
    if (worldHit && (!firstEnemy || worldT < (firstEnemy.distance || 999))) {
      // wall/prop hit — but only if no enemy closer
      const anyEnemyBeforeWall = enemyHits.some((e) => e.t < worldT);
      if (!anyEnemyBeforeWall) {
        results.push({
          enemy: null,
          headshot: false,
          point: worldHit.point.clone(),
          normal: worldHit.normal.clone(),
          surface: worldHit.surface,
          entity: worldHit.entity,
          damage: 0,
          distance: worldT,
        });
      }
    } else if (!firstEnemy && !worldHit) {
      // miss into sky — end point at range
      results.push({
        enemy: null,
        point: origin.clone().addScaledVector(d, range),
        normal: d.clone().negate(),
        surface: null,
        damage: 0,
        distance: range,
        miss: true,
      });
    }
  }

  return results;
}

// Rocket projectile (Feature #20/#78)
export class ProjectileSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.list = [];
    this.geo = new THREE.ConeGeometry(0.12, 0.5, 8);
    this.geo.rotateX(Math.PI / 2);
  }

  spawnRocket(pos, dir, damage, splash, splashRadius, owner = 'player') {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x555555,
      emissive: 0xff6600,
      emissiveIntensity: 0.8,
      metalness: 0.6,
      roughness: 0.4,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    // exhaust light
    const light = new THREE.PointLight(0xff8833, 1.5, 8);
    mesh.add(light);
    this.scene.add(mesh);
    this.list.push({
      mesh, pos: pos.clone(), dir: dir.clone(),
      speed: 42, life: 4, damage, splash, splashRadius, owner,
    });
  }

  update(dt, enemies, player, onExplosion) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      p.pos.addScaledVector(p.dir, p.speed * dt);
      p.mesh.position.copy(p.pos);

      // smoke trail
      // collide world
      const hit = this.world.raycast(p.pos.clone().subScaledVector(p.dir, p.speed * dt), p.dir, p.speed * dt + 0.5);
      let explode = p.life <= 0 || hit;

      // enemy proximity
      if (!explode) {
        for (const e of enemies.list) {
          if (!e.alive) continue;
          if (e.pos.distanceTo(p.pos) < 1.6) { explode = true; break; }
        }
      }

      if (explode) {
        const point = hit ? hit.point : p.pos.clone();
        onExplosion(point, p);
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        p.mesh.geometry === this.geo || p.mesh.geometry.dispose?.();
        this.list.splice(i, 1);
      }
    }
  }

  clear() {
    for (const p of this.list) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.list = [];
  }
}

// Grenade projectile (Feature #94)
export class GrenadeSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.list = [];
    this.geo = new THREE.SphereGeometry(0.1, 10, 10);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x334422, metalness: 0.5, roughness: 0.5 });
  }

  throwGrenade(pos, dir, opts = {}) {
    const mesh = new THREE.Mesh(this.geo, this.mat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const v = dir.clone().multiplyScalar(16);
    v.y += 5;
    this.list.push({
      mesh, pos: pos.clone(), vel: v, life: 2.2,
      radius: opts.radius || 6,
      damage: opts.damage || 100,
      owner: opts.owner || 'player',
      type: opts.type || 'frag',
    });
  }

  update(dt, enemies, player, world, onExplode) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.life -= dt;
      g.vel.y -= 18 * dt;
      const next = g.pos.clone().addScaledVector(g.vel, dt);

      // bounce off world
      const dir = next.clone().sub(g.pos);
      const dist = dir.length();
      if (dist > 0.001) {
        dir.normalize();
        const hit = world.raycast(g.pos, dir, dist + 0.15);
        if (hit) {
          // reflect vertical mostly
          if (Math.abs(hit.normal.y) > 0.5) {
            g.vel.y = Math.abs(g.vel.y) * 0.45;
            g.vel.x *= 0.7;
            g.vel.z *= 0.7;
          } else {
            g.vel.reflect(hit.normal).multiplyScalar(0.5);
          }
          next.copy(hit.point).addScaledVector(hit.normal, 0.15);
        }
      }
      // ground
      const floor = world.groundHeight(next.x, next.z);
      if (next.y < floor + 0.1) {
        next.y = floor + 0.1;
        g.vel.y = Math.abs(g.vel.y) * 0.4;
        g.vel.x *= 0.75;
        g.vel.z *= 0.75;
        if (Math.abs(g.vel.y) < 0.8) g.vel.y = 0;
      }
      g.pos.copy(next);
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 8;
      g.mesh.rotation.y += dt * 6;

      // smoke grenade
      if (g.type === 'smoke' && g.life <= 0) {
        onExplode(g.pos.clone(), g);
        this.scene.remove(g.mesh);
        this.list.splice(i, 1);
        continue;
      }

      if (g.life <= 0) {
        onExplode(g.pos.clone(), g);
        this.scene.remove(g.mesh);
        this.list.splice(i, 1);
      }
    }
  }

  clear() {
    for (const g of this.list) this.scene.remove(g.mesh);
    this.list = [];
  }
}

// ------------------------------------------------------------
// Viewmodel (first-person arms + gun)
// ------------------------------------------------------------
export class Viewmodel {
  constructor(camera, assets) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.gunRoot = new THREE.Group();
    this.root.add(this.gunRoot);
    camera.add(this.root);

    this.models = {};       // weapon id -> Object3D
    this.currentId = null;
    this.currentModel = null;

    // ADS / sway state
    this.adsT = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.kick = 0;
    this.kickRot = 0;
    this.raiseY = 0;
    this.lowerY = -0.4;
    this.reloadDip = 0;
    this.inspectT = 0;
    this.bobX = 0;
    this.bobY = 0;
    this.equipOffset = new THREE.Vector3(0.18, -0.22, -0.45);
    this.adsOffset = new THREE.Vector3(0, -0.108, 0.25);

    this._assets = assets;
  }

  register(id, model) {
    model.visible = false;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
        o.renderOrder = 10;
        if (o.material) {
          o.material.depthTest = true;
        }
      }
    });
    this.gunRoot.add(model);
    this.models[id] = model;
  }

  show(id) {
    if (this.currentId === id) return;
    if (this.currentModel) this.currentModel.visible = false;
    this.currentModel = this.models[id] || null;
    this.currentId = id;
    if (this.currentModel) this.currentModel.visible = true;
    // pop-up animation
    this.raiseY = -0.5;
  }

  setSkinTint(id, tint) {
    const m = this.models[id];
    if (!m) return;
    m.traverse((o) => {
      if (o.isMesh && o.material) {
        if (!o.material.userData.baseColor && o.material.color) {
          o.material.userData.baseColor = o.material.color.clone();
        }
        if (o.material.userData.baseColor) {
          o.material.color.copy(o.material.userData.baseColor);
          if (tint !== 0xffffff) o.material.color.multiply(new THREE.Color(tint));
        }
      }
    });
  }

  // per-frame
  update(dt, weapon, player, input) {
    const w = weapon;
    if (!w) return;

    // ADS blend (Feature #75)
    const adsTarget = w.adsing ? 1 : 0;
    this.adsT += (adsTarget - this.adsT) * Math.min(1, 14 * dt);

    // reload dip
    const reloadTarget = w.reloading ? 1 : 0;
    this.reloadDip += (reloadTarget - this.reloadDip) * Math.min(1, 10 * dt);

    // draw raise
    if (this.raiseY < 0) {
      this.raiseY = Math.min(0, this.raiseY + dt * 3.5);
    }
    if (w.drawT > 0.05) {
      this.raiseY = -0.35;
    }

    // kick decay
    this.kick = Math.max(0, this.kick - dt * 6);
    this.kickRot = Math.max(0, this.kickRot - dt * 8);

    // sway from look delta
    const lookDx = (input.lookDX || 0);
    const lookDy = (input.lookDY || 0);
    this.swayX += ((-lookDx * 0.0012) - this.swayX) * Math.min(1, 8 * dt);
    this.swayY += ((-lookDy * 0.0012) - this.swayY) * Math.min(1, 8 * dt);

    // movement bob
    const hSpeed = player ? Math.hypot(player.vel.x, player.vel.z) : 0;
    const moving = player && player.onGround && hSpeed > 0.5;
    if (moving) {
      player.bobPhase = player.bobPhase || 0;
      const amp = Math.min(1, hSpeed / 7) * (player.sprinting ? 1.4 : 1) * (1 - this.adsT * 0.8);
      this.bobX = Math.cos(player.bobPhase) * 0.02 * amp;
      this.bobY = Math.abs(Math.sin(player.bobPhase)) * 0.018 * amp;
    } else {
      this.bobX *= Math.pow(0.01, dt);
      this.bobY *= Math.pow(0.01, dt);
    }

    // idle breathe
    const t = performance.now() * 0.001;
    const breatheY = Math.sin(t * 1.6) * 0.004 * (1 - this.adsT);
    const breatheX = Math.cos(t * 1.1) * 0.003 * (1 - this.adsT);

    // base position (right-hand hip)
    const base = this.equipOffset.clone();
    const ads = this.adsOffset.clone();
    const pos = base.lerp(ads, this.adsT);

    pos.x += this.swayX + this.bobX + breatheX;
    pos.y += this.swayY + this.bobY + breatheY + this.raiseY - this.reloadDip * 0.12;
    pos.z += this.kick * 0.06;
    pos.y -= this.reloadDip * 0.05;

    this.root.position.copy(pos);

    // rotation: slight tilt when moving / ADS centers
    const tiltZ = (1 - this.adsT) * -0.06 + this.swayX * 2 + this.bobX * 1.5;
    const tiltX = this.reloadDip * 0.5 + this.kickRot * 0.4 + this.swayY * 2;
    const tiltY = (1 - this.adsT) * 0.08 + this.swayX * 1.2;
    this.root.rotation.set(tiltX, tiltY, tiltZ);

    // muzzle kick push
    this.root.position.z += this.kick * 0.05;

    // ADS: hide when fully ads for scoped weapons? keep visible
    // scope overlay handled by UI

    // laser beam (Feature #80)
    if (this.laserLine && w) {
      const on = w.attachments.has('laser') && !w.adsing;
      this.laserLine.visible = on;
    }
  }

  addLaser(scene) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -40),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xff2222,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserLine = new THREE.Line(geo, mat);
    this.laserLine.visible = false;
    this.laserLine.frustumCulled = false;
    this.root.add(this.laserLine);
  }

  // apply recoil kick
  addKick(amount = 1) {
    this.kick = Math.min(1.2, this.kick + amount * 0.35);
    this.kickRot = Math.min(1.2, this.kickRot + amount * 0.5);
  }

  // muzzle world position for tracers/smoke
  getMuzzleWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    out.set(0, 0.02, -0.55);
    return this.root.localToWorld(out);
  }

  getMuzzleDir(out = new THREE.Vector3()) {
    this.camera.getWorldDirection(out);
    return out;
  }
}
