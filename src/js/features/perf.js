// =============================================================================
// Оверлей производительности (F3)
// -----------------------------------------------------------------------------
// Показывает FPS, время кадра (среднее, 1% худших), график последних 120
// кадров, число вызовов отрисовки и треугольников, геометрий и текстур,
// живых зомби, частиц, состояние шины событий и используемую память JS.
// Обновляется 4 раза в секунду, график рисуется на canvas.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el } from './core/dom.js';
import { G } from './core/game-api.js';

const N = 120;

/** Статистика по массиву времён кадра (мс): среднее, 1% low, макс. */
export function frameStats(times) {
  if (!times.length) return { avg: 0, low1: 0, max: 0, fps: 0 };
  let sum = 0;
  let max = 0;
  for (const t of times) {
    sum += t;
    if (t > max) max = t;
  }
  const avg = sum / times.length;
  const sorted = [...times].sort((a, b) => b - a);
  const worst = sorted.slice(0, Math.max(1, Math.floor(times.length * 0.01)));
  const low1 = worst.reduce((a, b) => a + b, 0) / worst.length;
  return { avg, low1, max, fps: avg > 0 ? 1000 / avg : 0 };
}

export const perf = {
  visible: false,
  times: [],
  last: 0,
  acc: 0,
  rootEl: null,
  canvas: null,
  textEl: null,

  toggle(on = !this.visible) {
    this.visible = on;
    profile.data.settings.perfOverlay = on;
    profile.save();
    this.ensure();
    this.rootEl?.classList.toggle('hidden', !on);
  },

  ensure() {
    if (typeof document === 'undefined') return;
    if (this.rootEl && document.body.contains(this.rootEl)) return;
    this.rootEl = el('div', { class: 'fx-perf hidden' });
    this.textEl = el('pre', { class: 'fx-perf-txt' });
    this.canvas = el('canvas', { class: 'fx-perf-graph', width: 240, height: 54 });
    this.rootEl.append(this.textEl, this.canvas);
    document.body.appendChild(this.rootEl);
  },

  frame(now) {
    if (this.last) {
      const dt = now - this.last;
      if (dt > 0 && dt < 1000) {
        this.times.push(dt);
        if (this.times.length > N) this.times.shift();
      }
    }
    this.last = now;
  },

  render() {
    if (!this.visible || !this.textEl) return;
    const s = frameStats(this.times);
    const g = G();
    const info = g?.renderer?.info || g?.rendererInfo?.();
    const mem = performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 1048576)} МБ` : '—';
    const zs = g?.zombies ? g.zombies.filter((z) => !z.dead).length : 0;
    const bs = bus.stats();
    const size = g?.renderSize?.();
    const lines = [
      `FPS ${s.fps.toFixed(0).padStart(4)}   кадр ${s.avg.toFixed(1)} мс`,
      `1% low ${s.low1.toFixed(1)} мс   макс ${s.max.toFixed(1)} мс`,
      info ? `draw ${info.render?.calls ?? '—'}   tri ${fmtK(info.render?.triangles)}` : 'draw —',
      info ? `geo ${info.memory?.geometries ?? '—'}   tex ${info.memory?.textures ?? '—'}` : '',
      `зомби ${zs}   волна ${g?.wave ?? '—'}   ${g?.state ?? ''}`,
      size ? `буфер ${size[0]}×${size[1]}` : '',
      `JS ${mem}   ошибок шины ${bs.errors}`,
    ].filter(Boolean);
    this.textEl.textContent = lines.join('\n');
    this.drawGraph();
  },

  drawGraph() {
    const c = this.canvas;
    const gx = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    gx.clearRect(0, 0, w, h);
    gx.fillStyle = 'rgba(0,0,0,.35)';
    gx.fillRect(0, 0, w, h);
    // линии 60 и 30 FPS
    const y60 = h - (16.7 / 50) * h;
    const y30 = h - (33.3 / 50) * h;
    gx.strokeStyle = 'rgba(198,244,50,.35)';
    gx.beginPath();
    gx.moveTo(0, y60);
    gx.lineTo(w, y60);
    gx.stroke();
    gx.strokeStyle = 'rgba(255,107,107,.35)';
    gx.beginPath();
    gx.moveTo(0, y30);
    gx.lineTo(w, y30);
    gx.stroke();
    const bw = w / N;
    for (let i = 0; i < this.times.length; i++) {
      const t = this.times[i];
      const bh = Math.min(h, (t / 50) * h);
      gx.fillStyle = t > 33.3 ? '#ff6b6b' : t > 17.5 ? '#ffd166' : '#c6f432';
      gx.fillRect(i * bw, h - bh, Math.max(1, bw - 0.5), bh);
    }
  },

  init() {
    this.visible = !!profile.data.settings.perfOverlay;
    if (this.visible) this.toggle(true);
    bus.on(
      EVENTS.TICK,
      (e) => {
        this.frame(performance.now());
        this.acc += e.dt;
        if (this.acc >= 0.25) {
          this.acc = 0;
          this.render();
        }
      },
      { owner: 'perf', prio: -1000 },
    );
    bus.on(
      'x:action',
      (e) => {
        if (e.id === 'perfOverlay') this.toggle();
      },
      { owner: 'perf' },
    );
  },
};

function fmtK(n) {
  if (n === undefined || n === null) return '—';
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.perf = perf;
}
