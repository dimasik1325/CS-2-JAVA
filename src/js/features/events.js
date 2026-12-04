// =============================================================================
// События волн (мутаторы)
// -----------------------------------------------------------------------------
// После окончания волны система решает, будет ли у следующей волны особое
// событие. Событие объявляется заранее (во время перерыва), его правила
// действуют до конца следующей волны. За пройденную волну с событием игрок
// получает бонус опыта, а в профиле ведётся счёт пережитых событий.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { Rng } from './core/rng.js';
import { el, icon, esc, toast } from './core/dom.js';
import { G, notify } from './core/game-api.js';
import { WAVE_EVENTS, EVENT_MAP, eventChance, eventsFor, eventModsText } from './data/events-data.js';

const TAG = 'event:';

export const waveEvents = {
  rng: new Rng(Date.now() >>> 0),
  /** Событие, объявленное на следующую волну / действующее сейчас. */
  current: null,
  /** Номер волны, к которой относится текущее событие. */
  wave: 0,
  sinceLast: 99,
  history: [],
  chipEl: null,
  bannerEl: null,
  _bt: 0,

  enabled() {
    const g = G();
    const rules = typeof window !== 'undefined' ? window.ZS?.modes?.active?.rules : null;
    if (rules?.noEvents) return false;
    return profile.data.settings.waveEvents !== false && !!g;
  },

  /** Выбрать событие для волны n (или null). Чистая логика с заданным rng. */
  roll(n, boss = false, rng = this.rng) {
    const ch = eventChance(n, this.sinceLast);
    if (ch <= 0 || rng.float() >= ch) return null;
    const pool = eventsFor(n, boss).filter((e) => e.id !== this.history[this.history.length - 1]);
    if (!pool.length) return null;
    return rng.weighted(pool.map((e) => ({ ...e, w: e.weight })));
  },

  apply(ev) {
    mods.removePrefix(TAG);
    if (!ev) return;
    for (const [ch, v] of Object.entries(ev.mods || {})) mods.set(ch, `${TAG}${ev.id}:${ch}`, v);
    for (const [ch, v] of Object.entries(ev.add || {})) mods.set(ch, `${TAG}${ev.id}:${ch}`, v);
    for (const [ch, fn] of Object.entries(ev.fn || {})) mods.set(ch, `${TAG}${ev.id}:fn:${ch}`, fn);
    if (ev.xp && ev.xp !== 1) mods.set('xpGain', `${TAG}${ev.id}:xp`, ev.xp);
  },

  clear() {
    this.current = null;
    this.wave = 0;
    mods.removePrefix(TAG);
    this.renderChip();
    if (typeof document !== 'undefined') delete document.body.dataset.waveEvent;
  },

  /** Объявить событие на волну n. */
  announce(ev, n) {
    this.current = ev;
    this.wave = n;
    this.sinceLast = 0;
    this.history.push(ev.id);
    if (this.history.length > 10) this.history.shift();
    this.apply(ev);
    this.renderChip();
    this.showBanner(ev, n);
    if (typeof document !== 'undefined') document.body.dataset.waveEvent = ev.id;
    bus.emit('x:waveEvent', { id: ev.id, wave: n, name: ev.name });
  },

  onWaveEnd(e) {
    const n = e.n;
    // событие прошедшей волны завершено
    if (this.current && this.wave === n) {
      const c = profile.data.career;
      c.eventsSurvived = (c.eventsSurvived || 0) + 1;
      c.byEvent = c.byEvent || {};
      c.byEvent[this.current.id] = (c.byEvent[this.current.id] || 0) + 1;
      profile.save();
      bus.emit('x:waveEventDone', { id: this.current.id, wave: n });
      this.clear();
    } else this.sinceLast++;
    if (!this.enabled()) return;
    const next = n + 1;
    const ev = this.roll(next, next % 5 === 0);
    if (ev) this.announce(ev, next);
  },

  onWaveStart(e) {
    if (this.current && this.wave === e.n) {
      notify(`Событие волны: ${this.current.name}`, this.current.color);
    }
  },

  ensureEls() {
    if (typeof document === 'undefined') return false;
    const hud = document.getElementById('hud');
    if (!hud) return false;
    if (!this.chipEl || !hud.contains(this.chipEl)) {
      this.chipEl = el('div', { class: 'fx-event-chip hidden' });
      const tl = hud.querySelector('.hud-tl') || hud;
      tl.appendChild(this.chipEl);
    }
    if (!this.bannerEl || !hud.contains(this.bannerEl)) {
      this.bannerEl = el('div', { class: 'fx-event-banner' });
      hud.appendChild(this.bannerEl);
    }
    return true;
  },

  renderChip() {
    if (!this.ensureEls()) return;
    const ev = this.current;
    this.chipEl.classList.toggle('hidden', !ev);
    if (!ev) return;
    const g = G();
    const live = g && g.wave === this.wave;
    this.chipEl.style.setProperty('--ec', ev.color);
    this.chipEl.innerHTML = `${icon(ev.icon)}<span><small>${live ? 'Событие волны' : `Волна ${this.wave}`}</small><b>${esc(ev.name)}</b></span>`;
    this.chipEl.title = ev.desc;
  },

  showBanner(ev, n) {
    if (!this.ensureEls()) return;
    const b = this.bannerEl;
    b.style.setProperty('--ec', ev.color);
    b.innerHTML = `
      <div class="fx-event-ico">${icon(ev.icon)}</div>
      <div class="fx-event-txt">
        <small>Волна ${n} · особое событие</small>
        <b>${esc(ev.name)}</b>
        <p>${esc(ev.desc)}</p>
        <div class="fx-event-mods">${eventModsText(ev)
          .map((t) => `<i>${esc(t)}</i>`)
          .join('')}</div>
      </div>`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), 6500);
  },

  /** Принудительно вызвать событие (отладка: ZS.waveEvents.force('goldrush')). */
  force(id) {
    const ev = EVENT_MAP[id];
    const g = G();
    if (!ev || !g?.inGame) return false;
    this.announce(ev, g.wave + (g.state === 'playing' ? 0 : 1));
    return true;
  },

  init() {
    const o = { owner: 'waveEvents' };
    bus.on(
      EVENTS.GAME_START,
      () => {
        this.clear();
        this.sinceLast = 99;
        this.history = [];
        this.rng = new Rng((Date.now() ^ 0x5bd1e995) >>> 0);
      },
      o,
    );
    bus.on(EVENTS.WAVE_END, (e) => this.onWaveEnd(e), { owner: 'waveEvents', prio: -50 });
    bus.on(
      EVENTS.WAVE_START,
      (e) => {
        this.onWaveStart(e);
        this.renderChip();
      },
      o,
    );
    bus.on(
      EVENTS.GAME_OVER,
      (e) => {
        if (this.current && this.wave <= (e.wave || 0)) {
          e.extra = e.extra || [];
          e.extra.push({ label: 'Последнее событие', value: this.current.name });
        }
        this.clear();
      },
      o,
    );
    bus.on(EVENTS.MENU, () => this.clear(), o);
  },
};

export { WAVE_EVENTS };

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.waveEvents = waveEvents;
}

// Уведомление в профиль о первом пережитом событии (одноразовая подсказка)
bus.on(
  'x:waveEventDone',
  (e) => {
    const c = profile.data.career;
    if (c.eventsSurvived === 1) {
      toast({
        kind: 'info',
        icon: EVENT_MAP[e.id]?.icon || 'zap',
        title: 'Событие пережито',
        text: 'События волн дают дополнительный опыт. Следите за объявлениями в перерыве.',
      });
    }
  },
  { owner: 'waveEvents-hint' },
);
