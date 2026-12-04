// =============================================================================
// Таблица рекордов
// -----------------------------------------------------------------------------
// Каждый завершённый забег записывается в локальную таблицу (до 100 строк,
// сортировка по очкам). Отдельно хранятся лучшие показатели для каждой пары
// «режим + сложность», чтобы на экране итогов можно было сказать
// «Новый рекорд!» или «3-е место».
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';

export const MAX_RECORDS = 100;

/** Сравнение строк таблицы: очки, затем волна, затем время (меньше — лучше). */
export function compareRecords(a, b) {
  return b.score - a.score || b.wave - a.wave || a.time - b.time;
}

/** Вставка с ограничением длины. Возвращает место (1..), или 0 если не попал (чистая функция). */
export function insertRecord(list, row, max = MAX_RECORDS) {
  list.push(row);
  list.sort(compareRecords);
  if (list.length > max) list.length = max;
  const i = list.indexOf(row);
  return i >= 0 ? i + 1 : 0;
}

/** Фильтр таблицы. */
export function filterRecords(list, { mode = 'all', diff = 'all', map = 'all' } = {}) {
  return list.filter(
    (r) =>
      (mode === 'all' || r.mode === mode) &&
      (diff === 'all' || r.diff === diff) &&
      (map === 'all' || r.map === map),
  );
}

export const records = {
  map: '',
  last: null,

  list() {
    return profile.data.records;
  },

  best(mode, diff) {
    return filterRecords(this.list(), { mode, diff })[0] || null;
  },

  onGameOver(e) {
    const s = e.stats || {};
    if (!(e.wave >= 1) || (s.time || 0) < 5) return;
    const row = {
      t: Date.now(),
      mode: e.mode || 'survival',
      diff: e.diffKey || 'normal',
      map: this.map || '',
      wave: e.wave || 0,
      kills: s.kills || 0,
      heads: s.headshots || 0,
      acc: s.shots ? Math.round((s.hits / s.shots) * 100) : 0,
      score: s.score || 0,
      time: Math.round(s.time || 0),
      op: window.ZS?.operations?.active?.id || '',
      title: profile.data.cosmetics?.title || '',
      reason: e.reason || 'death',
    };
    const prevBest = this.best(row.mode, row.diff);
    const place = insertRecord(this.list(), row);
    const sameRank = filterRecords(this.list(), { mode: row.mode, diff: row.diff }).indexOf(row) + 1;
    this.last = { row, place, sameRank, newBest: !prevBest || compareRecords(row, prevBest) < 0 };
    profile.save();
    e.extra = e.extra || [];
    if (this.last.newBest && prevBest) {
      e.extra.push({
        label: 'Рекорд',
        value: `Новый! (было ${prevBest.score.toLocaleString('ru-RU')})`,
        accent: true,
      });
      toast({
        kind: 'gold',
        icon: 'trophy',
        title: 'Новый рекорд',
        text: `${row.score.toLocaleString('ru-RU')} очков`,
      });
    } else if (sameRank > 0 && sameRank <= 10) {
      e.extra.push({ label: 'Место в таблице', value: `${sameRank}-е` });
    }
    bus.emit('x:record', this.last);
  },

  clear() {
    profile.data.records = [];
    profile.save(0);
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'records' }) => bus.on(ev, (e) => void fn(e), opt);
    const o = { owner: 'records' };
    on(EVENTS.GAME_START, (e) => (this.map = e.map || ''), o);
    // приоритет выше, чем у операций, — чтобы успеть записать id операции
    on(EVENTS.GAME_OVER, (e) => this.onGameOver(e), { owner: 'records', prio: 20 });
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.records = this;
    }
  },
};
