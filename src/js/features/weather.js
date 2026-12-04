// =============================================================================
// Погода
// -----------------------------------------------------------------------------
// Динамическая погода для ночного города: ясно, дождь, гроза, туман, снег.
// • Осадки — один буфер LineSegments/Points вокруг камеры (до 2400 частиц,
//   число зависит от настройки частиц), обновляется без выделения памяти.
// • Туман — изменяет дальность и цвет THREE.Fog ядра плавно.
// • Гроза — вспышки молний (подсветка луной и экраном) и синтезированный гром.
// • Погода меняется на каждой 3-й волне (режим «Авто») или фиксируется
//   в настройках. Режимы игры могут навязать свою погоду (Ночь орды — туман).
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { Rng } from './core/rng.js';
import { el } from './core/dom.js';
import { G } from './core/game-api.js';

export const WEATHER_TYPES = {
  clear: { name: 'Ясно', icon: 'star', rain: 0, snow: 0, fog: 1, tint: 0x161a21, lightning: 0, wind: 0.2 },
  rain: {
    name: 'Дождь',
    icon: 'cloud-rain',
    rain: 1,
    snow: 0,
    fog: 0.72,
    tint: 0x141920,
    lightning: 0,
    wind: 0.6,
  },
  storm: {
    name: 'Гроза',
    icon: 'zap',
    rain: 1.4,
    snow: 0,
    fog: 0.6,
    tint: 0x11151c,
    lightning: 1,
    wind: 1.3,
  },
  fog: { name: 'Туман', icon: 'eye', rain: 0, snow: 0, fog: 0.38, tint: 0x2a2f36, lightning: 0, wind: 0.1 },
  snow: {
    name: 'Снегопад',
    icon: 'star',
    rain: 0,
    snow: 1,
    fog: 0.62,
    tint: 0x232830,
    lightning: 0,
    wind: 0.35,
  },
};

export const WEATHER_ORDER = ['clear', 'rain', 'storm', 'fog', 'snow'];
const AUTO_WEIGHTS = [
  { id: 'clear', w: 40 },
  { id: 'rain', w: 25 },
  { id: 'storm', w: 12 },
  { id: 'fog', w: 15 },
  { id: 'snow', w: 8 },
];

/** Плавное приближение a к b. */
export function approach(a, b, rate, dt) {
  return a + (b - a) * (1 - Math.exp(-rate * dt));
}

/** Сколько частиц осадков при выбранном качестве частиц. */
export function dropCount(quality) {
  if (typeof quality === 'number') return Math.max(0, Math.min(2400, Math.round(1600 * quality)));
  return { off: 0, low: 600, medium: 1200, high: 1800, ultra: 2400 }[quality] ?? 1200;
}

export const weather = {
  type: 'clear',
  target: WEATHER_TYPES.clear,
  cur: { rain: 0, snow: 0, fog: 1, lightning: 0, wind: 0.2 },
  rainObj: null,
  snowObj: null,
  count: 0,
  flash: 0,
  nextBolt: 8,
  forced: null,
  overlayEl: null,
  _rng: new Rng((Date.now() >>> 0) ^ 0x5eed),
  _tint: new THREE.Color(0x161a21),
  _baseTint: new THREE.Color(0x161a21),
  _moonBase: null,

  setting() {
    return profile.data.settings.weather || 'auto';
  },

  set(type, instant = false) {
    if (!WEATHER_TYPES[type]) type = 'clear';
    this.type = type;
    this.target = WEATHER_TYPES[type];
    if (instant)
      Object.assign(this.cur, {
        rain: this.target.rain,
        snow: this.target.snow,
        fog: this.target.fog,
        wind: this.target.wind,
      });
    bus.emit('x:weather', { type, name: this.target.name });
  },

  rollAuto() {
    return this._rng.weighted(AUTO_WEIGHTS).id;
  },

  /** Создать буферы частиц (при первом входе в бой или смене качества). */
  build() {
    const g = G();
    if (!g?.scene) return;
    const n = dropCount(g.settings?.particles ?? 1);
    if (this.rainObj && this.count === n) return;
    this.dispose();
    this.count = n;
    if (!n) return;
    // дождь: отрезки
    const rp = new Float32Array(n * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const rm = new THREE.LineBasicMaterial({
      color: 0x9fb2c8,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.rainObj = new THREE.LineSegments(rg, rm);
    this.rainObj.frustumCulled = false;
    this.rainObj.renderOrder = 5;
    this.rainObj.userData.v = new Float32Array(n);
    // снег: точки
    const sp = new Float32Array(n * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const sm = new THREE.PointsMaterial({
      color: 0xeef3ff,
      size: 0.07,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.snowObj = new THREE.Points(sg, sm);
    this.snowObj.frustumCulled = false;
    this.snowObj.userData.ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.respawnDrop(i, true);
      this.respawnFlake(i, true);
      this.rainObj.userData.v[i] = 16 + Math.random() * 8;
      this.snowObj.userData.ph[i] = Math.random() * Math.PI * 2;
    }
    g.scene.add(this.rainObj, this.snowObj);
  },

  dispose() {
    const g = G();
    for (const o of [this.rainObj, this.snowObj]) {
      if (!o) continue;
      g?.scene?.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
    this.rainObj = this.snowObj = null;
  },

  camPos() {
    const g = G();
    return g?.camera ? g.camera.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  },

  respawnDrop(i, anyHeight = false) {
    const c = this._cp || (this._cp = new THREE.Vector3());
    const p = this.rainObj.geometry.attributes.position.array;
    const x = c.x + (Math.random() - 0.5) * 36;
    const z = c.z + (Math.random() - 0.5) * 36;
    const y = c.y + (anyHeight ? Math.random() * 24 - 4 : 14 + Math.random() * 8);
    const o = i * 6;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = x;
    p[o + 4] = y - 0.55;
    p[o + 5] = z;
  },

  respawnFlake(i, anyHeight = false) {
    const c = this._cp || (this._cp = new THREE.Vector3());
    const p = this.snowObj.geometry.attributes.position.array;
    const o = i * 3;
    p[o] = c.x + (Math.random() - 0.5) * 32;
    p[o + 1] = c.y + (anyHeight ? Math.random() * 18 - 4 : 10 + Math.random() * 6);
    p[o + 2] = c.z + (Math.random() - 0.5) * 32;
  },

  updateRain(dt) {
    const o = this.rainObj;
    if (!o) return;
    const amt = this.cur.rain;
    o.visible = amt > 0.02;
    if (!o.visible) return;
    const active = Math.floor(this.count * Math.min(1, amt));
    o.geometry.setDrawRange(0, active * 2);
    o.material.opacity = 0.18 + Math.min(1, amt) * 0.22;
    const p = o.geometry.attributes.position.array;
    const v = o.userData.v;
    const c = this._cp;
    const wind = this.cur.wind;
    for (let i = 0; i < active; i++) {
      const k = i * 6;
      const dy = v[i] * dt;
      const dx = wind * 3 * dt;
      p[k] += dx;
      p[k + 1] -= dy;
      p[k + 3] = p[k] - wind * 0.12;
      p[k + 4] = p[k + 1] - 0.55;
      p[k + 5] = p[k + 2];
      if (p[k + 1] < c.y - 6 || Math.abs(p[k] - c.x) > 20 || Math.abs(p[k + 2] - c.z) > 20)
        this.respawnDrop(i);
    }
    o.geometry.attributes.position.needsUpdate = true;
  },

  updateSnow(dt, t) {
    const o = this.snowObj;
    if (!o) return;
    const amt = this.cur.snow;
    o.visible = amt > 0.02;
    if (!o.visible) return;
    const active = Math.floor(this.count * Math.min(1, amt));
    o.geometry.setDrawRange(0, active);
    const p = o.geometry.attributes.position.array;
    const ph = o.userData.ph;
    const c = this._cp;
    const wind = this.cur.wind;
    for (let i = 0; i < active; i++) {
      const k = i * 3;
      p[k] += (Math.sin(t * 0.9 + ph[i]) * 0.5 + wind) * dt;
      p[k + 1] -= (1.1 + (i % 7) * 0.08) * dt;
      p[k + 2] += Math.cos(t * 0.7 + ph[i]) * 0.4 * dt;
      if (p[k + 1] < c.y - 5 || Math.abs(p[k] - c.x) > 18 || Math.abs(p[k + 2] - c.z) > 18)
        this.respawnFlake(i);
    }
    o.geometry.attributes.position.needsUpdate = true;
  },

  updateFog(dt) {
    const g = G();
    const fog = g?.scene?.fog;
    if (!fog) return;
    const base = g.settings?.viewDist || 160;
    fog.far = base * this.cur.fog + this.flash * 40;
    fog.near = Math.min(10, fog.far * 0.08);
    this._tint.setHex(this.target.tint);
    fog.color.lerp(this._tint, 1 - Math.exp(-0.8 * dt));
    if (this.flash > 0) fog.color.lerp(new THREE.Color(0x8ea0c0), this.flash * 0.5);
  },

  bolt() {
    this.flash = 1;
    this.nextBolt = 6 + this._rng.float() * 14;
    const ov = this.ensureOverlay();
    if (ov) {
      ov.classList.remove('flash');
      void ov.offsetWidth;
      ov.classList.add('flash');
    }
    const delay = 300 + this._rng.float() * 2200; // гром после молнии: «расстояние»
    setTimeout(() => this.thunder(1 - delay / 3000), delay);
    bus.emit('x:lightning', {});
  },

  /** Синтезированный гром: низкочастотный шум с затуханием. */
  thunder(power = 0.8) {
    const a = G()?.audio;
    const ctx = a?.ctx;
    if (!ctx || !a.ready) return;
    try {
      const len = 3.2;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate;
        const env = Math.exp(-t * 1.4) * (t < 0.05 ? t / 0.05 : 1) * (0.6 + 0.4 * Math.sin(t * 9) ** 2);
        last = last * 0.985 + (Math.random() * 2 - 1) * 0.15;
        d[i] = last * env;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 220;
      const gain = ctx.createGain();
      gain.gain.value = 1.8 * Math.max(0.2, power);
      src
        .connect(lp)
        .connect(gain)
        .connect(a.sfx || a.master || ctx.destination);
      src.start();
    } catch (e) {
      /* звук не критичен */
    }
  },

  ensureOverlay() {
    if (typeof document === 'undefined') return null;
    if (this.overlayEl && document.body.contains(this.overlayEl)) return this.overlayEl;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return null;
    this.overlayEl = el('div', { class: 'fx-lightning' });
    hudEl.appendChild(this.overlayEl);
    return this.overlayEl;
  },

  updateLightning(dt) {
    const g = G();
    const moon = g?.world?.moonLight;
    if (moon && this._moonBase === null) this._moonBase = moon.intensity;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3.2);
    if (moon && this._moonBase !== null) moon.intensity = this._moonBase * (1 + this.flash * 5);
    if (this.cur.lightning > 0.5) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) this.bolt();
    }
  },

  tick(dt) {
    const g = G();
    if (!g?.scene) return;
    if (!this.rainObj && this.count === 0) this.build();
    this._cp = this.camPos();
    const t = performance.now() / 1000;
    const tg = this.target;
    this.cur.rain = approach(this.cur.rain, tg.rain, 0.5, dt);
    this.cur.snow = approach(this.cur.snow, tg.snow, 0.5, dt);
    this.cur.fog = approach(this.cur.fog, tg.fog, 0.4, dt);
    this.cur.wind = approach(this.cur.wind, tg.wind, 0.5, dt);
    this.cur.lightning = tg.lightning;
    this.updateRain(dt);
    this.updateSnow(dt, t);
    this.updateFog(dt);
    this.updateLightning(dt);
  },

  /** Выбор погоды на старте забега / волны. */
  choose(wave = 1) {
    if (this.forced) return this.set(this.forced);
    const s = this.setting();
    if (s === 'auto') {
      if (wave <= 1) return this.set(this._rng.bool(0.6) ? 'clear' : this.rollAuto());
      return this.set(this.rollAuto());
    }
    this.set(s);
  },

  reset() {
    const g = G();
    this.flash = 0;
    if (g?.world?.moonLight && this._moonBase !== null) g.world.moonLight.intensity = this._moonBase;
    this._moonBase = null;
    if (g?.scene?.fog) {
      g.scene.fog.far = g.settings?.viewDist || 160;
      g.scene.fog.color.copy(this._baseTint);
    }
  },

  init() {
    const o = { owner: 'weather' };
    bus.on(
      EVENTS.GAME_START,
      (e) => {
        this.reset();
        this.dispose();
        this.count = 0;
        const mode = window.ZS?.modes?.active;
        this.forced = mode?.rules?.weather || null;
        this.choose(1);
        Object.assign(this.cur, { rain: this.target.rain, snow: this.target.snow, fog: this.target.fog });
      },
      { owner: 'weather', prio: -50 },
    );
    bus.on(
      EVENTS.WAVE_START,
      (e) => {
        if (e.n > 1 && e.n % 3 === 1) this.choose(e.n);
      },
      o,
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing' || e.state === 'paused') {
          if (e.state === 'playing') this.tick(e.dt);
        }
      },
      o,
    );
    bus.on(
      EVENTS.MENU,
      () => {
        this.reset();
        this.dispose();
        this.count = 0;
        this.set('clear', true);
      },
      o,
    );
    bus.on(
      EVENTS.SETTINGS,
      (e) => {
        if (e.key === 'particles') {
          this.dispose();
          this.count = 0;
        }
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.weather = weather;
}
