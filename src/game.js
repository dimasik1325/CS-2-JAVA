// ============================================================
// ARENA STRIKE — game state: waves, scoring, perks, meta
// Features: #32 head bonus, #33 killstreaks, #34 perks, #35 XP,
//           #36 achievements, #37 highscores, #83 wave shop,
//           #84 difficulty, #86 combo, #87 autosave, #49/50 pickups
// ============================================================
import * as THREE from 'three';
import { WEAPONS, PERKS, ACHIEVEMENTS, KILLSTREAKS, POWERUPS, DIFFICULTIES, STORAGE_KEYS, VERSION } from './config.js';
import { play } from './audio.js';

// ------------------------------------------------------------
// XP / leveling (Feature #35)
// ------------------------------------------------------------
export function xpForLevel(level) {
  // level N requires N*100 + (N-1)*50
  return 100 + (level - 1) * 75;
}

export class Progression {
  constructor() {
    this.level = 1;
    this.xp = 0;
    this.totalXp = 0;
    this.skillPoints = 0; // spent on perks during run? (perks are run-local purchases)
    this.unlockedWeapons = new Set(['ak47', 'pistol', 'shotgun', 'sniper']);
    this.unlockedPerks = new Set();
    this.stats = {
      kills: 0,
      deaths: 0,
      wins: 0,
      bestWave: 0,
      bestScore: 0,
      headshots: 0,
      totalDamage: 0,
      gamesPlayed: 0,
    };
  }

  addXp(amount) {
    if (amount <= 0) return null;
    this.xp += amount;
    this.totalXp += amount;
    const events = [];
    let need = xpForLevel(this.level);
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.skillPoints++;
      // unlock weapons
      for (const [id, def] of Object.entries(WEAPONS)) {
        if (this.level >= def.unlockLevel) {
          if (!this.unlockedWeapons.has(id)) {
            this.unlockedWeapons.add(id);
            events.push({ type: 'weapon_unlock', id, name: def.name });
          }
        }
      }
      events.push({ type: 'levelup', level: this.level });
      need = xpForLevel(this.level);
    }
    return events;
  }

  serialize() {
    return {
      v: 2,
      level: this.level,
      xp: this.xp,
      totalXp: this.totalXp,
      unlockedWeapons: [...this.unlockedWeapons],
      stats: { ...this.stats },
    };
  }

  deserialize(d) {
    if (!d || d.v !== 2) return;
    this.level = d.level || 1;
    this.xp = d.xp || 0;
    this.totalXp = d.totalXp || 0;
    if (d.unlockedWeapons) this.unlockedWeapons = new Set(d.unlockedWeapons);
    if (d.stats) Object.assign(this.stats, d.stats);
  }
}

// ------------------------------------------------------------
// Run scoring + combo (Feature #86)
// ------------------------------------------------------------
export class ScoreSystem {
  constructor() {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMax = 0;
    this.bestCombo = 0;
    this.kills = 0;
    this.headshots = 0;
    this.multikillWindow = 1.0;
    this.recentKills = []; // timestamps
    this.bestMultikill = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.killsNoReload = 0;
    this.meleeKills = 0;
    this.nadeKills = 0;
    this.rocketKills = 0;
    this.bossKills = 0;
    this.fastBurst = 0;
    this.burstTimer = 0;
    this.noDamageWave = true;
    this.totalScoreMult = 1;
  }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.kills = 0;
    this.headshots = 0;
    this.recentKills = [];
    this.bestMultikill = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.killsNoReload = 0;
    this.meleeKills = 0;
    this.nadeKills = 0;
    this.rocketKills = 0;
    this.bossKills = 0;
    this.fastBurst = 0;
    this.burstTimer = 0;
    this.noDamageWave = true;
    this.bestCombo = 0;
    this.comboMax = 0;
  }

  // returns { points, multikill, combo }
  addKill(baseScore, { headshot = false, weapon = 'rifle' } = {}) {
    const now = performance.now() / 1000;

    // combo (Feature #86)
    this.comboTimer = 2.5;
    this.combo++;
    this.comboMax = this.combo;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    const comboMul = 1 + Math.min(2, Math.floor(this.combo / 5) * 0.25);

    // multikill window
    this.recentKills.push(now);
    this.recentKills = this.recentKills.filter((t) => now - t <= this.multikillWindow);
    const multikill = this.recentKills.length;
    if (multikill > this.bestMultikill) this.bestMultikill = multikill;

    // fast burst counter (achievement #speed_demon)
    this.burstTimer = 10;
    this.fastBurst++;
    if (this.fastBurst > 15) { /* achievement checks later */ }

    // score
    let pts = baseScore;
    if (headshot) pts = Math.round(pts * 1.5); // Feature #32
    pts = Math.round(pts * comboMul * this.totalScoreMult);

    this.score += pts;
    this.kills++;
    if (headshot) this.headshots++;
    if (weapon === 'melee') this.meleeKills++;
    if (weapon === 'grenade') this.nadeKills++;
    if (weapon === 'rocket') this.rocketKills++;
    this.killsNoReload++;

    return { points: pts, multikill, combo: this.combo, comboMul };
  }

  onDamageDealt(amount) {
    this.damageDealt += amount;
    // small score trickle
    this.score += Math.round(amount * 0.15);
  }

  onDamageTaken(amount) {
    this.damageTaken += amount;
    this.noDamageWave = false;
  }

  onReload() {
    this.killsNoReload = 0;
  }

  update(dt) {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.burstTimer > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) this.fastBurst = 0;
    }
  }

  endWave() {
    const bonus = this.noDamageWave ? 500 : 0;
    if (bonus) this.score += bonus;
    const result = { noDamage: this.noDamageWave, bonus };
    this.noDamageWave = true;
    this.killsNoReload = 0;
    return result;
  }
}

// ------------------------------------------------------------
// Achievements (Feature #36)
// ------------------------------------------------------------
export class AchievementSystem {
  constructor() {
    this.unlocked = new Set();
    this.session = {}; // live counters
    this.queue = []; // pending toasts
  }

  resetSession() {
    this.session = {
      kills: 0, headshots: 0, bestMultikill: 0, wave: 0,
      score: 0, level: 1, noDamageWave: false,
      killsNoReload: 0, meleeKills: 0, nadeKills: 0,
      rocketKills: 0, bossKills: 0, fastBurst: 0,
    };
  }

  updateFrom(score, progression, waveState) {
    this.session.kills = score.kills;
    this.session.headshots = score.headshots;
    this.session.bestMultikill = score.bestMultikill;
    this.session.score = score.score;
    this.session.level = progression.level;
    this.session.wave = waveState.wave;
    this.session.noDamageWave = score.noDamageWave;
    this.session.killsNoReload = score.killsNoReload;
    this.session.meleeKills = score.meleeKills;
    this.session.nadeKills = score.nadeKills;
    this.session.rocketKills = score.rocketKills;
    this.session.fastBurst = score.fastBurst;
  }

  check() {
    const unlockedNow = [];
    for (const a of ACHIEVEMENTS) {
      if (this.unlocked.has(a.id)) continue;
      try {
        if (a.condition(this.session)) {
          this.unlocked.add(a.id);
          unlockedNow.push(a);
          this.queue.push(a);
          play('achievement');
        }
      } catch (e) { /* ignore bad condition */ }
    }
    return unlockedNow;
  }

  popToast() {
    return this.queue.shift() || null;
  }

  serialize() { return [...this.unlocked]; }
  deserialize(arr) { if (Array.isArray(arr)) this.unlocked = new Set(arr); }
}

// ------------------------------------------------------------
// Killstreaks (Feature #33)
// ------------------------------------------------------------
export class KillstreakSystem {
  constructor() {
    this.chain = 0;
    this.active = new Map(); // id -> remaining sec
    this.unlockedThisRun = new Set();
    this.lastTriggered = 0;
  }

  reset() {
    this.chain = 0;
    this.active.clear();
    this.unlockedThisRun.clear();
  }

  onKill() {
    this.chain++;
    const triggered = [];
    for (const ks of KILLSTREAKS) {
      if (this.chain >= ks.at && !this.unlockedThisRun.has(ks.id)) {
        this.unlockedThisRun.add(ks.id);
        triggered.push(ks);
      }
    }
    return triggered;
  }

  onDeath() {
    this.chain = 0;
    this.active.clear();
    this.unlockedThisRun.clear();
  }

  activate(id) {
    const def = KILLSTREAKS.find((k) => k.id === id);
    if (!def || !this.unlockedThisRun.has(id)) return false;
    const durations = { radar: 15, airdrop: 0, overdrive: 10, reaper: 5, nuke: 0 };
    const dur = durations[id] || 10;
    if (dur > 0) this.active.set(id, dur);
    this.chain = 0;
    this.unlockedThisRun.delete(id);
    return def;
  }

  has(id) { return (this.active.get(id) || 0) > 0; }

  update(dt) {
    for (const [id, t] of this.active) {
      const nt = t - dt;
      if (nt <= 0) this.active.delete(id);
      else this.active.set(id, nt);
    }
  }

  listActive() {
    return [...this.active.entries()].map(([id, t]) => ({
      ...KILLSTREAKS.find((k) => k.id === id),
      t,
    }));
  }
}

// ------------------------------------------------------------
// Run perks purchase (Feature #34, #83)
// ------------------------------------------------------------
export class PerkShop {
  constructor() {
    this.owned = new Set();
    this.offered = [];
    this.rerollCost = 200;
  }

  rollOffers(wave) {
    // offer 3 perks not owned, tier-scaled
    const pool = PERKS.filter((p) => !this.owned.has(p.id));
    // prefer tier appropriate
    const tier = wave < 4 ? 1 : wave < 8 ? 2 : 3;
    const preferred = pool.filter((p) => p.tier <= tier);
    const source = preferred.length >= 3 ? preferred : pool;
    const shuffled = [...source].sort(() => Math.random() - 0.5);
    this.offered = shuffled.slice(0, 3);
    return this.offered;
  }

  buy(id, score) {
    const p = PERKS.find((x) => x.id === id);
    if (!p || this.owned.has(id)) return { ok: false, reason: 'owned' };
    // scale price slightly with wave
    if (score < p.price) return { ok: false, reason: 'money' };
    this.owned.add(id);
    this.offered = this.offered.filter((o) => o.id !== id);
    return { ok: true, perk: p, cost: p.price };
  }

  reroll(score) {
    if (score < this.rerollCost) return { ok: false };
    this.rollOffers(99);
    return { ok: true, cost: this.rerollCost };
  }
}

// ------------------------------------------------------------
// Pickups (Feature #49, #50, #54..#58)
// ------------------------------------------------------------
export class PickupManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.items = [];
    this.geoMed = null;
    this.templates = {};
  }

  setTemplates(tpl) {
    this.templates = tpl; // {medkit, ammo, powerupModelFactory}
  }

  spawn(type, pos, opts = {}) {
    let mesh;
    if (type === 'medkit' && this.templates.medkit) {
      mesh = this.templates.medkit.clone(true);
    } else if (type === 'ammo' && this.templates.ammo) {
      mesh = this.templates.ammo.clone(true);
    } else {
      mesh = this._fallback(type);
    }
    mesh.position.copy(pos);
    mesh.position.y = 0.55;
    // spin
    mesh.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; }
    });
    this.scene.add(mesh);

    const def = POWERUPS[type];
    this.items.push({
      type, mesh,
      pos: mesh.position.clone(),
      life: opts.life || 25,
      value: opts.value || 0,
      powerup: !!def,
      color: def ? def.color : (type === 'medkit' ? 0x44ff88 : 0xffcc44),
      radius: 1.1,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  _fallback(type) {
    const g = new THREE.Group();
    if (type === 'medkit') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.25, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x114422 }),
      );
      g.add(box);
      const cross1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 0.06, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0x661111 }),
      );
      cross1.position.y = 0.14;
      g.add(cross1);
      const cross2 = cross1.clone();
      cross2.rotation.y = Math.PI / 2;
      g.add(cross2);
    } else if (type === 'ammo') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.3, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x445533, metalness: 0.5, roughness: 0.5 }),
      );
      g.add(box);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.47, 0.08, 0.37),
        new THREE.MeshStandardMaterial({ color: 0xffaa22, emissive: 0x442200 }),
      );
      g.add(stripe);
    } else {
      // powerup orb
      const def = POWERUPS[type] || POWERUPS.dbl_damage;
      const orb = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.3, 1),
        new THREE.MeshStandardMaterial({
          color: def.color, emissive: def.color, emissiveIntensity: 0.7,
          metalness: 0.3, roughness: 0.3,
        }),
      );
      g.add(orb);
      const light = new THREE.PointLight(def.color, 0.8, 5);
      g.add(light);
    }
    return g;
  }

  update(dt, player, ctx) {
    const now = performance.now() * 0.001;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      // bob + spin
      it.mesh.rotation.y += dt * 1.5;
      it.mesh.position.y = 0.55 + Math.sin(now * 2 + it.bobPhase) * 0.12;

      if (it.life <= 0) {
        // blink last 5s
        if (it.life < -0.01) {
          this.scene.remove(it.mesh);
          this.items.splice(i, 1);
          continue;
        }
      }
      // blink
      if (it.life < 5) {
        it.mesh.visible = Math.floor(it.life * 6) % 2 === 0;
      }

      // pickup radius
      const d = Math.hypot(player.pos.x - it.pos.x, player.pos.z - it.pos.z);
      if (d < it.radius && player.alive) {
        const taken = this._apply(it, player, ctx);
        if (taken) {
          this.scene.remove(it.mesh);
          this.items.splice(i, 1);
        }
      }
    }
  }

  _apply(it, player, ctx) {
    switch (it.type) {
      case 'medkit':
        if (player.hp >= player.maxHp && player.armor >= player.maxArmor) return false;
        player.heal(35);
        if (player.armor < player.maxArmor) player.addArmor(15);
        play('pickup');
        ctx.onPickup?.('medkit');
        return true;
      case 'ammo':
        ctx.refillAmmo?.(0.35);
        play('pickup');
        ctx.onPickup?.('ammo');
        return true;
      case 'dbl_damage':
      case 'speed':
      case 'armor':
      case 'infinite':
      case 'regen':
      case 'slowmo': {
        const def = POWERUPS[it.type];
        player.grantPowerup(it.type, def.duration);
        play('powerup');
        ctx.onPickup?.(it.type, def);
        return true;
      }
      default:
        return false;
    }
  }

  // scatter pickups around map
  populate(world, rng = Math.random) {
    const pts = world.pickupPoints || [];
    const types = ['medkit', 'ammo', 'ammo', 'dbl_damage', 'speed', 'armor', 'regen'];
    for (let i = 0; i < pts.length; i++) {
      const type = types[i % types.length];
      this.spawn(type, pts[i].clone());
    }
  }

  clear() {
    for (const it of this.items) this.scene.remove(it.mesh);
    this.items = [];
  }
}

// ------------------------------------------------------------
// Highscores (Feature #37)
// ------------------------------------------------------------
export function loadHighscores() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.highscores);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return [];
}

export function saveHighscore(entry) {
  const list = loadHighscores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const top = list.slice(0, 10);
  try {
    localStorage.setItem(STORAGE_KEYS.highscores, JSON.stringify(top));
  } catch (e) { /* ignore */ }
  return top;
}

// ------------------------------------------------------------
// Settings persistence (Feature #73)
// ------------------------------------------------------------
export function loadSettings(defaults) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch (e) { /* ignore */ }
  return { ...defaults };
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------
// Progress persistence (Feature #87)
// ------------------------------------------------------------
export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.progress);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return null;
}

export function saveProgress(data) {
  try {
    localStorage.setItem(STORAGE_KEYS.progress, JSON.stringify(data));
  } catch (e) { /* ignore */ }
}

export function loadAchievements() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.achievements);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return [];
}

export function saveAchievements(ids) {
  try {
    localStorage.setItem(STORAGE_KEYS.achievements, JSON.stringify(ids));
  } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------
// Damage numbers dispatch helper
// ------------------------------------------------------------
export class HitFeed {
  constructor() {
    this.entries = []; // {text, color, t}
    this.max = 6;
  }

  push(text, color = '#fff', ttl = 3) {
    this.entries.unshift({ text, color, t: ttl });
    if (this.entries.length > this.max) this.entries.pop();
  }

  update(dt) {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      this.entries[i].t -= dt;
      if (this.entries[i].t <= 0) this.entries.splice(i, 1);
    }
  }
}

// ------------------------------------------------------------
// Session orchestration
// ------------------------------------------------------------
export class GameSession {
  constructor() {
    this.state = 'menu'; // menu | playing | paused | intermission | shop | dead | codex | settings | scores | credits
    this.difficulty = 'normal';
    this.mapId = 'arena';
    this.score = new ScoreSystem();
    this.progression = new Progression();
    this.achievements = new AchievementSystem();
    this.killstreaks = new KillstreakSystem();
    this.perkShop = new PerkShop();
    this.hitFeed = new HitFeed();
    this.elapsed = 0;
    this.wave = 0;
    this.waveState = { wave: 0, remaining: 0, progress: 0, intermission: 0, bossAlive: false };
    this.lastReward = null;
    this.tutorialShown = loadProgress()?.tutorialShown || false;
    this.settings = null;
    this.loadMeta();
  }

  loadMeta() {
    this.progression.deserialize(loadProgress());
    this.achievements.deserialize(loadAchievements());
  }

  persist() {
    saveProgress({
      ...this.progression.serialize(),
      tutorialShown: this.tutorialShown,
    });
    saveAchievements(this.achievements.serialize());
  }

  newRun(difficulty, mapId) {
    this.difficulty = difficulty || 'normal';
    this.mapId = mapId || 'arena';
    this.score.reset();
    this.killstreaks.reset();
    this.achievements.resetSession();
    this.perkShop.owned.clear();
    this.elapsed = 0;
    this.wave = 0;
    this.state = 'playing';
    this.lastReward = null;
    // session-only xp carries to meta at end
    this.sessionXp = 0;
    this.sessionKills = 0;
  }

  addKillFeedback(result, opts) {
    const r = this.score.addKill(result.baseScore, opts);
    // killstreaks
    const streaks = this.killstreaks.onKill();
    // XP
    const xpEvents = this.progression.addXp(result.xp || 10);
    this.sessionXp = (this.sessionXp || 0) + (result.xp || 10);
    this.sessionKills++;
    return { ...r, streaks, xpEvents };
  }

  onPlayerDeath() {
    this.killstreaks.onDeath();
    this.state = 'dead';
    // finalize
    this.progression.stats.kills += this.score.kills;
    this.progression.stats.deaths++;
    this.progression.stats.headshots += this.score.headshots;
    this.progression.stats.gamesPlayed++;
    if (this.score.score > this.progression.stats.bestScore) {
      this.progression.stats.bestScore = this.score.score;
    }
    if (this.wave > this.progression.stats.bestWave) {
      this.progression.stats.bestWave = this.wave;
    }
    // apply session XP already added live
    const entry = {
      score: this.score.score,
      wave: this.wave,
      kills: this.score.kills,
      headshots: this.score.headshots,
      difficulty: this.difficulty,
      map: this.mapId,
      date: new Date().toISOString(),
      version: VERSION,
    };
    const top = saveHighscore(entry);
    this.persist();
    this.achievements.updateFrom(this.score, this.progression, this);
    this.achievements.check();
    this.persist();
    return { entry, top };
  }

  update(dt) {
    this.elapsed += dt;
    this.score.update(dt);
    this.killstreaks.update(dt);
    this.hitFeed.update(dt);
    this.achievements.updateFrom(this.score, this.progression, this);
    this.achievements.check();
  }

  // between-wave shop entry
  enterShop(waveEndInfo) {
    this.state = 'shop';
    this.lastReward = waveEndInfo;
    this.perkShop.rollOffers(this.wave);
    // score bonus already in ScoreSystem.endWave
  }

  leaveShop() {
    this.state = 'playing';
  }
}
