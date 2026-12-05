// ============================================================
// ARENA STRIKE — campaign / operations / side stories
// ============================================================

// ------------------------------------------------------------
// Mission tree: chapters with unlocks (Feature #63)
// ------------------------------------------------------------
export const CHAPTERS = [
  {
    id: 'ch1',
    name: 'Глава 1: Прорыв',
    desc: 'Вы прибыли на арену. Докажи, что ты умеешь воевать.',
    missions: [
      { id: 'c1_m1', name: 'Первый контакт', type: 'kill', target: 10, map: 'arena', diff: 'easy', reward: { xp: 200, money: 150 }, unlock: null },
      { id: 'c1_m2', name: 'Чистый лист', type: 'wave', target: 3, map: 'arena', diff: 'easy', reward: { xp: 250, money: 200 }, unlock: 'c1_m1' },
      { id: 'c1_m3', name: 'Точные выстрелы', type: 'headshot', target: 5, map: 'arena', diff: 'normal', reward: { xp: 300, money: 250 }, unlock: 'c1_m2' },
      { id: 'c1_m4', name: 'Гренадоман', type: 'grenade_kill', target: 3, map: 'arena', diff: 'normal', reward: { xp: 350, money: 300 }, unlock: 'c1_m3' },
      { id: 'c1_m5', name: 'Финал главы: Босс-волна', type: 'boss', target: 1, map: 'arena', diff: 'hard', reward: { xp: 800, money: 700 }, unlock: 'c1_m4' },
    ],
  },
  {
    id: 'ch2',
    name: 'Глава 2: Глубины',
    desc: 'Подземелье хранит старые секреты и новых врагов.',
    missions: [
      { id: 'c2_m1', name: 'Спуск', type: 'kill', target: 20, map: 'dungeon', diff: 'normal', reward: { xp: 400, money: 350 }, unlock: 'c1_m5' },
      { id: 'c2_m2', name: 'Тёмные углы', type: 'kill', target: 15, map: 'dungeon', diff: 'hard', reward: { xp: 500, money: 450 }, unlock: 'c2_m1' },
      { id: 'c2_m3', name: 'Снайперский пост', type: 'headshot', target: 8, map: 'dungeon', diff: 'hard', reward: { xp: 550, money: 500 }, unlock: 'c2_m2' },
      { id: 'c2_m4', name: 'Ни одного попадания', type: 'nodamage', target: 3, map: 'dungeon', diff: 'hard', reward: { xp: 700, money: 650 }, unlock: 'c2_m3' },
      { id: 'c2_m5', name: 'Финал главы: Страж', type: 'boss', target: 1, map: 'dungeon', diff: 'nightmare', reward: { xp: 1500, money: 1200 }, unlock: 'c2_m4' },
    ],
  },
  {
    id: 'ch3',
    name: 'Глава 3: Эскалация',
    desc: 'Держись волнами. Чем дольше живёшь — тем больше узнаешь.',
    missions: [
      { id: 'c3_m1', name: 'Волна выживания', type: 'wave', target: 7, map: 'any', diff: 'normal', reward: { xp: 600, money: 500 }, unlock: 'c2_m5' },
      { id: 'c3_m2', name: 'Комбо-мастер', type: 'multikill', target: 4, map: 'any', diff: 'hard', reward: { xp: 700, money: 600 }, unlock: 'c3_m1' },
      { id: 'c3_m3', name: 'Экономия', type: 'economy', target: 2000, map: 'any', diff: 'hard', reward: { xp: 750, money: 900 }, unlock: 'c3_m2' },
      { id: 'c3_m4', name: 'Ночная смена', type: 'night_kill', target: 25, map: 'any', diff: 'hard', reward: { xp: 800, money: 800 }, unlock: 'c3_m3' },
      { id: 'c3_m5', name: 'Финал: Элита', type: 'elite_kill', target: 10, map: 'any', diff: 'nightmare', reward: { xp: 2000, money: 1800 }, unlock: 'c3_m4' },
    ],
  },
];

// ------------------------------------------------------------
// Operation (time-limited challenge track with free/premium
// style reward tiers — all free in this build)
// ------------------------------------------------------------
export const OPERATIONS = [
  {
    id: 'op_winter',
    name: 'Операция «Зимний шторм»',
    startDay: 0,
    lengthDays: 14,
    tiers: [
      { level: 1, xpNeeded: 0, free: { name: 'XP-буст ×1', type: 'xpboost', value: 1.5 } },
      { level: 5, xpNeeded: 2000, free: { name: '500$', type: 'money', value: 500 } },
      { level: 10, xpNeeded: 5000, free: { name: 'Скин «Лёд»', type: 'skin', value: 'ice' } },
      { level: 15, xpNeeded: 9000, free: { name: '1000$', type: 'money', value: 1000 } },
      { level: 20, xpNeeded: 14000, free: { name: 'Нож «Обсидиан»', type: 'knife', value: 'knife_obsidian' } },
      { level: 25, xpNeeded: 20000, free: { name: 'Титул «Штормовик»', type: 'title', value: 'Штормовик' } },
      { level: 30, xpNeeded: 27000, free: { name: 'Плащ-эмблема', type: 'charm', value: 'storm' } },
      { level: 40, xpNeeded: 40000, free: { name: '2500$', type: 'money', value: 2500 } },
      { level: 50, xpNeeded: 55000, free: { name: 'Золотой ствол', type: 'finish', value: 'gold' } },
    ],
  },
];

// ------------------------------------------------------------
// Side stories / intel collectibles (lore pickups)
// ------------------------------------------------------------
export const INTEL_ITEMS = [
  { id: 'intel_1', map: 'arena', name: 'Записка охраны', text: 'Смена №3. Снова слышали шаги в тоннеле B. Начальник игнорирует.', pos: [12, 1, -8] },
  { id: 'intel_2', map: 'arena', name: 'Отрывок радиоперехвата', text: '…цель на арене. Повторяю, не заходить без брони…', pos: [-15, 1, 10] },
  { id: 'intel_3', map: 'arena', name: 'Список поставок', text: 'Патроны 5.45 — 2000 шт. Гранаты — 50. Медkits — 30. Подпись: «X.»', pos: [0, 1, 18] },
  { id: 'intel_4', map: 'dungeon', name: 'Дневник шахтёра', text: 'День 12. Внизу что-то есть. Бригада не вернулась.', pos: [5, 1, -12] },
  { id: 'intel_5', map: 'dungeon', name: 'Схема вентиляции', text: 'Коридор 7 ведёт к старому лифту. Осторожно: провода под напряжением.', pos: [-8, 1, 6] },
  { id: 'intel_6', map: 'dungeon', name: 'Фото (повреждено)', text: 'На фото — люди в форме… и что-то большое в тени позади них.', pos: [14, 1, 14] },
];

// ------------------------------------------------------------
// Career rank names
// ------------------------------------------------------------
export const RANKS = [
  { min: 0, name: 'Новобранец', icon: '🎖️' },
  { min: 100, name: 'Стрелок', icon: '🎖️' },
  { min: 300, name: 'Ефрейтор', icon: '🎖️' },
  { min: 600, name: 'Сержант', icon: '🏅' },
  { min: 1000, name: 'Старшина', icon: '🏅' },
  { min: 1500, name: 'Прапорщик', icon: '🏅' },
  { min: 2200, name: 'Лейтенант', icon: '⭐' },
  { min: 3000, name: 'Капитан', icon: '⭐' },
  { min: 4000, name: 'Майор', icon: '⭐' },
  { min: 5200, name: 'Полковник', icon: '🌟' },
  { min: 6800, name: 'Генерал', icon: '🌟' },
  { min: 9000, name: 'Легенда арены', icon: '👑' },
];

export function rankFor(xp) {
  let r = RANKS[0];
  for (const x of RANKS) {
    if (xp >= x.min) r = x;
  }
  const idx = RANKS.indexOf(r);
  const next = RANKS[idx + 1] || null;
  const progress = next
    ? (xp - r.min) / (next.min - r.min)
    : 1;
  return {
    ...r,
    index: idx,
    next,
    progress: Math.max(0, Math.min(1, progress)),
    toNext: next ? next.min - xp : 0,
  };
}

// ------------------------------------------------------------
// Campaign progress store
// ------------------------------------------------------------
export class CampaignProgress {
  constructor() {
    this.completed = new Set();
    this.stars = new Map(); // missionId -> 1..3
    this.intelFound = new Set();
    this.operationXp = 0;
    this.operationLevel = 1;
    this.claimedTiers = new Set();
    this.currentChapter = 0;
    this.load();
  }

  isUnlocked(mission) {
    if (!mission.unlock) return true;
    return this.completed.has(mission.unlock);
  }

  complete(missionId, stars = 1) {
    this.completed.add(missionId);
    const prev = this.stars.get(missionId) || 0;
    this.stars.set(missionId, Math.max(prev, Math.min(3, stars)));
    this.save();
  }

  chapterStars(chapter) {
    let n = 0;
    for (const m of chapter.missions) n += this.stars.get(m.id) || 0;
    return n;
  }

  totalStars() {
    let n = 0;
    for (const s of this.stars.values()) n += s;
    return n;
  }

  findIntel(id) {
    if (this.intelFound.has(id)) return false;
    this.intelFound.add(id);
    this.save();
    return true;
  }

  addOperationXp(n) {
    this.operationXp += n;
    // level curve
    let lvl = 1;
    let need = 0;
    while (this.operationXp >= need + lvl * 400 && lvl < 50) {
      need += lvl * 400;
      lvl++;
    }
    this.operationLevel = lvl;
    this.save();
    return lvl;
  }

  claimTier(level) {
    const op = OPERATIONS[0];
    const tier = op.tiers.find((t) => t.level === level);
    if (!tier) return null;
    if (this.operationLevel < level) return null;
    if (this.claimedTiers.has(level)) return null;
    this.claimedTiers.add(level);
    this.save();
    return tier.free;
  }

  save() {
    try {
      localStorage.setItem('arena_campaign', JSON.stringify({
        completed: [...this.completed],
        stars: Object.fromEntries(this.stars),
        intel: [...this.intelFound],
        opXp: this.operationXp,
        opLvl: this.operationLevel,
        claimed: [...this.claimedTiers],
        chapter: this.currentChapter,
      }));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_campaign');
      if (!raw) return;
      const d = JSON.parse(raw);
      this.completed = new Set(d.completed || []);
      this.stars = new Map(Object.entries(d.stars || {}).map(([k, v]) => [k, Number(v)]));
      this.intelFound = new Set(d.intel || []);
      this.operationXp = d.opXp || 0;
      this.operationLevel = d.opLvl || 1;
      this.claimedTiers = new Set(d.claimed || []);
      this.currentChapter = d.chapter || 0;
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Story dialogue lines (shown between missions)
// ------------------------------------------------------------
export const DIALOGUE = {
  intro: [
    { who: 'Командир', text: 'Добро пожаловать на арену, новичок. Здесь правила просты: выживи.' },
    { who: 'Командир', text: 'Первая волна — разминка. Не подведи.' },
  ],
  ch1_done: [
    { who: 'Командир', text: 'Хорошо. Ты умеешь держать линию.' },
    { who: 'Радио', text: '…заметили активность в подземелье. Второй эшелон готовится.' },
  ],
  ch2_done: [
    { who: 'Командир', text: 'Подземелье зачищено. Но это была не главная угроза.' },
    { who: 'Радио', text: 'Приём. Данные собраны. Приступаем к финальной фазе.' },
  ],
  ch3_done: [
    { who: 'Командир', text: 'Ты прошёл путь от новичка до легенды. Арена запомнит твоё имя.' },
    { who: 'Командир', text: 'Но война не заканчивается. Всегда есть новая волна.' },
  ],
  fail: [
    { who: 'Командир', text: 'Провал. Поднимайся и пробуй снова — у нас нет права на слабость.' },
  ],
};

// ------------------------------------------------------------
// Daily operation bounties (separate from missions.js)
// ------------------------------------------------------------
export const BOUNTIES = [
  { id: 'b_headshots', name: 'Головы', desc: '10 хедшотов', type: 'headshot', target: 10, reward: { xp: 150, money: 100 } },
  { id: 'b_nades', name: 'Осколки', desc: '5 убийств гранатой', type: 'grenade', target: 5, reward: { xp: 180, money: 120 } },
  { id: 'b_melee', name: 'Тихая охота', desc: '6 убийств ножом', type: 'melee', target: 6, reward: { xp: 200, money: 150 } },
  { id: 'b_wave', name: 'Стойкость', desc: 'Дойти до 8 волны', type: 'wave', target: 8, reward: { xp: 250, money: 200 } },
  { id: 'b_nodamage', name: 'Броня', desc: 'Волна без урона', type: 'nodamage', type2: 'wave', target: 1, reward: { xp: 220, money: 180 } },
  { id: 'b_multikill', name: 'Буря', desc: 'Серия x5', type: 'multikill', target: 5, reward: { xp: 300, money: 250 } },
  { id: 'b_pistol', name: 'Спешка', desc: '8 убийств пистолетом', type: 'pistol', target: 8, reward: { xp: 190, money: 140 } },
  { id: 'b_sniper', name: 'Дальнобойность', desc: '5 убийств из снайперки', type: 'sniper', target: 5, reward: { xp: 260, money: 220 } },
];

export function pickBounties(day, count = 3) {
  const seed = day * 2654435761;
  const idx = [];
  for (let i = 0; i < BOUNTIES.length; i++) idx.push(i);
  // deterministic shuffle
  for (let i = idx.length - 1; i > 0; i--) {
    const h = (seed + i * 2246822519) >>> 0;
    const j = h % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, count).map((i) => ({ ...BOUNTIES[i] }));
}

// ------------------------------------------------------------
// Ending / epilogue text
// ------------------------------------------------------------
export const ENDINGS = [
  {
    id: 'normal',
    requireStars: 0,
    title: 'Просто выживший',
    text: 'Ты вышел с арены живым. Этого достаточно… на сегодня.',
  },
  {
    id: 'gold',
    requireStars: 20,
    title: 'Золотой стандарт',
    text: 'Почти все медали в кармане. Командир даже улыбнулся — один раз.',
  },
  {
    id: 'perfect',
    requireStars: 35,
    title: 'Легенда',
    text: '35 звёзд. Ни одна волна не прошла без твоего следа. Арена боится тебя.',
  },
];
