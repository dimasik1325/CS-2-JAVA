// =============================================================================
// Панель выбора режима игры
// =============================================================================

import { bus } from '../core/bus.js';
import { profile } from '../core/store.js';
import { el, icon, esc, fmt, createPanel } from '../core/dom.js';
import { modes, isModeUnlocked } from '../modes.js';
import { MODES, goalText, modsText } from '../data/modes-data.js';
import { levelFromXp } from '../progression.js';
import { openPanel, refreshIfOpen } from './open.js';

let api = null;

function render(body) {
  const lv = levelFromXp(profile.data.xp).level;
  const grid = el('div', { class: 'fx-modes' });
  for (const m of MODES) {
    const open = isModeUnlocked(m, lv);
    const sel = modes.current === m.id;
    const rec = profile.data.career.byMode?.[m.id] || {};
    const card = el('button', {
      class: `fx-mode ${open ? '' : 'locked'} ${sel ? 'selected' : ''}`,
      dataset: { mode: m.id },
    });
    card.innerHTML = `
      <div class="fx-mode-top">
        <div class="fx-mode-ico">${icon(open ? m.icon : 'lock')}</div>
        <span class="fx-mode-tag">${esc(m.tag)}</span>
        ${sel ? `<span class="fx-mode-sel">${icon('check')} Выбран</span>` : ''}
      </div>
      <h3>${esc(m.name)}</h3>
      <p>${esc(m.desc)}</p>
      <div class="fx-mode-mods">${modsText(m)
        .map((t) => `<i>${esc(t)}</i>`)
        .join('')}</div>
      <div class="fx-mode-foot">
        <span>${icon('target')} ${esc(goalText(m))}</span>
        <span>${icon('coins')} ${fmt(m.reward.credits)} · ${icon('star')} ${fmt(m.reward.xp)} XP</span>
      </div>
      <div class="fx-mode-rec">${
        open
          ? `Забегов: <b>${rec.runs || 0}</b> · Лучшая волна: <b>${rec.bestWave || 0}</b>${rec.completed ? ` · ${icon('check')} пройден ×${rec.completed}` : ''}`
          : `${icon('lock')} Откроется на уровне ${m.unlock}`
      }</div>`;
    card.addEventListener('click', () => {
      if (modes.select(m.id)) {
        api.refresh();
      }
    });
    grid.appendChild(card);
  }
  body.appendChild(grid);
}

export function ensureModesPanel() {
  if (api) return api;
  api = createPanel({
    id: 'fxModes',
    title: 'Режимы игры',
    kicker: 'Выберите правила забега',
    width: 'xwide',
    closeLabel: 'Готово',
  });
  api.setTabs([{ id: 'all', label: 'Все режимы', icon: 'layers', render }]);
  const play = el('button', { class: 'btn primary', html: `${icon('play')}<span>Играть</span>` });
  play.addEventListener('click', () => {
    window.ui?.back?.();
    document.querySelector('#menu .play-btn')?.click();
  });
  api.footer.insertBefore(play, api.footer.lastChild);
  return api;
}

export function openModes() {
  openPanel(ensureModesPanel(), 'all');
}

export function initModesPanel() {
  bus.on('x:levelUp', () => refreshIfOpen(api), { owner: 'modesPanel' });
}
