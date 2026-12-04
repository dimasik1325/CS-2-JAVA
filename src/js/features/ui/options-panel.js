// =============================================================================
// Панель «Дополнительно»: язык, специальные возможности, геймпад, клавиши
// новых систем, погода, интерфейс боя, обучение, резервная копия профиля.
// =============================================================================

import { bus } from '../core/bus.js';
import { profile } from '../core/store.js';
import {
  el,
  icon,
  esc,
  createPanel,
  toggleRow,
  selectRow,
  rangeRow,
  toast,
  confirmDialog,
  promptDialog,
} from '../core/dom.js';
import { i18n, LANGS } from '../i18n.js';
import { accessibility, CB_NAMES } from '../accessibility.js';
import { keybinds, ACTIONS, keyLabel } from '../keybinds.js';
import { gamepad } from '../gamepad.js';
import { weather, WEATHER_TYPES, WEATHER_ORDER } from '../weather.js';
import { perf } from '../perf.js';
import { tutorial } from '../tutorial.js';
import { openPanel } from './open.js';

let api = null;

function section(title, ic, children) {
  const s = el('div', { class: 'fx-opt-sec' });
  s.appendChild(el('h4', { html: `${icon(ic)}<span>${esc(title)}</span>` }));
  for (const c of children) if (c) s.appendChild(c);
  return s;
}

function renderGeneral(body) {
  const s = profile.data.settings;
  body.appendChild(
    section('Язык', 'map', [
      selectRow(
        'Язык интерфейса',
        s.lang || 'ru',
        LANGS.map((l) => [l.id, l.native]),
        (v) => {
          i18n.set(v);
          api.refresh();
        },
        'Перевод применяется ко всему интерфейсу сразу',
      ),
    ]),
  );
  body.appendChild(
    section('Интерфейс боя', 'monitor', [
      toggleRow(
        'Цифры урона',
        s.damageNumbers !== false,
        (v) => {
          s.damageNumbers = v;
          profile.save();
        },
        'Всплывающий урон над поражёнными целями',
      ),
      toggleRow(
        'Оверлей производительности',
        !!s.perfOverlay,
        (v) => perf.toggle(v),
        `FPS, время кадра, вызовы отрисовки · клавиша ${keyLabel(keybinds.codeFor('perfOverlay'))}`,
      ),
    ]),
  );
  const wOpts = [
    ['auto', 'Авто (меняется по ходу забега)'],
    ...WEATHER_ORDER.map((id) => [id, WEATHER_TYPES[id].name]),
  ];
  body.appendChild(
    section('Погода', 'cloud-rain', [
      selectRow(
        'Погода в забеге',
        s.weather || 'auto',
        wOpts,
        (v) => {
          s.weather = v;
          profile.save();
          if (window.G?.inGame) weather.choose(window.G.wave || 1);
        },
        'Дождь, гроза, туман и снег. Режим «Ночь орды» всегда туманный',
      ),
    ]),
  );
  const save = (k) => (v) => {
    s[k] = v;
    profile.save();
  };
  body.appendChild(
    section('Игровые системы', 'layers', [
      toggleRow(
        'События волн',
        s.waveEvents !== false,
        save('waveEvents'),
        'Туман, кровавая луна, охота за головами и другие мутаторы — объявляются в перерыве',
      ),
      toggleRow(
        'Контракты',
        s.bountiesOn !== false,
        save('bountiesOn'),
        'Задания с наградой в кредитах — раздел «Сезон → Контракты»',
      ),
      toggleRow(
        'Метки на радаре',
        s.radarMarks !== false,
        save('radarMarks'),
        'Зоны и тайники операций, грузовые контейнеры, турели и мины',
      ),
    ]),
  );
  body.appendChild(
    section('Радиоэфир', 'radio', [
      toggleRow(
        'Реплики по рации',
        s.radio !== false,
        (v) => {
          s.radio = v;
          profile.save();
          if (!v) window.ZS?.radio?.clear?.();
        },
        'Штаб, пилот, доктор и другие позывные комментируют бой',
      ),
      rangeRow(
        'Громкость помех рации',
        typeof s.radioVolume === 'number' ? s.radioVolume : 0.6,
        { min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
        save('radioVolume'),
      ),
    ]),
  );
  const tut = el('button', { class: 'btn ghost', html: `${icon('play')}<span>Пройти обучение снова</span>` });
  tut.addEventListener('click', () => {
    s.tutorialDone = false;
    profile.save();
    toast({
      kind: 'info',
      icon: 'play',
      title: 'Обучение включено',
      text: 'Оно начнётся в следующем забеге',
    });
    if (window.G?.inGame) tutorial.start(true);
  });
  body.appendChild(section('Обучение', 'star', [tut]));
}

function renderAccess(body) {
  const s = profile.data.settings;
  body.appendChild(
    section('Зрение', 'eye', [
      selectRow(
        'Режим для дальтоников',
        s.colorblind || 'none',
        Object.entries(CB_NAMES),
        (v) => accessibility.set('colorblind', v),
        'Цветокоррекция игры и HUD',
      ),
      toggleRow(
        'Высокий контраст',
        !!s.highContrast,
        (v) => accessibility.set('highContrast', v),
        'Плотные подложки и обводка текста HUD',
      ),
      rangeRow(
        'Масштаб интерфейса',
        s.uiScale || 1,
        { min: 0.8, max: 1.4, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
        (v) => accessibility.set('uiScale', v),
      ),
    ]),
  );
  body.appendChild(
    section('Движение и звук', 'zap', [
      toggleRow(
        'Меньше анимаций',
        !!s.reducedMotion,
        (v) => accessibility.set('reducedMotion', v),
        'Без тряски камеры и длинных анимаций',
      ),
      toggleRow(
        'Субтитры',
        !!s.subtitles,
        (v) => accessibility.set('subtitles', v),
        'Подписи к важным звукам: рёв босса, взрывы, гром',
      ),
    ]),
  );
}

function renderControls(body) {
  const s = profile.data.settings;
  const gp = s.gamepad;
  body.appendChild(
    section('Геймпад', 'gamepad-2', [
      el('div', {
        class: `fx-note ${gamepad.connected ? 'ok' : ''}`,
        html: gamepad.connected
          ? `${icon('check')} Геймпад подключён`
          : `${icon('gamepad-2')} Подключите геймпад и нажмите любую кнопку`,
      }),
      toggleRow('Поддержка геймпада', gp.enabled, (v) => {
        gp.enabled = v;
        profile.save();
      }),
      rangeRow(
        'Чувствительность',
        gp.sens,
        { min: 0.3, max: 2.5, step: 0.05, fmt: (v) => v.toFixed(2) },
        (v) => {
          gp.sens = v;
          profile.save();
        },
      ),
      rangeRow(
        'Мёртвая зона',
        gp.deadzone,
        { min: 0.05, max: 0.4, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
        (v) => {
          gp.deadzone = v;
          profile.save();
        },
      ),
      toggleRow('Инвертировать ось Y', gp.invertY, (v) => {
        gp.invertY = v;
        profile.save();
      }),
      toggleRow('Вибрация', gp.vibration, (v) => {
        gp.vibration = v;
        profile.save();
      }),
      el('div', {
        class: 'fx-pad-map',
        html: `
          <div><kbd>RT</kbd>Огонь</div><div><kbd>LT</kbd>Прицел</div><div><kbd>RB</kbd>Граната</div><div><kbd>LB</kbd>Аптечка</div>
          <div><kbd>A</kbd>Прыжок</div><div><kbd>B</kbd>Присесть</div><div><kbd>X</kbd>Перезарядка / подобрать</div><div><kbd>Y</kbd>Смена оружия</div>
          <div><kbd>L3</kbd>Бег</div><div><kbd>R3</kbd>Нож</div><div><kbd>↑</kbd>Турель</div><div><kbd>↓</kbd>Мина</div>
          <div><kbd>←</kbd>Прошлое оружие</div><div><kbd>→</kbd>Начать волну</div><div><kbd>Start</kbd>Пауза</div><div><kbd>Back</kbd>Инвентарь</div>`,
      }),
    ]),
  );
  const list = el('div', { class: 'fx-binds' });
  const b = keybinds.binds();
  for (const a of ACTIONS) {
    const row = el('div', { class: 'fx-bind' });
    row.appendChild(el('span', { text: a.name }));
    const btn = el('button', { class: 'fx-key', text: keyLabel(b[a.id]) });
    btn.addEventListener('click', () => {
      btn.textContent = 'Нажмите клавишу…';
      btn.classList.add('wait');
      keybinds.startCapture(a.id, () => api.refresh());
    });
    row.appendChild(btn);
    list.appendChild(row);
  }
  const reset = el('button', { class: 'btn ghost sm', text: 'По умолчанию' });
  reset.addEventListener('click', () => {
    keybinds.reset();
    api.refresh();
  });
  body.appendChild(section('Дополнительные клавиши', 'keyboard', [list, reset]));
}

function renderProfileTab(body) {
  const exp = el('button', { class: 'btn', html: `${icon('layers')}<span>Экспорт профиля</span>` });
  exp.addEventListener('click', async () => {
    const code = profile.export();
    try {
      await navigator.clipboard?.writeText(code);
      toast({ kind: 'info', icon: 'check', title: 'Скопировано', text: 'Код профиля в буфере обмена' });
    } catch (e) {
      /* без буфера — показываем текст */
    }
    await promptDialog(
      'Экспорт профиля',
      'Сохраните этот код — по нему можно восстановить прогресс на другом устройстве.',
      code,
      { ok: 'Готово', multiline: true },
    );
  });
  const imp = el('button', { class: 'btn', html: `${icon('refresh-cw')}<span>Импорт профиля</span>` });
  imp.addEventListener('click', async () => {
    const code = await promptDialog(
      'Импорт профиля',
      'Вставьте код, полученный при экспорте. Текущий профиль будет заменён.',
      '',
      { ok: 'Импортировать', multiline: true },
    );
    if (!code) return;
    try {
      profile.import(code);
      toast({ kind: 'gold', icon: 'check', title: 'Профиль восстановлен' });
      bus.emit('x:profileReplaced', {});
      api.refresh();
    } catch (e) {
      toast({ kind: 'danger', icon: 'x', title: 'Ошибка импорта', text: e.message });
    }
  });
  const reset = el('button', { class: 'btn danger', html: `${icon('x')}<span>Сбросить профиль</span>` });
  reset.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Сброс профиля',
      'Опыт, звания, достижения, навыки, обвесы и статистика будут удалены безвозвратно.',
      { ok: 'Сбросить', danger: true },
    );
    if (!ok) return;
    profile.reset();
    bus.emit('x:profileReplaced', {});
    api.refresh();
  });
  const name = el('input', { class: 'fx-input', value: profile.data.name, maxlength: 24 });
  name.addEventListener('change', () => {
    profile.data.name = name.value.trim().slice(0, 24) || 'Оперативник';
    profile.save();
  });
  body.appendChild(section('Позывной', 'user', [name]));
  body.appendChild(section('Резервная копия', 'shield', [el('div', { class: 'fx-btn-row' }, [exp, imp])]));
  body.appendChild(section('Опасная зона', 'skull', [reset]));
  const c = profile.data;
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `Профиль создан ${new Date(c.created).toLocaleDateString('ru-RU')} · версия данных ${c.version}`,
    }),
  );
}

export function ensureOptionsPanel() {
  if (api) return api;
  api = createPanel({
    id: 'fxOptions',
    title: 'Дополнительно',
    kicker: 'Язык · доступность · геймпад · профиль',
    width: 'wide',
  });
  api.setTabs([
    { id: 'general', label: 'Общие', icon: 'sliders-horizontal', render: renderGeneral },
    { id: 'access', label: 'Доступность', icon: 'eye', render: renderAccess },
    { id: 'controls', label: 'Управление', icon: 'gamepad-2', render: renderControls },
    { id: 'profile', label: 'Профиль', icon: 'user', render: renderProfileTab },
  ]);
  return api;
}

export function openOptions(tab) {
  openPanel(ensureOptionsPanel(), tab);
}

export function initOptionsPanel() {
  bus.on(
    'x:lang',
    () => {
      if (api && !api.root.classList.contains('hidden')) api.refresh();
    },
    { owner: 'optionsPanel' },
  );
}
