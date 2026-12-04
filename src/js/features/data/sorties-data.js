// =============================================================================
// Данные: вылазки — ежедневное и еженедельное испытание с фиксированными
// условиями для всех игроков
// -----------------------------------------------------------------------------
// Условия вылазки (сложность, набор мутаторов, цель по волнам, награда)
// детерминированно выводятся из ключа дня/недели, поэтому у всех игроков в один
// день одинаковое испытание. Попыток сколько угодно, засчитывается лучшая;
// награда выдаётся один раз — когда впервые достигнута цель.
// =============================================================================

import { Rng } from '../core/rng.js';
import { MUTATORS, MUTATOR_MAP, conflictOf, totalBonus } from './mutators-data.js';

/** Вид вылазки. */
export const SORTIE_KINDS = {
  daily: {
    id: 'daily',
    name: 'Вылазка дня',
    icon: 'clock',
    color: '#c6f432',
    mutators: 2,
    diffs: [
      ['normal', 3],
      ['hard', 2],
    ],
    goal: [8, 13],
    reward: { credits: 400, xp: 2500, mats: 12 },
    desc: 'Короткое испытание на один день. Условия одинаковы для всех.',
  },
  weekly: {
    id: 'weekly',
    name: 'Нашествие недели',
    icon: 'skull',
    color: '#ff6b6b',
    mutators: 4,
    diffs: [
      ['hard', 3],
      ['nightmare', 1],
    ],
    goal: [14, 20],
    reward: { credits: 1800, xp: 9000, mats: 45 },
    desc: 'Тяжёлое испытание на всю неделю: больше мутаторов, выше цель, щедрее награда.',
  },
};

/** Мутаторы, которые могут выпасть в вылазке (только «испытания»). */
export const SORTIE_POOL = MUTATORS.filter((m) => m.group === 'hard').map((m) => m.id);

/** Названия-позывные вылазок: выбираются по сиду. */
export const SORTIE_NAMES = [
  'Чёрный вторник',
  'Ржавый рассвет',
  'Тихий квартал',
  'Мокрый асфальт',
  'Горячая линия',
  'Последний трамвай',
  'Пустая аптека',
  'Красный сигнал',
  'Глухая ночь',
  'Битое стекло',
  'Холодный чай',
  'Сломанный компас',
  'Белый шум',
  'Ночная смена',
  'Сорванный кордон',
  'Пепельная среда',
  'Долгий выдох',
  'Шёпот подземки',
  'Последний патрон',
  'Седьмая волна',
  'Лунный двор',
  'Серая зона',
  'Запертый подъезд',
  'Мёртвый эфир',
];

/** Взвешенный выбор из пар [значение, вес]. */
function weighted(rng, pairs) {
  const total = pairs.reduce((s, p) => s + p[1], 0);
  let x = rng.float() * total;
  for (const [v, w] of pairs) {
    x -= w;
    if (x <= 0) return v;
  }
  return pairs[pairs.length - 1][0];
}

/**
 * Условия вылазки (чистая функция).
 * @param {'daily'|'weekly'} kind
 * @param {string} key ключ дня ('2026-11-29') или недели ('2026-W48')
 */
export function makeSortie(kind, key) {
  const K = SORTIE_KINDS[kind];
  if (!K) return null;
  const rng = new Rng(`sortie:${kind}:${key}`);
  const diff = weighted(rng, K.diffs);
  const pool = [...SORTIE_POOL];
  const muts = [];
  let guard = 0;
  while (muts.length < K.mutators && pool.length && guard++ < 50) {
    const i = Math.floor(rng.float() * pool.length);
    const id = pool.splice(i, 1)[0];
    // «Ночной кошмар» — только в еженедельной, и не вместе с похожими по смыслу
    if (id === 'nightmare' && kind === 'daily') continue;
    if (conflictOf(id, muts)) continue;
    muts.push(id);
  }
  const goal = rng.int(K.goal[0], K.goal[1]);
  const bonus = totalBonus(muts);
  const k = 1 + Math.max(0, bonus) * 0.5 + (diff === 'nightmare' ? 0.5 : diff === 'hard' ? 0.2 : 0);
  return {
    kind,
    key,
    id: `${kind}:${key}`,
    name: rng.pick(SORTIE_NAMES),
    diff,
    mutators: muts,
    goal,
    bonus,
    reward: {
      credits: Math.round((K.reward.credits * k) / 10) * 10,
      xp: Math.round((K.reward.xp * k) / 100) * 100,
      mats: Math.round(K.reward.mats * k),
    },
  };
}

/** Доли материалов в награде: лома больше всего, электроники меньше. */
export const MAT_WEIGHTS = [
  ['scrap', 40],
  ['chem', 25],
  ['bio', 20],
  ['tech', 15],
];

/** Разложить материалы награды по видам (детерминированно по сиду). */
export function sortieMats(sortie) {
  const rng = new Rng(`mats:${sortie.id}`);
  const out = { scrap: 0, chem: 0, tech: 0, bio: 0 };
  for (let i = 0; i < sortie.reward.mats; i++) out[weighted(rng, MAT_WEIGHTS)]++;
  return out;
}

/** Текст условий вылазки. */
export function sortieRulesText(s) {
  return s.mutators.map((id) => MUTATOR_MAP[id]?.name || id).join(' · ');
}

/** Сколько дней подряд выполнена вылазка дня (по истории). */
export function dailyStreak(history, todayKey, prevKey) {
  let n = 0;
  let key = history[todayKey]?.done ? todayKey : prevKey(todayKey);
  while (key && history[key]?.done) {
    n++;
    key = prevKey(key);
  }
  return n;
}

/** Предыдущий день для ключа 'YYYY-MM-DD'. */
export function prevDay(key) {
  const d = new Date(key + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Сколько записей истории хранить. */
export const SORTIE_HISTORY = 30;
