// =============================================================================
// Панель «Операции»: список глав и операций, брифинг, звёзды, запуск
// =============================================================================

import { bus } from '../core/bus.js';
import { el, icon, esc, fmt, fmtTime, createPanel } from '../core/dom.js';
import { operations } from '../operations.js';
import { CHAPTERS, OPERATIONS, OP_MAP, isOpUnlocked, starText, totalStars } from '../data/operations-data.js';
import { DIFFICULTY_NAMES, DIFFICULTY_ORDER } from '../data/catalog.js';
import { openPanel, refreshIfOpen } from './open.js';
import { sorties } from '../sorties.js';
import { SORTIE_KINDS, sortieMats } from '../data/sorties-data.js';
import { MUTATOR_MAP, bonusText } from '../data/mutators-data.js';
import { MATERIAL_MAP } from '../data/salvage-data.js';
import { formatDuration } from '../core/rng.js';

let api = null;
const view = { selected: null, diff: null };

const OBJ_ICONS = {
  survive: 'shield',
  kill: 'skull',
  defend: 'map-pin',
  collect: 'backpack',
  boss: 'crown',
  flawless: 'heart',
  streak: 'flame',
  airdrop: 'radio',
  extract: 'arrow-left',
};

function starsHtml(n, total) {
  let s = '';
  for (let i = 0; i < total; i++) s += `<i class="${i < n ? 'on' : ''}">${icon('star')}</i>`;
  return `<span class="fx-stars">${s}</span>`;
}

function firstOpen() {
  const st = operations.state();
  const next = OPERATIONS.find((o) => isOpUnlocked(o, st) && !st[o.id]?.done);
  return (next || OPERATIONS[0]).id;
}

function renderCampaign(body) {
  const st = operations.state();
  if (!view.selected) view.selected = firstOpen();
  const got = operations.totalStars();
  const all = totalStars();

  const head = el('div', { class: 'fx-ops-head' });
  head.innerHTML = `
    <div class="fx-ops-prog">
      <b>${operations.completedCount()}<small>/${OPERATIONS.length}</small></b><span>операций выполнено</span>
    </div>
    <div class="fx-ops-prog">
      <b>${got}<small>/${all}</small></b><span>${icon('star')} звёзд собрано</span>
    </div>
    <div class="fx-ops-bar"><i style="width:${((got / all) * 100).toFixed(1)}%"></i></div>`;
  body.appendChild(head);

  const layout = el('div', { class: 'fx-ops' });
  const list = el('div', { class: 'fx-ops-list' });
  for (const ch of CHAPTERS) {
    const sec = el('div', { class: 'fx-ops-ch', style: { '--cc': ch.color } });
    sec.appendChild(el('h4', { html: `${icon(ch.icon)}<span>${esc(ch.name)}</span>` }));
    for (const op of OPERATIONS.filter((o) => o.chapter === ch.id)) {
      const open = isOpUnlocked(op, st);
      const rec = st[op.id];
      const b = el('button', {
        class: `fx-op ${open ? '' : 'locked'} ${rec?.done ? 'done' : ''} ${view.selected === op.id ? 'active' : ''}`,
        html: `<i class="fx-op-num">${open ? op.num : icon('lock')}</i><span><b>${esc(op.name)}</b>${starsHtml(rec?.stars || 0, 1 + op.stars.length)}</span>`,
      });
      b.addEventListener('click', () => {
        view.selected = op.id;
        api.refresh();
      });
      sec.appendChild(b);
    }
    list.appendChild(sec);
  }
  layout.appendChild(list);

  const op = OP_MAP[view.selected];
  const det = el('div', { class: 'fx-op-detail' });
  if (op) {
    const ch = CHAPTERS.find((c) => c.id === op.chapter);
    const open = isOpUnlocked(op, st);
    const rec = st[op.id] || {};
    det.style.setProperty('--cc', ch.color);
    det.innerHTML = `
      <div class="fx-op-title">
        <div class="fx-op-ico">${icon(op.icon)}</div>
        <div><small>${esc(ch.name)} · операция ${op.num}</small><h3>${esc(op.name)}</h3></div>
        ${starsHtml(rec.stars || 0, 1 + op.stars.length)}
      </div>
      <div class="fx-op-brief-text">${op.brief.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="fx-op-cols">
        <div>
          <h5>Задачи</h5>
          ${op.objectives.map((o, i) => `<div class="fx-op-task">${icon(OBJ_ICONS[o.type] || 'target')}<span>${i + 1}. ${esc(o.text)}</span></div>`).join('')}
          ${op.startWave > 1 ? `<div class="fx-op-task info">${icon('layers')}<span>Старт с волны ${op.startWave}${op.startMoney ? ` · бюджет $${fmt(op.startMoney)}` : ''}</span></div>` : ''}
          ${op.rules?.onlyCats ? `<div class="fx-op-task warn">${icon('crosshair')}<span>Только пистолеты и холодное оружие</span></div>` : ''}
          ${op.mods?.damageTaken ? `<div class="fx-op-task warn">${icon('heart')}<span>Получаемый урон +${Math.round((op.mods.damageTaken - 1) * 100)}%</span></div>` : ''}
          ${op.mods?.zombieSpeed ? `<div class="fx-op-task warn">${icon('zap')}<span>Заражённые быстрее на ${Math.round((op.mods.zombieSpeed - 1) * 100)}%</span></div>` : ''}
        </div>
        <div>
          <h5>Звёзды</h5>
          <div class="fx-op-star on">${icon('star')}<span>Выполнить операцию</span></div>
          ${op.stars.map((s) => `<div class="fx-op-star ${rec.stars > 1 ? 'seen' : ''}">${icon('star')}<span>${esc(starText(s))}</span></div>`).join('')}
          <h5>Награда</h5>
          <div class="fx-op-rw"><span>${icon('star')} ${fmt(op.reward.xp)} XP</span><span>${icon('coins')} ${fmt(op.reward.credits)} кредитов</span></div>
          ${rec.done ? `<div class="fx-op-rec">Лучшее время: <b>${fmtTime(rec.bestTime || 0)}</b> · попыток: ${rec.attempts || 0}</div>` : rec.attempts ? `<div class="fx-op-rec">Попыток: ${rec.attempts}</div>` : ''}
        </div>
      </div>`;
    if (open) {
      const diffs = el('div', { class: 'fx-op-diffs' });
      const cur = view.diff || op.recommended || 'normal';
      for (const d of DIFFICULTY_ORDER) {
        const b = el('button', {
          class: `fx-chip ${cur === d ? 'active' : ''}`,
          html: `<span>${esc(DIFFICULTY_NAMES[d] || d)}</span>${d === op.recommended ? '<i class="fx-badge">реком.</i>' : ''}`,
        });
        b.addEventListener('click', () => {
          view.diff = d;
          api.refresh();
        });
        diffs.appendChild(b);
      }
      const start = el('button', {
        class: 'btn primary fx-op-start',
        html: `${icon('play')}<span>${rec.done ? 'Пройти снова' : 'Начать операцию'}</span>`,
      });
      start.addEventListener('click', () => {
        operations.launch(op.id, cur);
      });
      const row = el('div', { class: 'fx-op-launch' }, [diffs, start]);
      det.appendChild(row);
    } else {
      det.appendChild(
        el('div', { class: 'fx-note', html: `${icon('lock')} Сначала выполните предыдущую операцию` }),
      );
    }
  }
  layout.appendChild(det);
  body.appendChild(layout);
}

function sortieCard(kind) {
  const K = SORTIE_KINDS[kind];
  const s = sorties.current(kind);
  const rec = sorties.record(s) || {};
  const mats = sortieMats(s);
  const card = el('div', { class: `fx-sortie ${rec.done ? 'done' : ''}`, style: { '--sc': K.color } });
  const prog = Math.min(1, (rec.best || 0) / s.goal);
  card.innerHTML = `
    <div class="fx-sortie-head">
      <div class="fx-sortie-ico">${icon(K.icon)}</div>
      <div><small>${esc(K.name)}</small><h3>«${esc(s.name)}»</h3></div>
      <div class="fx-sortie-timer" title="До обновления">${icon('clock')}<span>${formatDuration(sorties.msLeft(kind))}</span></div>
    </div>
    <p class="fx-sortie-desc">${esc(K.desc)}</p>
    <div class="fx-sortie-grid">
      <div><span>Сложность</span><b>${esc(DIFFICULTY_NAMES[s.diff] || s.diff)}</b></div>
      <div><span>Цель</span><b>волна ${s.goal}</b></div>
      <div><span>Лучшая</span><b>${rec.best || '—'}</b></div>
      <div><span>Попыток</span><b>${rec.attempts || 0}</b></div>
    </div>
    <h5>Мутаторы <em>${esc(bonusText(s.bonus))} опыта</em></h5>
    <div class="fx-sortie-muts">${s.mutators
      .map((id) => {
        const m = MUTATOR_MAP[id];
        return m
          ? `<span class="fx-sortie-mut" title="${esc(m.desc)}">${icon(m.icon)}<b>${esc(m.name)}</b></span>`
          : '';
      })
      .join('')}</div>
    <h5>Награда</h5>
    <div class="fx-op-rw">
      <span>${icon('coins')} ${fmt(s.reward.credits)} кредитов</span>
      <span>${icon('star')} ${fmt(s.reward.xp)} XP</span>
      ${Object.entries(mats)
        .filter(([, v]) => v > 0)
        .map(
          ([k, v]) =>
            `<span>${icon(MATERIAL_MAP[k]?.icon || 'backpack')} ${v} ${esc(MATERIAL_MAP[k]?.short || k)}</span>`,
        )
        .join('')}
    </div>
    <div class="fx-sortie-bar"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>`;
  const btn = el('button', {
    class: `btn ${rec.done ? '' : 'primary'} fx-sortie-start`,
    html: `${icon(rec.done ? 'check' : 'play')}<span>${rec.done ? 'Выполнено · сыграть ещё' : 'Начать вылазку'}</span>`,
  });
  btn.addEventListener('click', () => sorties.launch(kind));
  card.appendChild(btn);
  return card;
}

function renderSorties(body) {
  const d = sorties.data();
  const head = el('div', { class: 'fx-ops-head' });
  head.innerHTML = `
    <div class="fx-ops-prog"><b>${d.done || 0}</b><span>вылазок выполнено</span></div>
    <div class="fx-ops-prog"><b>${d.weeklyDone || 0}</b><span>${icon('skull')} нашествий отбито</span></div>
    <div class="fx-ops-prog"><b>${sorties.streak()}</b><span>${icon('flame')} дней подряд</span></div>`;
  body.appendChild(head);
  const grid = el('div', { class: 'fx-sorties' }, [sortieCard('daily'), sortieCard('weekly')]);
  body.appendChild(grid);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('radio')} Условия одинаковы для всех выживших. Режим — «Выживание» на выбранной карте, ваши мутаторы на время вылазки отключаются. Награда выдаётся один раз — когда впервые достигнута цель.`,
    }),
  );
}

export function ensureOperationsPanel() {
  if (api) return api;
  api = createPanel({
    id: 'fxOperations',
    title: 'Операции',
    kicker: 'Сюжетная кампания · 4 главы · вылазки',
    width: 'xwide',
  });
  api.setTabs([
    { id: 'campaign', label: 'Кампания', icon: 'map', render: renderCampaign },
    { id: 'sorties', label: 'Вылазки', icon: 'clock', render: renderSorties },
  ]);
  return api;
}

export function openOperations(id, tab = 'campaign') {
  if (id) view.selected = id;
  openPanel(ensureOperationsPanel(), tab);
}

export function initOperationsPanel() {
  bus.on('x:opComplete', () => refreshIfOpen(api), { owner: 'opsPanel' });
  bus.on('x:sortieDone', () => refreshIfOpen(api), { owner: 'opsPanel' });
  bus.on(
    'x:profileReplaced',
    () => {
      view.selected = null;
      refreshIfOpen(api);
    },
    { owner: 'opsPanel' },
  );
}
