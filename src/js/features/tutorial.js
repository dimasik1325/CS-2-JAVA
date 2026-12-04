// =============================================================================
// Интерактивное обучение
// -----------------------------------------------------------------------------
// При первом забеге (или по кнопке в настройках) в верхней части экрана
// появляется карточка с заданием. Шаг засчитывается, когда игрок выполнил
// действие: прошёл несколько метров, осмотрелся, выстрелил, перезарядился,
// убил заражённого, бросил гранату… Шаги можно пропустить.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon } from './core/dom.js';
import { G, isMobile } from './core/game-api.js';

/**
 * Шаги обучения. check(ctx, e) вызывается на событиях из `on` и на TICK;
 * ctx — накопленное состояние шага.
 */
export const STEPS = [
  {
    id: 'move',
    icon: 'map-pin',
    title: 'Передвижение',
    pc: 'Пройдите несколько шагов клавишами <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>',
    touch: 'Двигайтесь левым стиком',
    on: [EVENTS.TICK],
    check: (c) => c.dist > 4,
  },
  {
    id: 'look',
    icon: 'eye',
    title: 'Обзор',
    pc: 'Осмотритесь мышью',
    touch: 'Проведите пальцем по правой части экрана',
    on: [EVENTS.TICK],
    check: (c) => c.turn > 1.6,
  },
  {
    id: 'sprint',
    icon: 'gauge',
    title: 'Бег',
    pc: 'Бегите: удерживайте <kbd>Shift</kbd> при движении вперёд',
    touch: 'Отклоните стик до упора вперёд — включится авто-бег',
    on: [EVENTS.TICK],
    check: (c) => c.sprintT > 1,
  },
  {
    id: 'shoot',
    icon: 'crosshair',
    title: 'Стрельба',
    pc: 'Сделайте несколько выстрелов <kbd>ЛКМ</kbd>',
    touch: 'Нажмите кнопку огня',
    on: [EVENTS.SHOT],
    check: (c) => c.shots >= 3,
  },
  {
    id: 'aim',
    icon: 'target',
    title: 'Прицеливание',
    pc: 'Прицельтесь <kbd>ПКМ</kbd> — точность возрастёт',
    touch: 'Нажмите кнопку прицела',
    on: [EVENTS.TICK],
    check: (c) => c.adsT > 0.6,
  },
  {
    id: 'reload',
    icon: 'rotate-ccw',
    title: 'Перезарядка',
    pc: 'Перезарядите оружие клавишей <kbd>R</kbd>',
    touch: 'Нажмите кнопку перезарядки',
    on: [EVENTS.RELOAD, EVENTS.TICK],
    check: (c) => c.reloaded,
  },
  {
    id: 'kill',
    icon: 'skull',
    title: 'Первая кровь',
    pc: 'Уничтожьте заражённого. Выстрел в голову наносит двойной урон',
    touch: 'Уничтожьте заражённого. Цельтесь в голову',
    on: [EVENTS.KILL],
    check: (c) => c.kills >= 1,
  },
  {
    id: 'grenade',
    icon: 'bomb',
    title: 'Граната',
    pc: 'Бросьте гранату клавишей <kbd>G</kbd> в группу врагов',
    touch: 'Бросьте гранату кнопкой с гранатой',
    on: [EVENTS.GRENADE],
    check: (c) => c.grenades >= 1,
  },
  {
    id: 'shop',
    icon: 'shopping-cart',
    title: 'Арсенал',
    pc: 'Между волнами откройте магазин клавишей <kbd>B</kbd>, купите оружие или патроны',
    touch: 'Между волнами откройте магазин и купите оружие',
    on: [EVENTS.UI_OPEN, EVENTS.TICK],
    check: (c) => c.shop || c.t > 25,
  },
  {
    id: 'career',
    icon: 'trophy',
    title: 'Карьера',
    pc: 'За убийства и волны вы получаете опыт, звания, очки навыков и кредиты. Загляните в раздел «Карьера» в меню',
    touch: 'За бой вы получаете опыт и звания. Загляните в раздел «Карьера» в меню',
    on: [EVENTS.TICK],
    check: (c) => c.t > 9,
  },
];

export const tutorial = {
  active: false,
  step: 0,
  ctx: null,
  cardEl: null,
  _lastPos: null,
  _lastYaw: 0,
  _doneT: 0,

  newCtx() {
    return {
      dist: 0,
      turn: 0,
      sprintT: 0,
      shots: 0,
      adsT: 0,
      reloaded: false,
      kills: 0,
      grenades: 0,
      shop: false,
      t: 0,
    };
  },

  start(force = false) {
    if (!force && profile.data.settings.tutorialDone) return;
    this.active = true;
    this.step = 0;
    this.ctx = this.newCtx();
    this._lastPos = null;
    this.render();
  },

  stop(done = true) {
    this.active = false;
    if (done) {
      profile.data.settings.tutorialDone = true;
      profile.save();
    }
    this.cardEl?.classList.remove('show');
  },

  next() {
    this.step++;
    this.ctx = this.newCtx();
    this._doneT = 0;
    if (this.step >= STEPS.length) {
      this.stop(true);
      bus.emit('x:tutorialDone', {});
      G()?.hud?.center?.('ОБУЧЕНИЕ ПРОЙДЕНО', 'Удачи, оперативник');
      return;
    }
    this.render();
  },

  handle(ev, e) {
    if (!this.active) return;
    const s = STEPS[this.step];
    if (!s || !s.on.includes(ev)) return;
    const c = this.ctx;
    const g = G();
    if (ev === EVENTS.TICK) {
      if (e.state !== 'playing' || !g) return;
      c.t += e.dt;
      const p = g.player?.pos;
      if (p) {
        if (this._lastPos) c.dist += Math.hypot(p.x - this._lastPos.x, p.z - this._lastPos.z);
        this._lastPos = { x: p.x, z: p.z };
        c.turn += Math.abs((g.player.yaw || 0) - this._lastYaw);
        this._lastYaw = g.player.yaw || 0;
      }
      if (g.sprinting) c.sprintT += e.dt;
      if ((g.W?.ads || 0) > 0.8) c.adsT += e.dt;
      if ((g.W?.reload || 0) > 0) c.reloaded = true;
    }
    if (ev === EVENTS.SHOT) c.shots++;
    if (ev === EVENTS.RELOAD) c.reloaded = true;
    if (ev === EVENTS.KILL) c.kills++;
    if (ev === EVENTS.GRENADE) c.grenades++;
    if (ev === EVENTS.UI_OPEN && e.id === 'shop') c.shop = true;
    if (this._doneT <= 0 && s.check(c, e)) {
      this._doneT = 0.9;
      this.cardEl?.classList.add('done');
      setTimeout(() => this.active && this.next(), 900);
    }
  },

  render() {
    if (typeof document === 'undefined') return;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return;
    if (!this.cardEl || !hudEl.contains(this.cardEl)) {
      this.cardEl = el('div', { class: 'fx-tut' });
      hudEl.appendChild(this.cardEl);
      this.cardEl.addEventListener('click', (e) => {
        if (e.target.closest('[data-tut="skip"]')) this.next();
        if (e.target.closest('[data-tut="stop"]')) this.stop(true);
      });
    }
    const s = STEPS[this.step];
    const txt = isMobile() ? s.touch : s.pc;
    this.cardEl.classList.remove('done');
    this.cardEl.innerHTML = `
      <div class="fx-tut-ico">${icon(s.icon)}</div>
      <div class="fx-tut-body">
        <small>Обучение · ${this.step + 1}/${STEPS.length}</small>
        <b>${s.title}</b>
        <p>${txt}</p>
        <div class="fx-tut-dots">${STEPS.map((_, i) => `<i class="${i < this.step ? 'on' : i === this.step ? 'cur' : ''}"></i>`).join('')}</div>
      </div>
      <div class="fx-tut-btns">
        <button class="btn ghost sm" data-tut="skip">Пропустить</button>
        <button class="icon-btn sm" data-tut="stop" title="Завершить обучение">${icon('x')}</button>
      </div>`;
    this.cardEl.classList.add('show');
  },

  init() {
    const evs = [EVENTS.TICK, EVENTS.SHOT, EVENTS.RELOAD, EVENTS.KILL, EVENTS.GRENADE, EVENTS.UI_OPEN];
    for (const ev of evs) bus.on(ev, (e) => this.handle(ev, e), { owner: 'tutorial', prio: -20 });
    bus.on(
      EVENTS.GAME_START,
      () => {
        if (!profile.data.settings.tutorialDone) setTimeout(() => this.start(), 2500);
      },
      { owner: 'tutorial' },
    );
    bus.on(
      EVENTS.MENU,
      () => {
        if (this.active) this.stop(false);
      },
      { owner: 'tutorial' },
    );
    bus.on(
      EVENTS.GAME_OVER,
      () => {
        if (this.active) this.stop(false);
      },
      { owner: 'tutorial' },
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.tutorial = tutorial;
}
