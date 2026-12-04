// =============================================================================
// Точка входа новых систем
// -----------------------------------------------------------------------------
// Инициализирует все системы по порядку, добавляет кнопки в главное меню и
// на экран паузы, обрабатывает клики по элементам с атрибутом data-fx.
// Ядро вызывает initFeatures() один раз после инициализации интерфейса.
// Ошибка инициализации одной системы не мешает остальным.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon, toast } from './core/dom.js';
import { stats } from './stats.js';
import { progression } from './progression.js';
import { achievements } from './achievements.js';
import { challenges } from './challenges.js';
import { perks } from './perks.js';
import { attachments } from './attachments.js';
import { streaks } from './streaks.js';
import { buffs } from './buffs.js';
import { airdrop } from './airdrop.js';
import { deployables } from './deployables.js';
import { modes } from './modes.js';
import { weather } from './weather.js';
import { codex } from './codex.js';
import { damageNumbers } from './damage-numbers.js';
import { killfeed } from './killfeed.js';
import { perf } from './perf.js';
import { i18n } from './i18n.js';
import { tutorial } from './tutorial.js';
import { gamepad } from './gamepad.js';
import { keybinds } from './keybinds.js';
import { accessibility } from './accessibility.js';
import { waveEvents, WAVE_EVENTS } from './events.js';
import { operations } from './operations.js';
import { season } from './season.js';
import { cosmetics } from './cosmetics.js';
import { login } from './login.js';
import { records } from './records.js';
import { mastery } from './mastery.js';
import { bounties } from './bounties.js';
import { radio } from './radio.js';
import { photo } from './photo.js';
import { minimap } from './minimap.js';
import { salvage } from './salvage.js';
import { safehouse } from './safehouse.js';
import { mutators } from './mutators.js';
import { sorties } from './sorties.js';
import { expeditions } from './expeditions.js';
import { ensureCareerPanel, openCareer, initCareerPanel, updateBadges } from './ui/career-panel.js';
import { ensureModesPanel, openModes, initModesPanel } from './ui/modes-panel.js';
import { ensureOptionsPanel, openOptions, initOptionsPanel } from './ui/options-panel.js';
import { initOverlays } from './ui/overlays.js';
import { ensureOperationsPanel, openOperations, initOperationsPanel } from './ui/operations-panel.js';
import { ensureSeasonPanel, openSeason, initSeasonPanel, seasonBadge } from './ui/season-panel.js';
import { ensureBasePanel, openBase, initBasePanel, baseBadge } from './ui/base-panel.js';

export const FEATURES_VERSION = '1.4.0';

/** Порядок важен: статистика раньше достижений, режимы раньше погоды. */
const SYSTEMS = [
  ['stats', stats],
  ['progression', progression],
  ['achievements', achievements],
  ['challenges', challenges],
  ['perks', perks],
  ['attachments', attachments],
  ['streaks', streaks],
  ['buffs', buffs],
  ['airdrop', airdrop],
  ['deployables', deployables],
  ['modes', modes],
  ['operations', operations],
  ['safehouse', safehouse],
  ['salvage', salvage],
  ['mutators', mutators],
  ['sorties', sorties],
  ['expeditions', expeditions],
  ['waveEvents', waveEvents],
  ['season', season],
  ['cosmetics', cosmetics],
  ['login', login],
  ['records', records],
  ['mastery', mastery],
  ['bounties', bounties],
  ['radio', radio],
  ['photo', photo],
  ['minimap', minimap],
  ['weather', weather],
  ['codex', codex],
  ['damageNumbers', damageNumbers],
  ['killfeed', killfeed],
  ['perf', perf],
  ['keybinds', keybinds],
  ['gamepad', gamepad],
  ['accessibility', accessibility],
  ['tutorial', tutorial],
];

const ACTIONS = {
  career: () => openCareer(),
  achievements: () => openCareer('achievements'),
  challenges: () => openCareer('challenges'),
  perks: () => openCareer('perks'),
  modes: () => openModes(),
  operations: () => openOperations(),
  season: () => openSeason(),
  bounties: () => openSeason('bounties'),
  login: () => openSeason('login'),
  records: () => openSeason('records'),
  arsenal: () => openSeason('arsenal'),
  photo: () => photo.enter(),
  base: () => openBase(),
  workshop: () => openBase('workshop'),
  mutators: () => openBase('mutators'),
  sorties: () => openOperations(null, 'sorties'),
  expeditions: () => openBase('expeditions'),
  options: () => openOptions(),
};

/** Кнопки в главном меню и на паузе. */
function injectMenu() {
  const shopTab = document.querySelector('#menu .nav-tab[data-action="shop"]');
  if (shopTab && !document.querySelector('#menu [data-fx="career"]')) {
    const ops = el('button', { class: 'nav-tab', 'data-fx': 'operations', text: 'Операции' });
    const career = el('button', { class: 'nav-tab', 'data-fx': 'career', text: 'Карьера' });
    const sea = el('button', {
      class: 'nav-tab',
      'data-fx': 'season',
      html: 'Сезон<i class="fx-nav-dot hidden"></i>',
    });
    shopTab.parentNode.insertBefore(ops, shopTab);
    shopTab.parentNode.insertBefore(sea, shopTab);
    const base = el('button', {
      class: 'nav-tab',
      'data-fx': 'base',
      html: 'Убежище<i class="fx-nav-dot hidden"></i>',
    });
    shopTab.parentNode.insertBefore(base, shopTab);
    shopTab.parentNode.insertBefore(career, shopTab);
  }
  const iconsBar = document.querySelector('#menu .icon-btn[data-action="controls"]');
  if (iconsBar && !document.querySelector('#menu [data-fx="options"]')) {
    iconsBar.parentNode.insertBefore(
      el('button', {
        class: 'icon-btn',
        'data-fx': 'options',
        title: 'Дополнительно',
        html: icon('sliders-horizontal'),
      }),
      iconsBar,
    );
  }
  const pauseList = document.querySelector('#pause .menu-buttons');
  if (pauseList && !pauseList.querySelector('[data-fx]')) {
    const ref = pauseList.querySelector('[data-action="settings"]');
    const b1 = el('button', {
      class: 'mbtn',
      'data-fx': 'career',
      html: `${icon('trophy')}<span>Карьера</span>`,
    });
    const b2 = el('button', {
      class: 'mbtn',
      'data-fx': 'options',
      html: `${icon('sliders-horizontal')}<span>Дополнительно</span>`,
    });
    const b3 = el('button', {
      class: 'mbtn',
      'data-fx': 'photo',
      html: `${icon('camera')}<span>Фоторежим</span><kbd>F8</kbd>`,
    });
    pauseList.insertBefore(b1, ref);
    pauseList.insertBefore(b2, ref);
    pauseList.insertBefore(b3, ref);
  }
  const goList = document.querySelector('#gameover .menu-buttons');
  if (goList && !goList.querySelector('[data-fx]')) {
    const ref = goList.querySelector('[data-action="quitToMenu"]');
    goList.insertBefore(
      el('button', { class: 'mbtn', 'data-fx': 'career', html: `${icon('trophy')}<span>Карьера</span>` }),
      ref,
    );
  }
  // виджет профиля в главном меню
  const hub = document.querySelector('#menu .menu-hub');
  if (hub && !document.getElementById('fxMenuProfile')) {
    const w = el('button', {
      id: 'fxMenuProfile',
      class: 'fx-menu-profile',
      'data-fx': 'career',
      title: 'Карьера',
    });
    hub.insertBefore(w, hub.firstChild);
  }
  renderMenuProfile();
}

/** Карточка уровня/звания в главном меню. */
export function renderMenuProfile() {
  const w = typeof document !== 'undefined' && document.getElementById('fxMenuProfile');
  if (!w) return;
  const st = progression.state();
  const ch = challenges.all();
  const done = ch.filter((x) => x.kind === 'daily' && x.done).length;
  w.innerHTML = `
    <div class="fx-rank-badge sm" style="--rc:${st.rank.color}">${icon(st.rank.icon)}<b>${st.level}</b>${st.prestige ? `<i class="fx-prestige">P${st.prestige}</i>` : ''}</div>
    <div class="fx-mp-txt">
      <small>${profile.data.name}${cosmetics.titleName() ? ` · <em>${cosmetics.titleName()}</em>` : ''}</small>
      <b style="color:${st.rank.color}">${st.rank.name}</b>
      <div class="fx-mp-bar"><i style="width:${(st.frac * 100).toFixed(1)}%"></i></div>
      <span>${icon('target')} Испытания: ${done}/3 · ${icon('trophy')} ${achievements.count()}/${achievements.total()} · ${icon('coins')} ${st.credits}</span>
    </div>`;
}

function bindClicks() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-fx]');
    if (!t) return;
    const fn = ACTIONS[t.dataset.fx];
    if (fn) {
      e.preventDefault();
      fn();
    }
  });
}

function onProfileReplaced() {
  perks.applyAll();
  safehouse.apply();
  attachments.apply();
  accessibility.apply();
  i18n.set(profile.data.settings.lang || 'ru');
  challenges.refresh();
  renderMenuProfile();
  updateBadges();
}

let started = false;

/** Инициализация всех систем. */
export function initFeatures() {
  achievements.eventTotal = WAVE_EVENTS.length;
  if (started) return;
  started = true;
  const failed = [];
  for (const [name, sys] of SYSTEMS) {
    try {
      sys.init();
    } catch (e) {
      failed.push(name);
      console.error(`[features] ошибка инициализации «${name}»`, e);
    }
  }
  if (typeof document !== 'undefined') {
    try {
      ensureCareerPanel();
      ensureModesPanel();
      ensureOptionsPanel();
      ensureOperationsPanel();
      ensureSeasonPanel();
      ensureBasePanel();
      initCareerPanel();
      initModesPanel();
      initOptionsPanel();
      initOperationsPanel();
      initSeasonPanel();
      initBasePanel();
      initOverlays();
      injectMenu();
      bindClicks();
      i18n.init();
    } catch (e) {
      failed.push('ui');
      console.error('[features] ошибка интерфейса', e);
    }
  }
  bus.on(
    EVENTS.MENU,
    () => {
      renderMenuProfile();
      seasonBadge();
      baseBadge();
    },
    { owner: 'features', prio: -200 },
  );
  for (const ev of [
    'x:seasonTier',
    'x:seasonClaim',
    'x:bountyDone',
    'x:bounty',
    'x:loginDay',
    'x:loginClaim',
  ]) {
    bus.on(ev, () => seasonBadge(), { owner: 'features' });
  }
  seasonBadge();
  for (const ev of ['x:levelUp', 'x:achievement', 'x:challenge', 'x:prestige', 'x:cosmeticEquip']) {
    bus.on(ev, () => renderMenuProfile(), { owner: 'features' });
  }
  bus.on('x:profileReplaced', onProfileReplaced, { owner: 'features' });
  if (failed.length)
    toast({ kind: 'warn', icon: 'terminal', title: 'Часть систем не запустилась', text: failed.join(', ') });
  if (typeof window !== 'undefined') {
    window.ZS = window.ZS || {};
    window.ZS.version = FEATURES_VERSION;
    window.ZS.failed = failed;
    window.ZS.openCareer = openCareer;
    window.ZS.openModes = openModes;
    window.ZS.openOptions = openOptions;
    window.ZS.openOperations = openOperations;
    window.ZS.openSeason = openSeason;
    window.ZS.openBase = openBase;
  }
  return { failed };
}

export { bus, mods, EVENTS, profile };
