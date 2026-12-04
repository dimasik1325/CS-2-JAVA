// =============================================================================
// Данные: убежище — объекты базы и их уровни
// -----------------------------------------------------------------------------
// Каждый объект улучшается до 5 уровня за кредиты и материалы. Уровень любого
// объекта не может превышать уровень Штаба. Эффекты действуют во всех забегах
// (в том числе в операциях) и подключаются через каналы модификаторов.
//
// Поле effects(level) возвращает список эффектов:
//   { mul: 'channel', v }   — множитель канала
//   { add: 'channel', v }   — прибавка канала
//   { start: 'medkits'|'grenades'|'armor', v } — снаряжение в начале забега
//   { produce: { credits, scrap, ... } } — производство в час (склад/теплица)
//   { discount: x }         — скидка в мастерской
// =============================================================================

export const MAX_FACILITY_LEVEL = 5;

/** Базовая стоимость: кредиты и материалы растут с уровнем. */
function costCurve(base, mats, level) {
  const k = Math.pow(level, 1.6);
  const out = { credits: Math.round((base * k) / 50) * 50 };
  for (const [id, v] of Object.entries(mats)) out[id] = Math.round(v * k);
  return out;
}

export const FACILITIES = [
  {
    id: 'hq',
    name: 'Штаб',
    icon: 'house',
    color: '#c6f432',
    desc: 'Сердце убежища: карты, рация и планы обороны. Уровень штаба ограничивает уровень остальных объектов.',
    flavor: [
      'Пара столов и карта района на стене.',
      'Радиостанция и дежурный у входа.',
      'Укреплённые окна и запасной генератор.',
      'Командный пункт с видеонаблюдением.',
      'Настоящая крепость посреди мёртвого города.',
    ],
    cost: (l) => costCurve(600, { scrap: 18, tech: 4 }, l),
    effects: (l) => [{ mul: 'xpGain', v: 1 + 0.02 * l }],
    effectText: (l) => `Опыт +${2 * l}% · лимит уровня объектов: ${Math.max(1, l)}`,
  },
  {
    id: 'armory',
    name: 'Оружейная',
    icon: 'crosshair',
    color: '#ffb547',
    desc: 'Верстак для чистки и пристрелки оружия. Ухоженный ствол бьёт кучнее и перезаряжается быстрее.',
    flavor: [
      'Ящик с ветошью и маслом.',
      'Верстак с тисками.',
      'Стойки для оружия и набор инструментов.',
      'Пристрелочный станок.',
      'Мастерская оружейника с запасом деталей.',
    ],
    cost: (l) => costCurve(500, { scrap: 22, chem: 6 }, l),
    effects: (l) => [
      { mul: 'reloadTime', v: 1 - 0.03 * l },
      { mul: 'spread', v: 1 - 0.03 * l },
    ],
    effectText: (l) => `Перезарядка −${3 * l}% · разброс −${3 * l}%`,
  },
  {
    id: 'infirmary',
    name: 'Лазарет',
    icon: 'cross',
    color: '#ff6b6b',
    desc: 'Койки, капельницы и запас медикаментов. С 3-го уровня в каждый забег выдаётся аптечка.',
    flavor: [
      'Раскладушка и аптечка первой помощи.',
      'Две койки и запас бинтов.',
      'Капельницы и холодильник для лекарств.',
      'Операционный стол.',
      'Полевой госпиталь с собственным врачом.',
    ],
    cost: (l) => costCurve(550, { bio: 16, chem: 8 }, l),
    effects: (l) => {
      const e = [{ mul: 'healing', v: 1 + 0.06 * l }];
      if (l >= 3) e.push({ start: 'medkits', v: l >= 5 ? 2 : 1 });
      return e;
    },
    effectText: (l) =>
      `Лечение +${6 * l}%${l >= 3 ? ` · +${l >= 5 ? 2 : 1} аптечка в начале забега` : ' · аптечка в забег с 3 ур.'}`,
  },
  {
    id: 'range',
    name: 'Тир',
    icon: 'target',
    color: '#67c6ff',
    desc: 'Мишени во дворе. Регулярные тренировки — и пули сами находят голову.',
    flavor: [
      'Пустые банки на заборе.',
      'Фанерные мишени.',
      'Подвижные мишени на тросе.',
      'Стрелковая галерея.',
      'Полноценный тренировочный полигон.',
    ],
    cost: (l) => costCurve(500, { scrap: 14, tech: 6 }, l),
    effects: (l) => [
      { mul: 'headshotDamage', v: 1 + 0.03 * l },
      { mul: 'adsSpeed', v: 1 + 0.05 * l },
    ],
    effectText: (l) => `Урон в голову +${3 * l}% · прицеливание +${5 * l}%`,
  },
  {
    id: 'gym',
    name: 'Спортзал',
    icon: 'zap',
    color: '#ff7ad9',
    desc: 'Турник, штанга и беговая дорожка на генераторе. Выносливость решает, кто уйдёт от толпы.',
    flavor: [
      'Турник в дверном проёме.',
      'Гантели и скамья.',
      'Штанга и боксёрская груша.',
      'Беговая дорожка на ручном генераторе.',
      'Зал, которому позавидовал бы спецназ.',
    ],
    cost: (l) => costCurve(450, { scrap: 16, bio: 6 }, l),
    effects: (l) => [
      { add: 'maxHp', v: 5 * l },
      { mul: 'staminaDrain', v: 1 - 0.06 * l },
    ],
    effectText: (l) => `Здоровье +${5 * l} · расход выносливости −${6 * l}%`,
  },
  {
    id: 'workshop',
    name: 'Мастерская',
    icon: 'settings',
    color: '#b8c0c8',
    desc: 'Станки и инструменты для крафта. Открывает новые рецепты и снижает расход материалов.',
    flavor: [
      'Ящик с инструментами.',
      'Верстак и паяльник.',
      'Сверлильный станок.',
      'Токарный станок и сварка.',
      'Цех полного цикла.',
    ],
    cost: (l) => costCurve(450, { scrap: 20, tech: 8 }, l),
    effects: (l) => [{ discount: 0.05 * l }],
    effectText: (l) => `Материалы в мастерской −${5 * l}% · открыто рецептов уровня ≤${l}`,
  },
  {
    id: 'storage',
    name: 'Склад',
    icon: 'backpack',
    color: '#ffd56b',
    desc: 'Мародёры приносят на склад всё, что найдут. Добыча копится, пока вас нет (до 12 часов).',
    flavor: [
      'Пара полок в подвале.',
      'Стеллажи и учёт.',
      'Отряд мародёров на окладе.',
      'Грузовик для дальних вылазок.',
      'Торговая точка с выходом на Сэма.',
    ],
    cost: (l) => costCurve(500, { scrap: 18, chem: 4, tech: 4 }, l),
    effects: (l) => [
      { mul: 'moneyGain', v: 1 + 0.02 * l },
      {
        produce: { credits: 25 * l, scrap: 2 * l, chem: l >= 2 ? l : 0, tech: l >= 3 ? Math.ceil(l / 2) : 0 },
      },
    ],
    effectText: (l) => `Деньги в забеге +${2 * l}% · ${25 * l} кр./ч и материалы`,
  },
  {
    id: 'tower',
    name: 'Радиовышка',
    icon: 'radio',
    color: '#9aa8ff',
    desc: 'Антенна на крыше. Сокол чаще сбрасывает припасы, а штаб заранее предупреждает о волнах.',
    flavor: [
      'Антенна из проволоки.',
      'Армейская рация.',
      'Мачта на крыше.',
      'Ретранслятор с резервным питанием.',
      'Узел связи всего сектора.',
    ],
    cost: (l) => costCurve(550, { tech: 12, scrap: 10 }, l),
    effects: (l) => [
      { mul: 'dropChance', v: 1 + 0.05 * l },
      { mul: 'intermission', v: 1 + 0.06 * l },
    ],
    effectText: (l) => `Шанс трофеев +${5 * l}% · передышка между волнами +${6 * l}%`,
  },
  {
    id: 'garden',
    name: 'Теплица',
    icon: 'heart',
    color: '#7be08a',
    desc: 'Овощи на крыше и травы для отваров. Нормальная еда — лучшее лекарство.',
    flavor: [
      'Ящики с землёй на подоконнике.',
      'Грядки на крыше.',
      'Теплица из старых окон.',
      'Гидропоника на генераторе.',
      'Ферма, кормящая весь квартал.',
    ],
    cost: (l) => costCurve(400, { bio: 14, scrap: 8 }, l),
    effects: (l) => [{ add: 'hpRegen', v: 0.2 * l }, { produce: { bio: 2 * l } }],
    effectText: (l) => `Регенерация +${(0.2 * l).toFixed(1).replace('.', ',')} HP/с вне боя · ${2 * l} био/ч`,
  },
];

export const FACILITY_MAP = Object.fromEntries(FACILITIES.map((f) => [f.id, f]));

/** Предельный уровень объекта при данном уровне штаба. */
export function levelCap(facId, hqLevel) {
  if (facId === 'hq') return MAX_FACILITY_LEVEL;
  return Math.max(1, Math.min(MAX_FACILITY_LEVEL, hqLevel || 0));
}

/**
 * Можно ли улучшить объект (чистая функция).
 * @param {{[id:string]:number}} levels уровни объектов
 * @returns {{ok:boolean, reason?:string, cost?:object}}
 */
export function canBuild(facId, levels, credits, mats) {
  const f = FACILITY_MAP[facId];
  if (!f) return { ok: false, reason: 'Нет такого объекта' };
  const cur = levels?.[facId] || 0;
  if (cur >= MAX_FACILITY_LEVEL) return { ok: false, reason: 'Максимальный уровень' };
  if (cur + 1 > levelCap(facId, levels?.hq || 0))
    return { ok: false, reason: `Нужен Штаб ${cur + 1} уровня` };
  const cost = f.cost(cur + 1);
  if ((credits || 0) < cost.credits) return { ok: false, reason: 'Не хватает кредитов', cost };
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'credits') continue;
    if ((mats?.[k] || 0) < v) return { ok: false, reason: 'Не хватает материалов', cost };
  }
  return { ok: true, cost };
}

/** Производство в час по уровням объектов. */
export function productionPerHour(levels) {
  const out = { credits: 0, scrap: 0, chem: 0, tech: 0, bio: 0 };
  for (const f of FACILITIES) {
    const l = levels?.[f.id] || 0;
    if (!l) continue;
    for (const e of f.effects(l)) {
      if (!e.produce) continue;
      for (const [k, v] of Object.entries(e.produce)) out[k] = (out[k] || 0) + v;
    }
  }
  return out;
}

/** Предел накопления производства (часов). */
export const PRODUCTION_CAP_H = 12;

/**
 * Накопленное производство за время (чистая функция).
 * @param {number} ms прошедшее время
 */
export function accrued(levels, ms) {
  const h = Math.max(0, Math.min(PRODUCTION_CAP_H, ms / 3600000));
  const per = productionPerHour(levels);
  const out = {};
  for (const [k, v] of Object.entries(per)) out[k] = Math.floor(v * h);
  return out;
}

/** Общий «уровень убежища» — сумма уровней объектов. */
export function baseScore(levels) {
  return FACILITIES.reduce((s, f) => s + (levels?.[f.id] || 0), 0);
}

export const BASE_MAX_SCORE = FACILITIES.length * MAX_FACILITY_LEVEL;
