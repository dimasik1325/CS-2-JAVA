// =============================================================================
// Всплывающие цифры урона
// -----------------------------------------------------------------------------
// Над поражённым зомби всплывает число нанесённого урона: белое — по телу,
// жёлтое — в голову, оранжевое — огонь/взрыв, крупное красное — убийство.
// Урон по одной цели за короткое время суммируется (дробовик, пулемёт),
// чтобы экран не заполнялся десятками цифр. Пул из 40 DOM-элементов,
// позиционирование через transform — без перерисовок макета.
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { G } from './core/game-api.js';

const POOL = 40;
const LIFE = 0.9;
const MERGE = 0.12;

/** Стиль числа (чистая функция). */
export function numberStyle(e) {
  if (e.killed) return 'kill';
  if (e.fire) return 'fire';
  if (e.explosive) return 'blast';
  if (e.head) return 'head';
  return 'body';
}

/** Форматирование урона. */
export function formatDamage(v) {
  if (v >= 10000) return `${(v / 1000).toFixed(0)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.max(1, Math.round(v)));
}

export const damageNumbers = {
  pool: [],
  live: [],
  layer: null,
  byZombie: new Map(),
  _v: new THREE.Vector3(),

  enabled() {
    return profile.data.settings.damageNumbers !== false;
  },

  ensure() {
    if (typeof document === 'undefined') return false;
    if (this.layer && document.body.contains(this.layer)) return true;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return false;
    this.layer = document.createElement('div');
    this.layer.className = 'fx-dmg-layer';
    hudEl.appendChild(this.layer);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const n = document.createElement('div');
      n.className = 'fx-dmg';
      n.style.display = 'none';
      this.layer.appendChild(n);
      this.pool.push(n);
    }
    this.live = [];
    return true;
  },

  spawn(e) {
    if (!this.enabled() || !this.ensure()) return;
    const z = e.zombie;
    if (!z?.pos) return;
    const style = numberStyle(e);
    // объединение с недавним числом той же цели
    const prev = this.byZombie.get(z.id);
    if (prev && prev.t < MERGE && prev.style !== 'kill') {
      prev.value += e.damage || 0;
      prev.t = 0;
      if (style === 'kill' || style === 'head') prev.style = style;
      prev.node.textContent = formatDamage(prev.value);
      prev.node.className = `fx-dmg ${prev.style}`;
      return;
    }
    const node = this.pool.find((n) => n.style.display === 'none') || this.live.shift()?.node;
    if (!node) return;
    const item = {
      node,
      zid: z.id,
      x: z.pos.x + (Math.random() - 0.5) * 0.4,
      y: z.pos.y + (z.height || 1.8) * (e.head ? 1.02 : 0.75),
      z: z.pos.z + (Math.random() - 0.5) * 0.4,
      vx: (Math.random() - 0.5) * 30,
      t: 0,
      value: e.damage || 0,
      style,
    };
    node.textContent = formatDamage(item.value);
    node.className = `fx-dmg ${style}`;
    node.style.display = '';
    this.live.push(item);
    this.byZombie.set(z.id, item);
  },

  tick(dt) {
    if (!this.live.length) return;
    const cam = G()?.camera;
    if (!cam) return;
    const W = innerWidth;
    const H = innerHeight;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const it = this.live[i];
      it.t += dt;
      const life = it.style === 'kill' ? LIFE * 1.3 : LIFE;
      if (it.t >= life) {
        it.node.style.display = 'none';
        this.live.splice(i, 1);
        if (this.byZombie.get(it.zid) === it) this.byZombie.delete(it.zid);
        continue;
      }
      const v = this._v.set(it.x, it.y + it.t * 0.9, it.z).project(cam);
      if (v.z > 1) {
        it.node.style.opacity = '0';
        continue;
      }
      const k = it.t / life;
      const sx = (v.x * 0.5 + 0.5) * W + it.vx * k;
      const sy = (-v.y * 0.5 + 0.5) * H;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12) * 0.4);
      it.node.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      it.node.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    }
  },

  clear() {
    for (const it of this.live) it.node.style.display = 'none';
    this.live = [];
    this.byZombie.clear();
  },

  init() {
    const o = { owner: 'damageNumbers', prio: -5 };
    bus.on(
      EVENTS.ZOMBIE_HIT,
      (e) => {
        if (G()?.inGame) this.spawn(e);
      },
      o,
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
      },
      o,
    );
    bus.on(EVENTS.GAME_START, () => this.clear(), o);
    bus.on(EVENTS.MENU, () => this.clear(), o);
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.damageNumbers = damageNumbers;
}
