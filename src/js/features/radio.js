// =============================================================================
// Радиоэфир
// -----------------------------------------------------------------------------
// Реплики позывных по игровым событиям. Одновременно на экране одна реплика,
// остальные ждут в очереди (не больше 3, лишние отбрасываются). У каждого
// триггера своя перезарядка, чтобы эфир не превращался в спам. Начало и конец
// реплики сопровождаются коротким щелчком рации и шумом (WebAudio, громкость —
// settings.radioVolume). Отключается в «Дополнительно».
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, esc } from './core/dom.js';
import { G } from './core/game-api.js';
import { SPEAKERS, RADIO_LINES, fillLine, lineAllowed } from './data/radio-data.js';

/** Перезарядка триггеров, секунды. */
const COOLDOWN = {
  gameStart: 0,
  waveStart: 40,
  bossWave: 0,
  overlord: 0,
  waveEnd: 30,
  flawless: 60,
  lowHp: 45,
  streak: 50,
  airdrop: 20,
  event: 0,
  bossKill: 0,
  opStart: 0,
  opObjective: 10,
  opComplete: 0,
  death: 0,
  ambient: 70,
};
/** Вероятность прозвучать при срабатывании. */
const CHANCE = { waveStart: 0.45, waveEnd: 0.35, streak: 0.7, ambient: 0.5, lowHp: 0.8 };

const MAX_QUEUE = 3;

export const radio = {
  queue: [],
  cur: null,
  curT: 0,
  last: {},
  recent: [],
  el: null,
  ambientT: 30,
  noiseBuf: null,
  time: 0,

  enabled() {
    return profile.data.settings.radio !== false;
  },

  volume() {
    const v = profile.data.settings.radioVolume;
    return typeof v === 'number' ? v : 0.6;
  },

  /** Выбрать реплику триггера с учётом условий и недавних повторов. */
  pick(trigger, ctx) {
    const pool = (RADIO_LINES[trigger] || []).filter((l) => lineAllowed(l, ctx));
    if (!pool.length) return null;
    const fresh = pool.filter((l) => !this.recent.includes(l));
    const list = fresh.length ? fresh : pool;
    let sum = 0;
    for (const l of list) sum += l.w ?? 1;
    let r = Math.random() * sum;
    for (const l of list) {
      r -= l.w ?? 1;
      if (r <= 0) return l;
    }
    return list[list.length - 1];
  },

  /** Сработал триггер. force — игнорировать шанс и перезарядку. */
  trigger(trigger, vars = {}, force = false) {
    if (!this.enabled()) return false;
    const now = this.time;
    const cd = COOLDOWN[trigger] ?? 20;
    if (!force) {
      if (this.last[trigger] != null && now - this.last[trigger] < cd) return false;
      if (Math.random() > (CHANCE[trigger] ?? 1)) return false;
    }
    const g = G();
    const ctx = { wave: g?.wave || 0, runs: profile.data.career.runs || 0 };
    const line = this.pick(trigger, ctx);
    if (!line) return false;
    this.last[trigger] = now;
    const msg = {
      line,
      text: fillLine(line.t, { wave: ctx.wave, kills: g?.stats?.kills || 0, ...vars }),
      trigger,
    };
    // срочные реплики — в начало очереди
    if (['bossWave', 'overlord', 'lowHp', 'death'].includes(trigger)) this.queue.unshift(msg);
    else this.queue.push(msg);
    if (this.queue.length > MAX_QUEUE) this.queue.length = MAX_QUEUE;
    this.recent.push(line);
    if (this.recent.length > 12) this.recent.shift();
    if (!this.cur) this.next();
    return true;
  },

  next() {
    const msg = this.queue.shift();
    if (!msg) {
      this.cur = null;
      this.el?.classList.remove('show');
      return;
    }
    this.cur = msg;
    this.curT = Math.min(9, 2.2 + msg.text.length * 0.055);
    this.render(msg);
    this.click(true);
    const c = profile.data.career;
    c.radioHeard = (c.radioHeard || 0) + 1;
    bus.emit('x:radio', { speaker: msg.line.s, trigger: msg.trigger });
  },

  render(msg) {
    if (typeof document === 'undefined') return;
    if (!this.el) {
      this.el = el('div', { class: 'fx-radio', 'aria-live': 'polite' });
      (document.getElementById('hud') || document.body).appendChild(this.el);
    }
    const sp = SPEAKERS[msg.line.s] || SPEAKERS.hq;
    this.el.style.setProperty('--rc', sp.color);
    this.el.innerHTML = `
      <div class="fx-radio-head"><i class="fx-radio-wave"><b></b><b></b><b></b><b></b></i><span>${esc(sp.short)}</span><small>${esc(sp.name)}</small></div>
      <p>${esc(msg.text)}</p>`;
    this.el.classList.remove('show');
    void this.el.offsetWidth;
    this.el.classList.add('show');
  },

  /** Щелчок рации и короткий шум. */
  click(open) {
    const a = G()?.audio;
    const ctx = a?.ctx;
    if (!ctx || !a.sfx || ctx.state !== 'running') return;
    const vol = this.volume() * 0.25;
    if (vol <= 0) return;
    try {
      if (!this.noiseBuf) {
        const len = Math.floor(ctx.sampleRate * 0.25);
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = open ? 2400 : 1600;
      bp.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.18 : 0.12));
      src.connect(bp).connect(g).connect(a.sfx);
      src.start(t);
      src.stop(t + 0.25);
      // короткий «пик» в начале сообщения
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = open ? 1250 : 900;
      const og = ctx.createGain();
      og.gain.setValueAtTime(vol * 0.35, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.connect(og).connect(a.sfx);
      o.start(t);
      o.stop(t + 0.07);
    } catch {
      /* звук — не критично */
    }
  },

  update(dt, state) {
    this.time += dt;
    if (this.cur) {
      this.curT -= dt;
      if (this.curT <= 0) {
        this.click(false);
        this.next();
      }
    }
    if (state === 'playing') {
      const g = G();
      // эфир между волнами
      if (g && g.waveState && !g.waveState.active) {
        this.ambientT -= dt;
        if (this.ambientT <= 0) {
          this.ambientT = 35 + Math.random() * 40;
          this.trigger('ambient');
        }
      }
      // низкое здоровье
      const pl = g?.player;
      if (pl && pl.hp > 0 && pl.hp < pl.maxHp * 0.25) this.trigger('lowHp');
    }
  },

  clear() {
    this.queue.length = 0;
    this.cur = null;
    this.el?.classList.remove('show');
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'radio' }) => bus.on(ev, (e) => void fn(e), opt);
    const o = { owner: 'radio' };
    on(
      EVENTS.GAME_START,
      () => {
        this.clear();
        this.last = {};
        this.ambientT = 40;
        setTimeout(() => (window.ZS?.operations?.active ? null : this.trigger('gameStart', {}, true)), 2500);
      },
      o,
    );
    on(
      EVENTS.WAVE_START,
      (e) => {
        this.waveDmg = 0;
        if (e.overlord) this.trigger('overlord', {}, true);
        else if (e.boss) this.trigger('bossWave', {}, true);
        else this.trigger('waveStart');
      },
      o,
    );
    on(EVENTS.PLAYER_DAMAGED, (e) => (this.waveDmg = (this.waveDmg || 0) + (e.amount || 0)), o);
    on(
      EVENTS.WAVE_END,
      () => {
        if ((this.waveDmg || 0) < 0.5) this.trigger('flawless');
        else this.trigger('waveEnd');
        this.waveDmg = 0;
      },
      { owner: 'radio', prio: -60 },
    );
    on(EVENTS.KILL, (e) => e.boss && this.trigger('bossKill', {}, true), o);
    on('x:streak', (e) => e.tier && this.trigger('streak'), o);
    on('x:airdropSpawn', () => this.trigger('airdrop'), o);
    on('x:waveEvent', (e) => this.trigger('event', { event: e.name }, true), o);
    on(
      'x:opStart',
      (e) => this.trigger('opStart', { op: window.ZS?.operations?.active?.name || '' }, true),
      o,
    );
    on('x:opObjective', () => this.trigger('opObjective'), o);
    on('x:opComplete', () => this.trigger('opComplete', {}, true), o);
    on(EVENTS.PLAYER_DEATH, () => this.trigger('death', {}, true), o);
    on(EVENTS.TICK, (e) => this.update(e.dt || 0, e.state), o);
    on(EVENTS.MENU, () => this.clear(), o);
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.radio = this;
    }
  },
};
