// =============================================================================
// Временные усиления (баффы)
// -----------------------------------------------------------------------------
// Любая система может выдать временное усиление событием
//   bus.emit('x:buff', { id, channel, value, waves?, time?, name })
// Усиление действует указанное число волн или секунд, отображается иконкой
// с таймером в HUD и снимается автоматически. Повторная выдача продлевает.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { el, icon, esc } from './core/dom.js';

const ICONS = {
  xpGain: 'star',
  damageDealt: 'flame',
  damageTaken: 'shield',
  moveSpeed: 'gauge',
  moneyGain: 'coins',
  reloadTime: 'rotate-ccw',
  fireRate: 'zap',
};

export const buffs = {
  /** id -> { channel, value, waves, time, name } */
  active: new Map(),
  boxEl: null,

  add(b) {
    if (!b?.id || !b.channel) return;
    const cur = this.active.get(b.id);
    if (cur) {
      if (b.waves) cur.waves = Math.max(cur.waves || 0, b.waves);
      if (b.time) cur.time = (cur.time || 0) + b.time;
    } else {
      this.active.set(b.id, { ...b, max: b.time || 0 });
    }
    mods.set(b.channel, `buff:${b.id}`, b.value);
    this.render();
  },

  remove(id) {
    const b = this.active.get(id);
    if (!b) return;
    mods.remove(b.channel, `buff:${id}`);
    this.active.delete(id);
    this.render();
  },

  clear() {
    for (const id of [...this.active.keys()]) this.remove(id);
  },

  onWaveEnd() {
    for (const [id, b] of this.active) {
      if (!b.waves) continue;
      b.waves--;
      if (b.waves <= 0) this.remove(id);
    }
    this.render();
  },

  tick(dt) {
    let changed = false;
    for (const [id, b] of this.active) {
      if (!b.time) continue;
      b.time -= dt;
      changed = true;
      if (b.time <= 0) this.remove(id);
    }
    if (changed) this.renderTimers();
  },

  ensureBox() {
    if (typeof document === 'undefined') return null;
    if (this.boxEl && document.body.contains(this.boxEl)) return this.boxEl;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return null;
    this.boxEl = el('div', { class: 'fx-buffs' });
    hudEl.appendChild(this.boxEl);
    return this.boxEl;
  },

  render() {
    const box = this.ensureBox();
    if (!box) return;
    box.innerHTML = '';
    for (const [id, b] of this.active) {
      const pctV =
        b.value >= 1 ? `+${Math.round((b.value - 1) * 100)}%` : `−${Math.round((1 - b.value) * 100)}%`;
      const item = el('div', { class: 'fx-buff', dataset: { id }, title: b.name || id });
      item.innerHTML = `${icon(ICONS[b.channel] || 'zap')}<b>${esc(pctV)}</b><small>${b.waves ? `${b.waves} в.` : ''}</small><i class="t"></i>`;
      box.appendChild(item);
    }
    this.renderTimers();
  },

  renderTimers() {
    if (!this.boxEl) return;
    for (const node of this.boxEl.children) {
      const b = this.active.get(node.dataset.id);
      if (!b || !b.time) continue;
      node.querySelector('small').textContent = `${Math.ceil(b.time)} с`;
      node.querySelector('.t').style.width = `${Math.max(0, (b.time / (b.max || b.time)) * 100)}%`;
    }
  },

  init() {
    const o = { owner: 'buffs' };
    bus.on('x:buff', (b) => this.add(b), o);
    bus.on(EVENTS.WAVE_END, () => this.onWaveEnd(), o);
    bus.on(EVENTS.GAME_START, () => this.clear(), o);
    bus.on(EVENTS.GAME_OVER, () => this.clear(), o);
    bus.on(EVENTS.MENU, () => this.clear(), o);
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing' && this.active.size) this.tick(e.dt);
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.buffs = buffs;
}
