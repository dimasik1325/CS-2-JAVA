// =============================================================================
// Серии убийств и мульти-убийства
// -----------------------------------------------------------------------------
// • Серия — убийства подряд без получения урона. На порогах 5/10/15/25/50/100
//   показывается баннер, игрок получает награду (деньги, патроны, броню,
//   снаряжение), генерируется событие x:streak { count }.
// • Мульти-убийство — несколько убийств за короткое окно (1,2 с):
//   двойное, тройное, «бойня», «мясорубка», «аннигиляция».
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { el, icon } from './core/dom.js';
import { G, addMoney, notify, saveData } from './core/game-api.js';

/** Пороги серий и награды. */
export const STREAK_TIERS = [
  { count: 5, name: 'Разогрев', color: '#c6f432', reward: { money: 150 } },
  { count: 10, name: 'Неудержимый', color: '#67c6ff', reward: { money: 350, ammo: 0.25 } },
  { count: 15, name: 'Машина смерти', color: '#ffd166', reward: { money: 500, armor: 35 } },
  { count: 25, name: 'Легенда улиц', color: '#ff9f43', reward: { money: 900, grenades: 1, ammo: 0.5 } },
  {
    count: 50,
    name: 'Апокалипсис',
    color: '#ff5d5d',
    reward: { money: 2000, armor: 100, grenades: 2, turret: 1 },
  },
  { count: 75, name: 'Бессмертный', color: '#c084fc', reward: { money: 3500, medkits: 1, mines: 3 } },
  {
    count: 100,
    name: 'Бог войны',
    color: '#ffffff',
    reward: { money: 6000, armor: 100, medkits: 2, turret: 1 },
  },
];

/** Названия мульти-убийств по числу убийств в окне. */
export const MULTI_NAMES = {
  2: 'Двойное убийство',
  3: 'Тройное убийство',
  4: 'Бойня',
  5: 'Мясорубка',
  6: 'Аннигиляция',
};
export const MULTI_WINDOW = 1.2;

/** Тир серии для количества (или null). Чистая функция для тестов. */
export function tierFor(count) {
  return STREAK_TIERS.find((t) => t.count === count) || null;
}

/** Название мульти-убийства. */
export function multiName(n) {
  if (n < 2) return '';
  return MULTI_NAMES[Math.min(6, n)] + (n > 6 ? ` ×${n}` : '');
}

/** Описание награды для подписи. */
export function rewardText(r) {
  const parts = [];
  if (r.money) parts.push(`+$${r.money}`);
  if (r.ammo) parts.push(`+${Math.round(r.ammo * 100)}% патронов`);
  if (r.armor) parts.push(`+${r.armor} брони`);
  if (r.grenades) parts.push(`+${r.grenades} гран.`);
  if (r.medkits) parts.push(`+${r.medkits} аптеч.`);
  if (r.turret) parts.push('турель');
  if (r.mines) parts.push(`+${r.mines} мины`);
  return parts.join(' · ');
}

export const streaks = {
  count: 0,
  best: 0,
  multi: 0,
  multiT: 0,
  time: 0,
  bannerEl: null,
  multiEl: null,
  meterEl: null,

  reset() {
    this.count = 0;
    this.multi = 0;
    this.multiT = 0;
    this.updateMeter();
  },

  giveReward(r) {
    if (r.money) addMoney(r.money);
    const g = G();
    const s = saveData();
    if (r.ammo && g?.W?.inv && typeof window !== 'undefined') {
      const map = window.WEAPON_MAP || {};
      for (const [id, st] of Object.entries(g.W.inv)) {
        const w = map[id];
        if (!w || w.cat === 'melee' || !st) continue;
        st.reserve = Math.min(w.reserve, st.reserve + Math.ceil(w.reserve * r.ammo));
      }
    }
    if (r.armor && g?.player) g.player.armor = Math.min(100, (g.player.armor || 0) + r.armor);
    if (s?.supplies) {
      if (r.grenades) s.supplies.grenades = Math.min(8, (s.supplies.grenades || 0) + r.grenades);
      if (r.medkits) s.supplies.medkits = (s.supplies.medkits || 0) + r.medkits;
    }
    if (r.turret) bus.emit('x:grantDeployable', { kind: 'turret', n: r.turret });
    if (r.mines) bus.emit('x:grantDeployable', { kind: 'mine', n: r.mines });
  },

  onKill(e) {
    const g = G();
    if (!g?.inGame) return;
    this.count++;
    e._streak = this.count;
    if (this.count > this.best) this.best = this.count;
    // мульти-убийства
    if (this.multiT > 0) this.multi++;
    else this.multi = 1;
    this.multiT = MULTI_WINDOW;
    if (this.multi >= 2) this.showMulti(this.multi);

    const tier = tierFor(this.count);
    if (tier) {
      this.giveReward(tier.reward);
      this.showBanner(tier);
      bus.emit('x:streak', { count: this.count, tier });
    } else if (this.count > 100 && this.count % 50 === 0) {
      addMoney(5000);
      this.showBanner({ count: this.count, name: 'За гранью', color: '#ffffff', reward: { money: 5000 } });
      bus.emit('x:streak', { count: this.count });
    }
    this.updateMeter();
  },

  onDamaged(e) {
    if ((e.amount || 0) <= 0.5) return;
    if (this.count >= 5) notify(`Серия прервана: ${this.count}`, '#ff6b6b');
    this.count = 0;
    this.updateMeter();
  },

  tick(dt) {
    if (this.multiT > 0) {
      this.multiT -= dt;
      if (this.multiT <= 0) this.multi = 0;
    }
  },

  // ---------------------------------------------------------------------------
  // Интерфейс
  // ---------------------------------------------------------------------------

  ensureEls() {
    if (typeof document === 'undefined') return false;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return false;
    if (!this.bannerEl || !hudEl.contains(this.bannerEl)) {
      this.bannerEl = el('div', { class: 'fx-streak-banner' });
      hudEl.appendChild(this.bannerEl);
    }
    if (!this.multiEl || !hudEl.contains(this.multiEl)) {
      this.multiEl = el('div', { class: 'fx-multi' });
      hudEl.appendChild(this.multiEl);
    }
    if (!this.meterEl || !hudEl.contains(this.meterEl)) {
      this.meterEl = el('div', { class: 'fx-streak-meter', title: 'Серия убийств без урона' });
      this.meterEl.innerHTML = `${icon('flame')}<b>0</b><div class="fx-streak-next"><i></i></div>`;
      const tr = document.querySelector('.hud-tr') || hudEl;
      tr.appendChild(this.meterEl);
    }
    return true;
  },

  showBanner(tier) {
    if (!this.ensureEls()) return;
    const b = this.bannerEl;
    b.style.setProperty('--c', tier.color);
    b.innerHTML = `
      <div class="fx-streak-count">${tier.count}</div>
      <div class="fx-streak-txt"><small>Серия убийств</small><b>${tier.name}</b><span>${rewardText(tier.reward)}</span></div>`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), 3200);
  },

  showMulti(n) {
    if (!this.ensureEls()) return;
    const m = this.multiEl;
    m.textContent = multiName(n);
    m.dataset.n = Math.min(6, n);
    m.classList.remove('show');
    void m.offsetWidth;
    m.classList.add('show');
    clearTimeout(this._mt);
    this._mt = setTimeout(() => m.classList.remove('show'), 1400);
  },

  updateMeter() {
    if (!this.ensureEls()) return;
    const next = STREAK_TIERS.find((t) => t.count > this.count);
    const prev = [...STREAK_TIERS].reverse().find((t) => t.count <= this.count);
    const from = prev ? prev.count : 0;
    const to = next ? next.count : from + 50;
    this.meterEl.querySelector('b').textContent = this.count;
    this.meterEl.querySelector('i').style.width =
      `${Math.min(100, ((this.count - from) / (to - from)) * 100)}%`;
    this.meterEl.classList.toggle('hot', this.count >= 10);
    this.meterEl.classList.toggle('idle', this.count === 0);
  },

  init() {
    const o = { owner: 'streaks', prio: 80 };
    bus.on(
      EVENTS.GAME_START,
      () => {
        this.best = 0;
        this.reset();
      },
      o,
    );
    bus.on(EVENTS.KILL, (e) => this.onKill(e), o);
    bus.on(EVENTS.PLAYER_DAMAGED, (e) => this.onDamaged(e), o);
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.streaks = streaks;
}
