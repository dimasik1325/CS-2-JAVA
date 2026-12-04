// =============================================================================
// Оверлеи боя: сводка забега (удерживать N) и подсказка по клавишам (F1),
// расширенные итоги на экране смерти.
// =============================================================================

import { bus, EVENTS } from '../core/bus.js';
import { el, icon, esc, fmt, fmtTime } from '../core/dom.js';
import { stats } from '../stats.js';
import { progression } from '../progression.js';
import { challenges, describe, iconFor } from '../challenges.js';
import { streaks } from '../streaks.js';
import { keybinds, ACTIONS, keyLabel } from '../keybinds.js';
import { ZOMBIE_MAP } from '../data/catalog.js';
import { MODE_MAP } from '../data/modes-data.js';

let quickEl = null;
let helpEl = null;

function renderQuick() {
  const r = stats.run;
  const st = progression.state();
  const acc = r.shots ? Math.round((r.hits / r.shots) * 100) : 0;
  const top = Object.entries(r.zombiesKilled)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const ch = challenges.all().filter((x) => !x.claimed);
  quickEl.innerHTML = `
    <div class="fx-q-head">
      <div><small>${esc(MODE_MAP[r.mode]?.name || 'Выживание')}</small><b>Волна ${r.wave}</b></div>
      <div class="fx-q-time">${icon('clock')}${fmtTime(r.time)}</div>
    </div>
    <div class="fx-q-grid">
      <div><span>Убийств</span><b>${fmt(r.kills)}</b></div>
      <div><span>В голову</span><b>${fmt(r.headshots)}</b></div>
      <div><span>Точность</span><b>${acc}%</b></div>
      <div><span>Серия</span><b>${streaks.count} <small>/ ${r.bestStreak}</small></b></div>
      <div><span>Урона получено</span><b>${fmt(r.damageTaken)}</b></div>
      <div><span>Опыт</span><b>+${fmt(progression.runXp)}</b></div>
    </div>
    <div class="fx-q-cols">
      <div><h5>Уничтожено</h5>${top.map(([t, n]) => `<div class="fx-kv"><span>${esc(ZOMBIE_MAP[t]?.name || t)}</span><b>${n}</b></div>`).join('') || '<div class="fx-empty sm">—</div>'}</div>
      <div><h5>Испытания</h5>${
        ch
          .slice(0, 4)
          .map(
            (x) =>
              `<div class="fx-q-ch ${x.done ? 'done' : ''}">${icon(iconFor(x))}<span>${esc(describe(x))}</span><b>${fmt(x.progress)}/${fmt(x.goal)}</b></div>`,
          )
          .join('') || '<div class="fx-empty sm">Все выполнены</div>'
      }</div>
    </div>
    <div class="fx-q-lv">Ур. ${st.level} · ${esc(st.rank.name)}<i style="width:${(st.frac * 100).toFixed(1)}%"></i></div>`;
}

function showQuick(on) {
  if (typeof document === 'undefined') return;
  if (!quickEl || !document.body.contains(quickEl)) {
    quickEl = el('div', { class: 'fx-quick hidden' });
    document.getElementById('hud')?.appendChild(quickEl);
  }
  if (on) renderQuick();
  quickEl.classList.toggle('hidden', !on);
}

function toggleHelp() {
  if (typeof document === 'undefined') return;
  if (!helpEl || !document.body.contains(helpEl)) {
    helpEl = el('div', { class: 'fx-help hidden' });
    document.body.appendChild(helpEl);
    helpEl.addEventListener('click', () => helpEl.classList.add('hidden'));
  }
  const b = keybinds.binds();
  const core = [
    ['W A S D', 'Движение'],
    ['Shift', 'Бег'],
    ['Ctrl / C', 'Присесть'],
    ['Пробел', 'Прыжок'],
    ['ЛКМ / ПКМ', 'Огонь / прицел'],
    ['R', 'Перезарядка'],
    ['1–4 · Q', 'Оружие · прошлое'],
    ['G · H', 'Граната · аптечка'],
    ['V', 'Удар ножом'],
    ['E', 'Подобрать / вскрыть груз'],
    ['B · O', 'Магазин оружия · одежды'],
    ['Tab', 'Инвентарь'],
    ['F5', 'Камера 1-е / 3-е лицо'],
    ['P / Esc', 'Пауза'],
    ['Enter', 'Начать волну'],
  ];
  helpEl.innerHTML = `
    <div class="fx-help-box">
      <h3>${icon('keyboard')} Клавиши</h3>
      <div class="fx-help-cols">
        <div>${core.map(([k, t]) => `<div class="fx-kv"><kbd>${k}</kbd><span>${t}</span></div>`).join('')}</div>
        <div>
          <h5>Новые системы</h5>
          ${ACTIONS.map((a) => `<div class="fx-kv"><kbd>${keyLabel(b[a.id])}</kbd><span>${esc(a.name)}</span></div>`).join('')}
          <p class="fx-note">Клавиши новых систем можно переназначить: Меню → Дополнительно → Управление.</p>
        </div>
      </div>
      <small>Нажмите в любом месте, чтобы закрыть</small>
    </div>`;
  helpEl.classList.toggle('hidden');
}

/** Отрисовать дополнительные строки итогов (e.extra) на экране смерти. */
export function renderGameOverExtra(extra) {
  if (typeof document === 'undefined' || !extra?.length) return;
  const box = document.getElementById('goStats');
  if (!box) return;
  box.querySelector('.fx-go-extra')?.remove();
  const wrap = el('div', { class: 'fx-go-extra' });
  for (const x of extra) {
    wrap.appendChild(el('span', { text: x.label }));
    wrap.appendChild(el('b', { class: x.accent ? 'accent' : '', text: x.value }));
  }
  box.appendChild(wrap);
}

export function initOverlays() {
  bus.on(
    'x:action',
    (e) => {
      if (e.id === 'quickStats') showQuick(e.down !== false);
      if (e.id === 'help') toggleHelp();
    },
    { owner: 'overlays' },
  );
  bus.on(
    EVENTS.GAME_OVER,
    (e) => {
      // после всех систем (низкий приоритет) — e.extra уже собран
      renderGameOverExtra(e.extra);
    },
    { owner: 'overlays', prio: -1000 },
  );
  bus.on(EVENTS.PAUSE, () => showQuick(false), { owner: 'overlays' });
}
