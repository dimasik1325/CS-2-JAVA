// =============================================================================
// Развёртываемое снаряжение: автотурели и мины
// -----------------------------------------------------------------------------
// • Автотурель (Z): ставится перед игроком, 45 секунд ведёт огонь по
//   ближайшим зомби в радиусе 18 м. Убийства турели засчитываются игроку
//   (событие KILL с флагом turret) и идут в статистику «Убийства турелью».
// • Мина (X): кладётся под ноги, взводится за 1 с и взрывается, когда рядом
//   проходит зомби. Одновременно можно держать до 6 мин.
// Снаряжение выдаётся грузами с воздуха, сериями убийств и навыками.
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { el, icon } from './core/dom.js';
import {
  G,
  inCombat,
  floorAt,
  playerPos,
  playerForward,
  nearestZombie,
  notify,
  explode,
  effects,
} from './core/game-api.js';

export const TURRET = { life: 45, range: 18, rate: 0.16, damage: 22, headChance: 0.18, turn: 7 };
export const MINE = { arm: 1, radius: 2.2, blast: 5.5, damage: 420, max: 6 };

/** Угол поворота от текущего к целевому (с переходом через ±π). */
export function turnTowards(cur, target, maxStep) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}

const TURRET_WEAPON = { id: 'turret', name: 'Автотурель', cat: 'turret' };
const MINE_WEAPON = { id: 'mine', name: 'Мина', cat: 'explosive' };

export const deployables = {
  stock: { turret: 0, mine: 0 },
  turrets: [],
  mines: [],
  hudEl: null,
  _mats: null,

  mats() {
    if (this._mats) return this._mats;
    this._mats = {
      body: new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.45, metalness: 0.75 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.6, metalness: 0.5 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xc6f432, emissive: 0xc6f432, emissiveIntensity: 1.6 }),
      red: new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 2 }),
      flash: new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    };
    return this._mats;
  },

  grant(kind, n = 1) {
    if (!(kind in this.stock)) return;
    this.stock[kind] += n;
    this.renderHud();
    notify(kind === 'turret' ? `+${n} автотурель [Z]` : `+${n} мин [X]`, '#c6f432');
  },

  // ----------------------------- Турель ------------------------------
  buildTurret() {
    const m = this.mats();
    const root = new THREE.Group();
    const legGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6);
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(legGeo, m.dark);
      const a = (i / 3) * Math.PI * 2;
      leg.position.set(Math.cos(a) * 0.22, 0.32, Math.sin(a) * 0.22);
      leg.rotation.z = Math.cos(a) * 0.45;
      leg.rotation.x = -Math.sin(a) * 0.45;
      root.add(leg);
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.14, 12), m.body);
    base.position.y = 0.68;
    root.add(base);
    const head = new THREE.Group();
    head.position.y = 0.82;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.42), m.body);
    housing.castShadow = true;
    head.add(housing);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.6, 8), m.dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.46);
    head.add(barrel);
    const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.2), m.dark);
    ammo.position.set(0.24, -0.02, 0.02);
    head.add(ammo);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), m.accent);
    eye.position.set(0, 0.07, -0.22);
    head.add(eye);
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 7), m.flash);
    flash.rotation.x = -Math.PI / 2;
    flash.position.set(0, 0.02, -0.86);
    flash.visible = false;
    head.add(flash);
    root.add(head);
    const light = new THREE.PointLight(0xffc27a, 0, 6, 2);
    light.position.set(0, 0.85, -0.9);
    root.add(light);
    return { root, head, flash, eye, light };
  },

  placeTurret() {
    const g = G();
    const p = playerPos();
    if (!g?.scene || !p) return false;
    if (this.stock.turret <= 0) {
      notify('Нет автотурелей', '#ff6b6b');
      return false;
    }
    const f = playerForward();
    const x = p.x + f.x * 1.6;
    const z = p.z + f.z * 1.6;
    const y = floorAt(x, z);
    const parts = this.buildTurret();
    parts.root.position.set(x, y, z);
    parts.root.rotation.y = g.player.yaw;
    g.scene.add(parts.root);
    this.turrets.push({
      ...parts,
      life: TURRET.life,
      cd: 0.5,
      yaw: g.player.yaw,
      target: null,
      kills: 0,
      flashT: 0,
    });
    this.stock.turret--;
    this.renderHud();
    notify('Автотурель развёрнута', '#c6f432');
    bus.emit('x:deploy', { kind: 'turret' });
    return true;
  },

  updateTurret(t, dt) {
    t.life -= dt;
    t.cd -= dt;
    t.flashT -= dt;
    t.flash.visible = t.flashT > 0;
    t.light.intensity = t.flashT > 0 ? 3 : 0;
    t.eye.material = t.life < 8 && Math.sin(t.life * 12) > 0 ? this.mats().red : this.mats().accent;
    const pos = t.root.position;
    if (
      !t.target ||
      t.target.dead ||
      Math.hypot(t.target.pos.x - pos.x, t.target.pos.z - pos.z) > TURRET.range
    ) {
      t.target = nearestZombie(pos, TURRET.range);
    }
    if (!t.target) return;
    const tz = t.target;
    const want = Math.atan2(-(tz.pos.x - pos.x), -(tz.pos.z - pos.z));
    t.yaw = turnTowards(t.yaw, want, TURRET.turn * dt);
    t.head.rotation.y = t.yaw - t.root.rotation.y;
    let aimErr = want - t.yaw;
    while (aimErr > Math.PI) aimErr -= Math.PI * 2;
    while (aimErr < -Math.PI) aimErr += Math.PI * 2;
    if (Math.abs(aimErr) > 0.15 || t.cd > 0) return;
    t.cd = TURRET.rate;
    t.flashT = 0.05;
    const g = G();
    const head = Math.random() < TURRET.headChance;
    const muzzle = new THREE.Vector3(0, 0.84, -0.9)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw)
      .add(pos);
    const hitPos = tz.pos.clone();
    hitPos.y += (tz.height || 1.8) * (head ? 0.9 : 0.6);
    effects()?.tracer?.(muzzle, hitPos);
    if (g?.audio?.shot && Math.random() < 0.5) {
      try {
        g.audio.shot({ d: 0.09, f: 2600, p: 180, v: 0.55, rev: 0.25 }, muzzle);
      } catch (e) {
        /* звук не критичен */
      }
    }
    const dir = new THREE.Vector3(tz.pos.x - pos.x, 0, tz.pos.z - pos.z).normalize();
    const killed = tz.damage(TURRET.damage, g, {
      part: head ? 'head' : 'body',
      weapon: TURRET_WEAPON,
      dir,
      knock: 0.3,
      turret: true,
    });
    effects()?.blood?.(hitPos, null, 0.5);
    if (killed) t.kills++;
  },

  removeTurret(t) {
    const g = G();
    g?.scene?.remove(t.root);
    effects()?.smoke?.(t.root.position.clone().setY(t.root.position.y + 0.6), 3);
  },

  // ----------------------------- Мины ------------------------------
  buildMine() {
    const m = this.mats();
    const root = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 14), m.body);
    disc.position.y = 0.035;
    root.add(disc);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), m.dark);
    cap.position.y = 0.09;
    root.add(cap);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), m.red);
    led.position.set(0.12, 0.08, 0);
    root.add(led);
    return { root, led };
  },

  placeMine() {
    const g = G();
    const p = playerPos();
    if (!g?.scene || !p) return false;
    if (this.stock.mine <= 0) {
      notify('Нет мин', '#ff6b6b');
      return false;
    }
    if (this.mines.length >= MINE.max) {
      notify(`Не более ${MINE.max} мин одновременно`, '#ffcc33');
      return false;
    }
    const y = floorAt(p.x, p.z);
    const parts = this.buildMine();
    parts.root.position.set(p.x, y, p.z);
    g.scene.add(parts.root);
    this.mines.push({ ...parts, arm: MINE.arm, t: 0 });
    this.stock.mine--;
    this.renderHud();
    bus.emit('x:mine', { pos: parts.root.position });
    return true;
  },

  updateMine(m, dt) {
    m.t += dt;
    if (m.arm > 0) {
      m.arm -= dt;
      m.led.visible = Math.sin(m.t * 20) > 0;
      return false;
    }
    m.led.visible = Math.sin(m.t * 5) > 0.3;
    const z = nearestZombie(m.root.position, MINE.radius);
    if (!z) return false;
    const pos = m.root.position.clone();
    pos.y += 0.3;
    explode(pos, MINE.blast, MINE.damage, { weapon: MINE_WEAPON, playerDmg: 30 });
    return true;
  },

  clear() {
    for (const t of this.turrets) this.removeTurret(t);
    for (const m of this.mines) G()?.scene?.remove(m.root);
    this.turrets = [];
    this.mines = [];
  },

  tick(dt) {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      this.updateTurret(t, dt);
      if (t.life <= 0) {
        this.removeTurret(t);
        this.turrets.splice(i, 1);
        if (t.kills) notify(`Турель отключена · убийств: ${t.kills}`, '#9aa4ad');
      }
    }
    for (let i = this.mines.length - 1; i >= 0; i--) {
      if (this.updateMine(this.mines[i], dt)) {
        G()?.scene?.remove(this.mines[i].root);
        this.mines.splice(i, 1);
      }
    }
  },

  // ----------------------------- HUD ------------------------------
  renderHud() {
    if (typeof document === 'undefined') return;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return;
    if (!this.hudEl || !hudEl.contains(this.hudEl)) {
      this.hudEl = el('div', { class: 'fx-deploy' });
      const br = document.querySelector('.hud-br') || hudEl;
      br.appendChild(this.hudEl);
    }
    const any = this.stock.turret || this.stock.mine;
    this.hudEl.classList.toggle('hidden', !any);
    this.hudEl.innerHTML =
      `<button class="fx-deploy-slot ${this.stock.turret ? '' : 'empty'}" data-deploy="turret">${icon('crosshair')}<b>${this.stock.turret}</b><kbd>Z</kbd></button>` +
      `<button class="fx-deploy-slot ${this.stock.mine ? '' : 'empty'}" data-deploy="mine">${icon('circle-dot')}<b>${this.stock.mine}</b><kbd>X</kbd></button>`;
  },

  init() {
    const o = { owner: 'deployables' };
    bus.on('x:grantDeployable', (e) => this.grant(e.kind, e.n || 1), o);
    bus.on(
      EVENTS.GAME_START,
      () => {
        this.clear();
        this.stock = { turret: 0, mine: 0 };
        this.renderHud();
      },
      o,
    );
    bus.on(EVENTS.MENU, () => this.clear(), o);
    bus.on(EVENTS.GAME_OVER, () => this.clear(), o);
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing' && (this.turrets.length || this.mines.length)) this.tick(e.dt);
      },
      o,
    );
    bus.on(
      'x:action',
      (e) => {
        if (!inCombat()) return;
        if (e.id === 'deployTurret') this.placeTurret();
        if (e.id === 'deployMine') this.placeMine();
      },
      o,
    );
    if (typeof document !== 'undefined') {
      document.addEventListener('click', (e) => {
        const b = e.target.closest?.('[data-deploy]');
        if (!b || !inCombat()) return;
        if (b.dataset.deploy === 'turret') this.placeTurret();
        else this.placeMine();
      });
    }
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.deployables = deployables;
}
