// =============================================================================
// Фоторежим
// -----------------------------------------------------------------------------
// Доступен с экрана паузы (кнопка «Фоторежим» или F8). Игра остаётся на паузе,
// интерфейс скрывается, камера отвязывается от игрока:
//   мышь (зажатая ЛКМ) — вращение вокруг точки, колесо — расстояние,
//   WASD / QE — перемещение точки, Shift — быстрее, F — поле зрения,
//   H — скрыть панель, Space / кнопка — снимок, Esc — выход.
// Снимок делается в обработчике x:frame (сразу после рендера кадра, пока
// буфер холста ещё не очищен), фильтр накладывается через canvas 2D.
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon, esc, toast } from './core/dom.js';
import { G } from './core/game-api.js';

export const FILTERS = [
  { id: 'none', name: 'Без фильтра', css: 'none' },
  { id: 'noir', name: 'Нуар', css: 'grayscale(1) contrast(1.35) brightness(0.9)' },
  { id: 'sepia', name: 'Архив', css: 'sepia(0.85) contrast(1.1) brightness(0.95)' },
  { id: 'vivid', name: 'Сочный', css: 'saturate(1.6) contrast(1.15)' },
  { id: 'cold', name: 'Холод', css: 'saturate(0.8) hue-rotate(-12deg) brightness(1.05) contrast(1.1)' },
  { id: 'warm', name: 'Закат', css: 'sepia(0.3) saturate(1.4) hue-rotate(-8deg) brightness(1.05)' },
  { id: 'toxic', name: 'Токсин', css: 'hue-rotate(60deg) saturate(1.3) contrast(1.1)' },
  {
    id: 'night',
    name: 'Ночное видение',
    css: 'grayscale(1) sepia(1) hue-rotate(60deg) saturate(3) brightness(1.2) contrast(1.2)',
  },
];

const _v = new THREE.Vector3();
const _off = new THREE.Vector3();

export const photo = {
  active: false,
  filter: 'none',
  vignette: false,
  grid: false,
  hideGun: true,
  ui: null,
  target: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.15,
  dist: 4,
  fov: 60,
  saved: null,
  keys: new Set(),
  drag: null,
  captureReq: false,
  panelHidden: false,

  available() {
    const g = G();
    return !!(g && g.inGame && g.state === 'paused' && !g.playerDead && g.camera);
  },

  enter() {
    if (this.active || !this.available()) return false;
    const g = G();
    const cam = g.camera;
    this.saved = {
      pos: cam.position.clone(),
      quat: cam.quaternion.clone(),
      fov: cam.fov,
      gun: g.viewHolder?.visible ?? true,
    };
    const pl = g.player;
    this.target.set(pl.pos.x, (pl.feet ?? pl.pos.y - 1.7) + 1.3, pl.pos.z);
    this.yaw = (pl.yaw || 0) + Math.PI;
    this.pitch = -0.12;
    this.dist = 3.5;
    this.fov = cam.fov;
    this.active = true;
    this.panelHidden = false;
    if (typeof window !== 'undefined') window.ui?.showBase?.(null);
    document.body.classList.add('fx-photo');
    this.buildUi();
    this.applyFilter();
    this.applyGun();
    this.updateCamera();
    bus.emit('x:photoMode', { on: true });
    return true;
  },

  exit() {
    if (!this.active) return;
    const g = G();
    this.active = false;
    this.keys.clear();
    this.drag = null;
    if (g?.camera && this.saved) {
      g.camera.position.copy(this.saved.pos);
      g.camera.quaternion.copy(this.saved.quat);
      g.camera.fov = this.saved.fov;
      g.camera.updateProjectionMatrix();
      if (g.viewHolder) g.viewHolder.visible = this.saved.gun;
    }
    document.body.classList.remove('fx-photo');
    const canvas = this.canvas();
    if (canvas) canvas.style.filter = '';
    this.ui?.classList.add('hidden');
    if (g?.inGame && g.state === 'paused') window.ui?.showBase?.('pause');
    bus.emit('x:photoMode', { on: false });
  },

  canvas() {
    return G()?.renderer?.domElement || document.querySelector('canvas');
  },

  applyFilter() {
    const f = FILTERS.find((x) => x.id === this.filter) || FILTERS[0];
    const c = this.canvas();
    if (c) c.style.filter = f.css === 'none' ? '' : f.css;
    this.ui?.classList.toggle('vignette', this.vignette);
    this.ui?.classList.toggle('grid', this.grid);
  },

  applyGun() {
    const g = G();
    if (g?.viewHolder) g.viewHolder.visible = !this.hideGun;
  },

  updateCamera() {
    const g = G();
    if (!g?.camera) return;
    const cam = g.camera;
    const cp = Math.cos(this.pitch);
    _off
      .set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp)
      .multiplyScalar(this.dist);
    cam.position.copy(this.target).add(_off);
    // не уходить под землю
    const floor = g.floorAt ? g.floorAt(cam.position.x, cam.position.z) : 0;
    if (cam.position.y < floor + 0.2) cam.position.y = floor + 0.2;
    cam.lookAt(this.target);
    if (cam.fov !== this.fov) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  },

  frame(dt) {
    if (!this.active) return;
    const g = G();
    if (!g?.inGame || g.state !== 'paused') {
      this.exit();
      return;
    }
    const sp = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 9 : 3) * dt;
    _v.set(0, 0, 0);
    if (this.keys.has('KeyW')) _v.z -= 1;
    if (this.keys.has('KeyS')) _v.z += 1;
    if (this.keys.has('KeyA')) _v.x -= 1;
    if (this.keys.has('KeyD')) _v.x += 1;
    if (this.keys.has('KeyE')) _v.y += 1;
    if (this.keys.has('KeyQ')) _v.y -= 1;
    if (_v.lengthSq()) {
      _v.normalize().multiplyScalar(sp);
      // движение относительно направления камеры (в горизонтальной плоскости)
      const s = Math.sin(this.yaw);
      const c = Math.cos(this.yaw);
      this.target.x += _v.x * c + _v.z * s;
      this.target.z += -_v.x * s + _v.z * c;
      this.target.y += _v.y;
      // ограничить удаление от игрока
      const pl = g.player;
      const dx = this.target.x - pl.pos.x;
      const dz = this.target.z - pl.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 25) {
        this.target.x = pl.pos.x + (dx / d) * 25;
        this.target.z = pl.pos.z + (dz / d) * 25;
      }
      this.target.y = Math.max(pl.feet ?? 0, Math.min((pl.feet ?? 0) + 12, this.target.y));
    }
    this.updateCamera();
    if (this.captureReq) {
      this.captureReq = false;
      this.capture();
    }
  },

  /** Снимок текущего кадра. */
  capture() {
    const src = this.canvas();
    if (!src) return;
    try {
      const w = src.width;
      const h = src.height;
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d');
      const f = FILTERS.find((x) => x.id === this.filter) || FILTERS[0];
      if (f.css !== 'none') ctx.filter = f.css;
      ctx.drawImage(src, 0, 0);
      ctx.filter = 'none';
      if (this.vignette) {
        const gr = ctx.createRadialGradient(
          w / 2,
          h / 2,
          Math.min(w, h) * 0.35,
          w / 2,
          h / 2,
          Math.max(w, h) * 0.7,
        );
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(0,0,0,0.65)');
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, w, h);
      }
      // водяной знак
      const s = Math.max(12, Math.round(h * 0.018));
      ctx.font = `600 ${s}px "Tektur", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.textAlign = 'right';
      const g = G();
      ctx.fillText(`ZOMBIE SURVIVAL · волна ${g?.wave || 0}`, w - s, h - s);
      const url = cv.toDataURL('image/png');
      const a = document.createElement('a');
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      a.download = `zs-photo-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
      a.href = url;
      document.body.appendChild(a);
      a.click();
      a.remove();
      const c = profile.data.career;
      c.photos = (c.photos || 0) + 1;
      profile.save();
      this.flash();
      toast({ kind: 'info', icon: 'camera', title: 'Снимок сохранён', text: a.download, time: 2500 });
      bus.emit('x:photo', { n: c.photos });
    } catch (e) {
      toast({
        kind: 'warn',
        icon: 'camera',
        title: 'Не удалось сделать снимок',
        text: String(e.message || e),
      });
    }
  },

  flash() {
    const f = el('div', { class: 'fx-photo-flash' });
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 450);
  },

  // ------------------------------------------------------------------- UI
  buildUi() {
    if (this.ui) {
      this.ui.classList.remove('hidden', 'collapsed');
      this.renderPanel();
      return;
    }
    this.ui = el('div', { class: 'fx-photo-ui' });
    this.ui.innerHTML = `<div class="fx-photo-frame"><i></i><i></i><i></i><i></i></div><div class="fx-photo-vig"></div><div class="fx-photo-panel"></div>`;
    document.body.appendChild(this.ui);
    const pane = this.ui.querySelector('.fx-photo-panel');
    pane.addEventListener('click', (e) => this.onPanelClick(e));
    pane.addEventListener('input', (e) => {
      if (e.target.name === 'fov') {
        this.fov = Number(e.target.value);
        pane.querySelector('[data-fov]').textContent = `${this.fov}°`;
      }
    });
    this.renderPanel();
  },

  renderPanel() {
    const pane = this.ui?.querySelector('.fx-photo-panel');
    if (!pane) return;
    pane.innerHTML = `
      <div class="fx-photo-title">${icon('camera')}<b>Фоторежим</b><button class="icon-btn" data-ph="close" title="Выход (Esc)">${icon('x')}</button></div>
      <label class="fx-photo-row"><span>Поле зрения</span><input type="range" name="fov" min="20" max="100" step="1" value="${Math.round(this.fov)}"><b data-fov>${Math.round(this.fov)}°</b></label>
      <div class="fx-photo-sub">Фильтр</div>
      <div class="fx-photo-filters">${FILTERS.map((f) => `<button class="fx-chip ${this.filter === f.id ? 'active' : ''}" data-ph="filter" data-id="${f.id}">${esc(f.name)}</button>`).join('')}</div>
      <div class="fx-photo-toggles">
        <button class="fx-chip ${this.vignette ? 'active' : ''}" data-ph="vignette">Виньетка</button>
        <button class="fx-chip ${this.grid ? 'active' : ''}" data-ph="grid">Сетка</button>
        <button class="fx-chip ${this.hideGun ? 'active' : ''}" data-ph="gun">Без оружия</button>
      </div>
      <button class="btn primary fx-photo-shot" data-ph="shot">${icon('camera')}<span>Снимок</span><kbd>Space</kbd></button>
      <div class="fx-photo-help">ЛКМ — вращение · колесо — дистанция · WASD/QE — точка · Shift — быстрее · H — скрыть панель</div>`;
  },

  onPanelClick(e) {
    const b = e.target.closest('[data-ph]');
    if (!b) return;
    const k = b.dataset.ph;
    if (k === 'close') return this.exit();
    if (k === 'shot') return (this.captureReq = true);
    if (k === 'filter') this.filter = b.dataset.id;
    if (k === 'vignette') this.vignette = !this.vignette;
    if (k === 'grid') this.grid = !this.grid;
    if (k === 'gun') {
      this.hideGun = !this.hideGun;
      this.applyGun();
    }
    this.applyFilter();
    this.renderPanel();
  },

  // ---------------------------------------------------------------- ввод
  onKey(e, down) {
    if (!this.active) {
      if (down && e.code === 'F8' && this.available()) {
        e.preventDefault();
        this.enter();
      }
      return;
    }
    // фоторежим перехватывает всю клавиатуру
    e.stopImmediatePropagation();
    e.preventDefault();
    if (!down) {
      this.keys.delete(e.code);
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'F8') return this.exit();
    if (e.code === 'Space') return (this.captureReq = true);
    if (e.code === 'KeyH') {
      this.panelHidden = !this.panelHidden;
      this.ui?.classList.toggle('collapsed', this.panelHidden);
      return;
    }
    if (e.code === 'KeyF') {
      this.fov = this.fov >= 90 ? 30 : this.fov + 15;
      this.renderPanel();
      return;
    }
    this.keys.add(e.code);
  },

  onPointer(e, type) {
    if (!this.active) return;
    if (e.target.closest?.('.fx-photo-panel')) return;
    if (type === 'down') this.drag = { x: e.clientX, y: e.clientY };
    else if (type === 'up') this.drag = null;
    else if (type === 'move' && this.drag) {
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag = { x: e.clientX, y: e.clientY };
      this.yaw -= dx * 0.005;
      this.pitch = Math.max(-1.35, Math.min(1.2, this.pitch + dy * 0.005));
    }
  },

  onWheel(e) {
    if (!this.active || e.target.closest?.('.fx-photo-panel')) return;
    this.dist = Math.max(0.6, Math.min(18, this.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
  },

  init() {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.addEventListener('keydown', (e) => this.onKey(e, true), true);
      window.addEventListener('keyup', (e) => this.onKey(e, false), true);
      window.addEventListener('pointerdown', (e) => this.onPointer(e, 'down'));
      window.addEventListener('pointerup', (e) => this.onPointer(e, 'up'));
      window.addEventListener('pointermove', (e) => this.onPointer(e, 'move'));
      window.addEventListener('wheel', (e) => this.onWheel(e), { passive: true });
    }
    bus.on('x:frame', (e) => this.frame(e.dt || 0.016), { owner: 'photo' });
    bus.on(EVENTS.MENU, () => this.exit(), { owner: 'photo' });
    bus.on(EVENTS.RESUME, () => this.exit(), { owner: 'photo' });
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.photo = this;
    }
  },
};
