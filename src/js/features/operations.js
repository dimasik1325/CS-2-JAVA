// =============================================================================
// Сюжетные операции (кампания)
// -----------------------------------------------------------------------------
// Операция запускается из панели «Операции»: выбирается сложность, ядро
// начинает обычный забег, а эта система поверх него ведёт последовательность
// задач, ставит на карте зоны и ящики, показывает брифинг и трекер задач.
// Выполнение последней задачи завершает забег с победой, начисляет награды и
// звёзды. Гибель — провал (можно повторить с экрана итогов).
// =============================================================================

import * as THREE from 'three';
import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon, esc, fmt, fmtTime, toast } from './core/dom.js';
import { G, floorAt, center, notify, worldToScreen } from './core/game-api.js';
import { progression } from './progression.js';
import { streaks } from './streaks.js';
import { modes } from './modes.js';
import {
  OPERATIONS,
  OP_MAP,
  starsFor,
  starMet,
  starText,
  opReward,
  killMatches,
} from './data/operations-data.js';

const TAG = 'op:';
const ZONE_COLOR = 0xc6f432;
const CACHE_COLOR = 0xffc94a;
const EXTRACT_COLOR = 0x67c6ff;

/** Состояние одной задачи. */
function makeObjective(def) {
  return { def, progress: 0, goal: goalOf(def), done: false, started: false, data: {} };
}

/** Целевое значение задачи (чистая функция). */
export function goalOf(def) {
  switch (def.type) {
    case 'survive':
    case 'flawless':
      return def.waves || 1;
    case 'kill':
    case 'collect':
    case 'streak':
      return def.count || 1;
    case 'defend':
    case 'extract':
      return def.time || 60;
    default:
      return 1;
  }
}

/** Текст прогресса задачи. */
export function progressLabel(o) {
  const d = o.def;
  if (d.type === 'defend' || d.type === 'extract') return `${Math.floor(o.progress)} / ${o.goal} с`;
  if (d.type === 'boss' || d.type === 'airdrop') return o.done ? 'готово' : '—';
  return `${Math.floor(o.progress)} / ${o.goal}`;
}

export const operations = {
  /** Операция, ожидающая старта забега: { id, diff }. */
  pending: null,
  /** Текущая операция в забеге. */
  active: null,
  objectives: [],
  index: 0,
  time: 0,
  damage: 0,
  medkits: 0,
  diff: 'normal',
  result: null,
  prevMode: null,
  // 3D-объекты
  zone: null,
  caches: [],
  // DOM
  trackerEl: null,
  briefEl: null,
  markerEl: null,
  _flawlessDamage: 0,

  state() {
    return profile.data.operations;
  },

  stars(id) {
    return this.state()[id]?.stars || 0;
  },

  totalStars() {
    return OPERATIONS.reduce((s, o) => s + this.stars(o.id), 0);
  },

  completedCount() {
    return OPERATIONS.filter((o) => this.state()[o.id]?.done).length;
  },

  /** Правила текущей операции (для магазина ядра). */
  activeRules() {
    return this.active?.rules || null;
  },

  shopAllowed() {
    return !this.active?.rules?.noShop;
  },

  /** Запуск операции из меню. */
  launch(id, diff = 'normal') {
    const op = OP_MAP[id];
    const g = G();
    if (!op || !g?.startGame) return false;
    this.pending = { id, diff };
    g.startGame(diff);
    return true;
  },

  // ------------------------------------------------------------------ старт
  onGameStartEarly(e) {
    if (!this.pending) {
      this.active = null;
      return;
    }
    const op = OP_MAP[this.pending.id];
    if (!op) {
      this.pending = null;
      return;
    }
    // операция всегда идёт по правилам «Выживания» + свои правила
    this.prevMode = modes.current;
    modes.current = 'survival';
    e.mode = 'survival';
    e.op = op.id;
    this.active = op;
    this.diff = e.diffKey || this.pending.diff;
    this.pending = null;
  },

  onGameStart() {
    const op = this.active;
    if (!op) return;
    const g = G();
    this.objectives = op.objectives.map(makeObjective);
    this.index = 0;
    this.time = 0;
    this.damage = 0;
    this.medkits = 0;
    this.result = null;
    this._flawlessDamage = 0;
    mods.removePrefix(TAG);
    for (const [ch, v] of Object.entries(op.mods || {})) mods.set(ch, `${TAG}${ch}`, v);
    if (g) {
      if (op.startWave > 1) g.wave = op.startWave - 1;
      const r = op.rules || {};
      if (r.onlyCats && g.setLoadout && typeof window !== 'undefined') {
        const map = window.WEAPON_MAP || {};
        const keep = (window.save?.loadout || []).filter((id) => id && r.onlyCats.includes(map[id]?.cat));
        if (!keep.some((id) => map[id]?.cat === 'pistol')) keep.push('glock');
        if (!keep.some((id) => map[id]?.cat === 'melee')) keep.unshift('knife');
        g.setLoadout(keep);
      }
    }
    const st = this.state();
    st[op.id] = st[op.id] || { stars: 0, done: false, bestTime: 0, attempts: 0 };
    st[op.id].attempts++;
    // бюджет операции выдаётся один раз (кошелёк в игре общий и постоянный)
    if (op.startMoney && !st[op.id].budget && typeof window !== 'undefined' && window.save) {
      st[op.id].budget = true;
      window.save.money += op.startMoney;
      notify(`Бюджет операции: +$${fmt(op.startMoney)}`, '#ffc94a');
    }
    profile.save();
    if (typeof document !== 'undefined') document.body.dataset.op = op.id;
    this.showBrief(op);
    this.startObjective();
    this.renderTracker();
    bus.emit('x:opStart', { id: op.id, diff: this.diff });
  },

  // ---------------------------------------------------------------- задачи
  current() {
    return this.objectives[this.index] || null;
  },

  startObjective() {
    const o = this.current();
    if (!o || o.started) return;
    o.started = true;
    const d = o.def;
    if (d.type === 'defend' || d.type === 'extract') {
      const p = this.pickPoint(d.dist || [15, 35]);
      if (p) this.spawnZone(p, d.radius || 7, d.type === 'extract' ? EXTRACT_COLOR : ZONE_COLOR);
      center(d.type === 'extract' ? 'ТОЧКА ЭВАКУАЦИИ' : 'УДЕРЖИВАЙТЕ ЗОНУ', d.text);
    } else if (d.type === 'collect') {
      this.spawnCaches(o.goal, d.dist || [20, 60]);
      center('ПОИСК', d.text);
    } else if (d.type === 'airdrop') {
      const ad = typeof window !== 'undefined' ? window.ZS?.airdrop : null;
      const g = G();
      if (ad && g) setTimeout(() => G()?.inGame && ad.spawn(g.wave || 1), 1500);
    } else if (d.type === 'flawless') {
      this._flawlessDamage = 0;
      o.data.waveStarted = false;
    } else if (d.type === 'streak') {
      o.progress = Math.min(o.goal, streaks.count || 0);
    } else notify(`Задача: ${d.text}`);
  },

  advance(o) {
    if (o.done) return;
    o.done = true;
    o.progress = o.goal;
    const d = o.def;
    if (d.type === 'defend') profile.data.career.zonesDefended = (profile.data.career.zonesDefended || 0) + 1;
    this.removeZone();
    this.removeCaches();
    bus.emit('x:opObjective', { id: this.active?.id, index: this.index, type: d.type });
    this.index++;
    if (this.index >= this.objectives.length) {
      this.complete();
      return;
    }
    const next = this.current();
    notify(`Задача выполнена · далее: ${next.def.text}`, '#c6f432');
    this.startObjective();
    this.renderTracker();
  },

  bump(o, n = 1) {
    if (o.done) return;
    o.progress = Math.min(o.goal, o.progress + n);
    if (o.progress >= o.goal) this.advance(o);
    else this.renderTracker();
  },

  onKill(e) {
    const o = this.current();
    if (!o || !this.active) return;
    const d = o.def;
    if (d.type === 'kill' && killMatches(d, e)) this.bump(o, 1);
    else if (d.type === 'boss') {
      const ok = d.boss === 'overlord' ? e.overlord : e.boss && !e.overlord;
      if (ok) this.advance(o);
    }
  },

  onWaveStart() {
    const o = this.current();
    if (o?.def.type === 'flawless') {
      o.data.waveStarted = true;
      this._flawlessDamage = 0;
    }
  },

  onWaveEnd() {
    const o = this.current();
    if (!o || !this.active) return;
    if (o.def.type === 'survive') this.bump(o, 1);
    else if (o.def.type === 'flawless' && o.data.waveStarted) {
      if (this._flawlessDamage < 0.5) this.bump(o, 1);
      else notify('Получен урон — попробуйте следующую волну', '#ff6a5c');
      o.data.waveStarted = false;
    }
  },

  onDamaged(e) {
    if (!this.active) return;
    this.damage += e.amount || 0;
    this._flawlessDamage += e.amount || 0;
  },

  tick(dt) {
    if (!this.active || this.result) return;
    this.time += dt;
    const o = this.current();
    if (!o) return;
    const g = G();
    const pl = g?.player;
    const d = o.def;
    if ((d.type === 'defend' || d.type === 'extract') && this.zone && pl) {
      const inside = this.insideZone(pl);
      this.zone.inside = inside;
      if (inside) {
        o.progress = Math.min(o.goal, o.progress + dt);
        if (o.progress >= o.goal) this.advance(o);
      }
      this.animateZone(dt, inside);
      this._trT = (this._trT || 0) + dt;
      if (this._trT > 0.25) {
        this._trT = 0;
        this.renderTracker();
      }
    } else if (d.type === 'collect' && pl) {
      this.animateCaches(dt);
      for (const c of this.caches) {
        if (c.taken) continue;
        const dx = c.mesh.position.x - pl.pos.x;
        const dz = c.mesh.position.z - pl.pos.z;
        if (
          dx * dx + dz * dz < 2.2 * 2.2 &&
          Math.abs(c.mesh.position.y - (pl.feet ?? pl.pos.y - 1.7)) < 2.5
        ) {
          c.taken = true;
          g.scene?.remove(c.mesh);
          g.audio?.pickup?.('ammo');
          profile.data.career.cachesFound = (profile.data.career.cachesFound || 0) + 1;
          notify(`Ящик найден (${o.progress + 1}/${o.goal})`, '#ffc94a');
          bus.emit(EVENTS.PICKUP, { kind: 'cache' });
          this.bump(o, 1);
          break;
        }
      }
    } else if (d.type === 'streak') {
      const c = Math.min(o.goal, streaks.count || 0);
      if (c !== o.progress) {
        o.progress = Math.max(o.progress, c);
        if (o.progress >= o.goal) this.advance(o);
        else this.renderTracker();
      }
    }
    this.updateMarker();
  },

  // ----------------------------------------------------------- завершение
  complete() {
    const op = this.active;
    if (!op || this.result) return;
    const res = { done: true, time: this.time, damage: this.damage, diff: this.diff, medkits: this.medkits };
    const stars = starsFor(op, res);
    const st = this.state();
    const rec = st[op.id] || (st[op.id] = { stars: 0, done: false, bestTime: 0, attempts: 1 });
    const first = !rec.done;
    const reward = opReward(op, stars, rec.stars, first);
    rec.done = true;
    rec.stars = Math.max(rec.stars, stars);
    rec.bestTime = rec.bestTime ? Math.min(rec.bestTime, Math.round(this.time)) : Math.round(this.time);
    profile.data.credits += reward.credits;
    if (first) profile.data.career.opsCompleted = (profile.data.career.opsCompleted || 0) + 1;
    profile.save(0);
    progression.grant(reward.xp, `Операция «${op.name}»`);
    this.result = { ...res, stars, reward, first, starsMet: op.stars.map((s) => starMet(s, res)) };
    this.removeZone();
    this.removeCaches();
    this.renderTracker();
    toast({
      kind: 'gold',
      icon: 'trophy',
      title: `Операция «${op.name}» выполнена`,
      text: `${'★'.repeat(stars)}${'☆'.repeat(1 + op.stars.length - stars)} · +${fmt(reward.xp)} XP · +${fmt(reward.credits)} кредитов`,
      time: 6500,
    });
    bus.emit('x:opComplete', { id: op.id, stars, first, time: this.time });
    const g = G();
    setTimeout(() => g?.endRun?.(op.final ? op.finalText || 'ГОРОД СПАСЁН' : 'ОПЕРАЦИЯ ВЫПОЛНЕНА'), 1500);
  },

  onGameOver(e) {
    const op = this.active;
    if (!op) return;
    e.extra = e.extra || [];
    e.extra.push({ label: 'Операция', value: `${op.num}. ${op.name}` });
    if (this.result) {
      e.extra.push({ label: 'Итог', value: `Выполнена · ${'★'.repeat(this.result.stars)}`, accent: true });
      e.extra.push({ label: 'Время операции', value: fmtTime(this.result.time) });
      e.extra.push({
        label: 'Награда',
        value: `+${fmt(this.result.reward.xp)} XP · +${fmt(this.result.reward.credits)} кр.`,
      });
    } else {
      const done = this.objectives.filter((o) => o.done).length;
      e.extra.push({ label: 'Итог', value: `Провал · задач ${done}/${this.objectives.length}` });
      bus.emit('x:opFail', { id: op.id, index: this.index });
    }
    // «Повторить» на экране итогов перезапустит ту же операцию
    this.pending = { id: op.id, diff: this.diff };
    this.cleanup(false);
  },

  cleanup(clearPending = true) {
    this.removeZone();
    this.removeCaches();
    this.active = null;
    this.objectives = [];
    mods.removePrefix(TAG);
    if (clearPending) this.pending = null;
    if (this.prevMode && modes.current === 'survival') modes.current = this.prevMode;
    this.prevMode = null;
    if (typeof document !== 'undefined') {
      delete document.body.dataset.op;
      this.trackerEl?.classList.add('hidden');
      this.markerEl?.classList.add('hidden');
      this.briefEl?.classList.remove('show');
    }
  },

  // ----------------------------------------------------------- мир: точки
  /** Случайная точка на карте на расстоянии [min, max] от игрока. */
  pickPoint([min, max]) {
    const g = G();
    const pl = g?.player;
    if (!pl) return null;
    const pts = g.world?.spawnPoints || [];
    const ok = [];
    for (const p of pts) {
      const d = Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z);
      if (d >= min && d <= max) ok.push(p);
    }
    let p = ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
    if (!p) {
      // запасной вариант — по направлению взгляда
      const a = Math.random() * Math.PI * 2;
      const r = (min + max) / 2;
      p = { x: pl.pos.x + Math.cos(a) * r, z: pl.pos.z + Math.sin(a) * r };
    }
    return new THREE.Vector3(p.x, floorAt(p.x, p.z), p.z);
  },

  insideZone(pl) {
    const z = this.zone;
    const dx = pl.pos.x - z.pos.x;
    const dz = pl.pos.z - z.pos.z;
    const feet = pl.feet ?? pl.pos.y - 1.7;
    return dx * dx + dz * dz <= z.radius * z.radius && Math.abs(feet - z.pos.y) < 3;
  },

  spawnZone(pos, radius, color) {
    const g = G();
    if (!g?.scene) return;
    this.removeZone();
    const grp = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.25, radius, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    grp.add(ring);
    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.05;
    grp.add(fill);
    const wallMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 2.2, 48, 1, true), wallMat);
    wall.position.y = 1.1;
    grp.add(wall);
    const beamMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.4, 40, 12, 1, true), beamMat);
    beam.position.y = 20;
    grp.add(beam);
    grp.position.copy(pos);
    g.scene.add(grp);
    this.zone = { mesh: grp, pos: pos.clone(), radius, ring, wall, fill, t: 0, inside: false, color };
  },

  animateZone(dt, inside) {
    const z = this.zone;
    if (!z) return;
    z.t += dt;
    const k = 0.5 + Math.sin(z.t * 3) * 0.5;
    z.wall.material.opacity = inside ? 0.18 + k * 0.08 : 0.08 + k * 0.06;
    z.fill.material.opacity = inside ? 0.14 : 0.06;
    z.ring.material.opacity = inside ? 1 : 0.6 + k * 0.3;
  },

  removeZone() {
    const g = G();
    if (!this.zone) return;
    g?.scene?.remove(this.zone.mesh);
    this.zone.mesh.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    this.zone = null;
  },

  buildCacheMesh() {
    const grp = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.55, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x4d5a2c, roughness: 0.7, metalness: 0.2 }),
    );
    box.position.y = 0.28;
    box.castShadow = true;
    grp.add(box);
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.08, 0.64),
      new THREE.MeshStandardMaterial({ color: 0x39431f, roughness: 0.6, metalness: 0.3 }),
    );
    lid.position.y = 0.59;
    grp.add(lid);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.1, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xffc94a, emissive: CACHE_COLOR, emissiveIntensity: 0.9 }),
    );
    stripe.position.y = 0.32;
    grp.add(stripe);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.25, 18, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: CACHE_COLOR,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    beam.position.y = 9;
    grp.add(beam);
    return grp;
  },

  spawnCaches(n, dist) {
    const g = G();
    if (!g?.scene) return;
    this.removeCaches();
    const used = [];
    for (let i = 0; i < n; i++) {
      let p = null;
      for (let k = 0; k < 12; k++) {
        const q = this.pickPoint(dist);
        if (q && used.every((u) => u.distanceTo(q) > 10)) {
          p = q;
          break;
        }
        p = q;
      }
      if (!p) continue;
      used.push(p);
      const mesh = this.buildCacheMesh();
      mesh.position.copy(p);
      mesh.rotation.y = Math.random() * Math.PI;
      g.scene.add(mesh);
      this.caches.push({ mesh, taken: false, t: Math.random() * 6 });
    }
  },

  animateCaches(dt) {
    for (const c of this.caches) {
      if (c.taken) continue;
      c.t += dt;
      c.mesh.children[3].material.opacity = 0.2 + (Math.sin(c.t * 2.5) * 0.5 + 0.5) * 0.25;
    }
  },

  removeCaches() {
    const g = G();
    for (const c of this.caches) {
      g?.scene?.remove(c.mesh);
      c.mesh.traverse((o) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
    }
    this.caches = [];
  },

  /** Ближайшая цель текущей задачи (для экранной метки). */
  targetPos() {
    const o = this.current();
    if (!o) return null;
    if (this.zone) return this.zone.pos;
    const g = G();
    const pl = g?.player;
    if (o.def.type === 'collect' && pl) {
      let best = null;
      let bd = Infinity;
      for (const c of this.caches) {
        if (c.taken) continue;
        const d = c.mesh.position.distanceToSquared(pl.pos);
        if (d < bd) {
          bd = d;
          best = c.mesh.position;
        }
      }
      return best;
    }
    return null;
  },

  // ------------------------------------------------------------------- HUD
  ensureEls() {
    if (typeof document === 'undefined') return false;
    const hud = document.getElementById('hud');
    if (!hud) return false;
    if (!this.trackerEl || !hud.contains(this.trackerEl)) {
      this.trackerEl = el('div', { class: 'fx-op-tracker hidden' });
      hud.appendChild(this.trackerEl);
    }
    if (!this.briefEl || !hud.contains(this.briefEl)) {
      this.briefEl = el('div', { class: 'fx-op-brief' });
      hud.appendChild(this.briefEl);
    }
    if (!this.markerEl || !hud.contains(this.markerEl)) {
      this.markerEl = el('div', { class: 'fx-marker op hidden' });
      this.markerEl.innerHTML = `${icon('map-pin')}<b></b>`;
      hud.appendChild(this.markerEl);
    }
    return true;
  },

  renderTracker() {
    if (!this.ensureEls()) return;
    const op = this.active;
    this.trackerEl.classList.toggle('hidden', !op);
    if (!op) return;
    const rows = this.objectives
      .map((o, i) => {
        const cls = o.done ? 'done' : i === this.index ? 'cur' : 'next';
        const pct = o.goal ? Math.min(100, (o.progress / o.goal) * 100) : 0;
        const warn = i === this.index && this.zone && !this.zone.inside ? '<em>Вернитесь в зону</em>' : '';
        return `<div class="fx-op-obj ${cls}">
          <i class="fx-op-chk">${o.done ? icon('check') : i + 1}</i>
          <div><span>${esc(o.def.text)}</span>${i === this.index ? `<div class="fx-op-bar"><i style="width:${pct.toFixed(1)}%"></i></div><small>${progressLabel(o)}</small>${warn}` : ''}</div>
        </div>`;
      })
      .join('');
    this.trackerEl.innerHTML = `<div class="fx-op-head">${icon(op.icon)}<span><small>Операция ${op.num}</small><b>${esc(op.name)}</b></span><time>${fmtTime(this.time)}</time></div>${rows}`;
  },

  showBrief(op) {
    if (!this.ensureEls()) return;
    this.briefEl.innerHTML = `
      <small>Операция ${op.num} · брифинг</small>
      <h3>${esc(op.name)}</h3>
      <p>${esc(op.brief[0])}</p>
      <ul>${op.objectives.map((o) => `<li>${icon('chevron-right')}${esc(o.text)}</li>`).join('')}</ul>`;
    this.briefEl.classList.remove('show');
    void this.briefEl.offsetWidth;
    this.briefEl.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => this.briefEl?.classList.remove('show'), 8000);
  },

  updateMarker() {
    if (!this.markerEl) return;
    const p = this.targetPos();
    const g = G();
    if (!p || !g?.camera || !g.player) {
      this.markerEl.classList.add('hidden');
      return;
    }
    const v = p.clone();
    v.y += 2;
    const dist = Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z);
    if (this.zone && this.zone.inside) {
      this.markerEl.classList.add('hidden');
      return;
    }
    const s = worldToScreen(v);
    let x;
    let y;
    if (s) {
      x = s.x;
      y = s.y;
    } else {
      // цель позади — прижимаем к нижнему краю
      const q = v.clone().project(g.camera);
      x = innerWidth - (q.x * 0.5 + 0.5) * innerWidth;
      y = innerHeight - 60;
    }
    x = Math.max(40, Math.min(innerWidth - 40, x));
    y = Math.max(60, Math.min(innerHeight - 60, y));
    this.markerEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    this.markerEl.querySelector('b').textContent = `${Math.round(dist)} м`;
    this.markerEl.classList.remove('hidden');
  },

  init() {
    const o = { owner: 'operations' };
    bus.on(EVENTS.GAME_START, (e) => this.onGameStartEarly(e), { owner: 'operations', prio: 2000 });
    bus.on(EVENTS.GAME_START, () => this.onGameStart(), { owner: 'operations', prio: -200 });
    bus.on(EVENTS.KILL, (e) => this.onKill(e), { owner: 'operations', prio: -30 });
    bus.on(EVENTS.WAVE_START, () => this.onWaveStart(), o);
    bus.on(EVENTS.WAVE_END, () => this.onWaveEnd(), o);
    bus.on(EVENTS.PLAYER_DAMAGED, (e) => this.onDamaged(e), o);
    bus.on(
      EVENTS.MEDKIT,
      () => {
        if (this.active) this.medkits++;
      },
      o,
    );
    bus.on(
      'x:airdrop',
      () => {
        const c = this.current();
        if (c?.def.type === 'airdrop') this.advance(c);
      },
      o,
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
        else if (this.markerEl && e.state !== 'playing') this.markerEl.classList.add('hidden');
      },
      o,
    );
    bus.on(EVENTS.GAME_OVER, (e) => this.onGameOver(e), { owner: 'operations', prio: 10 });
    bus.on(EVENTS.MENU, () => this.cleanup(true), o);
  },
};

export { starText };

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.operations = operations;
}
