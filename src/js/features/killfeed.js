// =============================================================================
// Расширенная лента событий боя
// -----------------------------------------------------------------------------
// Дополняет стандартную ленту убийств ядра значками: выстрел в голову,
// дальний выстрел, убийство турелью, мульти-убийство, а также событиями
// систем: достижения, повышение уровня, серии, грузы, погода.
// Лента находится справа под мини-статистикой, хранит 6 последних строк.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { el, icon, esc } from './core/dom.js';
import { ZOMBIE_MAP } from './data/catalog.js';

const MAX = 6;
const LIFE = 6000;

/** Значки для строки убийства (чистая функция). */
export function killBadges(e) {
  const b = [];
  if (e.head) b.push('target');
  if (e.distance > 40) b.push('ruler');
  if (e.turret) b.push('radio');
  if (e.explosive) b.push('bomb');
  if (e.fire) b.push('flame');
  if (e.melee) b.push('sword');
  return b;
}

export const killfeed = {
  box: null,

  ensure() {
    if (typeof document === 'undefined') return false;
    if (this.box && document.body.contains(this.box)) return true;
    const hudEl = document.getElementById('hud');
    if (!hudEl) return false;
    this.box = el('div', { class: 'fx-feed' });
    hudEl.appendChild(this.box);
    return true;
  },

  push(html, cls = '') {
    if (!this.ensure()) return;
    const row = el('div', { class: `fx-feed-row ${cls}`, html });
    this.box.prepend(row);
    requestAnimationFrame(() => row.classList.add('in'));
    while (this.box.children.length > MAX) this.box.lastChild.remove();
    setTimeout(() => {
      row.classList.add('out');
      setTimeout(() => row.remove(), 400);
    }, LIFE);
  },

  onKill(e) {
    if (!e.boss && !e.head && !(e.distance > 40) && !e.turret && !(e._streak >= 5 && e._streak % 5 === 0))
      return;
    const z = ZOMBIE_MAP[e.type];
    const badges = killBadges(e)
      .map((i) => icon(i))
      .join('');
    const w = esc(e.weapon?.name || 'Взрыв');
    const name = esc(z?.name || e.zombie?.def?.name || 'Заражённый');
    const dist = e.distance > 40 ? `<small>${Math.round(e.distance)} м</small>` : '';
    this.push(
      `<span class="w">${w}</span>${badges}<span class="z">${name}</span>${dist}`,
      e.boss ? 'boss' : e.head ? 'head' : '',
    );
  },

  init() {
    const o = { owner: 'killfeed', prio: -10 };
    bus.on(EVENTS.KILL, (e) => this.onKill(e), o);
    bus.on(
      'x:achievement',
      (e) => this.push(`${icon('trophy')}<span>Достижение: <b>${esc(e.name || e.id)}</b></span>`, 'ach'),
      o,
    );
    bus.on(
      'x:levelUp',
      (e) =>
        this.push(
          `${icon('star')}<span>Уровень <b>${e.level}</b> — ${esc(e.rank?.name || '')}</span>`,
          'lvl',
        ),
      o,
    );
    bus.on(
      'x:streak',
      (e) =>
        this.push(
          `${icon('flame')}<span>Серия <b>${e.count}</b>${e.tier ? ` — ${esc(e.tier.name)}` : ''}</span>`,
          'streak',
        ),
      o,
    );
    bus.on(
      'x:airdropSpawn',
      () => this.push(`${icon('backpack')}<span>Груз с воздуха сброшен</span>`, 'drop'),
      o,
    );
    bus.on(
      'x:weather',
      (e) => {
        if (window.G?.inGame) this.push(`${icon('cloud-rain')}<span>Погода: ${esc(e.name)}</span>`, 'info');
      },
      o,
    );
    bus.on('x:challenge', (e) => this.push(`${icon('check')}<span>Испытание выполнено</span>`, 'ach'), o);
    bus.on(
      EVENTS.GAME_START,
      () => {
        if (this.box) this.box.innerHTML = '';
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.killfeed = killfeed;
}
