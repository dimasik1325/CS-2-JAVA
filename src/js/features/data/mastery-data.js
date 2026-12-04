// =============================================================================
// Данные: мастерство оружия и камуфляжи
// -----------------------------------------------------------------------------
// У каждого оружия 8 уровней мастерства (по числу убийств). Каждый уровень
// открывает камуфляж и даёт опыт. «Золото» требует максимального мастерства и
// выстрелов в голову, «Алмаз» — золото на трёх видах оружия одной категории,
// «Тёмная материя» — алмаз в трёх категориях.
// Камуфляж — это окраска материалов модели в руках (цвет, металл, свечение);
// текстуры моделей сохраняются, поэтому камуфляж работает для любых GLB.
// =============================================================================

/** Пороги убийств для уровней мастерства 1..8. */
export const MASTERY_KILLS = [25, 75, 150, 300, 500, 800, 1200, 1800];
export const MASTERY_MAX = MASTERY_KILLS.length;

/** Для холодного оружия пороги ниже — убийства ножом даются труднее. */
export const MASTERY_KILLS_MELEE = [10, 30, 60, 120, 200, 320, 480, 700];

/** Награда за уровень мастерства. */
export function masteryReward(level) {
  return { xp: 150 + level * 100, credits: level % 2 === 0 ? 50 * level : 0 };
}

export const GOLD_HEADSHOTS = 150;
export const GOLD_HEADSHOTS_MELEE = 0;
export const DIAMOND_GOLDS = 3;
export const DARK_DIAMONDS = 3;

/**
 * Камуфляжи.
 *  tint     — множитель цвета (0xRRGGBB), mix — доля смешивания с исходным цветом
 *  metal/rough — металличность/шероховатость (если заданы)
 *  emissive — цвет свечения, glow — сила
 *  anim     — 'pulse' | 'hue' | 'shimmer' (анимация каждый кадр)
 *  req      — { level } | { gold:true } | { diamond:true } | { dark:true }
 */
export const CAMOS = [
  { id: 'none', name: 'Заводской', desc: 'Исходная окраска', req: {} },
  {
    id: 'urban',
    name: 'Городской',
    desc: 'Серый бетон и асфальт',
    tint: 0x8a9096,
    mix: 0.55,
    rough: 0.8,
    req: { level: 1 },
  },
  {
    id: 'desert',
    name: 'Пустыня',
    desc: 'Песочный хаки',
    tint: 0xc9a66b,
    mix: 0.6,
    rough: 0.85,
    req: { level: 2 },
  },
  {
    id: 'woodland',
    name: 'Лес',
    desc: 'Тёмно-зелёная олива',
    tint: 0x5d7040,
    mix: 0.6,
    rough: 0.85,
    req: { level: 3 },
  },
  {
    id: 'arctic',
    name: 'Арктика',
    desc: 'Белый зимний окрас',
    tint: 0xe8eef2,
    mix: 0.65,
    rough: 0.7,
    req: { level: 4 },
  },
  {
    id: 'crimson',
    name: 'Багровый',
    desc: 'Цвет запёкшейся крови',
    tint: 0x9c1f1f,
    mix: 0.7,
    rough: 0.55,
    req: { level: 5 },
  },
  {
    id: 'cobalt',
    name: 'Кобальт',
    desc: 'Глубокий синий металлик',
    tint: 0x2a4fb0,
    mix: 0.7,
    metal: 0.7,
    rough: 0.35,
    req: { level: 6 },
  },
  {
    id: 'toxic',
    name: 'Токсин',
    desc: 'Ядовито-зелёный со свечением',
    tint: 0x6fdc2a,
    mix: 0.6,
    emissive: 0x3bff1a,
    glow: 0.18,
    anim: 'pulse',
    req: { level: 7 },
  },
  {
    id: 'carbon',
    name: 'Карбон',
    desc: 'Матовый чёрный композит',
    tint: 0x1d1f22,
    mix: 0.85,
    rough: 0.45,
    metal: 0.25,
    req: { level: 8 },
  },
  {
    id: 'gold',
    name: 'Золото',
    desc: 'Полированное золото',
    tint: 0xffcf5a,
    mix: 0.9,
    metal: 1,
    rough: 0.22,
    req: { gold: true },
  },
  {
    id: 'diamond',
    name: 'Алмаз',
    desc: 'Искрящийся бело-голубой',
    tint: 0xd8f4ff,
    mix: 0.85,
    metal: 0.9,
    rough: 0.08,
    emissive: 0x9ee8ff,
    glow: 0.12,
    anim: 'shimmer',
    req: { diamond: true },
  },
  {
    id: 'dark',
    name: 'Тёмная материя',
    desc: 'Переливающаяся бездна',
    tint: 0x2a1450,
    mix: 0.9,
    metal: 0.8,
    rough: 0.2,
    emissive: 0x7a3cff,
    glow: 0.35,
    anim: 'hue',
    req: { dark: true },
  },
];
export const CAMO_MAP = Object.fromEntries(CAMOS.map((c) => [c.id, c]));

/** Пороги для оружия (чистая функция). */
export function killsTable(cat) {
  return cat === 'melee' ? MASTERY_KILLS_MELEE : MASTERY_KILLS;
}

/** Уровень мастерства по убийствам. */
export function masteryLevel(kills, cat) {
  const t = killsTable(cat);
  let l = 0;
  while (l < t.length && kills >= t[l]) l++;
  return l;
}

/** Прогресс до следующего уровня { level, into, need, frac }. */
export function masteryProgress(kills, cat) {
  const t = killsTable(cat);
  const level = masteryLevel(kills, cat);
  if (level >= t.length) return { level, into: 0, need: 0, frac: 1 };
  const prev = level ? t[level - 1] : 0;
  return { level, into: kills - prev, need: t[level] - prev, frac: (kills - prev) / (t[level] - prev) };
}

/** Описание условия камуфляжа. */
export function camoReqText(c, cat) {
  const r = c.req || {};
  if (r.level) return `Мастерство ${r.level} (${killsTable(cat)[r.level - 1]} убийств)`;
  if (r.gold)
    return cat === 'melee'
      ? `Максимальное мастерство`
      : `Максимальное мастерство и ${GOLD_HEADSHOTS} выстрелов в голову`;
  if (r.diamond) return `«Золото» на ${DIAMOND_GOLDS} видах оружия этой категории`;
  if (r.dark) return `«Алмаз» в ${DARK_DIAMONDS} категориях оружия`;
  return 'Доступен сразу';
}

/** Названия категорий. */
export const CAT_NAMES = {
  melee: 'Холодное',
  pistol: 'Пистолеты',
  smg: 'Пистолеты-пулемёты',
  shotgun: 'Дробовики',
  rifle: 'Винтовки',
  heavy: 'Тяжёлое',
};
export const CAT_ORDER = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy', 'melee'];
