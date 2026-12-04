// =============================================================================
// Данные: контракты (охота за головами)
// -----------------------------------------------------------------------------
// Контракт — это задание от «заказчика» с наградой в кредитах и опыте.
// Одновременно доступно три контракта (по одному каждой сложности). Контракт
// с пометкой run должен быть выполнен за один забег (прогресс сбрасывается в
// начале забега), остальные копятся между забегами. Шаблоны параметризованы:
// генератор выбирает тип зомби/категорию оружия и масштабирует цель.
// =============================================================================

import { ZOMBIES, CATEGORY_NAMES } from './catalog.js';

/** Заказчики — для разнообразия текста и иконки в карточке. */
export const CLIENTS = [
  { id: 'hq', name: 'Штаб карантина', icon: 'radio', color: '#c6f432' },
  { id: 'doc', name: 'Доктор Орлова', icon: 'cross', color: '#67c6ff' },
  { id: 'trader', name: 'Барыга Сэм', icon: 'coins', color: '#ffc94a' },
  { id: 'hunter', name: 'Клуб охотников', icon: 'crosshair', color: '#ff8a4a' },
  { id: 'militia', name: 'Народное ополчение', icon: 'shield', color: '#a98bff' },
];

export const TIERS = {
  easy: { name: 'Простой', mult: 1, credits: 120, xp: 400, color: '#7ee0a0' },
  medium: { name: 'Средний', mult: 2.2, credits: 300, xp: 900, color: '#ffc94a' },
  hard: { name: 'Сложный', mult: 4, credits: 650, xp: 1800, color: '#ff6a5c' },
};
export const TIER_ORDER = ['easy', 'medium', 'hard'];

export const REROLL_COST = 100;
export const REFRESH_HOURS = 20;

const COMMON = ZOMBIES.filter((z) => !z.boss && z.id !== 'walker');
const CATS = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy'];

/**
 * Шаблоны. kind — тип счётчика (см. bounties.js), base — цель для простого
 * уровня (умножается на TIERS[tier].mult и округляется), param() — выбор
 * параметра генератором, text(goal, p) — формулировка, flavor — реплика заказчика.
 */
export const TEMPLATES = [
  {
    id: 'kill_type',
    kind: 'kill',
    base: 12,
    client: 'hunter',
    param: (rng) => rng.pick(COMMON).id,
    filter: (p) => ({ zombie: p }),
    text: (g, p) => `Убейте ${g} ${ZOMBIES.find((z) => z.id === p)?.plural || p}`,
    flavor: 'Нам нужны образцы. Много образцов.',
  },
  {
    id: 'kill_cat',
    kind: 'kill',
    base: 40,
    client: 'trader',
    param: (rng) => rng.pick(CATS),
    filter: (p) => ({ cat: p }),
    text: (g, p) => `${g} убийств: ${CATEGORY_NAMES[p]?.toLowerCase() || p}`,
    flavor: 'Покупатель хочет знать, как товар работает в деле.',
  },
  {
    id: 'kill_head',
    kind: 'kill',
    base: 25,
    client: 'hunter',
    filter: () => ({ head: true }),
    text: (g) => `${g} убийств в голову`,
    flavor: 'Чистая работа — одна пуля, один трофей.',
  },
  {
    id: 'kill_melee',
    kind: 'kill',
    base: 10,
    client: 'militia',
    filter: () => ({ melee: true }),
    text: (g) => `${g} убийств в ближнем бою`,
    flavor: 'Патроны на исходе. Покажи, что можно и без них.',
  },
  {
    id: 'kill_explosive',
    kind: 'kill',
    base: 12,
    client: 'militia',
    filter: () => ({ explosive: true }),
    text: (g) => `${g} убийств взрывами`,
    flavor: 'Сапёры просили проверить новую партию.',
  },
  {
    id: 'kill_far',
    kind: 'kill',
    base: 15,
    client: 'hunter',
    filter: () => ({ minDist: 30 }),
    text: (g) => `${g} убийств с дистанции от 30 м`,
    flavor: 'Держи их на расстоянии — так безопаснее.',
  },
  {
    id: 'kill_close',
    kind: 'kill',
    base: 20,
    client: 'trader',
    filter: () => ({ maxDist: 4 }),
    text: (g) => `${g} убийств в упор (до 4 м)`,
    flavor: 'Говорят, у тебя крепкие нервы. Докажи.',
  },
  {
    id: 'kill_any_run',
    kind: 'kill',
    run: true,
    base: 60,
    client: 'hq',
    filter: () => ({}),
    text: (g) => `${g} убийств за один забег`,
    flavor: 'Сектор нужно зачистить до рассвета.',
  },
  {
    id: 'boss',
    kind: 'boss',
    base: 1,
    tiers: ['medium', 'hard'],
    client: 'hq',
    text: (g) => `Уничтожьте босса ×${g}`,
    flavor: 'Титан снова на улицах. Штаб платит двойную ставку.',
  },
  {
    id: 'wave_run',
    kind: 'wave',
    run: true,
    base: 6,
    client: 'hq',
    text: (g) => `Доживите до волны ${g} в одном забеге`,
    flavor: 'Держите позицию, пока не подойдёт подкрепление.',
  },
  {
    id: 'flawless',
    kind: 'flawless',
    base: 2,
    client: 'doc',
    text: (g) => `${g} волн без получения урона`,
    flavor: 'Мне не хватает медикаментов. Постарайся не попадать под удар.',
  },
  {
    id: 'streak',
    kind: 'streak',
    run: true,
    base: 15,
    client: 'hunter',
    text: (g) => `Серия из ${g} убийств`,
    flavor: 'Клуб ценит тех, кто не останавливается.',
  },
  {
    id: 'money',
    kind: 'money',
    base: 3000,
    client: 'trader',
    text: (g) => `Заработайте $${g.toLocaleString('ru-RU')}`,
    flavor: 'Деньги не пахнут. Даже здесь.',
  },
  {
    id: 'airdrop',
    kind: 'airdrop',
    base: 2,
    client: 'hq',
    text: (g) => `Вскройте ${g} грузовых контейнера`,
    flavor: 'Грузы падают — а забирать их некому.',
  },
  {
    id: 'pickups',
    kind: 'pickup',
    base: 25,
    client: 'trader',
    text: (g) => `Подберите ${g} предметов`,
    flavor: 'Всё, что блестит, — неси ко мне.',
  },
  {
    id: 'nomedkit_run',
    kind: 'wave_nomed',
    run: true,
    base: 5,
    client: 'doc',
    text: (g) => `Доживите до волны ${g}, не используя аптечки`,
    flavor: 'Аптечки нужны раненым в лагере. Обойдись без них.',
  },
  {
    id: 'barrels',
    kind: 'barrel',
    base: 6,
    client: 'militia',
    text: (g) => `Подорвите ${g} бочек`,
    flavor: 'Лишняя бочка — лишний повод для фейерверка.',
  },
  {
    id: 'grenades',
    kind: 'grenade',
    base: 6,
    client: 'militia',
    text: (g) => `Бросьте ${g} гранат`,
    flavor: 'Склад ломится от гранат. Используй их.',
  },
  {
    id: 'event_waves',
    kind: 'event',
    base: 2,
    client: 'doc',
    text: (g) => `Переживите ${g} волн с особым событием`,
    flavor: 'Мне нужны данные о мутациях во время аномалий.',
  },
  {
    id: 'hard_waves',
    kind: 'wave_diff',
    base: 4,
    tiers: ['medium', 'hard'],
    client: 'hq',
    text: (g) => `Пройдите ${g} волн на сложности «Сложная» или выше`,
    flavor: 'Простые задачи кончились.',
  },
];
export const TEMPLATE_MAP = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

/** Округление цели до «красивого» числа. */
export function niceGoal(n) {
  if (n <= 10) return Math.max(1, Math.round(n));
  if (n <= 50) return Math.round(n / 5) * 5;
  if (n <= 500) return Math.round(n / 10) * 10;
  return Math.round(n / 500) * 500;
}

/** Цель для шаблона и уровня сложности (чистая функция). */
export function goalFor(tpl, tier) {
  const m = TIERS[tier]?.mult || 1;
  if (tpl.kind === 'wave' || tpl.kind === 'wave_nomed') return Math.round(tpl.base + (m - 1) * 3);
  if (tpl.kind === 'boss') return tier === 'hard' ? 2 : 1;
  return niceGoal(tpl.base * m);
}

/** Создать контракт (rng — экземпляр Rng). */
export function makeBounty(rng, tier, exclude = []) {
  const pool = TEMPLATES.filter((t) => (!t.tiers || t.tiers.includes(tier)) && !exclude.includes(t.id));
  const tpl = rng.pick(pool.length ? pool : TEMPLATES);
  const param = tpl.param ? tpl.param(rng) : null;
  const goal = goalFor(tpl, tier);
  const T = TIERS[tier];
  return {
    uid: `${tpl.id}:${Date.now().toString(36)}:${Math.floor(rng.float() * 1e6).toString(36)}`,
    tpl: tpl.id,
    tier,
    param,
    goal,
    progress: 0,
    done: false,
    claimed: false,
    credits: T.credits,
    xp: T.xp,
    created: Date.now(),
  };
}

/** Текст контракта. */
export function bountyText(b) {
  const t = TEMPLATE_MAP[b.tpl];
  return t ? t.text(b.goal, b.param) : b.tpl;
}

/** Подходит ли убийство под фильтр контракта (чистая функция). */
export function bountyKillMatches(b, e) {
  const t = TEMPLATE_MAP[b.tpl];
  if (!t || t.kind !== 'kill') return false;
  const f = t.filter ? t.filter(b.param) : {};
  if (f.zombie && e.type !== f.zombie) return false;
  if (f.cat && e.weapon?.cat !== f.cat) return false;
  if (f.head && !e.head) return false;
  if (f.melee && !e.melee) return false;
  if (f.explosive && !e.explosive) return false;
  if (f.minDist && !((e.distance || 0) >= f.minDist)) return false;
  if (f.maxDist && !((e.distance ?? 99) <= f.maxDist)) return false;
  return true;
}
