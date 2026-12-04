// =============================================================================
// Данные: экспедиции выживших из убежища
// -----------------------------------------------------------------------------
// Пока игрок в меню или вне игры, нанятые выжившие ходят в районы города за
// материалами. Экспедиция длится реальное время (1–10 ч), её исход
// определяется сидом в момент отправки, а применяется при сборе — поэтому
// перезапуск игры ничего не меняет.
//
// Радиовышка открывает экспедиции и задаёт размер отряда (1 + уровень вышки),
// Штаб — число одновременных экспедиций (1 + уровень/2).
// Все функции здесь чистые — их проверяют тесты.
// =============================================================================

import { Rng } from '../core/rng.js';

/** Роли выживших и их бонус за уровень. */
export const ROLES = {
  scout: {
    id: 'scout',
    name: 'Разведчик',
    icon: 'eye',
    color: '#67c6ff',
    desc: 'Знает короткие пути. Экспедиция короче.',
    bonusText: (lv) => `Время −${Math.round(roleTime(lv) * 100)}%`,
  },
  scavenger: {
    id: 'scavenger',
    name: 'Добытчик',
    icon: 'backpack',
    color: '#ffb547',
    desc: 'Найдёт тайник там, где другие видят мусор. Больше добычи.',
    bonusText: (lv) => `Добыча +${Math.round(roleLoot(lv) * 100)}%`,
  },
  medic: {
    id: 'medic',
    name: 'Медик',
    icon: 'cross',
    color: '#7be08a',
    desc: 'Перевяжет на ходу. Отряд реже получает ранения.',
    bonusText: (lv) => `Риск ранения −${Math.round(roleCare(lv) * 100)}%`,
  },
  fighter: {
    id: 'fighter',
    name: 'Боец',
    icon: 'crosshair',
    color: '#ff6b6b',
    desc: 'Прикрывает отход. Выше шанс успеха.',
    bonusText: (lv) => `Шанс успеха +${Math.round(roleGuard(lv) * 100)}%`,
  },
  engineer: {
    id: 'engineer',
    name: 'Инженер',
    icon: 'settings',
    color: '#c6f432',
    desc: 'Разбирает технику на запчасти. Больше электроники и кредитов.',
    bonusText: (lv) => `Электроника и кредиты +${Math.round(roleTech(lv) * 100)}%`,
  },
};

// бонусы ролей по уровню (1..MAX_SURVIVOR_LEVEL)
export function roleTime(lv) {
  return 0.06 + 0.02 * (lv - 1);
}
export function roleLoot(lv) {
  return 0.1 + 0.03 * (lv - 1);
}
export function roleCare(lv) {
  return 0.15 + 0.04 * (lv - 1);
}
export function roleGuard(lv) {
  return 0.06 + 0.015 * (lv - 1);
}
export function roleTech(lv) {
  return 0.15 + 0.05 * (lv - 1);
}

/** Выжившие, которых можно нанять. */
export const SURVIVORS = [
  {
    id: 'lena',
    name: 'Лена «Тень»',
    role: 'scout',
    cost: 350,
    bio: 'Бывшая курьерша. Знает каждый проходной двор сектора и ни разу не попалась патрулю.',
  },
  {
    id: 'ahmed',
    name: 'Ахмед',
    role: 'scout',
    cost: 600,
    bio: 'Таксист с двадцатилетним стажем. Говорит, что город — это просто большая карта пробок.',
  },
  {
    id: 'vova',
    name: 'Вова-Барахольщик',
    role: 'scavenger',
    cost: 300,
    bio: 'До вспышки держал ларёк на рынке. Теперь тащит на базу всё, что не прибито гвоздями.',
  },
  {
    id: 'marta',
    name: 'Марта',
    role: 'scavenger',
    cost: 650,
    bio: 'Кладовщица с оптового склада. Помнит, на каком стеллаже лежала каждая коробка.',
  },
  {
    id: 'ilya',
    name: 'Илья',
    role: 'medic',
    cost: 450,
    bio: 'Студент-медик третьего курса. Доучивается на практике — практики хватает.',
  },
  {
    id: 'galina',
    name: 'Галина Петровна',
    role: 'medic',
    cost: 800,
    bio: 'Тридцать лет в приёмном покое. Её не пугают ни укусы, ни зомби, ни начальство.',
  },
  {
    id: 'kirill',
    name: 'Кирилл «Бык»',
    role: 'fighter',
    cost: 500,
    bio: 'Охранник торгового центра. Удержал второй этаж трое суток, пока не кончились патроны.',
  },
  {
    id: 'yana',
    name: 'Яна',
    role: 'fighter',
    cost: 900,
    bio: 'Биатлонистка, кандидат в сборную. Стреляет на бегу и не любит разговаривать.',
  },
  {
    id: 'oleg',
    name: 'Олег Палыч',
    role: 'engineer',
    cost: 550,
    bio: 'Электрик из ЖЭКа. Собрал генератор из двух стиральных машин и велосипеда.',
  },
  {
    id: 'sonya',
    name: 'Соня',
    role: 'engineer',
    cost: 1000,
    bio: 'Программистка, чинит рации и дроны. Утверждает, что всё дело в прошивке.',
  },
  {
    id: 'timur',
    name: 'Тимур',
    role: 'fighter',
    cost: 1400,
    bio: 'Бывший пожарный. Заходит в горящие дома, когда остальные из них выбегают.',
  },
  {
    id: 'dasha',
    name: 'Даша «Сорока»',
    role: 'scavenger',
    cost: 1300,
    bio: 'Находит блестящее даже в темноте. Однажды принесла с вылазки золотые часы и аккумулятор.',
  },
];

export const SURVIVOR_MAP = Object.fromEntries(SURVIVORS.map((s) => [s.id, s]));

/** Районы для экспедиций. */
export const LOCATIONS = [
  {
    id: 'garages',
    name: 'Гаражный кооператив',
    icon: 'settings',
    hours: 1,
    danger: 1,
    minHq: 0,
    mats: { scrap: 6, chem: 2, tech: 1 },
    amount: [8, 14],
    credits: [40, 80],
    rare: { chance: 0.04, booster: 'b_mag' },
    desc: 'Ряды ржавых боксов за путепроводом. Пусто, тихо, полно железа.',
  },
  {
    id: 'pharmacy',
    name: 'Аптека на углу',
    icon: 'cross',
    hours: 1.5,
    danger: 1,
    minHq: 0,
    mats: { chem: 5, bio: 3, scrap: 1 },
    amount: [7, 12],
    credits: [50, 90],
    rare: { chance: 0.05, booster: 'b_iron' },
    desc: 'Витрины выбиты, но в подсобке могло что-то остаться.',
  },
  {
    id: 'school',
    name: 'Школа №17',
    icon: 'users',
    hours: 2,
    danger: 2,
    minHq: 1,
    mats: { scrap: 3, chem: 3, tech: 2, bio: 2 },
    amount: [12, 20],
    credits: [80, 140],
    rare: { chance: 0.06, booster: 'b_xp' },
    desc: 'Пункт эвакуации, который не дождался автобусов. Кабинет химии, мастерские, столовая.',
  },
  {
    id: 'market',
    name: 'Центральный рынок',
    icon: 'coins',
    hours: 3,
    danger: 2,
    minHq: 1,
    mats: { scrap: 4, chem: 2, bio: 2, tech: 1 },
    amount: [16, 26],
    credits: [160, 260],
    rare: { chance: 0.07, booster: 'b_cash' },
    desc: 'Лабиринт павильонов. Здесь до сих пор можно найти чужую заначку.',
  },
  {
    id: 'clinic',
    name: 'Районная поликлиника',
    icon: 'heart',
    hours: 3,
    danger: 3,
    minHq: 2,
    mats: { bio: 5, chem: 4, tech: 1 },
    amount: [16, 26],
    credits: [120, 200],
    rare: { chance: 0.08, booster: 'b_adren' },
    desc: 'Сюда везли первых заражённых. Лаборатория на третьем этаже стоит риска.',
  },
  {
    id: 'electronics',
    name: 'Магазин электроники',
    icon: 'monitor',
    hours: 4,
    danger: 3,
    minHq: 2,
    mats: { tech: 6, scrap: 3, chem: 1 },
    amount: [14, 24],
    credits: [180, 300],
    rare: { chance: 0.08, booster: 'b_hunter' },
    desc: 'Мародёры унесли телевизоры, но склад с платами и аккумуляторами никто не тронул.',
  },
  {
    id: 'depot',
    name: 'Трамвайное депо',
    icon: 'map-pin',
    hours: 5,
    danger: 3,
    minHq: 3,
    mats: { scrap: 7, tech: 3, chem: 2 },
    amount: [26, 40],
    credits: [200, 320],
    rare: { chance: 0.1, booster: 'b_loot' },
    desc: 'Огромный ангар с вагонами. Металл, кабель, инструмент — и гнездо ползунов под полом.',
  },
  {
    id: 'police',
    name: 'Отдел полиции',
    icon: 'shield',
    hours: 6,
    danger: 4,
    minHq: 3,
    mats: { scrap: 3, tech: 3, chem: 3, bio: 1 },
    amount: [24, 38],
    credits: [320, 480],
    rare: { chance: 0.12, booster: 'b_iron' },
    desc: 'Оружейная комната заперта, а дежурная часть полна бывших полицейских.',
  },
  {
    id: 'plant',
    name: 'Химзавод «Прогресс»',
    icon: 'biohazard',
    hours: 8,
    danger: 5,
    minHq: 4,
    mats: { chem: 7, bio: 3, tech: 2 },
    amount: [36, 56],
    credits: [400, 620],
    rare: { chance: 0.15, booster: 'b_xp' },
    desc: 'Источник тумана над промзоной. Реактивы здесь на вес золота — как и противогазы.',
  },
  {
    id: 'lab',
    name: 'Лаборатория «Вектор»',
    icon: 'radio',
    hours: 10,
    danger: 5,
    minHq: 5,
    mats: { bio: 5, tech: 5, chem: 3 },
    amount: [44, 66],
    credits: [600, 900],
    rare: { chance: 0.2, booster: 'b_hunter' },
    desc: 'Отсюда всё началось. Сигнал Орловой шёл с этого адреса. Возвращаются не все.',
  },
];

export const LOCATION_MAP = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));

export const MAX_SURVIVOR_LEVEL = 10;
export const MAX_CREW = 3;
export const MAX_ROSTER = 6;
/** Сколько часов выживший восстанавливается после ранения. */
export const INJURY_HOURS = 4;
/** Доля добычи при провале. */
export const FAIL_LOOT = 0.3;
/** Сколько записей журнала хранить. */
export const LOG_SIZE = 20;
const HOUR = 3600 * 1000;

/** Размер отряда: 1 + уровень радиовышки (0 — экспедиции закрыты). */
export function rosterCap(towerLevel) {
  return towerLevel > 0 ? Math.min(MAX_ROSTER, 1 + towerLevel) : 0;
}

/** Одновременных экспедиций: 1 + уровень Штаба / 2. */
export function missionSlots(hqLevel) {
  return 1 + Math.floor((hqLevel || 0) / 2);
}

/** Опыт до следующего уровня выжившего. */
export function survivorXpNeed(lv) {
  return 60 * lv + 20 * lv * lv;
}

/** Уровень по накопленному опыту: { lv, xp (в уровне), need }. */
export function survivorLevel(totalXp) {
  let lv = 1;
  let xp = totalXp || 0;
  while (lv < MAX_SURVIVOR_LEVEL && xp >= survivorXpNeed(lv)) {
    xp -= survivorXpNeed(lv);
    lv++;
  }
  return { lv, xp, need: lv >= MAX_SURVIVOR_LEVEL ? 0 : survivorXpNeed(lv) };
}

/** Опыт за экспедицию. */
export function missionXp(loc, success) {
  return Math.round(loc.hours * 12 * (1 + loc.danger * 0.5) * (success ? 1 : 0.5));
}

/**
 * Прогноз экспедиции (чистая функция).
 * @param {object} loc район
 * @param {Array<{role:string, lv:number}>} crew отряд
 */
export function previewMission(loc, crew) {
  let time = 0;
  let loot = 0;
  let care = 0;
  let guard = 0;
  let tech = 0;
  for (const m of crew) {
    const lv = Math.max(1, Math.min(MAX_SURVIVOR_LEVEL, m.lv || 1));
    if (m.role === 'scout') time += roleTime(lv);
    if (m.role === 'scavenger') loot += roleLoot(lv);
    if (m.role === 'medic') care += roleCare(lv);
    if (m.role === 'fighter') guard += roleGuard(lv);
    if (m.role === 'engineer') tech += roleTech(lv);
  }
  const n = crew.length;
  const extra = Math.max(0, n - 1); // бонус за каждого сверх первого
  const avgLv = n ? crew.reduce((s, m) => s + (m.lv || 1), 0) / n : 1;
  const chance = clamp(0.95 - loc.danger * 0.13 + extra * 0.05 + guard + (avgLv - 1) * 0.01, 0.2, 0.97);
  const hours = loc.hours * (1 - Math.min(0.45, time));
  const lootMul = 1 + extra * 0.15 + loot;
  const injury = clamp(0.15 + loc.danger * 0.1 - care, 0.03, 0.8);
  return {
    chance,
    hours,
    ms: Math.round(hours * HOUR),
    lootMul,
    techMul: 1 + tech,
    injury,
    amount: [Math.round(loc.amount[0] * lootMul), Math.round(loc.amount[1] * lootMul)],
    credits: [Math.round(loc.credits[0] * (1 + tech)), Math.round(loc.credits[1] * (1 + tech))],
  };
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

/** Взвешенный выбор материала. */
function pickMat(rng, weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, e) => s + e[1], 0);
  let x = rng.float() * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/**
 * Исход экспедиции (чистая функция, детерминирована сидом).
 * @returns {{success:boolean, mats:object, credits:number, rare:string|null, injured:string[], xp:number}}
 */
export function resolveMission(loc, crew, seed) {
  const rng = new Rng(`exp:${seed}`);
  const pv = previewMission(loc, crew);
  const success = rng.float() < pv.chance;
  const k = success ? 1 : FAIL_LOOT;
  const total = Math.round(rng.int(loc.amount[0], loc.amount[1]) * pv.lootMul * k);
  const mats = { scrap: 0, chem: 0, tech: 0, bio: 0 };
  for (let i = 0; i < total; i++) mats[pickMat(rng, loc.mats)]++;
  if (pv.techMul > 1 && mats.tech) mats.tech = Math.round(mats.tech * pv.techMul);
  const credits = Math.round((rng.int(loc.credits[0], loc.credits[1]) * pv.techMul * k) / 5) * 5;
  const rare = success && loc.rare && rng.float() < loc.rare.chance ? loc.rare.booster : null;
  const injured = [];
  if (!success) for (const m of crew) if (rng.float() < pv.injury) injured.push(m.id);
  return { success, mats, credits, rare, injured, xp: missionXp(loc, success) };
}

/**
 * Короткие истории для журнала. {who} — имя случайного участника отряда,
 * {loc} — название района. Выбор — по сиду экспедиции.
 */
export const STORIES = {
  success: [
    '{who} нашёл в подвале нетронутую кладовую. Тащили в три захода.',
    '{who} заметил толпу издалека, и отряд переждал её на крыше. Вернулись без единой царапины.',
    'В районе «{loc}» было тихо — слишком тихо. {who} сказал, что это к добру. Оказался прав.',
    '{who} вскрыл служебный ход, о котором не знали мародёры. Внутри — всё, что нужно.',
    'По дороге назад {who} подобрал брошенную тележку. Добычи вышло больше, чем рассчитывали.',
    '{who} отвлёк заражённых сигнализацией машины, пока остальные выносили ящики.',
    'Отряд наткнулся на тайник другой группы выживших. {who} оставил записку с координатами базы.',
    '{who} нарисовал на стене знак «чисто» — пригодится в следующий раз.',
    'Вернулись затемно, грязные и довольные. {who} всю дорогу насвистывал.',
    '{who} нашёл детский рисунок с подписью «наш дом». Повесил его на стене убежища.',
  ],
  fail: [
    'В районе «{loc}» отряд попал в засаду. {who} прикрывал отход, взять удалось немного.',
    'Дверь склада оказалась заварена изнутри. {who} не стал рисковать — забрали то, что лежало снаружи.',
    'Туман сгустился за минуты. {who} увёл отряд по памяти, но рюкзаки остались полупустыми.',
    '{who} услышал крикуна раньше, чем его увидел. Пришлось бросить половину добычи.',
    'На обратном пути мост через канаву рухнул. {who} вытащил остальных, но ящики ушли под воду.',
    'Другой отряд выживших успел первым. {who} договорился не стрелять — и только.',
    'Район «{loc}» кишел заражёнными. {who} скомандовал отход, едва отряд вошёл во двор.',
  ],
  rare: [
    '{who} нашёл запечатанный ящик с армейской маркировкой. Сэм присвистнул.',
    'В сейфе, который {who} вскрывал полчаса, оказалось кое-что поинтереснее денег.',
    '{who} не поверил своим глазам: целая коробка — и срок годности ещё не вышел.',
  ],
  injury: [
    '{who} получил ранение при отходе. Галина Петровна велела лежать и не спорить.',
    'Укуса нет, но {who} сильно порезался о стекло. Пару часов — в лазарет.',
    '{who} подвернул ногу, спрыгивая с гаража. Дотащили на себе.',
  ],
};

/** История для журнала (чистая функция, детерминирована сидом). */
export function storyFor(res, crewNames, locName, seed) {
  const rng = new Rng(`story:${seed}`);
  const pool = res.injured?.length
    ? STORIES.injury
    : res.rare
      ? STORIES.rare
      : res.success
        ? STORIES.success
        : STORIES.fail;
  const who = crewNames.length ? rng.pick(crewNames) : 'Отряд';
  return rng.pick(pool).replaceAll('{who}', who).replaceAll('{loc}', locName);
}

/** Можно ли отправить отряд: { ok, reason }. */
export function canSend(loc, crewIds, { hq = 0, slotsUsed = 0, slots = 1, busy = () => false } = {}) {
  if (!loc) return { ok: false, reason: 'Неизвестный район' };
  if ((hq || 0) < loc.minHq) return { ok: false, reason: `Нужен Штаб ${loc.minHq} уровня` };
  if (!crewIds.length) return { ok: false, reason: 'Выберите хотя бы одного выжившего' };
  if (crewIds.length > MAX_CREW) return { ok: false, reason: `Не больше ${MAX_CREW} человек в отряде` };
  if (new Set(crewIds).size !== crewIds.length) return { ok: false, reason: 'Выживший указан дважды' };
  if (slotsUsed >= slots) return { ok: false, reason: 'Все группы уже в пути' };
  const b = crewIds.find((id) => busy(id));
  if (b) return { ok: false, reason: `${SURVIVOR_MAP[b]?.name || b} сейчас занят` };
  return { ok: true, reason: '' };
}

/** Шанс в процентах для интерфейса. */
export function chanceText(p) {
  return `${Math.round(p * 100)}%`;
}

/** Длительность «2 ч 30 мин». */
export function hoursText(h) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  if (!hh) return `${mm} мин`;
  return mm ? `${hh} ч ${mm} мин` : `${hh} ч`;
}

/** Опасность в виде черепов (число от 1 до 5). */
export const DANGER_NAMES = ['', 'Спокойно', 'Неспокойно', 'Опасно', 'Очень опасно', 'Смертельно'];
