// =============================================================================
// Специальные возможности
// -----------------------------------------------------------------------------
// • Фильтры для дальтоников (протанопия, дейтеранопия, тританопия) — матрицы
//   цветокоррекции SVG feColorMatrix, применяемые к холсту игры и HUD.
// • Масштаб интерфейса (80–140%) через CSS-переменную --ui-scale.
// • «Меньше анимаций» — отключает тряску камеры и длинные CSS-анимации.
// • Высокий контраст — плотные подложки HUD и обводка текста.
// • Субтитры — текстовые подписи к важным звукам (рёв босса, взрывы, крик).
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el } from './core/dom.js';
import { G } from './core/game-api.js';

/** Матрицы коррекции (Machado et al., 2009, степень 1.0, упрощённо). */
export const CB_MATRICES = {
  protanopia: [
    0.152, 1.053, -0.205, 0, 0, 0.115, 0.786, 0.099, 0, 0, -0.004, -0.048, 1.052, 0, 0, 0, 0, 0, 1, 0,
  ],
  deuteranopia: [
    0.367, 0.861, -0.228, 0, 0, 0.28, 0.673, 0.047, 0, 0, -0.012, 0.043, 0.969, 0, 0, 0, 0, 0, 1, 0,
  ],
  tritanopia: [
    1.256, -0.077, -0.179, 0, 0, -0.078, 0.931, 0.148, 0, 0, 0.005, 0.691, 0.304, 0, 0, 0, 0, 0, 1, 0,
  ],
};

export const CB_NAMES = {
  none: 'Нет',
  protanopia: 'Протанопия',
  deuteranopia: 'Дейтеранопия',
  tritanopia: 'Тританопия',
};

/** Применить матрицу 4×5 к цвету RGB 0..1 (для тестов). */
export function applyMatrix(m, r, g, b) {
  return [
    m[0] * r + m[1] * g + m[2] * b + m[4],
    m[5] * r + m[6] * g + m[7] * b + m[9],
    m[10] * r + m[11] * g + m[12] * b + m[14],
  ];
}

/** Подписи к звукам для субтитров. */
export const CAPTIONS = {
  bossRoar: '[Рёв Мутанта-Титана]',
  overlordRoar: '[Грохочущий рёв Повелителя]',
  explosion: '[Взрыв]',
  scream: '[Пронзительный крик]',
  thunder: '[Раскат грома]',
  airdrop: '[Гул самолёта над головой]',
  waveStart: '[Сирена: волна начинается]',
  waveEnd: '[Тишина: волна отбита]',
  lowHp: '[Тяжёлое дыхание, сердцебиение]',
};

export const accessibility = {
  svg: null,
  capEl: null,
  capQueue: [],

  get s() {
    return profile.data.settings;
  },

  ensureSvg() {
    if (this.svg || typeof document === 'undefined') return;
    const ns = 'http://www.w3.org/2000/svg';
    this.svg = document.createElementNS(ns, 'svg');
    this.svg.setAttribute('width', '0');
    this.svg.setAttribute('height', '0');
    this.svg.style.position = 'absolute';
    for (const [id, m] of Object.entries(CB_MATRICES)) {
      const f = document.createElementNS(ns, 'filter');
      f.setAttribute('id', `fx-cb-${id}`);
      const cm = document.createElementNS(ns, 'feColorMatrix');
      cm.setAttribute('type', 'matrix');
      cm.setAttribute('values', m.join(' '));
      f.appendChild(cm);
      this.svg.appendChild(f);
    }
    document.body.appendChild(this.svg);
  },

  apply() {
    if (typeof document === 'undefined') return;
    const s = this.s;
    const root = document.documentElement;
    // дальтонизм
    this.ensureSvg();
    const cb = s.colorblind && s.colorblind !== 'none' ? `url(#fx-cb-${s.colorblind})` : '';
    for (const id of ['game', 'hud']) {
      const node = document.getElementById(id);
      if (node) node.style.filter = cb;
    }
    // масштаб интерфейса
    root.style.setProperty('--ui-scale', String(s.uiScale || 1));
    document.body.classList.toggle('fx-scaled', (s.uiScale || 1) !== 1);
    // анимации и контраст
    document.body.classList.toggle('fx-reduced-motion', !!s.reducedMotion);
    document.body.classList.toggle('fx-high-contrast', !!s.highContrast);
    const g = G();
    if (g?.settings && s.reducedMotion) g.settings.cameraShake = false;
  },

  set(key, value) {
    this.s[key] = value;
    profile.save();
    this.apply();
    bus.emit(EVENTS.SETTINGS, { key, source: 'accessibility' });
  },

  // ----------------------------- Субтитры -----------------------------
  caption(id) {
    if (!this.s.subtitles || typeof document === 'undefined') return;
    const text = CAPTIONS[id] || id;
    if (!this.capEl || !document.body.contains(this.capEl)) {
      this.capEl = el('div', { class: 'fx-captions', 'aria-live': 'polite' });
      document.body.appendChild(this.capEl);
    }
    const line = el('div', { class: 'fx-cap', text });
    this.capEl.appendChild(line);
    while (this.capEl.children.length > 3) this.capEl.firstChild.remove();
    setTimeout(() => line.remove(), 2600);
  },

  init() {
    this.apply();
    const o = { owner: 'accessibility' };
    bus.on(
      EVENTS.WAVE_START,
      (e) => {
        this.caption('waveStart');
        if (e.overlord) setTimeout(() => this.caption('overlordRoar'), 6000);
        else if (e.boss) setTimeout(() => this.caption('bossRoar'), 4000);
      },
      o,
    );
    bus.on(EVENTS.WAVE_END, () => this.caption('waveEnd'), o);
    bus.on(EVENTS.GRENADE, () => setTimeout(() => this.caption('explosion'), 1600), o);
    bus.on(EVENTS.BARREL, () => this.caption('explosion'), o);
    bus.on('x:lightning', () => setTimeout(() => this.caption('thunder'), 800), o);
    bus.on('x:airdropSpawn', () => this.caption('airdrop'), o);
    let lowWarned = false;
    bus.on(
      EVENTS.PLAYER_DAMAGED,
      (e) => {
        if (e.hp < 25 && !lowWarned) {
          lowWarned = true;
          this.caption('lowHp');
        }
        if (e.hp > 50) lowWarned = false;
      },
      o,
    );
    bus.on(EVENTS.GAME_START, () => this.apply(), o);
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.accessibility = accessibility;
}
