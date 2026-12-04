// =============================================================================
// Грузы с воздуха (airdrop)
// -----------------------------------------------------------------------------
// Каждые N волн (5 по умолчанию, 4 с навыком «Линия снабжения») в начале
// передышки над картой появляется ящик на парашюте. Он медленно опускается
// рядом с игроком, над ним горит сигнальный дым. Подойдите и удерживайте E
// (на телефоне — достаточно подойти), чтобы вскрыть груз.
// Содержимое случайно, но взвешено: чем дальше волна, тем лучше добыча.
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { Rng } from './core/rng.js';
import { el, icon } from './core/dom.js';
import { profile } from './core/store.js';
import {
  G,
  addMoney,
  notify,
  center,
  floorAt,
  playerPos,
  saveData,
  effects,
  isMobile,
} from './core/game-api.js';

/** Таблица добычи. w — вес, minWave — с какой волны доступно. */
export const LOOT_TABLE = [
  { id: 'cash', w: 30, name: 'Пачка наличных', icon: 'coins', minWave: 0 },
  { id: 'ammo', w: 26, name: 'Ящик боеприпасов', icon: 'layers', minWave: 0 },
  { id: 'armor', w: 18, name: 'Бронежилет', icon: 'shield', minWave: 0 },
  { id: 'meds', w: 16, name: 'Медицинский набор', icon: 'plus', minWave: 0 },
  { id: 'grenades', w: 14, name: 'Связка гранат', icon: 'bomb', minWave: 0 },
  { id: 'turret', w: 8, name: 'Автотурель', icon: 'crosshair', minWave: 5 },
  { id: 'mines', w: 9, name: 'Противопехотные мины', icon: 'circle-dot', minWave: 5 },
  { id: 'credits', w: 6, name: 'Кредиты штаба', icon: 'star', minWave: 10 },
  { id: 'xpboost', w: 5, name: 'Разведданные (+50% опыта на волну)', icon: 'zap', minWave: 10 },
  { id: 'damage', w: 5, name: 'Боевой стимулятор (+25% урона на волну)', icon: 'flame', minWave: 10 },
];

/** Выбрать N предметов добычи для волны (чистая функция для тестов). */
export function rollLoot(wave, rng, n = 3) {
  const pool = LOOT_TABLE.filter((l) => wave >= l.minWave).map((l) => ({ ...l }));
  const out = [];
  for (let i = 0; i < n && pool.length; i++) {
    const pick = rng.weighted(pool);
    out.push(pick.id);
    // повторов одного предмета не больше двух
    if (out.filter((x) => x === pick.id).length >= 2) pool.splice(pool.indexOf(pick), 1);
  }
  return out;
}

/** Количество для предмета на волне. */
export function lootAmount(id, wave) {
  switch (id) {
    case 'cash':
      return 400 + wave * 60;
    case 'ammo':
      return 0.6;
    case 'armor':
      return 100;
    case 'meds':
      return wave >= 15 ? 2 : 1;
    case 'grenades':
      return wave >= 15 ? 3 : 2;
    case 'turret':
      return 1;
    case 'mines':
      return 3;
    case 'credits':
      return 100 + wave * 5;
    default:
      return 1;
  }
}

const OPEN_TIME = 1.4;
const OPEN_RANGE = 2.4;
const FALL_SPEED = 3.2;

export const airdrop = {
  crate: null,
  every: 5,
  _rng: new Rng(Date.now() >>> 0),
  _openT: 0,
  _keyE: false,
  _promptEl: null,
  _markerEl: null,

  buildMesh() {
    const grp = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a5a2e, roughness: 0.85, metalness: 0.05 });
    const band = new THREE.MeshStandardMaterial({ color: 0x1d2226, roughness: 0.5, metalness: 0.6 });
    const lamp = new THREE.MeshStandardMaterial({
      color: 0xc6f432,
      emissive: 0xc6f432,
      emissiveIntensity: 2.2,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.9), wood);
    box.position.y = 0.4;
    box.castShadow = true;
    grp.add(box);
    for (const x of [-0.45, 0.45]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.94), band);
      b.position.set(x, 0.4, 0);
      grp.add(b);
    }
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lamp);
    light.position.set(0, 0.86, 0);
    grp.add(light);
    // парашют
    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(1.8, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
      new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9, side: THREE.DoubleSide }),
    );
    canopy.position.y = 4.2;
    chute.add(canopy);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x888888 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.85, 0),
        new THREE.Vector3(Math.cos(a) * 1.5, 4.25, Math.sin(a) * 1.5),
      ]);
      chute.add(new THREE.Line(geo, lineMat));
    }
    grp.add(chute);
    const pl = new THREE.PointLight(0xc6f432, 2.5, 9, 2);
    pl.position.y = 1.2;
    grp.add(pl);
    grp.userData = { chute, light: pl };
    return grp;
  },

  /** Найти точку посадки: в 6–12 м от игрока, на полу. */
  pickLanding() {
    const p = playerPos();
    const g = G();
    if (!p) return null;
    for (let i = 0; i < 24; i++) {
      const a = this._rng.float() * Math.PI * 2;
      const r = 6 + this._rng.float() * 6;
      const x = p.x + Math.cos(a) * r;
      const z = p.z + Math.sin(a) * r;
      const y = floorAt(x, z);
      if (Math.abs(y - (p.y - (g?.player?.eye || 1.7))) > 2.5) continue;
      if (g?.isBlocked && g.isBlocked(x, y + 0.5, z)) continue;
      return new THREE.Vector3(x, y, z);
    }
    const y = floorAt(p.x, p.z);
    return new THREE.Vector3(p.x + 3, y, p.z + 3);
  },

  spawn(wave) {
    const g = G();
    if (!g?.scene) return;
    this.remove();
    const land = this.pickLanding();
    if (!land) return;
    const mesh = this.buildMesh();
    mesh.position.set(land.x, land.y + 40, land.z);
    g.scene.add(mesh);
    this.crate = { mesh, land, wave, landed: false, smokeT: 0, life: 120 };
    this._openT = 0;
    center('ГРУЗ С ВОЗДУХА', 'Ищите зелёный сигнальный дым');
    bus.emit('x:airdropSpawn', { wave, pos: land });
  },

  remove() {
    const g = G();
    if (this.crate && g?.scene) {
      g.scene.remove(this.crate.mesh);
      this.crate.mesh.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material && !Array.isArray(o.material)) o.material.dispose?.();
      });
    }
    this.crate = null;
    this._openT = 0;
    this.updatePrompt(null);
    this.updateMarker(null);
  },

  open() {
    const c = this.crate;
    if (!c) return;
    const g = G();
    const items = rollLoot(c.wave, this._rng, c.wave >= 15 ? 4 : 3);
    const got = [];
    for (const id of items) got.push(this.give(id, c.wave));
    effects()?.smoke?.(c.land.clone().setY(c.land.y + 0.6), 6);
    this.remove();
    this.showLoot(got);
    bus.emit('x:airdrop', { wave: c.wave, items });
    if (g?.audio?.pickup) g.audio.pickup('money');
  },

  give(id, wave) {
    const def = LOOT_TABLE.find((l) => l.id === id);
    const n = lootAmount(id, wave);
    const g = G();
    const s = saveData();
    switch (id) {
      case 'cash':
        addMoney(n);
        return { def, text: `+$${n}` };
      case 'ammo': {
        const map = (typeof window !== 'undefined' && window.WEAPON_MAP) || {};
        for (const [wid, st] of Object.entries(g?.W?.inv || {})) {
          const w = map[wid];
          if (w && w.cat !== 'melee' && st)
            st.reserve = Math.min(w.reserve, st.reserve + Math.ceil(w.reserve * n));
        }
        return { def, text: '+60% патронов' };
      }
      case 'armor':
        if (g?.player) g.player.armor = Math.min(100, (g.player.armor || 0) + n);
        return { def, text: `+${n} брони` };
      case 'meds':
        if (s?.supplies) s.supplies.medkits = (s.supplies.medkits || 0) + n;
        return { def, text: `+${n} аптеч.` };
      case 'grenades':
        if (s?.supplies) s.supplies.grenades = Math.min(8, (s.supplies.grenades || 0) + n);
        return { def, text: `+${n} гран.` };
      case 'turret':
        bus.emit('x:grantDeployable', { kind: 'turret', n });
        return { def, text: 'Турель (клавиша Z)' };
      case 'mines':
        bus.emit('x:grantDeployable', { kind: 'mine', n });
        return { def, text: `${n} мины (клавиша X)` };
      case 'credits':
        profile.data.credits += n;
        profile.save();
        return { def, text: `+${n} кредитов` };
      case 'xpboost':
        bus.emit('x:buff', { id: 'xpboost', channel: 'xpGain', value: 1.5, waves: 1, name: 'Разведданные' });
        return { def, text: '+50% опыта до конца волны' };
      case 'damage':
        bus.emit('x:buff', { id: 'stim', channel: 'damageDealt', value: 1.25, waves: 1, name: 'Стимулятор' });
        return { def, text: '+25% урона до конца волны' };
      default:
        return { def, text: '' };
    }
  },

  showLoot(got) {
    if (typeof document === 'undefined') return;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return;
    const box = el('div', { class: 'fx-loot' });
    box.innerHTML =
      `<div class="fx-loot-head">${icon('backpack')}<b>Груз вскрыт</b></div>` +
      got
        .map(
          (g, i) =>
            `<div class="fx-loot-item" style="--d:${i * 0.12}s">${icon(g.def?.icon || 'star')}<span>${g.def?.name || ''}</span><b>${g.text}</b></div>`,
        )
        .join('');
    hudEl.appendChild(box);
    requestAnimationFrame(() => box.classList.add('show'));
    setTimeout(() => {
      box.classList.remove('show');
      setTimeout(() => box.remove(), 500);
    }, 4200);
  },

  updatePrompt(progress) {
    if (typeof document === 'undefined') return;
    if (progress === null) {
      this._promptEl?.classList.add('hidden');
      return;
    }
    if (!this._promptEl || !document.body.contains(this._promptEl)) {
      this._promptEl = el('div', { class: 'fx-hold hidden' });
      this._promptEl.innerHTML = `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" class="bg"/><circle cx="20" cy="20" r="17" class="fg"/></svg><span></span>`;
      document.getElementById('hud')?.appendChild(this._promptEl);
    }
    this._promptEl.classList.remove('hidden');
    this._promptEl.querySelector('span').innerHTML = isMobile()
      ? 'Вскрытие груза…'
      : 'Удерживайте <kbd>E</kbd> — вскрыть груз';
    const c = 2 * Math.PI * 17;
    const fg = this._promptEl.querySelector('.fg');
    fg.style.strokeDasharray = c;
    fg.style.strokeDashoffset = c * (1 - progress);
  },

  /** Экранная метка-стрелка к грузу. */
  updateMarker(dist) {
    if (typeof document === 'undefined') return;
    if (dist === null || !this.crate) {
      this._markerEl?.classList.add('hidden');
      return;
    }
    const g = G();
    if (!g?.camera) return;
    if (!this._markerEl || !document.body.contains(this._markerEl)) {
      this._markerEl = el('div', { class: 'fx-marker hidden' });
      this._markerEl.innerHTML = `${icon('backpack')}<b></b>`;
      document.getElementById('hud')?.appendChild(this._markerEl);
    }
    const v = this.crate.mesh.position.clone();
    v.y += 1.4;
    v.project(g.camera);
    const behind = v.z > 1;
    let x = (v.x * 0.5 + 0.5) * innerWidth;
    let y = (-v.y * 0.5 + 0.5) * innerHeight;
    if (behind) {
      x = innerWidth - x;
      y = innerHeight - 40;
    }
    x = Math.max(40, Math.min(innerWidth - 40, x));
    y = Math.max(60, Math.min(innerHeight - 60, y));
    this._markerEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    this._markerEl.querySelector('b').textContent = `${Math.round(dist)} м`;
    this._markerEl.classList.remove('hidden');
  },

  tick(dt) {
    const c = this.crate;
    if (!c) return;
    const g = G();
    const m = c.mesh;
    c.life -= dt;
    if (c.life <= 0) {
      notify('Груз потерян', '#ff6b6b');
      this.remove();
      return;
    }
    if (!c.landed) {
      m.position.y -= FALL_SPEED * dt;
      m.rotation.y += dt * 0.4;
      m.userData.chute.rotation.z = Math.sin(performance.now() / 700) * 0.06;
      if (m.position.y <= c.land.y) {
        m.position.y = c.land.y;
        c.landed = true;
        m.userData.chute.visible = false;
        effects()?.smoke?.(c.land.clone().setY(c.land.y + 0.3), 4);
      }
    }
    // сигнальный дым
    c.smokeT -= dt;
    if (c.smokeT <= 0 && c.landed) {
      c.smokeT = 0.25;
      const fx = effects();
      if (fx?.glow?.emit) {
        fx.glow.emit(
          m.position.x,
          m.position.y + 0.9,
          m.position.z,
          (Math.random() - 0.5) * 0.6,
          2.2 + Math.random(),
          (Math.random() - 0.5) * 0.6,
          2.8,
          0.9,
          0x7cff3a,
          -0.4,
          0.4,
        );
      } else fx?.smoke?.(m.position.clone().setY(m.position.y + 1), 1);
    }
    m.userData.light.intensity = 2 + Math.sin(performance.now() / 180) * 0.8;

    const p = playerPos();
    if (!p || g?.playerDead) return;
    const d = Math.hypot(p.x - m.position.x, p.z - m.position.z);
    this.updateMarker(d);
    if (!c.landed || d > OPEN_RANGE) {
      if (this._openT > 0) this._openT = Math.max(0, this._openT - dt * 2);
      this.updatePrompt(null);
      return;
    }
    const holding = isMobile() || this._keyE;
    if (holding) this._openT += dt;
    else this._openT = Math.max(0, this._openT - dt);
    this.updatePrompt(this._openT / OPEN_TIME);
    if (this._openT >= OPEN_TIME) this.open();
  },

  init() {
    const o = { owner: 'airdrop' };
    bus.on(EVENTS.GAME_START, () => this.remove(), o);
    bus.on(EVENTS.MENU, () => this.remove(), o);
    bus.on(EVENTS.GAME_OVER, () => this.remove(), o);
    bus.on(
      EVENTS.WAVE_END,
      (e) => {
        const every = (typeof window !== 'undefined' && window.ZS?.perks?.flags?.airdropEvery) || this.every;
        if (e.n > 0 && e.n % every === 0) setTimeout(() => G()?.inGame && this.spawn(e.n), 2500);
      },
      o,
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
        else if (this.crate) this.updateMarker(null);
      },
      o,
    );
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyE') this._keyE = true;
      });
      window.addEventListener('keyup', (e) => {
        if (e.code === 'KeyE') this._keyE = false;
      });
      window.addEventListener('blur', () => {
        this._keyE = false;
      });
    }
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.airdrop = airdrop;
}
