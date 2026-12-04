// =============================================================================
// Данные: трофеи (материалы), рецепты мастерской и бустеры
// -----------------------------------------------------------------------------
// Заражённые оставляют материалы. Они копятся в «рюкзаке забега» и переносятся
// на склад убежища по окончании забега: целиком при обычной гибели, наполовину
// при провале операции. На материалы строятся объекты убежища и крафтятся
// припасы и бустеры.
// =============================================================================

export const MATERIALS = [
  {
    id: 'scrap',
    name: 'Металлолом',
    short: 'Лом',
    icon: 'settings',
    color: '#b8c0c8',
    desc: 'Гвозди, болты, обрезки арматуры. Основа любого ремонта и любой самоделки.',
  },
  {
    id: 'chem',
    name: 'Химикаты',
    short: 'Хим',
    icon: 'flame',
    color: '#ffb547',
    desc: 'Растворители, удобрения, аккумуляторная кислота. Из этого делают взрывчатку и стимуляторы.',
  },
  {
    id: 'tech',
    name: 'Электроника',
    short: 'Тех',
    icon: 'radio',
    color: '#67c6ff',
    desc: 'Платы, провода, батарейки. Без неё не работает ни одна рация и ни один прицел.',
  },
  {
    id: 'bio',
    name: 'Биообразцы',
    short: 'Био',
    icon: 'biohazard',
    color: '#c6f432',
    desc: 'Ткани заражённых. Лаборатория Орловой платит за них медикаментами.',
  },
];

export const MATERIAL_MAP = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));
export const MATERIAL_IDS = MATERIALS.map((m) => m.id);

/** Пустой набор материалов. */
export function emptyBag() {
  return { scrap: 0, chem: 0, tech: 0, bio: 0 };
}

/**
 * Таблица добычи по типам заражённых: шанс выпадения и что именно выпадает.
 * roll — [материал, вес, мин, макс]. Боссы выдают гарантированный набор.
 */
export const LOOT_TABLE = {
  walker: {
    chance: 0.18,
    roll: [
      ['scrap', 6, 1, 2],
      ['bio', 2, 1, 1],
    ],
  },
  runner: {
    chance: 0.2,
    roll: [
      ['scrap', 4, 1, 2],
      ['bio', 3, 1, 1],
    ],
  },
  crawler: {
    chance: 0.18,
    roll: [
      ['scrap', 3, 1, 1],
      ['bio', 4, 1, 2],
    ],
  },
  spitter: {
    chance: 0.3,
    roll: [
      ['chem', 5, 1, 2],
      ['bio', 3, 1, 1],
    ],
  },
  bloater: {
    chance: 0.35,
    roll: [
      ['chem', 6, 1, 3],
      ['bio', 2, 1, 2],
    ],
  },
  armored: {
    chance: 0.35,
    roll: [
      ['scrap', 5, 2, 4],
      ['tech', 2, 1, 1],
    ],
  },
  brute: {
    chance: 0.45,
    roll: [
      ['scrap', 4, 2, 4],
      ['bio', 4, 2, 3],
    ],
  },
  leaper: {
    chance: 0.28,
    roll: [
      ['bio', 5, 1, 2],
      ['scrap', 2, 1, 2],
    ],
  },
  screamer: {
    chance: 0.4,
    roll: [
      ['tech', 4, 1, 2],
      ['bio', 3, 1, 2],
    ],
  },
  toxic: {
    chance: 0.45,
    roll: [
      ['chem', 6, 2, 3],
      ['bio', 3, 1, 2],
    ],
  },
  police: {
    chance: 0.35,
    roll: [
      ['tech', 5, 1, 2],
      ['scrap', 3, 1, 2],
    ],
  },
  skeleton: {
    chance: 0.2,
    roll: [
      ['scrap', 4, 1, 2],
      ['chem', 2, 1, 1],
    ],
  },
  nurse: {
    chance: 0.4,
    roll: [
      ['bio', 4, 1, 2],
      ['chem', 4, 1, 2],
    ],
  },
  burning: {
    chance: 0.4,
    roll: [
      ['chem', 6, 1, 3],
      ['scrap', 2, 1, 2],
    ],
  },
  butcher: {
    chance: 0.6,
    roll: [
      ['scrap', 4, 3, 5],
      ['bio', 4, 2, 4],
    ],
  },
  boss: { chance: 1, guaranteed: { scrap: 12, chem: 6, tech: 6, bio: 10 } },
  overlord: { chance: 1, guaranteed: { scrap: 25, chem: 15, tech: 15, bio: 25 } },
};

/** Доля трофеев, которая сохраняется при провале операции. */
export const FAIL_KEEP = 0.5;

/** Предел рюкзака забега по каждому материалу (чтобы фарм не ломал экономику). */
export const RUN_BAG_CAP = 400;

/**
 * Бросок добычи (чистая функция): rand — функция [0..1).
 * @returns {{[mat:string]:number}|null}
 */
/**
 * Бросок трофеев за убийство (чистая функция).
 * @param mult множитель добычи: и шанса, и гарантированного набора боссов
 * @param chanceMult множитель только шанса выпадения (канал dropChance: радиовышка,
 *   события, мутатор «Пустые карманы») — на гарантированный набор не влияет
 */
export function rollLoot(type, rand = Math.random, mult = 1, chanceMult = 1) {
  const t = LOOT_TABLE[type] || LOOT_TABLE.walker;
  if (t.guaranteed) {
    const out = {};
    for (const [k, v] of Object.entries(t.guaranteed)) out[k] = Math.max(1, Math.round(v * mult));
    return out;
  }
  if (rand() >= Math.min(1, t.chance * mult * Math.max(0, chanceMult))) return null;
  const total = t.roll.reduce((s, r) => s + r[1], 0);
  let x = rand() * total;
  for (const [mat, w, min, max] of t.roll) {
    x -= w;
    if (x <= 0) return { [mat]: min + Math.floor(rand() * (max - min + 1)) };
  }
  const [mat, , min] = t.roll[t.roll.length - 1];
  return { [mat]: min };
}

/** Сложить наборы материалов (мутирует a). */
export function addBag(a, b, k = 1, cap = Infinity) {
  for (const id of MATERIAL_IDS) {
    if (!b?.[id]) continue;
    a[id] = Math.min(cap, (a[id] || 0) + Math.floor(b[id] * k));
  }
  return a;
}

/** Хватает ли материалов. */
export function hasBag(have, cost) {
  for (const id of MATERIAL_IDS) if ((cost?.[id] || 0) > (have?.[id] || 0)) return false;
  return true;
}

/** Списать материалы (мутирует have). */
export function takeBag(have, cost) {
  for (const id of MATERIAL_IDS) if (cost?.[id]) have[id] = Math.max(0, (have[id] || 0) - cost[id]);
  return have;
}

/** Сумма всех материалов. */
export function bagTotal(b) {
  return MATERIAL_IDS.reduce((s, id) => s + (b?.[id] || 0), 0);
}

/** Применить скидку к стоимости (округление вверх, минимум 1 для ненулевых). */
export function discountBag(cost, discount) {
  const out = {};
  for (const id of MATERIAL_IDS) {
    if (!cost?.[id]) continue;
    out[id] = Math.max(1, Math.ceil(cost[id] * (1 - discount)));
  }
  return out;
}

// -----------------------------------------------------------------------------
// Рецепты мастерской
// -----------------------------------------------------------------------------
// kind: 'supply' — сразу в снаряжение (с учётом лимитов ядра),
//       'booster' — на склад бустеров, активируется перед забегом.
// workshop — минимальный уровень мастерской.

export const RECIPES = [
  {
    id: 'medkit',
    kind: 'supply',
    name: 'Аптечка',
    icon: 'cross',
    desc: 'Бинты, жгут и шприц-тюбик. Восстанавливает здоровье в бою.',
    cost: { scrap: 3, bio: 4 },
    give: { medkits: 1 },
    workshop: 0,
  },
  {
    id: 'grenade',
    kind: 'supply',
    name: 'Граната',
    icon: 'bomb',
    desc: 'Корпус из обрезка трубы и самодельная начинка. Работает не хуже заводской.',
    cost: { scrap: 5, chem: 4 },
    give: { grenades: 1 },
    workshop: 0,
  },
  {
    id: 'armor',
    kind: 'supply',
    name: 'Бронежилет',
    icon: 'shield',
    desc: 'Стальные пластины в разгрузке. Поглощает часть урона.',
    cost: { scrap: 12, tech: 3 },
    give: { armor: 1 },
    workshop: 1,
  },
  {
    id: 'b_xp',
    kind: 'booster',
    name: 'Полевой дневник',
    icon: 'star',
    desc: 'Опыт за следующий забег ×1,25.',
    cost: { chem: 6, bio: 8 },
    effect: { xpGain: 1.25 },
    workshop: 1,
  },
  {
    id: 'b_cash',
    kind: 'booster',
    name: 'Контракт Сэма',
    icon: 'coins',
    desc: 'Деньги за следующий забег ×1,2.',
    cost: { scrap: 14, tech: 4 },
    effect: { moneyGain: 1.2 },
    workshop: 1,
  },
  {
    id: 'b_iron',
    kind: 'booster',
    name: 'Кевларовая подкладка',
    icon: 'shield',
    desc: 'Получаемый урон −10% на один забег.',
    cost: { scrap: 12, bio: 5 },
    effect: { damageTaken: 0.9 },
    workshop: 2,
  },
  {
    id: 'b_hunter',
    kind: 'booster',
    name: 'Коллиматор',
    icon: 'crosshair',
    desc: 'Урон в голову +15% на один забег.',
    cost: { tech: 6, chem: 4 },
    effect: { headshotDamage: 1.15 },
    workshop: 2,
  },
  {
    id: 'b_loot',
    kind: 'booster',
    name: 'Набор для вскрытия',
    icon: 'backpack',
    desc: 'Трофеи с заражённых ×1,5 на один забег.',
    cost: { tech: 5, bio: 6 },
    effect: { salvage: 1.5 },
    workshop: 3,
  },
  {
    id: 'b_adren',
    kind: 'booster',
    name: 'Адреналин',
    icon: 'zap',
    desc: 'Скорость бега +6% и выносливость тратится на 25% медленнее.',
    cost: { chem: 8, bio: 4 },
    effect: { moveSpeed: 1.06, staminaDrain: 0.75 },
    workshop: 3,
  },
  {
    id: 'b_mag',
    kind: 'booster',
    name: 'Смазка для затворов',
    icon: 'refresh-cw',
    desc: 'Перезарядка на 12% быстрее на один забег.',
    cost: { chem: 5, scrap: 8, tech: 2 },
    effect: { reloadTime: 0.88 },
    workshop: 4,
  },
];

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
export const BOOSTER_IDS = RECIPES.filter((r) => r.kind === 'booster').map((r) => r.id);

/** Сколько одинаковых бустеров можно держать на складе. */
export const BOOSTER_STACK = 5;
/** Сколько бустеров можно активировать на один забег. */
export const BOOSTER_SLOTS = 2;

/** Текст эффекта бустера. */
export function effectText(effect) {
  const names = {
    xpGain: 'опыт',
    moneyGain: 'деньги',
    damageTaken: 'получаемый урон',
    headshotDamage: 'урон в голову',
    salvage: 'трофеи',
    moveSpeed: 'скорость',
    staminaDrain: 'расход выносливости',
    reloadTime: 'время перезарядки',
  };
  return Object.entries(effect || {})
    .map(([k, v]) => {
      const pct = Math.round((v - 1) * 100);
      return `${names[k] || k} ${pct > 0 ? '+' : ''}${pct}%`;
    })
    .join(', ');
}

// -----------------------------------------------------------------------------
// Обмен у Сэма: курс материалов (перевод одного в другой и продажа за кредиты)
// -----------------------------------------------------------------------------
export const TRADE = {
  /** Сколько единиц отдать за 1 единицу другого материала. */
  swapRate: 3,
  /** Цена продажи 1 единицы в кредитах. */
  sell: { scrap: 2, chem: 4, tech: 6, bio: 3 },
  /** Цена покупки 1 единицы за кредиты. */
  buy: { scrap: 8, chem: 15, tech: 22, bio: 12 },
};
