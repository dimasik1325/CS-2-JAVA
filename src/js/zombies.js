// Виды зомби и их поведение
import * as THREE from 'three';
import { buildZombie, customModels, cloneCustomZombie } from './models.js';
import { audio } from './audio.js';
import { HALF, floorAt } from './world.js';
import { bus, mods, EVENTS } from './features/core/bus.js';

export const ZOMBIE_TYPES = {
  walker: {
    id: 'walker',
    name: 'Ходок',
    hp: 100,
    speed: 1.7,
    dmg: 12,
    reward: 50,
    score: 100,
    minWave: 1,
    weight: 10,
    skin: 0x6f8f5a,
    cloth: 0x4a5568,
    pants: 0x2d3340,
    radius: 0.4,
    attackRange: 1.4,
    attackRate: 1.1,
    pitch: 1,
    desc: 'Медленный, но их много.',
  },
  runner: {
    id: 'runner',
    name: 'Бегун',
    hp: 60,
    speed: 4.6,
    dmg: 8,
    reward: 70,
    score: 150,
    minWave: 2,
    weight: 7,
    skin: 0x9aa07a,
    cloth: 0x8b2c2c,
    pants: 0x30343c,
    radius: 0.35,
    attackRange: 1.3,
    attackRate: 1.6,
    pitch: 1.3,
    build: { w: 0.85, h: 1.02 },
    desc: 'Быстрый и хрупкий. Бежит прямо на вас.',
  },
  crawler: {
    id: 'crawler',
    name: 'Ползун',
    hp: 70,
    speed: 2.0,
    dmg: 10,
    reward: 60,
    score: 120,
    minWave: 3,
    weight: 5,
    skin: 0x7d8a5e,
    cloth: 0x3c3226,
    pants: 0x262626,
    radius: 0.4,
    attackRange: 1.2,
    attackRate: 1.3,
    pitch: 0.9,
    desc: 'Низкий силуэт — в него сложно попасть.',
  },
  spitter: {
    id: 'spitter',
    name: 'Плевун',
    hp: 120,
    speed: 1.6,
    dmg: 14,
    reward: 120,
    score: 220,
    minWave: 4,
    weight: 4,
    skin: 0x86a83a,
    cloth: 0x3e4a2a,
    pants: 0x29301f,
    eyes: 0x99ff33,
    radius: 0.4,
    attackRange: 1.4,
    attackRate: 1,
    pitch: 1.1,
    tint: 0x99ff44,
    ranged: { min: 5, max: 20, cd: 3.2, speed: 16, dmg: 14 },
    desc: 'Плюётся кислотой издалека.',
  },
  bloater: {
    id: 'bloater',
    name: 'Взрывун',
    hp: 180,
    speed: 1.3,
    dmg: 0,
    reward: 150,
    score: 250,
    minWave: 5,
    weight: 3,
    skin: 0x8a9a50,
    cloth: 0x5a5a3a,
    pants: 0x3a3a2a,
    eyes: 0xccff00,
    radius: 0.6,
    attackRange: 2.0,
    attackRate: 1,
    pitch: 0.6,
    build: { w: 1.25, h: 0.95 },
    tint: 0xccdd55,
    explode: { radius: 5.5, dmg: 45 },
    desc: 'Раздутый мешок с газом. Взрывается рядом с вами.',
  },
  armored: {
    id: 'armored',
    name: 'Бронированный',
    hp: 260,
    speed: 1.9,
    dmg: 18,
    reward: 180,
    score: 300,
    minWave: 6,
    weight: 3,
    skin: 0x6a7a5a,
    cloth: 0x3b4733,
    pants: 0x2f3a2a,
    radius: 0.45,
    attackRange: 1.5,
    attackRate: 1.1,
    pitch: 0.9,
    armor: 0.35,
    desc: 'Бывший военный в бронежилете и каске. Цельтесь в лицо.',
  },
  brute: {
    id: 'brute',
    name: 'Громила',
    hp: 700,
    speed: 1.45,
    dmg: 32,
    reward: 260,
    score: 500,
    minWave: 6,
    weight: 2,
    skin: 0x5e7a4e,
    cloth: 0x3a2a22,
    pants: 0x2a2a30,
    eyes: 0xff4422,
    radius: 0.85,
    attackRange: 2.3,
    attackRate: 0.7,
    pitch: 0.55,
    build: { w: 1.7, h: 1.45 },
    knock: 9,
    desc: 'Огромный танк. Сбивает с ног.',
  },
  leaper: {
    id: 'leaper',
    name: 'Прыгун',
    hp: 90,
    speed: 3.2,
    dmg: 15,
    reward: 130,
    score: 220,
    minWave: 7,
    weight: 3,
    skin: 0x707a8a,
    cloth: 0x222831,
    pants: 0x1b1f26,
    eyes: 0x66ccff,
    radius: 0.38,
    attackRange: 1.4,
    attackRate: 1.4,
    pitch: 1.4,
    build: { w: 0.9, h: 0.95 },
    leap: { min: 4, max: 11, cd: 4 },
    desc: 'Совершает длинные прыжки на жертву.',
  },
  screamer: {
    id: 'screamer',
    name: 'Крикун',
    hp: 110,
    speed: 2.4,
    dmg: 8,
    reward: 160,
    score: 260,
    minWave: 8,
    weight: 2,
    skin: 0xb0b8a8,
    cloth: 0x5a4a6a,
    pants: 0x2a2433,
    eyes: 0xff33ff,
    radius: 0.38,
    attackRange: 1.3,
    attackRate: 1,
    pitch: 1.6,
    armLen: 0.95,
    build: { w: 0.8, h: 1.1 },
    tint: 0xddccff,
    scream: { cd: 7, radius: 16 },
    desc: 'Его вопль ускоряет всех зомби вокруг.',
  },
  toxic: {
    id: 'toxic',
    name: 'Токсик',
    hp: 160,
    speed: 1.8,
    dmg: 10,
    reward: 150,
    score: 260,
    minWave: 9,
    weight: 2,
    skin: 0x4f8a4a,
    cloth: 0x2d4a2a,
    pants: 0x1f331d,
    eyes: 0x33ff66,
    radius: 0.42,
    attackRange: 1.4,
    attackRate: 1,
    pitch: 0.8,
    tint: 0x44ff66,
    aura: { radius: 2.8, dps: 7 },
    desc: 'Окружён ядовитым облаком. Оставляет лужи яда при смерти.',
  },
  police: {
    id: 'police',
    name: 'Полицейский',
    hp: 220,
    speed: 2.1,
    dmg: 16,
    reward: 150,
    score: 260,
    minWave: 4,
    weight: 3,
    skin: 0x7a8a6a,
    cloth: 0x1f2a44,
    pants: 0x1a2236,
    radius: 0.42,
    attackRange: 1.4,
    attackRate: 1.2,
    pitch: 0.95,
    armor: 0.55,
    desc: 'Зомби-полицейский в бронежилете. Корпус держит пули — бейте в голову.',
  },
  skeleton: {
    id: 'skeleton',
    name: 'Скелет',
    hp: 75,
    speed: 3.9,
    dmg: 10,
    reward: 90,
    score: 170,
    minWave: 5,
    weight: 4,
    skin: 0xd8d2c0,
    cloth: 0xc8c2b0,
    pants: 0xb8b2a0,
    eyes: 0xff3322,
    radius: 0.36,
    attackRange: 1.35,
    attackRate: 1.7,
    pitch: 1.5,
    build: { w: 0.8, h: 1.0 },
    meleeWeak: 1.8,
    desc: 'Быстрый и костлявый. Холодное оружие ломает кости вдвое сильнее.',
  },
  nurse: {
    id: 'nurse',
    name: 'Медсестра',
    hp: 140,
    speed: 1.9,
    dmg: 9,
    reward: 200,
    score: 320,
    minWave: 7,
    weight: 2,
    skin: 0xa8b098,
    cloth: 0xe8e8e8,
    pants: 0xd8d8d8,
    eyes: 0x33ffcc,
    radius: 0.38,
    attackRange: 1.3,
    attackRate: 1.1,
    pitch: 1.35,
    heal: { cd: 5, radius: 9, amount: 0.3 },
    desc: 'Лечит всех зомби вокруг себя. Убейте её первой!',
  },
  burning: {
    id: 'burning',
    name: 'Горящий',
    hp: 170,
    speed: 2.5,
    dmg: 14,
    reward: 180,
    score: 300,
    minWave: 8,
    weight: 2,
    skin: 0x3a2a20,
    cloth: 0x2a1a10,
    pants: 0x1a1008,
    eyes: 0xffaa00,
    radius: 0.4,
    attackRange: 1.4,
    attackRate: 1.2,
    pitch: 0.85,
    tint: 0xff7a22,
    fireImmune: true,
    aura: { radius: 2.4, dps: 9, color: 0xff6611 },
    desc: 'Охвачен пламенем: обжигает рядом и не боится огнемёта.',
  },
  butcher: {
    id: 'butcher',
    name: 'Мясник',
    hp: 1500,
    speed: 1.6,
    dmg: 38,
    reward: 600,
    score: 900,
    minWave: 10,
    weight: 1,
    skin: 0x8a6a5a,
    cloth: 0x5a2020,
    pants: 0x2a2a2a,
    eyes: 0xff2200,
    radius: 0.95,
    attackRange: 2.4,
    attackRate: 0.65,
    pitch: 0.5,
    build: { w: 1.8, h: 1.5 },
    knock: 10,
    charge: { cd: 7, min: 6, max: 22, dur: 1.2, mult: 3.5 },
    desc: 'Огромный мясник. Разбегается и сносит всё на пути.',
  },
  boss: {
    id: 'boss',
    name: 'Мутант-Титан',
    hp: 12000,
    speed: 2.0,
    dmg: 45,
    reward: 2500,
    score: 5000,
    minWave: 999,
    weight: 0,
    skin: 0x6a3a3a,
    cloth: 0x2a1515,
    pants: 0x1a0f0f,
    eyes: 0xff1100,
    radius: 1.3,
    attackRange: 3.2,
    attackRate: 0.6,
    pitch: 0.4,
    build: { w: 2.4, h: 2.2 },
    headScale: 1.6,
    tint: 0xff5533,
    knock: 14,
    boss: true,
    desc: 'Босс каждые 5 волн. Удар по земле и рывок.',
  },
  overlord: {
    id: 'overlord',
    name: 'Циклоп-Повелитель',
    hp: 50000,
    speed: 2.25,
    dmg: 70,
    reward: 12000,
    score: 25000,
    minWave: 999,
    weight: 0,
    skin: 0x3a2a4a,
    cloth: 0x1a0f22,
    pants: 0x120a18,
    eyes: 0xffcc00,
    radius: 2.0,
    attackRange: 4.6,
    attackRate: 0.75,
    pitch: 0.3,
    build: { w: 3.2, h: 1.95 },
    headScale: 1.8,
    tint: 0xaa55ff,
    knock: 20,
    boss: true,
    overlord: true,
    armor: 0.85,
    desc: 'Главный босс 20-й волны. Ударная волна, кислотный залп, призыв орды и ярость на половине здоровья.',
  },
};

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _d2 = new THREE.Vector3();

let uid = 0;
export class Zombie {
  constructor(type, pos, G) {
    const def = ZOMBIE_TYPES[type];
    this.id = ++uid;
    this.def = def;
    this.type = type;
    const wave = G.wave;
    const hpScale = (1 + (wave - 1) * 0.09) * G.diff.zHp;
    this.maxHp =
      def.hp *
      hpScale *
      (def.boss && !def.overlord ? 1 + Math.max(0, Math.floor(wave / 5 - 1)) * 0.6 : 1) *
      (def.overlord ? 1 + Math.max(0, Math.floor(wave / 20) - 1) * 0.8 : 1);
    this.enraged = false;
    this.summonCd = 10;
    this.barrageCd = 5;
    this.maxHp *= mods.mul('zombieHp', { type, wave });
    this.hp = this.maxHp;
    this.speed = def.speed * G.diff.zSpeed * (0.9 + Math.random() * 0.2) * (1 + Math.min(0.35, wave * 0.012));
    this.speed *= mods.mul('zombieSpeed', { type, wave });
    this.dmg = def.dmg * G.diff.zDmg;
    const custom = customModels['zombie_' + type];
    const model = custom
      ? cloneCustomZombie(
          custom,
          def.build?.h ? 1.8 * def.build.h : type === 'crawler' ? 0.7 : 1.85,
          'zombie_' + type,
          def,
        )
      : buildZombie(def);
    this.model = model;
    this.mesh = model.root;
    this.mesh.position.copy(pos);
    this.height = model.height;
    for (const m of model.hit) m.userData.zombie = this;
    G.scene.add(this.mesh);
    this.vel = new THREE.Vector3();
    this.knock = new THREE.Vector3();
    this.phase = Math.random() * 10;
    this.attackCd = 0.5;
    this.specialCd = 2 + Math.random() * 2;
    this.groanCd = 2 + Math.random() * 8;
    this.flash = 0;
    this.burn = 0;
    this.burnDps = 0;
    this.buff = 0;
    this.dead = false;
    this.deathT = 0;
    this.attackAnim = 0;
    this.leaping = 0;
    this.charge = 0;
    this.radius = def.radius;
    this.spawnT = 0.6; // вылезает из-под земли
    this.baseY = pos.y || 0;
    this.mesh.position.y = this.baseY - this.height * 0.8;
  }

  get pos() {
    return this.mesh.position;
  }

  damage(amount, G, opts = {}) {
    if (this.dead) return false;
    let dmg = amount;
    if (opts.fire && this.def.fireImmune) return false;
    if (this.def.meleeWeak && opts.weapon?.cat === 'melee') dmg *= this.def.meleeWeak;
    if (G.inGame) dmg *= mods.mul('damageDealt', { opts, zombie: this });
    if (opts.part === 'head')
      dmg *= (opts.headMult ?? 2) * (G.inGame ? mods.mul('headshotDamage', { opts }) : 1);
    else if (this.def.armor && !opts.explosive && !opts.fire) dmg *= this.def.armor;
    this.hp -= dmg;
    if (!opts.fire) this.flash = 0.1;
    if (opts.dir && !this.def.boss) {
      const k = (opts.knock ?? 0.5) / (this.def.id === 'brute' || this.def.id === 'butcher' ? 4 : 1);
      this.knock.x += opts.dir.x * k;
      this.knock.z += opts.dir.z * k;
    }
    if (!opts.fire && Math.random() < 0.25) audio.zombieHurt(this.pos, this.def.pitch);
    const killed = this.hp <= 0;
    if (G.inGame && dmg > 0)
      bus.emit(EVENTS.ZOMBIE_HIT, {
        zombie: this,
        damage: dmg,
        head: opts.part === 'head',
        killed,
        weapon: opts.weapon || null,
        fire: !!opts.fire,
        explosive: !!opts.explosive,
        turret: !!opts.turret,
      });
    if (killed) {
      this.die(G, opts);
      return true;
    }
    return false;
  }

  die(G, opts = {}) {
    this.dead = true;
    this.deathT = 0;
    this.burn = 0;
    audio.zombieDie(this.pos, this.def.pitch);
    G.effects.blood(_v.copy(this.pos).setY(this.pos.y + this.height * 0.6), null, this.def.boss ? 5 : 2);
    G.effects.bloodDecal(this.pos.x, this.pos.z, this.def.boss ? 3 : 1.2);
    this.fallDir = Math.random() < 0.5 ? 1 : -1;
    const ac = this.model.actions;
    if (ac?.death) {
      ac.walk?.fadeOut(0.15);
      ac.attack?.stop();
      ac.death.reset().fadeIn(0.15).play();
      this.animDeath = true;
    } else if (ac?.walk) ac.walk.paused = true;
    if (this.def.explode) {
      G.explode(
        this.pos.clone().setY(this.pos.y + 0.8),
        this.def.explode.radius,
        this.def.explode.dmg * G.diff.zDmg * 3,
        { source: 'zombie', playerDmg: this.def.explode.dmg * G.diff.zDmg, color: 0x99ff33 },
      );
      this.mesh.visible = false;
      this.deathT = 10;
    }
    if (this.def.aura) {
      G.effects.addCloud(this.pos, 2.5, 6, 0x44ff44);
      G.hazards.push({ pos: this.pos.clone(), radius: 2.5, dps: 6 * G.diff.zDmg, life: 6 });
    }
    for (const m of this.model.hit) m.userData.zombie = null;
    G.onZombieKilled(this, opts);
  }

  update(dt, G) {
    const p = this.pos;
    const def = this.def;
    this._dt = dt;
    const anim = this.model.parts;
    if (this.model.mixer) {
      const ac = this.model.actions;
      if (!this.dead && ac.walk)
        ac.walk.timeScale = Math.max(
          0.35,
          Math.min(2.2, this.vel.length() / Math.max(0.5, this.def.speed * 0.8)),
        );
      // LOD анимации: дальние зомби обновляют скелет реже (экономия процессора)
      this.animAcc = (this.animAcc || 0) + dt;
      const cam = G.camera.position;
      const d2 = (cam.x - p.x) ** 2 + (cam.z - p.z) ** 2;
      const step = d2 > 45 * 45 ? 1 / 10 : d2 > 22 * 22 ? 1 / 24 : 0;
      if (this.animAcc >= step || this.dead) {
        this.model.mixer.update(this.animAcc);
        this.animAcc = 0;
      }
    }
    if (this.model.proc && !this.dead)
      this.model.proc.update(dt, Math.max(0.3, Math.min(2.5, this.vel.length() / 1.7)));

    // мигание при попадании / горение
    if (this.flash > 0 || this.burn > 0 || this.tinted) {
      this.flash -= dt;
      const mode = this.flash > 0 ? 1 : this.burn > 0 && !this.dead ? 2 : 0;
      for (const m of this.model.mats) {
        if (!m.emissive) continue;
        if (!m.userData.be) m.userData.be = m.emissive.clone();
        if (mode === 1) m.emissive.setRGB(0.7, 0.05, 0.05);
        else if (mode === 2) m.emissive.setRGB(0.5 + Math.random() * 0.3, 0.18, 0.0);
        else m.emissive.copy(m.userData.be);
      }
      this.tinted = mode !== 0;
    }

    if (this.dead) {
      this.deathT += dt;
      const t = Math.min(1, this.deathT / 0.6);
      if (!this.animDeath) {
        this.model.body.rotation.x =
          ((-t * Math.PI) / 2) *
          this.fallDir *
          (def.id === 'crawler' || (this.model.custom && this.height < 1) ? 0 : 1);
        this.model.body.position.y = t * (this.model.custom ? 0.25 : 0.15);
      }
      if (this.deathT > 3) this.mesh.position.y -= dt * 0.6;
      return this.deathT < 5;
    }

    // появление из-под земли
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      p.y = this.baseY - this.height * 0.8 * Math.max(0, this.spawnT / 0.6);
      if (Math.random() < 0.3)
        G.effects.solid.emit(
          p.x + (Math.random() - 0.5),
          this.baseY + 0.1,
          p.z + (Math.random() - 0.5),
          (Math.random() - 0.5) * 2,
          2 + Math.random() * 2,
          (Math.random() - 0.5) * 2,
          0.6,
          0.08,
          0x3a2e22,
        );
      if (this.spawnT <= 0) p.y = this.baseY;
      return true;
    }

    // горение
    if (this.burn > 0) {
      this.burn -= dt;
      if (Math.random() < 0.6 * G.settings.particles)
        G.effects.fire(
          _v.set(
            p.x + (Math.random() - 0.5) * 0.5,
            p.y + this.height * (0.3 + Math.random() * 0.6),
            p.z + (Math.random() - 0.5) * 0.5,
          ),
          _d.set(0, 1.5, 0),
          0.18,
        );
      if (this.damage(this.burnDps * dt, G, { fire: true, weapon: G.lastFireWeapon })) return true;
    }
    if (this.buff > 0) this.buff -= dt;

    const pl = G.player.pos;
    const toP = _d.set(pl.x - p.x, 0, pl.z - p.z);
    const dist = toP.length();
    toP.normalize();
    let speed = this.speed * (this.buff > 0 ? 1.45 : 1) * (G.playerDead ? 0.4 : 1);

    // ---- особые способности ----
    this.specialCd -= dt;
    let moveDir = G.flowDir(p, toP, dist);
    let wantMove = dist > def.attackRange * 0.85;

    if (
      def.ranged &&
      !G.playerDead &&
      dist > def.ranged.min &&
      dist < def.ranged.max &&
      G.lineOfSight(p, pl)
    ) {
      wantMove = dist > def.ranged.max * 0.7;
      if (this.specialCd <= 0) {
        this.specialCd = def.ranged.cd * (0.8 + Math.random() * 0.4);
        this.attackAnim = 0.4;
        const from = p.clone().setY(p.y + this.height * 0.85);
        const target = pl.clone().setY(pl.y - 0.4);
        const flight = from.distanceTo(target) / def.ranged.speed;
        const vel = target.sub(from).divideScalar(flight);
        vel.y += 9.8 * flight * 0.5;
        G.spawnAcid(from, vel, def.ranged.dmg * G.diff.zDmg);
        audio.spit(p);
      }
    }
    if (def.leap) {
      if (this.leaping > 0) {
        this.leaping -= dt;
        p.addScaledVector(this.leapVel, dt);
        p.y = this.baseY + Math.max(0, Math.sin((1 - this.leaping / this.leapDur) * Math.PI) * 2.2);
        this.resolve(G);
        if (this.leaping <= 0) p.y = this.baseY;
        this.face(toP, dt, 12);
        if (dist < 1.6 && this.attackCd <= 0) {
          this.attackCd = 1;
          G.damagePlayer(this.dmg * 1.3, p);
        }
        this.attackCd -= dt;
        return true;
      } else if (
        !G.playerDead &&
        this.specialCd <= 0 &&
        dist > def.leap.min &&
        dist < def.leap.max &&
        G.lineOfSight(p, pl)
      ) {
        this.specialCd = def.leap.cd;
        this.leapDur = 0.7;
        this.leaping = this.leapDur;
        this.leapVel = toP.clone().multiplyScalar((dist / this.leapDur) * 0.95);
        audio.scream(p);
      }
    }
    if (def.scream && !G.playerDead && this.specialCd <= 0 && dist < 25) {
      this.specialCd = def.scream.cd;
      audio.scream(p);
      G.effects.addCloud(p, 1.2, 0.8, 0xff44ff);
      for (const z of G.zombies) if (!z.dead && z.pos.distanceTo(p) < def.scream.radius) z.buff = 5;
      G.hud.notify('Крикун ускорил зомби!', '#ff66ff');
      if (dist > 8) wantMove = true;
    }
    if (def.aura) {
      if (Math.random() < 0.35 * G.settings.particles)
        G.effects.glow.emit(
          p.x + (Math.random() - 0.5) * 3,
          0.2 + Math.random(),
          p.z + (Math.random() - 0.5) * 3,
          0,
          0.5,
          0,
          0.8,
          0.2,
          def.aura.color ?? 0x33ff55,
          -0.2,
          0.5,
        );
      if (def.fireImmune && Math.random() < 0.5 * G.settings.particles)
        G.effects.fire(
          _v.set(
            p.x + (Math.random() - 0.5) * 0.6,
            p.y + this.height * (0.2 + Math.random() * 0.7),
            p.z + (Math.random() - 0.5) * 0.6,
          ),
          _d2.set(0, 1.6, 0),
          0.2,
        );
      if (dist < def.aura.radius && !G.playerDead)
        G.damagePlayer(def.aura.dps * G.diff.zDmg * dt, null, true);
    }
    if (def.heal && this.specialCd <= 0) {
      this.specialCd = def.heal.cd;
      let n = 0;
      for (const z of G.zombies) {
        if (z.dead || z === this || z.hp >= z.maxHp || z.pos.distanceTo(p) > def.heal.radius) continue;
        z.hp = Math.min(z.maxHp, z.hp + z.maxHp * def.heal.amount);
        n++;
        G.effects.addCloud(z.pos, 0.6, 0.6, 0x33ffcc);
      }
      if (n) {
        G.effects.addCloud(p, 1.5, 1, 0x33ffcc);
        if (dist < 20) G.hud.notify(`Медсестра вылечила зомби: ${n}`, '#33ffcc');
      }
    }
    if (def.charge && !G.playerDead) {
      if (this.charge > 0) {
        this.charge -= dt;
        speed = this.speed * def.charge.mult;
        moveDir = this.chargeDir;
        wantMove = true;
        if (Math.random() < 0.4) G.effects.smoke(p.clone().setY(p.y + 0.2), 1);
        if (dist < 2.3 && this.attackCd <= 0) {
          this.attackCd = 1.2;
          G.damagePlayer(this.dmg * 1.2, p, false, def.knock * 1.3);
          G.shake(0.5);
          this.charge = 0;
        }
      } else if (
        this.specialCd <= 0 &&
        dist > def.charge.min &&
        dist < def.charge.max &&
        G.lineOfSight(p, pl)
      ) {
        this.specialCd = def.charge.cd;
        this.charge = def.charge.dur;
        this.chargeDir = toP.clone();
        audio.roar(p);
        G.hud.notify('МЯСНИК РАЗБЕГАЕТСЯ!', '#ff5533');
      }
    }
    // ---- Циклоп-Повелитель: ярость, кислотный залп, призыв орды ----
    if (def.overlord && !G.playerDead) {
      if (!this.enraged && this.hp < this.maxHp * 0.5) {
        this.enraged = true;
        this.speed *= 1.35;
        this.dmg *= 1.25;
        audio.roar(p);
        audio.roar(p);
        G.shake(1);
        G.effects.explosion(p.clone(), 7);
        G.hud.notify('ПОВЕЛИТЕЛЬ В ЯРОСТИ', '#d9b8ff');
        G.onBossEnrage?.(this);
      }
      const cdk = this.enraged ? 0.65 : 1;
      this.barrageCd -= dt;
      this.summonCd -= dt;
      if (this.barrageCd <= 0 && dist > 7 && dist < 45 && G.lineOfSight(p, pl)) {
        this.barrageCd = 6.5 * cdk;
        this.attackAnim = 0.6;
        const n = this.enraged ? 9 : 6;
        for (let i = 0; i < n; i++) {
          const from = p.clone().setY(p.y + this.height * 0.8);
          const target = pl.clone().setY(pl.y - 0.6);
          target.x += (Math.random() - 0.5) * 6;
          target.z += (Math.random() - 0.5) * 6;
          const flight = Math.max(0.5, from.distanceTo(target) / 16);
          const vel = target.sub(from).divideScalar(flight);
          vel.y += 9.8 * flight * 0.5;
          G.spawnAcid(from, vel, 14 * G.diff.zDmg);
        }
        audio.spit(p);
        audio.roar(p);
        G.hud.notify('ПОВЕЛИТЕЛЬ ИЗВЕРГАЕТ КИСЛОТУ!', '#9dff3a');
      }
      if (this.summonCd <= 0 && G.summonZombies) {
        this.summonCd = 18 * cdk;
        G.summonZombies(
          p,
          this.enraged
            ? ['runner', 'runner', 'brute', 'leaper', 'runner', 'butcher']
            : ['runner', 'walker', 'runner', 'brute'],
        );
        audio.scream(p);
        G.hud.notify('ПОВЕЛИТЕЛЬ ПРИЗЫВАЕТ ОРДУ!', '#ff9933');
      }
    }
    if (def.boss && !G.playerDead) {
      if (this.charge > 0) {
        this.charge -= dt;
        speed = this.speed * 4.2;
        moveDir = this.chargeDir;
        wantMove = true;
        if (Math.random() < 0.5) G.effects.smoke(p.clone().setY(p.y + 0.2), 1);
        if (dist < 2.5 && this.attackCd <= 0) {
          this.attackCd = 1.2;
          G.damagePlayer(this.dmg * 1.2, p, false, def.knock * 1.5);
          G.shake(0.6);
        }
      } else if (this.specialCd <= 0) {
        const slamR = def.overlord ? (this.enraged ? 11 : 9) : 7;
        if (dist < slamR) {
          // удар по земле (у Повелителя — ударная волна большего радиуса)
          this.specialCd = def.overlord ? (this.enraged ? 2.8 : 3.8) : 4.5;
          this.attackAnim = 0.8;
          setTimeout(() => {
            if (this.dead) return;
            G.effects.explosion(p.clone(), def.overlord ? 8 : 5);
            audio.explosion(p, def.overlord ? 1.1 : 0.7);
            G.shake(def.overlord ? 1 : 0.8);
            if (Math.hypot(G.player.pos.x - p.x, G.player.pos.z - p.z) < slamR && G.player.feet - p.y < 1.9)
              G.damagePlayer(this.dmg * 0.9, p, false, def.overlord ? 18 : 12);
          }, 450);
        } else if (dist < (def.overlord ? 40 : 30)) {
          this.specialCd = def.overlord ? 5 : 6;
          this.charge = 1.4;
          this.chargeDir = toP.clone();
          audio.roar(p);
          G.hud.notify(def.overlord ? 'ПОВЕЛИТЕЛЬ НЕСЁТСЯ НА ВАС!' : 'ТИТАН ДЕЛАЕТ РЫВОК!', '#ff3333');
        }
      }
    }

    // ---- движение ----
    if (wantMove && !G.playerDead) {
      this.vel.lerp(_v.copy(moveDir).multiplyScalar(speed), Math.min(1, dt * 6));
    } else this.vel.multiplyScalar(Math.max(0, 1 - dt * 8));
    // отталкивание от других зомби
    for (const o of G.zombies) {
      if (o === this || o.dead) continue;
      const dx = p.x - o.pos.x,
        dz = p.z - o.pos.z;
      const rr = this.radius + o.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2),
          push = ((rr - d) / d) * 0.5;
        p.x += dx * push;
        p.z += dz * push;
      }
    }
    p.addScaledVector(this.vel, dt);
    p.addScaledVector(this.knock, dt * 8);
    this.knock.multiplyScalar(Math.max(0, 1 - dt * 8));
    this.resolve(G);

    // повернуться к игроку / по направлению движения
    this.face(this.vel.lengthSq() > 0.3 ? _v.copy(this.vel).normalize() : toP, dt, 6);

    // ---- атака ----
    this.attackCd -= dt;
    if (
      dist < def.attackRange &&
      this.attackCd <= 0 &&
      !G.playerDead &&
      Math.abs(G.player.feet - p.y) < 2.0
    ) {
      this.attackCd = 1 / def.attackRate;
      this.attackAnim = 0.35;
      if (this.model.actions?.attack) this.model.actions.attack.reset().fadeIn(0.08).play();
      if (def.explode) {
        this.hp = 0;
        this.die(G, { self: true });
        return true;
      }
      if (def.dmg > 0) {
        G.damagePlayer(this.dmg, p, false, def.knock || 0);
        audio.zombieAttack(p);
        if (def.knock) G.shake(0.4);
      }
    }

    // ---- звуки ----
    this.groanCd -= dt;
    if (this.groanCd <= 0) {
      this.groanCd = 4 + Math.random() * 9;
      if (dist < 35) audio.groan(p, def.pitch, def.boss ? 2.5 : 1);
    }

    // ---- анимация ----
    const mv = this.vel.length();
    this.phase += dt * (2 + mv * 2.2);
    if (this.attackAnim > 0) this.attackAnim -= dt;
    if (!this.model.custom) this.animate(mv, dt);
    return true;
  }

  face(dir, dt, rate) {
    const target = Math.atan2(dir.x, dir.z);
    let diff = target - this.mesh.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.mesh.rotation.y += diff * Math.min(1, dt * rate);
  }

  animate(mv, dt) {
    const a = this.model.parts;
    const s = Math.sin(this.phase);
    const run = this.def.id === 'runner' || this.def.id === 'leaper' || this.charge > 0;
    const legAmp = Math.min(0.9, 0.25 + mv * 0.16);
    if (this.def.id === 'crawler') {
      if (a.armL) {
        a.armL.rotation.x = s * 0.6;
        a.armR.rotation.x = -s * 0.6;
      }
      if (a.legL) {
        a.legL.rotation.y = s * 0.2;
        a.legR.rotation.y = -s * 0.2;
      }
      if (a.head) a.head.rotation.y = Math.sin(this.phase * 0.5) * 0.3;
      return;
    }
    if (a.legL) {
      a.legL.rotation.x = s * legAmp;
      a.legR.rotation.x = -s * legAmp;
    }
    if (a.armL) {
      const atk = this.attackAnim > 0 ? Math.sin((this.attackAnim / 0.35) * Math.PI) * 1.2 : 0;
      if (run) {
        a.armL.rotation.x = -s * 0.9 - 0.3 - atk;
        a.armR.rotation.x = s * 0.9 - 0.3 - atk;
      } else {
        a.armL.rotation.x = -1.35 + Math.sin(this.phase * 0.5) * 0.12 + atk;
        a.armR.rotation.x = -1.4 + Math.cos(this.phase * 0.5) * 0.12 + atk;
      }
      a.armL.rotation.z = -0.1;
      a.armR.rotation.z = 0.1;
    }
    if (a.torso) {
      a.torso.rotation.z = Math.sin(this.phase * 0.5) * 0.08;
      a.torso.rotation.x = run ? 0.35 : 0.12;
    }
    if (a.head) {
      a.head.rotation.z = Math.sin(this.phase * 0.33) * 0.2;
      a.head.rotation.x = -0.1;
    }
    this.model.body.position.y = Math.abs(s) * 0.05;
  }

  resolve(G) {
    const p = this.pos;
    const r = this.radius;
    const terrain = G.world.terrain;
    let fl = 0;
    const fy = this.leaping > 0 ? this.baseY : p.y;
    for (const c of G.world.near(p.x, p.z)) {
      if (c.dead || c.step) continue;
      if (p.x + r < c.minX || p.x - r > c.maxX || p.z + r < c.minZ || p.z - r > c.maxZ) continue;
      // рельеф: на ступеньку/пандус зомби поднимается, выше — стена
      if (terrain && c.h <= fy + 0.62) {
        if (
          c.h > fl &&
          p.x > c.minX - r * 0.4 &&
          p.x < c.maxX + r * 0.4 &&
          p.z > c.minZ - r * 0.4 &&
          p.z < c.maxZ + r * 0.4
        )
          fl = c.h;
        continue;
      }
      if (p.y > c.h) continue;
      const ox1 = p.x + r - c.minX,
        ox2 = c.maxX - (p.x - r);
      const oz1 = p.z + r - c.minZ,
        oz2 = c.maxZ - (p.z - r);
      const mx = Math.min(ox1, ox2),
        mz = Math.min(oz1, oz2);
      if (mx < mz) p.x += ox1 < ox2 ? -ox1 : ox2;
      else p.z += oz1 < oz2 ? -oz1 : oz2;
    }
    const lim = HALF - r;
    p.x = Math.max(-lim, Math.min(lim, p.x));
    p.z = Math.max(-lim, Math.min(lim, p.z));
    if (terrain) {
      this.baseY = fl;
      if (this.leaping <= 0 && this.spawnT <= 0 && !this.dead) {
        // подъём — сразу (ступенька), спуск — плавно, как падение
        p.y = fl > p.y ? fl : Math.max(fl, p.y - 9 * (this._dt || 0.016));
      }
    }
  }

  dispose(G) {
    G.scene.remove(this.mesh);
    for (const m of this.model.mats) m.dispose();
  }
}

// выбор типа зомби для волны
export function pickZombieType(wave) {
  const pool = Object.values(ZOMBIE_TYPES).filter((t) => t.minWave <= wave && t.weight > 0);
  const total = pool.reduce(
    (s, t) => s + t.weight * (t.id === 'walker' ? Math.max(0.4, 1 - wave * 0.04) : 1),
    0,
  );
  let r = Math.random() * total;
  for (const t of pool) {
    r -= t.weight * (t.id === 'walker' ? Math.max(0.4, 1 - wave * 0.04) : 1);
    if (r <= 0) return t.id;
  }
  return 'walker';
}
